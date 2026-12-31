import { afterEach, describe, expect, it, vi } from 'vitest';
import { correctionsApi } from '@/api/corrections';
import { moneyControlApi, type MoneyControl } from '@/api/moneyControl';
import { apiError, testCorrection } from '@/test/correctionFixtures';
import { correctionsForPrint } from '../shift';

const control = (over: Partial<MoneyControl> = {}): MoneyControl => ({
  billCorrection: false, otherCorrection: false, planLock: false, planLockExempt: null, planLockedForMe: false, version: 1, ...over,
});
const NONE = { own: [], earlier: [] };
const SOME = { own: [], earlier: [testCorrection()] };

afterEach(() => vi.restoreAllMocks());
function server(list: unknown, switches: unknown) {
  const answer = (v: unknown) => (v instanceof Error ? Promise.reject(v) : Promise.resolve(v));
  vi.spyOn(correctionsApi, 'ofShift').mockReturnValue(answer(list) as never);
  vi.spyOn(moneyControlApi, 'get').mockReturnValue(answer(switches) as never);
  return correctionsForPrint('s1');
}

describe('หัวข้อบิลที่ถูกแก้ในใบสรุป', () => {
  it('ปิดสวิตช์และไม่มีการแก้ = ไม่พิมพ์ · มีการแก้ = พิมพ์แม้ปิดสวิตช์แล้ว', async () => {
    expect(await server(NONE, control())).toBeNull();
    expect(await server(SOME, control())).toEqual(SOME);
    expect(await server(NONE, control({ otherCorrection: true }))).toEqual(NONE);
  });
  it('โหลดไม่ได้ต้องบอก เว้นแต่รู้ว่าปิดสวิตช์หรือ backend ยังไม่มีเรื่องนี้', async () => {
    expect(await server(apiError(500), control({ billCorrection: true }))).toBe('UNREADABLE');
    expect(await server(apiError(null), apiError(null))).toBe('UNREADABLE');
    expect(await server(apiError(500), control())).toBeNull();
    expect(await server(apiError(404), apiError(404))).toBeNull();
  });
});
