import { active, button, click, field, hasButton, mount, press, type, type Mounted } from '@/test/miniDom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CashHistoryPanel } from '@/components/cash/CashHistoryPanel';
import { CashRegisterPage } from '@/pages/CashRegisterPage';
import { DeviceDepositsPage } from '@/pages/DeviceDepositsPage';
import { RepairListPage } from '@/pages/RepairListPage';
import { apiError, paymentPreview, testCorrection } from '@/test/correctionFixtures';
import { fakeApi, loginAs, Providers } from '@/test/fakeApi';

vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('@/hooks/usePrinter', () => ({ usePrinter: () => ({ printing: false }) }));
vi.mock('@/hooks/useDepositPrinter', () => ({ useDepositPrinter: () => ({ print: vi.fn(), view: null }) }));

const ok = { allowed: true, why: null };
const control = (on: boolean) => ({ billCorrection: false, otherCorrection: on, planLock: false, planLockExempt: null, planLockedForMe: false, version: 1 });
const pay = (over: object = {}) => ({
  id: 'p1', kind: 'RECEIVE', amount: 1000, method: 'CASH', paidAt: '2027-01-01T03:00:00', createdBy: 'a', note: null, correctable: ok, ...over,
});
const deposit = (over: object = {}) => ({
  id: 'd1', depositNo: 'DEP-1', kind: 'RESERVE', status: 'READY', customerName: 'ลูกค้าทดสอบ', customerPhone: null, productName: 'เครื่องทดสอบ',
  agreedPrice: 10000, balance: 1000, dueAtSale: 9000, createdAt: '2027-01-01T03:00:00', payments: [pay()], ...over,
});
const page = (rows: object[]) => ({ content: rows, page: 0, size: 30, totalElements: rows.length, totalPages: 1, last: true });
const session = (movements: object[]) => ({
  id: 's1', sessionNo: 'SHIFT-1', registerName: 'เก๊ะ', openedBy: 'a', openedAt: '2027-01-01T02:00:00', openingFloat: 1000, closedBy: 'a',
  closedAt: null, expectedClose: 1000, actualClose: 1000, variance: 0, note: null, breakdown: null, refundCashTotal: 0, refundTransferTotal: 0,
  netSalesTotal: 0, movements, stockCounts: [],
});
const expense = (over: object = {}) => ({
  id: 'm1', type: 'PAYOUT_EXPENSE', amount: -500, displayAmount: -500, paidFrom: 'REGISTER', referenceType: null, referenceNo: null,
  note: 'ค่าน้ำแข็ง', createdBy: 'a', createdAt: '2027-01-01T03:00:00', correctable: ok, ...over,
});
const applied = { correction: testCorrection({ docType: 'DEPOSIT', docNo: 'DEP-1' }) };

const DEPOSITS = 'GET /device-deposits';
const DEP = 'POST /device-deposits/d1/payments/p1/correction';
const MOVE = 'POST /cash-register/s1/movements/m1/correction';

let view: Mounted;
afterEach(async () => { await view?.unmount(); vi.restoreAllMocks(); localStorage.clear(); sessionStorage.clear(); });

async function show(ui: React.ReactNode, routes: Record<string, unknown>, { on = true, role = 'ADMIN' as 'ADMIN' | 'STAFF' } = {}) {
  loginAs(role);
  const server = fakeApi({ 'GET /money-control': control(on), ...routes });
  view = await mount(<Providers>{ui}</Providers>);
  return server;
}
const code = async (text: string, name = 'ยืนยันแก้ยอด') => {
  await type(field(view.root, 'รหัสความปลอดภัย'), text);
  await click(button(view.root, name));
};

describe('แก้เงินมัดจำ (O1)', () => {
  it('ปิดสวิตช์ หรือไม่ใช่ ADMIN = ไม่มีปุ่ม', async () => {
    await show(<DeviceDepositsPage />, { [DEPOSITS]: [deposit()] }, { on: false });
    expect(view.text()).toContain('รับเงิน (เงินสด)');
    expect(hasButton(view.root, 'แก้ยอด')).toBe(false);
    await view.unmount();
    vi.restoreAllMocks();
    await show(<DeviceDepositsPage />, { [DEPOSITS]: [deposit()] }, { role: 'STAFF' });
    expect(hasButton(view.root, 'แก้ยอด')).toBe(false);
  });

  it('แก้ → ดูก่อน–หลัง → รหัส: เงินต้องพอดีก่อน และส่งครบทุกช่อง', async () => {
    const server = await show(<DeviceDepositsPage />, { [DEPOSITS]: [deposit()], [`${DEP}/preview`]: paymentPreview(), [DEP]: applied });
    await click(button(view.root, 'แก้ยอด'));
    await type(field(view.root, 'ยอดเงิน (บาท)'), '1500');
    expect(view.text()).toContain('เงินที่ใส่ยังขาด 500.00 บาท');
    expect(button(view.root, 'ดูผลก่อนยืนยัน').disabled).toBe(true);
    await type(field(view.root, 'เงินโอน (บาท)'), '500');
    await type(field(view.root, 'หมายเหตุ'), 'กดผิด');
    await click(button(view.root, 'ดูผลก่อนยืนยัน'));
    expect(server.sent(`${DEP}/preview`)[0].body).toEqual({ amount: 1500, cash: 1000, transfer: 500, card: 0, qr: 0 });
    expect(view.text()).toContain('เงินสดที่ควรมี');
    await click(button(view.root, 'ถัดไป ใส่รหัสร้าน'));
    await code('1234');
    const [sent] = server.sent(DEP);
    expect(sent.headers['X-Security-Code']).toBe('1234');
    expect(sent.body).toMatchObject({ amount: 1500, cash: 1000, transfer: 500, check: 'b'.repeat(64), note: 'กดผิด' });
    expect(JSON.stringify(sent.body)).not.toContain('1234');
    expect(view.text()).toContain('แก้แล้ว (แก้ไขครั้งที่ 1)');
  });

  it('เน็ตหลุด = รหัสคำสั่งเดิม · ถูกปฏิเสธ = กลับไปแก้ แล้วใช้รหัสใหม่', async () => {
    let reply: () => unknown = () => { throw apiError(null); };
    const server = await show(<DeviceDepositsPage />, { [DEPOSITS]: [deposit()], [`${DEP}/preview`]: paymentPreview(), [DEP]: () => reply() });
    await click(button(view.root, 'แก้ยอด'));
    await click(button(view.root, 'โอนทั้งหมด'));
    await click(button(view.root, 'ดูผลก่อนยืนยัน'));
    await click(button(view.root, 'ถัดไป ใส่รหัสร้าน'));
    await code('1234');
    expect(view.text()).toContain('ยังไม่รู้ว่าแก้ไปแล้วหรือยัง');
    reply = () => { throw apiError(409, 'ใบนี้เพิ่งเปลี่ยน'); };
    await click(button(view.root, 'ยืนยันอีกครั้ง'));
    expect(view.root.querySelector('[role="alert"]')!.textContent).toContain('ใบนี้เพิ่งเปลี่ยน');
    reply = () => applied;
    await click(button(view.root, 'ดูผลก่อนยืนยัน'));
    await click(button(view.root, 'ถัดไป ใส่รหัสร้าน'));
    await code('1234');
    const keys = server.sent(DEP).map((c) => c.body.requestKey);
    expect(keys).toHaveLength(3);
    expect(keys[1]).toBe(keys[0]);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it('หักในบิลไปแล้ว แก้ได้เฉพาะสด/โอน · รายการที่แก้ไม่ได้บอกเหตุผล', async () => {
    const closed = deposit({ status: 'COMPLETED', payments: [pay(), pay({ id: 'p2', correctable: { allowed: false, why: 'บิลถูกยกเลิกแล้ว' } })] });
    await show(<DeviceDepositsPage />, { [DEPOSITS]: [closed] });
    await click(button(view.root, 'ปิดแล้ว'));
    expect(view.text()).toContain('แก้ไม่ได้: บิลถูกยกเลิกแล้ว');
    await click(button(view.root, 'แก้ยอด'));
    expect(view.text()).toContain('หักในบิลขายไปแล้ว แก้ได้เฉพาะเงินสด/โอน');
    expect(() => field(view.root, 'ยอดเงิน (บาท)')).toThrow();
    await press(active(), 'Escape');
    expect(view.root.querySelector('[role="dialog"]') === null).toBe(true);
    expect(active()?.textContent).toContain('แก้ยอด');
  });
});

describe('แก้เงินงานซ่อมและรายการเก๊ะ (O2, O3)', () => {
  it('งานที่รับเครื่องแล้ว: เลือกรายการ แล้วแก้ต่อ', async () => {
    const ticket = (over: object) => ({
      id: 'r1', ticketNo: 'REP-1', customerName: 'ลูกค้าทดสอบ', deviceModel: 'เครื่องทดสอบ', reportedSymptom: 'จอแตก', repairCost: 1000, depositAmount: 0,
      balanceDue: 0, outsourced: false, receivedAt: '2027-01-01T03:00:00', payments: [pay()], ...over,
    });
    const PATH = 'POST /repair-tickets/r1/payments/p1/correction/preview';
    const server = await show(<RepairListPage />, {
      'GET /repair-tickets': page([ticket({ status: 'PICKED_UP' }), ticket({ id: 'r2', ticketNo: 'REP-2', status: 'DONE' })]), [PATH]: paymentPreview(),
    });
    expect(hasButton(view.root, 'แก้ยอดเงินที่รับ REP-2')).toBe(false);
    await click(button(view.root, 'แก้ยอดเงินที่รับ REP-1'));
    await click(button(view.root.querySelector('[role="dialog"]')!, 'แก้ยอด'));
    await click(button(view.root, 'โอนทั้งหมด'));
    await click(button(view.root, 'ดูผลก่อนยืนยัน'));
    expect(server.sent(PATH)[0].body).toEqual({ amount: 1000, cash: 0, transfer: 1000, card: 0, qr: 0 });
    await press(active(), 'Escape');
    expect(active()?.getAttribute('aria-label')).toBe('แก้ยอดเงินที่รับ REP-1');
  });

  it('รายการเก๊ะ: ส่งยอดติดลบตามทิศเดิม · รายการจากบิลไม่มีปุ่ม', async () => {
    const server = await show(<CashRegisterPage />, {
      'GET /cash-register/current': session([expense(), expense({ id: 'm2', type: 'SALE_CASH', amount: 900, displayAmount: 900, correctable: null })]),
      [`${MOVE}/preview`]: paymentPreview(),
    });
    expect(view.root.querySelectorAll('button').filter((b) => b.textContent.includes('แก้ยอด'))).toHaveLength(1);
    await click(button(view.root, 'แก้ยอด'));
    expect(view.text()).toContain('เงินออกจากเก๊ะเหมือนรายการเดิม');
    await type(field(view.root, 'ยอดเงิน (บาท)'), '450');
    await click(button(view.root, 'ดูผลก่อนยืนยัน'));
    expect(server.sent(`${MOVE}/preview`)[0].body).toEqual({ amount: -450 });
  });

  it('รายการที่แก้แล้ว: ตัวเลขหลักเป็นยอดเดิม บวกกับแถวส่วนต่างแล้วตรงเก๊ะ', async () => {
    await show(<CashRegisterPage />, {
      'GET /cash-register/current': session([
        expense({ displayAmount: -450, correctedAmount: -450 }),
        expense({ id: 'm2', type: 'ADJUSTMENT', amount: 50, displayAmount: 50, referenceType: 'CORRECTION', correctable: null }),
      ]),
    });
    const row = view.root.querySelectorAll('tr').find((r) => r.textContent.includes('จ่ายค่าใช้จ่าย'))!;
    expect(row.textContent).toContain('฿500.00แก้เป็น ฿450.00 แล้ว');
  });

  it('ค่าส่งที่ตาจ่ายแทน: เริ่มจากยอดที่ตาจ่าย ส่งเป็นยอดติดลบ และไม่บอกว่าเงินออกจากเก๊ะ', async () => {
    const server = await show(<CashRegisterPage />, {
      'GET /cash-register/current': session([expense({
        type: 'PAYOUT_SHIPPING', amount: 0, displayAmount: 0, paidFrom: 'OWNER_GRANDPA', referenceType: 'OWNER_SHIPPING', ownerAmount: 80,
      })]),
      [`${MOVE}/preview`]: paymentPreview(),
    });
    await click(button(view.root, 'แก้ยอด'));
    expect((field(view.root, 'ยอดเงิน (บาท)') as unknown as { value: string }).value).toBe('80');
    expect(view.text()).toContain('ตา/ยายจ่ายแทน เงินในเก๊ะไม่เปลี่ยน');
    expect(view.text()).not.toContain('เงินออกจากเก๊ะ');
    await type(field(view.root, 'ยอดเงิน (บาท)'), '65');
    await click(button(view.root, 'ดูผลก่อนยืนยัน'));
    expect(server.sent(`${MOVE}/preview`)[0].body).toEqual({ amount: -65 });
  });

  it('กะที่ปิดแล้ว: แก้ได้จากประวัติเก๊ะ · ปิดสวิตช์ = ไม่มีปุ่ม', async () => {
    const routes = { 'GET /cash-register/sessions': page([session([expense()])]) };
    await show(<CashHistoryPanel />, routes);
    await click(button(view.root, 'แก้รายการเก๊ะ'));
    expect(view.root.querySelector('[role="dialog"]')!.textContent).toContain('จ่ายค่าใช้จ่าย · ค่าน้ำแข็ง');
    await view.unmount();
    vi.restoreAllMocks();
    await show(<CashHistoryPanel />, routes, { on: false });
    expect(hasButton(view.root, 'แก้รายการเก๊ะ')).toBe(false);
  });
});
