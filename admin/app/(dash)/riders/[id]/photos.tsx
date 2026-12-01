'use client';

import { useState } from 'react';

import { openPhotos } from '../actions';

/** Photos load only on request (each view is logged) and the links expire in 60 seconds. */
export function KycPhotos({ riderId }: { riderId: string }) {
  const [urls, setUrls] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="card">
      <h2>ID photo and selfie</h2>
      <p className="muted">Opening them is recorded in the audit log under your name.</p>
      <button
        className="secondary"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const r = await openPhotos(riderId);
          setBusy(false);
          setError(r.error ?? null);
          setUrls(r.urls ?? []);
        }}
      >
        Show photos
      </button>
      {error ? <p className="error">{error}</p> : null}
      <div className="grid">
        {urls.map((u, i) => (
          <img key={u} src={u} alt={i === 0 ? 'ID photo' : 'Selfie'} referrerPolicy="no-referrer" style={{ maxWidth: '100%' }} />
        ))}
      </div>
    </div>
  );
}
