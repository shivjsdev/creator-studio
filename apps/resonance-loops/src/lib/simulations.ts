export interface SimulationInfo {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  accent: string;
  tags: string[];
  iframePath: string;
}

export const SOCIAL_LINKS = [
  {
    label: 'YouTube Shorts',
    handle: '@resonance-loops',
    url: 'https://www.youtube.com/@resonance-loops',
    color: '#ff4d4d'
  },
  {
    label: 'Instagram Reels',
    handle: '@resonance_loops',
    url: 'https://www.instagram.com/resonance_loops',
    color: '#e1306c'
  },
  {
    label: 'TikTok',
    handle: '@resonance_loops',
    url: 'https://www.tiktok.com/@resonance_loops',
    color: '#00f5d4'
  },
  {
    label: 'Facebook Reels',
    handle: '@resonanceloops',
    url: 'https://www.facebook.com/resonanceloops',
    color: '#3b82f6'
  }
] as const;

export const SIMULATIONS: SimulationInfo[] = [
  {
    id: 'orbiting-rings',
    name: 'Orbiting Rings',
    subtitle: '60 FPS Physics & Ring Escape',
    description:
      'Bouncing balls inside rotating geometric rings with Gap Escape & Hit-Counter modes, multiplier spawns, motion tails, and bounce webs.',
    accent: '#6ee7ff',
    tags: ['6 Shapes', '10 Instruments', 'Multiplier Spawns'],
    iframePath: '/simulations/orbiting-rings/index.html'
  },
  {
    id: 'tongue-drum-field',
    name: 'Tongue Drum Field',
    subtitle: 'Resonant Steel-Tongue Nodes',
    description:
      'Tuned steel-tongue nodes arranged inside circular or hexagonal boundaries; drifting balls collide with nodes to weave layered melodies.',
    accent: '#72f1d1',
    tags: ['Circle & Hex', '5 Scales', 'Steel Drum Synth'],
    iframePath: '/simulations/tongue-drum-field/index.html'
  },
  {
    id: 'bamboo-rain',
    name: 'Bamboo Rain',
    subtitle: 'Hollow Pitched Bamboo Grid',
    description:
      'Falling balls cascade through a configurable bamboo chime grid, turning gravity and collisions into hollow, organic rhythms.',
    accent: '#b8f2a1',
    tags: ['Bamboo Grid', 'Hollow Chimes', 'Gravity Cascade'],
    iframePath: '/simulations/bamboo-rain/index.html'
  },
  {
    id: 'math-patterns-3d',
    name: '3D Math Patterns',
    subtitle: 'Exponential Number Line & Multiples',
    description:
      'A 3D vertical number line that zooms out exponentially as cascading curved arcs connect multiples of 2, 3, 4..., culminating in a top-down camera reveal.',
    accent: '#c4b5fd',
    tags: ['3D Camera', 'Multiples Arcs', 'Top-Down Reveal'],
    iframePath: '/simulations/math-patterns-3d/index.html'
  },
  {
    id: 'chakra-mandala-3d',
    name: 'Chakra Mandala Stack 3D',
    subtitle: '7 Vertical Counter-Rotating Mandalas',
    description:
      'Seven luminous chakra mandala layers aligned vertically along a glowing central energy pillar, each rotating at its own direction and speed as the camera ascends.',
    accent: '#d8b4fe',
    tags: ['7 Chakra Layers', 'Bottom-to-Top Camera', 'Solfeggio Synth'],
    iframePath: '/simulations/chakra-mandala-3d/index.html'
  },
  {
    id: 'corner-reflector',
    name: 'Corner Reflector',
    subtitle: '40°–100° Rainbow Mirror Sweep',
    description:
      'Glowing rainbow balls drop sequentially into a hinged V-mirror sweeping linearly from 40° to 100°, playing a melodic arpeggio as 60° and 90° bounce straight back.',
    accent: '#38e8ff',
    tags: ['40°–100° Sweep', 'Hinged Mirror', 'Melodic Stagger'],
    iframePath: '/simulations/corner-reflector/index.html'
  }
];
