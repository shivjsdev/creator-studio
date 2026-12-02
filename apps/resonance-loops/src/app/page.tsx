import Link from 'next/link';
import { SIMULATIONS, SOCIAL_LINKS } from '@/lib/simulations';
import { SimulationPreviewCard } from '@/components/SimulationPreviewCard';

export default function HomePage() {
  return (
    <div className="page-shell">
      <header className="hero-card">
        <div className="rings" aria-hidden="true" />
        <h1 className="hero-title">Resonance Loops</h1>
        <div className="hero-handle">@resonanceloops</div>
        <p className="hero-desc">
          Daily procedural audiovisual physics simulations—where every bounce plays the next note
          and rotating geometry shapes the melody.
        </p>

        <nav className="social-links" aria-label="Social Media Channels">
          {SOCIAL_LINKS.map((item) => (
            <a
              key={item.label}
              className="social-link"
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              <span className="social-dot" style={{ backgroundColor: item.color }} />
              <span>{item.label}</span>
            </a>
          ))}
        </nav>
      </header>

      <main>
        <div className="section-header">
          <div>
            <h2>Interactive Simulations</h2>
            <p>Explore live previews below or open any simulation in full-screen with audio.</p>
          </div>
          <p>{SIMULATIONS.length} simulations</p>
        </div>

        <section className="sim-grid" aria-label="Simulation Previews">
          {SIMULATIONS.map((sim) => (
            <SimulationPreviewCard key={sim.id} sim={sim} />
          ))}
        </section>
      </main>

      <footer className="site-footer">
        <span>&copy; {new Date().getFullYear()} Resonance Loops (@resonanceloops)</span>
        <div className="footer-links">
          <Link href="/privacy">Privacy Policy</Link>
          <Link href="/terms">Terms of Service</Link>
        </div>
      </footer>
    </div>
  );
}
