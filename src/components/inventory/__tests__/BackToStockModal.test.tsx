import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { BackToStockModal } from '../BackToStockModal';
import type { SerializedItemResponse } from '@/types/api';

const phone = {
  id: 's1', productName: 'iPhone 11', stockCode: 'DD00301', status: 'DEFECTIVE',
  parts: {
    supported: ['BATTERY', 'DISPLAY'], checkedAt: '2026-12-01T03:00:00Z', checkedBy: 'somchai',
    items: [{ part: 'BATTERY', status: 'GENUINE', note: null }, { part: 'DISPLAY', status: 'NO_RECORD', note: null }],
  },
} as unknown as SerializedItemResponse;

function html(item: SerializedItemResponse, required = false) {
  const qc = new QueryClient();
  qc.setQueryData(['store-profile'], { partsRequired: required });
  return renderToStaticMarkup(
    <QueryClientProvider client={qc}><BackToStockModal item={item} onClose={vi.fn()} onDone={vi.fn()} /></QueryClientProvider>);
}

describe('BackToStockModal (FIX-248)', () => {
  it('opens with what was recorded before and asks to look again', () => {
    const h = html(phone);
    expect(h).toContain('iPhone 11');
    expect(h).toMatch(/<option value="GENUINE" selected="">/);
    expect(h).toContain('ตรวจในเครื่องอีกครั้ง');
  });

  it('an unchecked phone may pass while the shop does not insist', () => {
    const unchecked = { ...phone, status: 'PENDING_INTAKE', parts: { ...phone.parts!, items: [], checkedAt: null } } as SerializedItemResponse;
    expect(html(unchecked)).toMatch(/<button[^>]*type="submit"(?![^>]*disabled="")[^>]*>/);
    const strict = html(unchecked, true);
    expect(strict).toMatch(/<button[^>]*type="submit"[^>]*disabled=""[^>]*>|<button[^>]*disabled=""[^>]*type="submit"[^>]*>/);
    expect(strict).toContain('ยังไม่ได้ตรวจประวัติอะไหล่');
  });
});
