'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { SimulationInfo } from '@/lib/simulations';

export function SimulationPreviewCard({ sim }: { sim: SimulationInfo }) {
  const [livePreview, setLivePreview] = useState(true);

  return (
    <article className="sim-card">
      <div className="sim-preview-box">
        {livePreview ? (
          <iframe
            className="sim-preview-frame"
            src={sim.iframePath}
            title={`${sim.name} live preview`}
            loading="lazy"
            scrolling="no"
          />
        ) : (
          <div
            style={{
              height: '100%',
              display: 'grid',
              placeItems: 'center',
              color: 'var(--muted)',
              fontSize: 13
            }}
          >
            Preview paused
          </div>
        )}
        <span className="sim-preview-badge" style={{ borderColor: `${sim.accent}55` }}>
          Interactive Preview
        </span>
      </div>

      <div className="sim-body">
        <div className="sim-title-row">
          <h3 className="sim-title">{sim.name}</h3>
        </div>
        <div className="sim-subtitle" style={{ color: sim.accent }}>
          {sim.subtitle}
        </div>
        <p className="sim-desc">{sim.description}</p>
        <div className="sim-tags">
          {sim.tags.map((tag) => (
            <span key={tag} className="sim-tag">
              {tag}
            </span>
          ))}
        </div>
        <div className="sim-actions">
          <Link className="btn-primary" href={`/simulations/${sim.id}`}>
            Open Full Simulation
          </Link>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => setLivePreview((prev) => !prev)}
          >
            {livePreview ? 'Pause' : 'Play'}
          </button>
        </div>
      </div>
    </article>
  );
}
