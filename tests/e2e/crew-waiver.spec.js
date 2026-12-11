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
    for (const name of ['submit_job_waiver', 'create_waiver_link', 'cancel_waiver_link']) {
      const original = ops[name];
      ops[name] = (p, b) => {
        window.__waiverWrites.push({ action: name, ...b });
        if (window.__waiverFail) { const f = window.__waiverFail; window.__waiverFail = null; throw f(); }
        return original(p, b);
      };
    }
  });
  const row = page.locator('.kvrow', { hasText: 'Client waiver' });
  await expect(row).toBeVisible();
  await row.click();
  await expect(page).toHaveURL(/#\/job\/j-morl\/waiver/);
  await expect(page.locator('[data-waiver-pick]')).toHaveCount(5);
}

async function sign(page, which = '[data-waiver-sig]') {
  const pad = page.locator(which + ' canvas');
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
  await page.locator('[data-waiver-pick="1"]').click();
  await page.locator('[data-waiver-mode="here"]').click();
  await expect(page.locator('[data-waiver-wording]')).toContainText('drying');
  await expect(page.locator('[data-waiver-techsig]')).toHaveCount(0);
  const save = page.locator('[data-waiver-save]');
  await expect(save).toBeDisabled();
  await expect(page.locator('[data-waiver-need]')).toContainText('the tick to say they have read it');
  await expect(page.locator('[data-waiver-name]')).toHaveValue('Dana Whitlock');
  await expect(page.locator('[data-waiver-role] option')).toHaveText(['Insured property owner', "Owner's authorised representative"]);
  await page.locator('[data-waiver-role]').selectOption('authorised_representative');
  await page.locator('[data-waiver-ack] .check').click();
  await expect(save).toBeDisabled();
  await sign(page);
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByText('Signed and filed on the job')).toBeVisible();
  const writes = await page.evaluate(() => window.__waiverWrites);
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ job_id: 'j-morl', waiver_type: 'restoration_equipment', signer_name: 'Dana Whitlock', signer_role: 'authorised_representative', acknowledged: true, custom_notes: null });
  expect(writes[0].request_id).toMatch(/^[0-9a-f-]{36}$/);
  expect(writes[0].signature_png).toMatch(/^data:image\/png;base64,/);
  await page.getByRole('button', { name: 'Back to the job' }).click();
  await page.locator('.kvrow', { hasText: 'Client waiver' }).click();
  await expect(page.getByText('Already signed on this job')).toBeVisible();
  expect(errors).toEqual([]);
});

test('a refused save says it was not saved and the retry reuses the same request', async ({ page }) => {
  await openWaiver(page);
  await page.locator('[data-waiver-pick="4"]').click();
  await page.locator('[data-waiver-mode="here"]').click();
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

test('the authority form needs both signatures', async ({ page }) => {
  await openWaiver(page);
  await page.locator('[data-waiver-pick="0"]').click();
  await expect(page.getByText('You sign this one too.')).toBeVisible();
  await page.locator('[data-waiver-mode="here"]').click();
  await expect(page.locator('[data-waiver-wording]')).toContainText('tenant');
  await page.locator('[data-waiver-ack] .check').click();
  await sign(page);
  await expect(page.locator('[data-waiver-save]')).toBeDisabled();
  await expect(page.locator('[data-waiver-need]')).toContainText('your signature');
  await sign(page, '[data-waiver-techsig]');
  await expect(page.locator('[data-waiver-save]')).toBeEnabled();
  await page.locator('[data-waiver-save]').click();
  await expect(page.getByText('Signed and filed on the job')).toBeVisible();
  const writes = await page.evaluate(() => window.__waiverWrites);
  expect(writes[0]).toMatchObject({ action: 'submit_job_waiver', waiver_type: 'authority_to_proceed', signer_role: 'insured' });
  expect(writes[0].technician_signature_png).toMatch(/^data:image\/png;base64,/);
});

test('a link is made for the client, listed, and can be stopped', async ({ page }) => {
  const errors = watchErrors(page);
  await openWaiver(page);
  await page.locator('[data-waiver-pick="0"]').click();
  await page.locator('[data-waiver-mode="link"]').click();
  await expect(page.locator('[data-waiver-name]')).toHaveCount(0);
  await expect(page.locator('[data-waiver-save]')).toBeDisabled();
  await sign(page, '[data-waiver-techsig]');
  await page.locator('[data-waiver-save]').click();
  await expect(page.getByText('Link ready to send')).toBeVisible();
  await expect(page.locator('[data-waiver-message]')).toContainText('sign-waiver.html?t=');
  const sms = await page.locator('[data-waiver-sms]').getAttribute('href');
  expect(sms).toMatch(/^sms:[0-9+]*\?&body=/);
  const writes = await page.evaluate(() => window.__waiverWrites);
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({ action: 'create_waiver_link', job_id: 'j-morl', waiver_type: 'authority_to_proceed' });
  expect(writes[0].signature_png).toBeUndefined();
  await page.getByRole('button', { name: 'Back to the job' }).click();
  await page.locator('.kvrow', { hasText: 'Client waiver' }).click();
  const pending = page.locator('[data-waiver-links] [data-waiver-link]');
  await expect(pending).toHaveCount(1);
  await pending.getByRole('button', { name: 'Stop' }).click();
  await page.getByRole('button', { name: 'Stop the link' }).click();
  await expect(page.locator('[data-waiver-links]')).toHaveCount(0);
  expect(errors).toEqual([]);
});
