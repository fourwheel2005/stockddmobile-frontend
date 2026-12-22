import { describe, expect, it } from 'vitest';
import { cleanPhoneInput, phoneDigits, phoneProblem } from '@/lib/phone';

describe('phoneProblem (FIX-245)', () => {
  it.each(['0812345678', '081-234-5678', ' 081 234 5678 '])('accepts %s', (v) => {
    expect(phoneProblem(v)).toBeNull();
  });

  it('blank is fine unless required', () => {
    expect(phoneProblem('')).toBeNull();
    expect(phoneProblem(null)).toBeNull();
    expect(phoneProblem('', true)).toBe('กรอกเบอร์โทร (10 หลัก)');
  });

  it.each([
    ['095597512', 'เบอร์โทรต้องมี 10 หลัก (ตอนนี้ 9 หลัก)'],
    ['357205927877310', 'เบอร์โทรต้องขึ้นต้นด้วย 0'],
    ['08123456789', 'เบอร์โทรต้องมี 10 หลัก (ตอนนี้ 11 หลัก)'],
    ['เสนาะผล', 'เบอร์โทรใส่ได้เฉพาะตัวเลข'],
    ['8123456789', 'เบอร์โทรต้องขึ้นต้นด้วย 0'],
    ['+66812345678', 'เบอร์โทรใส่ได้เฉพาะตัวเลข'],
  ])('rejects %s', (v, msg) => {
    expect(phoneProblem(v)).toBe(msg);
  });
});

describe('cleanPhoneInput', () => {
  it('keeps digits only and stops at 10', () => {
    expect(cleanPhoneInput('081-234-5678')).toBe('0812345678');
    expect(cleanPhoneInput('357205927877310')).toBe('3572059278');
    expect(cleanPhoneInput('ab08c1')).toBe('081');
  });
  it('shop phones keep dashes but still stop at 10 digits', () => {
    expect(cleanPhoneInput('088-818-8385', true)).toBe('088-818-8385');
    expect(cleanPhoneInput('088-818-83851', true)).toBe('088-818-8385');
    expect(cleanPhoneInput('-088', true)).toBe('088');
  });
  it('phoneDigits strips separators', () => {
    expect(phoneDigits(' 088-818 8385')).toBe('0888188385');
  });
});
