import { button, click, field, mount, type, type Mounted } from '@/test/miniDom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiError } from '@/test/correctionFixtures';
import { fakeApi, loginAs, Providers } from '@/test/fakeApi';
import { MoneyControlCard } from '../MoneyControlCard';

vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const off = { billCorrection: false, otherCorrection: false, planLock: false, planLockExempt: null, planLockedForMe: false, version: 4 };
const GET = 'GET /money-control';
const PUT = 'PUT /money-control';

let view: Mounted;
afterEach(async () => { await view?.unmount(); vi.restoreAllMocks(); });

async function show(routes: Record<string, unknown>) {
  const server = fakeApi(routes);
  view = await mount(<Providers><MoneyControlCard /></Providers>);
  return server;
}

describe('สวิตช์แก้ยอดเงินในหน้าข้อมูลร้าน', () => {
  it('ผู้จัดการไม่เห็น', async () => {
    loginAs('MANAGER');
    const server = await show({ [GET]: off });
    expect(view.text()).toBe('');
    expect(server.calls).toHaveLength(0);
  });

  it('ADMIN เปิดสวิตช์และใส่บัญชีของระบบสินเชื่อ', async () => {
    loginAs('ADMIN');
    const server = await show({ [GET]: off, [PUT]: (call: { body: object }) => ({ ...off, ...call.body, version: 5 }) });
    expect(button(view.root, 'บันทึกสวิตช์').disabled).toBe(true);
    for (const text of ['ปุ่มแก้ไขบิลหายไป แต่บิลที่แก้แล้วและประวัติยังอยู่', 'รายการที่แก้แล้วยังอยู่', 'พนักงานพิมพ์ยอดเองได้เหมือนเดิม']) {
      expect(view.text()).toContain(text);
    }
    await click(field(view.root, 'แก้บิล'));
    await click(field(view.root, 'ล็อกแผนผ่อนที่ POS'));
    expect(view.text()).toContain('ยังไม่ได้ใส่บัญชีของระบบสินเชื่อ');
    expect(field(view.root, 'บัญชีที่ระบบสินเชื่อใช้ออกบิล').getAttribute('maxLength')).toBe('50');   // backend รับไม่เกินนี้
    await type(field(view.root, 'บัญชีที่ระบบสินเชื่อใช้ออกบิล'), ' contract-bot ');
    expect(view.text()).not.toContain('ยังไม่ได้ใส่บัญชีของระบบสินเชื่อ');
    await click(button(view.root, 'บันทึกสวิตช์'));

    expect(server.sent(PUT)[0].body).toEqual({
      billCorrection: true, otherCorrection: false, planLock: true, planLockExempt: 'contract-bot', version: 4,
    });
    expect((field(view.root, 'แก้บิล') as unknown as { checked: boolean }).checked).toBe(true);
    expect(button(view.root, 'บันทึกสวิตช์').disabled).toBe(true);   // บันทึกแล้ว ไม่มีอะไรค้าง
  });

  it('บันทึกไม่ผ่าน: สิ่งที่เลือกไว้ยังอยู่ และโหลดรุ่นล่าสุดมาเทียบ', async () => {
    loginAs('ADMIN');
    const server = await show({ [GET]: off, [PUT]: () => { throw apiError(409, 'มีคนบันทึกก่อนแล้ว'); } });
    await click(field(view.root, 'แก้บิล'));
    server.routes[GET] = { ...off, version: 9 };
    await click(button(view.root, 'บันทึกสวิตช์'));
    expect((field(view.root, 'แก้บิล') as unknown as { checked: boolean }).checked).toBe(true);
    await click(button(view.root, 'บันทึกสวิตช์'));
    expect(server.sent(PUT)[1].body.version).toBe(9);
  });

  it('backend รุ่นก่อนไม่มีสวิตช์ = หน้าเหมือนเดิม · ขัดข้อง = บอกและลองใหม่ได้', async () => {
    loginAs('ADMIN');
    await show({ [GET]: () => { throw apiError(404); } });
    expect(view.text()).toBe('');
    await view.unmount();
    vi.restoreAllMocks();
    const server = await show({ [GET]: () => { throw apiError(500, 'ขัดข้อง'); } });
    expect(view.text()).toContain('โหลดสวิตช์การแก้ยอดเงินไม่สำเร็จ');
    server.routes[GET] = off;
    await click(button(view.root, 'ลองใหม่'));
    expect(view.text()).toContain('ล็อกแผนผ่อนที่ POS');
  });
});
