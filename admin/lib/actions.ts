// Every dashboard server action goes through run(): origin check, admin check, then
// the database call. Errors become safe messages; nothing is logged.
import { revalidatePath } from 'next/cache';
import { unstable_rethrow } from 'next/navigation';

import { friendlyError } from './errors.ts';
import { guardAction } from './guard.ts';
import type { ActionResult } from './types.ts';

type Supa = Awaited<ReturnType<typeof guardAction>>['supabase'];

export async function run(
  work: (supabase: Supa) => Promise<{ error: { message: string } | null } & Omit<ActionResult, 'error'>>,
  okMessage: string,
  paths: string[] = [],
): Promise<ActionResult> {
  try {
    const { supabase } = await guardAction();
    const { error, ...rest } = await work(supabase);
    if (error) return { error: friendlyError(error.message) };
    for (const p of paths) revalidatePath(p);
    return { ok: okMessage, ...rest };
  } catch (e) {
    unstable_rethrow(e);
    return { error: 'Request refused. Reload the page and try again.' };
  }
}

/** Dangerous actions must come from a confirmed form. */
export function confirmed(form: FormData): boolean {
  return form.get('_confirmed') === 'yes';
}

export const NOT_CONFIRMED = { error: { message: 'Confirm the action first.' } };

export function text(form: FormData, name: string): string {
  return String(form.get(name) ?? '').trim();
}
