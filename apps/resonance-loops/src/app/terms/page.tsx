import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Terms of Service — Resonance Loops'
};

export default function TermsPage() {
  return (
    <div className="legal-shell">
      <main className="legal-card">
        <Link className="btn-secondary" href="/" style={{ marginBottom: 20 }}>
          &larr; Back to Resonance Loops
        </Link>
        <h1>Terms of Service</h1>
        <p className="legal-meta">
          Last updated: November 28, 2026 &bull; Resonance Loops (@resonanceloops)
        </p>

        <h2>1. Acceptance of Terms</h2>
        <p>
          By accessing this page or interacting with Resonance Loops (@resonanceloops) content, you
          agree to these Terms of Service.
        </p>

        <h2>2. Purpose of the Application</h2>
        <p>
          Resonance Loops is an internal content-creation and publishing tool used by its owner to
          generate and upload original procedural audiovisual physics videos to @resonanceloops
          social media channels.
        </p>

        <h2>3. Intellectual Property</h2>
        <p>
          All generated videos, audio, and branding published under Resonance Loops (@resonanceloops)
          are the original work of the channel owner unless otherwise noted.
        </p>

        <h2>4. Disclaimer</h2>
        <p>
          This service and its content are provided &quot;as is&quot; without warranties of any
          kind. We may update these Terms at any time by posting a revised version on this page.
        </p>
      </main>
    </div>
  );
}
