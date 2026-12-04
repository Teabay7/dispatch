type LogoProps = {
  /** Height of the mark in px; the wordmark scales with it. */
  size?: number;
  /** `deep` is for the adire-deep sidebar: white D, light laterite dash. */
  tone?: 'light' | 'deep';
};

/** The app's dash mark (a forward stroke leaving a solid D) and the "dispatch" wordmark. */
export function Logo({ size = 28, tone = 'light' }: LogoProps) {
  const d = tone === 'deep' ? 'var(--on-deep)' : 'var(--adire)';
  const dash = tone === 'deep' ? 'var(--on-deep-dash)' : 'var(--laterite)';
  const ink = tone === 'deep' ? 'var(--on-deep)' : 'var(--ink)';
  return (
    <span role="img" aria-label="Dispatch" style={{ display: 'inline-flex', alignItems: 'center', gap: size * 0.2 }}>
      <svg width={(size * 51.6) / 40} height={size} viewBox="2.4 12 51.6 40" aria-hidden="true">
        <path fill={dash} d="M5 27h15l-2.6 10H2.4z" />
        <path fill={d} fillRule="evenodd" d="M23 12h11a20 20 0 0 1 0 40H23zM31 22h3a10 10 0 0 1 0 20h-3z" />
      </svg>
      <span
        aria-hidden="true"
        style={{
          font: `700 ${size * 0.92}px/${size * 1.1}px var(--display)`,
          letterSpacing: -size * 0.02,
          color: ink,
        }}
      >
        dispatch
      </span>
    </span>
  );
}
