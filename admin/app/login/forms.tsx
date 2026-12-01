'use client';

import { useActionState, useState } from 'react';

import {
  requestCode,
  startEnrol,
  startOver,
  verifyAuthenticator,
  verifyCode,
  type EnrolState,
  type LoginState,
} from './actions';

export function PhoneForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(requestCode, {});
  return (
    <form action={action} className="card">
      <h1>Dispatch admin</h1>
      <label>
        Phone number
        <input name="phone" inputMode="tel" autoComplete="tel" placeholder="0803 123 4567" required />
      </label>
      <p />
      <button disabled={pending}>{pending ? 'Sending…' : 'Send code'}</button>
      {state.message ? <p className="ok">{state.message}</p> : null}
      {state.error ? <p className="error">{state.error}</p> : null}
      {state.message ? <p className="muted">Reload the page to enter the code.</p> : null}
    </form>
  );
}

export function CodeForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(verifyCode, {});
  return (
    <div className="card">
      <h1>Enter the SMS code</h1>
      <form action={action}>
        <label>
          6-digit code
          <input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required />
        </label>
        <p />
        <button disabled={pending}>{pending ? 'Checking…' : 'Continue'}</button>
        {state.error ? <p className="error">{state.error}</p> : null}
      </form>
      <form action={startOver}>
        <p />
        <button className="secondary">Use another number</button>
      </form>
    </div>
  );
}

export function MfaEnrol() {
  const [enrol, setEnrol] = useState<EnrolState>({});
  const [busy, setBusy] = useState(false);
  const [state, action, pending] = useActionState<LoginState, FormData>(verifyAuthenticator, {});
  if (!enrol.factorId) {
    return (
      <div className="card">
        <h1>Set up your authenticator</h1>
        <p>
          Admins need a second step: a 6-digit code from an authenticator app (for example Google Authenticator or
          Microsoft Authenticator) on a phone only you use.
        </p>
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setEnrol(await startEnrol());
            setBusy(false);
          }}
        >
          Show the QR code
        </button>
        {enrol.error ? <p className="error">{enrol.error}</p> : null}
      </div>
    );
  }
  return (
    <form action={action} className="card">
      <h1>Scan this code</h1>
      {/* The QR code holds your secret: don't screenshot or share it. */}
      <img src={enrol.qr} alt="Authenticator QR code" width={200} height={200} />
      <p className="muted">
        Can't scan? Enter this key in the app: <code>{enrol.secret}</code>
      </p>
      <input type="hidden" name="factorId" value={enrol.factorId} />
      <label>
        Then enter the 6-digit code it shows
        <input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required />
      </label>
      <p />
      <button disabled={pending}>Finish set-up</button>
      {state.error ? <p className="error">{state.error}</p> : null}
    </form>
  );
}

export function MfaVerify({ factorId }: { factorId: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(verifyAuthenticator, {});
  return (
    <form action={action} className="card">
      <h1>Authenticator code</h1>
      <input type="hidden" name="factorId" value={factorId} />
      <label>
        6-digit code from your authenticator app
        <input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required />
      </label>
      <p />
      <button disabled={pending}>Sign in</button>
      {state.error ? <p className="error">{state.error}</p> : null}
    </form>
  );
}
