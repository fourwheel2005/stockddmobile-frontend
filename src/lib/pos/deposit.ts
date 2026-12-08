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
