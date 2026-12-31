import { button, click, hasButton, mount, settle, type, type Mounted } from '@/test/miniDom';
import { useEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CashHistoryPanel } from '@/components/cash/CashHistoryPanel';
import { CloseSessionModal } from '@/components/CloseSessionModal';
import { apiError, testCorrection } from '@/test/correctionFixtures';
import { fakeApi, Providers } from '@/test/fakeApi';
import type { CashSessionResponse } from '@/types/api';

vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
vi.mock('@/hooks/usePrinter', () => ({ usePrinter: () => ({ printing: false, printCashSessionSummary: vi.fn() }) }));

// นับสต็อกครบแล้ว — เหลือเงื่อนไขของการแก้บิลอย่างเดียวที่กันการปิดเก๊ะ
vi.mock('@/components/cash/StockCountSection', () => ({
  StockCountSection: ({ onChange }: { onChange: (p: unknown) => void }) => {
    useEffect(() => onChange({ countedNew: 0 }), [onChange]);
    return null;
  },
}));

const LIST = 'GET /cash-register/s1/corrections';
const control = (on: boolean) => ({
  billCorrection: on, otherCorrection: false, planLock: false, planLockExempt: null, planLockedForMe: false, version: 1,
});
const session = (over: Partial<CashSessionResponse> = {}) => ({
  id: 's1', sessionNo: 'SHIFT-1', registerName: 'เก๊ะหลัก', openedBy: 'a', openedAt: '2027-01-01T02:00:00', openingFloat: 1000,
  closedBy: 'a', closedAt: '2027-01-01T12:00:00', expectedClose: 1000, actualClose: 1000, variance: 0, note: null, breakdown: null,
  refundCashTotal: 0, refundTransferTotal: 0, netSalesTotal: 0, movements: [], stockCounts: [], ...over,
}) as unknown as CashSessionResponse;

let view: Mounted;
afterEach(async () => { await view?.unmount(); vi.useRealTimers(); vi.restoreAllMocks(); });

async function closing(list: unknown, on = true) {
  const server = fakeApi({ 'GET /money-control': control(on), [LIST]: list });
  view = await mount(<Providers><CloseSessionModal session={session()} onClose={vi.fn()} /></Providers>);
  return server;
}

describe('บิลที่ถูกแก้ในหน้าปิดเก๊ะ', () => {
  it('แยกของกะนี้กับของกะก่อน และบอกว่ากลุ่มหลังไม่ต้องนับ (C3, C4)', async () => {
    await closing({
      own: [testCorrection({ note: 'กดผิด' })],
      earlier: [testCorrection({ id: 'c2', docType: 'DEPOSIT', docNo: 'DEP-1', sessionNo: 'SHIFT-0', sessionClosed: true, varianceBefore: -2000, varianceAfter: 0 })],
    });
    const seen = view.text();
    expect(seen).toContain('ของกะนี้ (1)รวมในเงินที่ควรมีแล้ว');
    expect(seen).toContain('บิล INV-TEST-1 · แก้ไขครั้งที่ 1');
    expect(seen).toContain('หมายเหตุ: กดผิด');
    expect(seen).toContain('ของกะก่อน แก้ระหว่างกะนี้ (1)ไม่รวมในเงินที่ต้องนับ');
    expect(seen).toContain('ใบมัดจำ DEP-1');
    expect(seen).toContain('กะ SHIFT-0 (ปิดแล้ว)');
    expect(seen).not.toContain('ไม่ได้ระบุ');   // ในสรุปกะแสดงหมายเหตุเฉพาะที่มี
  });

  it('เปิดสวิตช์แต่ไม่มีการแก้', async () => {
    await closing({ own: [], earlier: [] });
    expect(view.text()).toContain('ไม่มีบิลที่ถูกแก้');
  });

  it('ปิดสวิตช์: ไม่มีการแก้ หรือถามไม่ได้ = หน้าเหมือนเดิม · มีการแก้ = ยังแสดง', async () => {
    for (const list of [{ own: [], earlier: [] }, () => { throw apiError(404); }]) {
      await closing(list, false);
      expect(view.text()).not.toContain('บิลที่ถูกแก้');
      await view.unmount();
      vi.restoreAllMocks();
    }
    await closing({ own: [testCorrection()], earlier: [] }, false);
    expect(view.text()).toContain('บิลที่ถูกแก้');
  });

  it('โหลดไม่ได้ต้องบอก', async () => {
    const server = await closing(() => { throw apiError(500, 'ขัดข้อง'); });
    expect(view.text()).toContain('โหลดรายการไม่สำเร็จ');
    server.routes[LIST] = { own: [], earlier: [] };
    await click(button(view.root, 'ลองใหม่'));
    expect(view.text()).toContain('ไม่มีบิลที่ถูกแก้');
  });

  it('มีบิลของกะนี้ที่กำลังแก้ = ปิดเก๊ะไม่ได้จนรู้ผล', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const server = await closing({ own: [testCorrection({ state: 'SENDING' })], earlier: [] });
    await type(view.root.querySelectorAll('input').find((i) => i.getAttribute('type') === 'number')!, '0');
    expect(button(view.root, 'รอผลแก้บิลก่อนปิดเก๊ะ').disabled).toBe(true);
    server.routes[LIST] = { own: [testCorrection()], earlier: [] };
    vi.advanceTimersByTime(5_000);
    await settle();
    expect(hasButton(view.root, 'รอผลแก้บิลก่อนปิดเก๊ะ')).toBe(false);
    expect(view.root.querySelectorAll('button').find((b) => b.className.includes('bg-rose-600'))!.disabled).toBe(false);
  });
});

describe('บิลที่ถูกแก้ในประวัติเก๊ะ', () => {
  const history = async (on: boolean, rows: CashSessionResponse[]) => {
    fakeApi({
      'GET /money-control': control(on), [LIST]: { own: [testCorrection()], earlier: [] },
      'GET /cash-register/sessions': { content: rows, page: 0, size: 30, totalElements: rows.length, totalPages: 1, last: true },
    });
    view = await mount(<Providers><CashHistoryPanel /></Providers>);
  };
  it('ปิดสวิตช์และกะไม่มีการแก้ = ไม่มีปุ่ม', async () => {
    await history(false, [session()]);
    expect(view.text()).toContain('SHIFT-1');
    expect(view.text()).not.toContain('บิลที่ถูกแก้');
  });
  it('เปิดดูรายการของกะได้', async () => {
    await history(false, [session({ correctionCount: 1 })]);
    await click(button(view.root, 'บิลที่ถูกแก้ (1)'));
    expect(view.root.querySelector('[role="dialog"]')?.textContent).toContain('บิล INV-TEST-1');
    await click(button(view.root.querySelector('[role="dialog"]')!, 'ปิด'));
    expect(view.root.querySelector('[role="dialog"]')).toBeNull();
    await view.unmount();
    vi.restoreAllMocks();
    await history(true, [session()]);
    expect(hasButton(view.root, 'บิลที่ถูกแก้')).toBe(true);
  });
});
