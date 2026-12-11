// Any trade books themselves on any job (Jan, 11 Dec 2026): "from the app, they
// need to assign themselves to it, and assign the booking date ... just give it
// a confirm screen." Pick days (including a later day), check them on the
// confirm screen, and only "Yes, book me" writes. Runs on the demo server.
const { test, expect } = require('@playwright/test');
const { crewUrl, watchErrors, PHONE } = require('../helpers/crew');

test.use(PHONE);

async function openKinross(page) {
  await page.goto(crewUrl('#/jobs'));
  await page.getByLabel('Search every job').fill('kinross');
  await page.locator('.item', { hasText: 'Kinross' }).first().click();
  await expect(page.getByText('Add yourself to clock on')).toBeVisible();
}

test('a trade picks days on a job they are not on, checks them, and is booked', async ({ page }) => {
  const errors = watchErrors(page);
  await openKinross(page);

  await page.getByRole('button', { name: 'Add me to this job' }).click();
  const pick = page.getByRole('dialog', { name: 'Which days?' });
  // Today is picked already; add Monday and a later day five weeks out.
  await pick.getByRole('button', { name: /Mon\s*16/ }).click();
  await pick.getByLabel('A later day').fill('2026-12-18');
  await expect(pick.getByText('Also picked: Fri 18 Dec')).toBeVisible();
  await pick.getByRole('button', { name: 'Next: check 3 days' }).click();

  const confirm = page.getByRole('dialog', { name: 'Book yourself on this job?' });
  await expect(confirm.getByText('Nothing is saved until you say yes.')).toBeVisible();
  await expect(confirm.getByText(/Today, Fri 13 Nov/)).toBeVisible();
  await expect(confirm.getByText('Mon 16 Nov')).toBeVisible();
  await expect(confirm.getByText('Fri 18 Dec')).toBeVisible();
  await expect(confirm.getByText('Nobody is texted, the customer included.', { exact: false })).toBeVisible();

  // Going back keeps the days picked.
  await confirm.getByRole('button', { name: 'Change days' }).click();
  await expect(pick.getByRole('button', { name: /Mon\s*16/ })).toHaveAttribute('aria-pressed', 'true');
  await pick.getByRole('button', { name: 'Next: check 3 days' }).click();
  await confirm.getByRole('button', { name: 'Yes, book me' }).click();

  await expect(page.locator('.toast', { hasText: 'for 3 days' })).toBeVisible();
  await expect(page.locator('.foot').getByRole('button', { name: 'Clock on' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('closing the confirm screen books nothing', async ({ page }) => {
  const errors = watchErrors(page);
  await openKinross(page);
  await page.getByRole('button', { name: 'Add me to this job' }).click();
  await page.getByRole('dialog', { name: 'Which days?' }).getByRole('button', { name: 'Next: check and confirm' }).click();
  const confirm = page.getByRole('dialog', { name: 'Book yourself on this job?' });
  await confirm.getByRole('button', { name: 'Close' }).click();
  await expect(confirm).toHaveCount(0);
  await expect(page.locator('.foot').getByRole('button', { name: 'Add me to this job' })).toBeVisible();
  await expect(page.getByText('Add yourself to clock on')).toBeVisible();
  expect(errors).toEqual([]);
});
