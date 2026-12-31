import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { DeviceScanDetailPanel } from '../DeviceScanDetailPanel';

const phone = {
  id: 's1', productName: 'iPhone 13', status: 'IN_STOCK', condition: 'SECOND_HAND', imei: '350000000000001',
  parts: {
    supported: ['BATTERY', 'DISPLAY'], checkedAt: '2026-12-29T03:15:00', checkedBy: 'somchai',
    items: [{ part: 'BATTERY', status: 'NO_RECORD', note: null }, { part: 'DISPLAY', status: 'UNKNOWN', note: 'ร้านนอก' }],
  },
};

const panel = (data: object) => {
  const client = new QueryClient();
  client.setQueryData(['scan-detail', '350000000000001'], data);
  return renderToStaticMarkup(
    <MemoryRouter>
      <QueryClientProvider client={client}>
        <DeviceScanDetailPanel device={{ imei: '350000000000001', serialNumber: null, serialItemId: 's1' }} onClose={() => {}} />
      </QueryClientProvider>
    </MemoryRouter>,
  );
};

describe('DeviceScanDetailPanel (FIX-248)', () => {
  it('shows the parts history of the scanned phone at the till', () => {
    const h = panel(phone);
    for (const t of ['iPhone 13', 'หน้าจอ', 'ไม่ทราบประวัติชิ้นส่วน', 'ร้านนอก']) expect(h).toContain(t);
  });
  it('still opens with a server that does not know the parts yet', () => {
    const h = panel({ ...phone, parts: undefined });
    expect(h).toContain('iPhone 13');
    for (const t of ['หน้าจอ', 'ไม่ทราบประวัติชิ้นส่วน', 'ยังไม่ได้ตรวจอะไหล่']) expect(h).not.toContain(t);
  });
});
