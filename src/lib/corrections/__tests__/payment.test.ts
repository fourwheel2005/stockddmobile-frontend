import { describe, expect, it } from 'vitest';
import type { CashMovementLine, DeviceDeposit, DeviceDepositPaymentLine, RepairTicket } from '@/types/api';
import {
  depositItem, movementItem, paymentChanged, paymentDue, paymentErrors, paymentForm, paymentReceived, repairItems, toPaymentEdit,
} from '../payment';

const ok = { allowed: true, why: null };
const pay = (over: Partial<DeviceDepositPaymentLine> = {}) => ({
  id: 'p1', kind: 'RECEIVE', amount: 1000, method: 'CASH', paidAt: '2027-01-01T03:00:00', createdBy: 'a', note: null, correctable: ok, ...over,
}) as DeviceDepositPaymentLine;
const deposit = (over: Partial<DeviceDeposit> = {}) => ({ id: 'd1', depositNo: 'DEP-1', status: 'READY', ...over }) as DeviceDeposit;
const move = (over: Partial<CashMovementLine> = {}) => ({
  id: 'm1', type: 'PAYOUT_EXPENSE', amount: -500, displayAmount: -500, paidFrom: 'REGISTER', referenceType: null, referenceNo: null,
  note: 'ค่าน้ำแข็ง', createdBy: 'a', createdAt: '2027-01-01T03:00:00', correctable: ok, ...over,
}) as CashMovementLine;

describe('รายการที่แก้ได้', () => {
  it('ใบมัดจำ: หักในบิลไปแล้ว ล็อกยอด · backend ไม่ส่ง correctable = ไม่มีปุ่ม', () => {
    expect(depositItem(deposit(), pay())!.target).toMatchObject({ amount: 1000, split: { cash: 1000, transfer: 0 }, amountLocked: null });
    expect(depositItem(deposit({ status: 'COMPLETED' }), pay())!.target.amountLocked).toContain('เฉพาะเงินสด/โอน');
    expect(depositItem(deposit(), pay({ correctable: undefined }))).toBeNull();
    expect(depositItem(deposit(), pay({ id: undefined }))).toBeNull();
    expect(depositItem(deposit(), pay({ method: 'MIXED', cash: 300, transfer: 700 }))!.target.split).toEqual({ cash: 300, transfer: 700, card: 0, qr: 0 });
    expect(depositItem(deposit(), pay({ method: 'MIXED' }))!.target.split).toEqual({ cash: 0, transfer: 0, card: 0, qr: 0 });
  });
  it('งานซ่อม: เฉพาะที่ลูกค้ารับเครื่องแล้ว (O2)', () => {
    const ticket = (status: string) => ({ id: 'r1', ticketNo: 'REP-1', status, payments: [pay(), pay({ id: 'p2', correctable: null })] }) as unknown as RepairTicket;
    expect(repairItems(ticket('PICKED_UP')).map((i) => i.target.doc)).toEqual([{ kind: 'REPAIR', parentId: 'r1', id: 'p1' }]);
    expect(repairItems(ticket('DONE'))).toEqual([]);
    expect(repairItems({ ...ticket('PICKED_UP'), payments: undefined })).toEqual([]);
  });
  it('รายการเก๊ะ: ทิศเดิม และเริ่มจากยอดหลังแก้ครั้งล่าสุด', () => {
    expect(movementItem('s1', move())!.target).toMatchObject({ amount: 500, direction: 'OUT', canFlip: false, split: null });
    expect(movementItem('s1', move({ correctedAmount: -450 }))!.target.amount).toBe(450);
    expect(movementItem('s1', move({ correctedAmount: 0 }))!.target).toMatchObject({ amount: 0, direction: 'OUT' });
    expect(movementItem('s1', move({ type: 'ADJUSTMENT', amount: 20 }))!.target).toMatchObject({ direction: 'IN', canFlip: true });
    expect(movementItem('s1', move({ correctable: undefined }))).toBeNull();
  });
  it('ค่าส่งที่ตา/ยายจ่ายแทน: ยอดอยู่ใน ownerAmount และเป็นเงินออกเสมอ แม้เคยแก้เป็น 0', () => {
    const shipping = (over: object = {}) => movementItem('s1', move({
      type: 'PAYOUT_SHIPPING', amount: 0, displayAmount: 0, paidFrom: 'OWNER_GRANDPA', referenceType: 'OWNER_SHIPPING', ownerAmount: 80, ...over,
    }))!.target;
    expect(shipping()).toMatchObject({ amount: 80, direction: 'OUT', canFlip: false, paidByOwner: true });
    expect(toPaymentEdit(shipping(), { ...paymentForm(shipping()), amount: '65.50' })).toEqual({ amount: -65.5 });
    expect(shipping({ correctedAmount: -65.5 })).toMatchObject({ amount: 65.5, direction: 'OUT' });
    const zero = shipping({ correctedAmount: 0 });
    expect(zero).toMatchObject({ amount: 0, direction: 'OUT' });
    expect(toPaymentEdit(zero, { ...paymentForm(zero), amount: '70' })).toEqual({ amount: -70 });
    expect(movementItem('s1', move())!.target.paidByOwner).toBe(false);
  });
});

describe('ฟอร์มแก้ยอด', () => {
  const target = depositItem(deposit(), pay())!.target;
  it('คิดเป็นสตางค์ และส่งทุกช่องทาง', () => {
    const form = { ...paymentForm(target), amount: '1000.30', cash: '1000.10', transfer: '0.20' };
    expect(paymentDue(form)).toBe(paymentReceived(form));
    expect(paymentChanged(target, form)).toBe(true);
    expect(paymentChanged(target, paymentForm(target))).toBe(false);
    expect(toPaymentEdit(target, form)).toEqual({ amount: 1000.3, cash: 1000.1, transfer: 0.2, card: 0, qr: 0 });
  });
  it('บอกช่องที่ผิด ไม่ถือว่าว่างคือ 0', () => {
    expect(paymentErrors(target, { ...paymentForm(target), amount: '' })).toHaveProperty('amount');
    expect(paymentErrors(target, { ...paymentForm(target), transfer: '1.234' })).toHaveProperty('transfer');
    expect(paymentErrors(target, paymentForm(target))).toEqual({});
  });
  it('ใส่ 0 ได้เฉพาะรายการเก๊ะ มัดจำและงานซ่อมต้องมากกว่า 0', () => {
    const entry = movementItem('s1', move())!.target;
    expect(paymentErrors(entry, { ...paymentForm(entry), amount: '0' })).toEqual({});
    expect(paymentErrors(entry, { ...paymentForm(entry), amount: '' }).amount).toContain('ใส่ 0');
    for (const amount of ['', '0', '0.00']) expect(paymentErrors(target, { ...paymentForm(target), amount, cash: '' }).amount).toBe('ใส่ยอดมากกว่า 0');
  });
  it('รายการเก๊ะส่งแค่ยอดพร้อมเครื่องหมาย', () => {
    const out = movementItem('s1', move())!.target;
    expect(toPaymentEdit(out, { ...paymentForm(out), amount: '450' })).toEqual({ amount: -450 });
    expect(Object.is(toPaymentEdit(out, { ...paymentForm(out), amount: '0' }).amount, 0)).toBe(true);
    const adjust = movementItem('s1', move({ type: 'ADJUSTMENT', amount: 20 }))!.target;
    const flipped = { ...paymentForm(adjust), direction: 'OUT' as const };
    expect(paymentChanged(adjust, flipped)).toBe(true);
    expect(toPaymentEdit(adjust, flipped)).toEqual({ amount: -20 });
  });
});
