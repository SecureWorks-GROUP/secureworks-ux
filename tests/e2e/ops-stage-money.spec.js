// Ops Dash stage money (Shaun, 30 Dec 2026): in each stage header on the
// Fencing, Patio, Decking and all-jobs boards, in small grey text, the stage's
// total, the money received and what is left to invoice, all including GST
// (search `// <stage-money>` in ops.html).
//
// Every figure is the back end's `stage_money` block
// (secureworks-backend docs/pipeline-stage-money-v1.md); the page adds nothing
// up. These specs hold the rules the page owes that block: ask for it, draw
// nothing without it, never show $0 for money that was not read, name the
// jobs a total leaves out, and keep every stage's coloured line level.
const { test, expect } = require('@playwright/test');
const { installSupabaseAuthStub } = require('../helpers/auth');

function card(id, status, extra) {
  return Object.assign({
    id, type: 'fencing', status, client_name: 'Fixture ' + id, site_suburb: 'Perth',
    value: 1000, days_in_stage: 1,
  }, extra);
}

function col(jobs, priced, value, invoiced, paid, left) {
  return { jobs, priced_jobs: priced, value_inc: value, invoiced_inc: invoiced, paid_inc: paid, left_to_invoice_inc: left };
}

// Shaun's example: three jobs in Awaiting Supplier, $3,000 + $4,500 + $1,200.
function fencingBoard(overrides) {
  const columns = {
    quoted: [card('q1', 'quoted'), card('q2', 'quoted')],
    accepted: [card('a1', 'accepted'), card('a2', 'accepted')],
    awaiting_supplier: [card('s1', 'awaiting_supplier'), card('s2', 'awaiting_supplier'), card('s3', 'awaiting_supplier')],
    in_progress: [card('p1', 'in_progress')],
    scheduled: [],
  };
  const stage_money = Object.assign({
    status: 'ok',
    gst: 'inc',
    complete: true,
    columns: {
      quoted: col(2, 2, 15250.4, 0, 0, 15250.4),
      accepted: col(2, 1, 2000, 1000, 1000, 1000),
      awaiting_supplier: col(3, 3, 8700, 3750, 2500, 4950),
      in_progress: col(1, 0, 0, 400, 400, 0),
      scheduled: col(0, 0, 0, 0, 0, 0),
    },
  }, overrides);
  return { columns, total: 8, stage_money };
}

async function openBoard(page, tab, answer) {
  // All external traffic stays offline, including auth and background modules.
  await page.route('https://**/*', route => route.abort());
  await installSupabaseAuthStub(page, { users: {}, profileEndpoint: 'https://offline.invalid/profile' });
  await page.goto('/ops.html');
  await page.evaluate(({ tab, answer }) => {
    _opsAppStarted = true;
    _jobView = 'kanban';
    _showDrafts = false;
    _salesDrawerOpen = true;
    // The tab and its job type, set as setPipelineTab sets them. It is not
    // called here because it starts a board load of its own.
    _pipelineTab = tab;
    _jobFilter = { fencing: 'fencing', patio: 'patio', repairs: 'repair' }[tab];
    window.pipelineParams = [];
    window.opsFetch = async (action, params) => {
      if (action === 'pipeline_stamp') return { stamp: 'r1' };
      if (action === 'pipeline') {
        pipelineParams.push(Object.assign({}, params));
        return JSON.parse(JSON.stringify(answer));
      }
      throw new Error('Unexpected read: ' + action);
    };
    const gate = document.getElementById('swAuthGate');
    const style = document.getElementById('swAuthGateStyle');
    if (gate) gate.remove();
    if (style) style.remove();
  }, { tab, answer });
  await page.evaluate(() => loadJobs());
}

const money = (page, status) => page.locator('.kanban-col-money[data-stage-money="' + status + '"]');
const parts = async (page, status) => (await money(page, status).locator('span').allTextContents());

// Where each stage header on the board ends (its coloured line) and how tall it
// is, rounded to the pixel, as a list of the different values seen.
const headerLines = (page) => page.evaluate(() => {
  const heads = Array.from(document.querySelectorAll('.kanban-container .kanban-col > .kanban-col-header'));
  const uniq = (list) => Array.from(new Set(list.map((n) => Math.round(n))));
  return {
    headers: heads.length,
    withMoney: heads.filter((h) => h.querySelector('.kanban-col-money')).length,
    bottoms: uniq(heads.map((h) => h.getBoundingClientRect().bottom)),
    heights: uniq(heads.map((h) => h.getBoundingClientRect().height)),
    rowsPerHeader: uniq(heads.map((h) => h.querySelectorAll('.kanban-col-money .km-row').length)),
  };
});

test('each stage shows its total, received and to invoice, straight from the back end', async ({ page }) => {
  await openBoard(page, 'fencing', fencingBoard());

  // The board asked for the block, for this board's job type.
  const asked = await page.evaluate(() => pipelineParams);
  expect(asked.length).toBeGreaterThan(0);
  expect(asked[asked.length - 1]).toMatchObject({ type: 'fencing', stage_money: '1' });

  // Shaun's example.
  expect(await parts(page, 'awaiting_supplier')).toEqual(['$8,700 total', '$2,500 received', '$4,950 to invoice']);

  // It sits inside the stage header, so it is above the header's coloured line
  // and the job cards start under that line.
  const column = page.locator('.kanban-col[data-status="awaiting_supplier"]');
  await expect(column.locator('.kanban-col-header.has-money > .kanban-col-money')).toHaveCount(1);
  await expect(column.locator('.kanban-col-header .count')).toHaveText('3');
  const place = await column.evaluate((el) => {
    const header = el.querySelector('.kanban-col-header').getBoundingClientRect();
    const line = el.querySelector('.kanban-col-money').getBoundingClientRect();
    const count = el.querySelector('.kanban-col-header .count').getBoundingClientRect();
    const firstCard = el.querySelector('.kanban-card').getBoundingClientRect();
    return {
      moneyAboveColouredLine: line.bottom <= header.bottom,
      moneyUnderNameAndCount: line.top >= count.bottom,
      cardsUnderColouredLine: firstCard.top >= header.bottom,
      borderWidth: parseFloat(getComputedStyle(el.querySelector('.kanban-col-header')).borderBottomWidth),
    };
  });
  expect(place).toEqual({ moneyAboveColouredLine: true, moneyUnderNameAndCount: true, cardsUnderColouredLine: true, borderWidth: 2 });

  // Small grey text, with a hover line saying what the three figures are.
  const look = await money(page, 'awaiting_supplier').evaluate((el) => {
    const cs = getComputedStyle(el);
    return { size: parseFloat(cs.fontSize), title: el.getAttribute('title') };
  });
  expect(look.size).toBeLessThan(12);
  expect(look.title).toContain('including GST');

});

test('a stage with no jobs shows $0, and every coloured line sits at the same height', async ({ page }) => {
  await openBoard(page, 'fencing', fencingBoard());

  // No jobs in the stage is a true $0, whether or not the back end listed the stage.
  await expect(page.locator('.kanban-col[data-status="scheduled"] .kanban-card')).toHaveCount(0);
  expect(await parts(page, 'scheduled')).toEqual(['$0 total', '$0 received', '$0 to invoice']);
  expect(await parts(page, 'order_materials')).toEqual(['$0 total', '$0 received', '$0 to invoice']);

  // Every stage header, empty or not, and the Status Mapping Gap column: two money
  // rows, one height, one line.
  const lines = await headerLines(page);
  expect(lines.headers).toBeGreaterThan(5);
  expect(lines.withMoney).toBe(lines.headers);
  expect(lines.rowsPerHeader).toEqual([2]);
  expect(lines.heights).toHaveLength(1);
  expect(lines.bottoms).toHaveLength(1);

  // Total and received on the first row, to invoice on the second.
  const rows = await money(page, 'awaiting_supplier').locator('.km-row').evaluateAll(
    (els) => els.map((el) => Array.from(el.querySelectorAll('span')).map((sp) => sp.textContent)));
  expect(rows).toEqual([['$8,700 total', '$2,500 received'], ['$4,950 to invoice']]);
});

test('long figures and notes never push a coloured line down', async ({ page }) => {
  const answer = fencingBoard({ complete: false });
  answer.stage_money.columns.accepted = col(2, 1, 1271789, 105471, 105471, 1166318);
  await openBoard(page, 'fencing', answer);
  expect(await parts(page, 'accepted')).toEqual(
    ['$1,271,789 total', '$105,471 received', '$1,166,318 to invoice', '1 not priced', 'may be short']);
  const lines = await headerLines(page);
  expect(lines.heights).toHaveLength(1);
  expect(lines.bottoms).toHaveLength(1);
  // A row that had to be cut is still readable in full on hover.
  expect(await money(page, 'accepted').getAttribute('title')).toContain('1 not priced, may be short. All including GST.');
});

test('jobs with no price are named, never counted as $0', async ({ page }) => {
  await openBoard(page, 'fencing', fencingBoard());
  // One of the two Accepted jobs has no price: the total says so.
  expect(await parts(page, 'accepted')).toEqual(['$2,000 total', '$1,000 received', '$1,000 to invoice', '1 not priced']);
  // No job in the stage has a price: no "$0 total", and no made-up amount left.
  // The money received on it is real and still shown.
  expect(await parts(page, 'in_progress')).toEqual(['No price on file', '$400 received']);
});

test('a Sales stage shows its total only', async ({ page }) => {
  await openBoard(page, 'fencing', fencingBoard());
  expect(await parts(page, 'quoted')).toEqual(['$15,250 total']);
});

test('an older back end with no block draws the board exactly as before', async ({ page }) => {
  const answer = fencingBoard();
  delete answer.stage_money;
  await openBoard(page, 'fencing', answer);
  await expect(page.locator('.kanban-col[data-status="awaiting_supplier"] .kanban-card')).toHaveCount(3);
  await expect(page.locator('.kanban-col-money')).toHaveCount(0);
});

test('invoices that were not read say so, never $0 received', async ({ page }) => {
  const answer = fencingBoard({ status: 'failed' });
  Object.values(answer.stage_money.columns).forEach((c) => {
    c.invoiced_inc = null; c.paid_inc = null; c.left_to_invoice_inc = null;
  });
  await openBoard(page, 'fencing', answer);
  expect(await parts(page, 'awaiting_supplier')).toEqual(['$8,700 total', 'payments not read']);
  expect(await parts(page, 'in_progress')).toEqual(['No price on file', 'payments not read']);
  // No ops stage on the board claims a received or to-invoice figure.
  const all = (await page.locator('.kanban-container .kanban-col-money').allTextContents()).join(' | ');
  expect(all).not.toContain('received');
  expect(all).not.toContain('to invoice');
  // A stage with no jobs still has a true $0 total, but claims nothing about payments.
  expect(await parts(page, 'scheduled')).toEqual(['$0 total', 'payments not read']);
});

test('a board read that was cut short says the figures may be short', async ({ page }) => {
  await openBoard(page, 'fencing', fencingBoard({ complete: false }));
  expect(await parts(page, 'awaiting_supplier')).toEqual(['$8,700 total', '$2,500 received', '$4,950 to invoice', 'may be short']);
});

test('the Patio board shows it too, above the council line in Approvals', async ({ page }) => {
  const answer = {
    columns: {
      approvals: [
        card('c1', 'approvals', { type: 'patio', council_count: 1, council_status: 'in_progress' }),
        card('c2', 'approvals', { type: 'patio', council_count: 0 }),
      ],
    },
    total: 2,
    stage_money: {
      status: 'ok', gst: 'inc', complete: true,
      columns: { approvals: col(2, 2, 162543, 19812, 19812, 142731) },
    },
  };
  await openBoard(page, 'patio', answer);
  const asked = await page.evaluate(() => pipelineParams);
  expect(asked[asked.length - 1]).toMatchObject({ type: 'patio', stage_money: '1' });
  expect(await parts(page, 'approvals')).toEqual(['$162,543 total', '$19,812 received', '$142,731 to invoice']);
  const column = page.locator('.kanban-col[data-status="approvals"]');
  await expect(column.locator('.kanban-col-header > .kanban-col-money')).toHaveCount(1);
  await expect(column).toContainText('1 in progress');
});

test('the Repairs board does not ask for it', async ({ page }) => {
  await openBoard(page, 'repairs', { columns: {}, total: 0 });
  const asked = await page.evaluate(() => pipelineParams);
  expect(asked.length).toBeGreaterThan(0);
  expect(asked[asked.length - 1].type).toBe('repair');
  expect('stage_money' in asked[asked.length - 1]).toBe(false);
  await expect(page.locator('.kanban-col-money')).toHaveCount(0);
});

test('the rules, on their own', async ({ page }) => {
  await page.route('https://**/*', route => route.abort());
  await page.goto('/ops.html');
  await page.waitForFunction(() => typeof window.StageMoneyCore === 'object');
  const out = await page.evaluate(() => {
    const ok = { status: 'ok', complete: true, columns: {
      a: { jobs: 1, priced_jobs: 1, value_inc: 1234.56, invoiced_inc: 0, paid_inc: 0, left_to_invoice_inc: 1234.56 },
      empty: { jobs: 0, priced_jobs: 0, value_inc: 0, invoiced_inc: 0, paid_inc: 0, left_to_invoice_inc: 0 },
    } };
    const text = (list) => list && list.map((p) => p.text);
    return {
      nothing: [
        StageMoneyCore.parts(null, 'a'),
        StageMoneyCore.parts({}, 'a'),
        StageMoneyCore.parts(ok, 'empty', { sales: true }),
      ],
      // No jobs: a true $0, also for a stage the block does not list.
      empty: [text(StageMoneyCore.parts(ok, 'empty')), text(StageMoneyCore.parts(ok, 'not_a_stage'))],
      rows: StageMoneyCore.rows(ok, 'a').map(text),
      noRows: StageMoneyCore.rows(null, 'a'),
      // A stage with money but nothing received yet shows a true $0.
      zero: text(StageMoneyCore.parts(ok, 'a')),
      dollars: [StageMoneyCore.dollars(0), StageMoneyCore.dollars(999.5), StageMoneyCore.dollars(1234567.49)],
    };
  });
  expect(out.nothing).toEqual([null, null, null]);
  expect(out.empty).toEqual([['$0 total', '$0 received', '$0 to invoice'], ['$0 total', '$0 received', '$0 to invoice']]);
  expect(out.rows).toEqual([['$1,235 total', '$0 received'], ['$1,235 to invoice']]);
  expect(out.noRows).toBe(null);
  expect(out.zero).toEqual(['$1,235 total', '$0 received', '$1,235 to invoice']);
  expect(out.dollars).toEqual(['$0', '$1,000', '$1,234,567']);
});
