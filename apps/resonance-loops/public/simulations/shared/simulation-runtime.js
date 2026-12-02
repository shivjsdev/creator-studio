(() => {
  const canvas = document.querySelector('#simCanvas');
  const ctx = canvas.getContext('2d');
  const kind = window.SIMULATION_KIND;
  const presets = window.SIMULATION_PRESETS || [];
  const defaultSetup = window.SIMULATION_DEFAULT_SETUP || (presets[0] ? { seed: 1001, title: presets[0].title, cta: presets[0].cta || '', config: presets[0].config } : { seed: 1001, title: '', cta: '', config: {} });
  const RACERS = [
    { name: 'GOLD', color: '#ffd166' },
    { name: 'CYAN', color: '#64dfdf' },
    { name: 'CORAL', color: '#ff6b6b' },
    { name: 'MINT', color: '#80ed99' },
    { name: 'VIOLET', color: '#c77dff' },
    { name: 'SKY', color: '#72efdd' },
    { name: 'PEACH', color: '#ffadad' },
    { name: 'LIME', color: '#caffbf' }
  ];
  const palettes = [
    { bg: ['#071421', '#10172b'], accent: '#72f1d1', nodes: ['#f8c77e', '#ff8c69', '#c18cff', '#7bdff2'] },
    { bg: ['#15101e', '#29142c'], accent: '#ffc857', nodes: ['#ffd6a5', '#fdffb6', '#caffbf', '#9bf6ff'] },
    { bg: ['#081411', '#13251d'], accent: '#b8f2a1', nodes: ['#ffe29a', '#ffadad', '#a0c4ff', '#d0bfff'] }
  ];
  const SCALES = {
    pentatonic_major: [174.61, 196, 220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25],
    pentatonic_minor: [174.61, 207.65, 233.08, 261.63, 311.13, 349.23, 415.30, 466.16, 523.25, 622.25, 698.46],
    hirajoshi: [174.61, 196, 207.65, 261.63, 277.18, 349.23, 392, 415.30, 523.25, 554.37, 698.46],
    ryukyu: [174.61, 220, 233.08, 261.63, 329.63, 349.23, 440, 466.16, 523.25, 659.25, 698.46],
    lydian: [174.61, 196, 220, 246.94, 261.63, 293.66, 329.63, 349.23, 392, 440, 523.25]
  };
  function getActiveScale() {
    return SCALES[state.config.scale] || SCALES.pentatonic_major;
  }
  const state = {
    seed: defaultSetup.seed || 1001, rng: Math.random, config: {}, title: defaultSetup.title || '', elapsed: 0,
    hits: 0, balls: [], nodes: [], particles: [], ripples: [], confetti: [], drumAngle: 0,
    chargedCount: 0, gateUnlocked: false, winner: null, winTime: 0, portalX: 540,
    running: false, completed: false,
    ctx: null, compressor: null, masterGain: null, noiseBuffer: null,
    activeVoices: 0, maxVoices: 22, lastNoteTime: -1,
    mediaDest: null, recorder: null, chunks: [], lastTime: performance.now()
  };

  function seeded(seed) {
    let value = seed >>> 0;
    return () => {
      value += 0x6d2b79f5;
      let t = value;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function createReverbImpulse(ctx, duration, decay) {
    const rate = ctx.sampleRate;
    const length = Math.floor(rate * duration);
    const impulse = ctx.createBuffer(2, length, rate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const env = Math.pow(1 - i / length, decay) * Math.min(1, i / (rate * 0.02));
        const white = Math.random() * 2 - 1;
        lp = lp * 0.68 + white * 0.32;
        data[i] = lp * env;
      }
    }
    return impulse;
  }

  function createNoiseBuffer(ctx) {
    const length = Math.floor(ctx.sampleRate * 0.25);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function initAudio() {
    if (state.ctx) {
      if (state.ctx.state === 'suspended') state.ctx.resume();
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    state.ctx = ctx;
    const now = ctx.currentTime;
    const isDrum = kind === 'tongue-drum';

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-18, now);
    compressor.knee.setValueAtTime(20, now);
    compressor.ratio.setValueAtTime(4, now);
    compressor.attack.setValueAtTime(0.008, now);
    compressor.release.setValueAtTime(0.25, now);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.82, now);

    const convolver = ctx.createConvolver();
    convolver.buffer = createReverbImpulse(ctx, isDrum ? 3.5 : 1.8, isDrum ? 3.0 : 2.8);
    const reverbHighpass = ctx.createBiquadFilter();
    reverbHighpass.type = 'highpass';
    reverbHighpass.frequency.setValueAtTime(120, now);
    const reverbLowpass = ctx.createBiquadFilter();
    reverbLowpass.type = 'lowpass';
    reverbLowpass.frequency.setValueAtTime(isDrum ? 2400 : 2600, now);
    const reverbWet = ctx.createGain();
    reverbWet.gain.setValueAtTime(isDrum ? 0.72 : 0.26, now);

    const dryGain = ctx.createGain();
    dryGain.gain.setValueAtTime(isDrum ? 0.62 : 1.0, now);

    const delay = ctx.createDelay(1.0);
    delay.delayTime.setValueAtTime(isDrum ? 0.31 : 0.24, now);
    const delayFeedback = ctx.createGain();
    delayFeedback.gain.setValueAtTime(isDrum ? 0.24 : 0.16, now);
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.setValueAtTime(1500, now);
    const delayWet = ctx.createGain();
    delayWet.gain.setValueAtTime(isDrum ? 0.18 : 0.12, now);

    compressor.connect(dryGain);
    dryGain.connect(masterGain);

    compressor.connect(reverbHighpass);
    reverbHighpass.connect(reverbLowpass);
    reverbLowpass.connect(convolver);
    convolver.connect(reverbWet);
    reverbWet.connect(masterGain);

    compressor.connect(delay);
    delay.connect(delayFilter);
    delayFilter.connect(delayWet);
    delayWet.connect(masterGain);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delay);

    state.mediaDest = ctx.createMediaStreamDestination();
    masterGain.connect(ctx.destination);
    masterGain.connect(state.mediaDest);

    state.compressor = compressor;
    state.masterGain = masterGain;
    state.noiseBuffer = createNoiseBuffer(ctx);
  }

  function schedulePartial(ctx, destination, type, freq, gainAmount, attack, decay, now, pitchBendStart = 1.0, pitchBendTime = 0) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    if (pitchBendTime > 0 && pitchBendStart !== 1.0) {
      osc.frequency.setValueAtTime(freq * pitchBendStart, now);
      osc.frequency.exponentialRampToValueAtTime(freq, now + pitchBendTime);
    } else {
      osc.frequency.setValueAtTime(freq, now);
    }
    g.gain.setValueAtTime(0.0005, now);
    g.gain.linearRampToValueAtTime(gainAmount, now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + decay);
    osc.connect(g).connect(destination);
    osc.start(now);
    osc.stop(now + decay + 0.1);
    return osc;
  }

  function note(node, speed = 260) {
    if (!state.ctx || !state.compressor || !node) return;
    const ctx = state.ctx;
    const now = ctx.currentTime;
    if (state.activeVoices >= state.maxVoices) return;
    if (now - state.lastNoteTime < 0.025) return;
    if (node.lastAudioTime !== undefined && now - node.lastAudioTime < 0.075) return;
    state.lastNoteTime = now;
    node.lastAudioTime = now;
    state.activeVoices++;

    const fundamental = node.frequency;
    const velocity = Math.max(0.55, Math.min(1.0, speed / 340));
    const pan = Math.max(-0.75, Math.min(0.75, (node.x - canvas.width / 2) / (canvas.width * 0.45)));

    const voiceGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(0.7, now);

    const panner = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.setValueAtTime(pan, now);
      filter.connect(voiceGain).connect(panner).connect(state.compressor);
    } else {
      filter.connect(voiceGain).connect(state.compressor);
    }

    let primaryOsc;
    if (kind === 'tongue-drum') {
      const volume = 0.24 * velocity;
      voiceGain.gain.setValueAtTime(volume, now);
      filter.frequency.setValueAtTime(1800, now);
      filter.frequency.exponentialRampToValueAtTime(400, now + 1.5);

      const harmonics = [
        { ratio: 1.0, gain: 0.7, decay: 2.5 },
        { ratio: 2.0, gain: 0.3, decay: 1.8 },
        { ratio: 2.98, gain: 0.15, decay: 1.2 }
      ];
      harmonics.forEach((h, index) => {
        const osc = schedulePartial(ctx, filter, 'sine', fundamental * h.ratio, h.gain, 0.015, h.decay, now, 1.03, 0.04);
        if (index === 0) primaryOsc = osc;
      });
    } else {
      const duration = Math.max(0.36, Math.min(0.62, 0.58 - (fundamental - 170) * 0.0004));
      const volume = 0.26 * velocity;
      voiceGain.gain.setValueAtTime(volume, now);
      filter.frequency.setValueAtTime(Math.min(3200, fundamental * 5.2), now);
      filter.frequency.exponentialRampToValueAtTime(Math.min(1300, fundamental * 2.4), now + duration * 0.8);

      primaryOsc = schedulePartial(ctx, filter, 'sine', fundamental, 0.72, 0.005, duration, now);
      schedulePartial(ctx, filter, 'sine', fundamental * 0.996, 0.18, 0.006, duration * 0.7, now);
      schedulePartial(ctx, filter, 'sine', fundamental * 2.76, 0.16, 0.002, 0.095, now);
      schedulePartial(ctx, filter, 'sine', fundamental * 3.98, 0.045, 0.002, 0.045, now);

      if (state.noiseBuffer) {
        const noise = ctx.createBufferSource();
        noise.buffer = state.noiseBuffer;
        const nFilter = ctx.createBiquadFilter();
        nFilter.type = 'bandpass';
        nFilter.frequency.setValueAtTime(Math.min(2400, Math.max(650, fundamental * 2.4)), now);
        nFilter.Q.setValueAtTime(2.8, now);
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.16, now);
        nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);
        noise.connect(nFilter).connect(nGain).connect(voiceGain);
        noise.start(now);
        noise.stop(now + 0.026);
      }
    }

    primaryOsc.onended = () => {
      state.activeVoices = Math.max(0, state.activeVoices - 1);
      filter.disconnect();
      voiceGain.disconnect();
      if (panner) panner.disconnect();
    };
  }

  function playChordBloom(rootIndex = 3) {
    if (!state.ctx || !state.compressor) return;
    const scale = getActiveScale();
    const notes = [scale[rootIndex % scale.length], scale[(rootIndex + 2) % scale.length], scale[(rootIndex + 4) % scale.length]];
    notes.forEach((freq, idx) => {
      const fakeNode = { x: canvas.width * (0.3 + idx * 0.2), frequency: freq, lastAudioTime: -1 };
      setTimeout(() => {
        state.lastNoteTime = -1;
        note(fakeNode, 340);
      }, idx * 55);
    });
  }

  function setConfig({ seed = 1001, title = defaultSetup.title, config = defaultSetup.config }) {
    state.seed = seed;
    state.rng = seeded(seed);
    state.config = { ...config };
    state.title = title;
    state.elapsed = 0;
    state.hits = 0;
    state.completed = false;
    state.chargedCount = 0;
    state.gateUnlocked = false;
    state.winner = null;
    state.winTime = 0;
    state.portalX = canvas.width / 2;
    state.lastNoteTime = -1;
    state.drumAngle = 0;
    state.particles = [];
    state.ripples = [];
    state.confetti = [];
    state.balls = [];
    state.nodes = [];
    buildScene();
    syncControlsFromState();
  }

  function buildScene() {
    const random = state.rng;
    const config = state.config;
    const scale = getActiveScale();
    const namedPalette = ['cyberpunk', 'sunset', 'monochrome', 'matrix'].indexOf(config.palette);
    const paletteIndex = Number.isInteger(config.palette) ? config.palette : (namedPalette < 0 ? 0 : namedPalette);
    const palette = palettes[((paletteIndex % palettes.length) + palettes.length) % palettes.length];
    const cx = canvas.width / 2;
    const cy = kind === 'tongue-drum' ? 1000 : 990;
    const ballCount = config.ballCount || 2;

    if (kind === 'tongue-drum') {
      const count = config.nodeCount || 13;
      const boundary = config.boundary || 'circle';
      const fieldR = config.fieldRadius || 430;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
        const isInner = i < Math.ceil(count * 0.45);
        const ring = isInner ? 0.42 : 0.72;
        const radius = fieldR * ring;
        const tongueR = isInner ? 34 : 42;
        state.nodes.push({
          x: cx + Math.cos(angle) * radius,
          y: cy + Math.sin(angle) * radius,
          baseAngle: angle,
          orbitRadius: radius,
          r: tongueR,
          tongueW: isInner ? 56 : 70,
          tongueL: isInner ? 86 : 108,
          frequency: scale[(i + (config.scaleOffset || 0)) % scale.length],
          color: palette.nodes[i % palette.nodes.length],
          pulse: 0,
          label: String(i + 1)
        });
      }
      if (count > 10) {
        state.nodes.push({
          x: cx,
          y: cy,
          baseAngle: 0,
          orbitRadius: 0,
          r: 44,
          tongueW: 84,
          tongueL: 84,
          isCenter: true,
          frequency: scale[((config.scaleOffset || 0) + 5) % scale.length],
          color: palette.nodes[2],
          pulse: 0,
          label: '✦'
        });
      }
      state.boundary = { cx, cy, radius: fieldR, shape: boundary };
    } else {
      const cols = config.cols || 7;
      const rows = config.rows || 7;
      const left = 130;
      const right = canvas.width - 130;
      const top = 660;
      const gapX = (right - left) / Math.max(1, cols - 1);
      const gapY = 104;
      const barW = config.barWidth || Math.min(74, gapX * 0.62);
      for (let row = 0; row < rows; row++) {
        const rowPitch = Math.round(((rows - 1 - row) / Math.max(1, rows - 1)) * (scale.length - 3));
        for (let col = 0; col < cols; col++) {
          const offset = row % 2 ? gapX * 0.5 : 0;
          const bx = left + col * gapX + offset;
          const noteIndex = (rowPitch + (col % 3) + ((config.scaleOffset || 0) % 2)) % scale.length;
          state.nodes.push({ x: bx, baseX: bx, y: top + row * gapY, w: barW, h: 13, frequency: scale[noteIndex], color: palette.nodes[(row + col) % palette.nodes.length], pulse: 0, row, col });
        }
      }
      state.boundary = { left: 54, right: canvas.width - 54, top: 380, bottom: canvas.height - 100 };
    }

    for (let i = 0; i < ballCount; i++) {
      const racer = RACERS[i % RACERS.length];
      state.balls.push({
        id: i,
        name: racer.name,
        x: cx + (i - (ballCount - 1) / 2) * 58 + (random() - 0.5) * 20,
        y: kind === 'tongue-drum' ? cy + (random() - 0.5) * 80 : 410 + (i % 3) * 32,
        vx: (random() - 0.5) * (kind === 'tongue-drum' ? 300 : 220),
        vy: kind === 'tongue-drum' ? (random() - 0.5) * 260 : 40 + random() * 80,
        r: config.ballRadius || 15,
        color: racer.color,
        laps: 0,
        score: 0,
        escaped: false,
        trail: [],
        lastNode: null,
        lastNodeTime: -1
      });
    }
    state.palette = palette;
  }

  function declareWinner(ball) {
    if (state.completed) return;
    state.winner = ball;
    state.winTime = state.elapsed;
    state.completed = true;
    playChordBloom(4);
    const confettiColors = [ball.color, '#ffd166', '#64dfdf', '#ff6b6b', '#80ed99', '#c77dff', '#ffffff'];
    for (let i = 0; i < 95; i++) {
      const fromCenter = i < 45;
      const angle = fromCenter ? (state.rng() * Math.PI * 2) : (Math.PI * 0.25 + state.rng() * Math.PI * 0.5);
      const speed = fromCenter ? (180 + state.rng() * 440) : (120 + state.rng() * 260);
      state.confetti.push({
        x: fromCenter ? canvas.width / 2 : (80 + state.rng() * (canvas.width - 160)),
        y: fromCenter ? 920 : (280 + state.rng() * 240),
        vx: fromCenter ? Math.cos(angle) * speed : (state.rng() - 0.5) * 180,
        vy: fromCenter ? Math.sin(angle) * speed - 180 : (60 + state.rng() * 180),
        w: 10 + state.rng() * 10,
        h: 6 + state.rng() * 7,
        rot: state.rng() * Math.PI * 2,
        vrot: (state.rng() - 0.5) * 12,
        swayPhase: state.rng() * Math.PI * 2,
        color: confettiColors[i % confettiColors.length],
        life: 3.2
      });
    }
    if (state.config.particles !== false) {
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        const sp = 120 + state.rng() * 260;
        state.particles.push({ x: ball.x, y: ball.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1.4, color: ball.color });
      }
    }
  }

  function triggerHit(node, ball, impactSpeed) {
    if (ball.lastNode === node && state.elapsed - ball.lastNodeTime < 0.08) return;
    ball.lastNode = node;
    ball.lastNodeTime = state.elapsed;
    state.hits++;
    node.pulse = 1;
    state.ripples.push({ x: node.x, y: node.y, r: node.r || 24, maxR: (node.r || 24) * 3.4, life: 1, color: node.color });
    note(node, impactSpeed);

    if (kind === 'tongue-drum' && !state.completed) {
      const goalMode = state.config.goalMode || 'escape';
      const unlockTarget = Math.min(state.nodes.length, state.config.unlockCount ?? 6);
      if (!node.charged) {
        node.charged = true;
        state.chargedCount++;
      }
      if (node.owner !== ball) {
        if (node.owner) node.owner.score = Math.max(0, node.owner.score - 1);
        node.owner = ball;
        ball.score++;
      }
      if (goalMode === 'escape' && !state.gateUnlocked && state.chargedCount >= unlockTarget) {
        state.gateUnlocked = true;
        playChordBloom(2);
        const b = state.boundary;
        const gateAngle = state.drumAngle - Math.PI / 2;
        const gx = b.cx + Math.cos(gateAngle) * b.radius;
        const gy = b.cy + Math.sin(gateAngle) * b.radius;
        for (let i = 0; i < 18; i++) {
          state.particles.push({ x: gx, y: gy, vx: (state.rng() - 0.5) * 280, vy: (state.rng() - 0.5) * 280, life: 1.2, color: state.palette.accent });
        }
      } else if (goalMode === 'race' && state.chargedCount >= Math.min(state.nodes.length, unlockTarget + 2)) {
        const leader = [...state.balls].sort((a, b) => b.score - a.score)[0];
        if (leader) declareWinner(leader);
      }
    }

    if (state.config.particles !== false) {
      for (let i = 0; i < 8; i++) {
        state.particles.push({ x: node.x, y: node.y, vx: (state.rng() - 0.5) * 220, vy: (state.rng() - 0.5) * 220, life: 1, color: node.color });
      }
    }
  }

  function step(dt) {
    if (!state.running) return;
    state.elapsed += dt;
    const gravity = kind === 'bamboo-grid' ? (state.config.gravity ?? 780) : (state.config.gravity ?? 110);
    const tailLimit = state.config.tailLength ?? 20;
    const substeps = 2;
    const subDt = dt / substeps;
    const rotSpeed = state.config.rotSpeed ?? 0.35;
    const swaySpeed = state.config.swaySpeed ?? 1.1;
    const swayAmp = state.config.swayAmp ?? 52;
    const goalMode = state.config.goalMode || (kind === 'tongue-drum' ? 'escape' : 'race');
    const gapRad = ((state.config.gapSize ?? 42) * Math.PI) / 180;
    const targetLaps = state.config.targetLaps ?? 2;
    const portalWidth = state.config.portalWidth ?? 130;

    for (let s = 0; s < substeps; s++) {
      if (kind === 'tongue-drum') {
        state.drumAngle += rotSpeed * subDt;
        const b = state.boundary;
        for (const node of state.nodes) {
          if (node.orbitRadius > 0) {
            const a = node.baseAngle + state.drumAngle;
            node.x = b.cx + Math.cos(a) * node.orbitRadius;
            node.y = b.cy + Math.sin(a) * node.orbitRadius;
          }
        }
      } else {
        const b = state.boundary;
        const phaseTime = state.elapsed - (substeps - 1 - s) * subDt;
        state.portalX = canvas.width / 2 + Math.sin(phaseTime * 1.35) * ((b.right - b.left - portalWidth) * 0.42);
        for (const node of state.nodes) {
          const offset = Math.sin(phaseTime * swaySpeed + node.row * 1.15) * swayAmp;
          node.x = Math.max(b.left + node.w / 2 + 6, Math.min(b.right - node.w / 2 - 6, node.baseX + offset));
        }
      }

      for (const ball of state.balls) {
        if (ball.escaped) {
          ball.x += ball.vx * subDt;
          ball.y += ball.vy * subDt;
          continue;
        }
        ball.vy += gravity * subDt;
        ball.vx *= 0.9997;
        ball.vy *= 0.9997;
        ball.x += ball.vx * subDt;
        ball.y += ball.vy * subDt;

        if (kind === 'tongue-drum') {
          const b = state.boundary;
          const dx = ball.x - b.cx;
          const dy = ball.y - b.cy;
          const dist = Math.hypot(dx, dy) || 1;
          let edge = b.radius - ball.r - 24;
          if (b.shape === 'hexagon') edge *= 0.92 + 0.08 * Math.cos((Math.atan2(dy, dx) - state.drumAngle) * 6);
          const angle = Math.atan2(dy, dx);
          const gateAngle = state.drumAngle - Math.PI / 2;
          const angleDiff = Math.abs(Math.atan2(Math.sin(angle - gateAngle), Math.cos(angle - gateAngle)));
          const inGate = goalMode === 'escape' && state.gateUnlocked && angleDiff < gapRad * 0.5;

          if (inGate) {
            if (dist > b.radius + ball.r * 1.1) {
              ball.escaped = true;
              declareWinner(ball);
            }
          } else if (dist > edge) {
            const nx = dx / dist;
            const ny = dy / dist;
            const v = ball.vx * nx + ball.vy * ny;
            if (v > 0) {
              const wallRest = Math.min(1.02, state.config.restitution ?? 0.92);
              ball.vx -= (1 + wallRest) * v * nx;
              ball.vy -= (1 + wallRest) * v * ny;
            }
            ball.x = b.cx + nx * edge;
            ball.y = b.cy + ny * edge;
            state.hits++;
          }

          for (const node of state.nodes) {
            const ndx = ball.x - node.x;
            const ndy = ball.y - node.y;
            const d = Math.hypot(ndx, ndy) || 1;
            const minD = ball.r + node.r;
            if (d < minD) {
              const nx = ndx / d;
              const ny = ndy / d;
              ball.x = node.x + nx * (minD + 1.5);
              ball.y = node.y + ny * (minD + 1.5);
              const vn = ball.vx * nx + ball.vy * ny;
              if (vn < 0) {
                const restitution = state.config.restitution ?? 0.94;
                ball.vx -= (1 + restitution) * vn * nx;
                ball.vy -= (1 + restitution) * vn * ny;
                const spd = Math.hypot(ball.vx, ball.vy);
                if (spd < 210 && spd > 0.01) {
                  ball.vx = (ball.vx / spd) * 210;
                  ball.vy = (ball.vy / spd) * 210;
                }
                triggerHit(node, ball, Math.abs(vn));
              }
            }
          }
        } else {
          const b = state.boundary;
          if (ball.x < b.left + ball.r) { ball.x = b.left + ball.r; ball.vx = Math.abs(ball.vx) * 0.85; }
          if (ball.x > b.right - ball.r) { ball.x = b.right - ball.r; ball.vx = -Math.abs(ball.vx) * 0.85; }
          if (ball.y < b.top + ball.r) { ball.y = b.top + ball.r; ball.vy = Math.abs(ball.vy) * 0.75; }

          for (const node of state.nodes) {
            const halfW = node.w / 2;
            const halfH = node.h / 2;
            const closestX = Math.max(node.x - halfW, Math.min(ball.x, node.x + halfW));
            const closestY = Math.max(node.y - halfH, Math.min(ball.y, node.y + halfH));
            const dx = ball.x - closestX;
            const dy = ball.y - closestY;
            const distSq = dx * dx + dy * dy;
            if (distSq < ball.r * ball.r) {
              let nx, ny;
              const dist = Math.sqrt(distSq);
              if (dist > 0.0001) {
                nx = dx / dist;
                ny = dy / dist;
              } else {
                const penTop = Math.abs(ball.y - (node.y - halfH));
                const penBot = Math.abs((node.y + halfH) - ball.y);
                const penLeft = Math.abs(ball.x - (node.x - halfW));
                const penRight = Math.abs((node.x + halfW) - ball.x);
                const minPen = Math.min(penTop, penBot, penLeft, penRight);
                if (minPen === penTop) { nx = 0; ny = -1; }
                else if (minPen === penBot) { nx = 0; ny = 1; }
                else if (minPen === penLeft) { nx = -1; ny = 0; }
                else { nx = 1; ny = 0; }
              }
              ball.x = closestX + nx * (ball.r + 1.5);
              ball.y = closestY + ny * (ball.r + 1.5);

              const vn = ball.vx * nx + ball.vy * ny;
              if (vn < 0) {
                const restitution = state.config.restitution ?? 0.72;
                ball.vx -= (1 + restitution) * vn * nx;
                ball.vy -= (1 + restitution) * vn * ny;
                if (ny < -0.7 && Math.abs(ball.vx) < 95) {
                  const side = Math.abs(ball.x - node.x) < 4 ? (state.rng() < 0.5 ? -1 : 1) : (ball.x >= node.x ? 1 : -1);
                  ball.vx += side * (75 + state.rng() * 75);
                }
                const spd = Math.hypot(ball.vx, ball.vy);
                if (spd > 920) {
                  ball.vx = (ball.vx / spd) * 920;
                  ball.vy = (ball.vy / spd) * 920;
                }
                triggerHit(node, ball, Math.abs(vn));
              }
            }
          }

          if (ball.y > b.bottom + ball.r * 0.5) {
            if (goalMode === 'escape' && Math.abs(ball.x - state.portalX) <= portalWidth * 0.5) {
              ball.escaped = true;
              declareWinner(ball);
            } else {
              if (goalMode === 'race' && !state.completed) {
                ball.laps++;
                playChordBloom(1 + (ball.laps % 3));
                if (state.config.particles !== false) {
                  for (let i = 0; i < 12; i++) {
                    state.particles.push({ x: ball.x, y: b.bottom, vx: (state.rng() - 0.5) * 260, vy: -80 - state.rng() * 180, life: 1.0, color: ball.color });
                  }
                }
                if (ball.laps >= targetLaps) {
                  declareWinner(ball);
                }
              }
              ball.y = b.top + ball.r + 12;
              ball.x = 180 + state.rng() * (canvas.width - 360);
              ball.vx = (state.rng() - 0.5) * 220;
              ball.vy = 40 + state.rng() * 80;
              ball.trail = [];
              ball.lastNode = null;
            }
          }
        }
      }
    }

    for (const ball of state.balls) {
      if (tailLimit <= 0) {
        ball.trail = [];
      } else {
        ball.trail.push({ x: ball.x, y: ball.y });
        while (ball.trail.length > tailLimit) ball.trail.shift();
      }
    }
    for (const node of state.nodes) node.pulse *= Math.max(0, 1 - dt * 3.5);
    for (let i = state.ripples.length - 1; i >= 0; i--) {
      const rp = state.ripples[i];
      rp.life -= dt * 1.8;
      rp.r += (rp.maxR - rp.r) * Math.min(1, dt * 5.5);
      if (rp.life <= 0) state.ripples.splice(i, 1);
    }
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i]; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt * 1.5;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.confetti.length - 1; i >= 0; i--) {
      const cf = state.confetti[i];
      cf.vy += 420 * dt;
      cf.vx *= 0.992;
      cf.swayPhase += dt * 7;
      cf.x += (cf.vx + Math.sin(cf.swayPhase) * 65) * dt;
      cf.y += cf.vy * dt;
      cf.rot += cf.vrot * dt;
      cf.life -= dt;
      if (cf.life <= 0 || cf.y > canvas.height + 40) state.confetti.splice(i, 1);
    }
  }

  function drawDrumPath(cx, cy, radius, shape, angleOffset = 0) {
    ctx.beginPath();
    if (shape === 'hexagon') {
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3 - Math.PI / 2 + angleOffset;
        const x = cx + Math.cos(a) * radius;
        const y = cy + Math.sin(a) * radius;
        i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.closePath();
    } else {
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    }
  }

  function render() {
    const p = state.palette || palettes[0];
    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    grad.addColorStop(0, p.bg[0]); grad.addColorStop(1, p.bg[1]);
    ctx.fillStyle = grad; ctx.fillRect(0, 0, canvas.width, canvas.height);
    const cx = canvas.width / 2;
    if (kind === 'tongue-drum') {
      const b = state.boundary;
      ctx.save();
      // Ambient drop shadow under steel drum
      ctx.shadowColor = 'rgba(0,0,0,0.75)';
      ctx.shadowBlur = 45;
      ctx.shadowOffsetY = 18;
      drawDrumPath(b.cx, b.cy, b.radius, b.shape, state.drumAngle);
      const shellGrad = ctx.createRadialGradient(b.cx - b.radius * 0.25, b.cy - b.radius * 0.28, b.radius * 0.08, b.cx, b.cy, b.radius);
      shellGrad.addColorStop(0, '#364d63');
      shellGrad.addColorStop(0.52, '#1d2b3a');
      shellGrad.addColorStop(0.88, '#111a26');
      shellGrad.addColorStop(1, '#090e16');
      ctx.fillStyle = shellGrad;
      ctx.fill();
      ctx.restore();

      // Brushed metal sheen rings & rolled steel rim
      ctx.save();
      drawDrumPath(b.cx, b.cy, b.radius, b.shape, state.drumAngle);
      ctx.clip();
      ctx.strokeStyle = 'rgba(255,255,255,0.04)';
      ctx.lineWidth = 2;
      for (let rr = 60; rr < b.radius; rr += 34) {
        ctx.beginPath();
        ctx.arc(b.cx, b.cy, rr, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Outer rolled steel rim + Charge Progress & Exit Gate
      const goalMode = state.config.goalMode || 'escape';
      const unlockTarget = Math.min(state.nodes.length, state.config.unlockCount ?? 6);
      const gateAngle = state.drumAngle - Math.PI / 2;
      const gapRad = ((state.config.gapSize ?? 42) * Math.PI) / 180;

      ctx.save();
      drawDrumPath(b.cx, b.cy, b.radius, b.shape, state.drumAngle);
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#0c121b';
      ctx.stroke();
      ctx.lineWidth = 3;
      ctx.strokeStyle = p.accent;
      ctx.globalAlpha = 0.42;
      ctx.stroke();
      ctx.restore();

      if (goalMode === 'escape') {
        const progress = Math.min(1, state.chargedCount / Math.max(1, unlockTarget));
        ctx.save();
        ctx.beginPath();
        ctx.arc(b.cx, b.cy, b.radius + 10, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress);
        ctx.strokeStyle = state.gateUnlocked ? '#72f1d1' : '#ffd166';
        ctx.lineWidth = 5;
        ctx.shadowColor = state.gateUnlocked ? '#72f1d1' : '#ffd166';
        ctx.shadowBlur = 14;
        ctx.stroke();

        // Exit gate arc (locked amber vs open glowing portal)
        ctx.beginPath();
        ctx.arc(b.cx, b.cy, b.radius, gateAngle - gapRad / 2, gateAngle + gapRad / 2);
        if (state.gateUnlocked) {
          ctx.strokeStyle = p.bg[0];
          ctx.lineWidth = 14;
          ctx.stroke();
          // Glowing gateposts
          for (const side of [-1, 1]) {
            const ga = gateAngle + side * (gapRad / 2);
            const gx = b.cx + Math.cos(ga) * b.radius;
            const gy = b.cy + Math.sin(ga) * b.radius;
            ctx.fillStyle = '#72f1d1';
            ctx.shadowColor = '#72f1d1';
            ctx.shadowBlur = 18;
            ctx.beginPath();
            ctx.arc(gx, gy, 7, 0, Math.PI * 2);
            ctx.fill();
          }
        } else {
          ctx.setLineDash([10, 8]);
          ctx.strokeStyle = '#ffd166';
          ctx.lineWidth = 6;
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
      }

      // Inner decorative acoustic seam
      ctx.save();
      drawDrumPath(b.cx, b.cy, b.radius - 20, b.shape, state.drumAngle);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.stroke();
      ctx.restore();
    } else {
      const b = state.boundary;
      const goalMode = state.config.goalMode || 'race';
      ctx.save(); ctx.strokeStyle = p.accent; ctx.globalAlpha = 0.2; ctx.lineWidth = 2;
      for (let y = 660; y < 1460; y += 104) { ctx.beginPath(); ctx.moveTo(80, y); ctx.lineTo(1000, y); ctx.stroke(); }
      ctx.restore();

      if (goalMode === 'race') {
        ctx.save();
        ctx.strokeStyle = p.accent;
        ctx.lineWidth = 4;
        ctx.setLineDash([16, 12]);
        ctx.globalAlpha = 0.72;
        ctx.beginPath();
        ctx.moveTo(b.left, b.bottom);
        ctx.lineTo(b.right, b.bottom);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = p.accent;
        ctx.font = '700 20px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('FINISH LINE', cx, b.bottom - 14);
        ctx.restore();
      } else if (goalMode === 'escape') {
        const pw = state.config.portalWidth ?? 130;
        ctx.save();
        ctx.strokeStyle = 'rgba(255,255,255,0.18)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(b.left, b.bottom);
        ctx.lineTo(b.right, b.bottom);
        ctx.stroke();
        ctx.strokeStyle = '#72f1d1';
        ctx.shadowColor = '#72f1d1';
        ctx.shadowBlur = 18;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(state.portalX - pw / 2, b.bottom);
        ctx.lineTo(state.portalX + pw / 2, b.bottom);
        ctx.stroke();
        ctx.fillStyle = '#72f1d1';
        ctx.font = '700 18px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('ESCAPE PORTAL', state.portalX, b.bottom - 16);
        ctx.restore();
      }
    }

    // Expanding resonance ripples
    for (const rp of state.ripples) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.strokeStyle = rp.color;
      ctx.globalAlpha = rp.life * 0.45;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }

    for (const node of state.nodes) {
      ctx.save();
      if (kind === 'tongue-drum') {
        if (node.isCenter) {
          // Central lotus/ding tongue
          const cr = node.r * (1 + node.pulse * 0.08);
          ctx.beginPath();
          ctx.arc(node.x, node.y, cr + 3, 0, Math.PI * 2);
          ctx.strokeStyle = '#050810';
          ctx.lineWidth = 5;
          ctx.stroke();

          ctx.shadowColor = node.color;
          ctx.shadowBlur = 8 + node.pulse * 28;
          const cg = ctx.createRadialGradient(node.x - cr * 0.25, node.y - cr * 0.25, 4, node.x, node.y, cr);
          cg.addColorStop(0, node.pulse > 0.15 ? node.color : '#3b5068');
          cg.addColorStop(1, '#182433');
          ctx.fillStyle = cg;
          ctx.beginPath();
          ctx.arc(node.x, node.y, cr, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = node.color;
          ctx.globalAlpha = 0.35 + node.pulse * 0.65;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.globalAlpha = 0.85;
          ctx.fillStyle = '#e8f4ff';
          ctx.font = '700 22px system-ui';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(node.label, node.x, node.y);
        } else {
          // Laser-cut U-shaped steel tongue petal pointing radially
          const a = node.baseAngle + state.drumAngle;
          const w = node.tongueW || 62;
          const l = node.tongueL || 96;
          const hw = w / 2;
          const hl = l / 2;
          const scalePulse = 1 + node.pulse * 0.06;

          ctx.translate(node.x, node.y);
          ctx.rotate(a);
          ctx.scale(scalePulse, scalePulse);

          // Recessed laser-cut U-slit (open at inner base, rounded tip outward)
          ctx.beginPath();
          ctx.moveTo(-hl * 0.72, -hw * 0.86);
          ctx.lineTo(hl * 0.22, -hw);
          ctx.arc(hl * 0.22, 0, hw, -Math.PI / 2, Math.PI / 2);
          ctx.lineTo(-hl * 0.72, hw * 0.86);
          ctx.strokeStyle = '#04070e';
          ctx.lineWidth = 6.5;
          ctx.lineCap = 'round';
          ctx.stroke();

          // Tongue metallic face
          ctx.beginPath();
          ctx.moveTo(-hl * 0.78, -hw * 0.78);
          ctx.lineTo(hl * 0.22, -hw * 0.88);
          ctx.arc(hl * 0.22, 0, hw * 0.88, -Math.PI / 2, Math.PI / 2);
          ctx.lineTo(-hl * 0.78, hw * 0.78);
          ctx.closePath();

          const tg = ctx.createLinearGradient(-hl, -hw, hl, hw);
          tg.addColorStop(0, '#203144');
          tg.addColorStop(1, '#314961');
          ctx.fillStyle = tg;
          ctx.fill();

          // Glowing harmonic highlight on strike
          if (node.pulse > 0.02) {
            ctx.save();
            ctx.globalAlpha = node.pulse * 0.72;
            ctx.fillStyle = node.color;
            ctx.shadowColor = node.color;
            ctx.shadowBlur = 24 * node.pulse;
            ctx.fill();
            ctx.restore();
          }

          const tongueRingColor = (state.config.goalMode === 'race' && node.owner) ? node.owner.color : node.color;
          ctx.strokeStyle = tongueRingColor;
          ctx.globalAlpha = (node.charged ? 0.85 : 0.28) + node.pulse * 0.15;
          ctx.lineWidth = node.charged ? 3 : 2;
          ctx.stroke();

          // Engraved numeral
          ctx.rotate(-a);
          ctx.globalAlpha = 0.72 + node.pulse * 0.28;
          ctx.fillStyle = node.pulse > 0.4 ? '#0c1320' : '#dce8f5';
          ctx.font = '700 17px system-ui';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(node.label, 0, 0);
        }
      } else {
        // Bamboo bar with natural bamboo joint rings
        ctx.shadowColor = node.color;
        ctx.shadowBlur = 10 + node.pulse * 26;
        ctx.fillStyle = node.color;
        ctx.globalAlpha = 0.68 + node.pulse * 0.32;
        const bx = node.x - node.w / 2;
        const by = node.y - node.h / 2 - node.pulse * 2.5;
        const bh = node.h + node.pulse * 5;
        ctx.fillRect(bx, by, node.w, bh);
        ctx.fillStyle = '#fff5d6';
        ctx.globalAlpha = 0.45;
        ctx.fillRect(bx, by, node.w, 2.5);
        // Bamboo segment knots
        ctx.fillStyle = 'rgba(12, 24, 16, 0.45)';
        ctx.fillRect(bx + node.w * 0.22, by, 2.5, bh);
        ctx.fillRect(bx + node.w * 0.78, by, 2.5, bh);
      }
      ctx.restore();
    }
    for (const ball of state.balls) {
      if (ball.trail.length > 1) { ctx.beginPath(); ctx.moveTo(ball.trail[0].x, ball.trail[0].y); for (const pt of ball.trail) ctx.lineTo(pt.x, pt.y); ctx.strokeStyle = ball.color; ctx.globalAlpha = 0.22; ctx.lineWidth = ball.r * 0.8; ctx.stroke(); ctx.globalAlpha = 1; }
      ctx.save();
      if (kind === 'tongue-drum') {
        // Soft drop shadow on the drum surface
        ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
        ctx.beginPath();
        ctx.ellipse(ball.x + 4, ball.y + 9, ball.r * 0.92, ball.r * 0.65, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = ball.color; ctx.shadowColor = ball.color; ctx.shadowBlur = 22;
      ctx.beginPath(); ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2); ctx.fill();
      // 3D striker highlight
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.arc(ball.x - ball.r * 0.3, ball.y - ball.r * 0.3, ball.r * 0.32, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    for (const part of state.particles) { ctx.globalAlpha = part.life; ctx.fillStyle = part.color; ctx.fillRect(part.x, part.y, 5, 5); }
    ctx.globalAlpha = 1;
    if (state.config.showHook !== false) {
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'top'; ctx.fillStyle = '#f5f7ff'; ctx.font = '700 44px system-ui'; ctx.shadowColor = '#000'; ctx.shadowBlur = 14;
      wrap(state.title, cx, 300, 920, 54); ctx.restore();
    }

    // Goal / Race status HUD
    const goalMode = state.config.goalMode || (kind === 'tongue-drum' ? 'escape' : 'race');
    ctx.save();
    ctx.textAlign = 'center';
    if (kind === 'tongue-drum' && goalMode === 'escape') {
      const unlockTarget = Math.min(state.nodes.length, state.config.unlockCount ?? 6);
      const statusText = state.gateUnlocked
        ? 'GATE UNLOCKED — ESCAPE THE SPINNING RIM!'
        : `CHARGE TONGUES  ${Math.min(state.chargedCount, unlockTarget)} / ${unlockTarget}`;
      ctx.fillStyle = state.gateUnlocked ? '#72f1d1' : '#ffd166';
      ctx.font = '700 26px ui-monospace, monospace';
      ctx.fillText(statusText, cx, 1525);
    } else if (kind === 'tongue-drum' && goalMode === 'race') {
      const board = state.balls.map((b) => `${b.name} ${b.score}`).join('   •   ');
      ctx.fillStyle = '#e8f4ff';
      ctx.font = '700 25px ui-monospace, monospace';
      ctx.fillText(board, cx, 1525);
    } else if (kind === 'bamboo-grid' && goalMode === 'race') {
      const targetLaps = state.config.targetLaps ?? 2;
      const board = state.balls.map((b) => `${b.name} ${b.laps}/${targetLaps}`).join('   •   ');
      ctx.fillStyle = '#e8f4ff';
      ctx.font = '700 25px ui-monospace, monospace';
      ctx.fillText(board, cx, 1525);
    } else if (kind === 'bamboo-grid' && goalMode === 'escape') {
      ctx.fillStyle = '#72f1d1';
      ctx.font = '700 25px ui-monospace, monospace';
      ctx.fillText('FIRST BALL INTO THE MOVING PORTAL WINS', cx, 1525);
    }

    // Opening Engagement Prompt ("Guess which ball wins & comment!")
    if (goalMode !== 'endless' && state.balls.length >= 2 && state.elapsed < 2.8 && !state.completed) {
      const fade = state.elapsed > 2.2 ? Math.max(0, 1 - (state.elapsed - 2.2) / 0.6) : 1;
      ctx.save();
      ctx.globalAlpha = fade;
      const boxW = 760;
      const boxH = 104;
      const boxY = 435;
      ctx.fillStyle = 'rgba(8, 14, 24, 0.86)';
      ctx.strokeStyle = p.accent;
      ctx.lineWidth = 2.5;
      ctx.shadowColor = p.accent;
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.roundRect(cx - boxW / 2, boxY, boxW, boxH, 24);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 28px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('GUESS WHICH BALL WINS & COMMENT!', cx, boxY + 34);

      const chipGap = 155;
      const startX = cx - ((state.balls.length - 1) * chipGap) / 2;
      state.balls.slice(0, 4).forEach((b, idx) => {
        const bx = startX + idx * chipGap;
        const by = boxY + 74;
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.arc(bx - 42, by, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = b.color;
        ctx.font = '700 21px ui-monospace, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(b.name, bx - 24, by + 1);
      });
      ctx.restore();
    }

    // Winner Celebration: Confetti + Spotlight Winning Ball Animation
    if (state.completed && state.winner) {
      const sinceWin = Math.max(0, state.elapsed - state.winTime);
      const pop = Math.min(1, sinceWin / 0.35);
      const ease = 1 - Math.pow(1 - pop, 3);
      const winY = 920;

      ctx.save();
      // Subtle focus vignette
      ctx.fillStyle = `rgba(6, 10, 18, ${0.42 * ease})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Rotating celebration rays behind winning ball
      ctx.save();
      ctx.translate(cx, winY);
      ctx.rotate(sinceWin * 1.1);
      for (let i = 0; i < 12; i++) {
        ctx.rotate((Math.PI * 2) / 12);
        ctx.fillStyle = state.winner.color;
        ctx.globalAlpha = 0.14 * ease;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-22, -260 * ease);
        ctx.lineTo(22, -260 * ease);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Animated Zoomed Winning Ball with pulsing halo
      const pulse = 1 + Math.sin(sinceWin * 8) * 0.06;
      const winR = (76 * ease) * pulse;
      ctx.save();
      ctx.shadowColor = state.winner.color;
      ctx.shadowBlur = 45;
      ctx.fillStyle = state.winner.color;
      ctx.beginPath();
      ctx.arc(cx, winY, winR, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      // Specular highlight
      ctx.fillStyle = 'rgba(255,255,255,0.58)';
      ctx.beginPath();
      ctx.arc(cx - winR * 0.3, winY - winR * 0.3, winR * 0.3, 0, Math.PI * 2);
      ctx.fill();
      // Golden Crown above winning ball
      const crownY = winY - winR - 22;
      ctx.fillStyle = '#ffd166';
      ctx.strokeStyle = '#fff5cc';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx - 34, crownY + 14);
      ctx.lineTo(cx - 40, crownY - 18);
      ctx.lineTo(cx - 16, crownY - 2);
      ctx.lineTo(cx, crownY - 26);
      ctx.lineTo(cx + 16, crownY - 2);
      ctx.lineTo(cx + 40, crownY - 18);
      ctx.lineTo(cx + 34, crownY + 14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();

      // Fluttering Confetti Ribbons
      for (const cf of state.confetti) {
        ctx.save();
        ctx.translate(cf.x, cf.y);
        ctx.rotate(cf.rot);
        ctx.globalAlpha = Math.min(1, cf.life);
        ctx.fillStyle = cf.color;
        ctx.fillRect(-cf.w / 2, -cf.h / 2, cf.w, cf.h);
        ctx.restore();
      }

      // Victory Banner Pill
      const bannerY = winY + 115;
      const bannerW = 700;
      const bannerH = 82;
      ctx.fillStyle = 'rgba(8, 15, 24, 0.92)';
      ctx.strokeStyle = state.winner.color;
      ctx.lineWidth = 4;
      ctx.shadowColor = state.winner.color;
      ctx.shadowBlur = 26;
      ctx.beginPath();
      ctx.roundRect(cx - bannerW / 2, bannerY, bannerW, bannerH, 41);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = state.winner.color;
      ctx.font = '800 32px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const verb = goalMode === 'escape' ? 'ESCAPED FIRST!' : 'WINS THE RACE!';
      ctx.fillText(`${state.winner.name} ${verb}  •  ${state.winTime.toFixed(1)}s`, cx, bannerY + bannerH / 2);
      ctx.restore();
    }
    ctx.restore();

    ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = '600 25px ui-monospace, monospace'; ctx.textAlign = 'center';
    ctx.fillText(`${kind === 'tongue-drum' ? 'NOTES' : 'BAMBOO HITS'}  ${state.hits}     •     BALLS  ${state.balls.length}`, cx, 1580);
    ctx.fillStyle = 'rgba(255,255,255,.38)'; ctx.font = '600 18px system-ui'; ctx.fillText('RESONANCE LOOPS', cx, 1700);
  }

  function wrap(text, x, y, maxWidth, lineHeight) {
    let line = '';
    for (const word of text.split(' ')) {
      const next = `${line}${word} `;
      if (ctx.measureText(next).width > maxWidth && line) { ctx.fillText(line.trim(), x, y); y += lineHeight; line = `${word} `; } else line = next;
    }
    if (line.trim()) ctx.fillText(line.trim(), x, y);
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - state.lastTime) / 1000);
    state.lastTime = now;
    if (state.running) step(dt);
    render(); requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  function $(id) { return document.getElementById(id); }

  function updatePlayButton() {
    const btn = $('play');
    if (btn) btn.textContent = state.running ? 'Pause' : 'Play';
    const hint = $('audioHint');
    if (hint) hint.classList.toggle('visible', !state.running);
  }

  function togglePlay() {
    initAudio();
    state.running = !state.running;
    updatePlayButton();
  }

  function syncControlsFromState() {
    const c = state.config;
    const setVal = (id, val, labelId, fmt) => {
      const el = $(id);
      if (el && val !== undefined) el.value = String(val);
      const lbl = labelId && $(labelId);
      if (lbl && val !== undefined) lbl.textContent = fmt ? fmt(val) : String(val);
    };
    const setCheck = (id, val) => { const el = $(id); if (el) el.checked = val !== false; };

    setVal('hookTitleInput', state.title);
    setCheck('showHookToggle', c.showHook);
    setVal('ballCount', c.ballCount ?? 2, 'ballCountVal');
    setVal('ballRadius', c.ballRadius ?? 15, 'ballRadiusVal', (v) => `${v}px`);
    setVal('gravity', c.gravity ?? (kind === 'bamboo-grid' ? 780 : 110), 'gravityVal', (v) => `${v} px/s²`);
    setVal('restitution', c.restitution ?? (kind === 'bamboo-grid' ? 0.72 : 0.94), 'restitutionVal', (v) => Number(v).toFixed(2));
    setVal('tailLength', c.tailLength ?? 20, 'tailLengthVal', (v) => `${v} frames`);
    setVal('scaleSelect', c.scale || 'pentatonic_major');
    setVal('paletteSelect', Number.isInteger(c.palette) ? String(c.palette) : (c.palette || '0'));
    setCheck('particlesToggle', c.particles);

    if (kind === 'bamboo-grid') {
      setVal('goalModeSelect', c.goalMode || 'race');
      setVal('targetLaps', c.targetLaps ?? 2, 'targetLapsVal');
      setVal('portalWidth', c.portalWidth ?? 130, 'portalWidthVal', (v) => `${v}px`);
      setVal('cols', c.cols ?? 7, 'colsVal');
      setVal('rows', c.rows ?? 7, 'rowsVal');
      setVal('barWidth', c.barWidth ?? 72, 'barWidthVal', (v) => `${v}px`);
      setVal('swaySpeed', c.swaySpeed ?? 1.1, 'swaySpeedVal', (v) => `${Number(v).toFixed(2)}x`);
    } else {
      setVal('goalModeSelect', c.goalMode || 'escape');
      setVal('gapSize', c.gapSize ?? 42, 'gapSizeVal', (v) => `${v}°`);
      setVal('unlockCount', c.unlockCount ?? 6, 'unlockCountVal');
      setVal('boundarySelect', c.boundary || 'circle');
      setVal('nodeCount', c.nodeCount ?? 13, 'nodeCountVal');
      setVal('fieldRadius', c.fieldRadius ?? 430, 'fieldRadiusVal', (v) => `${v}px`);
      setVal('rotSpeed', c.rotSpeed ?? 0.35, 'rotSpeedVal', (v) => `${Number(v).toFixed(2)} rad/s`);
    }
  }

  function bindRange(id, labelId, key, { rebuild = false, fmt = (v) => String(v), parse = Number } = {}) {
    const el = $(id);
    if (!el) return;
    el.addEventListener('input', () => {
      const val = parse(el.value);
      const lbl = labelId && $(labelId);
      if (lbl) lbl.textContent = fmt(val);
      const nextConfig = { ...state.config, [key]: val };
      if (rebuild) {
        setConfig({ seed: state.seed, title: state.title, config: nextConfig });
      } else {
        state.config = nextConfig;
      }
    });
  }

  function bindSelect(id, key, { rebuild = true, parse = (v) => v } = {}) {
    const el = $(id);
    if (!el) return;
    el.addEventListener('change', () => {
      const nextConfig = { ...state.config, [key]: parse(el.value) };
      if (rebuild) {
        setConfig({ seed: state.seed, title: state.title, config: nextConfig });
      } else {
        state.config = nextConfig;
      }
    });
  }

  const playBtn = $('play');
  if (playBtn) playBtn.addEventListener('click', togglePlay);
  const recordBtn = $('recordBtn');
  if (recordBtn) {
    let browserRecorder = null;
    let browserChunks = [];
    recordBtn.addEventListener('click', () => {
      if (browserRecorder && browserRecorder.state !== 'inactive') {
        browserRecorder.stop();
        recordBtn.textContent = 'Record & Download WebM';
        recordBtn.classList.remove('recording');
        return;
      }
      initAudio();
      if (!state.running) togglePlay();
      const videoStream = canvas.captureStream(60);
      const audioTracks = state.mediaDest ? state.mediaDest.stream.getAudioTracks() : [];
      const combined = new MediaStream([...videoStream.getVideoTracks(), ...audioTracks]);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
          ? 'video/webm;codecs=vp8,opus'
          : 'video/webm';
      browserChunks = [];
      browserRecorder = new MediaRecorder(combined, { mimeType, videoBitsPerSecond: 10_000_000 });
      browserRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) browserChunks.push(event.data);
      };
      browserRecorder.onstop = () => {
        const blob = new Blob(browserChunks, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `${kind || 'simulation'}-seed-${state.seed}.webm`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      };
      browserRecorder.start(250);
      recordBtn.textContent = 'Stop & Save WebM';
      recordBtn.classList.add('recording');
    });
  }
  const canvasWrapper = $('canvasWrapper');
  if (canvasWrapper) canvasWrapper.addEventListener('click', togglePlay);
  const sidebarToggle = $('sidebarToggle');
  if (sidebarToggle && $('sidebar')) {
    sidebarToggle.addEventListener('click', () => $('sidebar').classList.toggle('open'));
  }

  const presetEl = $('preset');
  if (presetEl) {
    presetEl.addEventListener('change', (event) => {
      const preset = presets.find((item) => item.day === Number(event.target.value));
      if (preset) {
        setConfig({ seed: 1000 + preset.day, title: preset.title, config: preset.config });
        const ctaEl = $('ctaText');
        if (ctaEl && preset.cta) ctaEl.textContent = preset.cta;
      }
    });
  }

  const resetBtn = $('resetBtn');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      setConfig({ seed: state.seed, title: state.title, config: state.config });
    });
  }

  const randomBtn = $('randomSeedBtn');
  if (randomBtn) {
    randomBtn.addEventListener('click', () => {
      const nextSeed = Math.floor(Math.random() * 90000) + 1000;
      setConfig({ seed: nextSeed, title: state.title, config: state.config });
    });
  }

  const hookInput = $('hookTitleInput');
  if (hookInput) {
    hookInput.addEventListener('input', () => { state.title = hookInput.value; });
  }
  const showHookToggle = $('showHookToggle');
  if (showHookToggle) {
    showHookToggle.addEventListener('change', () => { state.config.showHook = showHookToggle.checked; });
  }
  const particlesToggle = $('particlesToggle');
  if (particlesToggle) {
    particlesToggle.addEventListener('change', () => { state.config.particles = particlesToggle.checked; });
  }

  bindRange('ballCount', 'ballCountVal', 'ballCount', { rebuild: true });
  bindRange('ballRadius', 'ballRadiusVal', 'ballRadius', { rebuild: true, fmt: (v) => `${v}px` });
  bindRange('gravity', 'gravityVal', 'gravity', { rebuild: false, fmt: (v) => `${v} px/s²` });
  bindRange('restitution', 'restitutionVal', 'restitution', { rebuild: false, fmt: (v) => v.toFixed(2) });
  bindRange('tailLength', 'tailLengthVal', 'tailLength', { rebuild: false, fmt: (v) => `${v} frames` });
  bindSelect('scaleSelect', 'scale', { rebuild: true });
  bindSelect('paletteSelect', 'palette', { rebuild: true, parse: (v) => (/^\d+$/.test(v) ? Number(v) : v) });

  bindSelect('goalModeSelect', 'goalMode', { rebuild: true });
  if (kind === 'bamboo-grid') {
    bindRange('targetLaps', 'targetLapsVal', 'targetLaps', { rebuild: true });
    bindRange('portalWidth', 'portalWidthVal', 'portalWidth', { rebuild: false, fmt: (v) => `${v}px` });
    bindRange('cols', 'colsVal', 'cols', { rebuild: true });
    bindRange('rows', 'rowsVal', 'rows', { rebuild: true });
    bindRange('barWidth', 'barWidthVal', 'barWidth', { rebuild: true, fmt: (v) => `${v}px` });
    bindRange('swaySpeed', 'swaySpeedVal', 'swaySpeed', { rebuild: false, fmt: (v) => `${v.toFixed(2)}x` });
  } else {
    bindRange('gapSize', 'gapSizeVal', 'gapSize', { rebuild: false, fmt: (v) => `${v}°` });
    bindRange('unlockCount', 'unlockCountVal', 'unlockCount', { rebuild: true });
    bindSelect('boundarySelect', 'boundary', { rebuild: true });
    bindRange('nodeCount', 'nodeCountVal', 'nodeCount', { rebuild: true });
    bindRange('fieldRadius', 'fieldRadiusVal', 'fieldRadius', { rebuild: true, fmt: (v) => `${v}px` });
    bindRange('rotSpeed', 'rotSpeedVal', 'rotSpeed', { rebuild: false, fmt: (v) => `${v.toFixed(2)} rad/s` });
  }

  setConfig({ seed: defaultSetup.seed || 1001, title: defaultSetup.title || '', config: defaultSetup.config || {} });
  if ($('ctaText') && defaultSetup.cta) $('ctaText').textContent = defaultSetup.cta;

  window.__SIM_API__ = {
    getDailyPresets: () => presets,
    getDefaultSetup: () => defaultSetup,
    loadConfig: (payload) => { initAudio(); setConfig(payload); },
    start: () => { initAudio(); state.running = true; },
    getState: () => ({
      elapsed: state.elapsed,
      bounceCount: state.hits,
      completed: state.completed,
      winner: state.winner ? state.winner.name : null,
      activeRings: state.nodes.length,
      ballCount: state.balls.length
    }),
    dryRun: ({ seed, config, maxSeconds = 12 }) => {
      const wasRunning = state.running; state.running = false; setConfig({ seed, title: '', config }); state.running = true;
      const frames = Math.ceil(maxSeconds * 60);
      for (let frame = 0; frame < frames; frame++) {
        step(1 / 60);
        if (state.completed) break;
      }
      const result = {
        elapsed: state.elapsed,
        bounceCount: state.hits,
        completed: state.completed,
        winner: state.winner ? state.winner.name : null,
        activeRings: state.nodes.length,
        ballCount: state.balls.length
      };
      state.running = wasRunning; state.elapsed = 0; state.hits = 0; state.completed = false; state.winner = null;
      return result;
    },
    startCapture: () => {
      initAudio();
      const video = canvas.captureStream(60);
      const tracks = state.mediaDest ? state.mediaDest.stream.getAudioTracks() : [];
      state.recorder = new MediaRecorder(new MediaStream([...video.getVideoTracks(), ...tracks]), { mimeType: 'video/webm;codecs=vp8,opus', videoBitsPerSecond: 14000000 });
      state.chunks = []; state.recorder.ondataavailable = (event) => { if (event.data.size) state.chunks.push(event.data); };
      state.recorder.start(250); state.running = true;
    },
    stopCaptureBase64: () => new Promise((resolve) => {
      if (!state.recorder || state.recorder.state === 'inactive') return resolve('');
      state.recorder.onstop = async () => {
        const bytes = new Uint8Array(await new Blob(state.chunks, { type: 'video/webm' }).arrayBuffer());
        let binary = ''; for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        resolve(btoa(binary));
      };
      state.recorder.stop(); state.running = false;
    })
  };
})();
