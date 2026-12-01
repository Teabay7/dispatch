'use client';

import { useActionState, useRef, useState, type ReactNode } from 'react';

import { typedMatches, type Confirmation } from '@/lib/confirm';
import type { ActionResult } from '@/lib/types';

type Props = {
  action: (prev: ActionResult, form: FormData) => Promise<ActionResult>;
  submitLabel: string;
  /** Builds the confirmation from the form's current values; null = not ready. */
  build: (values: Record<string, string>) => Confirmation | { error: string };
  children: ReactNode;
};

/** Like ConfirmForm, but the confirmation depends on what the admin typed. */
export function LiveConfirmForm({ action, submitLabel, build, children }: Props) {
  const [state, formAction, pending] = useActionState<ActionResult, FormData>(action, {});
  const formRef = useRef<HTMLFormElement>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [typed, setTyped] = useState('');

  function review() {
    const form = formRef.current;
    if (!form || !form.reportValidity()) return;
    const values: Record<string, string> = {};
    new FormData(form).forEach((v, k) => (values[k] = String(v)));
    const built = build(values);
    if ('error' in built) {
      setProblem(built.error);
      return;
    }
    setProblem(null);
    setTyped('');
    setConfirmation(built);
  }

  return (
    <form ref={formRef} action={formAction} className="inline" onChange={() => setConfirmation(null)}>
      {children}
      <input type="hidden" name="_confirmed" value={confirmation ? 'yes' : 'no'} />
      {!confirmation ? (
        <button type="button" className="danger" onClick={review}>
          {submitLabel}…
        </button>
      ) : (
        <div className="confirm" role="alertdialog" aria-label={confirmation.title}>
          <strong>{confirmation.title}</strong>
          {confirmation.lines.map((l) => (
            <span key={l}>{l}</span>
          ))}
          {confirmation.typeToConfirm ? (
            <label>
              Type {confirmation.typeToConfirm} to confirm
              <input value={typed} onChange={(e) => { e.stopPropagation(); setTyped(e.target.value); }} autoComplete="off" />
            </label>
          ) : null}
          <div className="inline">
            <button className="danger" disabled={pending || !typedMatches(typed, confirmation.typeToConfirm)}>
              {pending ? 'Working…' : 'Confirm'}
            </button>
            <button type="button" className="secondary" onClick={() => setConfirmation(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {problem ? <span className="error">{problem}</span> : null}
      {state.ok ? <span className="ok">{state.ok}</span> : null}
      {state.error ? <span className="error">{state.error}</span> : null}
    </form>
  );
}
