// 2026-12-08 — a trade opens their own work order PDF from the job
// (ops-api my_work_order_pack). The server decides access; the app shows
// its refusal in words and never a code.
const { test, expect, PERSONAS } = require('../fixtures/test');
const { signIn } = require('../helpers/auth');

const OPS_API = 'https://kevgrhcjxspbxgovpmfl.supabase.co/functions/v1/ops-api';
const JOB = 'e2e-wo-pack';
// A one-page blank PDF, base64.
const PDF_B64 = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF').toString('base64');

function detail() {
  return {
    access_tier: 'allocated',
    job: { id: JOB, job_number: 'SWRESTO-260002', type: 'makesafe', status: 'new', client_name: 'Test Client', site_address: '1 Test Street', site_suburb: 'Testville', metadata: { makesafe_job_family: 'restoration' } },
    crew: [{ id: 'asn-1', user_id: 'e2e-installer', users: { id: 'e2e-installer', name: 'E2E Installer' }, status: 'scheduled', scheduled_date: '2026-12-08' }],
    purchaseOrders: [], notes: [], media: [], documents: [],
    makesafe_details: { makesafe_type: 'Restoration', substatus: 'waiting_on_trade_report', cycle_number: 1 },
    serviceReport: null,
  };
}

function wire(page, state) {
  return page.route(`${OPS_API}**`, async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const action = url.searchParams.get('action');
    const json = (obj, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(obj) });
    if (action === 'trade_job_detail') return json(detail());
    if (action === 'my_work_order_pack') {
      state.calls.push({ method: req.method(), job_id: url.searchParams.get('job_id') });
      if (state.refuse) return json({ error: 'nope', code: state.refuse }, state.status || 409);
      return json({ schema: 'work-order-pack-response.v1', file_name: 'Work Order - SWRESTO-260002.pdf', pdf_base64: PDF_B64 });
    }
    await route.fallback();
  });
}

test.describe('Trade app: open my work order PDF', () => {
  test.use({ persona: 'installer' });

  test('the button reads the trade\'s own pack for this job and opens it', async ({ appPage: page }) => {
    const state = { calls: [] };
    await wire(page, state);
    await signIn(page, PERSONAS.installer);
    await page.evaluate((jobId) => window.openJobReport(jobId, 'asn-1'), JOB);
    // Stand in for the new tab, so the check does not hang on how a headless
    // browser reports a tab sent to a blob address.
    await page.evaluate(() => {
      window.__woTabs = [];
      window.open = () => { const tab = { closed: false, location: { href: 'about:blank' }, close() { this.closed = true; } }; window.__woTabs.push(tab); return tab; };
    });
    const box = page.locator('[data-work-order-pack]').first();
    await expect(box).toBeVisible();
    await box.locator('[data-work-order-pack-btn]').click();
    await expect.poll(() => page.evaluate(() => window.__woTabs.map((t) => t.location.href))).toEqual([expect.stringMatching(/^blob:/)]);
    // The PDF bytes the tab is sent to are the ones the server returned.
    const head = await page.evaluate(async () => (await (await fetch(window.__woTabs[0].location.href)).text()).slice(0, 8));
    expect(head).toBe('%PDF-1.4');
    expect(state.calls).toEqual([{ method: 'GET', job_id: JOB }]);
    await expect(box.locator('[data-work-order-pack-msg]')).toHaveText('');
  });

  test('no approved work order is said in words, never as a code', async ({ appPage: page }) => {
    const state = { calls: [], refuse: 'no_approved_work_order' };
    await wire(page, state);
    await signIn(page, PERSONAS.installer);
    await page.evaluate((jobId) => window.openJobReport(jobId, 'asn-1'), JOB);
    const box = page.locator('[data-work-order-pack]').first();
    await box.locator('[data-work-order-pack-btn]').click();
    await expect(box.locator('[data-work-order-pack-msg]')).toHaveText('There is no approved work order on this job yet.');
    await expect(box.locator('[data-work-order-pack-btn]')).toBeEnabled();
  });

  test('switched off on the server reads as not switched on', async ({ appPage: page }) => {
    const state = { calls: [], refuse: 'work_order_pack_off', status: 403 };
    await wire(page, state);
    await signIn(page, PERSONAS.installer);
    await page.evaluate((jobId) => window.openJobReport(jobId, 'asn-1'), JOB);
    const box = page.locator('[data-work-order-pack]').first();
    await box.locator('[data-work-order-pack-btn]').click();
    await expect(box.locator('[data-work-order-pack-msg]')).toHaveText('Work order PDFs are not switched on yet.');
  });
});
