'use client';

import { useActionState, useState, type ReactNode } from 'react';

import { typedMatches, type Confirmation } from '@/lib/confirm';
import type { ActionResult } from '@/lib/types';

type Props = {
  action: (prev: ActionResult, form: FormData) => Promise<ActionResult>;
  submitLabel: string;
  /** Shown before the action runs: exactly what will happen. */
  confirmation?: Confirmation;
  danger?: boolean;
  children?: ReactNode;
};

/** A form whose dangerous actions need a second, explicit confirmation. */
export function ConfirmForm({ action, submitLabel, confirmation, danger = false, children }: Props) {
  const [state, formAction, pending] = useActionState<ActionResult, FormData>(action, {});
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState('');

  return (
    <form action={formAction} className="inline">
      {children}
      <input type="hidden" name="_confirmed" value={confirmation ? (confirming ? 'yes' : 'no') : 'yes'} />
      {confirmation && !confirming ? (
        <button type="button" className={danger ? 'danger' : undefined} onClick={() => setConfirming(true)}>
          {submitLabel}…
        </button>
      ) : null}
      {confirmation && confirming ? (
        <div className="confirm" role="alertdialog" aria-label={confirmation.title}>
          <strong>{confirmation.title}</strong>
          {confirmation.lines.map((l) => (
            <span key={l}>{l}</span>
          ))}
          {confirmation.typeToConfirm ? (
            <label>
              Type {confirmation.typeToConfirm} to confirm
              <input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
            </label>
          ) : null}
          <div className="inline">
            <button
              className={danger ? 'danger' : undefined}
              disabled={pending || !typedMatches(typed, confirmation.typeToConfirm)}
            >
              {pending ? 'Working…' : `Yes, ${submitLabel.toLowerCase()}`}
            </button>
            <button type="button" className="secondary" onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      {!confirmation ? <button disabled={pending}>{pending ? 'Working…' : submitLabel}</button> : null}
      {state.ok ? <span className="ok">{state.ok}</span> : null}
      {state.error ? <span className="error">{state.error}</span> : null}
    </form>
  );
}
