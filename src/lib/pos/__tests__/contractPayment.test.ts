import { describe, expect, it } from 'vitest';
import {
  asAnotherTransfer, chips, isContractBill, LONGEST_STORE_MS, askAgainMs, surelyNotStarted, neverStarted, nextStep, payBody, payProblem, transferInput, transferProblem,
  type PayForm,
} from '@/lib/pos/contractPayment';

const NOW = new Date('2026-12-26T03:30:20Z');   // 10:30 เวลาไทย
const open = [
  { label: 'ค่างวด#3', dueDate: '2026-12-20', amount: 1550 },   // 1,400 + ค่าปรับ 150
  { label: 'ค่างวด#4', dueDate: '2027-01-20', amount: 1400 },
];
const form = (extra: Partial<PayForm> = {}): PayForm =>
  ({ amount: 1550, method: 'CASH', tendered: '', transferredAt: '', reference: '', ...extra });
const contract = { id: 'c1', version: 4, owed: 2950 };

describe('contractPayment (FIX-247)', () => {
  it('chipsAddFees', () => {
    expect(chips(open, 2950)).toEqual([
      { label: '1 งวด', amount: 1550 }, { label: '2 งวด', amount: 2950 }, { label: 'ทั้งหมดที่ค้าง', amount: 2950 },
    ]);
  });
  it('chipsStopAtWhatIsOpen', () => {
    const many = Array.from({ length: 9 }, () => ({ label: 'x', dueDate: '2027-01-20', amount: 0.1 }));
    expect(chips(many, 0.9).map((c) => c.amount)).toEqual([0.1, 0.2, 0.3, 0.4, 0.9]);
    expect(chips([], 0)).toEqual([]);
  });
  it('typedAboveOwedIsStopped', () => {
    expect(payProblem(form({ amount: 2950.01 }), contract, NOW)).toContain('ยอดเกินที่ค้างทั้งหมด');
    expect(payProblem(form({ amount: 2950 }), contract, NOW)).toBeNull();
    expect(payProblem(form({ amount: 0 }), contract, NOW)).not.toBeNull();
  });
  it('changeForCash', () => {
    expect(payProblem(form({ tendered: '1500' }), contract, NOW)).toContain('ขาดอีก 50');
    expect(payProblem(form({ tendered: '2000' }), contract, NOW)).toBeNull();
    expect(payBody(form({ tendered: '2000' }), contract, 'k', NOW, {}).tenderedAmount).toBe(2000);
    expect(payBody(form({ tendered: '2000', method: 'TRANSFER' }), contract, 'k', NOW, {}).tenderedAmount).toBeUndefined();
  });
  it('transferTimeDefaultsToNow', () => {
    expect(transferInput('', NOW)).toBe('2026-12-26T10:30');
    expect(payBody(form({ method: 'TRANSFER' }), contract, 'k', NOW, {}).transferredAt).toBe(NOW.toISOString());
    expect(payBody(form({ method: 'TRANSFER', transferredAt: '2026-12-26T09:05' }), contract, 'k', NOW, {}).transferredAt)
      .toBe('2026-12-26T02:05:00.000Z');
    expect(payBody(form(), contract, 'k', NOW, {}).transferredAt).toBeUndefined();
  });
  it('transferTimeOnlyToday', () => {
    expect(transferProblem('2026-12-26T00:01', NOW)).toBeNull();
    expect(transferProblem('2026-12-25T23:59', NOW)).toBe('โอนก่อนวันนี้ ให้บันทึกพร้อมสลิปในระบบสัญญา');
    expect(transferProblem('2026-12-26T10:40', NOW)).toContain('อนาคต');
    expect(transferProblem('2026-12', NOW)).not.toBeNull();
  });
  it('sends what was on the screen', () => {
    expect(payBody(form(), contract, 'k', NOW, { branchId: 'b', cashierProfileId: 'p' })).toMatchObject({
      clientRequestId: 'k', contractId: 'c1', version: 4, amount: 1550, anotherTransfer: false, branchId: 'b', cashierProfileId: 'p',
    });
  });
  it('another transfer is a new request', () => {
    const first = payBody(form({ method: 'TRANSFER' }), contract, 'k1', NOW, {});
    expect(asAnotherTransfer(first, 'k2')).toEqual({ ...first, clientRequestId: 'k2', anotherTransfer: true });
  });
  it('knows what each state asks of staff', () => {
    expect((['SENDING', 'RECORDED', 'CANCELLING'] as const).map((state) => nextStep({ state, code: null })))
      .toEqual(['wait', 'wait', 'wait']);
    expect(nextStep({ state: 'BILLED', code: null })).toBe('print');
    expect(nextStep({ state: 'CANCELLED', code: null })).toBe('stop');
    expect(nextStep({ state: 'REFUSED', code: 'STALE_VERSION' })).toBe('reload');
    expect(nextStep({ state: 'REFUSED', code: 'POS_SAME_TRANSFER' })).toBe('confirm');
    expect(nextStep({ state: 'REFUSED', code: 'CONTRACT_NOT_PAYABLE' })).toBe('stop');
  });
  it('only a clear refusal ends a request; a lost line or a broken server does not', () => {
    expect([400, 409, 422].every(neverStarted)).toBe(true);
    expect([undefined, 401, 408, 429, 500, 502, 503, 504].some(neverStarted)).toBe(false);
  });
  it('a refusal after an unanswered request is believed only when that request can no longer store', () => {
    expect(surelyNotStarted(409, null, 0)).toBe(true);
    expect(surelyNotStarted(409, 1_000, 1_000 + LONGEST_STORE_MS)).toBe(false);
    expect(surelyNotStarted(409, 1_000, 1_001 + LONGEST_STORE_MS)).toBe(true);
    expect(surelyNotStarted(500, null, 0)).toBe(false);
  });
  it('asks often at first, then less', () => {
    expect([askAgainMs(1), askAgainMs(12), askAgainMs(50)]).toEqual([5_000, 15_000, 15_000]);
  });
  it('tells a contract bill by the note the server writes', () => {
    expect(isContractBill('ค่างวด · สัญญา C 7KQ · ใบเสร็จ #0007 · ค่างวด#3 1,400.00')).toBe(true);
    expect(isContractBill('ค่างวด (โอน) · สัญญา C7KQ2M · ใบเสร็จ #0007 · ค่างวด#3 1,400.00 · คงเหลือ 2,800.00')).toBe(true);
    expect(isContractBill('ค่างวด · งวดที่ 1/12')).toBe(false);
    expect(isContractBill(null)).toBe(false);
  });
});
