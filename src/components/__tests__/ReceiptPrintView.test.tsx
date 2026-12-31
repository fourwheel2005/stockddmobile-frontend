import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ReceiptPrintView } from '../ReceiptPrintView';
import { LINE_QR_IMAGE_URL } from '@/assets/lineQr';
import type { SalesOrderResponse } from '@/types/api';

const order = {
  id: 'order-1',
  billNo: 'INV-001',
  createdAt: '2026-08-18T10:00:00',
  closedAt: '2026-08-18T10:01:00',
  createdBy: 'staff01',
  customerName: null,
  customerPhone: null,
  orderChannel: 'WALK_IN',
  items: [],
  paymentMethod: 'CASH',
  subtotal: 100,
  discountAmount: 0,
  vatAmount: 0,
  shippingFee: 0,
  grandTotal: 100,
  note: null,
} as unknown as SalesOrderResponse;

describe('ReceiptPrintView document marking', () => {
  it('does not mark an original as duplicate', () => {
    const html = renderToStaticMarkup(<ReceiptPrintView order={order} />);

    expect(html).not.toContain('DUPLICATE');
  });

  it('marks a browser-printed copy as duplicate', () => {
    const html = renderToStaticMarkup(<ReceiptPrintView order={order} duplicate />);

    expect(html).toContain('สำเนา / DUPLICATE');
  });

  it('says which correction this is, only on a corrected bill (FIX-251)', () => {
    expect(renderToStaticMarkup(<ReceiptPrintView order={{ ...order, correctionCount: 3 }} />)).toContain('แก้ไขครั้งที่ 3');
    expect(renderToStaticMarkup(<ReceiptPrintView order={{ ...order, correctionCount: 0 }} />))
      .toBe(renderToStaticMarkup(<ReceiptPrintView order={order} />));
  });

  it('shows every channel of a corrected bill, an untouched one stays as it was (FIX-251)', () => {
    const split = { cashAmount: 1111, transferAmount: 2222, cardAmount: 3333, qrAmount: 4444 };
    const page = (over: object) => renderToStaticMarkup(<ReceiptPrintView order={{ ...order, ...over } as SalesOrderResponse} />);
    for (const bill of [
      { paymentMethod: 'MIXED', correctionCount: 1 }, { paymentMethod: 'INSTALLMENT', installmentMonths: 10, downPaymentAmount: 11110 },
    ]) {
      const text = page({ ...bill, ...split }).replace(/<[^>]+>/g, '');
      for (const row of ['เงินสด:฿1,111.00', 'เงินโอน:฿2,222.00', 'บัตร:฿3,333.00', 'QR:฿4,444.00']) expect(text).toContain(row);
    }
    expect(page({ correctionCount: 1, cashAmount: 100 }).replace(/<[^>]+>/g, '')).not.toContain('เงินโอน:');
    expect(page({ ...split, correctionCount: 0 })).toBe(page({}));
  });

  it('adds the supplied LINE QR image at the bottom of an ordinary receipt', () => {
    const html = renderToStaticMarkup(<ReceiptPrintView order={order} />);

    expect(html).toContain('alt="สแกน LINE DD Mobile"');
    expect(html).toContain(`src="${LINE_QR_IMAGE_URL}"`);
  });

  it('takes the installment discount off the amount paid today (FIX-209)', () => {
    const discounted = {
      ...order,
      paymentMethod: 'INSTALLMENT',
      installmentMonths: 10,
      grandTotal: 20001,
      discountAmount: 9999,
      downPaymentAmount: 9999,
      addOnTodayAmount: 0,
      todayDiscountAmount: 9999,
      installmentMonthlyAmount: 2000,
    } as unknown as SalesOrderResponse;

    const html = renderToStaticMarkup(<ReceiptPrintView order={discounted} />);

    expect(html).toContain('ส่วนลด:');
    expect(html).toContain('- ฿9,999.00');
    expect(html).toMatch(/ยอดที่ต้องชำระวันนี้:<\/strong><strong>฿0\.00/);
  });

  it('adds the first installment paid with the down payment to today (FIX-226)', () => {
    const withFirst = {
      ...order,
      paymentMethod: 'INSTALLMENT',
      installmentMonths: 12,
      grandTotal: 20000,
      downPaymentAmount: 3000,
      addOnTodayAmount: 0,
      todayDiscountAmount: 0,
      installmentMonthlyAmount: 1500,
      firstInstallmentAmount: 1500,
      cashAmount: 4500,
    } as unknown as SalesOrderResponse;

    const html = renderToStaticMarkup(<ReceiptPrintView order={withFirst} />);

    expect(html).toContain('ค่างวด งวดที่ 1:');
    expect(html).toMatch(/ยอดที่ต้องชำระวันนี้:<\/strong><strong>฿4,500\.00/);
    expect(html).toContain('เหลือ 11 งวด');
    expect(html).toContain('฿1,500.00</span>');
  });

  it('leaves an ordinary installment receipt at the down payment only', () => {
    const downOnly = {
      ...order,
      paymentMethod: 'INSTALLMENT',
      installmentMonths: 12,
      grandTotal: 20000,
      downPaymentAmount: 3000,
      addOnTodayAmount: 0,
      todayDiscountAmount: 0,
      installmentMonthlyAmount: 1500,
    } as unknown as SalesOrderResponse;

    const html = renderToStaticMarkup(<ReceiptPrintView order={downOnly} />);

    expect(html).not.toContain('งวดที่ 1');
    expect(html).toMatch(/ยอดที่ต้องชำระวันนี้:<\/strong><strong>฿3,000\.00/);
  });

  it('shows the deposit taken off and what was paid today (FIX-214)', () => {
    const withDeposit = {
      ...order, grandTotal: 30000, subtotal: 30000, paidAmount: 30000, cashAmount: 25000,
      depositAppliedAmount: 5000, depositNo: 'DP-20261107-ABC123',
    } as unknown as SalesOrderResponse;

    const html = renderToStaticMarkup(<ReceiptPrintView order={withDeposit} />);

    expect(html).toContain('หักมัดจำ (DP-20261107-ABC123)');
    expect(html).toContain('- ฿5,000.00');
    expect(html).toMatch(/ชำระวันนี้:<\/span><span>฿25,000\.00/);
  });

  it('shows who pays the installment trade-in difference', () => {
    const tradeOrder = {
      ...order,
      paymentMethod: 'INSTALLMENT',
      installmentMonths: 10,
      downPaymentAmount: 5000,
      tradeInValue: 8000,
      tradeInSettlementAmount: 5000,
      tradeInDifferenceAmount: -3000,
      tradeInDifferenceMethod: 'TRANSFER',
    } as unknown as SalesOrderResponse;

    const html = renderToStaticMarkup(<ReceiptPrintView order={tradeOrder} />);

    expect(html).toContain('ส่วนต่างร้านจ่ายให้ลูกค้า');
    expect(html).toContain('3,000.00');
    expect(html).toContain('โอนเงิน / QR');
  });

  it('shows the immutable tender and change snapshot in browser fallback receipts', () => {
    const tenderedOrder = {
      ...order,
      tenderedAmount: 1000,
      changeAmount: 200,
    } as unknown as SalesOrderResponse;

    const html = renderToStaticMarkup(<ReceiptPrintView order={tenderedOrder} />);

    expect(html).toContain('รับเงิน:');
    expect(html).toContain('1,000.00');
    expect(html).toContain('เงินทอน:');
    expect(html).toContain('200.00');
  });
});
