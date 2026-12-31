import { api } from './client';
import type { SalesOrderResponse } from '@/types/api';

/**
 * แก้ยอดเงินโดย ADMIN (FIX-251): บิลขาย/บิลค่างวด · เงินมัดจำ · งานซ่อม · รายการเก๊ะที่พิมพ์เอง
 * ทุกแบบมี 2 จังหวะ: ดูผลก่อน (preview) → ยืนยันด้วยรหัสร้าน พร้อม `check` ของผลที่เห็น
 */

// ─── บิล ─────────────────────────────────────────────────────────────────────

export interface CorrectionBillLine {
  id: string;
  name: string;
  /** เครื่อง (แก้ราคาได้เฉพาะบิลที่ไม่มีสัญญา) · false = อุปกรณ์/รายการพิมพ์เอง */
  device: boolean;
  quantity: number;
  sellPrice: number;
  /** บิลผ่อน: จ่ายวันนี้ไหม · null = บิลเก่าไม่ได้บันทึก */
  payToday: boolean | null;
}

export interface CorrectionBill {
  down: number | null;
  months: number | null;
  monthly: number | null;
  firstInstallmentPaid: boolean;
  /** เฉพาะบิลรับค่างวด */
  amount: number | null;
  discount: number;
  shippingFee: number;
  lines: CorrectionBillLine[];
  cash: number;
  transfer: number;
  card: number;
  qr: number;
  tendered: number | null;
  change: number | null;
  tradeIn: number | null;
  deposit: number | null;
  exchangeCredit: number | null;
  grandTotal: number;
  paid: number;
  /** ยอดที่ สด + โอน + บัตร + QR ต้องรวมกันได้พอดี */
  due: number;
}

/** ช่องที่แก้ได้/ไม่ได้ — backend ตัดสิน */
export type CorrectionField =
  | 'split' | 'down' | 'plan' | 'amount' | 'contract' | 'lines' | 'devicePrice' | 'discount' | 'shipping';

export interface LinkedContract {
  id: string;
  number: string;
  customerName: string | null;
  status: string;
  version: number;
  downPayment: number;
  installmentAmount: number;
  installmentsCount: number;
  paidCount: number;
  owed: number;
  signed: boolean;
  /** ประโยคพร้อมแสดง · null = แก้ได้ */
  downBlocked: string | null;
  planBlocked: string | null;
  receiptBlocked: string | null;
}

export interface BillContracts {
  /** DOWN = สัญญาเปิดจากบิลนี้ · INSTALLMENT = บิลนี้เป็นใบเสร็จค่างวดของสัญญา */
  role: 'DOWN' | 'INSTALLMENT' | null;
  receipt: { no: number; amount: number; cash: number | null; transfer: number | null } | null;
  tied: LinkedContract | null;
  /** ใบเสร็จในสัญญาที่พิมพ์เลขบิลนี้ไว้ในหมายเหตุ แต่ไม่ได้ผูกกัน */
  noted: { contract: LinkedContract; receiptNo: number; amount: number }[];
  /** สัญญาที่เครื่องตรงกัน แต่ไม่ได้ผูกกับบิลนี้ */
  others: LinkedContract[];
}

export interface BillCorrectionInfo {
  allowed: boolean;
  blocked: string | null;
  pending: boolean;
  editNo: number;
  can: Record<CorrectionField, boolean>;
  why: Partial<Record<CorrectionField, string>>;
  figures: CorrectionBill;
  contract: BillContracts | null;
  contractProblem: string | null;
  session: { sessionNo: string; closed: boolean } | null;
}

/** null = ไม่เปลี่ยน · cash…qr และ tendered ส่งตามที่เห็นบนจอเสมอ (tendered null = ไม่มียอดรับเงินมา) */
export interface BillEdit {
  down: number | null;
  months: number | null;
  monthly: number | null;
  amount: number | null;
  discount: number | null;
  shippingFee: number | null;
  lines: { id: string; sellPrice: number }[] | null;
  cash: number;
  transfer: number;
  card: number;
  qr: number;
  tendered: number | null;
  /** สัญญาที่ ADMIN เลือกให้แก้ด้วย (จาก others) · null = ไม่แก้สัญญา */
  contractId: string | null;
  /** รับผิดสัญญา → ย้ายไปสัญญานี้ */
  toContractId: string | null;
}

// ─── ผลก่อน–หลัง ─────────────────────────────────────────────────────────────

/** ข้อความจาก backend จัดรูปมาแล้ว เช่น "2,690.00" · null = ไม่มีค่า */
export interface CorrectionChange { label: string; from: string | null; to: string | null }
export interface CorrectionWarning { code: string; message: string }

export interface DrawerEffect {
  sessionNo: string;
  closed: boolean;
  cashDelta: number;
  expectedBefore: number | null;
  expectedAfter: number | null;
  /** เฉพาะกะที่ปิดแล้ว */
  varianceBefore: number | null;
  varianceAfter: number | null;
}

export interface ContractFigures {
  status: string;
  downPayment: number;
  salePrice: number;
  installmentAmount: number;
  installmentsCount: number;
  paid: number;
  owed: number;
  lateFee: number;
  lateRows: number;
  lateDays: number;
}

/** งวดที่เปลี่ยน · amountFrom null = เพิ่มงวด · amountTo null = ตัดงวดออก */
export interface ContractRowChange {
  seq: number;
  label: string;
  dueDate: string | null;
  amountFrom: number | null;
  amountTo: number | null;
  paidFrom: number | null;
  paidTo: number | null;
  feeFrom: number | null;
  feeTo: number | null;
}

export interface ContractSide {
  id: string;
  number: string;
  customerName: string | null;
  before: ContractFigures;
  after: ContractFigures;
  rows: ContractRowChange[];
  /** amountTo null = ใบเสร็จย้ายออก · amountFrom null = ใบเสร็จย้ายเข้า */
  receipts: { no: number; amountFrom: number | null; amountTo: number | null }[];
}

export interface ContractPreview {
  check: string;
  /** false = สัญญาเป็นยอดนี้อยู่แล้ว ไม่แก้ซ้ำ */
  changesContract: boolean;
  contract: ContractSide;
  to: ContractSide | null;
  warnings: CorrectionWarning[];
}

export interface BillCorrectionPreview {
  before: CorrectionBill;
  after: CorrectionBill;
  balanced: boolean;
  difference: number;
  changes: CorrectionChange[];
  drawer: DrawerEffect | null;
  contract: ContractPreview | null;
  warnings: CorrectionWarning[];
  check: string | null;
}

// ─── ประวัติ ──────────────────────────────────────────────────────────────────

export type CorrectionState = 'APPLIED' | 'SENDING' | 'REFUSED';

export interface Correction {
  id: string;
  docType: 'BILL' | 'DEPOSIT' | 'REPAIR' | 'MOVEMENT';
  docNo: string;
  editNo: number;
  state: CorrectionState;
  at: string;
  by: string;
  note: string | null;
  cashDelta: number;
  contractNumber: string | null;
  toContractNumber: string | null;
  changes: CorrectionChange[];
  sessionNo: string | null;
  sessionClosed: boolean;
  expectedBefore: number | null;
  expectedAfter: number | null;
  varianceBefore: number | null;
  varianceAfter: number | null;
  problem: string | null;
}

/** own = เอกสารของกะนี้ (แก้เมื่อไหร่ก็ตาม) · earlier = เอกสารของกะก่อนที่แก้ระหว่างกะนี้ */
export interface ShiftCorrections { own: Correction[]; earlier: Correction[] }

/** รหัสคำสั่ง + ผลที่เห็นก่อนยืนยัน — ส่งซ้ำด้วยรหัสเดิม backend แก้ครั้งเดียว */
export interface ConfirmMark { requestKey: string; check: string; note: string | null }

export interface BillCorrectionResult {
  state: CorrectionState;
  message: string | null;
  order: SalesOrderResponse;
  correction: Correction;
}

// ─── เงินอื่น: มัดจำ · งานซ่อม · รายการเก๊ะ ────────────────────────────────────

/** แก้ได้ไหม (ส่งให้ ADMIN) · why = เหตุที่แก้ไม่ได้ */
export interface Correctable { allowed: boolean; why: string | null }

/** รายการเก๊ะส่งแค่ amount — เครื่องหมายเดียวกับรายการเดิม (ลบ = เงินออก) */
export interface PaymentEdit {
  amount: number;
  cash?: number;
  transfer?: number;
  card?: number;
  qr?: number;
}

export interface PaymentCorrectionPreview {
  changes: CorrectionChange[];
  drawer: DrawerEffect | null;
  warnings: CorrectionWarning[];
  check: string;
}

export interface PaymentCorrectionResult { correction: Correction }

export type PaymentDoc =
  | { kind: 'DEPOSIT' | 'REPAIR'; parentId: string; id: string }
  | { kind: 'MOVEMENT'; parentId: string; id: string };

const PAYMENT_PATH: Record<PaymentDoc['kind'], (d: PaymentDoc) => string> = {
  DEPOSIT: (d) => `/device-deposits/${d.parentId}/payments/${d.id}/correction`,
  REPAIR: (d) => `/repair-tickets/${d.parentId}/payments/${d.id}/correction`,
  MOVEMENT: (d) => `/cash-register/${d.parentId}/movements/${d.id}/correction`,
};

const withCode = (securityCode: string) => ({ headers: { 'X-Security-Code': securityCode } });

export const correctionsApi = {
  /** แก้อะไรได้บ้าง + ตัวเลขตอนนี้ (ADMIN) */
  bill: (orderId: string) =>
    api.get<BillCorrectionInfo>(`/pos/orders/${orderId}/correction`).then((r) => r.data),
  previewBill: (orderId: string, edit: BillEdit) =>
    api.post<BillCorrectionPreview>(`/pos/orders/${orderId}/correction/preview`, edit).then((r) => r.data),
  confirmBill: (orderId: string, body: BillEdit & ConfirmMark, securityCode: string) =>
    api.post<BillCorrectionResult>(`/pos/orders/${orderId}/correction`, body, withCode(securityCode)).then((r) => r.data),
  /** ประวัติการแก้ของบิล ใหม่ → เก่า */
  ofBill: (orderId: string) =>
    api.get<Correction[]>(`/pos/orders/${orderId}/corrections`).then((r) => r.data),
  ofShift: (sessionId: string) =>
    api.get<ShiftCorrections>(`/cash-register/${sessionId}/corrections`).then((r) => r.data),

  previewPayment: (doc: PaymentDoc, edit: PaymentEdit) =>
    api.post<PaymentCorrectionPreview>(`${PAYMENT_PATH[doc.kind](doc)}/preview`, edit).then((r) => r.data),
  confirmPayment: (doc: PaymentDoc, body: PaymentEdit & ConfirmMark, securityCode: string) =>
    api.post<PaymentCorrectionResult>(PAYMENT_PATH[doc.kind](doc), body, withCode(securityCode)).then((r) => r.data),
};
