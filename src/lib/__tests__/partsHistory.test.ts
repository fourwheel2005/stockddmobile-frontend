import { describe, expect, it } from 'vitest';
import {
  allNoRecord, needsPartsAtIntake, partsFormFrom, partsProblem, partsRowsProblem, partsRequest, partsSummary, statusesFor,
} from '@/lib/partsHistory';
import type { PartsHistory, PhonePart, SerializedItemResponse } from '@/types/api';

const IPHONE_11: PhonePart[] = ['BATTERY', 'DISPLAY'];
const saved: PartsHistory = {
  supported: IPHONE_11,
  items: [{ part: 'BATTERY', status: 'GENUINE', note: 'เปลี่ยนที่ศูนย์' }, { part: 'DISPLAY', status: 'NO_RECORD', note: null }],
  checkedAt: '2026-12-29T03:15:00Z', checkedBy: 'somchai',
};

describe('parts history (FIX-248)', () => {
  it('offers four statuses, plus an older one the phone already has (FIX-250)', () => {
    const four = ['USED', 'GENUINE', 'UNKNOWN', 'NO_RECORD'];
    expect(statusesFor().map((s) => s.value)).toEqual(four);
    expect(statusesFor('USED', '', undefined).map((s) => s.value)).toEqual(four);
    expect(statusesFor('UNVERIFIED', 'UNVERIFIED').map((s) => s.value)).toEqual([...four, 'UNVERIFIED']);
    expect(statusesFor('CANNOT_CHECK', 'USED').at(-1)).toEqual({ value: 'CANNOT_CHECK', label: 'ตรวจไม่ได้' });
  });

  it('sends nothing when nobody checked, and the shop does not insist', () => {
    expect(partsProblem({}, IPHONE_11, false)).toBeNull();
    expect(partsRequest({}, IPHONE_11)).toBeUndefined();
  });

  it('names the parts still missing when the shop insists', () => {
    expect(partsProblem({}, IPHONE_11, true)).toContain('แบตเตอรี่ (Battery), หน้าจอ (Display)');
  });

  it('refuses a half-filled set even when the shop does not insist', () => {
    const problem = partsProblem({ BATTERY: { status: 'GENUINE', note: '' } }, IPHONE_11, false);
    expect(problem).toContain('หน้าจอ');
    expect(problem).not.toContain('แบตเตอรี่');
  });

  it('a note without a status is half-filled too', () => {
    expect(partsProblem({ BATTERY: { status: '', note: 'x' } }, IPHONE_11, false)).toContain('แบตเตอรี่ (Battery), หน้าจอ (Display)');
  });

  it('needs a reason for "cannot check"', () => {
    const form = { ...allNoRecord(IPHONE_11), DISPLAY: { status: 'CANNOT_CHECK' as const, note: '  ' } };
    expect(partsProblem(form, IPHONE_11, false)).toMatch(/เหตุผล.*หน้าจอ/);
    expect(partsProblem({ ...form, DISPLAY: { status: 'CANNOT_CHECK', note: 'จอไม่ติด' } }, IPHONE_11, true)).toBeNull();
  });

  it('one tap fills every part of the model, and no other', () => {
    expect(partsRequest(allNoRecord(IPHONE_11), IPHONE_11)).toEqual({
      items: [{ part: 'BATTERY', status: 'NO_RECORD', note: null }, { part: 'DISPLAY', status: 'NO_RECORD', note: null }],
    });
  });

  it('one tap keeps the notes and what was already chosen', () => {
    const form = allNoRecord(IPHONE_11, { BATTERY: { status: 'UNKNOWN', note: 'ร้านนอก' } });
    expect(form.BATTERY).toEqual({ status: 'UNKNOWN', note: 'ร้านนอก' });
    expect(form.DISPLAY).toEqual({ status: 'NO_RECORD', note: '' });
  });

  it('leaves out parts the model does not show (the model was changed after typing)', () => {
    const form = { ...allNoRecord(IPHONE_11), LOGIC_BOARD: { status: 'UNKNOWN' as const, note: '' } };
    expect(partsRequest(form, IPHONE_11)?.items.map((i) => i.part)).toEqual(IPHONE_11);
    expect(partsRequest(form, [])).toBeUndefined();
    expect(partsProblem(form, [], true)).toBeNull();
  });

  it('names the phone on the screen that is not finished', () => {
    const rule = { supported: IPHONE_11, required: true, loading: false };
    const done = allNoRecord(IPHONE_11);
    expect(partsRowsProblem([{ no: 1, form: done }, { no: 3, form: {} }, { no: 4, form: undefined }], rule))
      .toBe('เครื่องที่ 3: ยังไม่ได้ตรวจประวัติอะไหล่: แบตเตอรี่ (Battery), หน้าจอ (Display)');
    expect(partsRowsProblem([{ no: 1, form: done }], rule)).toBeNull();
    // ร่างที่ค้างจากรุ่นก่อนไม่มีช่องนี้
    expect(partsRowsProblem([{ no: 1, form: undefined }], { ...rule, required: false })).toBeNull();
  });

  it('asks at "back to stock": never checked, or back from a repair or a customer', () => {
    const item = (status: string, parts: PartsHistory | null | undefined) =>
      ({ status, parts }) as unknown as SerializedItemResponse;
    const unchecked = { ...saved, items: [] };
    expect(needsPartsAtIntake(item('PENDING_INTAKE', unchecked))).toBe(true);
    expect(needsPartsAtIntake(item('PENDING_INTAKE', saved))).toBe(false);   // กรอกไว้ในหน้าแก้ไขแล้ว
    expect(needsPartsAtIntake(item('DEFECTIVE', saved))).toBe(true);         // ซ่อมแล้วอะไหล่อาจเปลี่ยน
    expect(needsPartsAtIntake(item('RETURNED', saved))).toBe(true);
    expect(needsPartsAtIntake(item('DEFECTIVE', { ...saved, supported: [], items: [] }))).toBe(false);   // iPad / มือ 1
    expect(needsPartsAtIntake(item('DEFECTIVE', undefined))).toBe(false);    // เซิร์ฟเวอร์รุ่นเก่า
  });

  it('waits for the list of parts before saving', () => {
    const rule = { supported: [], required: false, loading: true };
    expect(partsRowsProblem([{ no: 1, form: {} }], rule)).toContain('กำลังโหลด');
    expect(partsRowsProblem([], rule)).toBeNull();   // มีแต่มือ 1
  });

  it('never drops typed values because the list of parts could not be loaded', () => {
    const rule = { supported: [], required: false, loading: false, failed: true };
    expect(partsRowsProblem([{ no: 2, form: allNoRecord(IPHONE_11) }], rule)).toMatch(/เครื่องที่ 2.*ลองใหม่/);
    expect(partsRowsProblem([{ no: 1, form: {} }], rule)).toBeNull();                         // ไม่ได้กรอก และร้านไม่บังคับ
    expect(partsRowsProblem([{ no: 1, form: {} }], { ...rule, required: true })).toContain('ลองใหม่');
  });

  it('round-trips what was saved', () => {
    expect(partsRequest(partsFormFrom(saved), IPHONE_11)).toEqual({ items: saved.items });
    expect(partsFormFrom(null)).toEqual({});
  });

  it('summary: unchecked, all clean, or the parts that were changed', () => {
    expect(partsSummary({ ...saved, items: [], checkedAt: null })).toEqual({ text: 'ยังไม่ได้ตรวจอะไหล่', tone: 'warn' });
    expect(partsSummary(saved)).toEqual({ text: 'แบตเตอรี่ (Battery): ของแท้', tone: 'info' });
    expect(partsSummary({ ...saved, items: saved.items.map((i) => ({ ...i, status: 'NO_RECORD' })) }))
      .toEqual({ text: 'ไม่มีประวัติซ่อมทุกชิ้น', tone: 'ok' });
    expect(partsSummary({ ...saved, supported: [], items: [] })).toBeNull();
    expect(partsSummary(undefined)).toBeNull();
  });
});

describe('incomplete answers from Stock', () => {
  it('never calls an unchecked battery clean or lets it bypass intake', () => {
    const display = saved.items[1]!;
    for (const items of [[display], [display, display]]) {
      const parts = { ...saved, items };
      expect(partsSummary(parts)).toEqual({ text: 'ยังไม่ได้ตรวจอะไหล่', tone: 'warn' });
      expect(needsPartsAtIntake({ status: 'PENDING_INTAKE', parts } as SerializedItemResponse)).toBe(true);
    }
  });

  it('warns about a status from a newer Stock', () => {
    const items = saved.items.map((i) => ({ ...i, status: 'NEW_WORD' }));
    expect(partsSummary({ ...saved, items } as unknown as PartsHistory)?.tone).toBe('warn');
  });
});
