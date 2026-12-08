/**
 * ยอดที่ลูกค้าต้องจ่ายวันขาย เมื่อขายเครื่องที่จอง/วางมัดจำไว้ (FIX-214) — สูตรเดียวกับ backend (PosService.checkout)
 *
 * ฐาน: บิลสด/โอน/บัตร/QR/ผสม = ยอดบิล · บิลผ่อน = ยอดจ่ายวันนี้ (ดาวน์ + อุปกรณ์ − ส่วนลด)
 * หักเทิร์นก่อน แล้วหักมัดจำ · มัดจำมากกว่ายอดที่เหลือ = ห้ามปิดบิล (ต้องคืนส่วนเกินที่ใบมัดจำก่อน)
 */
export interface DepositDueInput {
  isInstallment: boolean;
  grandTotal: number;
  /** บิลผ่อน: ดาวน์ + อุปกรณ์จ่ายวันนี้ − ส่วนลด */
  payToday: number;
  tradeInValue: number;
  depositCredit: number;
}

export interface DepositDue {
  base: number;
  afterTradeIn: number;
  /** ยอดคงเหลือที่ต้องรับวันนี้ (ติดลบ = เครดิตเกิน) */
  due: number;
  depositOver: boolean;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function depositDue(input: DepositDueInput): DepositDue {
  const base = r2(input.isInstallment ? input.payToday : input.grandTotal);
  const afterTradeIn = r2(base - Math.max(0, input.tradeInValue || 0));
  const deposit = Math.max(0, input.depositCredit || 0);
  const due = r2(afterTradeIn - deposit);
  return { base, afterTradeIn, due, depositOver: deposit > 0 && due < 0 };
}

/** ยอดคงเหลือของใบมัดจำก่อนขาย = ราคาที่ตกลง − มัดจำที่ถืออยู่ */
export function depositRemaining(agreedPrice: number, balance: number): number {
  return Math.max(0, r2(agreedPrice - balance));
}

// ─── FIX-239: ลูกค้าผ่อน — "ราคาที่ตกลง" คือราคาเต็มของเครื่อง ไม่ใช่เงินดาวน์ ───────────────
// เคสจริง DP-20261204-79A2AC: เครื่อง 38,900 แต่กรอกราคาตกลง 12,900 (= ดาวน์) → ขายแล้วยอดขายหาย 26,000

export interface DepositPlanInput {
  down: number;
  months: number;
  monthly: number;
}

/** ราคาตกลงต่ำกว่าราคาเครื่องเกินสัดส่วนนี้ = น่าจะกรอกเงินดาวน์ผิดช่อง → ต้องติ๊กยืนยัน */
export const SUSPICIOUS_PRICE_RATIO = 0.8;

/** กติกาแผนผ่อนตอนจอง — ตรงกับ backend DeviceDepositService.validatePlan · null = ผ่าน */
export function depositPlanProblem(agreed: number, plan: DepositPlanInput | null, held: number): string | null {
  if (!plan) return null;
  if (!Number.isFinite(plan.down) || plan.down < 0) return 'ผ่อน: กรอกเงินดาวน์ที่ตกลง';
  if (!Number.isInteger(plan.months) || plan.months < 1 || plan.months > 60) return 'ผ่อน: จำนวนงวดต้องอยู่ระหว่าง 1-60 เดือน';
  if (!Number.isFinite(plan.monthly) || plan.monthly <= 0) return 'ผ่อน: กรอกค่างวดต่อเดือน';
  if (plan.down >= agreed) {
    return `ผ่อน: เงินดาวน์ต้องน้อยกว่าราคาเต็มของเครื่อง — ช่อง "ราคาเต็ม" คือราคาขายทั้งเครื่อง ไม่ใช่เงินดาวน์`;
  }
  if (held > plan.down) return `ผ่อน: มัดจำ (${held.toLocaleString('th-TH')}) เกินเงินดาวน์ที่ตกลง — มัดจำหักจากดาวน์วันขาย`;
  return null;
}

/** ราคาตกลงต่ำกว่าราคาเครื่องเท่าไหร่ · null = ไม่ต่ำกว่า/ไม่รู้ราคาเครื่อง */
export function agreedPriceCheck(agreed: number, listPrice: number | null | undefined):
  { below: number; suspicious: boolean } | null {
  if (listPrice == null || !(listPrice > 0) || !Number.isFinite(agreed) || agreed >= listPrice) return null;
  return { below: r2(listPrice - agreed), suspicious: agreed < listPrice * SUSPICIOUS_PRICE_RATIO };
}

/** เลขใบจองในข้อความ error ของ POS ตอนสแกนเครื่องที่ถูกจอง ("ใบ DP-yyyyMMdd-XXXXXX") */
export function reservationNoFromError(message: string): string | null {
  return message.match(/DP-\d{8}-[A-Z0-9]{6}/)?.[0] ?? null;
}

/** ใบจองแบบผ่อน → ค่าที่ POS เติมให้ (ดาวน์/งวด/ค่างวด) · null = ซื้อสด */
export function installmentPresetFromDeposit(d: {
  installmentDown: number | null; installmentMonths: number | null; installmentMonthly: number | null;
}): DepositPlanInput | null {
  if (d.installmentMonths == null || d.installmentDown == null || d.installmentMonthly == null) return null;
  return { down: d.installmentDown, months: d.installmentMonths, monthly: d.installmentMonthly };
}

// ─── FIX-240: ลูกค้ากลับมารับเครื่อง → จ่ายส่วนที่เหลือเป็นสด/โอน แล้วปิดบิลได้เลย ────────────

export interface InstallmentTenderInput {
  /** ยอดที่ลูกค้าต้องจ่ายวันนี้ของบิลผ่อน หลังหักเทิร์นแล้ว (≥ 0) */
  customerPays: number;
  /** มัดจำ/จอง + เครดิตเปลี่ยนเครื่อง ที่ลูกค้าจ่ายไว้ก่อน */
  prepaidCredit: number;
  /** ยอดที่พนักงานกรอกว่าเป็นเงินโอน · ที่เหลือ = เงินสด */
  transfer: number;
}

export interface InstallmentTender {
  /** เงินที่ต้องรับจริงวันนี้ = ยอดวันนี้ − ที่จ่ายไว้แล้ว */
  net: number;
  transfer: number;
  cash: number;
  /** ที่จ่ายไว้แล้วมากกว่ายอดวันนี้ → ปิดบิลไม่ได้ (ต้องเพิ่มดาวน์ หรือคืนส่วนเกินที่ใบมัดจำก่อน) */
  creditOver: boolean;
}

/**
 * แยกเงินสด/เงินโอนของบิลผ่อน — สูตรเดียวกับที่ POS ส่งเข้า checkout และ backend บันทึก (PosService.checkout)
 * กล่องผ่อนเคยแยกจากยอดก่อนหักมัดจำ → บอกพนักงานให้รับเงินเกินมัดจำที่ลูกค้าจ่ายไว้
 */
export function installmentTender(input: InstallmentTenderInput): InstallmentTender {
  const pays = Math.max(0, r2(input.customerPays || 0));
  const prepaid = Math.max(0, r2(input.prepaidCredit || 0));
  const net = Math.max(0, r2(pays - prepaid));
  const transfer = Math.min(Math.max(0, r2(input.transfer || 0)), net);
  return { net, transfer, cash: r2(net - transfer), creditOver: prepaid > pays };
}

/**
 * วิธีจ่ายของบิลตอนเปิดใบจอง/มัดจำใน POS — ใบผ่อน = บิลผ่อน · ใบซื้อสด ห้ามค้างเป็นบิลผ่อนจากบิลก่อนหน้า
 * (ค้างแล้วดาวน์ = 0 → POS บอก "มัดจำมากกว่ายอดที่ต้องชำระ" ปิดบิลไม่ได้) · สด/โอน/ผสมที่เลือกไว้แล้วคงเดิม
 */
export function paymentMethodForDeposit<M extends string>(current: M, hasPlan: boolean): M | 'INSTALLMENT' | 'CASH' {
  if (hasPlan) return 'INSTALLMENT';
  return current === 'INSTALLMENT' ? 'CASH' : current;
}

/** ตอนจอง/มัดจำใหม่ต้องเลือกเองว่าซื้อสดหรือผ่อน (ไม่มีค่าเริ่มต้น) · null = ยังไม่เลือก */
export function saleTypeProblem(on: boolean | null): string | null {
  return on == null ? 'เลือกว่าลูกค้าจะซื้อสด/โอน หรือผ่อน' : null;
}

// ─── FIX-241: "รับเงินเพิ่ม" คิดยอดคงเหลือให้เอง ─────────────────────────────────────────────
// เคสจริง DP-20261204-79A2AC: ดาวน์ 12,900 จ่ายแล้ว 1,000 → ช่องยอดว่าง พนักงานต้องคิด 11,900 แล้วพิมพ์เอง

export interface DepositTopUp {
  installment: boolean;
  /** ฐานที่ลูกค้าต้องจ่ายก่อนรับเครื่อง — ผ่อน = เงินดาวน์ที่ตกลง · สด = ราคาเต็ม */
  base: number;
  /** มัดจำที่ร้านถืออยู่ */
  paid: number;
  /** คงเหลือที่รับได้อีก (= ยอดที่เติมให้ในช่อง) */
  due: number;
  /** หลังรับครั้งนี้ ลูกค้าเหลือจ่ายวันรับเครื่องเท่าไหร่ */
  after: number;
  problem: string | null;
}

/** ยอดคงเหลือ/กติกาของการรับมัดจำเพิ่ม — เพดานเดียวกับ backend (DeviceDeposit.depositCap) */
export function depositTopUp(d: {
  agreedPrice: number; balance: number; dueAtSale: number; installmentDown: number | null; installmentMonths: number | null;
}, amount: number): DepositTopUp {
  const installment = d.installmentMonths != null;
  const base = r2(installment ? (d.installmentDown ?? 0) : d.agreedPrice);
  const paid = r2(d.balance);
  const due = Math.max(0, r2(d.dueAtSale));
  const valid = Number.isFinite(amount) && amount > 0;
  const problem = due <= 0 ? (installment ? 'ลูกค้าจ่ายเงินดาวน์ครบแล้ว — ไม่มียอดให้รับเพิ่ม' : 'ลูกค้าจ่ายครบแล้ว — ไม่มียอดให้รับเพิ่ม')
    : !valid ? 'กรอกยอดรับเพิ่ม'
    : amount > due ? (installment ? `เกินเงินดาวน์ที่ตกลง (รับได้อีกไม่เกิน ${due.toLocaleString('th-TH')})` : `เกินยอดคงเหลือ (รับได้อีกไม่เกิน ${due.toLocaleString('th-TH')})`)
    : null;
  return { installment, base, paid, due, after: valid ? Math.max(0, r2(due - amount)) : due, problem };
}
