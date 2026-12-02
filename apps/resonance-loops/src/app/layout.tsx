import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Resonance Loops — Procedural Audiovisual Physics',
  description:
    'Daily procedural audiovisual physics simulations—where every bounce plays the next note and rotating geometry shapes the melody.'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
