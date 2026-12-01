'use server';

import { run, text } from '@/lib/actions';
import type { ActionResult } from '@/lib/types';

export async function resolveFlag(_p: ActionResult, form: FormData): Promise<ActionResult> {
  return run(
    async (s) => s.rpc('dash_resolve_review_flag', { p_flag_id: text(form, 'flagId'), p_note: text(form, 'note') }),
    'Resolved.',
    ['/flags', '/'],
  );
}
