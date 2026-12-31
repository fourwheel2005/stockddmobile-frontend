import { useEffect, useId, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Info, TriangleAlert } from 'lucide-react';
import {
  correctionsApi, type BillCorrectionInfo, type BillCorrectionPreview, type BillCorrectionResult, type BillEdit,
} from '@/api/corrections';
import { useCorrectionFlow } from '@/hooks/useCorrectionFlow';
import {
  applyPrefill, billKind, contractStays, dueKey, dueTerms, fieldErrors, hasChanges, initialForm, needsChoice, pricesChanged,
  received, toEdit, totals, type BillForm, type BillKind, type BillPrefill,
} from '@/lib/corrections/billCorrection';
import { mergeWarnings } from '@/lib/corrections/labels';
import { satangText } from '@/lib/corrections/money';
import { refreshAfterCorrection } from '@/lib/corrections/refresh';
import { toSatang } from '@/lib/pos/tender';
import type { SalesOrderResponse } from '@/types/api';
import { BillCorrectionDone } from './BillCorrectionDone';
import { BillCorrectionForm, type Balance } from './BillCorrectionForm';
import { ContractBlock, DocumentBlock, DrawerBlock, Warnings } from './BeforeAfter';
import { CodeStep } from './CodeStep';
import { CorrectionDialog } from './CorrectionDialog';
import { Notice } from './fields';

interface Props {
  order: SalesOrderResponse;
  info: BillCorrectionInfo;
  /** ยอดใหม่จากระบบสินเชื่อ (D3) */
  prefill: BillPrefill | null;
  onClose: () => void;
}

/** เหตุที่ยังไปขั้นต่อไปไม่ได้ · null = ไปได้ */
function waitingFor(kind: BillKind, info: BillCorrectionInfo, form: BillForm, errors: Record<string, string>,
  balance: Balance, mayDiffer: boolean): string | null {
  if (!info.allowed) return info.blocked ?? 'บิลนี้แก้ไม่ได้แล้ว';
  if (!hasChanges(kind, info.figures, form)) return 'ยังไม่ได้แก้อะไร';
  const { contractChoice, ...fields } = errors;
  if (Object.keys(fields).length > 0) return 'ยังมีช่องที่ต้องแก้';
  if (contractChoice) return contractChoice;
  if (balance.due < 0) return 'ยอดที่ต้องรับติดลบ ตรวจราคาและส่วนลดอีกครั้ง';
  const difference = balance.received - balance.due;
  if (difference === 0 || mayDiffer) return null;
  return `เงินที่รับยัง${difference < 0 ? 'ขาด' : 'เกิน'} ${satangText(Math.abs(difference))} บาท`;
}

/** สัญญาไม่เปลี่ยนเพราะอะไร — ใช้ในขั้นดูก่อน–หลังเมื่อระบบไม่ได้ส่งผลของสัญญามา */
function staysText(kind: BillKind, info: BillCorrectionInfo, form: BillForm): string {
  if (needsChoice(info) && form.contractChoice === null) return 'เลือกไม่แก้สัญญา ยอดในสัญญายังเป็นยอดเดิม';
  if (contractStays(kind, info)) return 'สัญญาไม่เปลี่ยนตามบิลนี้ ถ้าลูกค้ามีสัญญา ต้องแก้ในระบบสินเชื่อด้วย';
  return info.contract?.tied || form.contractChoice ? 'ยอดในสัญญาไม่เปลี่ยน' : 'บิลนี้ไม่มีสัญญา';
}

/**
 * แก้ไขบิล (FIX-251) — เปิดได้เฉพาะ ADMIN เมื่อเปิดสวิตช์ และ backend ตรวจซ้ำทุกขั้น
 * แก้ตัวเลข → ดูก่อน–หลังของบิล เก๊ะ สัญญา → ใส่รหัสร้าน
 */
export function BillCorrectionModal({ order, info, prefill, onClose }: Props) {
  const qc = useQueryClient();
  const formId = useId();
  const kind = billKind(order, info.figures);
  const [filled] = useState(() => (prefill ? applyPrefill(kind, info, initialForm(info.figures), prefill) : null));
  const [form, setForm] = useState<BillForm>(() => filled?.form ?? initialForm(info.figures));
  const [base, setBase] = useState(() => JSON.stringify(info.figures));
  const [hint, setHint] = useState<string | null>(null);
  // ยอดที่ backend คิดให้ล่าสุด ชนะยอดที่หน้าจอคิดเอง (เช่นบิลที่มี VAT) จนกว่าราคาจะเปลี่ยนอีก
  const [asked, setAsked] = useState<{ key: string; due: number } | null>(null);
  const [code, setCode] = useState('');

  const flow = useCorrectionFlow<BillEdit, BillCorrectionPreview, BillCorrectionResult>({
    preview: (edit) => correctionsApi.previewBill(order.id, edit),
    confirm: (edit, mark, securityCode) => correctionsApi.confirmBill(order.id, { ...edit, ...mark }, securityCode),
    outcome: (r) => r,
    onDone: () => refreshAfterCorrection(qc),
    onStale: () => {
      for (const key of ['order-detail', 'order-correction', 'order-corrections']) void qc.invalidateQueries({ queryKey: [key, order.id] });
    },
  });

  // มีคนแก้หรือมีเงินเข้าระหว่างเปิดหน้าต่าง → เริ่มจากตัวเลขล่าสุด ไม่เอายอดเก่าไปทับ
  useEffect(() => {
    const now = JSON.stringify(info.figures);
    if (flow.step !== 'FORM' || now === base) return;
    setBase(now);
    setForm((f) => ({ ...initialForm(info.figures), note: f.note }));
    setAsked(null);
    setHint('ตัวเลขของบิลเปลี่ยนไปแล้ว เริ่มใหม่จากตัวเลขล่าสุด');
  }, [info.figures, flow.step, base]);

  useEffect(() => { if (flow.step !== 'CODE') setCode(''); }, [flow.step]);

  const errors = fieldErrors(kind, info, form);
  const edit = toEdit(kind, info.figures, form);
  const key = dueKey(edit);
  const due = asked?.key === key ? asked.due : totals(kind, info.figures, form).due;
  const balance: Balance = { due, received: received(form), terms: dueTerms(kind, info.figures, form, due) };
  // VAT คิดที่ backend — ราคาเปลี่ยนแล้วหน้าจอยังไม่รู้ยอดจริง ให้ถามก่อน
  const mayDiffer = asked?.key !== key && order.vatAmount > 0 && pricesChanged(info.figures, form);
  const waiting = waitingFor(kind, info, form, errors, balance, mayDiffer);

  const next = () => flow.ask(edit, (p) => {
    setAsked({ key, due: toSatang(p.after.due) });
    setHint(p.balanced ? null : 'ระบบคิดยอดที่ต้องรับใหม่แล้ว ใส่เงินที่รับให้พอดีก่อน');
    return p.balanced;
  });

  const p = flow.preview;
  const nothing = p != null && p.changes.length === 0 && p.contract?.changesContract !== true;
  const warnings = p ? mergeWarnings(p.warnings, p.contract?.warnings) : [];

  const footer = flow.step === 'FORM' ? (
    <>
      <span role="status" className="mr-auto min-w-0 text-xs text-slate-600">{waiting}</span>
      <button type="button" className="btn-secondary" onClick={onClose} disabled={flow.busy}>ยกเลิก</button>
      <button type="button" className="btn-primary" onClick={next} disabled={waiting !== null || flow.busy}>
        {flow.busy ? 'กำลังคิด…' : 'ดูผลก่อนยืนยัน'}
      </button>
    </>
  ) : flow.step === 'REVIEW' ? (
    <>
      {nothing && <span role="status" className="mr-auto text-xs text-slate-600">ไม่มีอะไรเปลี่ยน</span>}
      <button type="button" className="btn-secondary" onClick={flow.back}>ย้อนกลับ</button>
      <button type="button" className="btn-primary" onClick={flow.toCode} disabled={!p?.check || nothing}>ถัดไป ใส่รหัสร้าน</button>
    </>
  ) : flow.step === 'CODE' ? (
    <>
      <button type="button" className="btn-secondary" onClick={flow.back} disabled={flow.busy}>ย้อนกลับ</button>
      <button type="submit" form={formId} className="btn-primary bg-rose-600 hover:bg-rose-700" disabled={!code.trim() || flow.busy}>
        {flow.busy ? 'กำลังยืนยัน…' : flow.unknown ? 'ยืนยันอีกครั้ง' : 'ยืนยันแก้บิล'}
      </button>
    </>
  ) : <button type="button" className="btn-secondary" onClick={onClose}>ปิด</button>;

  return (
    <CorrectionDialog title={`แก้ไขบิล ${order.billNo}`} step={flow.step} busy={flow.busy} onClose={onClose} footer={footer}>
      {flow.step === 'FORM' && (
        <>
          {flow.problem && (
            <Notice role="alert" tone="bad"><div className="font-semibold">ยังไม่ได้แก้บิล</div><div>{flow.problem}</div></Notice>
          )}
          {hint && <Notice role="status" tone="info" icon={Info}>{hint}</Notice>}
          {info.contractProblem && <Notice role="note" icon={TriangleAlert}>{info.contractProblem}</Notice>}
          {filled && filled.filled.length > 0 && !hint && (
            <Notice role="note" tone="info" icon={Info}>ใส่{filled.filled.join(' ')}ใหม่จากระบบสินเชื่อให้แล้ว ตรวจเงินสดและเงินโอนให้พอดี</Notice>
          )}
          {filled?.refused.map((r) => (
            <Notice key={r.label} role="note">{r.label}ใหม่จากระบบสินเชื่อคือ {r.value} แต่แก้ที่บิลนี้ไม่ได้: {r.why}</Notice>
          ))}
          <BillCorrectionForm kind={kind} info={info} form={form} setForm={setForm} errors={errors} balance={balance} />
        </>
      )}
      {flow.step === 'REVIEW' && p && (
        <>
          <Warnings warnings={warnings} />
          <DocumentBlock title="บิล" changes={p.changes} />
          <DrawerBlock drawer={p.drawer} />
          <ContractBlock preview={p.contract} stays={staysText(kind, info, form)} />
        </>
      )}
      {flow.step === 'CODE' && p && (
        <CodeStep formId={formId} action={`แก้บิล ${order.billNo}`} changes={p.changes} code={code} onCode={setCode}
                  error={flow.codeError} unknown={flow.unknown} busy={flow.busy} onSubmit={() => void flow.send(code.trim(), form.note)} />
      )}
      {flow.step === 'DONE' && flow.result && (
        <BillCorrectionDone order={order} result={flow.result} signed={warnings.some((w) => w.code === 'SIGNED')} />
      )}
    </CorrectionDialog>
  );
}
