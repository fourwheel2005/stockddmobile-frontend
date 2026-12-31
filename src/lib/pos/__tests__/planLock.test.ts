import { describe, expect, it } from 'vitest';
import type { PosInstallmentPlan } from '../installmentPlanPick';
import { matchesPlan, planLockProblem, plansOfDeposit, repriced } from '../planLock';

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
    const held = { ...phone, labelPrice: 19900 };
    const deposit = { agreedPrice: 19900, installmentDown: 3000, installmentMonths: 10, installmentMonthly: 2190 };
    const agreed = [{ label: null, down: 3000, promo: null, terms: [{ months: 10, monthly: 2190, down: null }] }];
    expect(plansOfDeposit(held, deposit)).toEqual(agreed);   // ลูกค้าตกลงแผนนี้แล้ว → เหลือแผนเดียว
    for (const off of [{ installmentDown: 1000 }, { installmentMonths: 12 }, { installmentMonthly: 2189.99 }, { agreedPrice: 18900 }]) {
      expect(plansOfDeposit(held, { ...deposit, ...off })).toBeNull();
    }
    expect(plansOfDeposit({ ...held, installmentPlans: null }, deposit)).toBeNull();
    const cashDeposit = { ...deposit, installmentDown: null, installmentMonths: null, installmentMonthly: null };
    expect(plansOfDeposit(held, cashDeposit)).toEqual(plans);   // ใบซื้อสด → เลือกแผนของเครื่องเองได้
    expect(plansOfDeposit(held, { ...cashDeposit, agreedPrice: 18900 })).toBeNull();
  });
  it('มีโปร: ใบมัดจำเทียบกับราคาและแผนของโปรที่ backend บอก', () => {
    const held = { ...phone, labelPrice: 19900, stockOffer: { price: 17900, plans: [{ ...plans[1], down: 990 }] } };
    const promo = { agreedPrice: 17900, installmentDown: 990, installmentMonths: 12, installmentMonthly: 2490 };
    expect(plansOfDeposit(held, promo)).toHaveLength(1);
    expect(plansOfDeposit(held, { agreedPrice: 19900, installmentDown: 3000, installmentMonths: 10, installmentMonthly: 2190 })).toBeNull();
  });
  it('หาเครื่องที่ราคาถูกแก้ ไม่ยุ่งกับของที่จ่ายวันนี้', () => {
    const cheap = { ...phone, sellPrice: 1 };
    expect(repriced([phone, cheap, { ...cheap, payToday: true }, { ...cheap, posPrice: undefined }])).toEqual([cheap]);
  });
});
