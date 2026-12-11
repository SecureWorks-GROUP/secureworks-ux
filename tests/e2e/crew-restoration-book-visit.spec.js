// SecureWorks Crew: a restoration job comes in with the trade on it and no
// date (owner, 20 Nov 2026). The trade rings the client and books the day in
// Crew (ops-api book_restoration_visit). Once dated, the office moves it.
// Demo server only.
const { test, expect } = require('@playwright/test');
const { crewUrl, watchErrors, PHONE } = require('../helpers/crew');

test.use(PHONE);

async function openUndatedRestoration(page) {
  await page.goto(crewUrl('#/jobs'));
  await page.waitForFunction(() => Boolean(window.__crewDemo));
  await page.evaluate(() => {
    const db = window.__crewDemo.db;
    const j = db.jobs.find((x) => x.id === 'j-morl');
    j.job_number = 'SWRESTO-261290';
    j.metadata = { ...(j.metadata || {}), makesafe_job_family: 'restoration' };
    db.assignments = db.assignments.filter((a) => !(a.job_id === 'j-morl' && a.user_id === db.me.id));
    db.assignments.push({ id: 'a-undated', job_id: 'j-morl', user_id: db.me.id, scheduled_date: null, start_time: null, status: 'scheduled', role: 'lead_installer', assignment_type: 'install', is_lead: true, clocked_on_at: null, clocked_off_at: null, started_at: null, completed_at: null, hours_worked: null, break_minutes: 0, notes: 'Restoration intake' });
  });
  await page.evaluate(() => { location.hash = '#/job/j-morl'; });
}

test('an undated restoration visit is booked from the job, with a start time', async ({ page }) => {
  const errors = watchErrors(page);
  await openUndatedRestoration(page);
  await expect(page.locator('.jr-footline')).toContainText('No day set yet');
  await page.getByRole('button', { name: 'Book the visit' }).click();
  const sheet = page.locator('[data-book-visit]');
  await expect(sheet).toBeVisible();
  await expect(page.locator('[data-book-visit-save]')).toBeDisabled();
  // Tue 17 Nov: the demo's today is Fri 13 Nov.
  await sheet.locator('.daypick', { hasText: '17' }).click();
  await page.locator('[data-book-visit-start]').fill('08:30');
  await page.locator('[data-book-visit-save]').click();
  await expect(page.getByText('Visit booked for')).toBeVisible();
  const row = await page.evaluate(() => window.__crewDemo.db.assignments.find((a) => a.id === 'a-undated'));
  expect(row.scheduled_date).toBe('2026-11-17');
  expect(row.start_time).toBe('08:30');
  expect(row.status).toBe('confirmed');
  await expect(page.getByRole('button', { name: 'Book the visit' })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('a later day can be picked up to 120 days ahead, and the server refusal is shown in words', async ({ page }) => {
  await openUndatedRestoration(page);
  await page.getByRole('button', { name: 'Book the visit' }).click();
  await page.getByRole('button', { name: 'A later day' }).click();
  const input = page.locator('[data-book-visit-date]');
  await expect(input).toHaveAttribute('min', '2026-11-13');
  await expect(input).toHaveAttribute('max', '2027-03-13');
  await input.fill('2027-01-20');
  await page.evaluate(() => {
    const db = window.__crewDemo.db;
    db.assignments.find((a) => a.id === 'a-undated').scheduled_date = '2026-11-20';
  });
  await page.locator('[data-book-visit-save]').click();
  await expect(page.getByText('This visit is already booked. To change it, ask the office.')).toBeVisible();
});

test('a job that is not restoration has no Book the visit', async ({ page }) => {
  await page.goto(crewUrl('#/job/j-morl'));
  await page.waitForFunction(() => Boolean(window.__crewDemo));
  await expect(page.locator('.jr-band')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Book the visit' })).toHaveCount(0);
});
