import { SCAN_KEY_GAP_MS } from '@/lib/scanInput';

/**
 * ดักการ "ยิงสแกนลงผิดที่" ในฟอร์มรับเข้า (FIX-238)
 *
 * เครื่องยิงแบบคีย์บอร์ดพิมพ์ลงช่องที่ focus อยู่ ไม่ใช่ช่องที่ตั้งใจ — ถ้า focus ค้างอยู่ในช่อง IMEI ที่ครบ 15 หลักแล้ว
 * (ช่องไม่รับเพิ่ม) หรืออยู่บนปุ่ม/ตัวเลือก/ช่องสี/ราคา ตัวเลขที่ยิงจะหายไปเงียบๆ → รับเข้า 10 เครื่องได้ 9
 * ตัวจับนี้แยก "ยิง" (ตัวอักษรมาถี่ + จบด้วย Enter) ออกจาก "คนพิมพ์" แล้วบอกว่าลงผิดที่หรือไม่
 * ให้ฟอร์มดึงรหัสนั้นมาเป็นเครื่องแถวใหม่แทนการปล่อยหาย
 */

/** ต้องมาถี่ติดกันอย่างน้อยกี่ตัว (IMEI 15 · Serial ~10-12) — สูงกว่าช่องค้นหา เพราะที่นี่จะ "ย้าย" ข้อความ */
export const SCAN_CAPTURE_MIN_CHARS = 8;

export class ScanBurstDetector {
  private chars: string[] = [];
  private lastAt = Number.NEGATIVE_INFINITY;

  /** รับตัวอักษร 1 ตัว · คืน true เมื่อเป็นตัวแรกของชุดใหม่ (ผู้เรียกควรจำค่าช่องก่อนพิมพ์ไว้) */
  push(char: string, at: number): boolean {
    const fresh = this.chars.length === 0 || at - this.lastAt > SCAN_KEY_GAP_MS;
    if (fresh) this.chars = [];
    this.chars.push(char);
    this.lastAt = at;
    return fresh;
  }

  /** กด Enter: คืนรหัสถ้าชุดล่าสุดเป็นการยิงสแกน (ถี่ + ยาวพอ) ไม่ใช่ก็ null · ล้างชุดเสมอ */
  finish(at: number): string | null {
    const code = this.chars.join('');
    const scanned = this.chars.length >= SCAN_CAPTURE_MIN_CHARS && at - this.lastAt <= SCAN_KEY_GAP_MS;
    this.reset();
    return scanned ? code : null;
  }

  reset(): void {
    this.chars = [];
    this.lastAt = Number.NEGATIVE_INFINITY;
  }
}

/**
 * ชนิดของจุดที่การยิงไปลง
 * - accept: ช่องยิงสแกน (รับเสมอ)
 * - identity: ช่อง IMEI/Serial ของแถวเครื่อง (รับเฉพาะตอนยังว่าง)
 * - row: ช่องอื่นในแถวเครื่อง (สี/ความจุ/ราคา/มือ ฯลฯ)
 * - free-text: ช่องข้อความทั่วไปนอกแถว (ใบกำกับ/หมายเหตุ/ซื้อมาจาก) — อาจตั้งใจยิงเอกสาร จึงไม่แตะ
 * - other: ปุ่ม / ตัวเลือก / ช่องตัวเลข / ไม่มีอะไร focus
 */
export type ScanTargetKind = 'accept' | 'identity' | 'row' | 'free-text' | 'other';

/** ส่วนของ Element ที่ใช้ตัดสิน — แยกไว้ให้ทดสอบได้โดยไม่ต้องมี DOM */
export interface ScanTargetLike {
  tagName: string;
  getAttribute(name: string): string | null;
  closest(selector: string): unknown;
}

const TEXT_INPUT_TYPES = new Set(['', 'text', 'search', 'tel', 'url', 'email', 'password']);

export function classifyScanTarget(target: ScanTargetLike | null): ScanTargetKind {
  if (!target) return 'other';
  const mark = target.getAttribute('data-scan');
  if (mark === 'accept') return 'accept';
  if (mark === 'identity') return 'identity';
  if (target.closest('[data-scan="row"]')) return 'row';
  const tag = target.tagName.toUpperCase();
  if (tag === 'TEXTAREA') return 'free-text';
  if (tag === 'INPUT' && TEXT_INPUT_TYPES.has((target.getAttribute('type') ?? '').toLowerCase())) return 'free-text';
  return 'other';
}

/** true = การยิงครั้งนี้ลงผิดที่ → ฟอร์มต้องดึงรหัสมาเป็นเครื่องแถวใหม่ (ไม่ปล่อยหาย) */
export function isMisdirectedScan(info: { kind: ScanTargetKind; valueAtStart: string }): boolean {
  switch (info.kind) {
    case 'accept':
    case 'free-text':
      return false;
    case 'identity':
      return info.valueAtStart.trim() !== '';
    default:
      return true;
  }
}
