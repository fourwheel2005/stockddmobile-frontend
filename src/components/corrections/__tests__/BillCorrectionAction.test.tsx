import { button, click, field, hasButton, mount, type MiniElement, type Mounted } from '@/test/miniDom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiError, correctionInfo, testOrder } from '@/test/correctionFixtures';
import { fakeApi, loginAs, Providers, WhereAmI } from '@/test/fakeApi';
import { BillCorrectionAction } from '../BillCorrectionAction';

vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));

const INFO = 'GET /pos/orders/order-1/correction';
const control = (billCorrection: boolean) => ({
  billCorrection, otherCorrection: false, planLock: false, planLockExempt: null, planLockedForMe: false, version: 1,
});

let view: Mounted;
afterEach(async () => { await view?.unmount(); vi.restoreAllMocks(); });

async function show({ on = true, info = correctionInfo() as unknown, path = '/pos/orders/order-1', order = testOrder() } = {}) {
  const server = fakeApi({ 'GET /money-control': control(on), [INFO]: info });
  view = await mount(<Providers path={path}><BillCorrectionAction order={order} /><WhereAmI /></Providers>);
  return { server, url: () => view.root.querySelector('output')!.textContent };
}
const open = () => view.root.querySelector('[role="dialog"]') as MiniElement | null;

describe('ปุ่มแก้ไขบิล', () => {
  it('ปิดสวิตช์ = ไม่มีปุ่ม และไม่ถามระบบเรื่องการแก้', async () => {
    loginAs('ADMIN');
    const { server } = await show({ on: false });
    expect(hasButton(view.root, 'แก้ไขบิล')).toBe(false);
    expect(server.sent(INFO)).toHaveLength(0);
  });

  it('มีเฉพาะ ADMIN (รวมเจ้าของร้าน)', async () => {
    for (const role of ['MANAGER', 'STAFF'] as const) {
      loginAs(role);
      const { server } = await show();
      expect(hasButton(view.root, 'แก้ไขบิล')).toBe(false);
      expect(server.sent(INFO)).toHaveLength(0);
      await view.unmount();
      vi.restoreAllMocks();
    }
    loginAs('FREEDOM');
    await show();
    expect(button(view.root, 'แก้ไขบิล').disabled).toBe(false);
    await click(button(view.root, 'แก้ไขบิล'));
    expect(open()?.textContent).toContain('แก้ไขบิล INV-TEST-1');
  });

  it('บิลที่แก้ไม่ได้: ปุ่มปิด และเหตุผลเขียนอยู่ข้างปุ่ม', async () => {
    loginAs('ADMIN');
    await show({ info: correctionInfo({ allowed: false, blocked: 'ออกใบกำกับภาษีแล้ว ใช้ใบลดหนี้' }) });
    const b = button(view.root, 'แก้ไขบิล');
    expect(b.disabled).toBe(true);
    expect(view.root.querySelector(`[id="${b.getAttribute('aria-describedby')}"]`)?.textContent).toBe('ออกใบกำกับภาษีแล้ว ใช้ใบลดหนี้');
    expect(hasButton(view.root, 'ลองใหม่')).toBe(false);
  });

  it('ติดต่อระบบสินเชื่อไม่ได้: บอกเหตุผลและลองใหม่ได้', async () => {
    loginAs('ADMIN');
    const { server } = await show({ info: correctionInfo({ allowed: false, contractProblem: 'ติดต่อระบบสินเชื่อไม่ได้ ลองใหม่' }) });
    expect(button(view.root, 'แก้ไขบิล').disabled).toBe(true);
    expect(view.text()).toContain('ติดต่อระบบสินเชื่อไม่ได้');
    server.routes[INFO] = correctionInfo();
    await click(button(view.root, 'ลองใหม่'));
    expect(button(view.root, 'แก้ไขบิล').disabled).toBe(false);
  });

  it('ถามระบบไม่สำเร็จ: ปุ่มปิดพร้อมเหตุผล', async () => {
    loginAs('ADMIN');
    await show({ info: () => { throw apiError(500, 'เซิร์ฟเวอร์ขัดข้อง'); } });
    expect(button(view.root, 'แก้ไขบิล').disabled).toBe(true);
    expect(view.text()).toContain('เซิร์ฟเวอร์ขัดข้อง');
    expect(hasButton(view.root, 'ลองใหม่')).toBe(true);
  });

  it('ระหว่าง "กำลังแก้" ไม่มีปุ่ม', async () => {
    loginAs('ADMIN');
    const { server } = await show({ order: testOrder({ correctionPending: true }) });
    expect(hasButton(view.root, 'แก้ไขบิล')).toBe(false);
    expect(server.sent(INFO)).toHaveLength(0);
  });
});

describe('ลิงก์จากระบบสินเชื่อ (?edit=1)', () => {
  const path = '/pos/orders/order-1?edit=1&down=3990.00&monthly=1890.00&months=12&from=x';

  it('เปิดหน้าต่างพร้อมยอดใหม่ และล้างลิงก์เมื่อปิด', async () => {
    loginAs('ADMIN');
    const { url } = await show({ path });
    expect((field(view.root, 'เงินดาวน์') as unknown as { value: string }).value).toBe('3990');
    expect(url()).toContain('edit=1');
    await click(button(view.root, 'ยกเลิก'));
    expect(open()).toBeNull();
    expect(url()).toBe('/pos/orders/order-1?from=x');   // เหลือเฉพาะส่วนที่ไม่ใช่ของลิงก์แก้บิล
    await click(button(view.root, 'แก้ไขบิล'));   // เปิดเองทีหลัง = เริ่มจากยอดของบิล
    expect((field(view.root, 'เงินดาวน์') as unknown as { value: string }).value).toBe('2990');
  });

  it('บิลที่แก้ไม่ได้ ไม่เปิดหน้าต่าง แต่บอกเหตุผล', async () => {
    loginAs('ADMIN');
    await show({ path, info: correctionInfo({ allowed: false, blocked: 'บิลนี้ยกเลิกแล้ว' }) });
    expect(open()).toBeNull();
    expect(view.text()).toContain('บิลนี้ยกเลิกแล้ว');
  });

  it('ไม่ใช่ ADMIN หรือยังไม่เปิดสวิตช์ บอกให้รู้', async () => {
    loginAs('STAFF');
    await show({ path });
    expect(view.text()).toContain('แก้ไขบิลได้เฉพาะ ADMIN');
    await view.unmount();
    vi.restoreAllMocks();
    loginAs('ADMIN');
    await show({ path, on: false });
    expect(view.text()).toContain('ยังไม่ได้เปิดสวิตช์');
    expect(open()).toBeNull();
  });
});
