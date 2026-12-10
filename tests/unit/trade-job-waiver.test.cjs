// Pure rules of the on-site client waiver sheet (modules/trade-job-waiver.js).
const test = require('node:test');
const assert = require('node:assert');
const { core } = require('../../modules/trade-job-waiver.js');
const fixture = require('../fixtures/job-waiver-templates.json');

const drying = fixture.templates.find((t) => t.type === 'restoration_equipment');
const general = fixture.templates.find((t) => t.type === 'general_waiver');
const ready = { signerName: 'Jo Client', notes: '', acknowledged: true, hasSignature: true };

test('a complete form has nothing missing', () => {
  assert.deepStrictEqual(core.missing(ready, drying), []);
  assert.strictEqual(core.missingSentence([]), '');
});

test('name, tick and signature are each named when missing', () => {
  const list = core.missing({ signerName: ' J ', acknowledged: false, hasSignature: false }, drying);
  assert.deepStrictEqual(list, ["the client's full name", 'the tick to say they have read it', 'a signature']);
  assert.strictEqual(core.missingSentence(list), "Still needed: the client's full name, the tick to say they have read it and a signature.");
});

test('the general waiver needs site notes, the others do not', () => {
  assert.deepStrictEqual(core.missing(ready, general), ['site notes saying what is being waived']);
  assert.deepStrictEqual(core.missing({ ...ready, notes: 'Client keeps the old carpet.' }, general), []);
});

test('the body matches the ops-api submit_job_waiver contract', () => {
  const body = core.body('job-1', 'req-1', drying, { ...ready, signerName: '  Jo   Client ', signerRole: 'homeowner' }, 'data:image/png;base64,AAA');
  assert.deepStrictEqual(body, {
    job_id: 'job-1', request_id: 'req-1', waiver_type: 'restoration_equipment', signer_name: 'Jo Client',
    signer_role: 'homeowner', acknowledged: true, custom_notes: null, signature_png: 'data:image/png;base64,AAA',
  });
});

test('failures read as words and always say it was not saved', () => {
  assert.match(core.failureText(new TypeError('Failed to fetch')), /Could not reach the office/);
  assert.match(core.failureText({ status: 403 }), /Only crew on this job/);
  assert.match(core.failureText({ status: 409, body: { code: 'job_closed' } }), /job is closed/);
  assert.match(core.failureText({ status: 400, body: { error: 'Signature appears empty.' } }), /^Not saved\. Signature appears empty\.$/);
  assert.match(core.failureText({ status: 500 }), /^Not saved\./);
});

test('no long dashes or emoji in the sheet', () => {
  const src = require('fs').readFileSync(require.resolve('../../modules/trade-job-waiver.js'), 'utf8');
  assert.ok(!/[–—]/.test(src), 'long dash found');
  assert.ok(!/\p{Extended_Pictographic}/u.test(src), 'emoji found');
});
