import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { DepositArrivalModal, DepositEditModal, DepositPaymentModal, OrderDeviceModal, ReserveDeviceModal } from '../DepositModals';
import { SourceInput } from '../SourceInput';
import type { DeviceDeposit } from '@/types/api';

const base: DeviceDeposit = {
  id: 'd1', depositNo: 'DP-20261107-ABC123', kind: 'ORDER', kindLabel: 'วางมัดจำแล้ว', status: 'WAITING_ARRIVAL',
  branchName: 'สาขาหลัก', customerName: 'ลูกค้า ข', customerPhone: '0899999999', productId: 'p1', productName: 'iPhone 17',
  variantId: null, sku: null, serialItemId: null, stockCode: null, deviceColor: 'Black', deviceStorage: '256GB',
  condition: 'NEW', imei: null, serialNumber: null, agreedPrice: 32900, paidTotal: 3000, refundedTotal: 0,
  balance: 3000, remaining: 29900, dueAtSale: 29900, listPrice: null,
  installmentDown: null, installmentMonths: null, installmentMonthly: null, expectedDate: null, sourceName: 'ร้านเฮีย', note: null, createdBy: 'staff1',
  createdAt: '2026-11-07T01:00:00Z', arrivedAt: null, completedAt: null, cancelledAt: null, cancelReason: null,
  billNo: null, appliedAmount: null, payments: [],
};

function render(node: React.ReactNode) {
  const qc = new QueryClient();
  qc.setQueryData(['purchase-sources'], [{ id: 's1', name: 'ร้านเฮีย', active: true }, { id: 's2', name: 'Amp Mobile', active: true }]);
  return renderToStaticMarkup(<QueryClientProvider client={qc}>{node}</QueryClientProvider>);
}

describe('แหล่งที่มา + แก้ไขใบ (FIX-215)', () => {
  it('suggests sources typed before', () => {
    const html = render(<SourceInput value="" onChange={() => {}} />);
    expect(html).toContain('value="ร้านเฮีย"');
    expect(html).toContain('value="Amp Mobile"');
    expect(html).toContain('ไม่บังคับ');
  });

  it('order-on-deposit form has an optional source field', () => {
    const html = render(<OrderDeviceModal onClose={() => {}} />);
    expect(html).toContain('แหล่งที่มา (เครื่องมาจากไหน)');
    expect(html).toContain('ระบบจำไว้');
  });

  it('a waiting order can edit specs, IMEI and source', () => {
    const html = render(<DepositEditModal deposit={base} onClose={() => {}} />);
    expect(html).toContain('IMEI');
    expect(html).toContain('ความจุ *');
    expect(html).toContain('แหล่งที่มา');
    expect(html).toContain('value="ร้านเฮีย"');
    expect(html).toContain('มัดจำที่รับไว้ ฿3,000.00');
  });

  it('a reservation edits only customer, price and note — no specs, no source', () => {
    const html = render(<DepositEditModal deposit={{ ...base, kind: 'RESERVE', status: 'READY', sourceName: null }} onClose={() => {}} />);
    expect(html).not.toContain('ความจุ *');
    expect(html).not.toContain('แหล่งที่มา');
    expect(html).toContain('ยึดตามเครื่องจริง');
    expect(html).toContain('ชื่อลูกค้า *');
  });
});

describe('เครื่องถึงแล้ว = ช่องชุดเดียวกับหน้ารับเข้า (FIX-216)', () => {
  it('first-hand: IMEI/Serial, spec, 100% battery, cost, price = SKU, model, network, source type, warranty default, images, purchased-from', () => {
    const html = render(<DepositArrivalModal deposit={base} onClose={() => {}} />);
    for (const label of ['IMEI *', 'Serial', 'สี *', 'ความจุ *', 'มือ', 'แบต %', 'ราคาทุน (บาท)', 'ราคาขาย',
      'เลขรุ่น', 'เครือข่าย', 'ที่มา', 'ประกัน', 'รูปเครื่องนี้', 'ซื้อมาจาก / แหล่งที่มา', 'หมายเหตุล็อต']) {
      expect(html).toContain(label);
    }
    expect(html).toContain('100%');
    expect(html).toContain('เว้น = ราคา SKU');
    expect(html).toContain('เว้น = ประกันศูนย์ 1 ปี (Apple)');
    expect(html).not.toContain('อุปกรณ์ที่มากับเครื่อง');         // กล่อง/สายชาร์จ เฉพาะมือ 2
    expect(html).not.toContain('ผ่อนเครื่องนี้ (มือ 2)');
    expect(html).not.toContain('เครื่องคืน (มีเครดิต)');          // ไม่ใช่เครื่องลูกค้าคืน
    expect(html).toContain('value="ร้านเฮีย"');                 // แหล่งที่มาจากใบมัดจำ
  });

  it('second-hand: battery input, accessories, per-device installment, price defaults to the agreed price', () => {
    const html = render(<DepositArrivalModal deposit={{ ...base, condition: 'SECOND_HAND', agreedPrice: 12900 }} onClose={() => {}} />);
    expect(html).toContain('placeholder="แบต %"');
    expect(html).toContain('อุปกรณ์ที่มากับเครื่อง');
    expect(html).toContain('ผ่อนเครื่องนี้ (มือ 2)');
    expect(html).toContain('ประกันถึงวันที่');
    expect(html).toContain('value="12900"');
  });

  it('iPad: IMEI is disabled and Serial is required, like intake', () => {
    const html = render(<DepositArrivalModal deposit={{ ...base, productName: 'iPad Air 11 Inch Wifi' }} onClose={() => {}} />);
    expect(html).toContain('iPad ไม่มี IMEI');
    expect(html).toContain('Serial *');
  });
});


describe('ลูกค้าผ่อน: ราคาเต็ม ≠ ดาวน์ (FIX-239)', () => {
  const wrong: DeviceDeposit = {
    ...base, kind: 'RESERVE', status: 'READY', sourceName: null, productName: 'iPhone 17 Pro Max',
    agreedPrice: 12900, listPrice: 38900, paidTotal: 12900, balance: 12900, remaining: 0, dueAtSale: 0,
  };

  it('the real wrong reservation (price = down) is flagged and needs confirmation to keep', () => {
    const html = render(<DepositEditModal deposit={wrong} onClose={() => {}} />);
    expect(html).toContain('ราคาเต็มที่ตกลง (ราคาขายทั้งเครื่อง)');
    expect(html).toContain('ต่ำกว่าราคาเครื่อง (฿38,900.00) อยู่ ฿26,000.00');
    expect(html).toContain('ใช้ราคาเครื่อง ฿38,900.00');              // FIX-241: แก้ราคาเต็มได้ในคลิกเดียว
    expect(html).toContain('ไม่ใช่เงินดาวน์');
    expect(html).toContain('type="checkbox"');
  });

  it('an installment reservation shows full price, down, deposit off the down, and the plan', () => {
    const html = render(<DepositEditModal deposit={{
      ...wrong, agreedPrice: 38900, installmentDown: 12900, installmentMonths: 18, installmentMonthly: 2590,
    }} onClose={() => {}} />);
    expect(html).toContain('เงินดาวน์ที่ตกลง');
    expect(html).toContain('value="12900"');
    expect(html).toContain('value="18"');
    expect(html).toContain('value="2590"');
    expect(html).toContain('ดาวน์คงเหลือ ลูกค้าจ่ายวันรับเครื่อง');
    expect(html).toContain('18 งวด × ฿2,590.00/เดือน');
    expect(html).not.toContain('type="checkbox"');                    // ราคาเต็มถูกแล้ว ไม่ต้องยืนยัน
  });

  it('the new-order form asks how the customer will pay', () => {
    const html = render(<OrderDeviceModal onClose={() => {}} />);
    expect(html).toContain('ลูกค้าจะซื้อแบบ');
    expect(html).toContain('ซื้อสด / โอน');
    expect(html).toContain('ผ่อน');
  });
});

describe('ตอนจองต้องระบุว่าซื้อสดหรือผ่อน (FIX-240)', () => {
  const SELECTED = 'border-purple-500 bg-purple-100 font-semibold text-purple-800';

  it('a new reservation has no sale type pre-selected and says it must be chosen', () => {
    for (const html of [render(<ReserveDeviceModal onClose={() => {}} />), render(<OrderDeviceModal onClose={() => {}} />)]) {
      expect(html).toContain('ลูกค้าจะซื้อแบบ *');
      expect(html).toContain('ต้องเลือกก่อนบันทึก');
      expect(html).not.toContain(SELECTED);
    }
  });

  it('editing keeps what the reservation says: cash stays cash, installment stays installment', () => {
    const cash = render(<DepositEditModal deposit={{ ...base, kind: 'RESERVE', status: 'READY' }} onClose={() => {}} />);
    expect(cash).toContain(SELECTED);
    expect(cash).not.toContain('ต้องเลือกก่อนบันทึก');
    expect(cash).not.toContain('เงินดาวน์ที่ตกลง *');
    const inst = render(<DepositEditModal deposit={{
      ...base, kind: 'RESERVE', status: 'READY', agreedPrice: 38900, installmentDown: 12900, installmentMonths: 18, installmentMonthly: 2590,
    }} onClose={() => {}} />);
    expect(inst).toContain('เงินดาวน์ที่ตกลง *');
    expect(inst).toContain('รวมผ่อน ฿46,620.00');
  });
});

describe('รับเงินเพิ่ม คิดยอดคงเหลือให้เอง (FIX-241)', () => {
  const reserved: DeviceDeposit = { ...base, kind: 'RESERVE', status: 'READY', sourceName: null, productName: 'iPhone 17 Pro Max', listPrice: 38900 };

  it('installment: shows down − paid = left, and pre-fills what is left (12,900 − 1,000 = 11,900)', () => {
    const html = render(<DepositPaymentModal deposit={{
      ...reserved, agreedPrice: 38900, paidTotal: 1000, balance: 1000, remaining: 37900, dueAtSale: 11900,
      installmentDown: 12900, installmentMonths: 18, installmentMonthly: 2590,
    }} onClose={() => {}} />);
    expect(html).toContain('เงินดาวน์ที่ตกลง');
    expect(html).toContain('฿12,900.00');
    expect(html).toContain('− ฿1,000.00');
    expect(html).toContain('คงเหลือที่ต้องรับ');
    expect(html).toContain('฿11,900.00');
    expect(html).toContain('value="11900"');
    expect(html).toContain('ขาย (หักมัดจำ)');           // เครื่องอยู่ในร้าน → แนะนำปิดบิลขั้นตอนเดียว
  });

  it('cash: pre-fills full price − paid', () => {
    const html = render(<DepositPaymentModal deposit={{ ...reserved, agreedPrice: 32900, balance: 3000, dueAtSale: 29900 }} onClose={() => {}} />);
    expect(html).toContain('ราคาเต็มที่ตกลง');
    expect(html).toContain('value="29900"');
  });

  it('a waiting order is not told to sell yet', () => {
    const html = render(<DepositPaymentModal deposit={base} onClose={() => {}} />);
    expect(html).toContain('value="29900"');
    expect(html).not.toContain('ขาย (หักมัดจำ)');
  });

  it('fully paid: nothing to take, says so', () => {
    const html = render(<DepositPaymentModal deposit={{
      ...reserved, agreedPrice: 38900, balance: 12900, dueAtSale: 0, installmentDown: 12900, installmentMonths: 18, installmentMonthly: 2590,
    }} onClose={() => {}} />);
    expect(html).toContain('ครบแล้ว');
    expect(html).not.toContain('value="0"');
  });
});

describe('แก้ใบ: ปุ่มแผนผ่อนของร้านสำหรับเครื่องที่จองไว้ (FIX-241)', () => {
  it('a reservation of a device in the shop offers the shop installment plans to fix a wrong reservation in one click', () => {
    const qc = new QueryClient();
    qc.setQueryData(['deposit-cart-item', 'd1'], {
      installmentPlans: [{ label: 'ดาวน์ 12,900', down: 12900, promo: '', terms: [{ months: 12, monthly: 3590 }, { months: 18, monthly: 2590 }] }],
    });
    const html = renderToStaticMarkup(<QueryClientProvider client={qc}>
      <DepositEditModal deposit={{
        ...base, kind: 'RESERVE', status: 'READY', agreedPrice: 38900, listPrice: 38900, balance: 12900, dueAtSale: 0,
        installmentDown: 12900, installmentMonths: 18, installmentMonthly: 2590,
      }} onClose={() => {}} />
    </QueryClientProvider>);
    expect(html).toContain('18 เดือน');
    expect(html).toContain('ดาวน์ ฿12,900.00 · ฿2,590.00/ด.');
    expect(html).toContain('12 เดือน');
  });
});
