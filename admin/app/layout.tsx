import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';

import './globals.css';

// The app's brand fonts, served from the dashboard itself (CSP: font-src 'self').
const manrope = localFont({
  src: [
    { path: './fonts/Manrope_500Medium.ttf', weight: '500', style: 'normal' },
    { path: './fonts/Manrope_700Bold.ttf', weight: '700', style: 'normal' },
    { path: './fonts/Manrope_800ExtraBold.ttf', weight: '800', style: 'normal' },
  ],
  variable: '--font-sans',
  display: 'swap',
});

const bricolage = localFont({
  src: [{ path: './fonts/BricolageGrotesque_700Bold.ttf', weight: '700', style: 'normal' }],
  variable: '--font-display',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Dispatch admin',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#141c4d' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${manrope.variable} ${bricolage.variable}`}>
      <body>{children}</body>
    </html>
  );
}
