# Creator Studio (`shivjsdev/creator-studio`)

Multi-brand Turborepo + Next.js monorepo for managing multiple social media channels, each with its own publicly hosted website and a central local-only **Social Media Manager** for content generation, multi-account publishing, and analytics.

## Monorepo Structure

```text
apps/
  resonance-loops/       # Public Next.js website for @resonanceloops (deployed on Vercel)
  social-media-manager/  # Local-only Next.js studio, video generator, and multi-account publisher
```

- **Brand / Channel Websites (`apps/<brand-slug>`)**: Each social media brand gets its own Next.js app in `apps/` deployed publicly to Vercel, featuring its landing page, social links, legal pages, and interactive content.
- **Social Media Manager (`apps/social-media-manager`)**: Runs locally only (`http://localhost:4173`). Manages per-account credentials (`data/accounts.json`, gitignored), themes, target audiences, public website URLs, video generation, scheduled uploads, and view analytics across all accounts.

## Quick Start

```bash
npm install

# Run all apps in development
npm run dev

# Or run individually
npm run dev:web      # Resonance Loops public site (http://localhost:3000)
npm run dev:manager  # Social Media Manager local studio (http://localhost:4173)

# Build all apps
npm run build
```

## Multi-Account CLI Usage

Scripts in `apps/social-media-manager/scripts/` default to `activeAccountId` in `data/accounts.json` and accept `--account <id>`:

```bash
npm run status
npm run generate:daily
npm run upload:latest -- --account resonance-loops
```
