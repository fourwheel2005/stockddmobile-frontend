import { button, click, mount, settle, type MiniElement, type Mounted } from '@/test/miniDom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { testOrder } from '@/test/correctionFixtures';
import { fakeApi, loginAs, Providers } from '@/test/fakeApi';
import { SalesHistoryPage } from '../SalesHistoryPage';

vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
const printReceipt = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/usePrinter', () => ({ usePrinter: () => ({ printing: false, printReceipt }) }));
vi.mock('@/lib/printer/browserPrintConfirmation', () => ({ printAndConfirmReceipt: vi.fn() }));

const LIST = 'GET /pos/orders';
const page = (...orders: object[]) => ({
  content: orders, page: 0, size: 50, totalElements: orders.length, totalPages: 1, last: true, first: true,
});
const row = (n: number, over: object = {}) => testOrder({ id: `order-${n}`, billNo: `INV-TEST-${n}`, ...over } as never);

let view: Mounted;
afterEach(async () => { await view?.unmount(); vi.useRealTimers(); vi.restoreAllMocks(); });

async function show(routes: Record<string, unknown>) {
  loginAs('ADMIN');
  const server = fakeApi({ 'GET /repair-tickets': page(), ...routes });
  view = await mount(<Providers><SalesHistoryPage /></Providers>);
  return server;
}
const rowOf = (billNo: string) => view.root.querySelectorAll('tr').find((tr) => tr.textContent.includes(billNo)) as MiniElement;
const labelled = (el: MiniElement, label: string) => el.querySelector(`[aria-label="${label}"]`) as MiniElement;

describe('ประวัติการขายกับการแก้ยอดเงิน', () => {
  it('บอกบิลที่กำลังแก้และบิลที่แก้แล้ว · บิลปกติเหมือนเดิม', async () => {
    await show({ [LIST]: page(row(1), row(2, { correctionCount: 2 }), row(3, { correctionPending: true })) });
    expect(rowOf('INV-TEST-1').textContent).not.toMatch(/แก้ยอด/);
    expect(rowOf('INV-TEST-2').textContent).toContain('แก้ยอดแล้ว 2 ครั้ง');
    expect(rowOf('INV-TEST-3').textContent).toContain('กำลังแก้ยอด');

    const taxButton = (billNo: string) => rowOf(billNo).querySelectorAll('button').find((b) => b.className.includes('text-brand-700'))!;
    expect(labelled(rowOf('INV-TEST-1'), 'แก้วันที่ขายบิล INV-TEST-1').disabled).toBe(false);
    expect(taxButton('INV-TEST-1').disabled).toBe(false);
    expect(labelled(rowOf('INV-TEST-3'), 'แก้วันที่ขายบิล INV-TEST-3').disabled).toBe(true);
    expect(taxButton('INV-TEST-3').disabled).toBe(true);
    expect(button(rowOf('INV-TEST-3'), 'ยกเลิกบิล').getAttribute('aria-disabled')).toBe('true');
  });

  it('มีบิลที่รอคำตอบ = โหลดรายการใหม่เอง จนไม่มีแล้วหยุด', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const server = await show({ [LIST]: page(row(3, { correctionPending: true })) });
    server.routes[LIST] = page(row(3, { correctionCount: 1 }));
    vi.advanceTimersByTime(15_000);
    await settle();
    expect(rowOf('INV-TEST-3').textContent).toContain('แก้ยอดแล้ว 1 ครั้ง');
    const asked = server.sent(LIST).length;
    vi.advanceTimersByTime(60_000);
    await settle();
    expect(server.sent(LIST)).toHaveLength(asked);
  });

  it('พิมพ์จากแถวที่ยังเป็นยอดก่อนแก้ = โหลดบิลใหม่ก่อน', async () => {
    let served = 0;
    printReceipt.mockImplementation(async (_id: string, o: { browserPrint: (c: object) => Promise<void> }) =>
      o.browserPrint({ duplicate: true, correctionCount: served }));
    const server = await show({ [LIST]: page(row(1)), 'GET /pos/orders/order-1': row(1, { correctionCount: 1, cashAmount: 1480 }) });
    await click(labelled(rowOf('INV-TEST-1'), 'พิมพ์ใบเสร็จ INV-TEST-1'));
    expect(server.sent('GET /pos/orders/order-1')).toHaveLength(0);   // ไม่เคยแก้ = ใช้แถวเดิม ไม่ถามเพิ่ม
    expect(view.root.querySelector('.receipt-print')?.textContent).not.toContain('แก้ไขครั้งที่');
    served = 1;
    await click(labelled(rowOf('INV-TEST-1'), 'พิมพ์ใบเสร็จ INV-TEST-1'));
    expect(server.sent('GET /pos/orders/order-1')).toHaveLength(1);
    expect(view.root.querySelector('.receipt-print')?.textContent).toContain('แก้ไขครั้งที่ 1');
  });
});
