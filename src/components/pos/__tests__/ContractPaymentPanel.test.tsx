import { renderToStaticMarkup } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { ContractDetail, ContractPaymentBody, ContractPaymentView } from '@/api/contractPay';
import { ContractPaymentPanel, ContractSummary, PaymentProgress, UnfinishedPayments } from '../ContractPaymentPanel';
import { ContractResults, InstallmentCollectionCard } from '../InstallmentCollectionCard';

const contract: ContractDetail = {
  id: 'c1', number: 'C7KQ2M', customerName: 'คุณทดสอบ', phoneTail: '4321', device: 'iPhone 13', imei: '356789012345678',
  branchName: 'สาขาหลัก', statusLabel: 'ผ่อนเกินกำหนด', payable: true, owedNow: 1550, version: 4, reason: null, paid: 2,
  total: 12, monthly: 1400, nextDueDate: '2026-12-23', daysLate: 3,
  due: { next: false, dueDate: '2026-12-23', total: 1550,
    lines: [{ label: 'ค่างวด#3', days: null, amount: 1400 }, { label: 'ค่าปรับ ค่างวด#3', days: 3, amount: 150 }] },
  owed: 2950, open: [{ label: 'ค่างวด#3', dueDate: '2026-12-23', amount: 1550 }, { label: 'ค่างวด#4', dueDate: '2027-01-23', amount: 1400 }],
  recent: [{ no: 6, at: '2026-11-23T03:00:00Z', amount: 1400, channel: 'CASH', billNo: 'INV-9' }], waitingSlips: 1,
};
const body = { clientRequestId: 'k', contractId: 'c1', amount: 1550 } as ContractPaymentBody;
const view = (extra: Partial<ContractPaymentView>): ContractPaymentView => ({
  clientRequestId: 'k', state: 'SENDING', message: 'ยังไม่ยืนยันกับระบบสัญญา — อย่ารับเงินซ้ำ', code: null, canGiveUp: true,
  contractNumber: 'C7KQ2M', customerName: 'คุณทดสอบ', amount: 1550, paymentMethod: 'CASH', cashierName: 'น้ำ',
  startedAt: '2026-12-26T03:00:00', order: null, ...extra,
});

function render(el: ReactElement, data: [unknown[], unknown][] = []) {
  const qc = new QueryClient();
  data.forEach(([k, v]) => qc.setQueryData(k, v));
  return renderToStaticMarkup(<QueryClientProvider client={qc}>{el}</QueryClientProvider>);
}
const progress = (v: ContractPaymentView | null, offline = false) => render(
  <PaymentProgress body={body} view={v} offline={offline} busy={false} onGiveUp={vi.fn()} onAnother={vi.fn()} onClose={vi.fn()} />);
const panel = (c: ContractDetail, hasOpenSession = true) => render(
  <ContractPaymentPanel contractId="c1" initialMethod="CASH" cashierProfileId="p" setCashierProfileId={vi.fn()}
                        hasOpenSession={hasOpenSession} onBack={vi.fn()} onPay={vi.fn()} />,
  [[['contract-pay', 'contract', 'c1'], c]]);

describe('ContractPaymentPanel (FIX-247)', () => {
  it('shows what is owed, line by line', () => {
    const html = render(<ContractSummary contract={contract} />);
    for (const text of ['เบอร์ลงท้าย 4321', '2 / 12 งวด', '3 วัน', 'ค่าปรับ ค่างวด#3 (ค้าง 3 วัน)', 'ยอดที่ต้องชำระตอนนี้',
      '฿1,550.00', '฿2,950.00', '#0006', 'INV-9', 'ส่งสลิปมาแล้ว 1 ใบ']) expect(html).toContain(text);
  });
  it('names the channel of a receipt an ADMIN split (FIX-251)', () => {
    const of = (channel: 'CASH' | 'TRANSFER' | 'CASH_AND_TRANSFER') =>
      render(<ContractSummary contract={{ ...contract, recent: [{ ...contract.recent[0], channel }] }} />);
    expect(of('CASH_AND_TRANSFER')).toContain('#0006 · เงินสดและโอน');
    expect(of('CASH')).toContain('#0006 · เงินสด');
    expect(of('TRANSFER')).toContain('#0006 · โอน');
  });
  it('notPayableHasNoButton', () => {
    const html = panel({ ...contract, payable: false, reason: 'สัญญานี้ปิดแล้ว ไม่มียอดให้รับ', open: [], owed: 0 });
    expect(html).toContain('สัญญานี้ปิดแล้ว ไม่มียอดให้รับ');
    expect(html).not.toContain('รับเงิน ');
    expect(html).not.toContain('type="number"');
    // งวดที่ยกหนี้ตอนคืนเครื่องนับว่าจบแล้วด้วย จึงบอกว่า "จ่ายแล้ว" ไม่ได้
    expect(html).not.toContain('2 / 12 งวด');
  });
  it('offers instalments with fees, and says where a discount is made', () => {
    const html = panel(contract);
    expect(html).toContain('1 งวด ฿1,550.00');
    expect(html).toContain('ทั้งหมดที่ค้าง ฿2,950.00');
    expect(html).toContain('ปิดก่อนกำหนดแบบมีส่วนลด ให้ทำในระบบสัญญา');
    expect(panel(contract, false)).toContain('ต้องเปิดเก๊ะเงินสดก่อน');
  });
  it('unclearShowsDoNotTakeAgain', () => {
    expect(progress(null)).toContain('กำลังส่งให้ระบบสัญญา');
    expect(progress(null, true)).toContain('อย่ารับเงินซ้ำ');
    expect(progress(null, true)).not.toContain('เลิกรายการนี้');   // ยังไม่รู้ว่ามีรายการไหม
    const html = progress(view({}));
    expect(html).toContain('อย่ารับเงินซ้ำ');
    expect(html).toContain('ระบบถามซ้ำให้เอง');
    expect(html).toContain('เลิกรายการนี้');
    expect(progress(view({ state: 'CANCELLING', canGiveUp: false, message: 'กำลังยกเลิก' }))).not.toContain('เลิกรายการนี้');
  });
  it('staleReloadsAndAsksToLookAgain', () => {
    const html = progress(view({ state: 'REFUSED', code: 'STALE_VERSION', message: 'ยอดเปลี่ยนแล้ว', canGiveUp: false }));
    expect(html).toContain('ไม่ได้ตัดยอด — ยอดเปลี่ยนแล้ว');
    expect(html).toContain('ดูยอดใหม่');
  });
  it('confirmsAnotherTransfer', () => {
    const same = view({ state: 'REFUSED', code: 'POS_SAME_TRANSFER', message: 'มีเงินโอนยอดนี้ของลูกค้ารายนี้แล้ว', canGiveUp: false });
    expect(progress(same)).toContain('เป็นเงินโอนคนละรายการ รับต่อ');
    expect(progress({ ...same, code: 'CONTRACT_NOT_PAYABLE' })).not.toContain('คนละรายการ');
  });
  it('unfinishedOnesComeFirst', () => {
    const html = render(<UnfinishedPayments rows={[view({})]} busy={false} onGiveUp={vi.fn()} />);
    expect(html).toContain('ยังไม่จบ 1 รายการ');
    expect(html).toContain('สัญญา C7KQ2M');
    expect(render(<UnfinishedPayments rows={[]} busy={false} onGiveUp={vi.fn()} />)).toBe('');
  });
  it('marks contracts of the other system in the results', () => {
    const html = render(<ContractResults rows={[contract, { ...contract, id: 'c2', number: 'CNEXT', owedNow: 0 }]} onPick={vi.fn()} />);
    expect(html).toContain('ระบบสัญญา');
    expect(html).toContain('ค้าง ฿1,550.00');
    expect(html).toContain('ยังไม่ถึงกำหนด');
  });
  it('withoutSettingsTheOldCard', () => {
    const card = <InstallmentCollectionCard offered initialMethod="CASH" customer={null} cashierProfileId="p"
                                            setCashierProfileId={vi.fn()} hasOpenSession onCollected={vi.fn()} />;
    const off = render(card, [[['contract-pay', 'settings'], { enabled: false }], [['contract-pay', 'open', ''], [view({})]]]);
    expect(off).toContain('รับชำระค่างวด (ลูกค้าจ่ายค่างวด สด/โอน)');
    const on = render(card, [[['contract-pay', 'settings'], { enabled: true }], [['contract-pay', 'open', ''], [view({})]]]);
    expect(on).toContain('ยังไม่จบ 1');
  });
  it('stays away when another way of paying is chosen and nothing is open', () => {
    const card = <InstallmentCollectionCard offered={false} initialMethod="CASH" customer={null} cashierProfileId="p"
                                            setCashierProfileId={vi.fn()} hasOpenSession onCollected={vi.fn()} />;
    expect(render(card)).toBe('');
  });
});
