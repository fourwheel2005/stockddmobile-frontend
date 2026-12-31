import { describe, expect, it } from 'vitest';
import { commandKey, confirmFailure } from '../confirm';
import { apiError } from '@/test/correctionFixtures';

describe('รหัสคำสั่งแก้ (S1)', () => {
  let n = 0;
  const make = () => `key-${(n += 1)}`;

  it('เนื้อหาเดิมใช้รหัสเดิม เนื้อหาเปลี่ยนใช้รหัสใหม่', () => {
    const first = commandKey(null, { cash: 690 }, make);
    expect(commandKey(first, { cash: 690 }, make)).toBe(first);
    expect(commandKey(first, { cash: 700 }, make).key).not.toBe(first.key);
    expect(commandKey(null, { cash: 690 }, make).key).not.toBe(first.key);
  });
});

describe('ผลของการยืนยันที่ไม่สำเร็จ', () => {
  it('ไม่มีคำตอบหรือเซิร์ฟเวอร์ล่ม = ไม่รู้ผล', () => {
    for (const e of [apiError(null), apiError(500), apiError(503, 'ติดต่อระบบสินเชื่อไม่ได้ ลองใหม่'), apiError(408), apiError(429, 'ลองใหม่ภายหลัง'), new Error('x')]) {
      expect(confirmFailure(e)).toBe('UNKNOWN');
    }
  });

  it('รหัสร้านไม่ผ่าน = ใส่ใหม่ได้', () => {
    for (const e of [apiError(403, 'ไม่ผ่าน'), apiError(401), apiError(423), apiError(400, 'รหัสความปลอดภัยไม่ถูกต้อง'), apiError(429, 'กรอกรหัสผิดหลายครั้ง')]) {
      expect(confirmFailure(e)).toBe('CODE');
    }
  });

  it('ระบบไม่ให้แก้ = ปฏิเสธ', () => {
    for (const e of [apiError(409, 'ยอดในสัญญาเปลี่ยนไปแล้ว'), apiError(422, 'ออกใบกำกับภาษีแล้ว'), apiError(400, 'รหัสคำสั่งนี้ใช้กับยอดอื่นไปแล้ว')]) {
      expect(confirmFailure(e)).toBe('REFUSED');
    }
  });
});
