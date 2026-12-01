import { deepEqual as equal } from 'node:assert/strict';

(globalThis as Record<string, unknown>).window = {
  CREW_CONFIG: { memoryRoutes: true },
  addEventListener() {},
  location: { hash: '', pathname: '/crew/', search: '' }
};
(globalThis as Record<string, unknown>).document = { addEventListener() {} };

const { compactCash, pickRecentInvoices, summarizeExpenses } = await import('../../crew/js/screens/pay.js');

Deno.test('compactCash formats spark-bar labels cleanly without wrapping on narrow screens', () => {
  equal(compactCash(0), '');
  equal(compactCash(null), '');
  equal(compactCash(480.4), '$480');
  equal(compactCash(1000), '$1k');
  equal(compactCash(3240), '$3.2k');
  equal(compactCash(12450), '$12k');
});

Deno.test('pickRecentInvoices prioritizes active bills ahead of voided or deleted Xero bills', () => {
  const list = [
    { id: 'del-1', status: 'submitted', xero_bill_status: 'DELETED' },
    { id: 'ok-1', status: 'paid', xero_bill_status: 'PAID' },
    { id: 'void-1', status: 'submitted', xero_bill_status: 'VOIDED' },
    { id: 'ok-2', status: 'pushed_to_xero', xero_bill_status: 'DRAFT' },
    { id: 'draft-local', status: 'draft', xero_bill_status: null }
  ];
  equal(pickRecentInvoices(list).map((r: { id: string }) => r.id), ['ok-1', 'ok-2']);

  // Falls back to deleted/voided live invoices when no active ones exist
  const onlyDeleted = [
    { id: 'del-1', status: 'submitted', xero_bill_status: 'DELETED' },
    { id: 'del-2', status: 'submitted', xero_bill_status: 'VOIDED' }
  ];
  equal(pickRecentInvoices(onlyDeleted).map((r: { id: string }) => r.id), ['del-1', 'del-2']);
});

Deno.test('summarizeExpenses separates personal reimbursements from company spend for the signed-in user only', () => {
  const rows = [
    { id: 'e1', submitted_by: 'u-1', payment_method: 'personal_card', status: 'pushed_to_xero', total_amount: 84.6, created_at: '2026-11-12T10:00:00Z' },
    { id: 'e2', submitted_by: 'u-1', payment_method: 'personal_card', status: 'queried', total_amount: 42.9, created_at: '2026-11-13T10:00:00Z' },
    { id: 'e3', submitted_by: 'u-1', payment_method: 'personal_card', status: 'approved', total_amount: 50, created_at: '2026-11-10T10:00:00Z' },
    { id: 'e4', submitted_by: 'u-1', payment_method: 'company_card', status: 'pushed_to_xero', total_amount: 96.4, created_at: '2026-11-11T10:00:00Z' },
    { id: 'e5', submitted_by: 'u-other', payment_method: 'personal_card', status: 'pending', total_amount: 999, created_at: '2026-11-13T12:00:00Z' }
  ];
  const s = summarizeExpenses(rows, 'u-1');
  equal(s.personalCount, 3);
  equal(s.personalTotal, 177.5);
  equal(s.inProgressCount, 2);
  equal(s.inProgressTotal, 127.5);
  equal(s.queriedCount, 1);
  equal(s.companyCount, 1);
  equal(s.companyTotal, 96.4);
  equal(s.recent.map((r: { id: string }) => r.id), ['e2', 'e1']);
});
