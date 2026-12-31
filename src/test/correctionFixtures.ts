import type {
  BillCorrectionInfo, BillCorrectionPreview, ContractFigures, ContractPreview, ContractSide, Correction, CorrectionBill,
  LinkedContract, PaymentCorrectionPreview,
} from '@/api/corrections';
import type { SalesOrderResponse } from '@/types/api';

/** ข้อมูลจำลองของการแก้ยอดเงิน (FIX-251) ตามรูปแบบ API ที่ตกลงกันไว้ — ไม่มีเลขบิล/สัญญา/ชื่อจริง */

const NO_MONEY = { cash: 0, transfer: 0, card: 0, qr: 0, tendered: null, change: null };

/** บิลผ่อน: ดาวน์ 2,990 + อุปกรณ์ 590 − ส่วนลด 100 = 3,480 รับเป็นเงินสดทั้งหมด */
export const installmentBill = (over: Partial<CorrectionBill> = {}): CorrectionBill => ({
  down: 2990, months: 12, monthly: 1890, firstInstallmentPaid: false, amount: null, discount: 100, shippingFee: 0,
  lines: [
    { id: 'line-phone', name: 'โทรศัพท์ทดสอบ 256GB', device: true, quantity: 1, sellPrice: 25900, payToday: false },
    { id: 'line-case', name: 'เคสทดสอบ', device: false, quantity: 1, sellPrice: 590, payToday: true },
  ],
  ...NO_MONEY, cash: 3480,
  tradeIn: null, deposit: null, exchangeCredit: null, grandTotal: 26390, paid: 3480, due: 3480, ...over,
});

/** บิลขายสด 2,690 ที่กดเงินสดทั้งหมด (ตัวอย่างในสเปกข้อ 10) */
export const cashBill = (over: Partial<CorrectionBill> = {}): CorrectionBill => ({
  down: null, months: null, monthly: null, firstInstallmentPaid: false, amount: null, discount: 0, shippingFee: 0,
  lines: [{ id: 'line-1', name: 'อุปกรณ์ทดสอบ', device: false, quantity: 1, sellPrice: 2690, payToday: null }],
  ...NO_MONEY, cash: 2690,
  tradeIn: null, deposit: null, exchangeCredit: null, grandTotal: 2690, paid: 2690, due: 2690, ...over,
});

/** บิลรับค่างวด 1,890 */
export const collectionBill = (over: Partial<CorrectionBill> = {}): CorrectionBill => ({
  ...cashBill({ lines: [], amount: 1890, cash: 1890, grandTotal: 1890, paid: 1890, due: 1890 }), ...over,
});

export const linkedContract = (over: Partial<LinkedContract> = {}): LinkedContract => ({
  id: 'contract-1', number: 'ทดสอบ-1', customerName: 'ลูกค้าทดสอบ', status: 'active', version: 7,
  downPayment: 2990, installmentAmount: 1890, installmentsCount: 12, paidCount: 3, owed: 17010, signed: true,
  downBlocked: null, planBlocked: null, receiptBlocked: null, ...over,
});

const ALL_ALLOWED = {
  split: true, down: true, plan: true, amount: false, contract: false, lines: true, devicePrice: false,
  discount: true, shipping: true,
};

export const correctionInfo = (over: Partial<BillCorrectionInfo> = {}): BillCorrectionInfo => ({
  allowed: true, blocked: null, pending: false, editNo: 0,
  can: { ...ALL_ALLOWED },
  why: { devicePrice: 'บิลนี้มีสัญญา แก้ราคาเครื่องไม่ได้' },
  figures: installmentBill(),
  contract: { role: 'DOWN', receipt: { no: 1, amount: 2990, cash: null, transfer: null }, tied: linkedContract(), noted: [], others: [] },
  contractProblem: null,
  session: { sessionNo: 'SHIFT-TEST-1', closed: false },
  ...over,
});

export const cashInfo = (over: Partial<BillCorrectionInfo> = {}) => correctionInfo({
  can: { ...ALL_ALLOWED, down: false, plan: false, devicePrice: true }, why: {},
  figures: cashBill(), contract: { role: null, receipt: null, tied: null, noted: [], others: [] }, ...over,
});

export const collectionInfo = (over: Partial<BillCorrectionInfo> = {}) => correctionInfo({
  can: { ...ALL_ALLOWED, down: false, plan: false, lines: false, discount: false, shipping: false, amount: true, contract: true },
  why: {}, figures: collectionBill(),
  contract: { role: 'INSTALLMENT', receipt: { no: 4, amount: 1890, cash: null, transfer: null }, tied: linkedContract(), noted: [], others: [] },
  ...over,
});

export const testOrder = (over: Partial<SalesOrderResponse> = {}): SalesOrderResponse => ({
  id: 'order-1', billNo: 'INV-TEST-1', status: 'PAID', paymentMethod: 'INSTALLMENT',
  customerId: null, customerName: 'ลูกค้าทดสอบ', customerPhone: null,
  subtotal: 26490, discountAmount: 100, vatAmount: 0, shippingFee: 0, grandTotal: 26390, paidAmount: 3480,
  cashAmount: 3480, transferAmount: 0, cardAmount: 0, qrAmount: 0,
  installmentMonths: 12, installmentMonthlyAmount: 1890, downPaymentAmount: 2990, todayDiscountAmount: 100,
  createdAt: '2027-01-01T03:00:00', closedAt: '2027-01-01T03:00:00', createdBy: 'staff01', cashierName: 'พนักงานทดสอบ',
  note: null, taxInvoiceNo: null, creditNoteNo: null, items: [], correctionCount: 0, correctionPending: false,
  ...over,
} as unknown as SalesOrderResponse);

const figures = (over: Partial<ContractFigures> = {}): ContractFigures => ({
  status: 'active', downPayment: 2990, salePrice: 25670, installmentAmount: 1890, installmentsCount: 12,
  paid: 5670, owed: 17010, lateFee: 0, lateRows: 0, lateDays: 0, ...over,
});

export const contractSide = (over: Partial<ContractSide> = {}): ContractSide => ({
  id: 'contract-1', number: 'ทดสอบ-1', customerName: 'ลูกค้าทดสอบ', before: figures(), after: figures(), rows: [], receipts: [], ...over,
});
export const contractFigures = figures;

export const contractPreview = (over: Partial<ContractPreview> = {}): ContractPreview => ({
  check: 'c'.repeat(64), changesContract: true, contract: contractSide(), to: null, warnings: [], ...over,
});

/** สด 3,480 → สด 1,480 โอน 2,000 */
export const billPreview = (over: Partial<BillCorrectionPreview> = {}): BillCorrectionPreview => ({
  before: installmentBill(), after: installmentBill({ cash: 1480, transfer: 2000 }), balanced: true, difference: 0,
  changes: [
    { label: 'เงินสด', from: '3,480.00', to: '1,480.00' },
    { label: 'เงินโอน', from: '0.00', to: '2,000.00' },
  ],
  drawer: {
    sessionNo: 'SHIFT-TEST-1', closed: false, cashDelta: -2000, expectedBefore: 13480, expectedAfter: 11480,
    varianceBefore: null, varianceAfter: null,
  },
  contract: contractPreview({ changesContract: false }), warnings: [], check: 'a'.repeat(64), ...over,
});

export const testCorrection = (over: Partial<Correction> = {}): Correction => ({
  id: 'correction-1', docType: 'BILL', docNo: 'INV-TEST-1', editNo: 1, state: 'APPLIED', at: '2027-01-01T03:00:00',
  by: 'แอดมินทดสอบ', note: null, cashDelta: -2000, contractNumber: null, toContractNumber: null,
  changes: [
    { label: 'เงินสด', from: '3,480.00', to: '1,480.00' },
    { label: 'เงินโอน', from: '0.00', to: '2,000.00' },
  ],
  sessionNo: 'SHIFT-TEST-1', sessionClosed: false, expectedBefore: 13480, expectedAfter: 11480,
  varianceBefore: null, varianceAfter: null, problem: null, ...over,
});

export const paymentPreview = (over: Partial<PaymentCorrectionPreview> = {}): PaymentCorrectionPreview => ({
  changes: [{ label: 'ยอดที่รับ', from: '1,000.00', to: '1,500.00' }],
  drawer: {
    sessionNo: 'SHIFT-TEST-1', closed: false, cashDelta: 500, expectedBefore: 5000, expectedAfter: 5500,
    varianceBefore: null, varianceAfter: null,
  },
  warnings: [], check: 'b'.repeat(64), ...over,
});

/** ข้อผิดพลาดของ axios แบบที่เจอจริง: มีคำตอบ (status + ข้อความ) หรือเน็ตหลุด (ไม่มีคำตอบ) */
export function apiError(status: number | null, message = ''): Error {
  return Object.assign(new Error(message || 'Network Error'), {
    isAxiosError: true,
    response: status == null ? undefined : { status, data: { message } },
  });
}
