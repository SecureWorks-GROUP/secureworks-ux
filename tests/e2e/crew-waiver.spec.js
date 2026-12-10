// SecureWorks Crew: the client signs a waiver on the trade's phone and the
// server files the signed PDF on the job (ops-api job_waivers /
// submit_job_waiver, secureworks-backend job_waivers.ts). Demo server only.
const { test, expect } = require('@playwright/test');
const { crewUrl, watchErrors, PHONE } = require('../helpers/crew');

test.use(PHONE);

async function openWaiver(page) {
  await page.goto(crewUrl('#/job/j-morl'));
  await page.waitForFunction(() => Boolean(window.__crewDemo));
  await page.evaluate(() => {
    const { ops } = window.__crewDemo;
    window.__waiverWrites = [];
    const original = ops.submit_job_waiver;
    ops.submit_job_waiver = (p, b) => {
      window.__waiverWrites.push({ ...b });
      if (window.__waiverFail) { const f = window.__waiverFail; window.__waiverFail = null; throw f(); }
      return original(p, b);
    };
  });
  const row = page.locator('.kvrow', { hasText: 'Client waiver' });
  await expect(row).toBeVisible();
  await row.click();
  await expect(page).toHaveURL(/#\/job\/j-morl\/waiver/);
  await expect(page.locator('[data-waiver-pick]')).toHaveCount(4);
}

async function sign(page) {
  const pad = page.locator('[data-waiver-sig] canvas');
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  const y = box.y + box.height * 0.55;
  await page.mouse.move(box.x + 30, y);
  await page.mouse.down();
  for (let i = 1; i <= 24; i++) await page.mouse.move(box.x + 30 + i * 9, y - Math.sin(i / 2.5) * 26 - i);
  await page.mouse.up();
}

test('a client reads, signs and the waiver is filed on the job', async ({ page }) => {
  const errors = watchErrors(page);
  await openWaiver(page);
  await page.locator('[data-waiver-pick="0"]').click();
  await expect(page.locator('[data-waiver-wording]')).toContainText('drying');
  const save = page.locator('[data-waiver-save]');
  await expect(save).toBeDisabled();
  await expect(page.locator('[data-waiver-need]')).toContainText('the tick to say they have read it');
  await expect(page.locator('[data-waiver-name]')).toHaveValue('Dana Whitlock');
  await page.locator('[data-waiver-role]').selectOption('homeowner');
  await page.locator('[data-waiver-ack] .check').click();
  await expect(save).toBeDisabled();
  await sign(page);
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByText('Signed and filed on the job')).toBeVisible();
  const writes = await page.evaluate(() => window.__waiverWrites);
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ job_id: 'j-morl', waiver_type: 'restoration_equipment', signer_name: 'Dana Whitlock', signer_role: 'homeowner', acknowledged: true, custom_notes: null });
  expect(writes[0].request_id).toMatch(/^[0-9a-f-]{36}$/);
  expect(writes[0].signature_png).toMatch(/^data:image\/png;base64,/);
  await page.getByRole('button', { name: 'Back to the job' }).click();
  await page.locator('.kvrow', { hasText: 'Client waiver' }).click();
  await expect(page.getByText('Already signed on this job')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a refused save says it was not saved and the retry reuses the same request', async ({ page }) => {
  await openWaiver(page);
  await page.locator('[data-waiver-pick="3"]').click();
  await expect(page.locator('[data-waiver-need]')).toContainText('site notes');
  await page.locator('[data-waiver-notes]').fill('Client asked us to leave the shed floor as is.');
  await page.locator('[data-waiver-ack] .check').click();
  await sign(page);
  await page.evaluate(async () => {
    const { ApiError } = await import('/crew/js/lib/api.js');
    window.__waiverFail = () => new ApiError('Not your job', { status: 403, code: 'access_denied', body: { ok: false, error: 'Not your job', code: 'access_denied' } });
  });
  await page.locator('[data-waiver-save]').click();
  await expect(page.locator('[data-waiver-error]')).toContainText('Not saved. Only crew on this job');
  await page.locator('[data-waiver-save]').click();
  await expect(page.getByText('Signed and filed on the job')).toBeVisible();
  const writes = await page.evaluate(() => window.__waiverWrites);
  expect(writes).toHaveLength(2);
  expect(writes[1].request_id).toBe(writes[0].request_id);
  expect(writes[1].custom_notes).toBe('Client asked us to leave the shed floor as is.');
});
