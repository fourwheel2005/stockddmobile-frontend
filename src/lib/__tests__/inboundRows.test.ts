import { describe, expect, it } from 'vitest';
import { blankRowNumbers, confirmBlankRowsMessage, hasIdentity, placeScannedCodes } from '@/lib/inboundRows';

interface Row { imei: string; serialNumber: string; color: string }
const row = (imei = '', serialNumber = '', color = 'Pink'): Row => ({ imei, serialNumber, color });
const clone = (last: Row | undefined): Row => row('', '', last?.color ?? '');

describe('แถวเครื่องในฟอร์มรับเข้า — ไม่ทิ้งแถวเงียบๆ (FIX-238)', () => {
  it('a row counts as a device only when it has an IMEI or a Serial', () => {
    expect(hasIdentity(row('350000000000011'))).toBe(true);
    expect(hasIdentity(row('', 'F2LXK0ABCDEF'))).toBe(true);
    expect(hasIdentity(row('   ', '  '))).toBe(false);
    expect(hasIdentity({ imei: null, serialNumber: undefined })).toBe(false);
  });

  it('keeps a Serial-only row even when the IMEI is whitespace', () => {
    expect(hasIdentity(row('  ', 'F2LXK0ABCDEF'))).toBe(true);
  });

  it('names every row that would be left out, by its number on screen', () => {
    const rows = [row('350000000000011'), row(), row('350000000000029'), row()];
    expect(blankRowNumbers(rows)).toEqual([2, 4]);
  });

  it('reports nothing when every row is filled, or when the form is still empty', () => {
    expect(blankRowNumbers([row('350000000000011'), row('', 'SN1')])).toEqual([]);
    expect(blankRowNumbers([row()])).toEqual([]);
  });

  it('asks before leaving blank rows out and states how many devices will be saved', () => {
    const message = confirmBlankRowsMessage([2, 4], 9);
    expect(message).toContain('แถวที่ 2, 4');
    expect(message).toContain('9 เครื่อง');
  });
});

describe('placeScannedCodes — รหัสที่ยิงต้องได้แถวเสมอ (FIX-238)', () => {
  it('fills the first blank row, then adds rows cloned from the last one', () => {
    const rows = [row('350000000000011', '', 'Blue'), row('', '', 'Blue')];
    const next = placeScannedCodes(rows, ['350000000000029', '350000000000037'], 'imei', clone);
    expect(next.map((r) => r.imei)).toEqual(['350000000000011', '350000000000029', '350000000000037']);
    expect(next[2].color).toBe('Blue');
  });

  it('writes to Serial for products without an IMEI (iPad)', () => {
    const next = placeScannedCodes([row()], ['F2LXK0ABCDEF'], 'serialNumber', clone);
    expect(next).toEqual([row('', 'F2LXK0ABCDEF')]);
  });

  it('never changes the rows passed in', () => {
    const rows = [row()];
    placeScannedCodes(rows, ['350000000000029'], 'imei', clone);
    expect(rows).toEqual([row()]);
  });
});
