import Link from 'next/link';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacy Policy — Resonance Loops'
};

export default function PrivacyPage() {
  return (
    <div className="legal-shell">
      <main className="legal-card">
        <Link className="btn-secondary" href="/" style={{ marginBottom: 20 }}>
          &larr; Back to Resonance Loops
        </Link>
        <h1>Privacy Policy</h1>
        <p className="legal-meta">
          Last updated: November 28, 2026 &bull; Resonance Loops (@resonanceloops)
        </p>

        <h2>1. Overview</h2>
        <p>
          Resonance Loops (&quot;we&quot;, &quot;our&quot;) operates automated publishing tools for
          our own official social media channels (@resonanceloops). We respect your privacy and do
          not sell, rent, or trade personal data.
        </p>

        <h2>2. Data We Collect</h2>
        <p>
          This application is used solely by the channel owner to publish original audiovisual
          physics simulations to connected social media accounts (YouTube, Instagram, Facebook, and
          TikTok). We do not collect, store, or process personal data from third-party users or
          visitors.
        </p>

        <h2>3. Third-Party Platform APIs</h2>
        <p>
          When publishing content, the application authenticates directly with official platform APIs
          (including TikTok Content Posting API, YouTube Data API, and Meta Graph API) using OAuth
          tokens stored locally by the channel owner. Usage of those platforms is governed by their
          respective privacy policies.
        </p>

        <h2>4. Contact</h2>
        <p>
          If you have questions about this Privacy Policy, you can reach us via our official
          @resonanceloops social channels.
        </p>
      </main>
    </div>
  );
}
