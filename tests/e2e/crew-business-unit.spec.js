// SecureWorks Crew: each invoice line names the part of the business it is
// charged to (owner, 11 Dec 2026). Each job starts on its own part; the trade
// can change it per job in the line sheet. Every check runs on the demo server.
const { test, expect } = require('@playwright/test');
const { crewUrl, watchErrors, PHONE } = require('../helpers/crew');

test.use(PHONE);

async function openWeek(page, setup) {
  await page.goto(crewUrl('#/jobs'));
  await page.waitForFunction(() => Boolean(window.__crewDemo));
  await page.evaluate(() => {
    const ops = window.__crewDemo.ops; const real = ops.generate_trade_invoice;
    window.__sent = [];
    ops.generate_trade_invoice = (p, b) => { window.__sent.push(JSON.parse(JSON.stringify(b))); return real(p, b); };
  });
  if (setup) await page.evaluate(setup);
  await page.evaluate(() => { location.hash = '#/pay/week/2026-11-09'; });
  await expect(page.locator('.pay-row').first()).toBeVisible();
}

async function fillTimes(page, name, start, finish) {
  await page.locator('.pay-row', { hasText: name }).first().click();
  const sheet = page.getByRole('dialog', { name });
  await sheet.locator('input[type="time"]').first().fill(start);
  await sheet.locator('input[type="time"]').nth(1).fill(finish);
  await sheet.getByRole('button', { name: '30 min', exact: true }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

/** Leave off any day still missing its times, so the invoice can go. */
async function leaveOffUnfinished(page) {
  while (await page.locator('.pay-row.todo').count()) {
    const row = page.locator('.pay-row.todo').first();
    const name = (await row.locator('b').first().textContent()).trim();
    await row.click();
    const s = page.getByRole('dialog', { name });
    await s.getByRole('switch', { name: /Leave this off the invoice/ }).click();
    await s.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
}

async function sendInvoice(page) {
  await page.getByRole('button', { name: 'Send invoice' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Send/ }).click();
  await expect(page.getByRole('heading', { name: 'Invoice sent' })).toBeVisible();
  return page.evaluate(() => window.__sent);
}

test('each job starts on its own part of the business, and one pick moves every line of that job', async ({ page }) => {
  const errors = watchErrors(page);
  await openWeek(page);

  // The timesheet says where each job goes before anything is tapped.
  await expect(page.locator('.pay-row', { hasText: 'Morley' }).locator('[data-unit]')).toHaveText('Insurance');
  await expect(page.locator('.pay-row', { hasText: 'Joondalup' }).first().locator('[data-unit]')).toHaveText('Fencing');
  // A job the server gives no starting part shows none, and goes as before.
  await expect(page.locator('.pay-row', { hasText: 'Wembley' }).locator('[data-unit]')).toHaveCount(0);

  await fillTimes(page, 'Wembley', '07:00', '14:00');

  // Joondalup was temporary fencing this week: one pick in its line sheet.
  await page.locator('.pay-row', { hasText: 'Joondalup' }).first().click();
  const sheet = page.getByRole('dialog', { name: 'Joondalup' });
  const picks = sheet.locator('[data-unit-picks]');
  await expect(picks.getByRole('button')).toHaveText(['Fencing', 'Temp fencing', 'Patios', 'Sheds', 'Insurance', 'Restoration']);
  await expect(picks.getByRole('button', { name: 'Fencing', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet.getByText('Every line for this job goes here. It does not change your pay.')).toBeVisible();
  await picks.getByRole('button', { name: 'Temp fencing' }).click();
  await sheet.locator('input[type="time"]').first().fill('07:00');
  await sheet.locator('input[type="time"]').nth(1).fill('15:00');
  await sheet.getByRole('button', { name: '30 min', exact: true }).click();
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  for (const row of await page.locator('.pay-row', { hasText: 'Joondalup' }).all()) {
    await expect(row.locator('[data-unit]')).toHaveText('Temp fencing');
  }
  await leaveOffUnfinished(page);

  await page.getByRole('button', { name: 'Review invoice' }).click();
  await expect(page.locator('.pay-line', { hasText: 'Morley' }).locator('[data-unit]')).toHaveText('Insurance');
  await expect(page.locator('.pay-line', { hasText: 'Joondalup' }).first().locator('[data-unit]')).toHaveText('Temp fencing');

  const sent = await sendInvoice(page);
  expect(sent).toHaveLength(1);
  // Each sent line, by the job its assignment is on.
  const jobOf = await page.evaluate(() => Object.fromEntries(window.__crewDemo.db.assignments.map((a) => [a.id, a.job_id])));
  const unitsOn = (jobId) => sent[0].manual_assignments.filter((x) => jobOf[x.assignment_id] === jobId).map((x) => x.business_unit);
  expect(unitsOn('j-morl')).toEqual(['insurance']);
  expect(unitsOn('j-joon')).toEqual(['temp_fencing']);
  expect(unitsOn('j-sper')).toEqual(['fencing']); // another fencing job keeps its own part
  expect(unitsOn('j-wemb')).toEqual([undefined]);
  expect(errors).toEqual([]);
});

test('when the server sends no list, there is no tag, no picker and nothing extra sent', async ({ page }) => {
  const errors = watchErrors(page);
  await openWeek(page, () => { window.__crewDemo.db.flags.businessUnits = false; });
  await expect(page.locator('[data-unit]')).toHaveCount(0);
  await fillTimes(page, 'Wembley', '07:00', '14:00');
  await page.locator('.pay-row', { hasText: 'Joondalup' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Joondalup' }).locator('[data-unit-picks]')).toHaveCount(0);
  await page.getByRole('dialog', { name: 'Joondalup' }).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await leaveOffUnfinished(page);
  await page.getByRole('button', { name: 'Review invoice' }).click();
  await expect(page.locator('[data-unit]')).toHaveCount(0);
  const sent = await sendInvoice(page);
  expect(sent).toHaveLength(1);
  expect(sent[0].manual_assignments.length).toBeGreaterThan(0);
  expect([...sent[0].manual_assignments, ...sent[0].extra_items].every((x) => !('business_unit' in x))).toBe(true);
  expect(errors).toEqual([]);
});
