'use client';

import { useState } from 'react';

import { revealAccount } from './actions';

/** Shows the full number for 30 seconds. Every reveal is logged under the admin's name. */
export function Reveal({ accountId, masked }: { accountId: string; masked: string }) {
  const [shown, setShown] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <span>
      <code>{shown ?? masked}</code>{' '}
      {shown ? null : (
        <button
          type="button"
          className="secondary"
          onClick={async () => {
            const r = await revealAccount(accountId);
            setError(r.error ?? null);
            if (r.value) {
              setShown(r.value);
              setTimeout(() => setShown(null), 30_000);
            }
          }}
        >
          Reveal
        </button>
      )}
      {error ? <span className="error"> {error}</span> : null}
    </span>
  );
}
