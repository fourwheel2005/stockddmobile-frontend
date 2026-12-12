import { describe, expect, it } from 'vitest';
import type { InstallmentAccount } from '@/types/api';
import { collectionProblem, coverLabel, dueFor } from '@/lib/pos/installmentCollection';

function account(monthly: number, months: number, paid: number, extra: Partial<InstallmentAccount> = {}): InstallmentAccount {
  const financed = monthly * months;
  const remaining = Math.max(0, financed - paid);
  return {
    orderId: 'o1', billNo: 'INV-1', soldAt: null, customerId: null, customerName: 'คุณบี', customerPhone: '0812345678',
    device: 'iPhone 17 Pro Max', imei: '356889612078101', computable: true,
    monthly, months, financed, firstPaid: 0, paid, installmentsPaid: Math.min(months, Math.floor(paid / monthly)),
    installmentsLeft: remaining === 0 ? 0 : months - Math.min(months, Math.floor(paid / monthly)),
    nextNo: remaining === 0 ? null : Math.floor(paid / monthly) + 1, remaining, dueNow: 0, closed: remaining === 0,
    unlinkedCount: 0, unlinkedTotal: 0, payments: [], ...extra,
  };
}

describe('dueFor (FIX-244)', () => {
  it('one or more installments from the next one', () => {
    const a = account(2590, 18, 7770);
    expect(dueFor(a, 1)).toBe(2590);
    expect(dueFor(a, 2)).toBe(5180);
  });
  it('a part-paid installment only asks for the rest', () => {
    expect(dueFor(account(3090, 12, 1545), 1)).toBe(1545);
  });
  it('never above the balance', () => {
    expect(dueFor(account(1000, 3, 2500), 5)).toBe(500);
  });
});

describe('coverLabel matches the backend note', () => {
  const a = account(2590, 18, 7770);
  it.each([
    [2590, 'งวดที่ 4/18'],
    [5180, 'งวดที่ 4-5/18'],
    [1000, 'งวดที่ 4/18 (บางส่วน)'],
    [3590, 'งวดที่ 4/18 + งวดที่ 5 บางส่วน'],
    [38850, 'ปิดยอด งวดที่ 4-18/18'],
  ])('%s → %s', (amount, label) => {
    expect(coverLabel(a, amount)).toBe(label);
  });
});

describe('collectionProblem', () => {
  it('3,000 handed over for 2,590 is fine (change 410)', () => {
    expect(collectionProblem({ amount: 2590, account: account(2590, 18, 0), method: 'CASH', tenderedText: '3000' })).toBeNull();
  });
  it('typing the cash handed over as the installment above the balance is blocked', () => {
    const msg = collectionProblem({ amount: 3000, account: account(2590, 18, 44030), method: 'CASH', tenderedText: '' });
    expect(msg).toContain('เกินยอดคงเหลือ');
    expect(msg).toContain('รับเงินมา');
  });
  it('not enough cash handed over', () => {
    expect(collectionProblem({ amount: 2590, account: null, method: 'CASH', tenderedText: '2000' })).toBe('รับเงินมาไม่พอ ขาดอีก 590 บาท');
  });
  it('a closed contract', () => {
    expect(collectionProblem({ amount: 100, account: account(1000, 3, 3000), method: 'CASH', tenderedText: '' })).toBe('สัญญานี้จ่ายครบแล้ว');
  });
  it('transfer ignores the cash field', () => {
    expect(collectionProblem({ amount: 2590, account: null, method: 'TRANSFER', tenderedText: '1' })).toBeNull();
  });
  it('no amount', () => {
    expect(collectionProblem({ amount: 0, account: null, method: 'CASH', tenderedText: '' })).toBe('กรอกยอดค่างวดที่รับ');
  });
});
