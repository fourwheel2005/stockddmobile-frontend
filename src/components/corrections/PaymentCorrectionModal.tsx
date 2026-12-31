import { useEffect, useId, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowDownCircle, ArrowLeftRight, ArrowUpCircle, Banknote, CheckCircle2, Info, Receipt, Wallet } from 'lucide-react';
import {
  correctionsApi, type PaymentCorrectionPreview, type PaymentCorrectionResult, type PaymentEdit,
} from '@/api/corrections';
import { useCorrectionFlow } from '@/hooks/useCorrectionFlow';
import { CHANNELS } from '@/lib/corrections/billCorrection';
import { drawerText } from '@/lib/corrections/labels';
import { bahtText, satangText } from '@/lib/corrections/money';
import {
  paymentChanged, paymentDue, paymentErrors, paymentForm, paymentReceived, toPaymentEdit, type PaymentForm, type PaymentTarget,
} from '@/lib/corrections/payment';
import { refreshAfterCorrection } from '@/lib/corrections/refresh';
import { BalanceBox, Note } from './BillCorrectionForm';
import { ChangeRow, DocumentBlock, DrawerBlock, Warnings } from './BeforeAfter';
import { CodeStep } from './CodeStep';
import { CorrectionDialog } from './CorrectionDialog';
import { Group, LockedField, MoneyField, Notice, SeenNotice } from './fields';

function waitingFor(t: PaymentTarget, form: PaymentForm): string | null {
  if (!paymentChanged(t, form)) return 'ยังไม่ได้แก้อะไร';
  if (Object.keys(paymentErrors(t, form)).length > 0) return 'ยังมีช่องที่ต้องแก้';
  const difference = t.split ? paymentReceived(form) - paymentDue(form) : 0;
  return difference === 0 ? null : `เงินที่ใส่ยัง${difference < 0 ? 'ขาด' : 'เกิน'} ${satangText(Math.abs(difference))} บาท`;
}

/** แก้เงินมัดจำ งานซ่อม หรือรายการเก๊ะ ทีละรายการ (O1–O4) — ลำดับและหน้าตาเดียวกับแก้บิล */
export function PaymentCorrectionModal({ target, onClose }: { target: PaymentTarget; onClose: () => void }) {
  const qc = useQueryClient();
  const formId = useId();
  const [form, setForm] = useState(() => paymentForm(target));
  const [base, setBase] = useState(() => JSON.stringify(target));
  const [moved, setMoved] = useState(false);
  const [code, setCode] = useState('');

  const flow = useCorrectionFlow<PaymentEdit, PaymentCorrectionPreview, PaymentCorrectionResult>({
    preview: (edit) => correctionsApi.previewPayment(target.doc, edit),
    confirm: (edit, mark, securityCode) => correctionsApi.confirmPayment(target.doc, { ...edit, ...mark }, securityCode),
    outcome: ({ correction }) => ({ state: correction.state, message: correction.problem }),
    onDone: () => refreshAfterCorrection(qc),
    onStale: () => refreshAfterCorrection(qc),
  });

  // รายการถูกแก้จากที่อื่นระหว่างเปิดหน้าต่าง → เริ่มจากตัวเลขล่าสุด
  useEffect(() => {
    const now = JSON.stringify(target);
    if (flow.step !== 'FORM' || now === base) return;
    setBase(now);
    setForm((f) => ({ ...paymentForm(target), note: f.note }));
    setMoved(true);
  }, [target, flow.step, base]);
  useEffect(() => { if (flow.step !== 'CODE') setCode(''); }, [flow.step]);

  const waiting = waitingFor(target, form);
  const p = flow.preview;
  const footer = flow.step === 'FORM' ? (
    <>
      <span role="status" className="mr-auto min-w-0 text-xs text-slate-600">{waiting}</span>
      <button type="button" className="btn-secondary" onClick={onClose} disabled={flow.busy}>ยกเลิก</button>
      <button type="button" className="btn-primary" disabled={waiting !== null || flow.busy}
              onClick={() => void flow.ask(toPaymentEdit(target, form))}>
        {flow.busy ? 'กำลังคิด…' : 'ดูผลก่อนยืนยัน'}
      </button>
    </>
  ) : flow.step === 'REVIEW' ? (
    <>
      <button type="button" className="btn-secondary" onClick={flow.back}>ย้อนกลับ</button>
      <button type="button" className="btn-primary" onClick={flow.toCode} disabled={!p?.check || p.changes.length === 0}>ถัดไป ใส่รหัสร้าน</button>
    </>
  ) : flow.step === 'CODE' ? (
    <>
      <button type="button" className="btn-secondary" onClick={flow.back} disabled={flow.busy}>ย้อนกลับ</button>
      <button type="submit" form={formId} className="btn-primary bg-rose-600 hover:bg-rose-700" disabled={!code.trim() || flow.busy}>
        {flow.busy ? 'กำลังยืนยัน…' : flow.unknown ? 'ยืนยันอีกครั้ง' : 'ยืนยันแก้ยอด'}
      </button>
    </>
  ) : <button type="button" className="btn-secondary" onClick={onClose}>ปิด</button>;

  return (
    <CorrectionDialog title={`แก้ยอดเงิน ${target.title}`} step={flow.step} busy={flow.busy} onClose={onClose} footer={footer}>
      {flow.step === 'FORM' && (
        <>
          {flow.problem && (
            <SeenNotice role="alert" tone="bad"><div className="font-semibold">ยังไม่ได้แก้</div><div>{flow.problem}</div></SeenNotice>
          )}
          {moved && <Notice role="status" tone="info" icon={Info}>ตัวเลขของรายการนี้เปลี่ยนไปแล้ว เริ่มใหม่จากตัวเลขล่าสุด</Notice>}
          <Figures target={target} form={form} setForm={setForm} />
          <Note value={form.note} onChange={(note) => setForm({ ...form, note })} />
        </>
      )}
      {flow.step === 'REVIEW' && p && (
        <>
          <Warnings warnings={p.warnings} />
          <DocumentBlock title={target.title} changes={p.changes} />
          <DrawerBlock drawer={p.drawer} />
        </>
      )}
      {flow.step === 'CODE' && p && (
        <CodeStep formId={formId} action={`แก้ยอดเงิน ${target.title}`} changes={p.changes} code={code} onCode={setCode}
                  error={flow.codeError} unknown={flow.unknown} busy={flow.busy} onSubmit={() => void flow.send(code.trim(), form.note)} />
      )}
      {flow.step === 'DONE' && flow.result && (
        <>
          <Notice role="status" tone="good" icon={CheckCircle2}>
            <div className="font-semibold">แก้แล้ว (แก้ไขครั้งที่ {flow.result.correction.editNo})</div>
            <div className="mt-1.5 space-y-1">{flow.result.correction.changes.map((c) => <ChangeRow key={c.label} {...c} />)}</div>
            <div className="mt-1.5">{drawerText(flow.result.correction.cashDelta)}</div>
          </Notice>
          {target.split && <p className="text-sm text-slate-600">ใบที่ลูกค้าถืออยู่เป็นยอดเดิม พิมพ์ใบใหม่ได้จากรายการนี้</p>}
          {(p?.warnings ?? []).map((w) => <Notice key={w.message} role="note">{w.message}</Notice>)}
        </>
      )}
    </CorrectionDialog>
  );
}

function Figures({ target: t, form, setForm }: { target: PaymentTarget; form: PaymentForm; setForm: (f: PaymentForm) => void }) {
  const id = useId();
  const errors = paymentErrors(t, form);
  const due = paymentDue(form);
  const all = (key: 'cash' | 'transfer') => {
    const none = { cash: '', transfer: '', card: '', qr: '' };
    setForm({ ...form, ...none, [key]: due === 0 ? '' : String(due / 100) });
  };
  const amount = t.amountLocked
    ? <LockedField label="ยอดเงิน (บาท)" value={bahtText(t.amount)} why={t.amountLocked} />
    : <MoneyField id={`${id}-amount`} label="ยอดเงิน (บาท)" value={form.amount} error={errors.amount} onChange={(v) => setForm({ ...form, amount: v })} />;
  return (
    <>
      <Group title="รายการที่แก้" icon={Receipt}>
        <p className="break-words text-sm text-slate-600">{t.what}</p>
        {t.canFlip && (
          <div role="radiogroup" aria-label="เงินเข้าหรือออกจากเก๊ะ" className="grid grid-cols-2 gap-2">
            {([['IN', 'เข้าเก๊ะ', ArrowDownCircle], ['OUT', 'ออกจากเก๊ะ', ArrowUpCircle]] as const).map(([value, label, Icon]) => (
              <button key={value} type="button" role="radio" aria-checked={form.direction === value}
                      onClick={() => setForm({ ...form, direction: value })}
                      className={`rounded-md border px-3 py-2 text-sm ${form.direction === value
                        ? 'border-brand-500 bg-brand-50 font-semibold text-brand-700' : 'border-slate-200 hover:border-slate-300'}`}>
                <Icon className="inline h-4 w-4 align-[-2px]" aria-hidden /> {label}
              </button>
            ))}
          </div>
        )}
        {amount}
        {t.direction && !t.canFlip && (
          <p className="text-xs text-slate-500">{t.paidByOwner ? 'ตา/ยายจ่ายแทน เงินในเก๊ะไม่เปลี่ยน' : `${t.direction === 'IN' ? 'เงินเข้าเก๊ะ' : 'เงินออกจากเก๊ะ'}เหมือนรายการเดิม`}</p>
        )}
      </Group>
      {t.split && (
        <Group title="แบ่งตามวิธีจ่าย" icon={Wallet}>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => all('cash')}>
              <Banknote className="h-3.5 w-3.5" /> เงินสดทั้งหมด
            </button>
            <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => all('transfer')}>
              <ArrowLeftRight className="h-3.5 w-3.5" /> โอนทั้งหมด
            </button>
          </div>
          <div className="grid grid-cols-2 gap-3">
            {CHANNELS.map((c) => (
              <MoneyField key={c.key} id={`${id}-${c.key}`} label={`${c.label} (บาท)`} value={form[c.key]} error={errors[c.key]}
                          onChange={(v) => setForm({ ...form, [c.key]: v })} />
            ))}
          </div>
          <BalanceBox balance={{ due, received: paymentReceived(form), terms: null }} />
        </Group>
      )}
    </>
  );
}
