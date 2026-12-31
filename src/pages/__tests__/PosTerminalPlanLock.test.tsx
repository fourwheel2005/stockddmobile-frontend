import { button, click, field, hasButton, mount, type, type Mounted } from '@/test/miniDom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testOrder } from '@/test/correctionFixtures';
import { fakeApi, loginAs, Providers } from '@/test/fakeApi';
import { PosTerminalPage } from '../PosTerminalPage';

vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('@/hooks/usePrinter', () => ({
  usePrinter: () => ({ printing: false, status: 'disconnected', printReceipt: vi.fn(async () => undefined) }),
}));
vi.mock('@/hooks/useDepositPrinter', () => ({ useDepositPrinter: () => ({ print: vi.fn() }) }));
vi.mock('@/components/DeviceScanDetailPanel', () => ({ DeviceScanDetailPanel: () => null }));
vi.mock('@/components/pos/DailyStockBalanceCard', () => ({ DailyStockBalanceCard: () => null }));

const CHECKOUT = 'POST /pos/checkout';
const plans = [{ label: null, down: 3000, promo: null, terms: [{ months: 10, monthly: 2190, down: null }, { months: 12, monthly: 1890, down: null }] }];
const phone = (over: object = {}) => ({
  serialized: true, variantId: 'v1', sku: 'PHONE-1', productName: 'เครื่องทดสอบ', color: 'ดำ', storage: '128GB', labelPrice: 19900,
  sellPrice: 19900, serialItemId: 'serial-1', imei: '000000000000001', serialNumber: null, availableQty: 1, installmentPlans: plans, ...over,
});

let view: Mounted;
afterEach(async () => { await view?.unmount(); vi.restoreAllMocks(); localStorage.clear(); sessionStorage.clear(); });

async function sell(locked: boolean, item: object = phone()) {
  loginAs('STAFF');
  const server = fakeApi({
    'GET /money-control': { billCorrection: false, otherCorrection: false, planLock: locked, planLockExempt: null, planLockedForMe: locked, version: 1 },
    'GET /cash-register/current': { id: 's1', sessionNo: 'SHIFT-1', movements: [] },
    'GET /pos/cashiers': [{ id: 'cashier-1', name: 'ผู้รับเงินทดสอบ' }],
    'GET /pos/scan': item, [CHECKOUT]: testOrder(),
  });
  view = await mount(<Providers path="/pos"><PosTerminalPage /></Providers>);
  await type(field(view.root, 'สแกนบาร์โค้ด'), '000000000000001');
  await click(button(view.root, 'ค้นหา'));
  return server;
}
/** เปิดหน้าขายจากใบมัดจำแบบผ่อน ของเครื่องราคา 19,900 ที่มีแผน ดาวน์ 3,000 */
async function sellDeposit(locked: boolean, terms: object = {}, item: object = {}) {
  loginAs('STAFF');
  const deposit = {
    id: 'd1', depositNo: 'DEP-1', kind: 'RESERVE', status: 'READY', customerName: 'ลูกค้าทดสอบ', customerPhone: null, serialItemId: 'serial-1',
    agreedPrice: 19900, balance: 1000, remaining: 18900, dueAtSale: 2000, payments: [],
    installmentDown: 3000, installmentMonths: 12, installmentMonthly: 1890, ...terms,
  };
  const server = fakeApi({
    'GET /money-control': { billCorrection: false, otherCorrection: false, planLock: locked, planLockExempt: null, planLockedForMe: locked, version: 1 },
    'GET /cash-register/current': { id: 's1', sessionNo: 'SHIFT-1', movements: [] },
    'GET /pos/cashiers': [{ id: 'cashier-1', name: 'ผู้รับเงินทดสอบ' }],
    'GET /device-deposits/d1': deposit, 'GET /pos/deposits/d1/cart-item': phone({ sellPrice: deposit.agreedPrice, ...item }), [CHECKOUT]: testOrder(),
  });
  view = await mount(<Providers path="/pos?deposit=d1"><PosTerminalPage /></Providers>);
  return server;
}
const OFF_PLAN = 'ยอดในใบมัดจำไม่ตรงกับแผนของเครื่องใน Stock ให้ ADMIN ออกบิลนี้';
const priceBox = () => view.root.querySelectorAll('td input').find((i) => i.getAttribute('step') === '0.01');
const installment = () => click(button(view.root, 'ผ่อนชำระ'));
/** ปุ่มปิดบิลอยู่ท้ายสุดของสรุปยอด ข้อความบนปุ่มคือเหตุผลเมื่อยังปิดไม่ได้ */
const checkoutButton = () => view.root.querySelectorAll('button').filter((b) => b.className.includes('w-full') && b.className.includes('btn-primary')).at(-1)!;

describe('ล็อกแผนผ่อนที่ POS', () => {
  it('ไม่ล็อก = พิมพ์ดาวน์ จำนวนงวด ค่างวด และราคาได้เหมือนเดิม', async () => {
    await sell(false);
    await installment();
    expect(view.text()).toContain('เงินดาวน์ทั้งหมด (บาท)');
    expect(view.text()).toContain('หรือกำหนดเอง:');
    expect(view.text()).toContain('แก้ทับได้');
    expect(priceBox()).toBeDefined();
    expect(button(view.root, 'ผ่อน').disabled).toBe(false);
    expect(view.text()).not.toContain('ให้ ADMIN');
  });

  it('ล็อก = เลือกแผนได้อย่างเดียว ต้องเลือกก่อนปิดบิล แล้วส่งยอดตามแผน', async () => {
    const server = await sell(true);
    await type(priceBox()!, '15000');   // แก้ราคาตอนยังเป็นขายสด
    await installment();
    expect(priceBox() === undefined).toBe(true);
    expect(view.text()).toContain('฿19,900.00ราคาตามระบบ');
    for (const gone of ['เงินดาวน์ทั้งหมด (บาท)', 'หรือกำหนดเอง:', 'แก้ทับได้', 'คำนวณจากเงินต้น']) expect(view.text()).not.toContain(gone);
    expect(view.text()).toContain('ยังไม่ได้เลือกแผน');
    expect(view.text()).toContain('เลือกแผนผ่อนของเครื่องนี้ก่อน');
    expect(view.text()).not.toContain('/ เดือน');   // สรุปยอดไม่โชว์ค่างวดที่คิดเอง

    await click(button(view.root, '12 เดือน'));
    expect(view.text()).not.toContain('ยังไม่ได้เลือกแผน');
    expect(view.text()).toContain('เงินดาวน์฿3,000.00จำนวนงวด12 งวดค่างวดต่อเดือน฿1,890.00');
    await type(view.root.querySelectorAll('input').find((i) => i.getAttribute('placeholder')?.startsWith('ชื่อลูกค้า'))!, 'ลูกค้าทดสอบ');
    expect(view.text()).toContain('฿1,890.00 / เดือน');
    expect(checkoutButton().disabled).toBe(false);
    await click(checkoutButton());
    const [sent] = server.sent(CHECKOUT);
    expect(sent.body).toMatchObject({ paymentMethod: 'INSTALLMENT', downPaymentAmount: 3000, installmentMonths: 12, installmentMonthlyAmount: 1890 });
    expect((sent.body.items as { sellPrice: number }[])[0].sellPrice).toBe(19900);
  });

  it('เครื่องไม่มีแผน = บอกว่าต้องให้ ADMIN ทำ และปิดบิลไม่ได้', async () => {
    await sell(true, phone({ installmentPlans: null }));
    await installment();
    expect(view.root.querySelector('[role="alert"]')?.textContent).toContain('เครื่องนี้ยังไม่มีแผนผ่อน ต้องให้ ADMIN');
    expect(checkoutButton().disabled).toBe(true);
    await click(button(view.root, 'เงินสด'));
    expect(view.text()).not.toContain('ให้ ADMIN');   // ขายสดไม่เกี่ยวกับแผน
    expect(hasButton(view.root, '12 เดือน')).toBe(false);
  });

  it('ล็อก + ใบมัดจำตรงแผน = ขายต่อด้วยแผนนั้นได้เลย', async () => {
    const server = await sellDeposit(true);
    expect(view.text()).toContain('เงินดาวน์฿3,000.00จำนวนงวด12 งวดค่างวดต่อเดือน฿1,890.00');
    expect(view.text()).not.toContain(OFF_PLAN);
    expect(hasButton(view.root, '12 เดือน')).toBe(true);
    expect(hasButton(view.root, '10 เดือน')).toBe(false);   // backend รับเฉพาะแผนที่ตกลงไว้ในใบ
    expect(checkoutButton().disabled).toBe(false);
    await click(checkoutButton());
    expect(server.sent(CHECKOUT)[0].body).toMatchObject({
      depositId: 'd1', downPaymentAmount: 3000, installmentMonths: 12, installmentMonthlyAmount: 1890,
    });
  });

  it.each([
    ['ค่างวด', { installmentMonthly: 1500 }], ['ราคา', { agreedPrice: 15000 }],
  ])('ล็อก + %sในใบมัดจำไม่ตรง = บอกเหตุผลข้างแผน ปิดบิลไม่ได้ แต่ขายสดหรือเอาใบออกได้', async (_, terms) => {
    await sellDeposit(true, terms);
    expect(view.root.querySelector('[role="alert"]')?.textContent).toContain(OFF_PLAN);
    expect(checkoutButton().disabled).toBe(true);
    expect(checkoutButton().textContent).toContain(OFF_PLAN);
    expect(hasButton(view.root, '12 เดือน')).toBe(false);   // เลือกแผนอื่นก็ยังปิดบิลไม่ได้ จึงไม่ให้กด
    await click(button(view.root, 'เงินสด'));
    expect(view.text()).not.toContain(OFF_PLAN);
    expect(checkoutButton().disabled).toBe(false);
    await installment();
    expect(view.text()).toContain(OFF_PLAN);
    await click(button(view.root, 'ยกเลิกการขายใบนี้'));
    expect(view.text()).not.toContain(OFF_PLAN);
  });

  it('ล็อก + จองไว้ในราคาโปร = ขายต่อได้เมื่อโปรยังอยู่', async () => {
    const promo = [{ ...plans[0], terms: [{ months: 12, monthly: 1590, down: null }] }];
    await sellDeposit(true, { agreedPrice: 17900, installmentMonthly: 1590 }, { stockOffer: { price: 17900, plans: promo } });
    expect(view.text()).not.toContain(OFF_PLAN);
    expect(checkoutButton().disabled).toBe(false);
  });

  it('ไม่ล็อก = ขายใบมัดจำด้วยยอดที่ตกลงได้เหมือนเดิม', async () => {
    const server = await sellDeposit(false, { installmentMonthly: 1500 });
    expect(view.text()).not.toContain(OFF_PLAN);
    await click(checkoutButton());
    expect(server.sent(CHECKOUT)[0].body).toMatchObject({ downPaymentAmount: 3000, installmentMonths: 12, installmentMonthlyAmount: 1500 });
  });
});
