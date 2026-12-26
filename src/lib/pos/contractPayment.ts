/**
 * รับค่างวดของสัญญาในระบบสัญญา (FIX-247) — ส่วนที่คิดได้โดยไม่ต้องมีหน้าจอ
 * ยอดจริงตัดที่ระบบสัญญาเสมอ · ที่นี่แค่เตรียมยอดให้พนักงานเลือก และแปลว่าสถานะไหนต้องทำอะไร
 */
import type {
  ContractDetail, ContractOpenLine, ContractPaymentBody, ContractPaymentView,
} from '@/api/contractPay';
import { shopDateTimeInput, shopDateTimeInputToUtc } from '@/lib/datetime';
import { changeFromTender, round2, toSatang } from '@/lib/pos/tender';

export interface Chip { label: string; amount: number }

const MOST_CHIPS = 4;
const baht = (v: number) => v.toLocaleString('th-TH', { maximumFractionDigits: 2 });

/** 1–4 งวดถัดไป (รวมค่าปรับ) + ทั้งหมดที่ค้าง */
export function chips(open: ContractOpenLine[], owed: number): Chip[] {
  let sum = 0;
  const rows = open.slice(0, MOST_CHIPS).map((line, i) => {
    sum += toSatang(line.amount);
    return { label: `${i + 1} งวด`, amount: Math.min(sum, toSatang(owed)) / 100 };
  });
  return owed > 0 ? [...rows, { label: 'ทั้งหมดที่ค้าง', amount: owed }] : [];
}

/** ช่องเวลาโอนที่ยังไม่แก้ = ตอนนี้ */
export const transferInput = (text: string, now: Date) => text || shopDateTimeInput(now.toISOString());

export function transferProblem(text: string, now: Date): string | null {
  if (!text) return null;
  const iso = shopDateTimeInputToUtc(text);
  if (!iso) return 'ใส่เวลาที่โอน';
  if (new Date(iso).getTime() > now.getTime() + 60_000) return 'เวลาโอนต้องไม่เป็นเวลาในอนาคต';
  if (text.slice(0, 10) !== shopDateTimeInput(now.toISOString()).slice(0, 10)) {
    return 'โอนก่อนวันนี้ ให้บันทึกพร้อมสลิปในระบบสัญญา';
  }
  return null;
}

export interface PayForm {
  amount: number;
  method: 'CASH' | 'TRANSFER';
  tendered: string;
  /** datetime-local เวลาไทย · '' = ตอนนี้ */
  transferredAt: string;
  reference: string;
}

/** เหตุที่ยังกดรับเงินไม่ได้ · null = ผ่าน */
export function payProblem(form: PayForm, contract: Pick<ContractDetail, 'owed'>, now: Date): string | null {
  if (!(form.amount > 0)) return 'เลือกจำนวนงวด หรือกรอกยอดที่รับ';
  if (toSatang(form.amount) > toSatang(contract.owed)) {
    return `ยอดเกินที่ค้างทั้งหมด (${baht(contract.owed)}) — ถ้าลูกค้าให้เงินมาเกิน ให้ใส่ในช่อง "รับเงินมา"`;
  }
  if (form.method === 'TRANSFER') return transferProblem(form.transferredAt, now);
  const change = changeFromTender(form.tendered, form.amount);
  return change != null && change < 0 ? `รับเงินมาไม่พอ ขาดอีก ${baht(-change)} บาท` : null;
}

export function payBody(
  form: PayForm, contract: Pick<ContractDetail, 'id' | 'version'>, key: string, now: Date,
  where: { branchId?: string; cashierProfileId?: string },
): ContractPaymentBody {
  const transfer = form.method === 'TRANSFER';
  return {
    clientRequestId: key,
    contractId: contract.id,
    version: contract.version,
    amount: round2(form.amount),
    paymentMethod: form.method,
    transferredAt: transfer ? (shopDateTimeInputToUtc(form.transferredAt) ?? now.toISOString()) : undefined,
    paymentReference: transfer ? form.reference.trim() || undefined : undefined,
    tenderedAmount: !transfer && form.tendered.trim() !== '' ? round2(Number(form.tendered)) : undefined,
    anotherTransfer: false,
    ...where,
  };
}

/** พนักงานยืนยันว่าเป็นเงินโอนอีกรายการ → รายการใหม่ รหัสใหม่ */
export const asAnotherTransfer = (body: ContractPaymentBody, key: string): ContractPaymentBody =>
  ({ ...body, clientRequestId: key, anotherTransfer: true });

/**
 * ต้องทำอะไรต่อ: wait = ถามซ้ำด้วยรหัสเดิม · print = ออกบิลแล้ว · reload = ยอดเปลี่ยน ให้ดูใหม่ ·
 * confirm = ถามว่าเป็นเงินโอนคนละรายการไหม · stop = จบโดยไม่ได้รับเงิน
 */
export type NextStep = 'wait' | 'print' | 'reload' | 'confirm' | 'stop';

export function nextStep(v: Pick<ContractPaymentView, 'state' | 'code'>): NextStep {
  switch (v.state) {
    case 'SENDING': case 'RECORDED': case 'CANCELLING': return 'wait';
    case 'BILLED': return 'print';
    case 'CANCELLED': return 'stop';
    case 'REFUSED':
      if (v.code === 'STALE_VERSION') return 'reload';
      return v.code === 'POS_SAME_TRANSFER' ? 'confirm' : 'stop';
  }
}

/** คำตอบ HTTP ที่แปลว่า "ยังไม่ได้เก็บรายการ" แน่นอน — นอกนั้น (เน็ตหลุด/5xx) ต้องถามซ้ำด้วยรหัสเดิม */
export const neverStarted = (httpStatus: number | undefined) =>
  httpStatus !== undefined && [400, 403, 404, 409, 422].includes(httpStatus);

/** เซิร์ฟเวอร์ใช้เวลาเก็บรายการนานสุดเท่านี้ (ถามสัญญา 15 วินาที + เก็บ) */
export const LONGEST_STORE_MS = 20_000;

/**
 * เชื่อคำตอบ "ยังไม่ได้เก็บรายการ" ได้หรือยัง: ถ้าเคยส่งรหัสนี้ไปแล้วไม่ได้คำตอบ คำขอเดิมอาจยังเดินอยู่
 * ต้องรอให้พ้นเวลาที่มันจะเก็บรายการได้ก่อน ไม่งั้นพนักงานจะรับเงินซ้ำ · unansweredAt null = ไม่เคย
 */
export const surelyNotStarted = (httpStatus: number | undefined, unansweredAt: number | null, now: number) =>
  neverStarted(httpStatus) && (unansweredAt === null || now - unansweredAt > LONGEST_STORE_MS);

/** ถามถี่ใน 1 นาทีแรก แล้วห่างลง (ระบบสัญญาจำกัดจำนวนครั้งต่อนาทีรวมทุกสาขา) */
export const askAgainMs = (asked: number) => (asked < 12 ? 5_000 : 15_000);

/** บิลค่างวดที่ออกจากระบบสัญญา (note ที่ backend เขียน) — แก้วันที่ขายไม่ได้ */
export const isContractBill = (note: string | null | undefined) =>
  /^ค่างวด( \(โอน\))? · สัญญา .+ · ใบเสร็จ #\d+ · /.test(note ?? '');
