import { describe, expect, it } from 'vitest';
import {
  SCAN_CAPTURE_MIN_CHARS, ScanBurstDetector, classifyScanTarget, isMisdirectedScan, type ScanTargetLike,
} from '@/lib/scanCapture';

/** จำลองเครื่องยิง: ตัวอักษรห่างกัน gapMs แล้วตามด้วย Enter */
function scan(detector: ScanBurstDetector, code: string, startAt: number, gapMs = 8): string | null {
  let at = startAt;
  for (const char of code) {
    detector.push(char, at);
    at += gapMs;
  }
  return detector.finish(at);
}

const el = (tagName: string, attrs: Record<string, string> = {}, insideRow = false): ScanTargetLike => ({
  tagName,
  getAttribute: (name) => attrs[name] ?? null,
  closest: (selector) => (insideRow && selector === '[data-scan="row"]' ? {} : null),
});

describe('ScanBurstDetector — แยก "ยิงสแกน" ออกจาก "คนพิมพ์" (FIX-238)', () => {
  it('reads a fast burst that ends with Enter as one scanned code', () => {
    expect(scan(new ScanBurstDetector(), '350000000000029', 1000)).toBe('350000000000029');
  });

  it('ignores a person typing — the gaps are far longer than a scanner', () => {
    expect(scan(new ScanBurstDetector(), '350000000000029', 1000, 120)).toBeNull();
  });

  it('ignores short bursts so a quick word plus Enter is never taken for a scan', () => {
    const short = '1'.repeat(SCAN_CAPTURE_MIN_CHARS - 1);
    expect(scan(new ScanBurstDetector(), short, 1000)).toBeNull();
  });

  it('keeps only the fast run when slow typing comes right before the scan', () => {
    const detector = new ScanBurstDetector();
    detector.push('9', 0);
    detector.push('9', 400);
    expect(scan(detector, 'F2LXK0ABCDEF', 1000)).toBe('F2LXK0ABCDEF');
  });

  it('reports the first key of each burst so the caller can snapshot the field', () => {
    const detector = new ScanBurstDetector();
    expect(detector.push('3', 0)).toBe(true);
    expect(detector.push('5', 8)).toBe(false);
    expect(detector.push('7', 500)).toBe(true);
  });

  it('does not treat Enter pressed long after the last key as the end of a scan', () => {
    const detector = new ScanBurstDetector();
    let at = 0;
    for (const char of '350000000000029') { detector.push(char, at); at += 8; }
    expect(detector.finish(at + 2000)).toBeNull();
  });

  it('starts clean after every Enter', () => {
    const detector = new ScanBurstDetector();
    scan(detector, '350000000000011', 0);
    expect(detector.finish(500)).toBeNull();
    expect(scan(detector, '350000000000029', 1000)).toBe('350000000000029');
  });
});

describe('classifyScanTarget + isMisdirectedScan — ยิงลงผิดที่ต้องไม่หายเงียบ (FIX-238)', () => {
  const misdirected = (target: ScanTargetLike | null, valueAtStart = '') =>
    isMisdirectedScan({ kind: classifyScanTarget(target), valueAtStart });

  it('lets a scan into the scan box through', () => {
    expect(misdirected(el('INPUT', { 'data-scan': 'accept' }), 'anything')).toBe(false);
  });

  it('lets a scan into an empty IMEI/Serial field through', () => {
    expect(misdirected(el('INPUT', { 'data-scan': 'identity' }, true), '')).toBe(false);
  });

  it('catches a scan into an IMEI field that already holds a device — the old silent loss', () => {
    expect(misdirected(el('INPUT', { 'data-scan': 'identity' }, true), '350000000000011')).toBe(true);
  });

  it('catches a scan while a button has focus (e.g. right after "เพิ่มเครื่องอีกตัว")', () => {
    expect(misdirected(el('BUTTON'))).toBe(true);
  });

  it('catches a scan into the colour/price/condition fields of a device row', () => {
    expect(misdirected(el('INPUT', { type: 'text' }, true), 'Pink')).toBe(true);
    expect(misdirected(el('INPUT', { type: 'number' }, true))).toBe(true);
    expect(misdirected(el('SELECT', {}, true))).toBe(true);
  });

  it('catches a scan into a number field or select outside the rows, and with nothing focused', () => {
    expect(misdirected(el('INPUT', { type: 'number' }))).toBe(true);
    expect(misdirected(el('SELECT'))).toBe(true);
    expect(misdirected(el('BODY'))).toBe(true);
    expect(misdirected(null)).toBe(true);
  });

  it('leaves free-text fields outside the rows alone (invoice no., note, supplier)', () => {
    expect(misdirected(el('INPUT', { type: 'text' }), 'INV-')).toBe(false);
    expect(misdirected(el('INPUT'))).toBe(false);
    expect(misdirected(el('TEXTAREA'))).toBe(false);
  });
});
