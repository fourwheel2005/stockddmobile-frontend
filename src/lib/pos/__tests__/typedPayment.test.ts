import { describe, expect, it } from 'vitest';
import { typedPaymentProblem } from '@/lib/pos/installmentCollection';

const none = { asked: true, searching: false, unavailable: false, payable: [] as string[] };

describe('กรอกยอดค่างวดเอง', () => {
  it('ค้นแล้วไม่มีสัญญา กรอกเองได้', () => {
    expect(typedPaymentProblem(none)).toBeNull();
  });
  it('มีสัญญาที่ยังรับเงินได้ ต้องเลือกสัญญา', () => {
    expect(typedPaymentProblem({ ...none, payable: ['INV-1'] })).toContain('INV-1');
  });
  it('ยังไม่ค้น กำลังค้น หรือค้นไม่ได้ ยังกรอกเองไม่ได้', () => {
    expect(typedPaymentProblem({ ...none, asked: false })).toContain('ก่อน');
    expect(typedPaymentProblem({ ...none, searching: true })).toContain('กำลังค้น');
    expect(typedPaymentProblem({ ...none, unavailable: true })).toContain('ไม่สำเร็จ');
  });
});
