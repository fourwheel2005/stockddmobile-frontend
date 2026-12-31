import { active, button, click, field, hasButton, mount, press, settle, type, MiniElement, type Mounted } from '@/test/miniDom';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BillCorrectionInfo } from '@/api/corrections';
import type { BillPrefill } from '@/lib/corrections/billCorrection';
import {
  apiError, billPreview, cashBill, cashInfo, collectionInfo, contractFigures, contractPreview, contractSide, correctionInfo,
  installmentBill, linkedContract, testCorrection, testOrder,
} from '@/test/correctionFixtures';
import { fakeApi, Providers } from '@/test/fakeApi';
import type { SalesOrderResponse } from '@/types/api';
import { BillCorrectionModal } from '../BillCorrectionModal';

vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn() }) }));
// เครื่องพิมพ์จำลอง: ไม่มีเครื่องพิมพ์ความร้อน → พิมพ์ผ่านเบราว์เซอร์ และเซิร์ฟเวอร์บอกว่าบิลถูกแก้ 1 ครั้ง
const printReceipt = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/usePrinter', () => ({ usePrinter: () => ({ printing: false, printReceipt }) }));
vi.mock('@/lib/printer/browserPrintConfirmation', () => ({ printAndConfirmReceipt: vi.fn() }));

const PREVIEW = 'POST /pos/orders/order-1/correction/preview';
const CONFIRM = 'POST /pos/orders/order-1/correction';
const applied = { state: 'APPLIED', message: null, order: testOrder({ correctionCount: 1 }), correction: testCorrection() };

let view: Mounted;
afterEach(async () => { await view?.unmount(); vi.restoreAllMocks(); });

function Opener({ info, order, prefill }: { info: BillCorrectionInfo; order: SalesOrderResponse; prefill: BillPrefill | null }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>เปิดหน้าต่าง</button>
      {open && <BillCorrectionModal order={order} info={info} prefill={prefill} onClose={() => setOpen(false)} />}
    </>
  );
}

async function openDialog(routes: Record<string, unknown>, {
  info = correctionInfo(), order = testOrder(), prefill = null as BillPrefill | null,
} = {}) {
  const server = fakeApi(routes);
  view = await mount(<Providers><Opener info={info} order={order} prefill={prefill} /></Providers>);
  await click(button(view.root, 'เปิดหน้าต่าง'));
  const dialog = () => view.root.querySelector('[role="dialog"]') as MiniElement;
  return { server, dialog, next: () => button(view.root, 'ดูผลก่อนยืนยัน') };
}

/** สด 3,480 → สด 1,480 โอน 2,000 แล้วไปถึงขั้นใส่รหัส */
async function toCodeStep(typed = { cash: '1480', transfer: '2000' }) {
  await type(field(view.root, 'เงินสด'), typed.cash);
  await type(field(view.root, 'เงินโอน'), typed.transfer);
  await click(button(view.root, 'ดูผลก่อนยืนยัน'));
  await click(button(view.root, 'ถัดไป ใส่รหัสร้าน'));
}
async function confirmWith(code: string) {
  await type(field(view.root, 'รหัสความปลอดภัยของร้าน'), code);
  await click(view.root.querySelectorAll('button').find((b) => b.type === 'submit')!);
}

describe('แก้ไขบิล: แก้ตัวเลข → ก่อน–หลัง → รหัสร้าน', () => {
  it('แก้การแบ่งสด/โอนจนจบ', async () => {
    const { server, next } = await openDialog({ [PREVIEW]: billPreview(), [CONFIRM]: applied });

    expect(view.text()).toContain('ยังไม่ได้แก้อะไร');
    await type(field(view.root, 'เงินสด'), '1480');
    expect(view.text()).toContain('ขาด2,000.00 บาท');
    expect(next().disabled).toBe(true);
    await type(field(view.root, 'เงินโอน'), '2000');
    expect(view.text()).toContain('รับครบพอดี');
    await type(field(view.root, 'หมายเหตุ'), ' ลูกค้าโอนมา ');
    await click(next());

    expect(server.sent(PREVIEW)[0].body).toEqual({
      down: null, months: null, monthly: null, amount: null, discount: null, shippingFee: null, lines: null,
      cash: 1480, transfer: 2000, card: 0, qr: 0, tendered: null, contractId: null, toContractId: null,
    });
    const seen = view.text();
    expect(seen).toContain('จาก 3,480.00 เป็น 1,480.00');
    expect(seen).toContain('กะ SHIFT-TEST-1เปิดอยู่');
    expect(seen).toContain('−2,000.00 บาท');
    expect(seen).toContain('จาก 13,480.00 เป็น 11,480.00');
    expect(seen).toContain('ไม่แก้สัญญาซ้ำ');
    expect(seen).not.toContain('ยอดที่นับจริงไม่เปลี่ยน');   // กะยังเปิด

    await click(button(view.root, 'ถัดไป ใส่รหัสร้าน'));
    expect(active()?.getAttribute('type')).toBe('password');
    await confirmWith('1234');

    const [sent] = server.sent(CONFIRM);
    expect(sent.headers['X-Security-Code']).toBe('1234');
    expect(sent.body).toMatchObject({ cash: 1480, transfer: 2000, check: 'a'.repeat(64), note: 'ลูกค้าโอนมา' });
    expect(sent.body.requestKey).toMatch(/^[0-9a-f-]{36}$/);
    expect(view.text()).toContain('แก้บิล INV-TEST-1 แล้ว (แก้ไขครั้งที่ 1)');
  });

  it('แก้เสร็จแล้วพิมพ์ใบเสร็จใหม่ได้ เป็นยอดใหม่พร้อมครั้งที่แก้', async () => {
    printReceipt.mockImplementation(async (_id: string, o: { openDrawer: boolean; browserPrint: (c: object) => Promise<void> }) => {
      expect(o.openDrawer).toBe(false);
      await o.browserPrint({ duplicate: true, correctionCount: 1 });
    });
    const { server } = await openDialog({
      [PREVIEW]: billPreview(), [CONFIRM]: applied,
      'GET /pos/orders/order-1': testOrder({ correctionCount: 1, cashAmount: 1480, transferAmount: 2000 }),
    });
    await toCodeStep();
    await confirmWith('1234');
    await click(button(view.root, 'พิมพ์ใบเสร็จใหม่'));
    expect(printReceipt).toHaveBeenCalledWith('order-1', expect.anything());
    expect(server.sent('GET /pos/orders/order-1')).toHaveLength(1);   // หน้าจอยังถือบิลก่อนแก้ → โหลดใหม่ก่อนพิมพ์
    const paper = document.body.querySelector('.receipt-print')!.textContent;
    expect(paper).toContain('แก้ไขครั้งที่ 1');
    expect(paper).toContain('เงินโอน:฿2,000.00');
    expect(view.root.querySelector('.receipt-print')).toBeNull();   // อยู่นอกหน้าต่าง
  });

  it('คำเตือนจากระบบสินเชื่อแสดงตามข้อความ ไม่ขึ้นกับรหัส และย้ำอีกครั้งหลังแก้', async () => {
    const messages = ['สัญญาที่จบแล้วจะกลับมาผ่อนต่อ', 'คำเตือนแบบใหม่ที่หน้าจอไม่รู้จัก'];
    await openDialog({
      [PREVIEW]: billPreview({ contract: contractPreview({
        warnings: [{ code: 'REOPENS', message: messages[0] }, { code: 'SOMETHING_NEW', message: messages[1] }],
      }) }),
      [CONFIRM]: applied,
    });
    await type(field(view.root, 'เงินสด'), '1480');
    await type(field(view.root, 'เงินโอน'), '2000');
    await click(button(view.root, 'ดูผลก่อนยืนยัน'));
    for (const m of messages) expect(view.root.querySelector('[role="alert"]')!.textContent).toContain(m);
    await click(button(view.root, 'ถัดไป ใส่รหัสร้าน'));
    await confirmWith('1234');
    for (const m of messages) expect(view.text()).toContain(m);
  });

  it('กะที่ปิดแล้ว สัญญา และคำเตือนขึ้นก่อนยืนยัน', async () => {
    const late = { code: 'LATE', message: 'หลังแก้ สัญญาจะค้าง 1 งวด ลูกค้าอาจได้ข้อความทวงหรือโดนล็อกเครื่อง' };
    const signed = { code: 'SIGNED', message: 'ยอดเปลี่ยนหลังเซ็น ควรพิมพ์และเซ็นใหม่' };
    await openDialog({
      [PREVIEW]: billPreview({
        drawer: { sessionNo: 'SHIFT-OLD', closed: true, cashDelta: -2000, expectedBefore: 9000, expectedAfter: 7000, varianceBefore: -2000, varianceAfter: 0 },
        warnings: [late],
        contract: contractPreview({
          warnings: [late, signed],
          contract: contractSide({
            after: contractFigures({ paid: 4670, owed: 18010, lateFee: 150, lateRows: 1, lateDays: 3 }),
            rows: [
              { seq: 3, label: 'ค่างวด#2', dueDate: '2026-12-29', amountFrom: 1890, amountTo: 1890, paidFrom: 1890, paidTo: 890, feeFrom: 0, feeTo: 150 },
              { seq: 13, label: 'ค่างวด#12', dueDate: '2027-11-05', amountFrom: 1890, amountTo: null, paidFrom: 0, paidTo: 0, feeFrom: 0, feeTo: 0 },
            ],
            receipts: [{ no: 1, amountFrom: 2990, amountTo: 1990 }],
          }),
        }),
      }),
    });
    await type(field(view.root, 'เงินสด'), '1480');
    await type(field(view.root, 'เงินโอน'), '2000');
    await click(button(view.root, 'ดูผลก่อนยืนยัน'));

    const alert = view.root.querySelector('[role="alert"]')!.textContent;
    expect(alert).toContain('โดนล็อกเครื่อง');
    expect(alert).toContain('เซ็นใหม่');
    expect(alert.split('โดนล็อกเครื่อง')).toHaveLength(2);   // คำเตือนเดียวกันไม่ขึ้นซ้ำ
    const seen = view.text();
    expect(seen).toContain('กะ SHIFT-OLDปิดแล้ว');
    expect(seen).toContain('จาก ขาด 2,000.00 เป็น ตรง');
    expect(seen).toContain('ยอดที่นับจริงไม่เปลี่ยน · ไม่กระทบเงินของกะวันนี้');
    expect(seen).toContain('ยอดคงเหลือจาก 17,010.00 เป็น 18,010.00');
    expect(seen).toContain('ค่าปรับจาก 0.00 เป็น 150.00');
    expect(seen).toContain('ตัดงวดนี้ออก');
    expect(seen).toContain('ใบเสร็จที่ 1จาก 2,990.00 เป็น 1,990.00');
  });

  it('ยอดที่ระบบคิดได้ไม่ตรงกับที่ใส่ = อยู่ขั้นเดิมและบอกยอดใหม่', async () => {
    const { next } = await openDialog({
      [PREVIEW]: billPreview({ after: installmentBill({ due: 3500 }), balanced: false, difference: -20, contract: null, check: null }),
    });
    await type(field(view.root, 'เงินสด'), '1480');
    await type(field(view.root, 'เงินโอน'), '2000');
    await click(next());

    expect(view.text()).toContain('ระบบคิดยอดที่ต้องรับใหม่แล้ว');
    expect(view.text()).toContain('ขาด20.00 บาท');
    expect(next().disabled).toBe(true);
  });

  it('บิลที่มี VAT: ราคาเปลี่ยนแล้วให้ระบบคิดยอดจริง', async () => {
    const f = cashBill({ grandTotal: 2878.3, due: 2878.3, cash: 2878.3, paid: 2878.3 });
    const { server, next } = await openDialog({
      [PREVIEW]: billPreview({ after: cashBill({ due: 2771.3 }), balanced: false, difference: 7, contract: null, check: null }),
    }, { info: cashInfo({ figures: f }), order: testOrder({ paymentMethod: 'CASH', vatAmount: 188.3 }) });
    await type(field(view.root, 'ส่วนลด'), '100');
    expect(next().disabled).toBe(false);   // หน้าจอคิด VAT เองไม่ได้
    await click(next());
    expect(server.sent(PREVIEW)).toHaveLength(1);
    expect(view.text()).toContain('ต้องรับ2,771.30 บาท');
    await type(field(view.root, 'เงินสด'), '2771.30');
    expect(view.text()).toContain('รับครบพอดี');
  });
});

describe('รหัสคำสั่งแก้: ส่งซ้ำได้โดยไม่แก้ซ้ำ', () => {
  it('เน็ตหลุดแล้วกดยืนยันอีกครั้ง ใช้รหัสเดิม', async () => {
    let answers = 0;
    const { server } = await openDialog({
      [PREVIEW]: billPreview(), [CONFIRM]: () => { answers += 1; if (answers === 1) throw apiError(null); return applied; },
    });
    await toCodeStep();
    await confirmWith('1234');
    expect(view.text()).toContain('ยังไม่รู้ว่าแก้ไปแล้วหรือยัง');
    expect(view.text()).toContain('ระบบจะไม่แก้ซ้ำ');

    await click(button(view.root, 'ยืนยันอีกครั้ง'));
    const [first, second] = server.sent(CONFIRM);
    expect(second.body).toEqual(first.body);
    expect(view.text()).toContain('แก้ไขครั้งที่ 1');
  });

  it('ถูกปฏิเสธ = เห็นเหตุผล ต้องดูผลใหม่ และใช้รหัสใหม่', async () => {
    let answers = 0;
    const { server } = await openDialog({
      [PREVIEW]: billPreview(),
      [CONFIRM]: () => { answers += 1; if (answers === 1) throw apiError(409, 'มีเงินเข้าสัญญานี้ระหว่างที่แก้ ดูผลใหม่ก่อน'); return applied; },
    });
    await toCodeStep();
    await confirmWith('1234');
    expect(view.text()).toContain('ยังไม่ได้แก้บิลมีเงินเข้าสัญญานี้ระหว่างที่แก้ ดูผลใหม่ก่อน');
    expect((field(view.root, 'เงินโอน') as unknown as { value: string }).value).toBe('2000');   // ตัวเลขที่พิมพ์ไว้ยังอยู่

    await click(button(view.root, 'ดูผลก่อนยืนยัน'));
    await click(button(view.root, 'ถัดไป ใส่รหัสร้าน'));
    await confirmWith('1234');
    expect(server.sent(PREVIEW)).toHaveLength(2);
    const [first, second] = server.sent(CONFIRM);
    expect(second.body.requestKey).not.toBe(first.body.requestKey);
    expect(view.text()).toContain('แก้ไขครั้งที่ 1');
  });

  it('ดูผลแล้วถูกปฏิเสธ = เลื่อนไปที่เหตุผลทุกครั้ง · ระหว่างส่งโฟกัสไม่หลุดจากหน้าต่าง', async () => {
    let answer: (e: Error) => void = () => undefined;
    const { dialog, next } = await openDialog({ [PREVIEW]: () => new Promise((_, no) => { answer = no; }) });
    await type(field(view.root, 'เงินสด'), '1480');
    await type(field(view.root, 'เงินโอน'), '2000');
    for (const why of ['กะนี้กำลังปิด', 'กะนี้กำลังปิด']) {
      await click(next());
      expect(active()!.disabled).toBe(false);   // ปุ่มที่กดปิดไปแล้ว เบราว์เซอร์จะปล่อยโฟกัสออกนอกหน้าต่าง
      expect(dialog().contains(active())).toBe(true);
      const scrolled = vi.spyOn(MiniElement.prototype, 'scrollIntoView');
      answer(apiError(409, why));
      await settle();
      expect(active()!.textContent).toContain(why);
      expect(scrolled).toHaveBeenCalled();
      scrolled.mockRestore();
    }
  });

  it('ยืนยันแล้วถูกปฏิเสธ ไม่รู้ผล หรือรหัสผิด = โฟกัสไปที่ข้อความหรือช่องที่ต้องทำต่อ', async () => {
    let error = apiError(403, 'รหัสความปลอดภัยไม่ถูกต้อง');
    await openDialog({ [PREVIEW]: billPreview(), [CONFIRM]: () => { throw error; } });
    await toCodeStep();
    await confirmWith('1234');
    expect(active()!.getAttribute('type')).toBe('password');
    error = apiError(null);
    await confirmWith('1234');
    expect(active()!.textContent).toContain('ยังไม่รู้ว่าแก้ไปแล้วหรือยัง');
    error = apiError(409, 'มีเงินเข้าสัญญานี้ระหว่างที่แก้');
    await confirmWith('1234');
    expect(active()!.textContent).toContain('มีเงินเข้าสัญญานี้ระหว่างที่แก้');
  });

  it('คำตอบ REFUSED ก็นับว่าถูกปฏิเสธ', async () => {
    const { server } = await openDialog({
      [PREVIEW]: billPreview(),
      [CONFIRM]: { ...applied, state: 'REFUSED', message: 'สัญญานี้ปิดแล้ว', correction: testCorrection({ state: 'REFUSED' }) },
    });
    await toCodeStep();
    await confirmWith('1234');
    expect(view.text()).toContain('สัญญานี้ปิดแล้ว');
    expect(hasButton(view.root, 'ดูผลก่อนยืนยัน')).toBe(true);
    expect(server.sent(CONFIRM)).toHaveLength(1);
  });

  it('รหัสร้านผิด = บอกที่ช่องรหัส ใส่ใหม่แล้วใช้คำสั่งเดิม', async () => {
    let answers = 0;
    const { server } = await openDialog({
      [PREVIEW]: billPreview(), [CONFIRM]: () => { answers += 1; if (answers === 1) throw apiError(403, 'รหัสความปลอดภัยไม่ถูกต้อง'); return applied; },
    });
    await toCodeStep();
    await confirmWith('0000');
    const code = field(view.root, 'รหัสความปลอดภัยของร้าน');
    expect(code.getAttribute('aria-invalid')).toBe('true');
    expect(view.text()).toContain('รหัสความปลอดภัยไม่ถูกต้อง');
    await confirmWith('1234');
    const [first, second] = server.sent(CONFIRM);
    expect(second.body.requestKey).toBe(first.body.requestKey);
    expect(second.headers['X-Security-Code']).toBe('1234');
  });

  it('ไม่รู้ผลแล้วเปลี่ยนตัวเลข = คำสั่งใหม่', async () => {
    const { server } = await openDialog({ [PREVIEW]: billPreview(), [CONFIRM]: () => { throw apiError(503); } });
    await toCodeStep();
    await confirmWith('1234');
    await click(button(view.root, 'ย้อนกลับ'));
    await click(button(view.root, 'ย้อนกลับ'));
    await toCodeStep({ cash: '1380', transfer: '2100' });
    await confirmWith('1234');
    const [first, second] = server.sent(CONFIRM);
    expect(second.body).toMatchObject({ cash: 1380, transfer: 2100 });
    expect(second.body.requestKey).not.toBe(first.body.requestKey);
  });

  it('ระบบสินเชื่อยังไม่ตอบ = กำลังแก้', async () => {
    await openDialog({
      [PREVIEW]: billPreview(), [CONFIRM]: { ...applied, state: 'SENDING', correction: testCorrection({ state: 'SENDING' }) },
      'GET /pos/orders/order-1/corrections': [testCorrection({ state: 'SENDING' })],
    });
    await toCodeStep();
    await confirmWith('1234');
    expect(view.text()).toContain('กำลังแก้');
    expect(view.text()).toContain('ระบบถามต่อให้เองจนรู้ผล');
  });
});

describe('สัญญาของบิล', () => {
  const loose = correctionInfo({
    contract: { role: null, receipt: null, tied: null, noted: [], others: [linkedContract({ downPayment: 2690 })] },
  });

  it('บิลที่ไม่ผูก: ไม่เลือกให้ล่วงหน้า และต้องเลือกก่อนไปต่อ (B2)', async () => {
    const { server, next } = await openDialog({ [PREVIEW]: billPreview({ contract: null }) }, { info: loose });
    const radios = view.root.querySelectorAll('input[type="radio"]') as unknown as { checked: boolean }[];
    expect(radios.map((r) => r.checked)).toEqual([false, false]);
    expect(view.text()).toContain('ดาวน์ในสัญญา 2,690.00 · ดาวน์ในบิล 2,990.00');

    await type(field(view.root, 'เงินสด'), '1480');
    await type(field(view.root, 'เงินโอน'), '2000');
    expect(next().disabled).toBe(true);
    expect(view.text()).toContain('เลือกก่อนว่าจะแก้สัญญาด้วยหรือไม่');

    await click(field(view.root, 'ไม่แก้สัญญา'));
    await click(next());
    expect(server.sent(PREVIEW)[0].body.contractId).toBeNull();
    expect(view.text()).toContain('เลือกไม่แก้สัญญา ยอดในสัญญายังเป็นยอดเดิม');
  });

  it('เลือกแก้สัญญาด้วย', async () => {
    const { server, next } = await openDialog({ [PREVIEW]: billPreview() }, { info: loose });
    await type(field(view.root, 'เงินดาวน์'), '3990');
    await type(field(view.root, 'เงินสด'), '4480');
    await click(field(view.root, 'แก้สัญญา ทดสอบ-1'));
    await click(next());
    expect(server.sent(PREVIEW)[0].body).toMatchObject({ down: 3990, cash: 4480, contractId: 'contract-1' });
  });

  it('ใบเสร็จที่แค่พิมพ์เลขบิลไว้ เตือนว่าสัญญาไม่เปลี่ยนตาม (B3)', async () => {
    await openDialog({}, {
      info: collectionInfo({ contract: { role: null, receipt: null, tied: null, others: [], noted: [{ contract: linkedContract(), receiptNo: 5, amount: 1890 }] } }),
      order: testOrder({ paymentMethod: 'CASH' }),
    });
    expect(view.text()).toContain('แก้บิลนี้แล้ว สัญญาไม่เปลี่ยนตาม');
    expect(view.text()).toContain('สัญญา ทดสอบ-1 ใบเสร็จที่ 5 ยอด 1,890.00');
  });

  it('รับค่างวดผิดสัญญา: ค้น เลือก แล้วยอดถูกล็อก (E4)', async () => {
    const row = (id: string, number: string, payable = true) => ({
      id, number, customerName: 'ลูกค้าอีกคน', phoneTail: '', device: 'เครื่องทดสอบ', imei: null, branchName: null,
      statusLabel: payable ? 'กำลังผ่อน' : 'ปิดแล้ว', payable, owedNow: 0,
    });
    const moved = contractPreview({
      contract: contractSide({ after: contractFigures({ paid: 3780, owed: 18900 }), receipts: [{ no: 4, amountFrom: 1890, amountTo: null }] }),
      to: contractSide({ id: 'contract-2', number: 'ทดสอบ-2', after: contractFigures({ paid: 7560, owed: 15120 }), receipts: [{ no: 9, amountFrom: null, amountTo: 1890 }] }),
    });
    const { server, next } = await openDialog({
      'POST /pos/contract-payments/search': {
        contracts: [row('contract-1', 'ทดสอบ-1'), row('contract-2', 'ทดสอบ-2'), row('contract-3', 'ทดสอบ-3', false)],
        contractsUnavailable: false, message: null, bills: [],
      },
      [PREVIEW]: billPreview({ changes: [{ label: 'สัญญา', from: 'ทดสอบ-1', to: 'ทดสอบ-2' }], contract: moved }),
    }, { info: collectionInfo(), order: testOrder({ paymentMethod: 'CASH' }) });

    await type(field(view.root, 'ยอดค่างวด'), '1500');
    await click(button(view.root, 'รับผิดสัญญา ย้ายไป'));
    await type(field(view.root, 'ค้นสัญญาที่ถูกต้อง'), 'ทดสอบ');
    await new Promise((done) => setTimeout(done, 350));   // ช่องค้นหน่วงก่อนถาม
    await settle();
    expect(hasButton(view.root, 'ระบบสัญญาทดสอบ-1')).toBe(false);   // สัญญาเดิมไม่ให้เลือก
    await click(button(view.root, 'ทดสอบ-3'));
    expect(view.text()).toContain('สัญญา ทดสอบ-3 รับเงินไม่ได้ (ปิดแล้ว)');
    await click(button(view.root, 'ทดสอบ-2'));
    expect(view.text()).toContain('ย้ายสัญญา ยอดเงินต้องเท่าเดิม');
    expect(view.text()).toContain('รับครบพอดี');   // ยอดที่พิมพ์ไว้กลับเป็นยอดเดิม

    await click(next());
    expect(server.sent(PREVIEW)[0].body).toMatchObject({ amount: null, cash: 1890, toContractId: 'contract-2' });
    expect(view.text()).toContain('ย้ายออกจากทดสอบ-1');
    expect(view.text()).toContain('ใบเสร็จที่ 4 ย้ายออก');
    expect(view.text()).toContain('ย้ายไปทดสอบ-2');
    expect(view.text()).toContain('ใบเสร็จที่ 9 ย้ายเข้า');
  });
});

describe('ช่องที่แก้ได้และค่าที่เติมมาให้', () => {
  it('ช่องที่แก้ไม่ได้เห็นค่าเดิมพร้อมเหตุผล', async () => {
    await openDialog({}, { info: correctionInfo({
      can: { ...correctionInfo().can, plan: false, down: false }, why: { plan: 'สัญญานี้ปิดแล้ว', down: 'ไฟแนนซ์โอนเงินแล้ว', devicePrice: 'บิลนี้มีสัญญา แก้ราคาเครื่องไม่ได้' },
    }) });
    expect(() => field(view.root, 'เงินดาวน์')).toThrow();
    expect(() => field(view.root, 'ยอดต่องวด')).toThrow();
    expect(() => field(view.root, 'โทรศัพท์ทดสอบ')).toThrow();
    expect(field(view.root, 'เคสทดสอบ')).toBeTruthy();
    for (const why of ['สัญญานี้ปิดแล้ว', 'ไฟแนนซ์โอนเงินแล้ว', 'บิลนี้มีสัญญา แก้ราคาเครื่องไม่ได้']) expect(view.text()).toContain(why);
  });

  it('เปิดจากระบบสินเชื่อ: ยอดใหม่ถูกเติม เหลือใส่สด/โอน (D3)', async () => {
    const { next } = await openDialog({}, { prefill: { down: '3990', monthly: '1890', months: '12' } });
    expect((field(view.root, 'เงินดาวน์') as unknown as { value: string }).value).toBe('3990');
    expect(view.text()).toContain('ใส่เงินดาวน์ใหม่จากระบบสินเชื่อให้แล้ว');
    expect(view.text()).toContain('ขาด1,000.00 บาท');
    expect(next().disabled).toBe(true);
    await click(button(view.root, 'โอนทั้งหมด'));
    expect(view.text()).toContain('รับครบพอดี');
    expect(next().disabled).toBe(false);
  });

  it('เงินทอนคิดใหม่ตามเงินสด และล้างเมื่อรับมาไม่พอ (M2)', async () => {
    await openDialog({}, {
      info: cashInfo({ figures: cashBill({ tendered: 3000, change: 310 }) }), order: testOrder({ paymentMethod: 'CASH' }),
    });
    await type(field(view.root, 'เงินสด'), '690');
    expect(view.text()).toContain('เงินทอน 2,310.00 บาท');
    await type(field(view.root, 'เงินสด'), '3100');
    expect(view.text()).toContain('ล้างยอดเดิม 3,000.00 แล้ว');
  });

  it('ข้อผิดพลาดอยู่ข้างช่องและผูกกับช่อง', async () => {
    const { next } = await openDialog({});
    await type(field(view.root, 'จำนวนงวด'), '3');
    const months = field(view.root, 'จำนวนงวด');
    expect(months.getAttribute('aria-invalid')).toBe('true');
    const message = view.root.querySelector(`[id="${months.getAttribute('aria-describedby')}"]`);
    expect(message?.textContent).toContain('จ่ายแล้ว 3 งวด');
    expect(next().disabled).toBe(true);
    expect(view.text()).toContain('ยังมีช่องที่ต้องแก้');
  });
});

describe('คีย์บอร์ดและโฟกัส', () => {
  it('Esc ปิดแล้วโฟกัสกลับที่ปุ่มที่เปิด · Tab วนในหน้าต่าง', async () => {
    const { dialog } = await openDialog({});
    expect(dialog().contains(active())).toBe(true);
    const back = await press(active(), 'Tab', true);   // ถอยจากหัวข้อ → ปุ่มสุดท้ายของหน้าต่าง
    expect(back.defaultPrevented).toBe(true);
    expect(active()?.textContent).toBe('ยกเลิก');   // ปุ่มไปต่อยังปิดอยู่
    await press(active(), 'Tab');
    expect(active()?.getAttribute('aria-label')).toBe('ปิด');

    await press(active(), 'Escape');
    expect(dialog()).toBeNull();
    expect(active()?.textContent).toBe('เปิดหน้าต่าง');
  });

  it('ระหว่างยืนยันปิดหน้าต่างไม่ได้ จนกว่าจะรู้ผล', async () => {
    let finish: (v: unknown) => void = () => undefined;
    const { dialog } = await openDialog({ [PREVIEW]: billPreview(), [CONFIRM]: () => new Promise((done) => { finish = done; }) });
    await toCodeStep();
    await confirmWith('1234');
    expect(view.text()).toContain('กำลังยืนยัน');
    await press(active(), 'Escape');
    expect(dialog()).toBeTruthy();
    finish(applied);
    await press(null, 'a');
    expect(view.text()).toContain('แก้ไขครั้งที่ 1');
  });
});
