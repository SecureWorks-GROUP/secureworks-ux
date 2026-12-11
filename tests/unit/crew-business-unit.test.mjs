// SecureWorks Crew: the part of the business each invoice line is charged to
// (owner, 11 Dec 2026). The server sends the list and each job's starting pick;
// the trade can change it per job; the pick rides on the sent lines and on the
// saved weekly draft. Run: node --test tests/unit/crew-business-unit.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
const m = await import(new URL('../../crew/js/lib/invoice.js', import.meta.url).href);

const UNITS = [['fencing', 'Fencing'], ['temp_fencing', 'Temp fencing'], ['patios', 'Patios'], ['sheds', 'Sheds'], ['insurance', 'Insurance'], ['restoration', 'Restoration']].map(([key, label]) => ({ key, label }));
const MONDAY = '2026-11-09';
const card = (id, jobId, number, type, date, unit, extra = {}) => ({ id, scheduled_date: date, jobs: { id: jobId, job_number: number, type, client_name: 'ZZ Client', site_suburb: 'ZZ ' + number },
  invoice_mode: 'hourly', can_claim_commission: false, business_unit_default: unit, logged_time_entry: { work_date: date, start_time: '07:00', finish_time: '15:00', break_minutes: 30 }, ...extra });
const hours = (units = UNITS) => ({ rate: 50, rate_resolved: true, business_units: units, assignments: [
  card('a1', 'j-resto', 'SWRESTO-ZZ1', 'makesafe', '2026-11-09', 'restoration'),
  card('a2', 'j-resto', 'SWRESTO-ZZ1', 'makesafe', '2026-11-10', 'restoration'),
  card('a3', 'j-fence', 'SWF-ZZ2', 'fencing', '2026-11-11', 'fencing'),
  card('a4', 'j-deck', 'SWD-ZZ3', 'decking', '2026-11-11', null)
] });
const empty = () => ({ edits: {}, added: [], lumps: [], gst: false, notes: '' });
const send = (lines) => m.buildSubmit(lines, { monday: MONDAY, gstOn: false, notes: '', rateEditable: false });
const unitFor = (body, id) => body.manual_assignments.find((x) => x.assignment_id === id).business_unit;
const unitsAll = (body) => ['a1', 'a2', 'a3', 'a4'].map((id) => unitFor(body, id));

test('each line starts on its job’s unit, and a job with none carries no pick', () => {
  const lines = m.buildLines(hours(), empty());
  const of = (id) => lines.find((l) => l.assignmentId === id);
  assert.equal(of('a1').unit, 'restoration'); assert.equal(of('a1').unitLabel, 'Restoration');
  assert.equal(of('a3').unit, 'fencing');
  assert.equal(of('a4').unit, null); assert.equal(of('a4').unitLabel, '');
  const body = send(lines);
  assert.deepEqual(unitsAll(body), ['restoration', 'restoration', 'fencing', undefined]);
  assert.ok(!('business_unit' in body.manual_assignments.find((x) => x.assignment_id === 'a4')));
});

test('a pick applies to every line of that job, and to nothing else', () => {
  const d = empty(); d.edits[m.unitPickKey({ jobId: 'j-fence' })] = { unit: 'temp_fencing' };
  const body = send(m.buildLines(hours(), d));
  assert.deepEqual(unitsAll(body), ['restoration', 'restoration', 'temp_fencing', undefined]);
  // A job with no starting pick can be given one.
  const d2 = empty(); d2.edits['unit:j-deck'] = { unit: 'patios' };
  assert.equal(unitFor(send(m.buildLines(hours(), d2)), 'a4'), 'patios');
});

test('no list from the server: no pick on any line and none sent (charged by the job, as before)', () => {
  const h = hours(); delete h.business_units;
  const d = empty(); d.edits['unit:j-fence'] = { unit: 'temp_fencing' };
  const lines = m.buildLines(h, d);
  assert.ok(lines.every((l) => !l.unit && !l.unitLabel));
  assert.ok(send(lines).manual_assignments.every((x) => !('business_unit' in x)));
});

test('a pick or start the server no longer offers is not sent', () => {
  const noTemp = UNITS.filter((u) => u.key !== 'temp_fencing');
  const d = empty(); d.edits['unit:j-fence'] = { unit: 'temp_fencing' };
  assert.equal(unitFor(send(m.buildLines(hours(noTemp), d)), 'a3'), 'fencing');
  const h = hours(UNITS.filter((u) => u.key !== 'restoration'));
  assert.equal(unitFor(send(m.buildLines(h, empty())), 'a1'), undefined);
});

test('added jobs and other items: start from the server, follow their job, or hold their own pick', () => {
  const d = empty();
  d.added.push({ key: 'add:x', kind: 'hours', jobId: 'j-new', jobNumber: 'SWP-ZZ9', title: 'ZZ', date: '2026-11-11', start: '07:00', finish: '12:00', breakMin: 0, rate: 50, description: 'ZZ posts' });
  d.added.push({ key: 'add:mat', kind: 'other', type: 'Materials', jobId: 'j-resto', jobNumber: 'SWRESTO-ZZ1', title: 'ZZ', date: '2026-11-10', amount: 40, description: 'ZZ bags' });
  d.added.push({ key: 'add:free', kind: 'other', type: 'Other', jobId: null, title: 'ZZ', date: '2026-11-10', amount: 20, description: 'ZZ parking' });
  d.edits['unit:add:free'] = { unit: 'sheds' };
  const jobModes = { 'j-new': { job_id: 'j-new', invoice_mode: 'hourly', business_unit_default: 'patios' } };
  const body = send(m.buildLines(hours(), d, { jobModes }));
  const extra = (desc) => body.extra_items.find((x) => x.description.includes(desc));
  assert.equal(extra('ZZ posts').business_unit, 'patios');
  assert.equal(extra('ZZ bags').business_unit, 'restoration'); // follows the job's other lines
  assert.equal(extra('ZZ parking').business_unit, 'sheds');
});

test('the pick is kept on the saved weekly draft and read back from it', () => {
  const h = hours();
  const d = empty(); d.edits['unit:j-fence'] = { unit: 'temp_fencing' };
  d.added.push({ key: 'add:free', kind: 'other', type: 'Other', jobId: null, title: 'ZZ', date: '2026-11-10', amount: 20, description: 'ZZ parking' });
  d.edits['unit:add:free'] = { unit: 'sheds' };
  const lines = m.buildLines(h, d);
  const snap = m.builderFromDraft(h, d, lines, { monday: MONDAY, gstOn: false });
  const fence = snap.jobCards.find((c) => c.assignment_id === 'a3');
  assert.equal(fence.business_unit, 'temp_fencing');
  // Only picks are stored: a job on its starting unit carries nothing.
  assert.ok(!('business_unit' in snap.jobCards.find((c) => c.assignment_id === 'a1')));
  assert.equal(snap.invRows.find((r) => r._source === 'crew_app').business_unit, 'sheds');
  const back = m.draftFromBuilder(snap, h);
  assert.deepEqual(back.edits['unit:j-fence'], { unit: 'temp_fencing' });
  assert.deepEqual(back.edits['unit:add:free'], { unit: 'sheds' });
  assert.equal(unitFor(send(m.buildLines(h, back)), 'a3'), 'temp_fencing');
  // Picking back to the start takes it off the card again.
  const d2 = { ...back, base: snap, edits: { ...back.edits, 'unit:j-fence': {} } };
  const snap2 = m.builderFromDraft(h, d2, m.buildLines(h, d2), { monday: MONDAY, gstOn: false });
  assert.ok(!('business_unit' in snap2.jobCards.find((c) => c.assignment_id === 'a3')));
});

test('a reimbursement and a whole-invoice adjustment carry no pick', () => {
  const d = empty(); d.lumps.push({ id: 'l1', description: 'ZZ', amount: 10 });
  const lines = m.buildLines(hours(), d);
  assert.equal(lines.find((l) => l.kind === 'deduction').unit, undefined);
});
