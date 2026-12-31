import type { PaymentDoc, PaymentEdit } from '@/api/corrections';
import { formatDateTime } from '@/lib/format';
import { movementLabel } from '@/lib/cash/movementLabel';
import { depositPaymentText } from '@/lib/escpos/depositEscpos';
import { toSatang } from '@/lib/pos/tender';
import type { CashMovementLine, Correctable, DeviceDeposit, DeviceDepositPaymentLine, RepairPaymentLine, RepairTicket } from '@/types/api';
import { CHANNELS, type Channel } from './billCorrection';
import { MONEY_FORMAT_ERROR, moneyText, parseMoney } from './money';

/** แก้เงินมัดจำ งานซ่อม และรายการเก๊ะที่พิมพ์เอง (FIX-251, O1–O4) */

type Split = Record<Channel, number>;

export interface PaymentTarget {
  doc: PaymentDoc;
  /** หัวข้อหน้าต่าง เช่น "ใบมัดจำ DEP-1" */
  title: string;
  /** รายการไหน เช่น "รับเงิน (เงินสด) · 1 ม.ค. 2570 10:00" */
  what: string;
  /** บาท ไม่มีเครื่องหมาย */
  amount: number;
  /** null = รายการเก๊ะ มีแต่ยอดเงินสด */
  split: Split | null;
  /** เหตุที่แก้ยอดไม่ได้ แก้ได้เฉพาะสด/โอน · null = แก้ยอดได้ */
  amountLocked: string | null;
  /** รายการเก๊ะ: เงินเข้าหรือออก · null = ไม่ใช่รายการเก๊ะ */
  direction: 'IN' | 'OUT' | null;
  /** "ปรับปรุง" เป็นได้ทั้งเข้าและออก จึงสลับทิศได้ */
  canFlip: boolean;
  /** ตา/ยายจ่ายแทน — แก้แล้วเงินในเก๊ะไม่เปลี่ยน */
  paidByOwner: boolean;
}
/** รายการหนึ่งในรายชื่อ — why = แก้ไม่ได้เพราะอะไร */
export interface PaymentItem { target: PaymentTarget; correctable: Correctable }

function splitOf(p: DeviceDepositPaymentLine | RepairPaymentLine): Split {
  const given = { cash: p.cash ?? 0, transfer: p.transfer ?? 0, card: p.card ?? 0, qr: p.qr ?? 0 };
  if (CHANNELS.some((c) => given[c.key] !== 0)) return given;
  const only = p.method.toLowerCase();   // CASH → cash · MIXED ที่ไม่บอกยอดแยก = ให้กรอกเอง
  return { ...given, ...(CHANNELS.some((c) => c.key === only) ? { [only]: p.amount } : {}) };
}

export function depositItem(d: DeviceDeposit, p: DeviceDepositPaymentLine): PaymentItem | null {
  if (!p.id || !p.correctable) return null;
  return {
    correctable: p.correctable,
    target: {
      doc: { kind: 'DEPOSIT', parentId: d.id, id: p.id }, title: `ใบมัดจำ ${d.depositNo}`,
      what: `${depositPaymentText(p)} · ${formatDateTime(p.paidAt)}`, amount: p.amount, split: splitOf(p),
      amountLocked: d.status === 'COMPLETED' ? 'หักในบิลขายไปแล้ว แก้ได้เฉพาะเงินสด/โอน' : null, direction: null, canFlip: false,
      paidByOwner: false,
    },
  };
}

export function repairItems(t: RepairTicket): PaymentItem[] {
  if (t.status !== 'PICKED_UP') return [];   // งานที่ยังไม่ปิดใช้วิธีเดิม (O2)
  return (t.payments ?? []).filter((p) => p.correctable).map((p) => ({
    correctable: p.correctable!,
    target: {
      doc: { kind: 'REPAIR', parentId: t.id, id: p.id }, title: `งานซ่อม ${t.ticketNo}`,
      what: `${depositPaymentText(p)} · ${formatDateTime(p.paidAt)}`, amount: p.amount, split: splitOf(p),
      amountLocked: null, direction: null, canFlip: false, paidByOwner: false,
    },
  }));
}

export function movementItem(sessionId: string, m: CashMovementLine): PaymentItem | null {
  if (!m.correctable) return null;
  const paidByOwner = m.amount === 0 && m.ownerAmount != null;
  const first = paidByOwner ? -m.ownerAmount! : m.amount;
  const now = m.correctedAmount ?? first;
  return {
    correctable: m.correctable,
    target: {
      doc: { kind: 'MOVEMENT', parentId: sessionId, id: m.id }, title: `รายการเก๊ะ ${movementLabel(m.type, m.referenceType)}`,
      what: [m.note, formatDateTime(m.createdAt)].filter(Boolean).join(' · '), amount: Math.abs(now), split: null,
      // แก้เป็น 0 แล้ว ทิศยังเป็นของรายการเดิม
      amountLocked: null, direction: (now || first) < 0 ? 'OUT' : 'IN', canFlip: m.type === 'ADJUSTMENT', paidByOwner,
    },
  };
}

// ─── ฟอร์ม ───────────────────────────────────────────────────────────────────

export type PaymentForm = Record<Channel, string> & { amount: string; direction: 'IN' | 'OUT' | null; note: string };

export const paymentForm = (t: PaymentTarget): PaymentForm => ({
  amount: moneyText(t.amount), direction: t.direction, note: '',
  cash: moneyText(t.split?.cash), transfer: moneyText(t.split?.transfer), card: moneyText(t.split?.card), qr: moneyText(t.split?.qr),
});

const satang = (text: string) => parseMoney(text) ?? 0;

export function paymentErrors(t: PaymentTarget, f: PaymentForm): Partial<Record<Channel | 'amount', string>> {
  const errors: Partial<Record<Channel | 'amount', string>> = {};
  if (Number.isNaN(satang(f.amount))) errors.amount = MONEY_FORMAT_ERROR;
  else if (t.split ? satang(f.amount) === 0 : f.amount.trim() === '') {   // มัดจำ/งานซ่อมเป็น 0 ไม่ได้ — ไม่ได้รับเงินต้องยกเลิกใบ
    errors.amount = t.split ? 'ใส่ยอดมากกว่า 0' : 'ใส่ยอด ถ้าไม่มีเงินให้ใส่ 0';
  }
  if (t.split) for (const c of CHANNELS) if (Number.isNaN(satang(f[c.key]))) errors[c.key] = MONEY_FORMAT_ERROR;
  return errors;
}

export const paymentDue = (f: PaymentForm) => satang(f.amount) || 0;
export const paymentReceived = (f: PaymentForm) => CHANNELS.reduce((sum, c) => sum + (satang(f[c.key]) || 0), 0);

export function paymentChanged(t: PaymentTarget, f: PaymentForm): boolean {
  return satang(f.amount) !== toSatang(t.amount) || f.direction !== t.direction
    || (t.split !== null && CHANNELS.some((c) => satang(f[c.key]) !== toSatang(t.split![c.key])));
}

export function toPaymentEdit(t: PaymentTarget, f: PaymentForm): PaymentEdit {
  const baht = (text: string) => satang(text) / 100;
  if (!t.split) return { amount: f.direction === 'OUT' ? 0 - baht(f.amount) : baht(f.amount) };
  return { amount: baht(f.amount), cash: baht(f.cash), transfer: baht(f.transfer), card: baht(f.card), qr: baht(f.qr) };
}
