// Run: deno test supabase/functions/send-push/
import { assert, assertEquals, assertRejects, assertThrows } from 'jsr:@std/assert@1';
import { createExpoSender, EXPO_PUSH_URL, ExpoHttpError, type ExpoMessage, type ExpoTicket } from './expo.ts';
import { createSendPushHandler, secretsMatch, type ClaimedPush, type PushResult } from './handler.ts';

// Random test-only values.
const SECRET = crypto.randomUUID() + crypto.randomUUID();
const TOKEN_A = 'ExponentPushToken[device-a-0123456789]';
const TOKEN_B = 'ExponentPushToken[device-b-0123456789]';

function row(n: number, token = TOKEN_A): ClaimedPush {
  return {
    notification_id: `n${n}`,
    token_id: `t${n}`,
    token,
    title: 'Rider found',
    body: 'A rider accepted your delivery and is heading to the pickup.',
    data: { kind: 'rider_found', role: 'customer', order_id: `o${n}` },
  };
}

/** A fake outbox that hands out the given batches and keeps what was recorded. */
function fakeOutbox(batches: ClaimedPush[][]) {
  const recorded: PushResult[][] = [];
  let claims = 0;
  return {
    recorded,
    get claims() {
      return claims;
    },
    outbox: {
      claim: () => {
        claims++;
        return Promise.resolve(batches.shift() ?? []);
      },
      record: (results: PushResult[]) => {
        recorded.push(results);
        return Promise.resolve(results.length);
      },
    },
  };
}

function fakeExpo(reply: (messages: ExpoMessage[]) => ExpoTicket[] | Error) {
  const calls: ExpoMessage[][] = [];
  return {
    calls,
    send: (messages: ExpoMessage[]) => {
      calls.push(messages);
      const r = reply(messages);
      return r instanceof Error ? Promise.reject(r) : Promise.resolve(r);
    },
  };
}

function request(secret: string | null, body = '{}', method = 'POST'): Request {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (secret !== null) headers['x-push-secret'] = secret;
  return new Request('http://localhost/send-push', { method, headers, body: method === 'GET' ? undefined : body });
}

/** Runs fn and returns everything written to the console meanwhile. */
async function captureConsole(fn: () => Promise<unknown>): Promise<string> {
  const lines: string[] = [];
  const original = { log: console.log, error: console.error, warn: console.warn, info: console.info };
  const grab = (...args: unknown[]) => lines.push(args.map(String).join(' '));
  console.log = console.error = console.warn = console.info = grab;
  try {
    await fn();
  } finally {
    Object.assign(console, original);
  }
  return lines.join('\n');
}

const allOk = (m: ExpoMessage[]): ExpoTicket[] => m.map(() => ({ ok: true }));

// --- Secret ---------------------------------------------------------------

Deno.test('the shared secret is compared in constant time and must match exactly', async () => {
  assert(await secretsMatch(SECRET, SECRET));
  assert(!(await secretsMatch('', SECRET)));
  assert(!(await secretsMatch(SECRET.slice(0, -1), SECRET)));
  assert(!(await secretsMatch(SECRET + 'x', SECRET)));
  assert(!(await secretsMatch(SECRET.toUpperCase(), SECRET)));
});

Deno.test('a short shared secret is refused at start-up', () => {
  const f = fakeOutbox([]);
  assertThrows(() => createSendPushHandler({ secret: 'short', outbox: f.outbox, sendToExpo: fakeExpo(allOk).send }));
});

Deno.test('requests without the right secret are refused and touch nothing', async () => {
  const f = fakeOutbox([[row(1)]]);
  const expo = fakeExpo(allOk);
  const handler = createSendPushHandler({ secret: SECRET, outbox: f.outbox, sendToExpo: expo.send });
  for (const secret of [null, '', 'wrong', SECRET + 'x', SECRET.slice(1)]) {
    const res = await handler(request(secret));
    assertEquals(res.status, 401);
    assertEquals(await res.json(), { error: 'unauthorized' });
  }
  assertEquals(f.claims, 0);
  assertEquals(expo.calls.length, 0);
});

Deno.test('only POST is accepted', async () => {
  const f = fakeOutbox([]);
  const handler = createSendPushHandler({ secret: SECRET, outbox: f.outbox, sendToExpo: fakeExpo(allOk).send });
  const res = await handler(request(SECRET, '', 'GET'));
  assertEquals(res.status, 405);
  await res.body?.cancel();
});

// --- Sending --------------------------------------------------------------

Deno.test('sends claimed rows to Expo and records each result', async () => {
  const f = fakeOutbox([[row(1), row(2, TOKEN_B)]]);
  const expo = fakeExpo(allOk);
  const handler = createSendPushHandler({ secret: SECRET, outbox: f.outbox, sendToExpo: expo.send });
  const res = await handler(request(SECRET));
  assertEquals(res.status, 200);
  assertEquals(await res.json(), { claimed: 2, sent: 2, failed: 0 });
  assertEquals(expo.calls[0][0], {
    to: TOKEN_A,
    title: 'Rider found',
    body: 'A rider accepted your delivery and is heading to the pickup.',
    data: { kind: 'rider_found', role: 'customer', order_id: 'o1' },
    sound: 'default',
    priority: 'high',
    channelId: 'deliveries',
  });
  assertEquals(f.recorded, [[
    { notification_id: 'n1', token_id: 't1', ok: true },
    { notification_id: 'n2', token_id: 't2', ok: true },
  ]]);
});

Deno.test('the request body is ignored: only outbox rows are ever sent', async () => {
  const f = fakeOutbox([]);
  const expo = fakeExpo(allOk);
  const handler = createSendPushHandler({ secret: SECRET, outbox: f.outbox, sendToExpo: expo.send });
  const forged = JSON.stringify({ to: 'ExponentPushToken[attacker-0123456789]', title: 'Hi', body: 'Forged' });
  const res = await handler(request(SECRET, forged));
  assertEquals(await res.json(), { claimed: 0, sent: 0, failed: 0 });
  assertEquals(expo.calls.length, 0);
});

Deno.test('ticket errors are recorded as codes per device', async () => {
  const f = fakeOutbox([[row(1), row(2, TOKEN_B)]]);
  const expo = fakeExpo(() => [{ ok: false, error: 'DeviceNotRegistered' }, { ok: true }]);
  const handler = createSendPushHandler({ secret: SECRET, outbox: f.outbox, sendToExpo: expo.send });
  assertEquals(await (await handler(request(SECRET))).json(), { claimed: 2, sent: 1, failed: 1 });
  assertEquals(f.recorded[0][0], { notification_id: 'n1', token_id: 't1', ok: false, error: 'DeviceNotRegistered' });
});

Deno.test('when Expo cannot be reached every row is recorded as failed, to be retried', async () => {
  const f = fakeOutbox([[row(1), row(2)]]);
  const expo = fakeExpo(() => new ExpoHttpError('network_error'));
  const handler = createSendPushHandler({ secret: SECRET, outbox: f.outbox, sendToExpo: expo.send });
  assertEquals(await (await handler(request(SECRET))).json(), { claimed: 2, sent: 0, failed: 2 });
  assertEquals(f.recorded[0].map((r) => r.error), ['network_error', 'network_error']);
});

Deno.test('keeps claiming full batches, up to the batch limit', async () => {
  const full = Array.from({ length: 100 }, (_, i) => row(i));
  const f = fakeOutbox([full, full, full, [row(999)]]);
  const expo = fakeExpo(allOk);
  const handler = createSendPushHandler({ secret: SECRET, outbox: f.outbox, sendToExpo: expo.send, maxBatches: 2 });
  assertEquals(await (await handler(request(SECRET))).json(), { claimed: 200, sent: 200, failed: 0 });
  assertEquals(f.claims, 2);
});

Deno.test('stops after a partial batch without claiming again', async () => {
  const f = fakeOutbox([[row(1)], [row(2)]]);
  const handler = createSendPushHandler({ secret: SECRET, outbox: f.outbox, sendToExpo: fakeExpo(allOk).send });
  await (await handler(request(SECRET))).body?.cancel();
  assertEquals(f.claims, 1);
});

Deno.test('an outbox error returns a code only', async () => {
  const handler = createSendPushHandler({
    secret: SECRET,
    outbox: {
      claim: () => Promise.reject(new Error('relation "push_notifications" ... ExponentPushToken[device-a-0123456789]')),
      record: () => Promise.resolve(0),
    },
    sendToExpo: fakeExpo(allOk).send,
  });
  let res: Response | undefined;
  const logs = await captureConsole(async () => {
    res = await handler(request(SECRET));
  });
  assertEquals(res!.status, 500);
  assertEquals(await res!.json(), { error: 'outbox_error', claimed: 0, sent: 0, failed: 0 });
  assert(!logs.includes('ExponentPushToken'));
});

Deno.test('never logs the secret, device tokens or message text', async () => {
  const f = fakeOutbox([[row(1), row(2, TOKEN_B)]]);
  const expo = fakeExpo(() => [{ ok: false, error: 'DeviceNotRegistered' }, { ok: true }]);
  const handler = createSendPushHandler({ secret: SECRET, outbox: f.outbox, sendToExpo: expo.send });
  const logs = await captureConsole(async () => {
    await (await handler(request(SECRET))).body?.cancel();
    await (await handler(request('wrong'))).body?.cancel();
  });
  for (const secretText of [SECRET, TOKEN_A, TOKEN_B, 'Rider found', 'heading to the pickup']) {
    assert(!logs.includes(secretText), `logged: ${secretText}`);
  }
});

// --- Expo client ----------------------------------------------------------

function fakeFetch(reply: () => Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const f = (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return Promise.resolve(reply());
  };
  return { calls, fetch: f as typeof fetch };
}

const MESSAGE: ExpoMessage = {
  to: TOKEN_A,
  title: 'Delivered',
  body: 'Your package has been delivered.',
  data: { kind: 'delivered' },
  sound: 'default',
  priority: 'high',
  channelId: 'deliveries',
};

Deno.test('Expo client: posts the messages with the access token when set', async () => {
  const f = fakeFetch(() => Response.json({ data: [{ status: 'ok', id: 'x' }] }));
  const send = createExpoSender({ accessToken: 'test-access-token', fetch: f.fetch });
  assertEquals(await send([MESSAGE]), [{ ok: true }]);
  assertEquals(f.calls[0].url, EXPO_PUSH_URL);
  const headers = f.calls[0].init.headers as Record<string, string>;
  assertEquals(headers.Authorization, 'Bearer test-access-token');
  assertEquals(JSON.parse(String(f.calls[0].init.body)), [MESSAGE]);
});

Deno.test('Expo client: no Authorization header without an access token', async () => {
  const f = fakeFetch(() => Response.json({ data: [{ status: 'ok', id: 'x' }] }));
  await createExpoSender({ fetch: f.fetch })([MESSAGE]);
  assertEquals((f.calls[0].init.headers as Record<string, string>).Authorization, undefined);
});

Deno.test('Expo client: ticket errors become codes; free text never passes through', async () => {
  const f = fakeFetch(() =>
    Response.json({
      data: [
        { status: 'error', message: `"${TOKEN_A}" is not a registered push token`, details: { error: 'DeviceNotRegistered' } },
        { status: 'error', message: 'something odd', details: { error: 'not a code: 0803 123 4567' } },
        { status: 'error', message: 'no details' },
      ],
    })
  );
  assertEquals(await createExpoSender({ fetch: f.fetch })([MESSAGE, MESSAGE, MESSAGE]), [
    { ok: false, error: 'DeviceNotRegistered' },
    { ok: false, error: 'expo_error' },
    { ok: false, error: 'expo_error' },
  ]);
});

Deno.test('Expo client: HTTP failures, rate limits and odd replies throw a code', async () => {
  for (const [reply, code] of [
    [() => new Response('nope', { status: 500 }), 'http_error'],
    [() => new Response('slow down', { status: 429 }), 'MessageRateExceeded'],
    [() => Response.json({ data: [] }), 'bad_response'],
    [() => new Response('not json'), 'bad_response'],
  ] as const) {
    const err = await assertRejects(() => createExpoSender({ fetch: fakeFetch(reply).fetch })([MESSAGE]), ExpoHttpError);
    assertEquals(err.code, code);
  }
  const offline = (() => Promise.reject(new TypeError('dns'))) as unknown as typeof fetch;
  const err = await assertRejects(() => createExpoSender({ fetch: offline })([MESSAGE]), ExpoHttpError);
  assertEquals(err.code, 'network_error');
});

Deno.test('Expo client: nothing to send makes no request', async () => {
  const f = fakeFetch(() => Response.json({ data: [] }));
  assertEquals(await createExpoSender({ fetch: f.fetch })([]), []);
  assertEquals(f.calls.length, 0);
});
