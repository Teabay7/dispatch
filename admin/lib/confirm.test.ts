/// <reference types="node" />
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  confirmBankDecision,
  confirmCommissionPayment,
  confirmCompanyAccount,
  confirmDisputeResolution,
  confirmOrderAction,
  confirmReverseEntry,
  typedMatches,
} from './confirm.ts';

test('a commission payment says exactly what happens, for each kind', () => {
  const base = { riderName: 'Rider One', referenceCode: 'DSPC-AB12-1', owedKobo: 840000 };
  const partial = confirmCommissionPayment({ ...base, amountKobo: 500000 });
  assert.equal(partial.title, 'Record ₦5,000 paid by Rider One');
  assert.match(partial.lines.join(' '), /Partial payment: Rider One will still owe ₦3,400/);
  assert.match(partial.lines.join(' '), /can't be edited or deleted, only reversed/);
  assert.equal(partial.typeToConfirm, '₦5,000');
  assert.match(confirmCommissionPayment({ ...base, amountKobo: 840000 }).lines.join(' '), /Full payment/);
  assert.match(confirmCommissionPayment({ ...base, amountKobo: 900000 }).lines.join(' '), /Overpayment: ₦600 is kept as credit/);
});

test('every money, revoke or cancel action asks the admin to type something', () => {
  assert.equal(confirmReverseEntry({ riderName: 'R', amountKobo: -500000, type: 'payment' }).typeToConfirm, '₦5,000');
  assert.equal(confirmOrderAction('confirm_payment', { reference: 'DSP-ABC123', priceKobo: 205000 }).typeToConfirm, 'DSP-ABC123');
  assert.equal(confirmOrderAction('cancel', { reference: 'DSP-ABC123', priceKobo: 205000 }).typeToConfirm, 'DSP-ABC123');
  assert.equal(confirmBankDecision('revoke', { riderName: 'R', masked: '••••1234' }).typeToConfirm, 'REVOKE');
  assert.equal(confirmDisputeResolution({ reference: 'DSP-ABC123', outcome: 'not_paid', foundFalse: true }).typeToConfirm, 'NOT PAID');
  assert.equal(confirmCompanyAccount({ bankName: 'GTBank', last4: '6789' }).typeToConfirm, '6789');
});

test('confirmations never show a full account number', () => {
  const all = [
    confirmBankDecision('approve', { riderName: 'R', masked: '••••1234' }),
    confirmBankDecision('revoke', { riderName: 'R', masked: '••••1234' }),
    confirmCompanyAccount({ bankName: 'GTBank', last4: '6789' }),
  ];
  for (const c of all) assert.doesNotMatch(JSON.stringify(c), /\d{7,}/);
});

test('typing to confirm ignores spaces and case', () => {
  assert.equal(typedMatches('₦5,000', '₦5,000'), true);
  assert.equal(typedMatches(' not  paid ', 'NOT PAID'), true);
  assert.equal(typedMatches('₦5,00', '₦5,000'), false);
  assert.equal(typedMatches('', undefined), true);
});
