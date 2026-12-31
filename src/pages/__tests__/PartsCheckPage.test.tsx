import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { api } from '@/api/client';
import { inventoryApi } from '@/api/inventory';
import { navItems } from '@/components/AppShell';
import { PartsCheckModal } from '@/components/inventory/PartsCheckModal';
import { PartsCheckPage, emptyText, partsCheckKey } from '@/pages/PartsCheckPage';
import type { PartsCheckItem, PartsCheckList } from '@/types/api';

const phone: PartsCheckItem = {
  id: 'p1', version: 4, productName: 'iPhone 11', deviceColor: 'ดำ', deviceStorage: '128GB', modelNumber: 'MJXR4ZP/A',
  serialNumber: 'R662XRHFXJ', imei: '358184144517075', stockCode: 'DD00053', batteryHealth: 88, branchName: 'สาขาหลัก',
  parts: { supported: ['BATTERY', 'DISPLAY'], items: [], checkedAt: null, checkedBy: null },
};
const checked: PartsCheckItem = {
  ...phone, id: 'p2', stockCode: 'DD00054', modelNumber: null, batteryHealth: null,
  parts: {
    supported: ['BATTERY', 'DISPLAY'], checkedAt: '2026-12-29T03:15:00Z', checkedBy: 'somchai',
    items: [{ part: 'BATTERY', status: 'USED', note: null }, { part: 'DISPLAY', status: 'CANNOT_CHECK', note: 'จอไม่ติด' }],
  },
};
const listOf = (content: PartsCheckItem[]): PartsCheckList => ({
  counts: { unchecked: 41, checked: 7, all: 48 },
  page: { content, page: 0, size: 50, totalElements: content.length, totalPages: 1, last: true },
});

function pageHtml(list?: PartsCheckList) {
  const qc = new QueryClient();
  if (list) qc.setQueryData(partsCheckKey('UNCHECKED', 0, '', null), list);
  return renderToStaticMarkup(<QueryClientProvider client={qc}><PartsCheckPage /></QueryClientProvider>);
}
const modalHtml = (item: PartsCheckItem) => renderToStaticMarkup(
  <QueryClientProvider client={new QueryClient()}><PartsCheckModal item={item} onClose={vi.fn()} /></QueryClientProvider>);

describe('PartsCheckPage (FIX-250)', () => {
  it('opens on the phones nobody checked yet, with a count on every tab', () => {
    const h = pageHtml(listOf([phone]));
    expect(h).toMatch(/aria-pressed="true"[^>]*>ยังไม่ได้ตรวจ <span[^>]*>41</);
    expect(h).toMatch(/aria-pressed="false"[^>]*>ตรวจแล้ว <span[^>]*>7</);
    expect(h).toMatch(/aria-pressed="false"[^>]*>ทั้งหมด <span[^>]*>48</);
  });

  it('tells what the staff needs to find the phone', () => {
    const h = pageHtml(listOf([phone]));
    for (const t of ['iPhone 11', 'ดำ · 128GB', 'MJXR4ZP/A', 'R662XRHFXJ', '358184144517075', 'DD00053', '88%',
      'ยังไม่ได้ตรวจอะไหล่', 'บันทึกประวัติซ่อม']) expect(h).toContain(t);
  });

  it('sums up a checked phone and offers to correct it', () => {
    const h = pageHtml(listOf([checked]));
    expect(h).toContain('แบตเตอรี่ (Battery): ใช้แล้ว · หน้าจอ (Display): ตรวจไม่ได้');
    expect(h).toContain('โดย somchai');
    expect(h).toContain('aria-label="แก้ไขประวัติซ่อม DD00054"');
  });

  it('says why the list is empty', () => {
    expect(pageHtml(listOf([]))).toContain('ตรวจครบทุกเครื่องแล้ว');
    expect(emptyText('UNCHECKED', '3581')).toContain('ไม่พบเครื่องที่ตรงกับ "3581"');
    expect(pageHtml()).toContain('กำลังโหลด');
  });

  it('is in the menu and behind the route of the people who may edit a phone', () => {
    const entry = navItems.find((n) => n.to === '/parts-check');
    expect(entry?.label).toBe('ประวัติซ่อม / อะไหล่');
    expect(entry?.roles).toEqual(navItems.find((n) => n.to === '/inventory')?.roles);
    const app = readFileSync(resolve(__dirname, '../../App.tsx'), 'utf8');
    const backOffice = app.slice(app.indexOf("roles={['ADMIN', 'MANAGER']}"), app.indexOf("roles={['ADMIN']}"));
    expect(backOffice).toContain('path="/parts-check"');
  });
});

describe('PartsCheckModal (FIX-250)', () => {
  const submit = /<button[^>]*type="submit"[^>]*>/;

  it('shows the phone and waits for every part', () => {
    const h = modalHtml(phone);
    for (const t of ['R662XRHFXJ', '358184144517075', 'MJXR4ZP/A', 'ต้องเลือกครบทุกชิ้น']) expect(h).toContain(t);
    expect(h.match(/<select/g)).toHaveLength(2);
    expect(h.match(submit)![0]).toContain('disabled=""');
  });

  it('opens a checked phone ready to save, with an older status still selected', () => {
    const h = modalHtml(checked);
    expect(h).toMatch(/<option value="CANNOT_CHECK" selected="">ตรวจไม่ได้/);
    expect(h).toContain('value="จอไม่ติด"');
    expect(h.match(submit)![0]).not.toContain('disabled');
  });

  it('sends only the parts and the version it was opened with', async () => {
    const patch = vi.spyOn(api, 'patch').mockResolvedValue({ data: checked });
    await inventoryApi.updateParts('p2', 4, { items: checked.parts.items });
    expect(patch).toHaveBeenCalledWith('/inventory/serials/p2/parts', { version: 4, parts: { items: checked.parts.items } });
    patch.mockRestore();
  });
});
