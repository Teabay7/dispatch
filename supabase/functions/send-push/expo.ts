// Sends push messages through Expo's push service and turns its tickets into results.
// Never logs tokens, message text or the access token.

export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

export type ExpoMessage = {
  to: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  sound: 'default';
  priority: 'high';
  channelId: string;
};

/** One result per message, in the same order. `error` is an Expo error code only. */
export type ExpoTicket = { ok: true } | { ok: false; error: string };

export type SendToExpo = (messages: ExpoMessage[]) => Promise<ExpoTicket[]>;

export class ExpoHttpError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = 'ExpoHttpError';
  }
}

const ERROR_CODE = /^[A-Za-z_]{1,40}$/;

export function createExpoSender(options: {
  accessToken?: string;
  fetch?: typeof fetch;
}): SendToExpo {
  const doFetch = options.fetch ?? fetch;
  return async (messages) => {
    if (messages.length === 0) return [];
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Accept-Encoding': 'gzip, deflate',
      'Content-Type': 'application/json',
    };
    if (options.accessToken) headers.Authorization = `Bearer ${options.accessToken}`;

    let res: Response;
    try {
      res = await doFetch(EXPO_PUSH_URL, { method: 'POST', headers, body: JSON.stringify(messages) });
    } catch {
      throw new ExpoHttpError('network_error');
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw new ExpoHttpError(res.status === 429 ? 'MessageRateExceeded' : 'http_error');
    }

    const json = (await res.json().catch(() => null)) as { data?: unknown } | null;
    const tickets = Array.isArray(json?.data) ? json.data : null;
    if (!tickets || tickets.length !== messages.length) throw new ExpoHttpError('bad_response');

    return tickets.map((t): ExpoTicket => {
      const ticket = t as { status?: string; details?: { error?: unknown } };
      if (ticket?.status === 'ok') return { ok: true };
      const code = ticket?.details?.error;
      return { ok: false, error: typeof code === 'string' && ERROR_CODE.test(code) ? code : 'expo_error' };
    });
  };
}
