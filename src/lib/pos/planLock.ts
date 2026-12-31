import { installmentPresetFromDeposit } from './deposit';
import { pickInstallmentDefaults, type PosInstallmentPlan } from './installmentPlanPick';
import { toSatang } from './tender';

/** ล็อกแผนผ่อนที่ POS (FIX-251, S8) — พนักงานเลือกได้เฉพาะแผนที่ร้านตั้ง · backend ตรวจซ้ำตอนปิดบิล */

interface LockLine {
  serialized: boolean; payToday: boolean; sellPrice: number;
  /** ราคาที่ระบบให้มาตอนใส่ตะกร้า · ไม่มี = ร่างบิลที่เก็บไว้ก่อนมีการล็อก */
  posPrice?: number;
  installmentPlans?: PosInstallmentPlan[] | null;
}
export interface PlanFigures { down: number; months: number; monthly: number }

const same = (a: number, b: number) => toSatang(a) === toSatang(b);

/** ยอดบนจอตรงกับแผนใดแผนหนึ่งของเครื่องไหม */
export function matchesPlan(plans: PosInstallmentPlan[], f: PlanFigures): boolean {
  return plans.some((_, i) => {
    const d = pickInstallmentDefaults(plans, i, f.months);
    return d !== null && same(d.down, f.down) && same(d.monthly, f.monthly);
  });
}

/** บรรทัดที่ราคาถูกแก้ไปจากที่ระบบให้มา — ต้องตั้งกลับก่อนออกบิลผ่อน */
export const repriced = <T extends LockLine>(cart: T[]): T[] =>
  cart.filter((l) => !l.payToday && l.posPrice !== undefined && !same(l.sellPrice, l.posPrice));

/** ข้อความเดียวกับที่ backend ปฏิเสธตอนปิดบิล */
export const DEPOSIT_OFF_PLAN = 'ยอดในใบมัดจำไม่ตรงกับแผนของเครื่องใน Stock ให้ ADMIN ออกบิลนี้';

/**
 * ยอดในใบมัดจำพนักงานเป็นคนพิมพ์ จึงต้องตรงกับราคาและแผนของเครื่องใน Stock ด้วย ไม่งั้นใช้ใบมัดจำอ้อมการล็อกได้
 * ใบที่ไม่ได้ตกลงผ่อนไว้ = เทียบแค่ราคา แล้วเลือกแผนของเครื่องตามปกติ
 */
export function depositOffPlan(
  cart: (LockLine & { serialItemId?: string; labelPrice: number })[],
  deposit: { serialItemId: string | null; agreedPrice: number } & Parameters<typeof installmentPresetFromDeposit>[0],
): boolean {
  const device = cart.find((l) => !l.payToday && l.serialItemId !== undefined && l.serialItemId === deposit.serialItemId);
  if (!device) return false;
  const terms = installmentPresetFromDeposit(deposit);
  return !same(deposit.agreedPrice, device.labelPrice) || (terms !== null && !matchesPlan(device.installmentPlans ?? [], terms));
}

/** เหตุผลที่ยังปิดบิลผ่อนไม่ได้เพราะแผนถูกล็อก · null = ผ่าน */
export function planLockProblem(cart: LockLine[], f: PlanFigures): string | null {
  const financed = cart.filter((l) => !l.payToday);
  if (financed.length !== 1 || !financed[0].serialized) return 'บิลผ่อนต้องมีเครื่องที่ผ่อน 1 เครื่อง ถ้าต้องการแบบอื่นให้ ADMIN ทำรายการให้';
  const [device] = financed;
  if (!device.installmentPlans?.length) return 'เครื่องนี้ยังไม่มีแผนผ่อน ต้องให้ ADMIN ตั้งแผนหรือทำรายการให้';
  if (device.posPrice === undefined || !same(device.sellPrice, device.posPrice)) return 'ราคาเครื่องไม่ตรงกับราคาในระบบ เอาเครื่องออกแล้วสแกนใหม่';
  if (!matchesPlan(device.installmentPlans, f)) return 'เลือกแผนผ่อนของเครื่องนี้ก่อน ถ้าลูกค้าขอยอดอื่นต้องให้ ADMIN ทำรายการให้';
  return null;
}
