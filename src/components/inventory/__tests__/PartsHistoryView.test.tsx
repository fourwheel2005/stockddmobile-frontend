import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PartsHistoryView } from '../PartsHistoryView';
import type { PartsHistory } from '@/types/api';

const parts: PartsHistory = {
  supported: ['BATTERY', 'DISPLAY'], checkedAt: '2026-12-29T03:15:00', checkedBy: 'somchai',
  items: [{ part: 'BATTERY', status: 'UNKNOWN', note: 'ร้านนอก' }, { part: 'DISPLAY', status: 'NO_RECORD', note: null }],
};

describe('PartsHistoryView (FIX-248)', () => {
  it('shows every part with its status, note and who checked', () => {
    const h = renderToStaticMarkup(<PartsHistoryView parts={parts} />);
    for (const t of ['แบตเตอรี่ (Battery)', 'ไม่ทราบประวัติชิ้นส่วน', 'ร้านนอก', 'หน้าจอ (Display)', 'ไม่มีประวัติซ่อม', 'somchai']) expect(h).toContain(t);
  });
  it('says when nobody checked, and nothing when there is nothing to check', () => {
    expect(renderToStaticMarkup(<PartsHistoryView parts={{ ...parts, items: [], checkedAt: null, checkedBy: null }} />))
      .toContain('ยังไม่ได้ตรวจอะไหล่');
    expect(renderToStaticMarkup(<PartsHistoryView parts={{ ...parts, supported: [], items: [] }} />)).toBe('');
    expect(renderToStaticMarkup(<PartsHistoryView parts={undefined} />)).toBe('');
  });
});

it('warns instead of showing an incomplete check or crashing on a new word', () => {
  const partial = { ...parts, items: parts.items.slice(1) };
  expect(renderToStaticMarkup(<PartsHistoryView parts={partial} />)).toContain('ยังไม่ได้ตรวจอะไหล่');
  const newer = { ...parts, items: parts.items.map((i) => ({ ...i, status: 'NEW_WORD' })) };
  expect(renderToStaticMarkup(<PartsHistoryView parts={newer as unknown as PartsHistory} />)).toContain('NEW_WORD');
});
