import { describe, expect, it } from 'vitest';
import type { PosInstallmentPlan } from '../installmentPlanPick';
import { depositOffPlan, matchesPlan, planLockProblem, repriced } from '../planLock';

const plans: PosInstallmentPlan[] = [
  { label: null, down: 3000, promo: null, terms: [{ months: 10, monthly: 2190, down: null }, { months: 24, monthly: 1090.5, down: 5000 }] },
  { label: 'ดาวน์ 0', down: 0, promo: null, terms: [{ months: 12, monthly: 2490, down: null }] },
];
const phone = { serialized: true, payToday: false, sellPrice: 19900, posPrice: 19900, installmentPlans: plans };
const film = { serialized: false, payToday: true, sellPrice: 250 };
const plan = { down: 3000, months: 10, monthly: 2190 };

describe('ล็อกแผนผ่อนที่ POS', () => {
  it('รับเฉพาะยอดที่ตรงแผนทั้งสามตัว', () => {
    expect(matchesPlan(plans, plan)).toBe(true);
    expect(matchesPlan(plans, { down: 5000, months: 24, monthly: 1090.5 })).toBe(true);
    for (const off of [{ down: 2999.99 }, { months: 12 }, { monthly: 2189 }, { down: 5000 }]) expect(matchesPlan(plans, { ...plan, ...off })).toBe(false);
  });
  it('บอกเหตุผลที่ปิดบิลไม่ได้', () => {
    expect(planLockProblem([phone, film], plan)).toBeNull();
    expect(planLockProblem([phone], { ...plan, down: 1000 })).toContain('เลือกแผนผ่อน');
    expect(planLockProblem([{ ...phone, installmentPlans: [] }], plan)).toContain('ยังไม่มีแผนผ่อน');
    expect(planLockProblem([{ ...phone, sellPrice: 18900 }], plan)).toContain('ราคาเครื่องไม่ตรง');
    expect(planLockProblem([{ ...phone, posPrice: undefined }], plan)).toContain('สแกนใหม่');
    for (const cart of [[film], [phone, phone], [phone, { ...film, payToday: false }], [{ ...phone, serialized: false }]]) {
      expect(planLockProblem(cart, plan)).toContain('1 เครื่อง');
    }
  });
  it('ใบมัดจำต้องตรงแผนของเครื่องและราคาใน Stock เพราะพนักงานเป็นคนพิมพ์ยอดในใบ', () => {
    const held = { ...phone, serialItemId: 's1', labelPrice: 19900 };
    const deposit = { serialItemId: 's1', agreedPrice: 19900, installmentDown: 3000, installmentMonths: 10, installmentMonthly: 2190 };
    expect(depositOffPlan([held, { ...film, labelPrice: 250 }], deposit)).toBe(false);
    for (const off of [{ installmentDown: 1000 }, { installmentMonths: 12 }, { installmentMonthly: 2189.99 }, { agreedPrice: 18900 }]) {
      expect(depositOffPlan([held], { ...deposit, ...off })).toBe(true);
    }
    expect(depositOffPlan([{ ...held, installmentPlans: null }], deposit)).toBe(true);
    const cashDeposit = { ...deposit, installmentDown: null, installmentMonths: null, installmentMonthly: null };
    expect(depositOffPlan([held], cashDeposit)).toBe(false);   // ใบซื้อสด → เลือกแผนของเครื่องเองได้
    expect(depositOffPlan([held], { ...cashDeposit, agreedPrice: 18900 })).toBe(true);
    expect(depositOffPlan([{ ...held, serialItemId: 's2' }], { ...deposit, agreedPrice: 1 })).toBe(false);   // เครื่องของใบไม่อยู่ในตะกร้า มีข้อความเดิมบอกแล้ว
  });
  it('หาเครื่องที่ราคาถูกแก้ ไม่ยุ่งกับของที่จ่ายวันนี้', () => {
    const cheap = { ...phone, sellPrice: 1 };
    expect(repriced([phone, cheap, { ...cheap, payToday: true }, { ...cheap, posPrice: undefined }])).toEqual([cheap]);
  });
});
