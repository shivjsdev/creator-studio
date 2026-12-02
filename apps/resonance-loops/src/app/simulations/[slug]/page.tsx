import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SIMULATIONS } from '@/lib/simulations';

export function generateStaticParams() {
  return SIMULATIONS.map((sim) => ({ slug: sim.id }));
}

export default async function SimulationPage({
  params
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const sim = SIMULATIONS.find((s) => s.id === slug);
  if (!sim) notFound();

  return (
    <div className="viewer-shell">
      <header className="viewer-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Link className="btn-secondary" href="/">
            &larr; All Simulations
          </Link>
          <div>
            <strong style={{ fontSize: 15 }}>{sim.name}</strong>
            <span style={{ marginLeft: 10, fontSize: 12, color: sim.accent }}>
              {sim.subtitle}
            </span>
          </div>
        </div>
        <a
          className="btn-secondary"
          href={sim.iframePath}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open Raw Canvas
        </a>
      </header>
      <iframe
        className="viewer-frame"
        src={sim.iframePath}
        title={sim.name}
        allow="autoplay"
      />
    </div>
  );
}
