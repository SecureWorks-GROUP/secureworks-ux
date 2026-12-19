// A work order job whose work orders are all billed on earlier invoices stays off the
// invoice, so the office's refusal of it never stops the whole send (Gwelup, 18 Dec 2026).
// Made-up ZZTEST ids only.
const { test } = require('node:test');
const assert = require('node:assert/strict');

const load = () => import('../../crew/js/lib/invoice.js');
const card = (id, jobId, date, extra) => ({
  id, scheduled_date: date, jobs: { id: jobId, job_number: 'ZZTEST-' + jobId, type: 'makesafe', site_suburb: 'Testville' },
  invoice_mode: 'work_order', can_claim_commission: false, ...extra
});

test('billed in full reads only the server figures', async () => {
  const I = await load();
  assert.equal(I.woBilledInFull({ allowed_ex: 446.4, billed_ex: 446.4, left_ex: 0 }), true);
  assert.equal(I.woBilledInFull({ allowed_ex: 446.4, billed_ex: 450, left_ex: -3.6 }), true);
  assert.equal(I.woBilledInFull({ allowed_ex: 492.8, billed_ex: 448, left_ex: 44.8 }), false);
  assert.equal(I.woBilledInFull({ allowed_ex: 100, billed_ex: 99.995, left_ex: 0.004 }), true);
  assert.equal(I.woBilledInFull(null), false);
  assert.equal(I.woBilledInFull({ allowed_ex: 446.4, billed_ex: 446.4 }), false);
  assert.equal(I.woBilledInFull({ allowed_ex: 0, billed_ex: 0, left_ex: 0 }), false);
  assert.equal(I.woBilledInFull({ allowed_ex: 'x', left_ex: 0 }), false);
});

test('a billed-in-full job is left off and cannot be turned back on; an open one still bills', async () => {
  const I = await load();
  const hours = { rate: 40, assignments: [
    card('a1', 'gw', '2026-12-14', { work_order_agreed_ex: 88, work_order_billed: { allowed_ex: 446.4, billed_ex: 446.4, left_ex: 0, billed_by: [] } }),
    card('a2', 'bu', '2026-12-15', { work_order_agreed_ex: 44.8, work_order_billed: { allowed_ex: 492.8, billed_ex: 448, left_ex: 44.8, billed_by: [] } })
  ] };
  // The trade had switched the Gwelup line back on in a saved draft: still off.
  const lines = I.buildLines(hours, { edits: { 'wo:gw': { off: false } }, added: [], lumps: [] });
  const gw = lines.find((l) => l.jobId === 'gw');
  const bu = lines.find((l) => l.jobId === 'bu');
  assert.equal(gw.billedInFull, true);
  assert.equal(gw.off, true);
  assert.equal(I.lineAmount(gw), 0);
  assert.equal(bu.billedInFull, false);
  assert.equal(bu.off, false);
  assert.equal(bu.amount, 44.8);
  const est = I.estimate(lines, { monday: '2026-12-14' });
  assert.equal(est.count, 1);
});

test('no billed view: the line bills as before', async () => {
  const I = await load();
  const hours = { rate: 40, assignments: [card('a1', 'gw', '2026-12-14', { work_order_agreed_ex: 88 })] };
  const [l] = I.buildLines(hours, { edits: {}, added: [], lumps: [] });
  assert.equal(l.billedInFull, false);
  assert.equal(l.off, false);
});
