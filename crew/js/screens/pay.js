// Pay: the trade's complete money hub — this pay week (timesheet + invoice),
// group work orders, fast reimbursements & company receipts, recent invoices,
// and an earnings, super & GST cockpit linking into pay over time.
import { html, cx, useMemo, useState } from '../lib/h.js';
import { api } from '../lib/api.js';
import { useQuery, useStore, local } from '../lib/store.js';
import { go } from '../lib/router.js';
import { todayISO, mondayOf, addDays, fmtWeek, fmtDate, fmtMonth, tsToDate } from '../lib/dates.js';
import { invoiceForWeek, sentBackForWeek, invoicePays, buildLines, isLiveInvoice, groupRouteJobs } from '../lib/invoice.js';
import { useMyBookings } from '../lib/data.js';
import { bookingState } from '../lib/model.js';
import { Icon } from '../ui/icons.js';
import { Page, Section, StatusBadge, Badge, JobLine, Button, Sheet, SkelRows, LoadError, openOverlay } from '../ui/kit.js';
import { cash, hrs, num, plural, sheetRows, sheetSummary, groupDays, InvoiceBadge } from '../ui/paybits.js';
import { useCharges, needsCheck } from './charges.js';
import { HeldOnPay } from '../ui/held.js';
import { isHeldInvoice, isFollowOn } from '../lib/held.js';

// ---------- reads the pay screens share ----------
export function useInvoices() { return useQuery('invoices', () => api('my_trade_invoices'), { persist: true, ttl: 60000 }); }
export function useHours(monday) {
  return useQuery('hours:' + monday, () => api('my_hours', { week_ending: addDays(monday, 6) }), { persist: true, ttl: 45000 });
}
/** The week's draft as kept on this phone. The timesheet also keeps it on the trade's account. */
export function loadDraft(monday) {
  const d = local.get('week:' + monday, null) || {};
  return { ...d, edits: d.edits || {}, added: d.added || [], lumps: d.lumps || [], gst: d.gst == null ? null : d.gst, notes: d.notes || '' };
}
export function useMoney() { return useQuery('money', () => api('my_money', { months: 12 }), { persist: true, ttl: 60000 }); }
export const usePayHistory = () => useQuery('payhistory', () => api('my_pay_history', { years: 2 }), { ttl: 60000 });
export function useExpenses() { return useQuery('expenses', () => api('list_expenses', { limit: 100 }), { persist: true, ttl: 60000 }); }
export function useGroups({ ttl = 120000 } = {}) { return useQuery('groups', () => api('my_group_work_orders', null, null, { keepSession: true }), { ttl }); }
/**
 * The jobs this week that are paid through a group work order, each with the
 * days the trade has put on it. One read a job; a failed read leaves the days empty.
 */
export function useGroupWeek(hoursData) {
  const user = useStore((s) => s.user);
  const jobs = useMemo(() => groupRouteJobs(hoursData), [hoursData]);
  const ids = jobs.map((g) => String(g.job_id)).sort();
  const q = useQuery(ids.length ? 'groups:week:' + ids.join(',') : null, () => Promise.all(ids.map((id) => api('group_work_order_my_share', null, { job_id: id }, { keepSession: true }).then((r) => [id, r]).catch(() => [id, null]))).then(Object.fromEntries), { ttl: 30000 });
  return useMemo(() => jobs.map((g) => {
    const share = (q.data && q.data[String(g.job_id)]) || null;
    return { ...g, share, days: groupDays(share, local.get(`group-days:${user.id}:${g.job_id}`, [])) };
  }), [jobs, q.data]);
}

export function Pay() {
  const user = useStore((s) => s.user);
  const today = todayISO();
  const monday = mondayOf(today);
  const lastMonday = addDays(monday, -7);
  const invoices = useInvoices();
  const hours = useHours(monday);
  const lastHours = useHours(lastMonday);
  const charges = useCharges();
  const money = useMoney();
  const expenses = useExpenses();
  const groups = useGroups();
  const { bookings, loading: bookingsLoading, data: bookingsData } = useMyBookings();
  const wos = useQuery(user.perMetre ? 'wos' : null, () => api('my_work_orders', { mode: 'mine' }), { ttl: 60000 });
  const groupWeek = useGroupWeek(hours.data);

  const list = (invoices.data && invoices.data.invoices) || [];
  const thisInv = invoiceForWeek(list, monday);
  const lastInv = invoiceForWeek(list, lastMonday);
  const lastBack = sentBackForWeek(list, lastMonday);
  const thisBack = sentBackForWeek(list, monday);

  const sheet = useMemo(() => {
    if (!hours.data) return null;
    const ctx = { monday, rateEditable: hours.data.trade_rate_editable === true };
    const lines = buildLines(hours.data, loadDraft(monday), { workOrders: (wos.data && wos.data.work_orders) || [], perMetre: user.perMetre });
    const { rows } = sheetRows(lines, groupWeek, ctx);
    return sheetSummary(rows);
  }, [hours.data, wos.data, groupWeek, monday]);

  const lastCount = lastHours.data ? (lastHours.data.assignments || []).filter((a) => a.invoice_mode !== 'group_work_order').length : 0;
  const lastOwing = !lastInv && lastCount > 0;
  const groupList = (groups.data && groups.data.enabled === true && Array.isArray(groups.data.groups) && groups.data.groups) || [];
  const bookingsPending = bookingsLoading && !bookingsData;
  const sentRows = useMemo(() => pickRecentInvoices(list), [list]);
  const toCheck = ((charges.data && charges.data.charges) || []).filter(needsCheck).length;
  const expSummary = useMemo(() => summarizeExpenses(expenses.data && expenses.data.expenses, user && user.id), [expenses.data, user && user.id]);
  const openWos = ((wos.data && wos.data.work_orders) || []).filter((w) => w.already_invoiced !== true).length;

  const moneyData = money.data || null;
  const hasMoney = Boolean(moneyData && moneyData.fytd);
  const fy = (moneyData && moneyData.fytd) || {};
  const month = (moneyData && moneyData.month) || null;
  const profile = (moneyData && moneyData.profile) || {};
  const gstReg = profile.gst_registered === true;
  const fyLabel = (moneyData && moneyData.fy_label) || 'This financial year';
  const monthShort = month && /^\d{4}-\d{2}$/.test(month.month || '') ? fmtMonth(month.month + '-01').split(' ')[0] : 'This month';
  const sparkMonths = useMemo(() => {
    const raw = (moneyData && Array.isArray(moneyData.months) ? moneyData.months : []).slice(0, 6).reverse();
    const peak = raw.reduce((m, r) => Math.max(m, num(r.gross_earned) || 0), 0);
    return raw.map((r, i) => ({
      key: r.month || String(i),
      label: shortMonthLabel(r.month, r.label),
      amount: num(r.gross_earned) || 0,
      pct: peak > 0 ? Math.max(10, Math.round(((num(r.gross_earned) || 0) / peak) * 100)) : 0,
      latest: i === raw.length - 1
    }));
  }, [moneyData]);

  const h = hours.data;
  const rate = h && h.rate_resolved !== false && Number(h.rate) > 0 ? Number(h.rate) : 0;
  const basis = user.perMetre ? 'Paid by work order' : rate ? `Hourly · ${cash(rate)}/h` : '';

  const ready = sheet && sheet.count > 0 && !sheet.todo;
  const sheetWords = thisInv ? 'On the invoice you sent' : !sheet ? '' : !sheet.count ? 'Nothing recorded yet' : `${sheet.daysDone} of ${plural(sheet.days, 'day')} done · ${hrs(sheet.hours)}`;
  const sheetStatus = thisInv ? 'sent' : !sheet || !sheet.count ? 'draft' : sheet.todo ? 'needs_times' : 'complete';
  const openGroups = () => (groupList.length === 1 ? go('/pay/group/' + groupList[0].job_id) : openOverlay((close) => html`<${GroupsSheet} groups=${groupList} onClose=${close} />`));
  const hoursList = useMemo(() => [hours.data, lastHours.data].filter(Boolean), [hours.data, lastHours.data]);
  const promptItems = useMemo(() => groupPromptsFor(groups.data, bookings, { today, bookingsPending, hoursList }), [groups.data, bookings, today, bookingsPending, hoursList]);
  const toDo = promptItems.length;
  const [hubTab, setHubTab] = useState('all');
  const groupsOn = Boolean(groups.data && groups.data.enabled === true && groupList.length > 0);
  const openGroupCount = groupList.filter((g) => !g.submitted).length;
  const showWeekly = !groupsOn || hubTab === 'all' || hubTab === 'weekly';
  const hasJobsHub = groupList.length > 0 || user.perMetre || (user.manager && toCheck > 0);

  return html`<${Page} root title="Pay" right=${basis ? html`<span class="t-num">${basis}</span>` : null}>
    ${groupsOn ? html`
      <div class="pay-hub-seg" role="group" aria-label="Pay view">
        <button type="button" aria-pressed=${String(hubTab === 'all')} onClick=${() => setHubTab('all')}>All</button>
        <button type="button" aria-pressed=${String(hubTab === 'weekly')} onClick=${() => setHubTab('weekly')}>Weekly</button>
        <button type="button" aria-pressed=${String(hubTab === 'groups')} onClick=${() => setHubTab('groups')}>
          <span>Group jobs</span>${openGroupCount ? html`<span class="pay-pill-n">${openGroupCount}</span>` : null}
        </button>
      </div>
    ` : null}

    ${groupsOn && hubTab === 'all' ? html`<${GroupPrompts} groupsData=${groups.data} bookings=${bookings} bookingsPending=${bookingsPending} hoursList=${hoursList} />` : null}

    ${groupsOn && hubTab === 'groups' ? html`
      <${Section} label="Group jobs" right=${html`<span class="t-small t-strong">${groupList.length}</span>`}>
        <div class="block card pay-gcard">
          ${groupList.map((g) => {
            const readyClaim = !g.submitted && g.awaiting === 'frozen' && num(g.my_share) > 0;
            const shareVal = num(g.my_cash_pay) != null ? g.my_cash_pay : num(g.my_share);
            return html`<button type="button" class=${'item' + (readyClaim ? ' pay-gready' : '')} key=${g.group_id || g.job_id} onClick=${() => go('/pay/group/' + g.job_id)}>
              <span class="main">
                <b>${groupJobName(g)}</b>
                <${JobLine} job=${g}>${groupWords(g)}<//>
              </span>
              <span class="side">
                ${shareVal > 0 ? html`<span class="pay-gamt">${cash(shareVal)}</span>` : null}
                <${Badge} kind=${g.submitted ? 'ok' : readyClaim ? 'ok' : g.awaiting === 'ready' ? 'warn' : ''}>${g.submitted ? 'Invoiced' : readyClaim ? 'Ready' : g.awaiting === 'ready' ? 'Lock shares' : 'Open'}<//>
              </span>
            </button>`;
          })}
        </div>
        <p class="block t-small pay-note">Log group days on your weekly timesheet. Each group job splits and pays on its own once finished.</p>
      <//>
    ` : null}

    ${showWeekly ? html`<div class="block card pad pay-weekcard">
      <div class="pay-weekhead">
        <h2 class="t-cap">Pay week ${fmtWeek(monday)}</h2>
        <${StatusBadge} status=${thisInv ? 'sent' : sheetStatus} />
      </div>
      <div class="pay-steps">
        <button type="button" class="pay-step" onClick=${() => go('/pay/week/' + monday)}>
          <span class=${'pay-stepno ' + (thisInv || ready ? 'done' : 'now')}>1</span>
          <span class="main"><b>Timesheet</b><span class="sub t-num">${hours.loading && !sheet ? 'Loading' : hours.error && !sheet ? 'Could not load this week' : sheetWords}</span></span>
          <${StatusBadge} status=${sheetStatus} />
        </button>
        <button type="button" class="pay-step" onClick=${() => (thisInv ? go('/pay/invoice/' + thisInv.id) : go('/pay/week/' + monday + '/invoice?from=pay'))}>
          <span class=${'pay-stepno ' + (thisInv ? 'done' : ready ? 'now' : '')}>2</span>
          <span class="main"><b>Invoice</b><span class="sub t-num">${thisInv ? thisInv.invoice_number || 'Sent' : user.perMetre ? 'Work orders & weekly pay' : 'Hourly & work order pay'}</span></span>
          ${thisInv ? html`<${InvoiceBadge} inv=${thisInv} />` : html`<${StatusBadge} status=${thisBack ? 'sent_back' : 'not_sent'} />`}
        </button>
      </div>
      ${thisInv ? html`<${Button} kind="line" block onClick=${() => go('/pay/invoice/' + thisInv.id)}>View invoice<//>`
        : html`<${Button} block class="pay-go" onClick=${() => go(ready && !thisBack ? '/pay/week/' + monday + '/invoice?from=pay' : '/pay/week/' + monday)}>${thisBack ? 'Fix and send again' : ready ? 'Review invoice' : 'Open timesheet'}<//>`}
    </div>` : null}

    ${showWeekly && (lastOwing || lastBack) ? html`<button type="button" class=${'block note-banner pay-notice ' + (lastBack ? 'bad' : '')} onClick=${() => go('/pay/week/' + lastMonday)}>
      <span><span class="t-strong">${lastBack ? 'Last week was sent back' : 'Last week is not invoiced'}</span><span class="pay-noticesub">Pay week ${fmtWeek(lastMonday)}. Open it to ${lastBack ? 'fix it' : 'send it'}.</span></span></button>` : null}

    ${showWeekly ? html`<${HeldOnPay} userId=${user && user.id} />` : null}

    ${hasJobsHub ? html`<${Section} label="Jobs & crew pay">
      <div class="block card pay-hubcard">
        ${groupList.length ? html`<button type="button" class="kvrow pay-hubrow" onClick=${openGroups}>
          <span class="pay-hubico orange"><${Icon} name="users" size=${18} /></span>
          <span class="pay-hubbody">
            <b>Group work orders</b>
            <span>Shared crew jobs · split by hours</span>
          </span>
          <span class="pay-hubside">
            <${Badge} kind=${toDo ? 'warn' : ''}>${toDo ? `${toDo} to do` : `${groupList.length} open`}<//>
            <${Icon} name="right" size=${16} class="pay-dchev" />
          </span>
        </button>` : null}
        ${user.perMetre ? html`<button type="button" class="kvrow pay-hubrow" onClick=${() => go('/pay/work-orders')}>
          <span class="pay-hubico slate"><${Icon} name="tools" size=${18} /></span>
          <span class="pay-hubbody">
            <b>Work orders</b>
            <span>Fixed & per-metre job rates</span>
          </span>
          <span class="pay-hubside">
            ${wos.data ? html`<${Badge} kind=${openWos ? 'ok' : ''}>${openWos} open<//>` : null}
            <${Icon} name="right" size=${16} class="pay-dchev" />
          </span>
        </button>` : null}
        ${user.manager && toCheck ? html`<button type="button" class="kvrow pay-hubrow" onClick=${() => go('/pay/charges')}>
          <span class="pay-hubico warn"><${Icon} name="clock" size=${18} /></span>
          <span class="pay-hubbody">
            <b>Crew hours to check</b>
            <span>Sign off crew time on your jobs</span>
          </span>
          <span class="pay-hubside">
            <${Badge} kind="warn">${toCheck} to check<//>
            <${Icon} name="right" size=${16} class="pay-dchev" />
          </span>
        </button>` : null}
      </div>
    <//>` : null}

    ${showWeekly ? html`<${Section} label="Reimbursements & expenses" right=${html`<button type="button" class="link tap" onClick=${() => go('/pay/receipts')}>All receipts</button>`}>
      <div class="block card pay-expcard">
        <div class="pay-expsplit">
          <button type="button" class=${cx('pay-exptile', 'reimb', expSummary.queriedCount > 0 && 'bad', expSummary.inProgressCount > 0 && 'active')} onClick=${() => go('/pay/receipts?tab=reimbursements')}>
            <span class="pay-exptile-k">Owed back to me</span>
            <b class="pay-exptile-v t-num">${expenses.loading && !expenses.data ? '—' : cash(expSummary.inProgressCount > 0 ? expSummary.inProgressTotal : expSummary.personalTotal)}</b>
            <span class=${cx('pay-exptile-sub', expSummary.queriedCount > 0 && 't-bad')}>
              ${expSummary.queriedCount > 0 ? `${plural(expSummary.queriedCount, 'claim')} needs reply`
                : expSummary.inProgressCount > 0 ? `${plural(expSummary.inProgressCount, 'claim')} with Finance`
                : expSummary.personalCount > 0 ? `${plural(expSummary.personalCount, 'claim')} logged`
                : 'Fast Xero payback'}
            </span>
          </button>
          <button type="button" class="pay-exptile comp" onClick=${() => go('/pay/receipts?tab=company')}>
            <span class="pay-exptile-k">Company spend</span>
            <b class="pay-exptile-v t-num">${expenses.loading && !expenses.data ? '—' : cash(expSummary.companyTotal)}</b>
            <span class="pay-exptile-sub">
              ${expSummary.companyCount > 0 ? `${plural(expSummary.companyCount, 'receipt')} logged` : 'Fuel, card & stock'}
            </span>
          </button>
        </div>

        <div class="pay-expacts">
          <button type="button" class="pay-expbtn reimb" onClick=${() => go('/pay/receipt?pay=personal_card')}>
            <${Icon} name="receipt" size=${18} />
            <span>Claim reimbursement</span>
          </button>
          <button type="button" class="pay-expbtn comp" onClick=${() => go('/pay/receipt?pay=company_card')}>
            <${Icon} name="camera" size=${18} />
            <span>Company receipt</span>
          </button>
        </div>

        ${expSummary.recent.length ? html`<div class="pay-explist">
          ${expSummary.recent.map((e) => {
            const personal = String(e.payment_method || '').toLowerCase() === 'personal_card';
            const [badgeKind, badgeWords] = receiptBadge(e);
            const dt = e.receipt_date ? fmtDate(String(e.receipt_date).slice(0, 10)) : e.created_at ? fmtDate(tsToDate(e.created_at)) : '';
            return html`<button type="button" class="pay-exprow" key=${e.id} onClick=${() => go('/pay/receipts')}>
              <span class="main">
                <b>${e.vendor_name || 'Receipt'}</b>
                <span class="pay-detail">
                  <span class=${'pay-kind-pill' + (personal ? ' group' : '')}>${personal ? 'Reimbursement' : 'Company'}</span>
                  ${dt ? html`<span class="t-num">${dt}</span>` : null}
                </span>
              </span>
              <span class="side">
                <span class="pay-figure">${num(e.total_amount) != null ? cash(e.total_amount) : '—'}</span>
                <${Badge} kind=${badgeKind}>${badgeWords}<//>
              </span>
            </button>`;
          })}
        </div>` : null}

        <div class="pay-expfoot">
          <${Icon} name="info" size=${14} />
          <span>Personal receipts send a separate Xero draft to Finance & text Esther for fast payback.</span>
        </div>
      </div>
    <//>` : null}

    ${showWeekly ? html`<${Section} label="Invoices" right=${html`<button type="button" class="link tap" onClick=${() => go('/pay/invoices')}>All invoices</button>`}>
      ${invoices.loading ? html`<${SkelRows} n=${2} />` : invoices.error && !list.length ? html`<${LoadError} error=${invoices.error} onRetry=${invoices.refetch} what="your invoices" />`
        : !sentRows.length ? html`<div class="block card pad"><p class="t-small">No invoices yet. When you send a pay week it shows here with what you are paid.</p></div>`
        : html`<div class="block card">${sentRows.map((inv) => html`<${InvoiceRow} key=${inv.id} inv=${inv} />`)}</div>`}
    <//>` : null}

    <${Section} label="Earnings & tax" right=${hasMoney ? html`<button type="button" class="pay-taxpill" onClick=${() => go('/profile/details')}>${gstReg ? 'GST registered' : 'No GST'}</button>` : null}>
      <div class="block pay-cockpit">
        <div class="pay-ck-top">
          <div class="pay-ck-main">
            <span class="pay-hero-k">${fyLabel} · Paid to you</span>
            <b class="pay-ck-amt t-num">${hasMoney ? cash(fy.paid_total || 0) : '—'}</b>
          </div>
          <div class="pay-ck-month">
            <span>${monthShort} earned</span>
            <b class="t-num">${hasMoney && month ? cash(month.gross_earned || 0) : '—'}</b>
          </div>
        </div>

        <div class="pay-ck-grid">
          <div class="pay-ck-cell">
            <span>Still owing</span>
            <b class=${cx('t-num', num(fy.outstanding) > 0 && 'warn')}>${hasMoney ? cash(fy.outstanding || 0) : '—'}</b>
          </div>
          <div class="pay-ck-cell">
            <span>Super (12%)</span>
            <b class="t-num super">${hasMoney ? cash(fy.super_amount || 0) : '—'}</b>
          </div>
          <div class="pay-ck-cell">
            <span>${gstReg ? 'GST (BAS)' : 'GST'}</span>
            <b class="t-num">${!hasMoney ? '—' : gstReg ? cash(fy.gst || 0) : 'Not reg.'}</b>
          </div>
        </div>

        ${sparkMonths.length ? html`<div class="pay-spark" aria-label="Recent monthly earnings">
          ${sparkMonths.map((m) => html`<div class=${cx('pay-spcol', m.latest && 'now')} key=${m.key}>
            <span class="pay-spval t-num">${compactCash(m.amount)}</span>
            <span class="pay-sptrack"><span class="pay-spbar" style=${`height:${m.pct}%`} /></span>
            <span class="pay-splab">${m.label}</span>
          </div>`)}
        </div>` : html`<p class="pay-ck-empty">Your monthly pay trend builds here as you send invoices.</p>`}

        ${hasMoney ? html`<div class="pay-ck-meta">
          <span>${profile.abn ? `ABN ${profile.abn}` : 'No ABN on file'} · ${gstReg ? '10% GST added on invoices' : 'Ex-GST'} · 12% super included</span>
        </div>` : null}

        <div class="pay-cdrawer">
          <button type="button" class="pay-drow" onClick=${() => go('/pay/history')}>
            <span class="pay-hubico slate"><${Icon} name="calendar" size=${18} /></span>
            <span class="pay-hubbody">
              <b>My pay over time</b>
              <span>Weeks, months, super tracker & year PDF</span>
            </span>
            <${Icon} name="right" size=${18} class="pay-dchev" />
          </button>
          <button type="button" class="pay-drow" onClick=${() => go('/pay/invoices')}>
            <span class="pay-hubico ok"><${Icon} name="cash" size=${18} /></span>
            <span class="pay-hubbody">
              <b>Earnings & GST breakdown</b>
              <span>Monthly ledger, ${gstReg ? 'GST' : 'super'} & every invoice</span>
            </span>
            <${Icon} name="right" size=${18} class="pay-dchev" />
          </button>
        </div>
      </div>
    <//>
  <//>`;
}

/** Compact dollar string for the 6-month spark bars so narrow 360px screens never wrap or clip. */
export function compactCash(v) {
  const n = num(v);
  if (!(n > 0)) return '';
  if (n >= 10000) return '$' + Math.round(n / 1000) + 'k';
  if (n >= 1000) return '$' + (Math.round(n / 100) / 10).toFixed(1).replace(/\.0$/, '') + 'k';
  return '$' + Math.round(n);
}

function shortMonthLabel(ym, fallback) {
  if (/^\d{4}-\d{2}$/.test(ym || '')) return fmtMonth(ym + '-01').split(' ')[0].slice(0, 3);
  return String(fallback || '').split(' ')[0].slice(0, 3);
}

/** Recent invoices for Pay: prioritize non-voided/non-deleted bills when any exist. */
export function pickRecentInvoices(list) {
  const live = (list || []).filter((i) => isLiveInvoice(i) || String(i.status) === 'ops-reject');
  const active = live.filter((i) => !['VOIDED', 'DELETED'].includes(String(i.xero_bill_status || '').toUpperCase()));
  return (active.length ? active : live).slice(0, 3);
}

/** Split the signed-in trade's own receipts into personal reimbursements vs company spend. */
export function summarizeExpenses(rows, userId) {
  const mine = (Array.isArray(rows) ? rows : [])
    .filter((e) => e && e.submitted_by === userId)
    .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')));
  let personalCount = 0;
  let personalTotal = 0;
  let inProgressCount = 0;
  let inProgressTotal = 0;
  let queriedCount = 0;
  let companyCount = 0;
  let companyTotal = 0;
  for (const e of mine) {
    const amt = num(e.total_amount) || 0;
    const st = String(e.status || '').toLowerCase();
    if (String(e.payment_method || '').toLowerCase() === 'personal_card') {
      personalCount += 1;
      personalTotal += amt;
      if (['pending', 'pending_extraction', 'queried', 'pushed_to_xero'].includes(st)) {
        inProgressCount += 1;
        inProgressTotal += amt;
      }
      if (st === 'queried') queriedCount += 1;
    } else {
      companyCount += 1;
      companyTotal += amt;
    }
  }
  return {
    personalCount,
    personalTotal: Math.round(personalTotal * 100) / 100,
    inProgressCount,
    inProgressTotal: Math.round(inProgressTotal * 100) / 100,
    queriedCount,
    companyCount,
    companyTotal: Math.round(companyTotal * 100) / 100,
    recent: mine.slice(0, 2)
  };
}

function receiptBadge(e) {
  const st = String(e && e.status || '').toLowerCase();
  if (st === 'queried') return ['warn', 'Needs reply'];
  if (st === 'rejected') return ['bad', 'Not accepted'];
  if (st === 'approved') return ['ok', 'Approved'];
  if (st === 'pushed_to_xero') return ['ok', 'With Finance'];
  if (st === 'pending_extraction') return ['', 'Reading'];
  return ['', 'With office'];
}

function GroupsSheet({ groups, onClose }) {
  return html`<${Sheet} title="Group work orders" sub="A job that pays the crew one amount, shared by hours." onClose=${onClose}>
    ${(shut) => html`<div class="pay-sheetlist">${groups.map((g) => html`<button type="button" class="item" key=${g.group_id || g.job_id} onClick=${() => { shut(); go('/pay/group/' + g.job_id); }}>
      <span class="main"><b>${g.site_suburb || g.client_name || g.job_number}</b><${JobLine} job=${g}>${groupWords(g)}<//></span></button>`)}</div>`}
  <//>`;
}

export function groupWords(g) {
  const a = g.awaiting;
  if (g.submitted) return 'Your share is invoiced';
  if (a === 'needs_join') return 'Join the group';
  if (a === 'needs_hours') return 'Add your days';
  if (a === 'awaiting_signoff') return 'Waiting for the customer to sign';
  if (a === 'awaiting_others') return 'Waiting on the rest of the crew';
  if (a === 'awaiting_rate') return 'Waiting on the office';
  if (a === 'ready') return 'Lock in the shares';
  if (a === 'frozen') return num(g.my_share) > 0 ? 'Invoice my share' : 'Shares are locked in';
  return (g.discovery && g.discovery.message) || 'Open to see what is next';
}

const GROUP_PROMPT_ORDER = { needs_join: 0, needs_hours: 1, ready: 2, frozen: 3 };
const PRE_START_JOB_STATUSES = new Set(['', 'draft', 'lead', 'new', 'quoted', 'accepted', 'processing', 'order_materials', 'scheduled']);

/** Plain job label for a group row, matching GroupsSheet and the Group screen. */
export function groupJobName(g) {
  return (g && (g.site_suburb || g.client_name || g.job_number)) || 'this job';
}

/** Plain prompt title for an open group waiting on this trade, built from groupWords. */
export function groupPromptText(g) {
  if (!g || g.submitted) return '';
  const a = g.awaiting;
  if (!(a in GROUP_PROMPT_ORDER)) return '';
  if (a === 'frozen' && !(num(g.my_share) > 0)) return '';
  const step = groupWords(g);
  if (a === 'needs_join' || a === 'needs_hours') return `${step} on ${groupJobName(g)}`;
  return step;
}

/** True when a my_jobs booking carries server evidence of a worked day, even if job.status is still 'scheduled'. */
export function bookingHasWorkedDay(b, today = todayISO()) {
  if (!b) return false;
  if (bookingState(b) !== 'booked') return true;
  if (b.status === 'in_progress') return true;
  if (Number(b.hours) > 0) return true;
  if (b.startedAt || b.completedAt || b.arrivedAt) return true;
  if (b.date && b.date <= today) return true;
  if (b.end && b.end <= today) return true;
  return false;
}

/** True when any loaded my_hours payload carries a worked day (<= today) for this group job. */
function hoursHasWorkedDay(jobId, hoursList, today) {
  const id = String(jobId);
  for (const h of hoursList || []) {
    if (!h) continue;
    for (const g of h.group_route_jobs || []) {
      if (!g || String(g.job_id) !== id) continue;
      if ((g.booked_dates || []).some((d) => d && String(d).slice(0, 10) <= today)) return true;
    }
    for (const a of h.assignments || []) {
      const aJobId = (a && a.jobs && a.jobs.id) || (a && a.job_id);
      if (!a || String(aJobId) !== id) continue;
      const day = String(a.scheduled_date || '').slice(0, 10);
      if (day && day <= today) return true;
      if (Number(a.hours_worked) > 0 || a.clocked_on_at || a.clocked_off_at || a.started_at || a.completed_at || a.logged_time_entry) return true;
    }
  }
  return false;
}

/**
 * True only when the job is purely future-only (not started yet): my_jobs has
 * only unstarted upcoming or unscheduled bookings on a pre-start job, my_hours
 * has no worked day on it, no crew hours are logged on the group, the customer
 * has not signed off, and there are no server-suggested worked days. Any job
 * with worked days still prompts even if jobs.status never moved past 'scheduled'.
 */
export function isFutureOnlyGroup(groupOrJobId, bookings, today = todayISO(), hoursList = null) {
  const g = groupOrJobId && typeof groupOrJobId === 'object' ? groupOrJobId : null;
  const jobId = g ? g.job_id : groupOrJobId;
  if (g) {
    if (Array.isArray(g.crew_hours) && g.crew_hours.some((c) => Number(c && c.hours) > 0)) return false;
    if (g.client_signed === true || Boolean(g.client_signoff)) return false;
    if (g.claim && Array.isArray(g.claim.my_suggested_days) && g.claim.my_suggested_days.length > 0) return false;
    if (g.release && Number(g.release.invoiced) > 0) return false;
    if (Array.isArray(g.crew_status) && g.crew_status.some((c) => c && c.state && c.state !== 'not_invoiced' && c.state !== 'no_share')) return false;
  }
  if (hoursHasWorkedDay(jobId, hoursList, today)) return false;
  const own = (bookings || []).filter((b) => b && b.mine !== false && String(b.jobId) === String(jobId));
  if (!own.length) return false;
  if (own.some((b) => bookingHasWorkedDay(b, today))) return false;
  return own.every((b) => {
    const job = b.job || {};
    if (job.archived === true) return false;
    return PRE_START_JOB_STATUSES.has(String(job.status || '').toLowerCase());
  });
}

/**
 * Actionable open group work orders for this trade, ordered by step:
 * Join -> Add your days -> Lock in the shares -> Invoice my share.
 * Purely future-only jobs stay quiet via my_jobs; locked groups without a
 * positive share stay quiet; switch off (enabled !== true) returns [].
 */
export function groupPromptsFor(groupsData, bookings, { today = todayISO(), bookingsPending = false, hoursList = null } = {}) {
  if (!groupsData || groupsData.enabled !== true) return [];
  const list = Array.isArray(groupsData.groups) ? groupsData.groups : [];
  return list
    .filter((g) => {
      if (!g || !g.job_id || g.submitted) return false;
      const a = g.awaiting;
      if (!(a in GROUP_PROMPT_ORDER)) return false;
      if (a === 'frozen' && !(num(g.my_share) > 0)) return false;
      if (a === 'needs_join' || a === 'needs_hours') {
        if (bookingsPending) return false;
        if (isFutureOnlyGroup(g, bookings, today, hoursList)) return false;
      }
      return true;
    })
    .map((g) => ({ group: g, awaiting: g.awaiting, title: groupPromptText(g), jobName: groupJobName(g), order: GROUP_PROMPT_ORDER[g.awaiting] }))
    .sort((x, y) => x.order - y.order || x.jobName.localeCompare(y.jobName));
}

/** Plain prompts on Home and Pay for every open group work order waiting on this trade. */
export function GroupPrompts({ groupsData, bookings, bookingsPending = false, hoursList = null }) {
  const today = todayISO();
  const items = useMemo(
    () => groupPromptsFor(groupsData, bookings, { today, bookingsPending, hoursList }),
    [groupsData, bookings, today, bookingsPending, hoursList]
  );
  if (!items.length) return null;
  return html`<${Section} label="Group work orders" right=${html`<span class="t-small t-strong nums">${items.length}</span>`}>
    <div class="block card pay-gcard" data-group-prompts>
      ${items.map(({ group: g, awaiting, title, jobName }) => {
        const isFrozen = awaiting === 'frozen';
        const shareVal = isFrozen ? (num(g.my_cash_pay) != null ? g.my_cash_pay : num(g.my_share)) : null;
        return html`<button type="button" class=${'item' + (isFrozen ? ' pay-gready' : '')} key=${g.group_id || g.job_id} onClick=${() => go('/pay/group/' + g.job_id)}>
          <span class="main">
            <b>${title}</b>
            <${JobLine} job=${g}>${awaiting === 'ready' || awaiting === 'frozen' ? jobName : 'Group work order'}<//>
          </span>
          <span class="side">
            ${shareVal > 0 ? html`<span class="pay-gamt">${cash(shareVal)}</span>` : null}
            <${Badge} kind=${isFrozen ? 'ok' : 'warn'}>${isFrozen ? 'Ready' : 'To do'}<//>
          </span>
        </button>`;
      })}
    </div>
  <//>`;
}

/** One invoice in a list: weekly pay week, group job share, or legacy work order. */
export function InvoiceRow({ inv, from, note: given }) {
  // A holding invoice pays nothing itself; a follow-on pays lines the office approved later. Only when the list says so.
  const held = isHeldInvoice(inv);
  const note = given || (held ? 'Lines waiting on office' : isFollowOn(inv) ? 'Lines the office approved later' : '');
  const pays = held ? null : invoicePays(inv);
  const week = (inv.week_start || '').slice(0, 10);
  const isGroup = inv.is_group_share === true || inv.invoice_source === 'group_work_order' || inv.invoice_source === 'group_share';
  const isWo = !week && !isGroup && inv.invoice_source === 'work_order';
  const title = week
    ? fmtWeek(week)
    : isGroup
      ? (inv.job_label ? inv.job_label : 'Group job share')
      : isWo
        ? (inv.job_label ? inv.job_label : 'Work order')
        : (inv.job_label || 'One-off invoice');
  const pill = week ? 'Weekly' : isGroup ? 'Group job' : isWo ? 'Work order' : '';
  const day = inv.paid_at ? 'paid ' + fmtDate(tsToDate(inv.paid_at)) : inv.submitted_at ? fmtDate(tsToDate(inv.submitted_at)) : '';
  return html`<button type="button" class="item pay-inv" onClick=${() => go('/pay/invoice/' + inv.id + (from ? '?from=' + from : ''))}>
    <span class="main">
      <b>${title}</b>
      <span class="pay-detail">
        ${pill ? html`<span class=${'pay-kind-pill' + (isGroup ? ' group' : '')}>${pill}</span>` : null}
        ${inv.job_number ? html`<span class="jobtag">${inv.job_number}</span>` : null}
        <span class="t-num">${[inv.invoice_number, day].filter(Boolean).join(' · ')}</span>
      </span>
      ${note ? html`<span class="sub">${note}</span>` : null}
    </span>
    <span class="side"><span class="pay-figure">${pays == null ? '' : cash(pays)}</span><${InvoiceBadge} inv=${inv} /></span>
  </button>`;
}
