import { EscPosBuilder } from './EscPosBuilder';
import { formatShopDateTimeCompact } from '../datetime';
import type { CashPeriodSummaryResponse, CashSessionResponse, PaymentBreakdown, StockCountResponse } from '@/types/api';
import type { Correction, ShiftCorrections } from '@/api/corrections';
import { netPayments, type PaymentMethodKey } from '../cash/netPayments';
import { contractsText, DOC_LABEL, drawerText } from '../corrections/labels';
import { shiftEntries, type CorrectionsForPrint } from '../corrections/shift';

const W = 48;

const METHOD_LABEL: Record<PaymentMethodKey, string> = { CASH: 'เงินสด', TRANSFER: 'เงินโอน', CARD: 'บัตร', QR: 'QR' };

interface SummaryReceiptData {
  title: string;
  reference: string;
  registerName: string;
  period: string;
  operatorLine?: string;
  sessions?: number;
  breakdown: PaymentBreakdown;
  refundCashTotal: number;
  refundTransferTotal: number;
  refundCount: number;
  netSalesTotal: number;
  cashInTotal: number;
  payoutTotal: number;
  safeDropTotal: number;
  adjustmentTotal: number;
  financePayoutTotal: number;
  ownerPaidTotal: number;
  openingFloat: number;
  expectedClose: number;
  actualClose: number;
  variance: number;
  balancedCount?: number;
  shortageCount?: number;
  overageCount?: number;
  shortageTotal?: number;
  overageTotal?: number;
  note?: string | null;
  /** ผลตรวจนับสต็อกของกะ — พิมพ์ท้ายใบสรุปปิดเก๊ะ (FIX-201) · undefined = ใบสรุปรายเดือน ไม่พิมพ์ส่วนนี้ */
  stockCounts?: StockCountResponse[] | null;
  /** บิลที่ถูกแก้ของกะ (FIX-251) · null/ไม่ส่ง = ไม่มีหัวข้อนี้ */
  corrections?: CorrectionsForPrint;
}

const money = (value: number | null | undefined): string =>
  Number(value ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const dateOnly = (iso: string): string => {
  const [year, month, day] = iso.split('-');
  return `${day}/${month}/${year}`;
};

const varianceLabel = (variance: number): string => {
  if (variance === 0) return 'ตรง';
  return variance < 0 ? `ขาด ${money(Math.abs(variance))}` : `เกิน ${money(variance)}`;
};

export function buildCashSessionSummary(session: CashSessionResponse, corrections: CorrectionsForPrint = null): Uint8Array {
  return buildSummaryReceipt({
    title: 'ใบสรุปปิดเก๊ะ',
    reference: session.sessionNo,
    registerName: session.registerName,
    period: `${formatShopDateTimeCompact(session.openedAt)} - ${formatShopDateTimeCompact(session.closedAt)}`,
    operatorLine: `เปิด ${session.openedBy} / ปิด ${session.closedBy ?? '-'}`,
    breakdown: session.breakdown ?? emptyBreakdown(),
    refundCashTotal: session.refundCashTotal,
    refundTransferTotal: session.refundTransferTotal,
    refundCount: session.refundCount,
    netSalesTotal: session.netSalesTotal,
    cashInTotal: session.cashInTotal,
    payoutTotal: session.payoutTotal,
    safeDropTotal: session.safeDropTotal,
    adjustmentTotal: session.adjustmentTotal,
    financePayoutTotal: session.financePayoutTotal,
    ownerPaidTotal: session.ownerPaidTotal,
    openingFloat: session.openingFloat,
    expectedClose: session.expectedClose ?? 0,
    actualClose: session.actualClose ?? 0,
    variance: session.variance ?? 0,
    note: session.note,
    stockCounts: session.stockCounts ?? [],
    corrections,
  });
}

export function buildCashPeriodSummary(summary: CashPeriodSummaryResponse): Uint8Array {
  return buildSummaryReceipt({
    title: 'ใบสรุปยอดเก๊ะ',
    reference: `${summary.fromDate}_${summary.toDate}`,
    registerName: summary.registerName,
    period: `${dateOnly(summary.fromDate)} - ${dateOnly(summary.toDate)}`,
    sessions: summary.sessionCount,
    breakdown: summary.breakdown,
    refundCashTotal: summary.refundCashTotal,
    refundTransferTotal: summary.refundTransferTotal,
    refundCount: summary.refundCount,
    netSalesTotal: summary.netSalesTotal,
    cashInTotal: summary.cashInTotal,
    payoutTotal: summary.payoutTotal,
    safeDropTotal: summary.safeDropTotal,
    adjustmentTotal: summary.adjustmentTotal,
    financePayoutTotal: summary.financePayoutTotal,
    ownerPaidTotal: summary.ownerPaidTotal,
    openingFloat: summary.openingFloatTotal,
    expectedClose: summary.expectedCloseTotal,
    actualClose: summary.actualCloseTotal,
    variance: summary.varianceTotal,
    balancedCount: summary.balancedSessionCount,
    shortageCount: summary.shortageSessionCount,
    overageCount: summary.overageSessionCount,
    shortageTotal: summary.shortageTotal,
    overageTotal: summary.overageTotal,
  });
}

function buildSummaryReceipt(data: SummaryReceiptData): Uint8Array {
  const b = new EscPosBuilder().init().codepage(26).align('C');
  b.size(2, 2).bold(true).textln('DD MOBILE').bold(false).size(1, 1);
  b.bold(true).textln(data.title).bold(false).textln(data.reference);
  b.textln(data.registerName).textln(data.period);
  if (data.operatorLine) b.textln(data.operatorLine);
  if (data.sessions != null) b.textln(`จำนวนกะที่ปิดแล้ว ${data.sessions} กะ`);
  printSales(b, data);
  printDrawer(b, data);
  printReconciliation(b, data);
  if (data.corrections) printCorrections(b, data.corrections);
  if (data.stockCounts !== undefined) printStockCheck(b, data.stockCounts ?? []);
  if (data.note) b.align('L').separator('-', W).textln(`หมายเหตุ: ${data.note}`);
  b.align('C').separator('=', W).textln(`พิมพ์ ${formatShopDateTimeCompact(new Date().toISOString())}`);
  return b.feedAndCut(4).build();
}

function printSales(b: EscPosBuilder, data: SummaryReceiptData): void {
  const payment = data.breakdown;
  // FIX-210: ยอดต่อช่องทาง = สุทธิหลังหักคืน (สูตรเดียวกับการ์ดบนจอ) · มีคืน → บรรทัดรอง "รับ ... คืน ..."
  const net = netPayments(payment, data.refundCashTotal, data.refundTransferTotal);
  b.align('L').separator('=', W).bold(true).textln('ยอดรับจากการขายและงานซ่อม (หักคืนแล้ว)').bold(false);
  for (const l of net.lines) {
    b.justify(`${METHOD_LABEL[l.key]} (${l.count})`, money(l.net), W);
    if (l.refunded > 0) b.textln(`  รับ ${money(l.received)} คืน -${money(l.refunded)}`);
  }
  b.justify(`รับก่อนหักคืน (${payment.totalOrderCount} บิล/งาน)`, money(net.receivedTotal), W);
  if ((payment.repairTotal ?? 0) > 0) {
    b.justify(`  ในนี้เป็นค่าซ่อม (${payment.repairCount ?? 0} งาน)`, money(payment.repairTotal), W);   // FIX-207
  }
  if ((payment.depositTotal ?? 0) > 0) {
    b.justify(`  ในนี้เป็นมัดจำ/จอง (${payment.depositCount ?? 0} ใบ)`, money(payment.depositTotal), W);   // FIX-214
  }
  if ((payment.depositRefundTotal ?? 0) > 0) {
    b.justify('  คืนมัดจำ (อยู่ในคืนเงิน)', `-${money(payment.depositRefundTotal ?? 0)}`, W);   // FIX-223
    b.justify('  มัดจำสุทธิ', money((payment.depositTotal ?? 0) - (payment.depositRefundTotal ?? 0)), W);
  }
  b.justify(`คืนเงิน (${data.refundCount})`, `-${money(net.refundTotal)}`, W);
  b.bold(true).justify('ยอดรับสุทธิ', money(net.netTotal), W).bold(false);
}

function printDrawer(b: EscPosBuilder, data: SummaryReceiptData): void {
  b.separator('-', W).bold(true).textln('กระทบยอดเงินสดในลิ้นชัก').bold(false);
  b.justify('เงินทอนตั้งต้น', money(data.openingFloat), W);
  b.justify('รับเงินสด (ขาย/ค่างวด/ซ่อม)', money(data.breakdown.cashTotal), W);
  if (data.cashInTotal) b.justify('เติมเงิน/เจ้าของใส่', money(data.cashInTotal), W);
  if (data.refundCashTotal) b.justify('คืนเงินสด', `-${money(data.refundCashTotal)}`, W);
  if (data.payoutTotal) b.justify('จ่ายค่าใช้จ่าย', `-${money(data.payoutTotal)}`, W);
  if (data.safeDropTotal) b.justify('เก็บเข้าตู้นิรภัย', `-${money(data.safeDropTotal)}`, W);
  if (data.adjustmentTotal) b.justify('ปรับปรุงสุทธิ', money(data.adjustmentTotal), W);
  if (data.financePayoutTotal) b.justify('ไฟแนนซ์เข้าบัญชี', money(data.financePayoutTotal), W);
  if (data.ownerPaidTotal) b.justify('เจ้าของสำรองจ่าย', money(data.ownerPaidTotal), W);
}

function printReconciliation(b: EscPosBuilder, data: SummaryReceiptData): void {
  b.separator('=', W).bold(true).textln('ผลตรวจนับเงินสด').bold(false);
  b.justify('เงินที่ควรมี', money(data.expectedClose), W);
  b.justify('นับเงินจริง', money(data.actualClose), W);
  b.size(2, 1).bold(true).textln(`ผล: ${varianceLabel(data.variance)}`).bold(false).size(1, 1);
  if (data.balancedCount != null) {
    b.textln(`ตรง ${data.balancedCount} / ขาด ${data.shortageCount ?? 0} / เกิน ${data.overageCount ?? 0} กะ`);
    b.justify('ยอดขาดสะสม', money(data.shortageTotal), W);
    b.justify('ยอดเกินสะสม', money(data.overageTotal), W);
  }
}

/** บิลที่ถูกแก้: ของกะนี้ / ของกะก่อนที่แก้ระหว่างกะนี้ (FIX-251, C3–C5) — ชุดเดียวกับหน้าปิดเก๊ะ */
function printCorrections(b: EscPosBuilder, corrections: ShiftCorrections | 'UNREADABLE'): void {
  b.align('L').separator('=', W).bold(true).textln('บิลที่ถูกแก้').bold(false);
  if (corrections === 'UNREADABLE') {
    b.textln('โหลดรายการไม่ได้ ดูที่ประวัติเก๊ะ แล้วพิมพ์ใหม่');
    return;
  }
  const { own, earlier, total } = shiftEntries(corrections);
  if (total === 0) b.textln('ไม่มีบิลที่ถูกแก้');
  if (own.length > 0) {
    b.bold(true).textln(`ของกะนี้ (${own.length})`).bold(false).textln('รวมในเงินที่ควรมีแล้ว');
    own.forEach((c) => printCorrection(b, c, false));
  }
  if (earlier.length > 0) {
    if (own.length > 0) b.separator('-', W);
    b.bold(true).textln(`ของกะก่อน แก้ระหว่างกะนี้ (${earlier.length})`).bold(false).textln('ไม่รวมในเงินที่ต้องนับ');
    earlier.forEach((c) => printCorrection(b, c, true));
  }
}

function printCorrection(b: EscPosBuilder, c: Correction, withShift: boolean): void {
  b.textln(`${DOC_LABEL[c.docType]} ${c.docNo} ครั้งที่ ${c.editNo}`);
  b.textln(`  ${formatShopDateTimeCompact(c.at)} โดย ${c.by}`);
  if (c.state === 'SENDING') b.textln('  กำลังแก้ ยอดยังไม่เปลี่ยน');
  // เครื่องพิมพ์ไม่มีตัวอักษรลูกศร
  for (const x of c.changes) b.justify(`  ${x.label}`, `${x.from ?? 'ไม่มี'} -> ${x.to ?? 'ไม่มี'}`, W);
  if (withShift && c.sessionNo) b.textln(`  กะ ${c.sessionNo}`);
  if (c.state === 'APPLIED') b.textln(`  ${drawerText(c.cashDelta)}`);
  const contracts = contractsText(c);
  if (contracts) b.textln(`  ${contracts}`);
  if (c.note?.trim()) b.textln(`  หมายเหตุ: ${c.note.trim()}`);
}

/** ท้ายใบ: เครื่องมือ 1 / มือ 2 / อุปกรณ์ ที่นับได้เทียบระบบ ตอนเปิดร้านและปิดร้าน (FIX-201) */
function printStockCheck(b: EscPosBuilder, counts: StockCountResponse[]): void {
  b.align('L').separator('=', W).bold(true).textln('ตรวจนับสต็อก (นับได้ / ระบบ)').bold(false);
  if (counts.length === 0) {
    b.textln('ไม่มีบันทึกตรวจนับในกะนี้');
    return;
  }
  const ordered = [...counts].sort((a, c) => (a.phase === c.phase ? 0 : a.phase === 'OPENING' ? -1 : 1));
  for (const c of ordered) {
    b.bold(true).textln(c.phase === 'OPENING' ? 'เปิดร้าน' : 'ปิดร้าน').bold(false);
    b.justify('เครื่องมือ 1', `${c.countedNew} / ${c.expectedNew} เครื่อง`, W);
    b.justify('เครื่องมือ 2', `${c.countedSecondHand} / ${c.expectedSecondHand} เครื่อง`, W);
    b.justify('หัวชาร์จ', `${c.countedChargerHeads} / ${c.expectedChargerHeads}`, W);
    b.justify('สายชาร์จ', `${c.countedChargingCables} / ${c.expectedChargingCables}`, W);
    b.justify('อุปกรณ์อื่น', `${c.countedOtherAccessories} / ${c.expectedOtherAccessories}`, W);
    b.justify('ผล', c.matched ? 'ตรง' : `ต่าง ${stockVarianceText(c)}`, W);
    b.textln(`รับรองโดย ${c.certifiedName} ${formatShopDateTimeCompact(c.countedAt)}`);
  }
}

const signed = (n: number): string => (n >= 0 ? `+${n}` : String(n));

function stockVarianceText(c: StockCountResponse): string {
  const parts: string[] = [];
  if (c.varianceNew) parts.push(`มือ1 ${signed(c.varianceNew)}`);
  if (c.varianceSecondHand) parts.push(`มือ2 ${signed(c.varianceSecondHand)}`);
  if (c.varianceChargerHeads) parts.push(`หัว ${signed(c.varianceChargerHeads)}`);
  if (c.varianceChargingCables) parts.push(`สาย ${signed(c.varianceChargingCables)}`);
  if (c.varianceOtherAccessories) parts.push(`อื่น ${signed(c.varianceOtherAccessories)}`);
  return parts.join(' ');
}

function emptyBreakdown(): PaymentBreakdown {
  return {
    cashTotal: 0, cashOrderCount: 0, transferTotal: 0, transferOrderCount: 0,
    cardTotal: 0, cardOrderCount: 0, qrTotal: 0, qrOrderCount: 0,
    grandTotal: 0, totalOrderCount: 0,
  };
}
