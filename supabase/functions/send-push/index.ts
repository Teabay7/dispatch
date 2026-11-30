// Entry point for the send-push function.
// Secrets (set with `supabase secrets set`, never committed):
//   PUSH_SENDER_SECRET  shared with the database (Vault: push_sender_secret), 32+ characters
//   EXPO_ACCESS_TOKEN   optional; required once Expo "enhanced push security" is on
// Supabase injects SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.
import { adminClient, requireEnv } from '../_shared/supabase.ts';
import { createExpoSender } from './expo.ts';
import { createSendPushHandler, type ClaimedPush, type Outbox } from './handler.ts';

const client = adminClient();

const outbox: Outbox = {
  async claim(limit) {
    const { data, error } = await client.rpc('claim_push_batch', { p_limit: limit });
    if (error) throw new Error('claim_failed');
    return (data ?? []) as ClaimedPush[];
  },
  async record(results) {
    const { data, error } = await client.rpc('record_push_results', { p_results: results });
    if (error) throw new Error('record_failed');
    return (data as number | null) ?? 0;
  },
};

Deno.serve(
  createSendPushHandler({
    secret: requireEnv('PUSH_SENDER_SECRET'),
    outbox,
    sendToExpo: createExpoSender({ accessToken: Deno.env.get('EXPO_ACCESS_TOKEN') || undefined }),
  }),
);
