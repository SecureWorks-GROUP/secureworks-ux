// SecureWorks Crew: the installer work pack on a fencing job (#/job/<id>,
// Details). One press reads ops-api my_installer_work_pack with only the job
// and saves the PDF from a Blob inside the app. A refusal is said in words and
// saves nothing. Not shown on other job types. Demo data only.
const fs = require('fs');
const { test, expect } = require('@playwright/test');
const { crewUrl, watchErrors, PHONE } = require('../helpers/crew');

test.use(PHONE);

const row = (page) => page.locator('.kvrow', { hasText: 'Work pack' });

async function openJob(page, id) {
  await page.goto(crewUrl(`#/job/${id}`));
  await page.waitForFunction(() => Boolean(window.__crewDemo));
  await page.evaluate(() => {
    const real = window.__crewDemo.ops.my_installer_work_pack;
    window.__workPackCalls = [];
    window.__crewDemo.ops.my_installer_work_pack = (p, b) => { window.__workPackCalls.push({ ...p }); return real(p, b); };
  });
}

test('a fencing job has a Work pack row; it saves the PDF and sends only the job', async ({ page }) => {
  const errors = watchErrors(page);
  await openJob(page, 'j-joon');
  await expect(page.getByRole('heading', { name: 'SWF-26767' })).toBeVisible();
  await expect(row(page)).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), row(page).click()]);
  expect(download.suggestedFilename()).toBe('Work pack SWF-26767.pdf');
  const text = fs.readFileSync(await download.path(), 'latin1');
  expect(text.startsWith('%PDF-')).toBe(true);
  expect(text).toContain('Installer work pack');
  await expect(page.locator('.toast', { hasText: 'Work pack saved' })).toBeVisible();
  const calls = await page.evaluate(() => window.__workPackCalls);
  expect(calls).toEqual([{ job_id: 'j-joon', format: 'pdf' }]);
  expect(errors).toEqual([]);
});

test('while the server switch is off, the row says so and nothing is saved', async ({ page }) => {
  const errors = watchErrors(page);
  await openJob(page, 'j-joon');
  await page.evaluate(() => { window.__crewDemo.db.workPackRefuse = { status: 403, code: 'installer_work_pack_off' }; });
  let downloaded = false;
  page.on('download', () => { downloaded = true; });
  await row(page).click();
  await expect(page.locator('.toast', { hasText: 'Work packs are not switched on yet.' })).toBeVisible();
  expect(downloaded).toBe(false);
  // The refusal is an expected answer, not a page error.
  expect(errors.filter((e) => !/403/.test(e))).toEqual([]);
});

test('a patio job has no Work pack row', async ({ page }) => {
  await openJob(page, 'j-dunc');
  await expect(page.getByRole('heading', { name: 'SWP-26339' })).toBeVisible();
  await expect(row(page)).toHaveCount(0);
});
