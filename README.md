# resonance-loops (`@resonanceloops`)

Procedural audiovisual physics simulations and automated daily short-form video generator.

## Social Media Branding
- **Account Name:** Resonance Loops
- **Handle:** `@resonanceloops` (backups: `@resonanceloops.fm`, `@sonicorbit`, `@pulsegeometry`)

## Features
- **Interactive simulations** live in `simulations/<name>/index.html`. The current simulation is [Orbiting Rings](simulations/orbiting-rings/index.html): HTML5 Canvas + Web Audio, 60 FPS fixed-timestep physics, six shape types, Gap Escape & Hit-Counter modes, multiplier spawns, motion tails, bounce webs, 30 daily presets, and browser WebM recording.
- **Tongue Drum Field** ([page](simulations/tongue-drum-field/index.html)) puts tuned steel-tongue nodes inside circular or hexagonal boundaries; moving balls collide with the nodes to play layered, resonant notes.
- **Bamboo Rain** ([page](simulations/bamboo-rain/index.html)) sends falling balls through a configurable bamboo grid, with each impact playing its own hollow pitched tone.
- **On-Demand Daily 3-Platform Video Generator ([scripts/daily-generator.mjs](scripts/daily-generator.mjs))**:
  - Selects a simulation with `--simulation`; each simulation tracks its rendered runs independently in `output/<name>/history.json` and enters seeded Remix mode after its presets are used.
  - Outputs **4 platform-optimized `.mp4` files** per run in `output/<name>/DayXX_<slug>/`:
    - `youtube_shorts.mp4` (`1080×1920` @ `60 fps`)
    - `instagram_reels.mp4` (`1080×1920` @ `30 fps`)
    - `tiktok.mp4` (`1080×1920` @ `60 fps`)
    - `facebook_reels.mp4` (`1080×1920` @ `60 fps`)
  - Writes `meta.json` with separate `title`, `description`, `hashtags`, and `ctaText` fields, plus simulation settings and output files for future auto-posting scripts.

## Usage
```bash
# Install Playwright & Chromium once
npm install
npx playwright install chromium

# Start the Studio Landing Page & Social Upload Status Dashboard
npm run serve
# Then open http://127.0.0.1:4173/

# Check produced videos and social media upload status in the terminal
npm run status

# Common video recording utility (record one simulation or --all)
npm run record -- --simulation orbiting-rings
npm run record -- --all

# Verify a simulation's daily presets
npm run verify:presets -- --simulation orbiting-rings
npm run verify:tongue-drum
npm run verify:bamboo-rain

# Generate today's non-repeating videos for a chosen simulation
npm run generate:daily -- --simulation orbiting-rings
npm run generate:tongue-drum
npm run generate:bamboo-rain

# Optional: generate a specific day or cap duration for testing
node scripts/daily-generator.mjs --simulation orbiting-rings --day 1 --max-seconds 15
```

To add another simulation, create `simulations/<lowercase-name>/index.html` and expose the same `window.__SIM_API__` methods used by Orbiting Rings (`getDailyPresets`, `loadConfig`, `dryRun`, `startCapture`, `getState`, and `stopCaptureBase64`). Then pass its folder name to the generator and verifier.
