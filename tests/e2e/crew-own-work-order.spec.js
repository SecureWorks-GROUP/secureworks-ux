// SecureWorks Crew: a trade opens their own work order PDF from the job
// (Jan, 14 Dec 2026: "he should be able to see his own work order"). Same
// ops-api my_work_order_pack as the old app's "Open my work order (PDF)".
// Priced builder paperwork stays hidden from the Files tab. Demo server only.
const { test, expect } = require('@playwright/test');
const { crewUrl, watchErrors, PHONE } = require('../helpers/crew');

test.use(PHONE);

async function openJob(page, jobId) {
  await page.goto(crewUrl('#/jobs'));
  await page.waitForFunction(() => Boolean(window.__crewDemo));
  await page.evaluate((id) => { location.hash = '#/job/' + id; }, jobId);
}

test('the trade opens their own work order PDF from the job', async ({ page }) => {
  const errors = watchErrors(page);
  await openJob(page, 'j-joon');
  // The headless shell has no PDF viewer, so record the tab the app opens
  // instead of loading the PDF in it.
  await page.evaluate(() => {
    window.__opened = [];
    window.open = () => { const tab = { closed: false, location: { href: 'about:blank' }, close() { this.closed = true; } }; window.__opened.push(tab); return tab; };
  });
  const row = page.getByRole('button', { name: /Work order\s*Open PDF/ });
  await expect(row).toBeVisible();
  await row.click();
  await expect.poll(() => page.evaluate(() => window.__opened.map((t) => t.location.href))).toEqual([expect.stringMatching(/^blob:/)]);
  const pdf = await page.evaluate(async () => { const r = await fetch(window.__opened[0].location.href); return { type: r.headers.get('content-type'), head: (await r.text()).slice(0, 8) }; });
  expect(pdf).toEqual({ type: 'application/pdf', head: '%PDF-1.4' });
  expect(errors).toEqual([]);
});

test('a job with no approved work order says so in words', async ({ page }) => {
  await openJob(page, 'j-dunc');
  await page.getByRole('button', { name: /Work order\s*Open PDF/ }).click();
  await expect(page.getByText('There is no approved work order on this job yet.')).toBeVisible();
});

test('builder work orders and POs stay off the Files tab for a trade', async ({ page }) => {
  await page.goto(crewUrl('#/jobs'));
  await page.waitForFunction(() => Boolean(window.__crewDemo));
  await page.evaluate(() => {
    const db = window.__crewDemo.db;
    db.documents.push({ id: 'd-bwo', job_id: 'j-joon', type: 'work_order', file_name: 'Builder work order.pdf', visible_to_trades: true, storage_url: 'https://example.test/bwo.pdf' });
    db.documents.push({ id: 'd-swms', job_id: 'j-joon', type: 'swms', file_name: 'SWMS.pdf', visible_to_trades: true, storage_url: 'https://example.test/swms.pdf' });
    location.hash = '#/job/j-joon?tab=files';
  });
  await expect(page.getByText('SWMS.pdf')).toBeVisible();
  await expect(page.getByText('Builder work order.pdf')).toHaveCount(0);
});
