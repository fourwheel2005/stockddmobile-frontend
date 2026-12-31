/**
 * รับค่างวดของสัญญาในระบบสัญญาด้วยเลขสัญญา (FIX-247)
 * - ยอดค้าง/ค่าปรับมาจากระบบสัญญาทุกครั้งที่เลือก · สัญญาตัดยอดก่อน แล้ว POS จึงออกบิล
 * - ยังไม่รู้ผล = ถามซ้ำด้วยรหัสเดิมทุก 5 วินาที (รหัสอยู่รอด Refresh) ห้ามรับเงินซ้ำ
 */
import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Ban, Banknote, Clock, Landmark, TriangleAlert, X } from 'lucide-react';
import {
  contractPayApi, type ContractDetail, type ContractPaymentBody, type ContractPaymentView,
} from '@/api/contractPay';
import { extractErrorMessage } from '@/api/client';
import { CashierPicker } from '@/components/pos/CashierPicker';
import { formatDate, formatDateTime, formatTHB } from '@/lib/format';
import {
  asAnotherTransfer, askAgainMs, chips, neverStarted, surelyNotStarted, nextStep, payBody, payProblem, transferInput, type PayForm,
} from '@/lib/pos/contractPayment';
import { changeFromTender, suggestTenders } from '@/lib/pos/tender';
import { newRequestId } from '@/lib/requestId';
import { useBranchStore } from '@/stores/branchStore';
import type { SalesOrderResponse } from '@/types/api';

type Method = 'CASH' | 'TRANSFER';

const CHANNEL_TH: Record<ContractDetail['recent'][number]['channel'], string> = {
  CASH: 'เงินสด', TRANSFER: 'โอน', CASH_AND_TRANSFER: 'เงินสดและโอน',
};

/** ข้อมูลสัญญาที่เลือก */
export function ContractSummary({ contract: c }: { contract: ContractDetail }) {
  return (
    <div className="space-y-1.5 text-xs">
      <div className="text-slate-500">
        {c.customerName ?? '-'}{c.phoneTail ? ` · เบอร์ลงท้าย ${c.phoneTail}` : ''}
        <br />{c.device ?? '-'}{c.imei ? ` · IMEI ${c.imei}` : ''}
        <br />{c.branchName ?? '-'} · {c.statusLabel}
      </div>
      {c.payable && (
        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 tabular-nums">
          <span className="text-slate-500">จ่ายแล้ว</span>
          <span className="text-right">{c.paid} / {c.total} งวด</span>
          {c.daysLate > 0 && (
            <><span className="text-slate-500">ค้างมาแล้ว</span>
              <span className="text-right font-semibold text-red-700">{c.daysLate} วัน</span></>
          )}
          {c.daysLate <= 0 && c.nextDueDate && (
            <><span className="text-slate-500">ครบกำหนดถัดไป</span>
              <span className="text-right">{formatDate(c.nextDueDate)}</span></>
          )}
        </div>
      )}
      {c.payable && (
        <div className="rounded border border-slate-200 bg-slate-50 px-2 py-1.5 tabular-nums">
          {c.due.lines.map((l, i) => (
            <div key={i} className="flex justify-between gap-2">
              <span>{l.label}{l.days != null ? ` (ค้าง ${l.days} วัน)` : ''}</span>
              <span>{formatTHB(l.amount)}</span>
            </div>
          ))}
          <div className="mt-1 flex justify-between gap-2 border-t border-slate-200 pt-1 text-sm font-bold">
            <span>{c.due.next ? 'งวดถัดไป (ยังไม่ถึงกำหนด)' : 'ยอดที่ต้องชำระตอนนี้'}</span>
            <span>{formatTHB(c.due.total)}</span>
          </div>
          <div className="flex justify-between gap-2 text-slate-500">
            <span>ค้างทั้งสัญญา</span><span>{formatTHB(c.owed)}</span>
          </div>
        </div>
      )}
      {!c.payable && (
        <div className="rounded bg-amber-50 px-2 py-1 font-semibold text-amber-800">
          <Ban className="inline h-3.5 w-3.5 align-[-2px]" /> {c.reason ?? 'สัญญานี้ไม่มียอดให้รับ'}
        </div>
      )}
      {c.waitingSlips > 0 && (
        <div className="rounded bg-amber-50 px-2 py-1 text-amber-800">
          <TriangleAlert className="inline h-3.5 w-3.5 align-[-2px]" /> ลูกค้าส่งสลิปมาแล้ว {c.waitingSlips} ใบ รอตรวจในระบบสัญญา
          — ถามลูกค้าก่อนรับซ้ำ
        </div>
      )}
      {c.recent.length > 0 && (
        <div className="border-t border-slate-100 pt-1 text-slate-500">
          {c.recent.map((r) => (
            <div key={r.no} className="flex justify-between gap-2">
              <span>{formatDateTime(r.at)} · #{String(r.no).padStart(4, '0')} · {CHANNEL_TH[r.channel]}
                {r.billNo ? ` · ${r.billNo}` : ''}</span>
              <span className="tabular-nums">{formatTHB(r.amount)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** รายการของสาขาที่ยังไม่จบ — ระบบทำต่อให้เอง แต่พนักงานเลิกได้ถ้าไม่ได้รับเงินจริง */
export function UnfinishedPayments({ rows, onGiveUp, busy }: {
  rows: ContractPaymentView[]; onGiveUp: (key: string) => void; busy: boolean;
}) {
  if (rows.length === 0) return null;
  return (
    <div className="space-y-1 rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
      <div className="font-semibold">
        <Clock className="inline h-3.5 w-3.5 align-[-2px]" /> ค่างวดสัญญาที่ยังไม่จบ {rows.length} รายการ — อย่ารับเงินซ้ำ
      </div>
      {rows.map((r) => (
        <div key={r.clientRequestId} className="rounded border border-amber-200 bg-white px-2 py-1">
          <div className="flex justify-between gap-2 font-semibold">
            <span>สัญญา {r.contractNumber}</span><span className="tabular-nums">{formatTHB(r.amount)}</span>
          </div>
          <div className="text-slate-500">
            {r.customerName ?? '-'} · {r.cashierName} · {formatDateTime(r.startedAt)}
          </div>
          <div>{r.message}</div>
          {r.canGiveUp && <GiveUpButton busy={busy} onGiveUp={() => onGiveUp(r.clientRequestId)} />}
        </div>
      ))}
    </div>
  );
}

/** กด 2 ครั้ง: เลิกแล้วสัญญาจะไม่ถูกตัดยอด */
function GiveUpButton({ busy, onGiveUp }: { busy: boolean; onGiveUp: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" disabled={busy} onClick={() => setAsking(true)}
              className="mt-1 min-h-8 rounded border border-slate-300 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-50">
        เลิกรายการนี้
      </button>
    );
  }
  return (
    <div className="mt-1 flex flex-wrap items-center gap-2">
      <span>สัญญาจะไม่ถูกตัดยอด คืนเงินให้ลูกค้าเมื่อขึ้นว่ายกเลิกแล้ว</span>
      <button type="button" disabled={busy} onClick={onGiveUp}
              className="min-h-8 rounded bg-red-600 px-2 py-1 font-medium text-white disabled:opacity-50">ยืนยันเลิก</button>
      <button type="button" onClick={() => setAsking(false)} className="min-h-8 px-2 py-1 text-slate-600">ไม่เลิก</button>
    </div>
  );
}

/** สิ่งที่พนักงานเห็นระหว่างรอผล และเมื่อระบบสัญญาไม่รับ · view null = ยังไม่มีคำตอบเลย */
export function PaymentProgress({ body, view, offline, busy, onGiveUp, onAnother, onClose }: {
  body: ContractPaymentBody; view: ContractPaymentView | null; offline: boolean; busy: boolean;
  onGiveUp: () => void; onAnother: () => void; onClose: () => void;
}) {
  const step = view ? nextStep(view) : 'wait';
  if (step === 'wait' || step === 'print') {
    const slow = offline || view != null;
    return (
      <div role="status" className={`space-y-1 rounded-md border p-3 text-sm ${slow
        ? 'border-amber-400 bg-amber-50 text-amber-900' : 'border-slate-200 bg-white text-slate-700'}`}>
        <div className="font-bold">
          <Clock className="inline h-4 w-4 align-[-2px]" /> {slow
            ? view?.message ?? 'ยังไม่ยืนยันกับระบบสัญญา — อย่ารับเงินซ้ำ'
            : 'กำลังส่งให้ระบบสัญญา...'}
        </div>
        <div className="text-xs">
          {view ? `สัญญา ${view.contractNumber} · ` : ''}{formatTHB(body.amount)}
          {slow ? ' · ระบบถามซ้ำให้เอง' : ''}
        </div>
        {view?.canGiveUp && <div className="text-xs"><GiveUpButton busy={busy} onGiveUp={onGiveUp} /></div>}
      </div>
    );
  }
  return (
    <div role="alert" className="space-y-2 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-800">
      <div className="font-bold">
        <Ban className="inline h-4 w-4 align-[-2px]" /> {view?.state === 'CANCELLED' ? '' : 'ไม่ได้ตัดยอด — '}{view?.message}
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        {step === 'confirm' && (
          <button type="button" onClick={onAnother}
                  className="min-h-9 rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white">
            เป็นเงินโอนคนละรายการ รับต่อ
          </button>
        )}
        <button type="button" onClick={onClose}
                className="min-h-9 rounded border border-slate-300 bg-white px-3 py-1.5 font-semibold text-slate-700">
          {step === 'reload' ? 'ดูยอดใหม่' : step === 'confirm' ? 'ไม่รับรายการนี้' : 'ตกลง'}
        </button>
      </div>
    </div>
  );
}

/** ส่งและตามผลของรายการเดียว — อยู่จนรู้ผลแน่ */
export function ContractPaymentRunner({ body, resumed, setBody, onCollected }: {
  body: ContractPaymentBody;
  /** กู้มาจากก่อน Refresh: คำขอเดิมอาจยังเดินอยู่ */
  resumed: boolean;
  setBody: (b: ContractPaymentBody | null) => void;
  onCollected: (order: SalesOrderResponse, method: Method) => void;
}) {
  const qc = useQueryClient();
  const key = body.clientRequestId;
  const queryKey = ['contract-payment', key];
  const unansweredAt = useRef<number | null>(resumed ? Date.now() : null);
  const run = useQuery({
    queryKey,
    queryFn: async () => {
      try {
        return await contractPayApi.pay(body);
      } catch (e) {
        const status = axios.isAxiosError(e) ? e.response?.status : undefined;
        if (!neverStarted(status)) unansweredAt.current = Date.now();
        throw e;
      }
    },
    retry: false,
    refetchOnWindowFocus: false,
    refetchInterval: (q) => {
      if (q.state.data && nextStep(q.state.data) !== 'wait') return false;
      return askAgainMs(q.state.dataUpdateCount + q.state.errorUpdateCount);
    },
  });
  const giveUp = useMutation({
    mutationFn: () => contractPayApi.giveUp(key),
    onSuccess: (v) => qc.setQueryData(queryKey, v),
    onError: (e) => { toast.error(extractErrorMessage(e)); void run.refetch(); },
  });
  const view = run.data ?? null;
  const settled = useRef<string | null>(null);

  const finish = () => {
    qc.invalidateQueries({ queryKey: ['contract-pay'] });
    setBody(null);
  };

  useEffect(() => {
    if (settled.current === key) return;
    if (view?.state === 'BILLED' && view.order) {   // พิมพ์ครั้งเดียวต่อรายการ
      settled.current = key;
      const change = view.order.changeAmount ?? 0;
      toast.success(`ออกบิลค่างวด ${view.order.billNo} · ${formatTHB(view.amount)}${change > 0 ? ` · ทอน ${formatTHB(change)}` : ''}`);
      onCollected(view.order, view.paymentMethod);
      finish();
      return;
    }
    const status = axios.isAxiosError(run.error) ? run.error.response?.status : undefined;
    if (!view && surelyNotStarted(status, unansweredAt.current, Date.now())) {            // เช่น เก๊ะปิด — ยังไม่มีรายการ
      settled.current = key;
      toast.error(extractErrorMessage(run.error));
      finish();
    }
  }, [view, run.error]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <PaymentProgress body={body} view={view} offline={run.isError} busy={giveUp.isPending}
                     onGiveUp={() => giveUp.mutate()}
                     onAnother={() => setBody(asAnotherTransfer(body, newRequestId()))}
                     onClose={finish} />
  );
}

interface PanelProps {
  contractId: string;
  initialMethod: Method;
  cashierProfileId: string;
  setCashierProfileId: (id: string) => void;
  hasOpenSession: boolean;
  onBack: () => void;
  onPay: (body: ContractPaymentBody) => void;
}

export function ContractPaymentPanel({
  contractId, initialMethod, cashierProfileId, setCashierProfileId, hasOpenSession, onBack, onPay,
}: PanelProps) {
  const query = useQuery({
    queryKey: ['contract-pay', 'contract', contractId],
    queryFn: () => contractPayApi.contract(contractId),
    refetchOnMount: 'always',
  });
  const c = query.data;
  const [form, setForm] = useState<PayForm>({
    amount: 0, method: initialMethod, tendered: '', transferredAt: '', reference: '',
  });
  const set = (part: Partial<PayForm>) => setForm((f) => ({ ...f, ...part }));

  // ยอดเปลี่ยนระหว่างเปิดหน้าไว้ → ให้เลือกใหม่จากยอดใหม่
  const version = c?.version;
  useEffect(() => { setForm((f) => ({ ...f, amount: 0, tendered: '' })); }, [version]);

  const now = new Date();
  const problem = c?.payable ? payProblem(form, c, now) : null;
  const change = form.method === 'CASH' ? changeFromTender(form.tendered, form.amount) : null;

  return (
    <div className="space-y-2">
      <div className="rounded-md border border-emerald-300 bg-white p-2">
        <div className="flex items-start justify-between gap-2">
          <div className="text-sm font-bold text-slate-800">
            {c ? `สัญญา ${c.number}` : query.isError ? 'เปิดสัญญาไม่ได้' : 'กำลังโหลดสัญญา...'}
          </div>
          <button type="button" onClick={onBack} aria-label="เปลี่ยนสัญญา"
                  className="-m-1 p-1 text-slate-400 hover:text-slate-600"><X className="h-4 w-4" /></button>
        </div>
        {query.isError && !c && (
          <div className="text-xs text-red-700">
            {extractErrorMessage(query.error)}{' '}
            <button type="button" className="underline" onClick={() => void query.refetch()}>ลองใหม่</button>
          </div>
        )}
        {c && <ContractSummary contract={c} />}
      </div>

      {c?.payable && (
        <>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {chips(c.open, c.owed).map((x) => (
              <button key={x.label} type="button" onClick={() => set({ amount: x.amount })}
                      aria-pressed={form.amount === x.amount}
                      className={`min-h-9 rounded border px-2.5 py-1 font-medium tabular-nums ${form.amount === x.amount
                        ? 'border-emerald-500 bg-emerald-600 text-white' : 'border-emerald-300 bg-white hover:bg-emerald-100'}`}>
                {x.label} {formatTHB(x.amount)}
              </button>
            ))}
          </div>
          <div>
            <label htmlFor="contract-pay-amount" className="text-[11px] text-slate-500">ยอดที่รับ (บาท)</label>
            <input id="contract-pay-amount" type="number" inputMode="decimal" min={0} step="0.01"
                   className="input text-right text-lg font-bold" placeholder="0"
                   value={form.amount || ''} onChange={(e) => set({ amount: Number(e.target.value) || 0 })} />
          </div>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="วิธีรับค่างวด">
            <button type="button" role="radio" aria-checked={form.method === 'CASH'} onClick={() => set({ method: 'CASH' })}
                    className={`rounded-md border px-3 py-1.5 text-sm ${form.method === 'CASH'
                      ? 'border-emerald-500 bg-white font-semibold text-emerald-800' : 'border-slate-200 text-slate-600'}`}>
              <Banknote className="inline h-4 w-4 align-[-2px]" /> เงินสด (เข้าเก๊ะ)
            </button>
            <button type="button" role="radio" aria-checked={form.method === 'TRANSFER'} onClick={() => set({ method: 'TRANSFER' })}
                    className={`rounded-md border px-3 py-1.5 text-sm ${form.method === 'TRANSFER'
                      ? 'border-sky-500 bg-white font-semibold text-sky-800' : 'border-slate-200 text-slate-600'}`}>
              <Landmark className="inline h-4 w-4 align-[-2px]" /> โอน (ไม่แตะเงินสด)
            </button>
          </div>

          {form.method === 'CASH' && form.amount > 0 && (
            <div className="rounded-lg border border-emerald-200 bg-white p-2">
              <label htmlFor="contract-pay-tendered" className="mb-1 block text-xs font-semibold text-emerald-800">รับเงินมา / ทอนเงิน</label>
              <input id="contract-pay-tendered" type="number" min={0} step="0.01" inputMode="decimal"
                     className="input w-full text-right text-lg font-semibold tabular-nums" placeholder="ลูกค้าให้มา..."
                     value={form.tendered} onChange={(e) => set({ tendered: e.target.value })} />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {[form.amount, ...suggestTenders(form.amount)].map((v, i) => (
                  <button key={v} type="button" onClick={() => set({ tendered: String(v) })}
                          className="rounded border border-emerald-300 bg-white px-2.5 py-1 text-xs font-medium tabular-nums hover:bg-emerald-100">
                    {i === 0 ? 'พอดี' : v.toLocaleString('th-TH')}
                  </button>
                ))}
              </div>
              {change != null && change >= 0 && (
                <div className="mt-2 flex items-baseline justify-between rounded-md bg-emerald-600 px-3 py-2 text-white">
                  <span className="text-sm font-medium">เงินทอน</span>
                  <span className="text-2xl font-bold tabular-nums">{formatTHB(change)}</span>
                </div>
              )}
            </div>
          )}
          {form.method === 'TRANSFER' && (
            <div className="space-y-2 rounded-lg border border-sky-200 bg-white p-2 text-xs">
              <label htmlFor="contract-pay-time" className="block font-semibold text-sky-800">เวลาที่โอน (วันนี้เท่านั้น)</label>
              <input id="contract-pay-time" type="datetime-local" className="input"
                     value={transferInput(form.transferredAt, now)} onChange={(e) => set({ transferredAt: e.target.value })} />
              <input className="input" placeholder="เลขอ้างอิงสลิป (ถ้ามี)" aria-label="เลขอ้างอิงสลิป" maxLength={100}
                     value={form.reference} onChange={(e) => set({ reference: e.target.value })} />
              <div className="text-slate-500">โอนก่อนวันนี้ ให้บันทึกพร้อมสลิปในระบบสัญญา</div>
            </div>
          )}
          <CashierPicker selectedId={cashierProfileId} onSelect={setCashierProfileId} compact />
          <p className="text-[11px] text-slate-500">ปิดก่อนกำหนดแบบมีส่วนลด ให้ทำในระบบสัญญา</p>
          {!hasOpenSession && (
            <div className="rounded bg-amber-100 px-2 py-1 text-[11px] text-amber-800">
              <TriangleAlert className="inline h-3.5 w-3.5 align-[-2px]" /> ต้องเปิดเก๊ะเงินสดก่อนถึงจะออกบิลได้ (ยอดโอนก็ต้องลง audit ของกะ)
            </div>
          )}
          {problem && form.amount > 0 && (
            <div className="rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-700">{problem}</div>
          )}
          <button type="button" disabled={!!problem || !hasOpenSession || !cashierProfileId || query.isFetching}
                  onClick={() => onPay(payBody(form, c, newRequestId(), new Date(), {
                    branchId: useBranchStore.getState().activeBranchId ?? undefined, cashierProfileId,
                  }))}
                  className="btn-primary w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50">
            รับเงิน {form.amount > 0 ? formatTHB(form.amount) : ''}
          </button>
        </>
      )}
    </div>
  );
}
