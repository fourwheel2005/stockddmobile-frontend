import { isContractBill } from '@/lib/pos/contractPayment';
import { EscPosBuilder, type EscPosRasterImage } from './EscPosBuilder';
import { formatShopDateTimeCompact } from '../datetime';

/** ความกว้างกระดาษ 80mm font A */
const W = 48;

export interface ReceiptData {
  shop: {
    name: string;
    address?: string | null;
    phone?: string | null;
    taxId?: string | null;
    website?: string | null;
  };
  billNo: string;
  /** FIX-251: ADMIN แก้ยอดเงินบิลนี้มาแล้วกี่ครั้ง · ไม่มี/0 = ไม่เคยแก้ */
  correctionCount?: number | null;
  issuedAt: string;       // ISO timestamp
  cashier: string;
  customerName?: string | null;
  customerPhoneMasked?: string | null;
  orderChannel?: 'WALK_IN' | 'ONLINE' | null;
  items: Array<{
    seq: number;
    sku?: string | null;      // null = รายการพิมพ์เอง (ไม่มี SKU) — FIX-099
    productName: string;
    imei?: string | null;
    serialNumber?: string | null;
    color?: string | null;
    storage?: string | null;
    condition?: string | null;   // "มือ 1" / "มือ 2" ฯลฯ
    quantity: number;
    sellPrice: number;
    lineTotal: number;
    /** "จ่ายวันนี้" ในบิลผ่อน ตามที่เลือกจริง (FIX-122) · null = บิลเก่า → เดาแบบเดิม */
    payToday?: boolean | null;
    /** โปรตอนขาย (FIX-217) */
    promotionName?: string | null;
  }>;
  subtotal: number;
  discountAmount: number;
  vatAmount: number;
  shippingFee: number;
  grandTotal: number;
  tradeInValue?: number | null;   // เทิร์นเครื่องเก่า (FIX-105)
  tradeInSettlementAmount?: number | null;
  tradeInDifferenceAmount?: number | null; // + ลูกค้าจ่ายร้าน · - ร้านจ่ายลูกค้า
  tradeInDifferenceMethod?: string | null;
  paidAmount?: number | null;
  tenderedAmount?: number | null;   // เงินที่ลูกค้ายื่น (FIX-156)
  changeAmount?: number | null;
  paymentMethod?: string | null;
  paymentReference?: string | null;
  installmentMonths?: number | null;
  downPaymentAmount?: number | null;
  addOnTotal?: number | null;      // อุปกรณ์เสริมจ่ายสดวันนี้ในบิลผ่อน เช่น หัวชาร์จ (FIX-090)
  todayDiscountAmount?: number | null; // บิลผ่อน: ส่วนลดหักจากยอดจ่ายวันนี้ (FIX-209)
  firstInstallmentAmount?: number | null; // บิลผ่อน: งวดแรกจ่ายพร้อมดาวน์ (FIX-226)
  depositAppliedAmount?: number | null; // มัดจำ/จองที่ลูกค้าจ่ายไว้ก่อน หักในบิลนี้ (FIX-214)
  depositNo?: string | null;
  exchangeCreditAmount?: number | null; // FIX-230: เครดิตเปลี่ยนเครื่องจากบิลเดิม
  exchangeFromBillNo?: string | null;
  downCash?: number | null;        // เงินที่รับเป็นสด (บิลผ่อน = ยอดจ่ายวันนี้ · บิลอื่น = ทั้งบิล)
  downTransfer?: number | null;    // ส่วนที่โอน
  downCard?: number | null;        // FIX-251: บัตร/QR ของบิลที่ ADMIN แก้ช่องทางรับเงิน
  downQr?: number | null;
  monthlyAmount?: number | null;
  shippingPartner?: string | null;
  shippingTrackingNo?: string | null;
  shippingAddress?: string | null;
  shippingPaidFrom?: string | null;
  shippingFeeGrandpa?: number | null;
  shippingFeeGrandma?: number | null;
  footerMessage?: string;
}

/** IMEI จริง = มีค่า + ไม่ใช่เลข 0 ล้วน (iPad WiFi กรอก 000... = ไม่มี IMEI → ใช้ SN) — FIX-075 */
export const hasRealImei = (imei?: string | null): boolean =>
  !!imei && imei.trim() !== '' && !/^0+$/.test(imei.trim());

const PAYMENT_TH: Record<string, string> = {
  CASH: 'เงินสด',
  CARD: 'บัตรเครดิต/เดบิต',
  TRANSFER: 'โอนเงิน / QR',
  QR: 'QR / พร้อมเพย์',
  INSTALLMENT: 'ผ่อนชำระรายเดือน',
  MIXED: 'ผสม (สด+โอน/บัตร/QR)',
};

const PARTNER_TH: Record<string, string> = {
  ICE: 'น้ำแข็ง',
  YUEM_MAI: 'ยืมมั้ย',
  PEE_KEAW: 'พี่เขียว',
  GREATER: 'กรีทเตอร์',
  RED_HEAT: 'เรด ฮีท',
  AMP_MOBILE: 'แอมป์ โมบาย',
  PICKUP: 'ลูกค้ารับเอง',
  OTHER: 'อื่นๆ',
};

function fmtTHB(n: number | null | undefined): string {
  if (n == null) return '0.00';
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const fmtDateTime = formatShopDateTimeCompact;

/**
 * สร้าง bytes สำหรับใบเสร็จ DDMobile.
 *
 * @param data — receipt data จาก backend
 * @param opts.duplicate — true = พิมพ์ซ้ำ → header "(พิมพ์ซ้ำ)"
 * @param opts.openDrawer — true = ส่งคำสั่งเปิดลิ้นชักท้าย bytes
 */
export function buildDDMobileReceipt(
  data: ReceiptData,
  opts: { duplicate?: boolean; openDrawer?: boolean; lineQrImage?: EscPosRasterImage } = {},
): Uint8Array {
  const b = new EscPosBuilder()
    .init()
    .codepage(26); // PC874 Thai — TM-T82V/X-II ใช้ 26 (รุ่นเก่ากว่าใช้ 21)

  // ─── Header ─────────────────────────────────────
  b.align('C')
    .size(2, 2).bold(true).textln(data.shop.name).bold(false).size(1, 1);

  if (data.shop.address) b.textln(data.shop.address);
  if (data.shop.phone) b.textln(`โทร. ${data.shop.phone}`);
  if (data.shop.taxId) b.textln(`Tax ID: ${data.shop.taxId}`);

  b.separator('=', W);

  if (opts.duplicate) {
    b.align('C').bold(true).inverse(true).textln(' พิมพ์ซ้ำ — DUPLICATE ').inverse(false).bold(false);
  }

  b.align('C').bold(true).textln('ใบเสร็จรับเงิน / Receipt').bold(false);
  if ((data.correctionCount ?? 0) > 0) b.bold(true).textln(`แก้ไขครั้งที่ ${data.correctionCount}`).bold(false);
  b.newline();

  // ─── Bill info ──────────────────────────────────
  b.align('L');
  b.justify('เลขที่บิล:', data.billNo, W);
  b.justify('วันที่:', fmtDateTime(data.issuedAt), W);
  b.justify('ผู้ขาย:', data.cashier, W);
  if (data.customerName) {
    b.justify('ลูกค้า:', data.customerName, W);
  }
  if (data.customerPhoneMasked) {
    b.justify('เบอร์โทร:', data.customerPhoneMasked, W);
  }
  if (data.orderChannel === 'ONLINE') {
    b.justify('ช่องทาง:', 'ออนไลน์', W);
  }

  b.separator('-', W);

  // ผ่อนชำระ → ไม่โชว์ราคาเต็ม/ยอดรวมบนใบเสร็จ (ลูกค้าเห็นเฉพาะยอดดาวน์ที่จ่าย + ค่างวด) — FIX-070
  const hidePrice = data.paymentMethod === 'INSTALLMENT';

  // ─── Items header ───────────────────────────────
  if (hidePrice) {
    b.text('รายการสินค้า').newline();
  } else {
    b.text('รายการ').text(' '.repeat(28)).text('จำนวน').text('  ราคา').text('     รวม').newline();
  }
  b.separator('-', W);

  // ─── Items ──────────────────────────────────────
  data.items.forEach((it) => {
    // Line 1: product name (truncate ถ้ายาวเกิน 36 chars)
    const namePart = it.productName.length > 36
      ? it.productName.substring(0, 35) + '…'
      : it.productName;
    if (isContractBill(it.productName)) {   // FIX-247: เลขสัญญา/งวด/ใบเสร็จ/คงเหลือ ต้องพิมพ์ครบ
      it.productName.split(/ · |, /).forEach((part, i) =>
        b.bold(true).textln(`${i === 0 ? `${it.seq}. ` : '   '}${part}`).bold(false));
    } else {
      b.bold(true).textln(`${it.seq}. ${namePart}`).bold(false);
    }

    // Line 2: สี / ความจุ / สภาพ (มือ 1-2)
    const spec = [it.color, it.storage, it.condition].filter(Boolean).join(' · ');
    if (spec) b.textln(`   ${spec}`);
    if (it.promotionName) b.textln(`   โปร: ${it.promotionName}`);

    // Line 3: IMEI · ถ้าไม่มี IMEI จริง (iPad WiFi กรอก 000...) → SN · ไม่มีทั้งคู่ → SKU (FIX-075)
    // บิลค่างวด (FIX-085) ไม่มี IMEI/SN/SKU เลย → ข้ามบรรทัดนี้ (กันพิมพ์ "SKU: null")
    if (hasRealImei(it.imei)) {
      b.textln(`   IMEI: ${it.imei}`);
    } else if (it.serialNumber) {
      b.textln(`   SN: ${it.serialNumber}`);
    } else if (it.sku) {
      b.textln(`   SKU: ${it.sku}`);
    }

    // Line 4: qty x price = total (ผ่อน → ซ่อนราคาเครื่อง แต่ "อุปกรณ์เสริมจ่ายสดวันนี้" โชว์ราคา — FIX-090)
    // FIX-122: ใช้ flag จริงที่บันทึกตอนคิดเงินก่อน · บิลเก่า (null) fallback เดา "ไม่มี IMEI/SN"
    const isAddOn = (it.payToday ?? (!hasRealImei(it.imei) && !it.serialNumber)) && (it.lineTotal ?? 0) > 0;
    if (!hidePrice) {
      const qty = it.quantity.toString();
      const price = fmtTHB(it.sellPrice);
      const tot = fmtTHB(it.lineTotal);
      const line = `${qty.padStart(8)} ${price.padStart(10)} ${tot.padStart(12)}`;
      b.text(' '.repeat(W - line.length)).textln(line);
    } else if (isAddOn) {
      b.textln(`   จ่ายวันนี้: ${it.quantity} x ${fmtTHB(it.sellPrice)} = ${fmtTHB(it.lineTotal)}`);
    }
  });

  b.separator('-', W);

  // ─── Totals ───────────────────────────────────── (ข้ามทั้งบล็อกถ้าผ่อน — โชว์แค่ดาวน์/ค่างวดด้านล่าง)
  if (!hidePrice) {
    b.justify('ยอดสินค้า:', fmtTHB(data.subtotal), W);

    if (data.discountAmount > 0) {
      b.justify('ส่วนลด:', `-${fmtTHB(data.discountAmount)}`, W);
    }
    if (data.vatAmount > 0) {
      b.justify('VAT:', `+${fmtTHB(data.vatAmount)}`, W);
    }
    if (data.shippingFee > 0) {
      const partner = data.shippingPartner ? ` (${PARTNER_TH[data.shippingPartner] ?? data.shippingPartner})` : '';
      b.justify(`ค่าจัดส่ง${partner}:`, `+${fmtTHB(data.shippingFee)}`, W);

      if ((data.shippingFeeGrandpa ?? 0) > 0) {
        b.justify('  ↳ ตาออก:', fmtTHB(data.shippingFeeGrandpa!), W);
      }
      if ((data.shippingFeeGrandma ?? 0) > 0) {
        b.justify('  ↳ ยายออก:', fmtTHB(data.shippingFeeGrandma!), W);
      }
    }

    if ((data.tradeInValue ?? 0) > 0) {
      // FIX-183: ยอดขายเต็มไม่เปลี่ยน; snapshot บอกชัดว่าใครจ่ายส่วนต่างให้ใคร
      const difference = data.tradeInDifferenceAmount
        ?? (data.grandTotal - (data.tradeInValue ?? 0));
      b.justify('ยอดขายเต็ม:', fmtTHB(data.grandTotal), W);
      b.justify('หักเทิร์นเครื่องเก่า:', '-' + fmtTHB(data.tradeInValue!), W);
      b.separator('=', W);
      if (difference >= 0) {
        b.size(2, 1).justify('ลูกค้าจ่ายร้าน:', fmtTHB(difference), W / 2).size(1, 1);
      } else {
        b.size(2, 1).justify('ร้านจ่ายลูกค้า:', fmtTHB(-difference), W / 2).size(1, 1);
      }
      if (data.tradeInDifferenceMethod) {
        b.justify('วิธีรับ/จ่ายส่วนต่าง:', PAYMENT_TH[data.tradeInDifferenceMethod] ?? data.tradeInDifferenceMethod, W);
      }
      b.separator('=', W);
    } else {
      b.separator('=', W);
      b.size(2, 1).justify('ยอดสุทธิ:', fmtTHB(data.grandTotal), W / 2).size(1, 1);
      b.separator('=', W);
    }
  } else {
    // ผ่อนยังไม่โชว์ราคาเครื่องเต็ม แต่บิลเทิร์นต้องระบุฐาน/เครดิต/ส่วนต่างครบ — FIX-183
    const addOn = data.addOnTotal ?? 0;
    const todayDiscount = data.todayDiscountAmount ?? 0;
    const firstInst = data.firstInstallmentAmount ?? 0;   // FIX-226: งวดแรกจ่ายพร้อมดาวน์
    // FIX-209: ส่วนลดบิลผ่อนหักจากยอดจ่ายวันนี้ (ดาวน์ + อุปกรณ์ − ส่วนลด) · + งวดแรก (FIX-226)
    const payToday = Math.max(0, (data.downPaymentAmount ?? 0) + addOn - todayDiscount) + firstInst;
    if ((data.tradeInValue ?? 0) > 0) {
      const settlement = data.tradeInSettlementAmount ?? payToday;
      const difference = data.tradeInDifferenceAmount
        ?? (settlement - (data.tradeInValue ?? 0));
      b.justify('เงินดาวน์:', fmtTHB(data.downPaymentAmount ?? 0), W);
      if (firstInst > 0) b.justify('ค่างวด งวดที่ 1:', fmtTHB(firstInst), W);
      if (addOn > 0) b.justify('อุปกรณ์จ่ายวันนี้:', fmtTHB(addOn), W);
      if (todayDiscount > 0) b.justify('ส่วนลด:', '-' + fmtTHB(todayDiscount), W);
      b.justify('ยอดวันนี้ก่อนเทิร์น:', fmtTHB(settlement), W);
      b.justify('มูลค่าเครื่องเก่า:', '-' + fmtTHB(data.tradeInValue), W);
      b.separator('=', W);
      if (difference >= 0) {
        b.size(2, 1).justify('ลูกค้าจ่ายร้าน:', fmtTHB(difference), W / 2).size(1, 1);
      } else {
        b.size(2, 1).justify('ร้านจ่ายลูกค้า:', fmtTHB(-difference), W / 2).size(1, 1);
      }
      if (data.tradeInDifferenceMethod) {
        b.justify('วิธีรับ/จ่ายส่วนต่าง:', PAYMENT_TH[data.tradeInDifferenceMethod] ?? data.tradeInDifferenceMethod, W);
      }
      b.separator('=', W);
    } else {
      if (todayDiscount > 0 || firstInst > 0) {
        b.justify('เงินดาวน์:', fmtTHB(data.downPaymentAmount ?? 0), W);
        if (firstInst > 0) b.justify('ค่างวด งวดที่ 1:', fmtTHB(firstInst), W);
        if (addOn > 0) b.justify('อุปกรณ์จ่ายวันนี้:', fmtTHB(addOn), W);
        if (todayDiscount > 0) b.justify('ส่วนลด:', '-' + fmtTHB(todayDiscount), W);
      }
      b.separator('=', W);
      b.size(2, 1).justify('ชำระวันนี้:', fmtTHB(payToday), W / 2).size(1, 1);
      b.separator('=', W);
    }
  }

  // FIX-214: มัดจำ/จองเครื่องที่ลูกค้าจ่ายไว้ก่อน → หักออก แล้วบอกยอดที่จ่ายวันนี้จริง
  // FIX-230: เครดิตเปลี่ยนเครื่องจากบิลเดิม หักแบบเดียวกัน
  const depositApplied = data.depositAppliedAmount ?? 0;
  const exchangeCredit = data.exchangeCreditAmount ?? 0;
  if (depositApplied > 0 || exchangeCredit > 0) {
    if (depositApplied > 0) {
      b.justify(`หักมัดจำ${data.depositNo ? ` (${data.depositNo})` : ''}:`, '-' + fmtTHB(depositApplied), W);
    }
    if (exchangeCredit > 0) {
      b.justify(`เครดิตเปลี่ยนเครื่อง${data.exchangeFromBillNo ? ` (${data.exchangeFromBillNo})` : ''}:`,
        '-' + fmtTHB(exchangeCredit), W);
    }
    b.size(2, 1).justify('ชำระวันนี้:',
      fmtTHB(Math.max(0, receiptDueBeforeDeposit(data) - depositApplied - exchangeCredit)), W / 2).size(1, 1);
    b.separator('=', W);
  }

  // ─── Payment ────────────────────────────────────
  const corrected = (data.correctionCount ?? 0) > 0;
  if (data.paymentMethod) {
    // บิลจ่ายผสมที่ไม่เคยแก้พิมพ์ "MIXED" มาตลอด — คงใบเดิมไว้ทุกตัวอักษร (FIX-251)
    const known = corrected || data.paymentMethod !== 'MIXED' ? PAYMENT_TH[data.paymentMethod] : undefined;
    b.justify('วิธีชำระ:', known ?? data.paymentMethod, W);
  }
  if (data.paymentReference) {
    b.justify('อ้างอิง:', data.paymentReference, W);
  }
  // FIX-156: รับเงิน/เงินทอน จาก snapshot ที่ backend คำนวณตอนปิดบิล (พิมพ์ซ้ำได้ค่าเดิมเสมอ)
  // ครอบทุกวิธีจ่ายที่มีส่วนเงินสด+กรอกยอดรับ — เดิมผูก paidAmount (= ยอดบิลเสมอ) จึงไม่เคยแสดงทอนจริง
  if (data.tenderedAmount != null) {
    b.justify('รับเงิน:', fmtTHB(data.tenderedAmount), W);
    b.justify('เงินทอน:', fmtTHB(data.changeAmount ?? 0), W);
  }

  // ─── Installment ────────────────────────────────
  // ยอดชำระวันนี้ด้านบน = ดาวน์+อุปกรณ์เสริม · ที่นี่แตกตามช่องทาง + ค่างวด (FIX-097)
  // บิลอื่นแตกเฉพาะที่ถูกแก้ (FIX-251)
  if (corrected || (data.paymentMethod === 'INSTALLMENT' && data.installmentMonths)) {
    for (const [label, amount] of [
      ['เงินสด', data.downCash], ['เงินโอน', data.downTransfer], ['บัตร', data.downCard], ['QR', data.downQr],
    ] as const) if ((amount ?? 0) > 0) b.justify(`  ${label}:`, fmtTHB(amount!), W);
  }
  if (data.paymentMethod === 'INSTALLMENT' && data.installmentMonths) {
    b.justify(`ผ่อน ${data.installmentMonths} เดือน:`, `${fmtTHB(data.monthlyAmount ?? 0)} / เดือน`, W);
    if ((data.firstInstallmentAmount ?? 0) > 0) {
      b.justify('จ่ายงวดที่ 1 แล้ว:', `เหลือ ${Math.max(0, data.installmentMonths - 1)} งวด`, W);
    }
  }

  // ─── Shipping detail ────────────────────────────
  if (data.shippingTrackingNo || data.shippingAddress) {
    b.separator('-', W);
    b.bold(true).textln('ข้อมูลจัดส่ง').bold(false);
    if (data.shippingTrackingNo) b.textln(`เลขพัสดุ: ${data.shippingTrackingNo}`);
    if (data.shippingAddress) {
      // ตัดบรรทัดที่ 42 ตัวอักษร (กัน Thai มี zero-width)
      data.shippingAddress.split(/\r?\n/).forEach((line) => {
        for (let i = 0; i < line.length; i += 42) {
          b.textln(line.substring(i, i + 42));
        }
      });
    }
  }

  // ─── Footer ─────────────────────────────────────
  b.separator('=', W);
  b.align('C');
  if (data.footerMessage) {
    data.footerMessage.split(/\r?\n/).forEach((line) => b.textln(line));
  }
  if (data.shop.website) b.textln(data.shop.website);
  b.textln('เก็บใบเสร็จเพื่อรับประกัน 7 วัน');

  if (opts.lineQrImage) {
    b.newline().align('C').rasterImage(opts.lineQrImage).newline();
  }

  // ─── Cut + drawer ──────────────────────────────
  b.feedAndCut(4);

  if (opts.openDrawer && data.paymentMethod === 'CASH') {
    b.drawerKick(0);
  }

  return b.build();
}

/**
 * ยอดที่ลูกค้าต้องจ่ายวันขายก่อนหักมัดจำ (FIX-214) — บิลผ่อน = ดาวน์ + อุปกรณ์ − ส่วนลด · บิลอื่น = ยอดบิล
 * มีเทิร์น = ส่วนต่างหลังหักเทิร์น (snapshot จาก backend)
 */
export function receiptDueBeforeDeposit(data: ReceiptData): number {
  const installment = data.paymentMethod === 'INSTALLMENT';
  const base = installment
    ? Math.max(0, (data.downPaymentAmount ?? 0) + (data.addOnTotal ?? 0) - (data.todayDiscountAmount ?? 0))
      + (data.firstInstallmentAmount ?? 0)   // FIX-226
    : data.grandTotal;
  if ((data.tradeInValue ?? 0) > 0) {
    return data.tradeInDifferenceAmount ?? ((installment ? (data.tradeInSettlementAmount ?? base) : base) - (data.tradeInValue ?? 0));
  }
  return base;
}
