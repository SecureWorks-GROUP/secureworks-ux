// The client's own page for signing a form by link (sign-waiver.html, ops-api
// waiver_link_public / waiver_link_sign). The ops-api calls are stubbed here.
const { test, expect } = require('@playwright/test');

test.use({ viewport: { width: 390, height: 844 } });

const TOKEN = 'a'.repeat(43);
const READ = {
  ok: true, status: 'pending',
  company: { name: 'SecureWorks Group' },
  job: { job_number: 'DEMO-0001', site_address: '12 Example Street, Demoville WA 6000', client_name: 'Jo Client' },
  waiver: { type: 'authority_to_proceed', title: 'Authority to Proceed, Remove and Dispose', clauses: ['First point.', 'A tenant or occupant who is not the owner cannot sign this form.'], custom_notes: 'Kitchen carpet.' },
  technician_name: 'Jean', technician_signed: true,
  signer_roles: [{ value: 'insured', label: 'Insured property owner' }, { value: 'authorised_representative', label: "Owner's authorised representative" }],
  expires_at: '2099-01-01T00:00:00Z', signed: null,
};

async function draw(page) {
  const pad = page.locator('[data-sign-pad] canvas');
  await pad.scrollIntoViewIfNeeded();
  const box = await pad.boundingBox();
  await page.mouse.move(box.x + 30, box.y + 90);
  await page.mouse.down();
  for (let i = 1; i <= 20; i++) await page.mouse.move(box.x + 30 + i * 12, box.y + 90 - Math.sin(i / 2) * 25);
  await page.mouse.up();
}

test('the client reads, signs and gets their copy', async ({ page }) => {
  const posts = [];
  await page.route('**/functions/v1/ops-api?action=waiver_link_public*', (r) => r.fulfill({ json: READ }));
  await page.route('**/functions/v1/ops-api?action=waiver_link_sign*', (r) => {
    posts.push(r.request().postDataJSON());
    r.fulfill({ json: { ok: true, signed: { signer_name: 'Jo Client', signed_at: '2026-12-11T02:00:00Z', pdf_url: 'https://example.test/signed.pdf' } } });
  });
  await page.goto('/sign-waiver.html?t=' + TOKEN);
  await expect(page.locator('[data-sign-title]')).toHaveText('Authority to Proceed, Remove and Dispose');
  await expect(page.locator('[data-sign-wording]')).toContainText('Jean from SecureWorks Group has already signed');
  const go = page.locator('[data-sign-go]');
  await expect(go).toBeDisabled();
  await page.locator('[data-sign-name]').fill('Jo Client');
  await page.locator('[data-sign-ack]').check();
  await draw(page);
  await expect(go).toBeEnabled();
  await go.click();
  await expect(page.locator('[data-sign-done]')).toContainText('Thank you, signed');
  await expect(page.locator('[data-sign-pdf]')).toHaveAttribute('href', 'https://example.test/signed.pdf');
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({ token: TOKEN, signer_name: 'Jo Client', signer_role: 'insured', acknowledged: true });
  expect(posts[0].signature_png).toMatch(/^data:image\/png;base64,/);
  expect(posts[0].request_id).toMatch(/^[0-9a-f-]{36}$/);
});

test('a used or stopped link says so in words', async ({ page }) => {
  await page.route('**/functions/v1/ops-api?action=waiver_link_public*', (r) => r.fulfill({ json: { ...READ, status: 'cancelled' } }));
  await page.goto('/sign-waiver.html?t=' + TOKEN);
  await expect(page.getByRole('heading', { name: 'This link was stopped' })).toBeVisible();
  await expect(page.locator('[data-sign-go]')).toHaveCount(0);
});

test('a short link is refused without calling the server', async ({ page }) => {
  let called = false;
  await page.route('**/functions/v1/ops-api*', (r) => { called = true; r.abort(); });
  await page.goto('/sign-waiver.html?t=abc');
  await expect(page.getByRole('heading', { name: 'This link is not complete' })).toBeVisible();
  expect(called).toBe(false);
});
