// SecureWorks Crew: a restoration job opens in SecureScan in one tap, already
// linked (securescan://job?job_id=...), and says what the next capture is.
// Demo server only.
const { test, expect } = require('@playwright/test');
const { crewUrl, watchErrors, PHONE } = require('../helpers/crew');

test.use(PHONE);

async function openAsRestoration(page, metadata) {
  await page.goto(crewUrl('#/jobs'));
  await page.waitForFunction(() => Boolean(window.__crewDemo));
  await page.evaluate((md) => {
    const j = window.__crewDemo.db.jobs.find((x) => x.id === 'j-morl');
    j.job_number = 'SWRESTO-261290';
    j.metadata = { ...(j.metadata || {}), ...md };
  }, metadata || {});
  await page.evaluate(() => { location.hash = '#/job/j-morl'; });
}

test('a restoration job has one tap into SecureScan, linked to the job', async ({ page }) => {
  const errors = watchErrors(page);
  await openAsRestoration(page);
  const go = page.locator('[data-open-securescan]');
  await expect(go).toHaveCount(1);
  await expect(go).toHaveText('Open in SecureScan');
  const href = await go.getAttribute('href');
  expect(href).toMatch(/^securescan:\/\/job\?/);
  const q = new URLSearchParams(href.split('?')[1]);
  expect(q.get('job_id')).toBe('j-morl');
  expect(q.get('job_number')).toBe('SWRESTO-261290');
  await expect(page.locator('.jr-scan')).toContainText('talk as you go');
  expect(errors).toEqual([]);
});

test('after the setup visit the card points at the completion visit', async ({ page }) => {
  await openAsRestoration(page, { restoration_setup: { visit_id: 'v2' } });
  await expect(page.locator('.jr-scan')).toContainText('Next: the completion visit');
});

test('a make-safe job has no SecureScan card', async ({ page }) => {
  await page.goto(crewUrl('#/job/j-morl'));
  await page.waitForFunction(() => Boolean(window.__crewDemo));
  await expect(page.locator('.jr-band')).toBeVisible();
  await expect(page.locator('[data-open-securescan]')).toHaveCount(0);
});
