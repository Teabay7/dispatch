'use client';

import { LiveConfirmForm } from '@/components/LiveConfirmForm';
import { confirmDisputeResolution } from '@/lib/confirm';

import { resolveDispute } from './actions';

export function ResolveDispute({ disputeId, reference }: { disputeId: string; reference: string }) {
  return (
    <LiveConfirmForm
      action={resolveDispute}
      submitLabel="Resolve"
      build={(v) =>
        confirmDisputeResolution({ reference, outcome: v.outcome === 'paid' ? 'paid' : 'not_paid', foundFalse: v.foundFalse === 'on' })
      }
    >
      <input type="hidden" name="disputeId" value={disputeId} />
      <select name="outcome" defaultValue="paid">
        <option value="paid">Paid</option>
        <option value="not_paid">Not paid</option>
      </select>
      <label>
        <span>
          <input type="checkbox" name="foundFalse" /> Found false
        </span>
      </label>
      <input name="note" required maxLength={500} placeholder="What you checked (no phone or account numbers)" />
    </LiveConfirmForm>
  );
}
