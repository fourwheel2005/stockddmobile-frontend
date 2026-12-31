import { button, click, hasButton, mount, settle, type Mounted } from '@/test/miniDom';
import { Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Correction } from '@/api/corrections';
import { correctionInfo, testCorrection, testOrder } from '@/test/correctionFixtures';
import { fakeApi, loginAs, Providers } from '@/test/fakeApi';
import { OrderDetailPage } from '../OrderDetailPage';

const toastError = vi.hoisted(() => vi.fn());
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: toastError }) }));
vi.mock('@/hooks/usePrinter', () => ({ usePrinter: () => ({ printing: false, printReceipt: vi.fn(async () => undefined) }) }));

const ORDER = 'GET /pos/orders/order-1';
const HISTORY = 'GET /pos/orders/order-1/corrections';
const control = (billCorrection: boolean) => ({
  billCorrection, otherCorrection: false, planLock: false, planLockExempt: null, planLockedForMe: false, version: 1,
});
/** มีรายการพิมพ์เอง 1 รายการ เพื่อให้มีปุ่ม "แก้ทุน" ด้วย */
const items = [{ id: 'line-1', sku: null, productName: 'เคสทดสอบ', custom: true, imei: null, serialNumber: null, quantity: 1, sellPrice: 590, lineTotal: 590 }];
const bill = (over: object = {}) => testOrder({ items, ...over } as never);

let view: Mounted;
afterEach(async () => { await view?.unmount(); vi.useRealTimers(); vi.restoreAllMocks(); toastError.mockClear(); });

async function show(routes: Record<string, unknown>) {
  const server = fakeApi({ 'GET /pos/orders/order-1/returns': [], 'GET /money-control': control(false), ...routes });
  view = await mount(
    <Providers path="/pos/orders/order-1"><Routes><Route path="/pos/orders/:id" element={<OrderDetailPage />} /></Routes></Providers>);
  return server;
}

describe('หน้าบิลกับการแก้ยอดเงิน', () => {
  it('ปิดสวิตช์และไม่เคยแก้ = หน้าเหมือนเดิม ไม่ถามประวัติ', async () => {
    loginAs('ADMIN');
    const server = await show({ [ORDER]: bill() });
    expect(view.text()).toContain('INV-TEST-1');
    for (const absent of ['แก้ไขบิล', 'ประวัติแก้ยอดเงิน', 'กำลังแก้']) expect(view.text()).not.toContain(absent);
    expect(button(view.root, 'แก้ทุน').disabled).toBe(false);
    expect(server.calls.map((c) => c.url).sort()).toEqual(['/money-control', '/pos/orders/order-1', '/pos/orders/order-1/returns']);
  });

  it('ประวัติยังอยู่แม้ปิดสวิตช์ และพนักงานเห็นได้ (H2)', async () => {
    loginAs('STAFF');
    await show({
      [ORDER]: bill({ correctionCount: 2 }),
      [HISTORY]: [
        testCorrection({
          id: 'c2', editNo: 2, note: 'พนักงานกดผิด', contractNumber: 'ทดสอบ-1', toContractNumber: 'ทดสอบ-2',
          sessionClosed: true, varianceBefore: -2000, varianceAfter: 0,
        }),
        testCorrection({ id: 'c1', editNo: 1, cashDelta: 0, changes: [{ label: 'ยอดต่องวด', from: '1,890.00', to: '1,990.00' }] }),
      ],
    });
    const seen = view.text();
    expect(seen).toContain('ประวัติแก้ยอดเงิน');
    expect(seen.indexOf('แก้ไขครั้งที่ 2')).toBeLessThan(seen.indexOf('แก้ไขครั้งที่ 1'));
    expect(seen).toContain('แอดมินทดสอบ');
    expect(seen).toContain('เงินสดจาก 3,480.00 เป็น 1,480.00');
    expect(seen).toContain('กะ SHIFT-TEST-1 (ปิดแล้ว) · เงินสดในเก๊ะ −2,000.00 บาท · ขาด/เกิน ขาด 2,000.00 → ตรง');
    expect(seen).toContain('ย้ายจากสัญญา ทดสอบ-1 ไปสัญญา ทดสอบ-2');
    expect(seen).toContain('หมายเหตุ: พนักงานกดผิด');
    expect(seen).toContain('เงินสดในเก๊ะไม่เปลี่ยน');
    expect(seen).toContain('หมายเหตุ: ไม่ได้ระบุ');
    expect(hasButton(view.root, 'แก้ไขบิล')).toBe(false);
  });

  it('กำลังแก้: อธิบาย ปิดปุ่มอื่น แล้วอัปเดตเองเมื่อรู้ผล', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    loginAs('ADMIN');
    const server = await show({
      'GET /money-control': control(true),
      'GET /pos/orders/order-1/correction': correctionInfo({ allowed: false, blocked: 'กำลังแก้', pending: true }),
      [ORDER]: bill({ correctionPending: true }), [HISTORY]: [testCorrection({ state: 'SENDING' })],
    });
    expect(view.root.querySelector('[role="status"]')?.textContent).toContain('กำลังแก้');
    expect(view.text()).toContain('หน้านี้อัปเดตเองเมื่อรู้ผล');
    expect(hasButton(view.root, 'แก้ไขบิล')).toBe(false);
    expect(button(view.root, 'แก้ทุน').disabled).toBe(true);
    await click(button(view.root, 'ยกเลิกบิล'));
    expect(toastError).toHaveBeenCalledWith(expect.stringContaining('กำลังแก้ยอดเงิน'), expect.anything());

    server.routes[ORDER] = bill({ correctionCount: 1, cashAmount: 1480, transferAmount: 2000 });
    server.routes[HISTORY] = [testCorrection()];
    vi.advanceTimersByTime(4_000);
    await settle(8);
    expect(view.text()).toContain('แก้บิลเสร็จแล้ว (แก้ไขครั้งที่ 1)');
    expect(hasButton(view.root, 'พิมพ์ใบเสร็จใหม่')).toBe(true);
    expect(button(view.root, 'แก้ทุน').disabled).toBe(false);
    expect(hasButton(view.root, 'แก้ไขบิล')).toBe(true);

    const asked = server.sent(ORDER).length;
    vi.advanceTimersByTime(60_000);
    await settle();
    expect(server.sent(ORDER)).toHaveLength(asked);   // รู้ผลแล้วไม่ถามซ้ำ
  });

  it('ระบบสินเชื่อไม่ให้แก้: บอกเหตุผล บิลเป็นยอดเดิม', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    loginAs('STAFF');
    const refused: Correction = testCorrection({ state: 'REFUSED', problem: 'มีเงินเข้าสัญญานี้ระหว่างที่แก้' });
    const server = await show({ [ORDER]: bill({ correctionPending: true }), [HISTORY]: [testCorrection({ state: 'SENDING' })] });
    server.routes[ORDER] = bill();
    server.routes[HISTORY] = [refused];
    vi.advanceTimersByTime(4_000);
    await settle(8);
    expect(view.root.querySelector('[role="alert"]')?.textContent).toContain('ไม่ได้แก้ บิลยังเป็นยอดเดิมมีเงินเข้าสัญญานี้ระหว่างที่แก้');
  });

  it('โหลดประวัติของบิลที่ถูกแก้ไม่ได้ ต้องบอก ไม่ใช่เงียบ', async () => {
    loginAs('STAFF');
    const server = await show({ [ORDER]: bill({ correctionCount: 1 }), [HISTORY]: () => { throw new Error('เครือข่ายขัดข้อง'); } });
    expect(view.text()).toContain('โหลดประวัติแก้ยอดเงินไม่สำเร็จ');
    server.routes[HISTORY] = [testCorrection()];
    await click(button(view.root, 'ลองใหม่'));
    expect(view.text()).toContain('แก้ไขครั้งที่ 1');
  });

  it('รับเป็น QR อย่างเดียวก็ต้องเห็นยอด', async () => {
    loginAs('ADMIN');
    await show({ [ORDER]: bill({ cashAmount: 1480, transferAmount: 0, qrAmount: 2000 }) });
    expect(view.text()).toContain('โอน / QR฿2,000.00');
  });
});
