import { describe, expect, it } from 'vitest';
import {
  applyPrefill, billKind, changeText, contractStays, dueKey, dueTerms, fieldErrors, hasChanges, initialForm, needsChoice,
  payAllBy, readPrefill, received, toEdit, totals, whyNot, withCash, type BillForm,
} from '../billCorrection';
import { parseMoney, satangText, signedText } from '../money';
import {
  cashBill, cashInfo, collectionBill, collectionInfo, correctionInfo, installmentBill, linkedContract, testOrder,
} from '@/test/correctionFixtures';

const edit = (form: BillForm, over: Partial<BillForm>): BillForm => ({ ...form, ...over });

describe('ตัวเลขในช่อง', () => {
  it('ไม่ปัดเศษให้ และไม่รับค่าผิดรูป', () => {
    expect(parseMoney('2,690.50')).toBe(269050);
    expect(parseMoney('')).toBeNull();
    expect(parseMoney('12.')).toBe(1200);   // กำลังพิมพ์ทศนิยม
    for (const bad of ['-1', '1.234', 'abc', '1e3', '.5']) expect(parseMoney(bad)).toBeNaN();
    expect(satangText(269050)).toBe('2,690.50');
    expect(signedText(-200000)).toBe('−2,000.00');
    expect(signedText(0)).toBe('0.00');
  });

  it('สตางค์บวกกันไม่เพี้ยน', () => {
    const form = edit(initialForm(cashBill()), { cash: '0.1', transfer: '0.2' });
    expect(received(form)).toBe(30);
  });
});

describe('ยอดที่ต้องรับ', () => {
  it('บิลขาย: ราคา ส่วนลด และค่าส่งเปลี่ยนยอดที่ต้องรับ', () => {
    const f = cashBill();
    const t = totals('SALE', f, edit(initialForm(f), { prices: { 'line-1': '2990' }, discount: '100', shippingFee: '50' }));
    expect(t.due).toBe(294000);
    expect(t.grandTotal).toBe(294000);
  });

  it('คิดตามจำนวนชิ้น', () => {
    const f = cashBill({ lines: [{ ...cashBill().lines[0], quantity: 3, sellPrice: 100 }], grandTotal: 300, due: 300 });
    expect(totals('SALE', f, edit(initialForm(f), { prices: { 'line-1': '120.50' } })).due).toBe(36150);
  });

  it('บิลผ่อน: ดาวน์และอุปกรณ์จ่ายวันนี้เปลี่ยนยอดที่ต้องรับ · ยอดรวมบิลไม่เปลี่ยนตามดาวน์ (M5)', () => {
    const f = installmentBill();
    const t = totals('INSTALLMENT', f, edit(initialForm(f), { down: '3990' }));
    expect(t).toEqual({ due: 448000, grandTotal: 2639000, today: 448000 });
    const priced = totals('INSTALLMENT', f, edit(initialForm(f), { prices: { 'line-phone': '25900', 'line-case': '490' } }));
    expect(priced.due).toBe(338000);
  });

  it('ค่างวดเปลี่ยนยอดที่ต้องรับเฉพาะบิลที่จ่ายงวดแรกพร้อมดาวน์ (M3)', () => {
    const plain = installmentBill();
    expect(totals('INSTALLMENT', plain, edit(initialForm(plain), { monthly: '1990' })).due).toBe(348000);
    const withFirst = installmentBill({ firstInstallmentPaid: true, cash: 5370, due: 5370 });
    expect(totals('INSTALLMENT', withFirst, edit(initialForm(withFirst), { monthly: '1990' })).due).toBe(547000);
  });

  it('ค่าส่งของบิลผ่อนไม่ใช่เงินที่รับวันนี้', () => {
    const f = installmentBill();
    const t = totals('INSTALLMENT', f, edit(initialForm(f), { shippingFee: '80' }));
    expect(t.due).toBe(348000);
    expect(t.grandTotal).toBe(2647000);
  });

  it('บิลค่างวด: ยอดที่รับ = ยอดที่ต้องรับ', () => {
    const f = collectionBill();
    expect(totals('COLLECTION', f, edit(initialForm(f), { amount: '1690' })).due).toBe(169000);
  });

  it('เทิร์นและมัดจำที่หักไปแล้วยังหักเท่าเดิม', () => {
    const f = installmentBill({ tradeIn: 1000, deposit: 500, due: 1980, cash: 1980 });
    const form = edit(initialForm(f), { down: '3090' });
    const { due } = totals('INSTALLMENT', f, form);
    expect(due).toBe(208000);
    expect(dueTerms('INSTALLMENT', f, form, due)?.map((t) => `${t.label} ${t.satang / 100}`))
      .toEqual(['ดาวน์ 3090', 'อุปกรณ์ 590', 'ส่วนลด -100', 'เทิร์น -1000', 'มัดจำ -500']);
  });

  it('คิดที่มาไม่ตรงกับ backend = ไม่แสดงที่มา', () => {
    const f = cashBill({ due: 2878.3 });   // บิลที่มี VAT
    expect(dueTerms('SALE', f, initialForm(f), 287830)).toBeNull();
  });
});

describe('เงินสด เงินที่รับมา และเงินทอน (M2)', () => {
  const start = initialForm(cashBill({ tendered: 3000, change: 310 }));

  it('เงินสดลดลง เงินทอนคิดใหม่', () => {
    const form = withCash(start, '690');
    expect(form.tendered).toBe('3000');
    expect(changeText(form)).toBe('2,310.00');
  });

  it('รับมาน้อยกว่าเงินสดใหม่ = ล้างช่อง แล้วกลับมาเมื่อพอ', () => {
    const more = withCash(start, '3500');
    expect(more.tendered).toBe('');
    expect(changeText(more)).toBeNull();
    expect(withCash(more, '2900').tendered).toBe('3000');
  });

  it('โอนทั้งหมด = ไม่มีเงินที่รับมา', () => {
    const form = payAllBy(start, 'transfer', 269000);
    expect([form.cash, form.transfer, form.tendered]).toEqual(['', '2690', '']);
    expect(toEdit('SALE', cashBill({ tendered: 3000 }), form)).toMatchObject({ cash: 0, transfer: 2690, tendered: null });
  });
});

describe('สิ่งที่ส่งให้ backend', () => {
  it('ช่องที่ไม่เปลี่ยนเป็น null แต่ช่องทางเงินส่งเสมอ', () => {
    const f = installmentBill();
    const form = edit(initialForm(f), { cash: '1480', transfer: '2000' });
    expect(hasChanges('INSTALLMENT', f, form)).toBe(true);
    expect(toEdit('INSTALLMENT', f, form)).toEqual({
      down: null, months: null, monthly: null, amount: null, discount: null, shippingFee: null, lines: null,
      cash: 1480, transfer: 2000, card: 0, qr: 0, tendered: null, contractId: null, toContractId: null,
    });
  });

  it('ค่างวดกับจำนวนงวดส่งคู่กัน และส่งเฉพาะบรรทัดที่เปลี่ยนราคา', () => {
    const f = installmentBill();
    const sent = toEdit('INSTALLMENT', f, edit(initialForm(f), {
      monthly: '1990', prices: { 'line-phone': '25900', 'line-case': '490' }, contractChoice: 'contract-9',
    }));
    expect(sent).toMatchObject({
      months: 12, monthly: 1990, lines: [{ id: 'line-case', sellPrice: 490 }], contractId: 'contract-9',
    });
  });

  it('ยังไม่ได้แก้อะไร / เลือกสัญญาอย่างเดียว ไม่นับว่าแก้บิล', () => {
    const f = installmentBill();
    expect(hasChanges('INSTALLMENT', f, initialForm(f))).toBe(false);
    expect(hasChanges('INSTALLMENT', f, edit(initialForm(f), { contractChoice: 'contract-1', note: 'x' }))).toBe(false);
    expect(hasChanges('INSTALLMENT', f, edit(initialForm(f), { down: '2990.00' }))).toBe(false);
  });

  it('ย้ายสัญญานับเป็นการแก้ แม้ยอดเท่าเดิม', () => {
    const f = collectionBill();
    const move = { id: 'contract-2' } as BillForm['move'];
    expect(hasChanges('COLLECTION', f, edit(initialForm(f), { move }))).toBe(true);
    expect(toEdit('COLLECTION', f, edit(initialForm(f), { move }))).toMatchObject({ amount: null, toContractId: 'contract-2' });
  });

  it('จำยอดที่ backend คิดไว้ได้จนกว่าช่องที่มีผลจะเปลี่ยน', () => {
    const f = cashBill();
    const base = toEdit('SALE', f, edit(initialForm(f), { discount: '50' }));
    const split = toEdit('SALE', f, edit(initialForm(f), { discount: '50', cash: '1', transfer: '2' }));
    expect(dueKey(split)).toBe(dueKey(base));
    expect(dueKey(toEdit('SALE', f, edit(initialForm(f), { discount: '51' })))).not.toBe(dueKey(base));
  });
});

describe('ตรวจทีละช่อง', () => {
  const errorsOf = (over: Partial<BillForm>, info = correctionInfo()) => fieldErrors('INSTALLMENT', info, edit(initialForm(info.figures), over));

  it('บอกที่ช่องที่ผิด', () => {
    expect(errorsOf({})).toEqual({});
    expect(errorsOf({ down: '' }).down).toBe('กรอกเงินดาวน์');
    expect(errorsOf({ cash: '1.234' }).cash).toContain('ทศนิยมไม่เกิน 2');
    expect(errorsOf({ monthly: '0' }).monthly).toBe('กรอกยอดต่องวด');
    expect(errorsOf({ months: '61' }).months).toBe('ใส่จำนวนงวด 1–60');
    expect(errorsOf({ tendered: '100' }).tendered).toBe('รับมาน้อยกว่าเงินสด');
    expect(errorsOf({ prices: { 'line-phone': '25900', 'line-case': '' } })['price:line-case']).toBe('กรอกราคา');
  });

  it('จำนวนงวดต้องมากกว่างวดที่จ่ายแล้ว (M4)', () => {
    expect(errorsOf({ months: '3' }).months).toContain('จ่ายแล้ว 3 งวด');
    expect(errorsOf({ months: '4' }).months).toBeUndefined();
  });

  it('รับวันขายเกินยอดรวมบิล = ต้องแก้ราคาก่อน (M5)', () => {
    expect(errorsOf({ down: '26000' }).down).toContain('ต้องแก้ราคาก่อน');
    expect(errorsOf({ down: '25900' }).down).toBeUndefined();
  });

  it('บิลเก่าที่ข้อมูลเดิมไม่ครบ ไม่ถูกบังคับกรอกช่องที่ไม่ได้แก้', () => {
    const info = correctionInfo({ figures: installmentBill({ monthly: null, months: null }) });
    expect(fieldErrors('INSTALLMENT', info, edit(initialForm(info.figures), { cash: '1480', transfer: '2000' }))).toEqual({});
  });
});

describe('สัญญาของบิล', () => {
  it('ไม่ผูกแต่มีสัญญาเครื่องเดียวกัน = ต้องเลือกเอง (B2)', () => {
    const info = correctionInfo({ contract: { role: null, receipt: null, tied: null, noted: [], others: [linkedContract()] } });
    expect(needsChoice(info)).toBe(true);
    const form = initialForm(info.figures);
    expect(fieldErrors('INSTALLMENT', info, form).contractChoice).toContain('เลือกก่อน');
    expect(fieldErrors('INSTALLMENT', info, edit(form, { contractChoice: null })).contractChoice).toBeUndefined();
    expect(needsChoice(correctionInfo())).toBe(false);
  });

  it('บิลค่างวดที่ไม่ผูกกับใบเสร็จ = สัญญาไม่เปลี่ยนตาม (B3)', () => {
    expect(contractStays('COLLECTION', collectionInfo())).toBe(false);
    expect(contractStays('COLLECTION', collectionInfo({ contract: null }))).toBe(true);
    expect(contractStays('SALE', cashInfo())).toBe(false);
  });

  it('เหตุที่แก้ไม่ได้ใช้ข้อความของระบบก่อน', () => {
    const info = correctionInfo({
      can: { ...correctionInfo().can, plan: false },
      contract: { ...correctionInfo().contract!, tied: linkedContract({ planBlocked: 'สัญญาปิดแล้ว' }) },
    });
    expect(whyNot(info, 'devicePrice')).toBe('บิลนี้มีสัญญา แก้ราคาเครื่องไม่ได้');
    expect(whyNot(info, 'plan')).toBe('สัญญาปิดแล้ว');
    expect(whyNot(info, 'amount')).toBe('แก้ไม่ได้ในบิลนี้');
  });

  it('ชนิดของบิล', () => {
    expect(billKind(testOrder(), installmentBill())).toBe('INSTALLMENT');
    expect(billKind(testOrder({ paymentMethod: 'CASH' }), cashBill())).toBe('SALE');
    expect(billKind(testOrder({ paymentMethod: 'CASH' }), collectionBill())).toBe('COLLECTION');
  });
});

describe('ยอดที่ระบบสินเชื่อแนบมากับลิงก์ (D3)', () => {
  const read = (q: string) => readPrefill(new URLSearchParams(q));

  it('อ่านเฉพาะค่าที่ถูกรูป', () => {
    expect(read('down=2990')).toBeNull();
    expect(read('edit=1')).toEqual({ down: undefined, monthly: undefined, months: undefined });
    expect(read('edit=1&down=3190.50&monthly=1890.00&months=12')).toEqual({ down: '3190.5', monthly: '1890', months: '12' });
    expect(read('edit=1&down=-5&monthly=abc&months=0')).toEqual({ down: undefined, monthly: undefined, months: undefined });
  });

  it('เติมช่องที่ต่าง แล้วรอให้ใส่สด/โอน', () => {
    const info = correctionInfo();
    const form = initialForm(info.figures);
    const r = applyPrefill('INSTALLMENT', info, form, { down: '3990', monthly: '1890', months: '12' });
    expect(r.filled).toEqual(['เงินดาวน์']);
    expect(r.form.down).toBe('3990');
    expect(totals('INSTALLMENT', info.figures, r.form).due - received(r.form)).toBe(100000);
  });

  it('ช่องที่บิลนี้แก้ไม่ได้ บอกเหตุผลแทนการเติม', () => {
    const info = correctionInfo({ can: { ...correctionInfo().can, down: false }, why: { down: 'ไฟแนนซ์โอนเงินแล้ว' } });
    const r = applyPrefill('INSTALLMENT', info, initialForm(info.figures), { down: '3990' });
    expect(r.filled).toEqual([]);
    expect(r.refused).toEqual([{ label: 'เงินดาวน์', value: '3,990.00', why: 'ไฟแนนซ์โอนเงินแล้ว' }]);
  });
});
