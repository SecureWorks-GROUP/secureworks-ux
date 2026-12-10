// 2026-12-09: the client signs a waiver on the trade's phone; ops-api
// submit_job_waiver files the signed PDF on the job (secureworks-backend #1747).
const { test, expect, PERSONAS } = require('../fixtures/test');
const { signIn } = require('../helpers/auth');
const fixture = require('../fixtures/job-waiver-templates.json');

const OPS_API = 'https://kevgrhcjxspbxgovpmfl.supabase.co/functions/v1/ops-api';
const JOB = 'e2e-waiver-job';
const SHOTS = process.env.JOB_WAIVER_SHOTS || '';

// Proof shots only (JOB_WAIVER_SHOTS=<dir>), on a tall phone-width screen so
// one picture holds the whole sheet.
async function shot(page, name) {
  if (!SHOTS) return;
  await page.locator('.jw-sheet').evaluate((el) => { el.scrollTop = 0; });
  await page.locator('.jw-sheet').screenshot({ path: `${SHOTS}/${name}.png` });
}

function detail() {
  return {
    access_tier: 'allocated',
    job: { id: JOB, job_number: 'SWRESTO-260001', type: 'makesafe', status: 'new', client_name: 'Test Client', site_address: '1 Test Street', site_suburb: 'Testville', metadata: { makesafe_job_family: 'restoration' } },
    crew: [{ id: 'asn-1', user_id: 'e2e-installer', users: { id: 'e2e-installer', name: 'E2E Installer' }, status: 'scheduled', scheduled_date: '2026-12-09' }],
    purchaseOrders: [], notes: [], media: [], documents: [],
    makesafe_details: { makesafe_type: 'Restoration', substatus: 'waiting_on_trade_report', cycle_number: 1 },
    serviceReport: null,
  };
}

function wire(page, state) {
  return page.route(`${OPS_API}**`, async (route) => {
    const req = route.request();
    const action = new URL(req.url()).searchParams.get('action');
    const json = (obj, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(obj) });
    if (action === 'trade_job_detail') return json(detail());
    if (action === 'job_waivers') {
      return json({ ok: true, job: { id: JOB, job_number: 'SWRESTO-260001', site_address: '1 Test Street', site_suburb: 'Testville', client_name: 'Test Client' }, ...fixture, waivers: state.waivers });
    }
    if (action === 'submit_job_waiver') {
      const body = req.postDataJSON();
      state.log.push(body);
      if (state.fail) return json({ ok: false, error: state.fail.error, code: state.fail.code }, state.fail.status);
      const t = fixture.templates.find((x) => x.type === body.waiver_type);
      const waiver = { id: 'w-1', job_id: JOB, waiver_type: body.waiver_type, title: t.title, signer_name: body.signer_name, signed_at: '2026-12-09T03:15:00Z', pdf_url: 'https://example.test/waiver.pdf' };
      return json({ ok: true, idempotent_replay: false, waiver, document: { id: 'd-1', pdf_url: waiver.pdf_url }, emailed: false, sms_sent: false });
    }
    await route.fallback();
  });
}

async function sign(page) {
  await page.locator('#jwPad').scrollIntoViewIfNeeded();
  const box = await page.locator('#jwPad').boundingBox();
  const y = box.y + box.height * 0.55;
  await page.mouse.move(box.x + 40, y);
  await page.mouse.down();
  for (let i = 1; i <= 24; i++) await page.mouse.move(box.x + 40 + i * 9, y - Math.sin(i / 2.5) * 28 - i);
  await page.mouse.up();
}

async function openSheet(page, state) {
  await wire(page, state);
  await signIn(page, PERSONAS.installer);
  await page.evaluate((jobId) => window.openJobReport(jobId, 'asn-1'), JOB);
  const card = page.locator('[data-job-waiver]');
  await expect(card).toBeVisible();
  if (SHOTS) await card.screenshot({ path: `${SHOTS}/1-job-card.png` });
  await card.locator('[data-open-job-waiver]').click();
  await expect(page.locator('.jw-sheet')).toContainText('Restoration Equipment & Structural Drying Waiver');
}

test.describe('Trade app: client signs a waiver on site', () => {
  test.use({ persona: 'installer' });
  if (SHOTS) test.use({ viewport: { width: 390, height: 1900 }, deviceScaleFactor: 2 });

  test('pick, read, sign and file a drying waiver', async ({ appPage: page }) => {
    const state = { log: [], waivers: [] };
    await openSheet(page, state);
    await shot(page, '2-pick');
    await page.locator('[data-jw-pick="0"]').click();
    const save = page.locator('#jwSave');
    await expect(save).toBeDisabled();
    await expect(page.locator('#jwNeed')).toContainText('the tick to say they have read it');
    await expect(page.locator('#jwName')).toHaveValue('Test Client');
    await page.locator('#jwName').fill('Jo Client');
    await page.locator('#jwRole').selectOption('homeowner');
    await page.locator('#jwAck').check();
    await expect(save).toBeDisabled();
    await sign(page);
    await expect(save).toBeEnabled();
    await shot(page, '3-signed-form');
    await save.click();
    await expect(page.locator('.jw-sheet')).toContainText('Signed and filed on the job');
    expect(state.log.length).toBe(1);
    const b = state.log[0];
    expect(b).toMatchObject({ job_id: JOB, waiver_type: 'restoration_equipment', signer_name: 'Jo Client', signer_role: 'homeowner', acknowledged: true, custom_notes: null });
    expect(b.request_id).toMatch(/^[0-9a-f-]{36}$/);
    expect(b.signature_png).toMatch(/^data:image\/png;base64,/);
    await shot(page, '4-filed');
    if (SHOTS) require('fs').writeFileSync(`${SHOTS}/signature.png`, Buffer.from(b.signature_png.split(',')[1], 'base64'));
  });

  test('a failed save says it was not saved and a retry reuses the same request', async ({ appPage: page }) => {
    const state = { log: [], waivers: [], fail: { status: 403, error: 'Not your job', code: 'access_denied' } };
    await openSheet(page, state);
    await page.locator('[data-jw-pick="3"]').click();
    await expect(page.locator('#jwNeed')).toContainText('site notes');
    await page.locator('#jwNotes').fill('Client asked us to leave the shed floor as is.');
    await page.locator('#jwAck').check();
    await sign(page);
    await page.locator('#jwSave').click();
    await expect(page.locator('.jw-err')).toContainText('Not saved. Only crew on this job');
    state.fail = null;
    await page.locator('#jwSave').click();
    await expect(page.locator('.jw-sheet')).toContainText('Signed and filed on the job');
    expect(state.log.length).toBe(2);
    expect(state.log[1].request_id).toBe(state.log[0].request_id);
    expect(state.log[1].custom_notes).toBe('Client asked us to leave the shed floor as is.');
  });
});
