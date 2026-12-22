/**
 * รับชำระค่างวดหน้าร้าน (FIX-085 / FIX-194 / FIX-244)
 * - ค้นสัญญาผ่อน (เบอร์/ชื่อ/IMEI/เลขบิล) → เลือกแล้วระบบเติมค่างวดให้ บอกงวดที่ จ่ายแล้ว คงเหลือ
 * - "รับเงินมา" → ระบบคิดเงินทอน (บิล/เก๊ะรับแค่ค่างวด)
 * - สัญญาที่ไม่อยู่ในระบบ → กรอกยอดเองเหมือนเดิม
 */
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Banknote, CheckCircle2, ChevronDown, ChevronUp, Landmark, Receipt, Search, TriangleAlert, X } from 'lucide-react';
import { posApi } from '@/api/pos';
import { extractErrorMessage } from '@/api/client';
import { formatTHB } from '@/lib/format';
import { useBranchStore } from '@/stores/branchStore';
import { useDraftState } from '@/hooks/useDraftState';
import { CashierPicker } from '@/components/pos/CashierPicker';
import { changeFromTender, round2, suggestTenders } from '@/lib/pos/tender';
import { collectionProblem, coverLabel, dueFor } from '@/lib/pos/installmentCollection';
import { phoneProblem } from '@/lib/phone';
import type { Customer, InstallmentAccount, SalesOrderResponse } from '@/types/api';
import { PhoneInput } from '@/components/PhoneInput';

interface Props {
  /** วิธีรับเงินของหน้า POS ตอนเปิดการ์ด */
  initialMethod: 'CASH' | 'TRANSFER';
  customer: Customer | null;
  cashierProfileId: string;
  setCashierProfileId: (id: string) => void;
  hasOpenSession: boolean;
  onCollected: (order: SalesOrderResponse, method: 'CASH' | 'TRANSFER') => void;
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function InstallmentCollectionCard({
  initialMethod, customer, cashierProfileId, setCashierProfileId, hasOpenSession, onCollected,
}: Props) {
  const qc = useQueryClient();
  const [open, setOpen] = useDraftState('pos.collectOpen', false);
  const [method, setMethod] = useDraftState<'CASH' | 'TRANSFER'>('pos.collectMethod', 'CASH');
  const [amount, setAmount] = useDraftState<number>('pos.collectAmount', 0);
  const [name, setName] = useDraftState('pos.collectName', '');
  const [phone, setPhone] = useDraftState('pos.collectPhone', '');
  const [note, setNote] = useDraftState('pos.collectNote', '');
  const [reference, setReference] = useDraftState('pos.collectReference', '');
  const [tendered, setTendered] = useDraftState('pos.collectTendered', '');
  const [query, setQuery] = useDraftState('pos.collectQuery', '');
  const [contractId, setContractId] = useDraftState<string | null>('pos.collectContractId', null);
  const [count, setCount] = useDraftState<number>('pos.collectCount', 1);

  // ลูกค้าที่เลือกไว้ในหน้า POS → ค้นสัญญาด้วยเบอร์ให้เลย
  useEffect(() => {
    if (open && customer?.phone && !query && !contractId) setQuery(customer.phone);
  }, [open, customer?.phone]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = useDebounced(query.trim(), 300);
  const searchQuery = useQuery({
    queryKey: ['installment-accounts', 'search', q],
    queryFn: () => posApi.searchInstallmentAccounts(q),
    enabled: open && !contractId && q.length >= 2,
    staleTime: 10_000,
  });
  const accountQuery = useQuery({
    queryKey: ['installment-accounts', contractId],
    queryFn: () => posApi.getInstallmentAccount(contractId!),
    enabled: open && !!contractId,
  });
  const account: InstallmentAccount | null = contractId ? accountQuery.data ?? null : null;
  const computable = !!account?.computable;

  function pick(a: InstallmentAccount) {
    setContractId(a.orderId);
    setCount(1);
    setAmount(a.computable && !a.closed ? dueFor(a, 1) : 0);
    setTendered('');
  }
  function unpick() {
    setContractId(null);
    setCount(1);
    setAmount(0);
    setTendered('');
  }
  function payInstallments(n: number) {
    if (!account) return;
    setCount(n);
    setAmount(dueFor(account, n));
  }

  const change = method === 'CASH' ? changeFromTender(tendered, amount) : null;
  const problem = collectionProblem({ amount, account, method, tenderedText: tendered })
    ?? (!customer && !account ? phoneProblem(phone) : null);   // FIX-245
  const label = computable && amount > 0 ? coverLabel(account!, amount) : '';
  const countChips = useMemo(() => {
    const left = account?.installmentsLeft ?? 0;
    return Array.from({ length: Math.min(left, 4) }, (_, i) => i + 1);
  }, [account?.installmentsLeft]);

  const collect = useMutation({
    mutationFn: () => posApi.collectInstallment({
      amount: round2(amount),
      customerId: customer?.id,
      customerName: !customer && name.trim() ? name.trim() : undefined,
      customerPhone: !customer && phone.trim() ? phone.trim() : undefined,
      note: note.trim() || undefined,
      branchId: useBranchStore.getState().activeBranchId ?? undefined,
      cashierProfileId,
      paymentMethod: method,
      paymentReference: method === 'TRANSFER' ? (reference.trim() || undefined) : undefined,
      installmentOrderId: account?.orderId,
      tenderedAmount: method === 'CASH' && tendered.trim() !== '' ? round2(Number(tendered)) : undefined,
    }),
    onSuccess: (order) => {
      const changeText = order.changeAmount != null && order.changeAmount > 0 ? ` · ทอน ${formatTHB(order.changeAmount)}` : '';
      toast.success(`ออกบิลค่างวด ${order.billNo} · ${formatTHB(order.grandTotal)}${method === 'TRANSFER' ? ' (โอน)' : ''}${changeText}`);
      qc.invalidateQueries({ queryKey: ['installment-accounts'] });
      onCollected(order, method);
      setAmount(0);
      setName('');
      setPhone('');
      setNote('');
      setReference('');
      setTendered('');
      setQuery('');
      setContractId(null);
      setCount(1);
      setOpen(false);
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  if (!open) {
    return (
      <div className="mt-2 rounded-md border border-emerald-200 bg-emerald-50/50">
        <button type="button"
                onClick={() => { setMethod(initialMethod); setOpen(true); }}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-semibold text-emerald-800 hover:bg-emerald-100/60">
          <Receipt className="h-4 w-4" /> รับชำระค่างวด (ลูกค้าจ่ายค่างวด สด/โอน)
          <ChevronDown className="ml-auto h-4 w-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="mt-2 space-y-2 rounded-md border border-emerald-200 bg-emerald-50/50 p-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-emerald-800">
          <Receipt className="inline h-4 w-4 align-[-2px]" /> รับชำระค่างวด ({method === 'CASH' ? 'เงินสด' : 'เงินโอน'})
        </span>
        <button type="button" onClick={() => setOpen(false)} aria-label="ย่อ"
                className="text-slate-400 hover:text-slate-600"><ChevronUp className="h-4 w-4" /></button>
      </div>
      <p className="text-[11px] leading-tight text-slate-500">
        ออกบิล/ใบเสร็จรับค่างวด <strong>ไม่ตัดสต็อก</strong> · เลือกสัญญาผ่อนแล้วระบบเติมค่างวดให้ · ลูกค้าให้เงินมาเกิน ใส่ช่อง "รับเงินมา" ระบบคิดเงินทอน
      </p>

      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="วิธีรับค่างวด">
        <button type="button" role="radio" aria-checked={method === 'CASH'} onClick={() => setMethod('CASH')}
                className={`rounded-md border px-3 py-1.5 text-sm ${method === 'CASH'
                  ? 'border-emerald-500 bg-white font-semibold text-emerald-800' : 'border-slate-200 text-slate-600'}`}>
          <Banknote className="inline h-4 w-4 align-[-2px]" /> เงินสด (เข้าเก๊ะ)
        </button>
        <button type="button" role="radio" aria-checked={method === 'TRANSFER'} onClick={() => setMethod('TRANSFER')}
                className={`rounded-md border px-3 py-1.5 text-sm ${method === 'TRANSFER'
                  ? 'border-sky-500 bg-white font-semibold text-sky-800' : 'border-slate-200 text-slate-600'}`}>
          <Landmark className="inline h-4 w-4 align-[-2px]" /> โอน (ไม่แตะเงินสด)
        </button>
      </div>

      {/* ── สัญญาผ่อน ── */}
      {!contractId ? (
        <div className="rounded-md border border-slate-200 bg-white p-2">
          <label className="text-[11px] font-semibold text-slate-600">สัญญาผ่อน (ค้นด้วยเบอร์ / ชื่อ / IMEI / เลขบิลขาย)</label>
          <div className="relative mt-1">
            <Search className="pointer-events-none absolute left-2 top-2.5 h-4 w-4 text-slate-400" />
            <input className="input pl-8" placeholder="เช่น 0812345678 หรือ IMEI"
                   value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          {q.length >= 2 && searchQuery.isFetching && <div className="mt-1 text-xs text-slate-500">กำลังค้นหา...</div>}
          {q.length >= 2 && searchQuery.data && searchQuery.data.length === 0 && (
            <div className="mt-1 text-xs text-slate-500">ไม่พบสัญญาผ่อนในระบบ — กรอกยอดค่างวดเองด้านล่างได้ (สัญญาเก่า/ระบบผ่อนภายนอก)</div>
          )}
          {searchQuery.data && searchQuery.data.length > 0 && (
            <ul className="mt-1 max-h-56 space-y-1 overflow-y-auto">
              {searchQuery.data.map((a) => (
                <li key={a.orderId}>
                  <button type="button" onClick={() => pick(a)}
                          className="w-full rounded border border-slate-200 px-2 py-1.5 text-left text-xs hover:border-emerald-400 hover:bg-emerald-50">
                    <div className="flex justify-between gap-2">
                      <span className="font-semibold text-slate-800">{a.device ?? '-'}</span>
                      <span className={a.closed ? 'text-emerald-700' : 'text-slate-600'}>
                        {a.closed ? 'จ่ายครบแล้ว' : a.computable ? `คงเหลือ ${formatTHB(a.remaining ?? 0)}` : 'ไม่มีค่างวด'}
                      </span>
                    </div>
                    <div className="text-slate-500">
                      {a.customerName ?? '-'}{a.customerPhone ? ` · ${a.customerPhone}` : ''} · {a.billNo}
                      {a.computable && !a.closed ? ` · งวดถัดไป ${a.nextNo}/${a.months} (${formatTHB(a.dueNow ?? 0)})` : ''}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="rounded-md border border-emerald-300 bg-white p-2 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-sm font-semibold text-slate-800">{account?.device ?? 'กำลังโหลดสัญญา...'}</div>
              {account && (
                <div className="text-slate-500">
                  {account.imei ? `IMEI ${account.imei} · ` : ''}{account.customerName ?? '-'}
                  {account.customerPhone ? ` · ${account.customerPhone}` : ''} · บิลขาย {account.billNo}
                </div>
              )}
            </div>
            <button type="button" onClick={unpick} className="text-slate-400 hover:text-slate-600" aria-label="เปลี่ยนสัญญา">
              <X className="h-4 w-4" />
            </button>
          </div>
          {account && computable && (
            <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5 tabular-nums">
              <span className="text-slate-500">ผ่อน</span>
              <span className="text-right">{account.months} งวด × {formatTHB(account.monthly ?? 0)}</span>
              <span className="text-slate-500">จ่ายแล้ว</span>
              <span className="text-right">{account.installmentsPaid} งวด ({formatTHB(account.paid ?? 0)})</span>
              <span className="text-slate-500">คงเหลือ</span>
              <span className="text-right font-semibold">{formatTHB(account.remaining ?? 0)} ({account.installmentsLeft} งวด)</span>
            </div>
          )}
          {account && !computable && (
            <div className="mt-1.5 rounded bg-amber-50 px-2 py-1 text-amber-800">บิลนี้ไม่มีค่างวด/จำนวนงวด — กรอกยอดเอง</div>
          )}
          {account?.closed && (
            <div className="mt-1.5 rounded bg-emerald-50 px-2 py-1 font-semibold text-emerald-700">
              <CheckCircle2 className="inline h-3.5 w-3.5 align-[-2px]" /> สัญญานี้จ่ายครบแล้ว
            </div>
          )}
          {account && account.unlinkedCount > 0 && (
            <div className="mt-1.5 rounded bg-amber-50 px-2 py-1 text-amber-800">
              <TriangleAlert className="inline h-3.5 w-3.5 align-[-2px]" /> มีบิลค่างวดเก่าเบอร์นี้ {account.unlinkedCount} ใบ
              ({formatTHB(account.unlinkedTotal)}) ที่ยังไม่ผูกสัญญา — ยอด "จ่ายแล้ว" ยังไม่นับ ตรวจงวดกับลูกค้าก่อนรับ
            </div>
          )}
          {account && account.payments.length > 0 && (
            <div className="mt-1.5 border-t border-slate-100 pt-1 text-slate-500">
              {account.payments.slice(0, 3).map((p) => (
                <div key={p.orderId} className={`flex justify-between ${p.status !== 'PAID' ? 'line-through' : ''}`}>
                  <span>{p.paidAt ? new Date(p.paidAt).toLocaleDateString('th-TH') : ''} {p.billNo}</span>
                  <span className="tabular-nums">{formatTHB(p.amount)}</span>
                </div>
              ))}
            </div>
          )}
          {account && computable && !account.closed && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {countChips.map((n) => (
                <button key={n} type="button" onClick={() => payInstallments(n)}
                        className={`rounded border px-2.5 py-1 font-medium ${count === n && amount === dueFor(account, n)
                          ? 'border-emerald-500 bg-emerald-600 text-white' : 'border-emerald-300 bg-white hover:bg-emerald-100'}`}>
                  {n} งวด
                </button>
              ))}
              <button type="button" onClick={() => { setCount(account.installmentsLeft ?? 1); setAmount(account.remaining ?? 0); }}
                      className={`rounded border px-2.5 py-1 font-medium ${amount === account.remaining
                        ? 'border-emerald-500 bg-emerald-600 text-white' : 'border-emerald-300 bg-white hover:bg-emerald-100'}`}>
                ปิดยอด {formatTHB(account.remaining ?? 0)}
              </button>
            </div>
          )}
        </div>
      )}

      <div>
        <label className="text-[11px] text-slate-500">ยอดค่างวดที่รับ (บาท){label ? ` — ${label}` : ''}</label>
        <input type="number" inputMode="decimal" min={0} className="input text-right text-lg font-bold"
               placeholder="0"
               value={amount || ''} onChange={(e) => setAmount(Number(e.target.value) || 0)} />
      </div>

      {method === 'CASH' && amount > 0 && (
        <div className="rounded-lg border border-emerald-200 bg-white p-2">
          <div className="mb-1 text-xs font-semibold text-emerald-800">
            <Banknote className="inline h-4 w-4 align-[-2px]" /> รับเงินมา / ทอนเงิน
          </div>
          <input type="number" min={0} step="0.01" inputMode="decimal"
                 className="input w-full text-right text-lg font-semibold tabular-nums"
                 placeholder="ลูกค้าให้มา..."
                 value={tendered} onChange={(e) => setTendered(e.target.value)} />
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <button type="button" className="rounded border border-emerald-300 bg-white px-2.5 py-1 text-xs font-medium hover:bg-emerald-100"
                    onClick={() => setTendered(String(amount))}>พอดี</button>
            {suggestTenders(amount).map((v) => (
              <button key={v} type="button"
                      className="rounded border border-emerald-300 bg-white px-2.5 py-1 text-xs font-medium tabular-nums hover:bg-emerald-100"
                      onClick={() => setTendered(String(v))}>{v.toLocaleString('th-TH')}</button>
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

      {method === 'TRANSFER' && (
        <input className="input" placeholder="เลขอ้างอิงสลิป (ถ้ามี)"
               value={reference} onChange={(e) => setReference(e.target.value)} />
      )}
      {customer ? (
        <div className="rounded bg-white/70 px-2 py-1 text-xs text-slate-600">
          ลูกค้า: <strong>{customer.name}</strong>{customer.phone ? ` · ${customer.phone}` : ''}
        </div>
      ) : !account ? (
        <div className="grid grid-cols-2 gap-2">
          <input className="input" placeholder="ชื่อลูกค้า (ถ้ามี)" value={name} onChange={(e) => setName(e.target.value)} />
          <div><PhoneInput placeholder="เบอร์โทร (ถ้ามี)" value={phone} onChange={setPhone} /></div>
        </div>
      ) : null}
      <input className="input" placeholder={account ? 'หมายเหตุเพิ่ม (ระบบเขียนงวดให้แล้ว)' : 'หมายเหตุ เช่น งวดที่ 3 / iPhone 13'}
             value={note} onChange={(e) => setNote(e.target.value)} />
      <CashierPicker selectedId={cashierProfileId} onSelect={setCashierProfileId} compact />
      {!hasOpenSession && (
        <div className="rounded bg-amber-100 px-2 py-1 text-[11px] text-amber-800">
          <TriangleAlert className="inline h-3.5 w-3.5 align-[-2px]" /> ต้องเปิดเก๊ะเงินสดก่อนถึงจะออกบิลได้ (ยอดโอนก็ต้องลง audit ของกะ)
        </div>
      )}
      {problem && amount > 0 && (
        <div className="rounded bg-red-50 px-2 py-1 text-xs font-semibold text-red-700">{problem}</div>
      )}
      <button type="button"
              disabled={!!problem || !hasOpenSession || !cashierProfileId || collect.isPending}
              onClick={() => collect.mutate()}
              className="btn-primary w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50">
        {collect.isPending
          ? 'กำลังออกบิล...'
          : `ออกบิลค่างวด${method === 'TRANSFER' ? 'โอน' : 'สด'} + พิมพ์ ${amount > 0 ? `(${formatTHB(amount)})` : ''}`}
      </button>
    </div>
  );
}
