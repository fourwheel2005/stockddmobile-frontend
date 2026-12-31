import type { BillCorrectionInfo, BillEdit, CorrectionBill, CorrectionBillLine } from '@/api/corrections';
import type { ContractRow } from '@/api/contractPay';
import type { SalesOrderResponse } from '@/types/api';
import { toSatang } from '@/lib/pos/tender';
import { MONEY_FORMAT_ERROR, moneyText, parseMoney, satangText } from './money';

/**
 * ฟอร์มแก้บิล (FIX-251) — คณิตเป็นสตางค์จำนวนเต็มล้วน · backend คิดและตรวจซ้ำทุกครั้ง
 * หน้าจอคิดเองเพื่อบอกยอดที่ต้องรับทันทีที่พิมพ์ และไม่ให้ไปต่อจนกว่าเงินทุกช่องทางรวมกันพอดี (M1)
 */

/** ผ่อน = รับเฉพาะยอดวันนี้ · ค่างวด = บิลที่ลูกค้ามาจ่ายงวด · ขาย = บิลขายปกติ */
export type BillKind = 'INSTALLMENT' | 'COLLECTION' | 'SALE';

export function billKind(order: Pick<SalesOrderResponse, 'paymentMethod'>, figures: CorrectionBill): BillKind {
  if (figures.amount != null) return 'COLLECTION';
  return order.paymentMethod === 'INSTALLMENT' ? 'INSTALLMENT' : 'SALE';
}

export const CHANNELS = [
  { key: 'cash', label: 'เงินสด' },
  { key: 'transfer', label: 'เงินโอน' },
  { key: 'card', label: 'บัตร' },
  { key: 'qr', label: 'QR' },
] as const;
export type Channel = (typeof CHANNELS)[number]['key'];

export interface BillForm {
  down: string;
  monthly: string;
  months: string;
  amount: string;
  /** ราคาต่อชิ้นของแต่ละบรรทัด */
  prices: Record<string, string>;
  discount: string;
  shippingFee: string;
  cash: string;
  transfer: string;
  card: string;
  qr: string;
  tendered: string;
  /** เงินที่รับมาที่ถูกล้างเพราะน้อยกว่าเงินสดใหม่ — กลับมาเองถ้าเงินสดลดลงจนพอ (M2) */
  tenderedAside: string;
  /** สัญญาที่ให้แก้ด้วย · undefined = ยังไม่เลือก · null = ไม่แก้สัญญา (B2) */
  contractChoice: string | null | undefined;
  /** รับผิดสัญญา → ย้ายไปสัญญานี้ (E4) */
  move: ContractRow | null;
  note: string;
}

const zeroText = (baht: number | null | undefined) => (baht == null ? '' : String(toSatang(baht) / 100));

export function initialForm(f: CorrectionBill): BillForm {
  return {
    down: zeroText(f.down),
    monthly: zeroText(f.monthly),
    months: f.months == null ? '' : String(f.months),
    amount: zeroText(f.amount),
    prices: Object.fromEntries(f.lines.map((l) => [l.id, zeroText(l.sellPrice)])),
    discount: moneyText(f.discount),
    shippingFee: moneyText(f.shippingFee),
    cash: moneyText(f.cash),
    transfer: moneyText(f.transfer),
    card: moneyText(f.card),
    qr: moneyText(f.qr),
    tendered: moneyText(f.tendered),
    tenderedAside: '',
    contractChoice: undefined,
    move: null,
    note: '',
  };
}

// ─── เงินสด ↔ เงินที่รับมา (M2) ─────────────────────────────────────────────

/** เปลี่ยนเงินสดแล้วเงินทอนคิดใหม่ · รับมาน้อยกว่าเงินสดใหม่ = ล้างช่อง */
export function withCash(form: BillForm, cash: string): BillForm {
  const kept = form.tendered || form.tenderedAside;
  const tendered = parseMoney(kept);
  const need = parseMoney(cash);
  const fits = tendered != null && !Number.isNaN(tendered) && need != null && need > 0 && tendered >= need;
  return { ...form, cash, tendered: fits ? kept : '', tenderedAside: fits ? '' : kept };
}

/** รับเงินทั้งหมดทางเดียว */
export function payAllBy(form: BillForm, channel: 'cash' | 'transfer', dueSatang: number): BillForm {
  const all = dueSatang > 0 ? String(dueSatang / 100) : '';
  return withCash(
    { ...form, transfer: channel === 'transfer' ? all : '', card: '', qr: '' },
    channel === 'cash' ? all : '',
  );
}

export function changeText(form: BillForm): string | null {
  const cash = parseMoney(form.cash);
  const tendered = parseMoney(form.tendered);
  if (cash == null || tendered == null || Number.isNaN(cash) || Number.isNaN(tendered) || tendered < cash) return null;
  return satangText(tendered - cash);
}

// ─── ยอดที่ต้องรับ ───────────────────────────────────────────────────────────

/** บรรทัดที่ลูกค้าจ่ายวันนี้ในบิลผ่อน — บิลเก่าไม่ได้บันทึก (null) เดาแบบเดียวกับใบเสร็จ: อุปกรณ์จ่ายวันนี้ */
const paidToday = (l: CorrectionBillLine) => l.payToday ?? !l.device;

const orElse = (text: string, original: number | null) => {
  const v = parseMoney(text);
  return v == null || Number.isNaN(v) ? toSatang(original ?? 0) : v;
};

export interface BillTotals {
  /** ยอดที่ สด + โอน + บัตร + QR ต้องรวมกันได้พอดี */
  due: number;
  grandTotal: number;
  /** บิลผ่อน: ยอดรับวันขายไม่รวมงวดแรก (ดาวน์ + อุปกรณ์จ่ายวันนี้ − ส่วนลด) */
  today: number;
}

/** คิดจากส่วนที่เปลี่ยน บวกกับยอดเดิมของ backend — ช่องที่ยังพิมพ์ไม่เสร็จใช้ยอดเดิมไปก่อน */
export function totals(kind: BillKind, f: CorrectionBill, form: BillForm): BillTotals {
  const linesDelta = (only: (l: CorrectionBillLine) => boolean) => f.lines.filter(only).reduce(
    (sum, l) => sum + (orElse(form.prices[l.id] ?? '', l.sellPrice) - toSatang(l.sellPrice)) * l.quantity, 0);
  const discount = (parseOrZero(form.discount) ?? toSatang(f.discount)) - toSatang(f.discount);
  const shipping = (parseOrZero(form.shippingFee) ?? toSatang(f.shippingFee)) - toSatang(f.shippingFee);
  const down = orElse(form.down, f.down) - toSatang(f.down ?? 0);
  const monthly = orElse(form.monthly, f.monthly) - toSatang(f.monthly ?? 0);
  const amount = orElse(form.amount, f.amount) - toSatang(f.amount ?? 0);

  const grandTotal = toSatang(f.grandTotal) + (kind === 'COLLECTION' ? amount
    : linesDelta(() => true) - discount + shipping);
  const todayDelta = down + linesDelta(paidToday) - discount;
  const today = toSatang(f.down ?? 0) - toSatang(f.discount) + todayDelta
    + f.lines.filter(paidToday).reduce((sum, l) => sum + toSatang(l.sellPrice) * l.quantity, 0);
  const due = toSatang(f.due) + (kind === 'COLLECTION' ? amount
    // ค่าส่งของบิลผ่อนอยู่ในยอดผ่อน ไม่ใช่เงินที่รับวันนี้ — เหมือนตอนคิดเงิน
    : kind === 'INSTALLMENT' ? todayDelta + (f.firstInstallmentPaid ? monthly : 0)
      : linesDelta(() => true) - discount + shipping);
  return { due, grandTotal, today };
}

/** ช่องที่ว่าง = 0 ได้ · ผิดรูป = null */
function parseOrZero(text: string): number | null {
  const v = parseMoney(text);
  if (v == null) return 0;
  return Number.isNaN(v) ? null : v;
}

export function received(form: BillForm): number {
  return CHANNELS.reduce((sum, c) => sum + (parseOrZero(form[c.key]) ?? 0), 0);
}

// ─── อะไรเปลี่ยนบ้าง ────────────────────────────────────────────────────────

const moneyChanged = (text: string, original: number | null) => {
  const v = parseMoney(text);
  return v == null ? toSatang(original ?? 0) !== 0 : v !== toSatang(original ?? 0);
};
const monthsChanged = (f: CorrectionBill, form: BillForm) => form.months.trim() !== (f.months == null ? '' : String(f.months));

export function planChanged(f: CorrectionBill, form: BillForm): boolean {
  return moneyChanged(form.monthly, f.monthly) || monthsChanged(f, form);
}

/** ราคาอุปกรณ์ ส่วนลด ค่าส่ง หรือราคาเครื่อง */
export function pricesChanged(f: CorrectionBill, form: BillForm): boolean {
  return f.lines.some((l) => moneyChanged(form.prices[l.id] ?? '', l.sellPrice))
    || moneyChanged(form.discount, f.discount) || moneyChanged(form.shippingFee, f.shippingFee);
}

/** เลือกสัญญาอย่างเดียวไม่นับ — ถ้าบิลไม่เปลี่ยน ให้แก้ที่ระบบสินเชื่อ */
export function hasChanges(kind: BillKind, f: CorrectionBill, form: BillForm): boolean {
  if (CHANNELS.some((c) => moneyChanged(form[c.key], f[c.key])) || moneyChanged(form.tendered, f.tendered)) return true;
  if (kind === 'COLLECTION') return form.move != null || moneyChanged(form.amount, f.amount);
  if (pricesChanged(f, form)) return true;
  return kind === 'INSTALLMENT' && (moneyChanged(form.down, f.down) || planChanged(f, form));
}

const bahtOf = (text: string) => {
  const v = parseMoney(text);
  return v == null || Number.isNaN(v) ? 0 : v / 100;
};

/** สิ่งที่ส่งให้ backend — ช่องที่ไม่เปลี่ยน = null · ค่างวดกับจำนวนงวดไปด้วยกันเสมอ */
export function toEdit(kind: BillKind, f: CorrectionBill, form: BillForm): BillEdit {
  const changed = (text: string, original: number | null) => (moneyChanged(text, original) ? bahtOf(text) : null);
  const plan = kind === 'INSTALLMENT' && planChanged(f, form);
  const sale = kind !== 'COLLECTION';
  const lines = sale
    ? f.lines.filter((l) => moneyChanged(form.prices[l.id] ?? '', l.sellPrice))
      .map((l) => ({ id: l.id, sellPrice: bahtOf(form.prices[l.id] ?? '') }))
    : [];
  return {
    down: kind === 'INSTALLMENT' ? changed(form.down, f.down) : null,
    months: plan ? Number(form.months) : null,
    monthly: plan ? bahtOf(form.monthly) : null,
    amount: kind === 'COLLECTION' ? changed(form.amount, f.amount) : null,
    discount: sale ? changed(form.discount, f.discount) : null,
    shippingFee: sale ? changed(form.shippingFee, f.shippingFee) : null,
    lines: lines.length > 0 ? lines : null,
    cash: bahtOf(form.cash),
    transfer: bahtOf(form.transfer),
    card: bahtOf(form.card),
    qr: bahtOf(form.qr),
    tendered: parseMoney(form.tendered) == null ? null : bahtOf(form.tendered),
    contractId: form.contractChoice ?? null,
    toContractId: form.move?.id ?? null,
  };
}

/** ยอดที่ต้องรับขึ้นกับช่องพวกนี้เท่านั้น — ใช้จำยอดที่ backend คิดให้ จนกว่าช่องเหล่านี้จะเปลี่ยน */
export function dueKey(edit: BillEdit): string {
  return JSON.stringify([edit.down, edit.months, edit.monthly, edit.amount, edit.discount, edit.shippingFee, edit.lines]);
}

// ─── ตรวจทีละช่อง ───────────────────────────────────────────────────────────

export const MAX_MONTHS = 60;

/** ชื่อช่อง → เหตุที่ยังไปต่อไม่ได้ (ราคาแต่ละบรรทัดใช้ชื่อ `price:<id>`) */
export type FieldErrors = Record<string, string>;

export function fieldErrors(kind: BillKind, info: BillCorrectionInfo, form: BillForm): FieldErrors {
  const f = info.figures;
  const errors: FieldErrors = {};
  const money = (name: string, text: string, original: number | null, empty?: string) => {
    if (!moneyChanged(text, original)) return;   // ยอดเดิมของบิลเก่าไม่ต้องตรวจซ้ำ
    const v = parseMoney(text);
    if (v == null) {
      if (empty) errors[name] = empty;
    } else if (Number.isNaN(v)) errors[name] = MONEY_FORMAT_ERROR;
  };
  for (const c of CHANNELS) money(c.key, form[c.key], f[c.key]);

  if (kind === 'COLLECTION') {
    money('amount', form.amount, f.amount, 'กรอกยอดที่รับ');
    if (!errors.amount && moneyChanged(form.amount, f.amount) && parseMoney(form.amount) === 0) errors.amount = 'กรอกยอดที่รับ';
  } else {
    for (const l of f.lines) money(`price:${l.id}`, form.prices[l.id] ?? '', l.sellPrice, 'กรอกราคา');
    money('discount', form.discount, f.discount);
    money('shippingFee', form.shippingFee, f.shippingFee);
  }

  if (kind === 'INSTALLMENT') {
    money('down', form.down, f.down, 'กรอกเงินดาวน์');
    if (planChanged(f, form)) {
      const monthly = parseMoney(form.monthly);
      if (monthly == null || monthly === 0) errors.monthly = 'กรอกยอดต่องวด';
      else if (Number.isNaN(monthly)) errors.monthly = MONEY_FORMAT_ERROR;
      const problem = monthsProblem(info, form);
      if (problem) errors.months = problem;
    }
    const t = totals(kind, f, form);
    // M5: ดาวน์/ค่างวดไม่เปลี่ยนยอดรวมบิล — รับวันขายเกินยอดรวมไม่ได้
    if (!errors.down && (moneyChanged(form.down, f.down) || pricesChanged(f, form)) && t.today > t.grandTotal) {
      errors.down = `ยอดรับวันขาย ${satangText(t.today)} บาท เกินยอดรวมบิล ${satangText(t.grandTotal)} บาท ต้องแก้ราคาก่อน`;
    }
  }

  if (moneyChanged(form.tendered, f.tendered) || moneyChanged(form.cash, f.cash)) {
    const tendered = parseMoney(form.tendered);
    const cash = parseOrZero(form.cash);
    if (tendered != null && Number.isNaN(tendered)) errors.tendered = MONEY_FORMAT_ERROR;
    else if (tendered != null && cash != null && tendered < cash) errors.tendered = 'รับมาน้อยกว่าเงินสด';
  }
  const { contractChoice } = form;
  if (needsChoice(info) && contractChoice !== null && !info.contract!.others.some((c) => c.id === contractChoice)) {
    errors.contractChoice = 'เลือกก่อนว่าจะแก้สัญญาด้วยหรือไม่';
  }
  return errors;
}

function monthsProblem(info: BillCorrectionInfo, form: BillForm): string | null {
  const text = form.months.trim();
  const months = /^\d{1,3}$/.test(text) ? Number(text) : Number.NaN;
  if (!(months >= 1 && months <= MAX_MONTHS)) return `ใส่จำนวนงวด 1–${MAX_MONTHS}`;
  const paid = info.contract?.tied?.paidCount ?? 0;
  // M4: ต้องเหลืออย่างน้อย 1 งวด
  if (monthsChanged(info.figures, form) && paid > 0 && months <= paid) {
    return `จ่ายแล้ว ${paid} งวด ต้องเหลืออย่างน้อย 1 งวด ถ้าจะไม่เหลือ ให้ใช้ปิดยอด`;
  }
  return null;
}

/** บิลไม่ได้ผูกสัญญา แต่เจอสัญญาของเครื่องเดียวกัน — ADMIN ต้องเลือกเอง ระบบไม่เดา (B2) */
export const needsChoice = (info: BillCorrectionInfo) =>
  !info.contract?.tied && (info.contract?.others.length ?? 0) > 0;

/** บิลค่างวดที่ไม่ได้ผูกกับใบเสร็จในสัญญา — แก้ได้ แต่สัญญาไม่เปลี่ยนตาม (B3) */
export const contractStays = (kind: BillKind, info: BillCorrectionInfo) =>
  !info.contract?.tied && (kind === 'COLLECTION' || (info.contract?.noted.length ?? 0) > 0);

// ─── ยอดที่ต้องรับคิดจากอะไร ─────────────────────────────────────────────────

export interface DueTerm { label: string; satang: number }

/** ที่มาของยอดที่ต้องรับ · คิดแล้วไม่ตรงกับ backend = ไม่แสดง (บิลเก่าบางแบบ) */
export function dueTerms(kind: BillKind, f: CorrectionBill, form: BillForm, due: number): DueTerm[] | null {
  if (kind === 'COLLECTION') return null;
  const qtySum = (only: (l: CorrectionBillLine) => boolean) => f.lines.filter(only)
    .reduce((sum, l) => sum + orElse(form.prices[l.id] ?? '', l.sellPrice) * l.quantity, 0);
  const terms: DueTerm[] = kind === 'INSTALLMENT'
    ? [
      { label: 'ดาวน์', satang: orElse(form.down, f.down) },
      { label: 'งวดแรก', satang: f.firstInstallmentPaid ? orElse(form.monthly, f.monthly) : 0 },
      { label: 'อุปกรณ์', satang: qtySum(paidToday) },
      { label: 'ส่วนลด', satang: -(parseOrZero(form.discount) ?? toSatang(f.discount)) },
    ]
    : [
      { label: 'สินค้า', satang: qtySum(() => true) },
      { label: 'ส่วนลด', satang: -(parseOrZero(form.discount) ?? toSatang(f.discount)) },
      { label: 'ค่าส่ง', satang: parseOrZero(form.shippingFee) ?? toSatang(f.shippingFee) },
    ];
  terms.push(
    { label: 'เทิร์น', satang: -toSatang(f.tradeIn ?? 0) },
    { label: 'มัดจำ', satang: -toSatang(f.deposit ?? 0) },
    { label: 'เครดิตเปลี่ยนเครื่อง', satang: -toSatang(f.exchangeCredit ?? 0) },
  );
  const used = terms.filter((t) => t.satang !== 0);
  return used.length > 1 && used.reduce((sum, t) => sum + t.satang, 0) === due ? used : null;
}

// ─── เปิดจากระบบสินเชื่อ (D3) ─────────────────────────────────────────────────

/** ยอดใหม่ที่ระบบสินเชื่อแนบมากับลิงก์ */
export interface BillPrefill { down?: string; monthly?: string; months?: string }

/** อ่านจาก `?edit=1&down=…&monthly=…&months=…` · ไม่มี edit=1 = null · ค่าผิดรูปไม่ใช้ */
export function readPrefill(params: URLSearchParams): BillPrefill | null {
  if (params.get('edit') !== '1') return null;
  const money = (name: string) => {
    const v = parseMoney(params.get(name) ?? '');
    return v == null || Number.isNaN(v) ? undefined : String(v / 100);
  };
  const months = params.get('months') ?? '';
  return { down: money('down'), monthly: money('monthly'), months: /^[1-9]\d{0,2}$/.test(months) ? months : undefined };
}

export interface PrefillResult {
  form: BillForm;
  /** ช่องที่ถูกเติมด้วยยอดใหม่ */
  filled: string[];
  /** ช่องที่ยอดต่างกันแต่บิลนี้แก้ไม่ได้ */
  refused: { label: string; value: string; why: string }[];
}

export function applyPrefill(kind: BillKind, info: BillCorrectionInfo, form: BillForm, prefill: BillPrefill): PrefillResult {
  const result: PrefillResult = { form, filled: [], refused: [] };
  if (kind !== 'INSTALLMENT') return result;
  const put = (name: 'down' | 'monthly' | 'months', label: string, field: 'down' | 'plan') => {
    const value = prefill[name];
    if (value === undefined || value === form[name]) return;
    if (!info.can[field]) {
      result.refused.push({
        label, value: name === 'months' ? value : satangText(parseMoney(value) ?? 0), why: whyNot(info, field),
      });
      return;
    }
    result.form = { ...result.form, [name]: value };
    result.filled.push(label);
  };
  put('down', 'เงินดาวน์', 'down');
  put('monthly', 'ยอดต่องวด', 'plan');
  put('months', 'จำนวนงวด', 'plan');
  return result;
}

/** เหตุที่ช่องนี้แก้ไม่ได้ — ข้อความของ backend ก่อนเสมอ */
export function whyNot(info: BillCorrectionInfo, field: keyof BillCorrectionInfo['can']): string {
  const tied = info.contract?.tied;
  const fromContract = field === 'down' ? tied?.downBlocked : field === 'plan' ? tied?.planBlocked
    : field === 'amount' || field === 'contract' ? tied?.receiptBlocked : null;
  return info.why[field] ?? fromContract ?? 'แก้ไม่ได้ในบิลนี้';
}
