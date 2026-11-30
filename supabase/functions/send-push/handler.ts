// send-push: started by the database (pg_net) and by pg_cron with a shared secret.
// It sends only rows it claims from the push_notifications outbox; the request body is
// ignored. It never logs the secret, device tokens or message text.
import { ExpoHttpError, type ExpoMessage, type SendToExpo } from './expo.ts';

export const ANDROID_CHANNEL_ID = 'deliveries';
export const BATCH_SIZE = 100;

export type ClaimedPush = {
  notification_id: string;
  token_id: string;
  token: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
};

export type PushResult = { notification_id: string; token_id: string; ok: boolean; error?: string };

export type Outbox = {
  claim(limit: number): Promise<ClaimedPush[]>;
  record(results: PushResult[]): Promise<number>;
};

function json(status: number, body: Record<string, unknown>): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/**
 * Constant-time comparison: both sides are hashed first, so neither the length nor the
 * position of the first difference changes how long it takes.
 */
export async function secretsMatch(given: string, expected: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(given)),
    crypto.subtle.digest('SHA-256', enc.encode(expected)),
  ]);
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export function toExpoMessage(p: ClaimedPush): ExpoMessage {
  return {
    to: p.token,
    title: p.title,
    body: p.body,
    data: p.data,
    sound: 'default',
    priority: 'high',
    channelId: ANDROID_CHANNEL_ID,
  };
}

export function createSendPushHandler(options: {
  secret: string;
  outbox: Outbox;
  sendToExpo: SendToExpo;
  /** Batches per request, so one run can't go on forever. */
  maxBatches?: number;
}): (req: Request) => Promise<Response> {
  const maxBatches = options.maxBatches ?? 5;
  if (options.secret.length < 32) throw new Error('send-push: the shared secret is too short');

  return async (req) => {
    if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });
    const given = req.headers.get('x-push-secret') ?? '';
    if (!(await secretsMatch(given, options.secret))) return json(401, { error: 'unauthorized' });
    // The body is never read: only rows in the outbox are sent.
    await req.body?.cancel();

    let claimed = 0;
    let sent = 0;
    let failed = 0;
    try {
      for (let batch = 0; batch < maxBatches; batch++) {
        const rows = await options.outbox.claim(BATCH_SIZE);
        if (rows.length === 0) break;
        claimed += rows.length;

        let results: PushResult[];
        try {
          const tickets = await options.sendToExpo(rows.map(toExpoMessage));
          results = rows.map((r, i) => {
            const t = tickets[i];
            return t.ok
              ? { notification_id: r.notification_id, token_id: r.token_id, ok: true }
              : { notification_id: r.notification_id, token_id: r.token_id, ok: false, error: t.error };
          });
        } catch (e) {
          const code = e instanceof ExpoHttpError ? e.code : 'send_error';
          results = rows.map((r) => ({ notification_id: r.notification_id, token_id: r.token_id, ok: false, error: code }));
        }
        sent += results.filter((r) => r.ok).length;
        failed += results.filter((r) => !r.ok).length;
        await options.outbox.record(results);
        if (rows.length < BATCH_SIZE) break;
      }
    } catch {
      // Outbox errors can carry database text: report a code only. Rows left in
      // 'sending' are retried after 2 minutes.
      console.error('send-push: outbox_error');
      return json(500, { error: 'outbox_error', claimed, sent, failed });
    }
    return json(200, { claimed, sent, failed });
  };
}
