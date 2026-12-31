import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { PartsHistoryFields } from '../PartsHistoryFields';
import type { PartsForm } from '@/lib/partsHistory';
import type { PartsRule } from '@/hooks/usePartsRule';
import type { PartsHistory } from '@/types/api';

const rule = (extra: Partial<PartsRule> = {}): PartsRule => ({
  supported: ['BATTERY', 'DISPLAY'], required: false, loading: false, failed: false, retry: vi.fn(), ...extra,
});
const html = (r: PartsRule, value: PartsForm = {}) =>
  renderToStaticMarkup(<PartsHistoryFields rule={r} value={value} onChange={vi.fn()} />);

describe('PartsHistoryFields (FIX-248)', () => {
  it('asks only for the parts of the model', () => {
    const h = html(rule());
    expect(h.match(/<select/g)).toHaveLength(2);
    expect(h).toContain('aria-label="สถานะแบตเตอรี่ (Battery)"');
    expect(h).not.toContain('แผงวงจรหลัก');
    expect(h).toContain('ไม่มีประวัติซ่อมทุกชิ้น');
  });

  it('offers only the words of the shop (FIX-250)', () => {
    const options = [...html(rule({ supported: ['LOGIC_BOARD'] })).matchAll(/<option[^>]*>([^<]*)</g)].map((m) => m[1]);
    expect(options).toEqual(['— เลือก —', 'ใช้แล้ว', 'ของแท้', 'ไม่ทราบประวัติชิ้นส่วน', 'ไม่มีประวัติซ่อม']);
  });

  it('keeps an older status of this phone on offer, even after another one was picked', () => {
    const saved = {
      supported: ['BATTERY', 'DISPLAY'], checkedAt: null, checkedBy: null,
      items: [{ part: 'BATTERY', status: 'UNFINISHED', note: null }, { part: 'DISPLAY', status: 'USED', note: null }],
    } as PartsHistory;
    const opened = html(rule(), { BATTERY: { status: 'UNFINISHED', note: '' } });
    expect(opened).toMatch(/<option value="UNFINISHED" selected="">ซ่อมยังไม่เสร็จ/);
    const changed = renderToStaticMarkup(<PartsHistoryFields rule={rule()} saved={saved} onChange={vi.fn()}
                                                             value={{ BATTERY: { status: 'USED', note: '' } }} />);
    expect(changed.match(/value="UNFINISHED"/g)).toHaveLength(1);
  });

  it('is not shown for a phone without parts history', () => {
    expect(html(rule({ supported: [] }))).toBe('');
  });

  it('says whether the shop insists', () => {
    expect(html(rule())).toContain('ไม่บังคับ');
    expect(html(rule({ required: true }))).toContain('ต้องกรอกครบ');
  });

  it('asks for the reason when a part cannot be checked', () => {
    expect(html(rule(), { DISPLAY: { status: 'CANNOT_CHECK', note: '' } })).toMatch(/placeholder="เหตุผล[^"]*"[^>]*aria-invalid="true"|aria-invalid="true"[^>]*placeholder="เหตุผล/);
    expect(html(rule(), { DISPLAY: { status: 'CANNOT_CHECK', note: 'จอไม่ติด' } })).not.toContain('aria-invalid="true"');
  });

  it('offers to try again when the list could not be loaded', () => {
    const h = html(rule({ supported: [], failed: true }));
    expect(h).toContain('ลองใหม่');
    expect(h).not.toContain('<select');
  });
});

it('keeps a new status visible until the shop changes it', () => {
  const value = { BATTERY: { status: 'NEW_WORD', note: '' } } as unknown as PartsForm;
  expect(html(rule(), value)).toContain('NEW_WORD');
});
