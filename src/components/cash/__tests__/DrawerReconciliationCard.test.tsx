import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DrawerReconciliationCard } from '@/components/cash/DrawerReconciliationCard';
import type { CashMovementLine } from '@/types/api';

const line = (partial: Partial<CashMovementLine> & Pick<CashMovementLine, 'id' | 'type' | 'amount'>): CashMovementLine => ({
  displayAmount: partial.amount, paidFrom: 'REGISTER', referenceType: 'SALES_ORDER', referenceNo: null,
  note: null, createdBy: 'a', createdAt: '2026-09-18T01:00:00Z', ...partial,
});

describe('DrawerReconciliationCard', () => {
  it('shows float, cash sales and payouts as separate lines that add up to the drawer balance', () => {
    const html = renderToStaticMarkup(
      <DrawerReconciliationCard
        accountingCashTotal={12900}
        movements={[
          line({ id: '1', type: 'OPENING_FLOAT', amount: 1000, referenceType: 'SESSION' }),
          line({ id: '2', type: 'SALE_CASH', amount: 12800 }),
          line({ id: '3', type: 'SALE_TRANSFER', amount: 0, displayAmount: 5000, paidFrom: 'CUSTOMER' }),
          line({ id: '4', type: 'SALE_CASH', amount: 100, note: 'ค่างวด งวดที่ 2' }),
          line({ id: '5', type: 'PAYOUT_SHIPPING', amount: -90 }),
        ]} />,
    );
    expect(html).toContain('เงินทอนตั้งต้นตอนเปิดเก๊ะ');
    expect(html).toContain('ขายหน้าร้าน รับเป็นเงินสด');
    expect(html).toContain('ค่างวดผ่อน รับเป็นเงินสด');
    expect(html).toContain('จ่ายออกจากเก๊ะ');
    expect(html).toContain('฿13,810.00');            // 1000 + 12800 + 100 − 90
    expect(html).toContain('รับโอน — ขาย/ค่าซ่อม/มัดจำ (เข้าบัญชีร้าน)');
    // ยอดตามวันที่บัญชีรวมขาย 12,800 + ค่างวด 100 = 12,900 ตรงกับเงินสดที่เข้าเก๊ะ → ไม่เตือน (FIX-207)
    expect(html).not.toContain('สรุปยอดรับตามวันที่บัญชี&quot; นับเงินสด');
  });

  it('FIX-251: shows a correction as a minus among the cash received, and matches the corrected bill', () => {
    const html = renderToStaticMarkup(
      <DrawerReconciliationCard accountingCashTotal={690}
        movements={[
          line({ id: '1', type: 'SALE_CASH', amount: 2690 }),
          line({ id: '2', type: 'ADJUSTMENT', amount: -2000, referenceType: 'CORRECTION' }),
        ]} />,
    );
    expect(html).toContain('แก้บิล / แก้ยอดเงิน');
    expect(html).toContain('− ฿2,000.00');
    expect(html).not.toContain('ปรับปรุง');
    expect(html).not.toContain('สรุปยอดรับตามวันที่บัญชี&quot; นับเงินสด');
  });

  it('FIX-251: correcting an entry typed by hand, or the shipping the drawer paid, is not sales cash', () => {
    const show = (accountingCashTotal: number) => renderToStaticMarkup(
      <DrawerReconciliationCard accountingCashTotal={accountingCashTotal}
        movements={[
          line({ id: '1', type: 'SALE_CASH', amount: 2690 }),
          line({ id: '2', type: 'PAYOUT_EXPENSE', amount: -500, referenceType: null, correctedAmount: -450 }),
          line({ id: '3', type: 'ADJUSTMENT', amount: 50, referenceType: 'CORRECTION' }),
          line({ id: '4', type: 'PAYOUT_SHIPPING', amount: 0, displayAmount: -80, correctedAmount: -80 }),   // ค่าส่งที่เพิ่มตอนแก้บิล
          line({ id: '5', type: 'ADJUSTMENT', amount: -2080, referenceType: 'CORRECTION' }),                 // บิลเดียวกัน: สด −2,000 ค่าส่ง −80
          line({ id: '6', type: 'PAYOUT_SHIPPING', amount: 0, paidFrom: 'OWNER_GRANDMA', referenceType: 'OWNER_SHIPPING', ownerAmount: 60, correctedAmount: -40 }),
        ]} />,
    );
    expect(show(690)).not.toContain('สรุปยอดรับตามวันที่บัญชี&quot; นับเงินสด');
    expect(show(690)).toContain('฿160.00');   // เก๊ะยังรวมทุกแถว 2690 − 500 + 50 − 2080
    expect(show(700)).toContain('คือ ฿690.00');
  });

  it('warns when accounting cash differs from cash that physically entered the drawer', () => {
    const html = renderToStaticMarkup(
      <DrawerReconciliationCard accountingCashTotal={15000}
        movements={[line({ id: '1', type: 'SALE_CASH', amount: 12800 })]} />,
    );
    expect(html).toContain('ต่างกัน');
    expect(html).toContain('฿2,200.00');
  });

  it('FIX-207: repair cash counts toward the accounting comparison, so a matching shift shows no warning', () => {
    const html = renderToStaticMarkup(
      <DrawerReconciliationCard accountingCashTotal={1500}
        movements={[
          line({ id: '1', type: 'SALE_CASH', amount: 1000 }),
          line({ id: '2', type: 'SALE_CASH', amount: 500, referenceType: 'REPAIR_TICKET', note: 'ค่าซ่อม (สด) 500' }),
        ]} />,
    );
    expect(html).toContain('ค่าซ่อม รับเป็นเงินสด');
    expect(html).not.toContain('สรุปยอดรับตามวันที่บัญชี&quot; นับเงินสด');
  });
});
