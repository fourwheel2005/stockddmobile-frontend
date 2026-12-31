import { useEffect, useId, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRightLeft, FileText, Info, Search, X } from 'lucide-react';
import type { BillContracts, BillCorrectionInfo, LinkedContract } from '@/api/corrections';
import { contractPayApi, type ContractRow } from '@/api/contractPay';
import { extractErrorMessage } from '@/api/client';
import { ContractResults } from '@/components/pos/InstallmentCollectionCard';
import { contractStays, needsChoice, whyNot, type BillForm, type BillKind } from '@/lib/corrections/billCorrection';
import { bahtText } from '@/lib/corrections/money';
import { Group, Notice } from './fields';

interface Props {
  kind: BillKind;
  info: BillCorrectionInfo;
  form: BillForm;
  setForm: (form: BillForm) => void;
}

const terms = (c: LinkedContract) => `ดาวน์ ${bahtText(c.downPayment)} · ${bahtText(c.installmentAmount)} × ${c.installmentsCount} งวด`
  + ` · จ่ายแล้ว ${c.paidCount} งวด · คงเหลือ ${bahtText(c.owed)}`;

/** สัญญาที่เกี่ยวกับบิลนี้: ผูกอยู่แล้ว · ให้ ADMIN เลือกเอง · หรือเตือนว่าสัญญาไม่เปลี่ยนตาม */
export function ContractPart({ kind, info, form, setForm }: Props) {
  const c = info.contract;
  const choose = needsChoice(info);
  const stays = contractStays(kind, info);
  if (!c?.tied && !choose && !stays) return null;
  return (
    <Group title="สัญญา" icon={FileText}>
      {c?.tied && <Tied contracts={c} tied={c.tied} />}
      {c?.tied && kind === 'COLLECTION' && (info.can.contract
        ? <MoveContract current={c.tied} original={info.figures.amount} form={form} setForm={setForm} />
        : info.why.contract && <p className="text-xs text-slate-500">ย้ายสัญญาไม่ได้: {whyNot(info, 'contract')}</p>)}
      {choose && <Choice others={c!.others} down={info.figures.down} form={form} setForm={setForm} />}
      {stays && <Stays kind={kind} noted={c?.noted ?? []} />}
    </Group>
  );
}

function Tied({ contracts, tied }: { contracts: BillContracts; tied: LinkedContract }) {
  return (
    <div className="text-sm">
      <div>
        <span className="font-semibold text-slate-900">{tied.number}</span>
        {tied.customerName && <span className="text-slate-600"> · {tied.customerName}</span>}
      </div>
      <div className="text-xs text-slate-500">{terms(tied)}</div>
      {contracts.role === 'INSTALLMENT' && contracts.receipt && (
        <div className="text-xs text-slate-500">บิลนี้คือใบเสร็จที่ {contracts.receipt.no} ของสัญญา</div>
      )}
    </div>
  );
}

function Stays({ kind, noted }: { kind: BillKind; noted: BillContracts['noted'] }) {
  return (
    <Notice role="note">
      <div className="font-semibold">แก้บิลนี้แล้ว สัญญาไม่เปลี่ยนตาม</div>
      {noted.length === 0 ? (
        <div className="text-xs">
          {kind === 'COLLECTION' ? 'บิลค่างวดนี้' : 'บิลนี้'}ไม่ได้ผูกกับใบเสร็จในสัญญา ถ้าลูกค้ามีสัญญา ต้องแก้ใบเสร็จในระบบสินเชื่อด้วย
        </div>
      ) : (
        <ul className="mt-0.5 space-y-0.5 text-xs">
          {noted.map((n) => (
            <li key={`${n.contract.id}-${n.receiptNo}`}>
              สัญญา {n.contract.number} ใบเสร็จที่ {n.receiptNo} ยอด {bahtText(n.amount)} พิมพ์เลขบิลนี้ไว้ แต่ไม่ได้ผูกกัน ต้องแก้ใบนั้นในระบบสินเชื่อด้วย
            </li>
          ))}
        </ul>
      )}
    </Notice>
  );
}

/** ไม่เลือกให้ล่วงหน้า — ระบบไม่เดาว่าบิลเก่าเป็นของสัญญาไหน (B2) */
function Choice({ others, down, form, setForm }: {
  others: LinkedContract[]; down: number | null; form: BillForm; setForm: (f: BillForm) => void;
}) {
  const name = useId();
  const pick = (contractChoice: string | null) => setForm({ ...form, contractChoice });
  const option = (value: string | null) => `flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm ${
    form.contractChoice === value ? 'border-brand-500 bg-brand-50' : 'border-slate-200 hover:bg-slate-50'}`;
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-sm text-slate-700">
        บิลนี้ไม่ได้ผูกกับสัญญา แต่เครื่องตรงกับสัญญาข้างล่าง <strong>จะแก้สัญญาด้วยไหม</strong> เลือก 1 ข้อ
      </legend>
      {others.map((c) => (
        <label key={c.id} className={option(c.id)}>
          <input type="radio" name={name} className="mt-1" checked={form.contractChoice === c.id} onChange={() => pick(c.id)} />
          <span className="min-w-0">
            <span className="font-semibold text-slate-900">แก้สัญญา {c.number}</span>
            {c.customerName && <span className="text-slate-600"> · {c.customerName}</span>}
            <span className="block text-xs text-slate-600">
              ดาวน์ในสัญญา {bahtText(c.downPayment)} · ดาวน์ในบิล {bahtText(down)}
            </span>
            {c.downBlocked && <span className="block text-xs text-red-700">แก้ดาวน์ไม่ได้: {c.downBlocked}</span>}
            {c.planBlocked && <span className="block text-xs text-red-700">แก้ค่างวดไม่ได้: {c.planBlocked}</span>}
          </span>
        </label>
      ))}
      <label className={option(null)}>
        <input type="radio" name={name} className="mt-1" checked={form.contractChoice === null} onChange={() => pick(null)} />
        <span>
          <span className="font-semibold text-slate-900">ไม่แก้สัญญา</span>
          <span className="block text-xs text-slate-600">แก้เฉพาะบิลและเก๊ะ ยอดในสัญญายังเป็นยอดเดิม</span>
        </span>
      </label>
    </fieldset>
  );
}

function useDebounced(value: string, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** รับค่างวดผิดสัญญา → ย้ายเงินไปสัญญาที่ถูก ยอดเท่าเดิม (E4) · ค้นด้วยช่องค้นเดียวกับหน้ารับค่างวด */
function MoveContract({ current, original, form, setForm }: {
  current: LinkedContract; original: number | null; form: BillForm; setForm: (f: BillForm) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const q = useDebounced(query.trim(), 300);
  const search = useQuery({
    queryKey: ['contract-pay', 'search', q], queryFn: () => contractPayApi.search(q),
    enabled: open && !form.move && q.length >= 2, staleTime: 10_000,
  });
  const rows = (search.data?.contracts ?? []).filter((c) => c.id !== current.id);
  const pick = (contractId: string) => {
    const row: ContractRow | undefined = rows.find((c) => c.id === contractId);
    if (!row) return;
    if (!row.payable) {
      setProblem(`สัญญา ${row.number} รับเงินไม่ได้ (${row.statusLabel})`);
      return;
    }
    setProblem(null);
    setForm({ ...form, move: row, amount: original == null ? '' : String(original) });
  };

  if (form.move) {
    return (
      <div className="flex items-start justify-between gap-2 rounded-lg border border-brand-300 bg-brand-50 p-2.5 text-sm">
        <div className="min-w-0">
          <div><ArrowRightLeft className="mr-1 inline h-4 w-4 align-[-2px] text-brand-700" aria-hidden />ย้ายไปสัญญา <strong>{form.move.number}</strong></div>
          <div className="text-xs text-slate-600">{form.move.customerName ?? '-'} · {form.move.device ?? '-'}</div>
          <div className="text-xs text-slate-600">ยอดเงินเท่าเดิม เปลี่ยนเฉพาะสัญญา</div>
        </div>
        <button type="button" className="shrink-0 rounded p-1.5 hover:bg-white" aria-label="ไม่ย้ายสัญญาแล้ว"
                onClick={() => setForm({ ...form, move: null })}><X className="h-4 w-4" /></button>
      </div>
    );
  }
  if (!open) {
    return (
      <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => setOpen(true)}>
        <ArrowRightLeft className="h-3.5 w-3.5" /> รับผิดสัญญา ย้ายไป…
      </button>
    );
  }
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">ค้นสัญญาที่ถูกต้อง</label>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" aria-hidden />
        <input id={id} className="input pl-9" value={query} autoComplete="off" autoFocus
               placeholder="เลขสัญญา เบอร์ ชื่อ หรือ IMEI" onChange={(e) => { setQuery(e.target.value); setProblem(null); }} />
      </div>
      {problem && <p role="alert" className="text-xs text-red-600">{problem}</p>}
      <div aria-live="polite" className="text-xs text-slate-500">
        {search.isFetching && 'กำลังค้น…'}
        {search.isError && <span className="text-red-600">{extractErrorMessage(search.error)}</span>}
        {!search.isFetching && search.data?.contractsUnavailable && (
          <span className="text-red-600">{search.data.message ?? 'ติดต่อระบบสินเชื่อไม่ได้ ลองใหม่'}</span>
        )}
        {!search.isFetching && search.isSuccess && !search.data.contractsUnavailable && rows.length === 0 && 'ไม่พบสัญญาอื่น'}
      </div>
      {rows.length > 0 && <ul className="max-h-60 space-y-1.5 overflow-y-auto"><ContractResults rows={rows} onPick={pick} /></ul>}
      <p className="text-xs text-slate-500"><Info className="mr-1 inline h-3.5 w-3.5 align-[-2px]" aria-hidden />ย้ายสัญญาแล้วยอดเงินต้องเท่าเดิม</p>
    </div>
  );
}
