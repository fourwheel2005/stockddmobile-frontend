import { describe, it, expect } from 'vitest';
import { buildDDMobileReceipt, type ReceiptData } from '../ddmobileReceipt';
import { encodeCp874 } from '../cp874';

function makeReceipt(overrides: Partial<ReceiptData> = {}): ReceiptData {
  return {
    shop: {
      name: 'DDMobile',
      address: '123 ถ.สุขุมวิท กรุงเทพ',
      phone: '02-123-4567',
      taxId: '0-1234-56789-01-2',
      website: 'www.ddmobile.in.th',
    },
    billNo: 'INV-20260603-A1B2C3D4',
    issuedAt: '2026-06-03T14:32:00Z',
    cashier: 'admin',
    customerName: 'นายสมชาย',
    customerPhoneMasked: '081-XXX-XX67',
    orderChannel: 'WALK_IN',
    items: [
      { seq: 1, sku: 'IP15-256', productName: 'iPhone 15 Pro 256GB', imei: '356789012345678', quantity: 1, sellPrice: 39900, lineTotal: 39900 },
    ],
    subtotal: 39900,
    discountAmount: 0,
    vatAmount: 0,
    shippingFee: 0,
    grandTotal: 39900,
    paidAmount: 39900,
    changeAmount: 0,
    paymentMethod: 'CASH',
    footerMessage: 'ขอบคุณที่ใช้บริการ',
    ...overrides,
  };
}

function containsSequence(bytes: Uint8Array, sequence: number[]): boolean {
  const values = Array.from(bytes);
  return values.some((_, index) =>
    sequence.every((value, offset) => values[index + offset] === value));
}

describe('buildDDMobileReceipt', () => {
  it('includes init + codepage Thai', () => {
    const bytes = buildDDMobileReceipt(makeReceipt());
    expect(bytes[0]).toBe(0x1b);
    expect(bytes[1]).toBe(0x40); // init
    expect(bytes[2]).toBe(0x1b);
    expect(bytes[3]).toBe(0x74);
    expect(bytes[4]).toBe(26); // PC874 Thai (TM-T82X-II)
  });

  it('includes shop name in encoded output', () => {
    const bytes = buildDDMobileReceipt(makeReceipt());
    const str = String.fromCharCode(...bytes);
    expect(str).toContain('DDMobile');
  });

  it('prints a contract instalment in full, not cut at 36 letters (FIX-247)', () => {
    const str = String.fromCharCode(...buildDDMobileReceipt(makeReceipt({
      items: [{ seq: 1, sku: null, quantity: 1, sellPrice: 1550, lineTotal: 1550,
        productName: 'ค่างวด · สัญญา C7KQ2M · ใบเสร็จ #0007 · ค่างวด#3 1,400.00, ค่าปรับ ค่างวด#3 (ค้าง 3 วัน) 150.00 · คงเหลือ 2,800.00' }],
    })));
    for (const part of ['C7KQ2M', '#0007', '1,400.00', '150.00', '2,800.00']) expect(str).toContain(part);
  });

  it('says which correction this is, and prints an untouched bill byte for byte as before (FIX-251)', () => {
    const words = Array.from(encodeCp874('แก้ไขครั้งที่ 2'));
    expect(containsSequence(buildDDMobileReceipt(makeReceipt({ correctionCount: 2 })), words)).toBe(true);
    const plain = buildDDMobileReceipt(makeReceipt());
    expect(containsSequence(plain, Array.from(encodeCp874('แก้ไขครั้งที่')))).toBe(false);
    expect(buildDDMobileReceipt(makeReceipt({ correctionCount: 0 }))).toEqual(plain);
    expect(buildDDMobileReceipt(makeReceipt({ correctionCount: null }))).toEqual(plain);
  });

  it('prints every channel of a corrected bill, and only then for a bill that is not an installment (FIX-251)', () => {
    const th = (t: string) => String.fromCharCode(...encodeCp874(t));
    const print = (over: Partial<ReceiptData>) => String.fromCharCode(...buildDDMobileReceipt(makeReceipt(over)));
    const split = { downCash: 1111, downTransfer: 2222, downCard: 3333, downQr: 4444 };
    const rows: [string, string][] = [['เงินสด:', '1,111.00'], ['เงินโอน:', '2,222.00'], ['บัตร:', '3,333.00'], ['QR:', '4,444.00']];

    for (const bill of [
      { paymentMethod: 'MIXED', correctionCount: 1 },
      { paymentMethod: 'INSTALLMENT', installmentMonths: 10, downPaymentAmount: 11110, correctionCount: 1 },
      { paymentMethod: 'INSTALLMENT', installmentMonths: 10, downPaymentAmount: 11110 },
    ]) {
      const paper = print({ ...bill, ...split });
      for (const [label, amount] of rows) expect(paper).toMatch(new RegExp(`${th(`  ${label}`)} +${amount}`));
    }
    const some = print({ paymentMethod: 'MIXED', correctionCount: 1, downCash: 0, downQr: 4444 });
    expect(some).toContain('4,444.00');
    expect(some).not.toContain(th('  เงินสด:'));
    expect(some).toContain(th('ผสม (สด+โอน/บัตร/QR)'));

    // ไม่เคยแก้ = ใบเดิมทุกตัวอักษร
    const plain = makeReceipt({ paymentMethod: 'MIXED' });
    expect(buildDDMobileReceipt({ ...plain, ...split, correctionCount: 0 })).toEqual(buildDDMobileReceipt(plain));
    expect(print({ paymentMethod: 'MIXED' })).toMatch(/MIXED/);
  });

  it('ends with cut command', () => {
    const bytes = buildDDMobileReceipt(makeReceipt(), { openDrawer: false });
    // GS V 0
    const last3 = Array.from(bytes.slice(-3));
    expect(last3).toEqual([0x1d, 0x56, 0]);
  });

  it('prints the supplied LINE image as an ESC/POS raster at the receipt footer', () => {
    const bytes = buildDDMobileReceipt(makeReceipt(), {
      lineQrImage: { width: 8, height: 2, data: new Uint8Array([0xaa, 0x55]) },
    });
    const header = [0x1d, 0x76, 0x30, 0, 1, 0, 2, 0, 0xaa, 0x55];
    expect(containsSequence(bytes, header)).toBe(true);
  });

  it('prints only the LINE raster and does not generate the former receipt QR code', () => {
    const bytes = buildDDMobileReceipt(makeReceipt(), {
      lineQrImage: { width: 8, height: 2, data: new Uint8Array([0xaa, 0x55]) },
    });

    // GS ( k Function 165 starts an ESC/POS QR code. The ordinary receipt must
    // contain no generated QR; its only QR is the supplied LINE raster image.
    expect(containsSequence(bytes, [0x1d, 0x28, 0x6b, 4, 0, 49, 65, 50, 0])).toBe(false);
    expect(containsSequence(bytes, [0x1d, 0x76, 0x30, 0, 1, 0, 2, 0, 0xaa, 0x55])).toBe(true);
  });

  it('appends drawer kick when openDrawer + CASH', () => {
    const bytes = buildDDMobileReceipt(makeReceipt(), { openDrawer: true });
    // ESC p 0 25 250 at the end
    const last5 = Array.from(bytes.slice(-5));
    expect(last5).toEqual([0x1b, 0x70, 0, 25, 250]);
  });

  it('does NOT include drawer kick for INSTALLMENT', () => {
    const bytes = buildDDMobileReceipt(
      makeReceipt({ paymentMethod: 'INSTALLMENT' }),
      { openDrawer: true },
    );
    // Should end with cut, not drawer kick
    const last3 = Array.from(bytes.slice(-3));
    expect(last3).toEqual([0x1d, 0x56, 0]);
  });

  it('prints the issue time in Bangkok wall clock for a zone-less API timestamp', () => {
    // FIX-098 — backend ส่ง LocalDateTime (UTC) แบบไม่มี offset; ใบเสร็จเคยพิมพ์ 03:35
    const bytes = buildDDMobileReceipt(makeReceipt({ issuedAt: '2026-07-22T03:35:12' }));
    const str = String.fromCharCode(...bytes);
    expect(str).toContain('22/07/2026 10:35');
    expect(str).not.toContain('22/07/2026 03:35');
  });

  it('prints the same time whether or not the timestamp carries an offset', () => {
    const zoneless = buildDDMobileReceipt(makeReceipt({ issuedAt: '2026-07-22T03:35:12' }));
    const zoned = buildDDMobileReceipt(makeReceipt({ issuedAt: '2026-07-22T03:35:12Z' }));
    expect(String.fromCharCode(...zoned)).toBe(String.fromCharCode(...zoneless));
  });

  it('prints a custom (off-stock) line without an empty SKU row', () => {
    // FIX-099 — รายการพิมพ์เองไม่มี SKU/IMEI
    const bytes = buildDDMobileReceipt(makeReceipt({
      items: [{ seq: 1, sku: null, productName: 'สายชาร์จ Type-C', quantity: 2, sellPrice: 150, lineTotal: 300 }],
      subtotal: 300, grandTotal: 300, paidAmount: 300,
    }));
    const str = String.fromCharCode(...bytes);
    expect(str).not.toContain('SKU:');
    expect(str).toContain('300.00');
  });

  it('marks duplicate header', () => {
    const bytes = buildDDMobileReceipt(makeReceipt(), { duplicate: true });
    const str = String.fromCharCode(...bytes);
    expect(str).toContain('DUPLICATE');
  });

  it('includes shipping breakdown for grandpa/grandma', () => {
    const bytes = buildDDMobileReceipt(makeReceipt({
      shippingFee: 100,
      shippingFeeGrandpa: 30,
      shippingFeeGrandma: 20,
      shippingPartner: 'ICE',
      grandTotal: 40000,
    }));
    const str = String.fromCharCode(...bytes);
    expect(str).toMatch(/100\.00/);
    expect(str).toContain('30.00');
    expect(str).toContain('20.00');
  });

  it('keeps the ordinary cash receipt at VAT 0 without a VAT surcharge line', () => {
    const bytes = buildDDMobileReceipt(makeReceipt({ vatAmount: 0, grandTotal: 39900 }));
    const text = String.fromCharCode(...bytes);
    expect(text).not.toContain('VAT:');
    expect(text).toContain('39,900.00');
  });

  it('renders installment payment block', () => {
    const bytes = buildDDMobileReceipt(makeReceipt({
      paymentMethod: 'INSTALLMENT',
      installmentMonths: 6,
      downPaymentAmount: 10000,
      monthlyAmount: 5000,
    }));
    const str = String.fromCharCode(...bytes);
    expect(str).toMatch(/6/);
    expect(str).toMatch(/10,000\.00|10000\.00/);
  });

  it('takes the installment discount off the amount paid today (FIX-209)', () => {
    const bytes = buildDDMobileReceipt(makeReceipt({
      paymentMethod: 'INSTALLMENT',
      installmentMonths: 10,
      downPaymentAmount: 5000,
      addOnTotal: 590,
      todayDiscountAmount: 1000,
      discountAmount: 1000,
    }));
    const text = String.fromCharCode(...bytes);

    expect(text).toContain('-1,000.00');
    expect(text).toContain('4,590.00');
    expect(text).not.toContain('5,590.00');
  });

  it('prints the deposit paid earlier and only the remaining as paid today (FIX-214)', () => {
    const bytes = buildDDMobileReceipt(makeReceipt({
      grandTotal: 30000, subtotal: 30000, paidAmount: 30000,
      depositAppliedAmount: 5000, depositNo: 'DP-20261107-ABC123',
    }));
    const text = String.fromCharCode(...bytes);

    expect(text).toContain('DP-20261107-ABC123');
    expect(text).toContain('-5,000.00');
    expect(text).toContain('25,000.00');
  });

  it('prints the exchange credit from the old bill and only the difference as paid today (FIX-230)', () => {
    const text = String.fromCharCode(...buildDDMobileReceipt(makeReceipt({
      grandTotal: 16900, subtotal: 16900, paidAmount: 16900,
      exchangeCreditAmount: 13900, exchangeFromBillNo: 'INV-OLD-001',
    })));
    expect(text).toContain('INV-OLD-001');
    expect(text).toContain('-13,900.00');
    expect(text).toContain('3,000.00');
  });

  it('installment with deposit: today = down − deposit (FIX-214)', () => {
    const text = String.fromCharCode(...buildDDMobileReceipt(makeReceipt({
      paymentMethod: 'INSTALLMENT', installmentMonths: 10, downPaymentAmount: 8000,
      depositAppliedAmount: 5000, depositNo: 'DP-1',
    })));
    expect(text).toContain('-5,000.00');
    expect(text).toContain('3,000.00');
  });

  it('prints down + first installment and the combined amount paid today (FIX-226)', () => {
    const text = String.fromCharCode(...buildDDMobileReceipt(makeReceipt({
      paymentMethod: 'INSTALLMENT', installmentMonths: 12, downPaymentAmount: 3000,
      monthlyAmount: 1450, firstInstallmentAmount: 1450, downCash: 4450,
    })));

    expect(text).toContain('3,000.00');
    expect(text).toContain('1,450.00');
    expect(text).toContain('4,450.00');
    expect(text).toMatch(/11/);   // เหลือ 11 งวด
  });

  it('first installment with deposit: paid today = down + first − deposit (FIX-226)', () => {
    const text = String.fromCharCode(...buildDDMobileReceipt(makeReceipt({
      paymentMethod: 'INSTALLMENT', installmentMonths: 10, downPaymentAmount: 3000,
      firstInstallmentAmount: 1500, depositAppliedAmount: 1000, depositNo: 'DP-2',
    })));
    expect(text).toContain('4,500.00');
    expect(text).toContain('3,500.00');
  });

  it('prints installment trade-in settlement when the store pays the customer', () => {
    const bytes = buildDDMobileReceipt(makeReceipt({
      paymentMethod: 'INSTALLMENT',
      installmentMonths: 10,
      downPaymentAmount: 5000,
      addOnTotal: 1000,
      tradeInValue: 8000,
      tradeInSettlementAmount: 6000,
      tradeInDifferenceAmount: -2000,
      tradeInDifferenceMethod: 'TRANSFER',
    }));
    const text = String.fromCharCode(...bytes);

    expect(text).toContain('5,000.00');
    expect(text).toContain('1,000.00');
    expect(text).toContain('8,000.00');
    expect(text).toContain('2,000.00');
  });
});
