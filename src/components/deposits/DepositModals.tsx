import { useEffect, useState } from 'react';
import { useDraftDiscard, useDraftState } from '@/hooks/useDraftState';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Bookmark, PackageCheck, PackagePlus, Pencil, Search, Wallet, X, XCircle } from 'lucide-react';
import { SourceInput } from './SourceInput';
import { deviceDepositsApi } from '@/api/deviceDeposits';
import { posApi } from '@/api/pos';
import { extractErrorMessage } from '@/api/client';
import { formatTHB } from '@/lib/format';
import { imeiProblem } from '@/lib/imei';
import { ACQ_INFO, ACQ_ORDER } from '@/lib/acquisition';
import { COLOR_OPTIONS, NETWORK_OPTIONS, STORAGE_OPTIONS, WARRANTY_NEW, WARRANTY_OPTIONS, warrantyNeedsExpire } from '@/lib/deviceOptions';
import { isImeiLessName } from '@/lib/productKind';
import { ImageEditor } from '@/components/MultiImageUpload';
import {
  agreedPriceCheck, depositPlanProblem, depositRemaining, depositTopUp, saleTypeProblem, type DepositPlanInput,
} from '@/lib/pos/deposit';
import { monthsOfPlan, pickInstallmentDefaults, planLabel, type PosInstallmentPlan } from '@/lib/pos/installmentPlanPick';
import { ImeiInput } from '@/components/ImeiInput';
import { useModalChrome, backdropCloseHandler } from '@/hooks/useModalChrome';
import { useBranchStore } from '@/stores/branchStore';
import { cancelEffects, cancelPlan, defaultRefundMethod, type CancelMode } from '@/lib/depositCancel';
import { DeviceCheckFields } from '@/components/inventory/DeviceCheckFields';
import { PartsHistoryFields } from '@/components/inventory/PartsHistoryFields';
import { usePartsRule } from '@/hooks/usePartsRule';
import { partsFormProblem, partsRequest, type PartsForm } from '@/lib/partsHistory';
import { phoneProblem } from '@/lib/phone';
import { PhoneInput } from '@/components/PhoneInput';
import { EMPTY_CHECK, checkRequest } from '@/lib/deviceCheck';
import type {
  AcquisitionType, CartScanResponse, DepositMethod, DeviceDeposit, SerializedCondition, TradeInProductResponse,
} from '@/types/api';

/**
 * หน้าต่างของระบบจองเครื่อง / มัดจำสั่งเครื่อง (FIX-214) — ใช้ทั้งใน POS และหน้า "มัดจำ/จองเครื่อง"
 * เงินทุกก้อนเข้าเก๊ะของกะที่เปิดอยู่ (backend บังคับเปิดเก๊ะ)
 */

const METHODS: { value: DepositMethod; label: string }[] = [
  { value: 'CASH', label: 'เงินสด' },
  { value: 'TRANSFER', label: 'โอน' },
  { value: 'CARD', label: 'บัตร' },
  { value: 'QR', label: 'QR' },
];

const num = (v: string) => (v.trim() === '' ? NaN : Number(v));

function useInvalidateDeposits() {
  const qc = useQueryClient();
  return () => {
    qc.invalidateQueries({ queryKey: ['device-deposits'] });
    qc.invalidateQueries({ queryKey: ['cash-session'] });
    qc.invalidateQueries({ queryKey: ['inventory'] });
    qc.invalidateQueries({ queryKey: ['purchase-sources'] });   // FIX-215: ชื่อแหล่งที่มาใหม่ถูกจำแล้ว
  };
}

function Shell({ title, icon, onClose, children, footer }: {
  title: string; icon: React.ReactNode; onClose: () => void; children: React.ReactNode; footer: React.ReactNode;
}) {
  useModalChrome(onClose);
  return (
    <div onClick={backdropCloseHandler(onClose)}
         className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/70 p-4 pt-[5vh] backdrop-blur-sm animate-modal-fade-in">
      <div onClick={(e) => e.stopPropagation()}
           className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-xl bg-white shadow-2xl animate-modal-zoom-in">
        <div className="flex shrink-0 items-center justify-between border-b px-5 py-3.5">
          <h2 className="flex items-center gap-2 font-semibold">{icon}{title}</h2>
          <button onClick={onClose} className="rounded p-1.5 hover:bg-slate-100" title="ปิด (Esc)"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto p-5">{children}</div>
        <div className="flex shrink-0 justify-end gap-2 rounded-b-xl border-t bg-slate-50/50 px-5 py-3">{footer}</div>
      </div>
    </div>
  );
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <div>
      <label className="mb-0.5 block text-xs font-semibold text-slate-600">{label}</label>
      {children}
      {hint && <p className="mt-0.5 text-[11px] text-slate-500">{hint}</p>}
    </div>
  );
}

export function MethodPicker({ value, onChange, options = METHODS }: {
  value: DepositMethod; onChange: (m: DepositMethod) => void; options?: typeof METHODS;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((m) => (
        <button key={m.value} type="button" onClick={() => onChange(m.value)}
                className={`rounded-md border px-3 py-1.5 text-sm ${value === m.value
                  ? 'border-brand-500 bg-brand-50 font-semibold text-brand-700' : 'border-slate-200 hover:border-slate-300'}`}>
          {m.label}
        </button>
      ))}
    </div>
  );
}

/**
 * สรุปเงิน — สด: ราคาเต็ม − มัดจำ = คงเหลือ · ผ่อน (FIX-239): ดาวน์ − มัดจำ = จ่ายวันรับเครื่อง แล้วผ่อนต่อ
 * depositLabel: "มัดจำวันนี้" (ตอนจอง) / "มัดจำที่รับไว้" (ตอนแก้ใบ)
 */
function MoneySummary({ agreed, deposit, plan, depositLabel = 'มัดจำวันนี้' }: {
  agreed: number; deposit: number; plan?: DepositPlanInput | null; depositLabel?: string;
}) {
  const ok = Number.isFinite(agreed) && Number.isFinite(deposit);
  const planOk = !!plan && Number.isFinite(plan.down) && plan.months > 0 && plan.monthly > 0;
  return (
    <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
      <div className="flex justify-between"><span>ราคาเต็มที่ตกลง (ทั้งเครื่อง)</span><span className="font-semibold">{ok ? formatTHB(agreed) : '—'}</span></div>
      {plan ? (
        <>
          <div className="flex justify-between"><span>เงินดาวน์ที่ตกลง</span><span className="font-semibold">{planOk ? formatTHB(plan.down) : '—'}</span></div>
          <div className="flex justify-between text-emerald-700"><span>{depositLabel} (หักจากดาวน์)</span><span>− {ok ? formatTHB(deposit) : '—'}</span></div>
          <div className="flex justify-between border-t border-amber-200 pt-1 font-bold text-amber-900">
            <span>ดาวน์คงเหลือ ลูกค้าจ่ายวันรับเครื่อง</span><span>{ok && planOk ? formatTHB(Math.max(0, plan.down - deposit)) : '—'}</span>
          </div>
          <div className="text-xs text-amber-800">
            จากนั้นผ่อน {planOk ? `${plan.months} งวด × ${formatTHB(plan.monthly)}/เดือน (รวมผ่อน ${formatTHB(plan.months * plan.monthly)})` : '—'}
          </div>
        </>
      ) : (
        <>
          <div className="flex justify-between text-emerald-700"><span>{depositLabel}</span><span>− {ok ? formatTHB(deposit) : '—'}</span></div>
          <div className="flex justify-between border-t border-amber-200 pt-1 font-bold text-amber-900">
            <span>คงเหลือที่ลูกค้าต้องจ่ายวันรับเครื่อง</span><span>{ok ? formatTHB(depositRemaining(agreed, deposit)) : '—'}</span>
          </div>
        </>
      )}
    </div>
  );
}

function amountError(agreed: number, amount: number): string | null {
  if (!(agreed > 0)) return 'กรอกราคาเต็มที่ตกลง';
  if (!(amount > 0)) return 'กรอกยอดมัดจำ';
  if (amount > agreed) return 'มัดจำเกินราคาที่ตกลง';
  return null;
}

// ─── ลูกค้าซื้อแบบไหน (FIX-239) ───────────────────────────────────────────────
// เคสจริง: ลูกค้าจะผ่อน พนักงานกรอก "ราคาที่ตกลง" เป็นเงินดาวน์ (12,900) ทั้งที่เครื่องราคา 38,900
// → แยกช่อง ราคาเต็ม / ดาวน์ / งวด ให้ชัด + เตือนเมื่อราคาตกลงต่ำกว่าราคาเครื่องมาก

// FIX-240: ใบใหม่ไม่มีค่าเริ่มต้น (on = null) — พนักงานต้องเลือกเองว่าซื้อสดหรือผ่อน · แก้ใบเดิม = ตามที่ใบบันทึกไว้
function usePlanState(
  init: { installmentDown: number | null; installmentMonths: number | null; installmentMonthly: number | null } | undefined,
  draftScope: string,   // FIX-242: ร่างอัตโนมัติ — ค่าที่เลือกไว้รอด Refresh
) {
  const has = init?.installmentMonths != null;
  const [on, setOn] = useDraftState<boolean | null>(`${draftScope}plan.on`, init ? has : null);
  const [down, setDown] = useDraftState(`${draftScope}plan.down`, has && init?.installmentDown != null ? String(init.installmentDown) : '');
  const [months, setMonths] = useDraftState(`${draftScope}plan.months`, has ? String(init!.installmentMonths) : '');
  const [monthly, setMonthly] = useDraftState(`${draftScope}plan.monthly`, has && init?.installmentMonthly != null ? String(init.installmentMonthly) : '');
  const value: DepositPlanInput | null = on ? { down: num(down), months: num(months), monthly: num(monthly) } : null;
  return { on, setOn, down, setDown, months, setMonths, monthly, setMonthly, value };
}
type PlanState = ReturnType<typeof usePlanState>;

/** ช่องราคาเต็ม + คำเตือนถ้าต่ำกว่าราคาเครื่อง (น่าจะกรอกดาวน์ผิดช่อง → ต้องติ๊กยืนยัน) */
function AgreedPriceField({ value, onChange, listPrice, confirmed, setConfirmed, hint }: {
  value: string; onChange: (v: string) => void; listPrice: number | null | undefined;
  confirmed: boolean; setConfirmed: (b: boolean) => void; hint?: string;
}) {
  const check = agreedPriceCheck(num(value), listPrice);
  return (
    <div className="col-span-2">
      <Field label="ราคาเต็มที่ตกลง (ราคาขายทั้งเครื่อง) *"
             hint={hint ?? 'ไม่ใช่เงินดาวน์ — ลูกค้าผ่อน ให้เลือก "ผ่อน" แล้วใส่ดาวน์ในช่องของมันด้านล่าง'}>
        <input type="number" min={0} className="input text-right" value={value} onChange={(e) => onChange(e.target.value)} />
      </Field>
      {check && (
        <div className={`mt-1 rounded-md border px-2.5 py-1.5 text-xs ${check.suspicious ? 'border-rose-300 bg-rose-50 text-rose-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
          ต่ำกว่าราคาเครื่อง ({formatTHB(listPrice!)}) อยู่ {formatTHB(check.below)}
          {/* FIX-241: แก้ใบที่กรอกดาวน์ผิดช่องได้ในคลิกเดียว */}
          <button type="button" className="ml-2 rounded border border-current px-1.5 py-0.5 font-semibold hover:bg-white"
                  onClick={() => onChange(String(listPrice))}>ใช้ราคาเครื่อง {formatTHB(listPrice!)}</button>
          {check.suspicious && (
            <label className="mt-1 flex items-start gap-1.5 font-semibold">
              <input type="checkbox" className="mt-0.5" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
              ยืนยัน: ราคานี้คือราคาขายทั้งเครื่องจริง ไม่ใช่เงินดาวน์ (ถ้าลูกค้าผ่อน ให้ใส่ราคาเต็ม แล้วเลือก "ผ่อน")
            </label>
          )}
        </div>
      )}
    </div>
  );
}

function suspiciousPriceError(agreed: string, listPrice: number | null | undefined, confirmed: boolean): string | null {
  return agreedPriceCheck(num(agreed), listPrice)?.suspicious && !confirmed
    ? 'ราคาตกลงต่ำกว่าราคาเครื่องมาก — ตรวจว่าไม่ได้กรอกเงินดาวน์ แล้วติ๊กยืนยัน' : null;
}

/** ซื้อสด / ผ่อน — ผ่อน: เลือกจากแผนที่ร้านตั้งของเครื่อง (ถ้ามี) หรือพิมพ์เอง */
function SaleTypeFields({ plan, shopPlans }: { plan: PlanState; shopPlans?: PosInstallmentPlan[] | null }) {
  const choices = (shopPlans ?? []).flatMap((p, i) => monthsOfPlan(p).map((m) => {
    const d = pickInstallmentDefaults(shopPlans, i, m);
    return d ? { key: `${i}-${m}`, label: (shopPlans!.length > 1 ? `${planLabel(p, i)} · ` : ''), ...d } : null;
  })).filter((c): c is NonNullable<typeof c> => c != null);
  return (
    <div className="space-y-2 rounded-lg border border-purple-200 bg-purple-50/40 p-3">
      <Field label="ลูกค้าจะซื้อแบบ *">
        <div className="flex gap-1.5">
          {([[false, 'ซื้อสด / โอน'], [true, 'ผ่อน']] as const).map(([v, label]) => (
            <button key={label} type="button" onClick={() => plan.setOn(v)}
                    className={`rounded-md border px-3 py-1.5 text-sm ${plan.on === v ? 'border-purple-500 bg-purple-100 font-semibold text-purple-800' : 'border-slate-200 bg-white'}`}>
              {label}
            </button>
          ))}
        </div>
      </Field>
      {plan.on == null && (
        <p className="text-xs font-semibold text-rose-700">
          ต้องเลือกก่อนบันทึก — ถ้าลูกค้าผ่อน ระบุดาวน์ จำนวนงวด ค่างวด ให้ครบตั้งแต่ตอนจอง วันมารับเครื่องจะได้รับเงินแล้วปิดบิลได้เลย
        </p>
      )}
      {plan.on && (
        <>
          {choices.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {choices.map((c) => {
                const active = num(plan.months) === c.months && num(plan.down) === c.down && num(plan.monthly) === c.monthly;
                return (
                  <button key={c.key} type="button"
                          onClick={() => { plan.setDown(String(c.down)); plan.setMonths(String(c.months)); plan.setMonthly(String(c.monthly)); }}
                          className={`rounded-md border px-2.5 py-1 text-left text-xs ${active ? 'border-purple-500 bg-purple-100 text-purple-900' : 'border-amber-300 bg-white hover:bg-amber-50'}`}>
                    <div className="font-semibold">{c.label}{c.months} เดือน</div>
                    <div>ดาวน์ {formatTHB(c.down)} · {formatTHB(c.monthly)}/ด.</div>
                  </button>
                );
              })}
            </div>
          )}
          <div className="grid grid-cols-3 gap-2">
            <Field label="เงินดาวน์ที่ตกลง *"><input type="number" min={0} className="input text-right" value={plan.down} onChange={(e) => plan.setDown(e.target.value)} /></Field>
            <Field label="จำนวนงวด *"><input type="number" min={1} max={60} className="input text-right" value={plan.months} onChange={(e) => plan.setMonths(e.target.value)} /></Field>
            <Field label="ค่างวด/เดือน *"><input type="number" min={0} className="input text-right" value={plan.monthly} onChange={(e) => plan.setMonthly(e.target.value)} /></Field>
          </div>
          <p className="text-[11px] text-purple-800">มัดจำหักจากเงินดาวน์วันรับเครื่อง (มัดจำรวมต้องไม่เกินดาวน์) · วันขาย POS เติมดาวน์/งวด/ค่างวดนี้ให้อัตโนมัติ</p>
        </>
      )}
    </div>
  );
}

// ─── จองเครื่อง (มีเครื่องในร้าน) ──────────────────────────────────────────

export function ReserveDeviceModal({ onClose, onDone }: { onClose: () => void; onDone?: (d: DeviceDeposit) => void }) {
  const draftScope = 'deposit.reserve:';   // FIX-242: ร่างอัตโนมัติ
  const discardDraft = useDraftDiscard(draftScope);
  /** ปิดเอง/บันทึกสำเร็จ = ทิ้งร่าง · Refresh ไม่ผ่านตรงนี้ ร่างจึงยังอยู่ */
  const closeAndDiscard = () => { discardDraft(); onClose(); };
  const invalidate = useInvalidateDeposits();
  const [query, setQuery] = useDraftState(`${draftScope}query`, '');
  const [device, setDevice] = useDraftState<CartScanResponse | null>(`${draftScope}device`, null);
  const [customerName, setCustomerName] = useDraftState(`${draftScope}customerName`, '');
  const [customerPhone, setCustomerPhone] = useDraftState(`${draftScope}customerPhone`, '');
  const [agreed, setAgreed] = useDraftState(`${draftScope}agreed`, '');
  const [amount, setAmount] = useDraftState(`${draftScope}amount`, '');
  const [method, setMethod] = useDraftState<DepositMethod>(`${draftScope}method`, 'CASH');
  const [note, setNote] = useDraftState(`${draftScope}note`, '');
  const plan = usePlanState(undefined, draftScope);
  const [lowPriceOk, setLowPriceOk] = useDraftState(`${draftScope}lowPriceOk`, false);

  const find = useMutation({
    mutationFn: (q: string) => posApi.scan(q),
    onSuccess: (item) => {
      if (!item.serialized || !item.serialItemId) { toast.error('จองได้เฉพาะเครื่องรายเครื่อง (มี IMEI/Serial)'); return; }
      setDevice(item);
      setAgreed(String(item.sellPrice ?? ''));
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  const error = !device ? 'สแกน/กรอก IMEI ของเครื่องที่จะจอง'
    : !customerName.trim() ? 'กรอกชื่อลูกค้า'
    : phoneProblem(customerPhone)
      ?? saleTypeProblem(plan.on)
      ?? amountError(num(agreed), num(amount))
      ?? depositPlanProblem(num(agreed), plan.value, num(amount))
      ?? suspiciousPriceError(agreed, device.sellPrice, lowPriceOk);

  const save = useMutation({
    mutationFn: () => deviceDepositsApi.reserve({
      serialItemId: device!.serialItemId!, customerName: customerName.trim(),
      customerPhone: customerPhone.trim() || undefined, agreedPrice: num(agreed), amount: num(amount), method,
      note: note.trim() || undefined, installment: plan.value,
    }),
    onSuccess: (d) => {
      toast.success(`จองเครื่องแล้ว ${d.depositNo} · มัดจำ ${formatTHB(d.balance)} · วันรับเครื่องจ่าย ${formatTHB(d.dueAtSale)}`);
      invalidate();
      onDone?.(d);
      closeAndDiscard();
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  return (
    <Shell title="จองเครื่อง (มีเครื่องในร้าน)" icon={<Bookmark className="h-5 w-5 text-sky-600" />} onClose={closeAndDiscard}
           footer={<>
             <button className="btn-secondary" onClick={closeAndDiscard}>ยกเลิก</button>
             <button className="btn-primary" disabled={!!error || save.isPending} title={error ?? undefined}
                     onClick={() => save.mutate()}>{save.isPending ? 'กำลังบันทึก...' : 'รับมัดจำ + จองเครื่อง'}</button>
           </>}>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (query.trim()) find.mutate(query.trim()); }}>
        <input className="input flex-1 font-mono" autoFocus placeholder="ยิง/กรอก IMEI หรือ Serial ของเครื่อง"
               value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="btn-secondary" disabled={find.isPending}><Search className="h-4 w-4" /> หา</button>
      </form>
      {device && (
        <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm">
          <div className="font-semibold">{device.productName}</div>
          <div className="text-xs text-slate-600">{[device.color, device.storage].filter(Boolean).join(' / ')} · {device.sku}</div>
          <div className="font-mono text-xs">IMEI {device.imei ?? '-'} · SN {device.serialNumber ?? '-'}</div>
          <div className="text-xs text-slate-600">ราคาขายตอนนี้ {formatTHB(device.sellPrice)}</div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Field label="ชื่อลูกค้า *"><input className="input" value={customerName} onChange={(e) => setCustomerName(e.target.value)} /></Field>
        <Field label="เบอร์โทร"><PhoneInput value={customerPhone} onChange={setCustomerPhone} /></Field>
        <AgreedPriceField value={agreed} onChange={setAgreed} listPrice={device?.sellPrice} confirmed={lowPriceOk} setConfirmed={setLowPriceOk} />
      </div>
      <SaleTypeFields plan={plan} shopPlans={device?.installmentPlans} />
      <Field label={plan.on ? 'มัดจำวันนี้ * (หักจากดาวน์)' : 'มัดจำวันนี้ *'}>
        <input type="number" min={0} className="input text-right" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </Field>
      <Field label="รับมัดจำเป็น"><MethodPicker value={method} onChange={setMethod} /></Field>
      <Field label="หมายเหตุ"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <MoneySummary agreed={num(agreed)} deposit={num(amount)} plan={plan.value} />
      <p className="text-[11px] text-slate-500">เครื่องจะเป็น "จองแล้ว" ทันที — ขายคนอื่น/สั่งผ่านเว็บไม่ได้ จนกว่าจะขายผ่านใบนี้หรือยกเลิก</p>
    </Shell>
  );
}

// ─── มัดจำสั่งเครื่อง (ยังไม่มีเครื่องในร้าน) ─────────────────────────────────

export function OrderDeviceModal({ onClose, onDone }: { onClose: () => void; onDone?: (d: DeviceDeposit) => void }) {
  const draftScope = 'deposit.order:';   // FIX-242: ร่างอัตโนมัติ
  const discardDraft = useDraftDiscard(draftScope);
  /** ปิดเอง/บันทึกสำเร็จ = ทิ้งร่าง · Refresh ไม่ผ่านตรงนี้ ร่างจึงยังอยู่ */
  const closeAndDiscard = () => { discardDraft(); onClose(); };
  const invalidate = useInvalidateDeposits();
  const [productQuery, setProductQuery] = useDraftState(`${draftScope}productQuery`, '');
  const [products, setProducts] = useState<TradeInProductResponse[]>([]);
  const [product, setProduct] = useDraftState<TradeInProductResponse | null>(`${draftScope}product`, null);
  const [color, setColor] = useDraftState(`${draftScope}color`, '');
  const [storage, setStorage] = useDraftState(`${draftScope}storage`, '');
  const [condition, setCondition] = useDraftState<SerializedCondition>(`${draftScope}condition`, 'NEW');
  const [imei, setImei] = useDraftState(`${draftScope}imei`, '');
  const [serialNumber, setSerialNumber] = useDraftState(`${draftScope}serialNumber`, '');
  const [customerName, setCustomerName] = useDraftState(`${draftScope}customerName`, '');
  const [customerPhone, setCustomerPhone] = useDraftState(`${draftScope}customerPhone`, '');
  const [agreed, setAgreed] = useDraftState(`${draftScope}agreed`, '');
  const [amount, setAmount] = useDraftState(`${draftScope}amount`, '');
  const [method, setMethod] = useDraftState<DepositMethod>(`${draftScope}method`, 'CASH');
  const [expectedDate, setExpectedDate] = useDraftState(`${draftScope}expectedDate`, '');
  const [note, setNote] = useDraftState(`${draftScope}note`, '');
  const [source, setSource] = useDraftState(`${draftScope}source`, '');
  const plan = usePlanState(undefined, draftScope);

  useEffect(() => {
    const q = productQuery.trim();
    if (!q || product) { setProducts([]); return; }
    const t = setTimeout(() => {
      posApi.searchTradeInProducts(q, 0, 8).then((p) => setProducts(p.content)).catch(() => setProducts([]));
    }, 300);
    return () => clearTimeout(t);
  }, [productQuery, product]);

  const orderImeiLess = isImeiLessName(product?.name);   // iPad ไม่มี IMEI (เหมือนหน้ารับเข้า)
  const error = !product ? 'เลือกรุ่น'
    : !color.trim() ? 'กรอกสี'
    : !storage.trim() ? 'กรอกความจุ'
    : (orderImeiLess ? null : imeiProblem(imei))
    ?? (!customerName.trim() ? 'กรอกชื่อลูกค้า'
      : phoneProblem(customerPhone) ?? saleTypeProblem(plan.on) ?? amountError(num(agreed), num(amount)) ?? depositPlanProblem(num(agreed), plan.value, num(amount)));

  const save = useMutation({
    mutationFn: () => deviceDepositsApi.order({
      productId: product!.id, color: color.trim(), storage: storage.trim(), condition,
      imei: orderImeiLess ? undefined : (imei || undefined), serialNumber: serialNumber.trim() || undefined,
      customerName: customerName.trim(), customerPhone: customerPhone.trim() || undefined,
      agreedPrice: num(agreed), amount: num(amount), method,
      expectedDate: expectedDate || undefined, note: note.trim() || undefined,
      branchId: useBranchStore.getState().activeBranchId ?? undefined,
      source: source.trim() || undefined,
      installment: plan.value,
    }),
    onSuccess: (d) => {
      toast.success(`รับมัดจำสั่งเครื่องแล้ว ${d.depositNo} · มัดจำ ${formatTHB(d.balance)} · วันรับเครื่องจ่าย ${formatTHB(d.dueAtSale)}`);
      invalidate();
      onDone?.(d);
      closeAndDiscard();
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  return (
    <Shell title="มัดจำสั่งเครื่อง (ยังไม่มีในร้าน)" icon={<PackagePlus className="h-5 w-5 text-violet-600" />} onClose={closeAndDiscard}
           footer={<>
             <button className="btn-secondary" onClick={closeAndDiscard}>ยกเลิก</button>
             <button className="btn-primary" disabled={!!error || save.isPending} title={error ?? undefined}
                     onClick={() => save.mutate()}>{save.isPending ? 'กำลังบันทึก...' : 'รับมัดจำสั่งเครื่อง'}</button>
           </>}>
      <Field label="รุ่น *">
        {product ? (
          <div className="flex items-center justify-between rounded-md border border-violet-200 bg-violet-50 px-3 py-2 text-sm">
            <span className="font-semibold">{product.name}</span>
            <button type="button" className="text-xs text-violet-700 hover:underline" onClick={() => { setProduct(null); setProductQuery(''); }}>เปลี่ยน</button>
          </div>
        ) : (
          <div className="relative">
            <input className="input" autoFocus placeholder="พิมพ์ชื่อรุ่น เช่น iPhone 17 Pro" value={productQuery}
                   onChange={(e) => setProductQuery(e.target.value)} />
            {products.length > 0 && (
              <div className="absolute z-10 mt-1 max-h-56 w-full overflow-y-auto rounded-md border bg-white shadow-lg">
                {products.map((p) => (
                  <button key={p.id} type="button" className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-50"
                          onClick={() => { setProduct(p); setProducts([]); }}>{p.name}</button>
                ))}
              </div>
            )}
          </div>
        )}
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="สี *"><input className="input" list="dep-colors" maxLength={50} value={color} onChange={(e) => setColor(e.target.value)} /></Field>
        <Field label="ความจุ *"><input className="input" list="dep-storages" maxLength={20} placeholder="256GB" value={storage} onChange={(e) => setStorage(e.target.value)} /></Field>
        <datalist id="dep-colors">{COLOR_OPTIONS.map((c) => <option key={c} value={c} />)}</datalist>
        <datalist id="dep-storages">{STORAGE_OPTIONS.map((c) => <option key={c} value={c} />)}</datalist>
      </div>
      <Field label="สภาพ">
        <div className="flex gap-1.5">
          {(['NEW', 'SECOND_HAND'] as SerializedCondition[]).map((c) => (
            <button key={c} type="button" onClick={() => setCondition(c)}
                    className={`rounded-md border px-3 py-1.5 text-sm ${condition === c ? 'border-brand-500 bg-brand-50 font-semibold text-brand-700' : 'border-slate-200'}`}>
              {c === 'NEW' ? 'มือ 1' : 'มือ 2'}
            </button>
          ))}
        </div>
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="IMEI (ถ้ารู้แล้ว)" hint={orderImeiLess ? 'iPad ไม่มี IMEI — ใช้ Serial' : 'ไม่รู้ตอนนี้ → กรอกตอนกด เครื่องถึงแล้ว'}>
          <ImeiInput value={orderImeiLess ? '' : imei} onChange={setImei} disabled={orderImeiLess}
                     placeholder={orderImeiLess ? 'iPad ไม่มี IMEI' : 'ไม่บังคับ'} />
        </Field>
        <Field label="Serial (ถ้ามี)"><input className="input font-mono" maxLength={30} value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="ชื่อลูกค้า *"><input className="input" value={customerName} onChange={(e) => setCustomerName(e.target.value)} /></Field>
        <Field label="เบอร์โทร"><PhoneInput value={customerPhone} onChange={setCustomerPhone} /></Field>
        <Field label="ราคาเต็มที่ตกลง (ทั้งเครื่อง) *" hint="ไม่ใช่เงินดาวน์">
          <input type="number" min={0} className="input text-right" value={agreed} onChange={(e) => setAgreed(e.target.value)} />
        </Field>
        <Field label={plan.on ? 'มัดจำวันนี้ * (หักจากดาวน์)' : 'มัดจำวันนี้ *'}>
          <input type="number" min={0} className="input text-right" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
        <Field label="คาดว่าเครื่องถึง"><input type="date" className="input" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} /></Field>
      </div>
      <SaleTypeFields plan={plan} />
      <Field label="แหล่งที่มา (เครื่องมาจากไหน)" hint="ไม่บังคับ · ชื่อที่พิมพ์ใหม่ ระบบจำไว้ให้เลือกครั้งหน้า">
        <SourceInput value={source} onChange={setSource} />
      </Field>
      <Field label="รับมัดจำเป็น"><MethodPicker value={method} onChange={setMethod} /></Field>
      <Field label="หมายเหตุ"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <MoneySummary agreed={num(agreed)} deposit={num(amount)} plan={plan.value} />
    </Shell>
  );
}

// ─── เครื่องถึงร้าน ──────────────────────────────────────────────────────

/**
 * เครื่องถึงร้าน (FIX-216) — ช่องชุดเดียวกับเครื่อง 1 แถวใน "รับสินค้าเข้า" (ProductFastInboundModal):
 * IMEI/Serial · สี/ความจุ/มือ · แบต (มือ 2) · ทุน · ราคาขาย · เลขรุ่น · เครือข่าย · ที่มา · ประกัน/วันหมด ·
 * กล่อง/สายชาร์จ (มือ 2) · ผ่อนรายเครื่อง (มือ 2) · รูป · ซื้อมาจาก · หมายเหตุล็อต
 * backend รับเข้าด้วยเส้นทางเดียวกัน (จับ SKU · ล็อต · รหัส DD · ผ่อนจากตาราง) แล้วกันเครื่องไว้ให้ลูกค้า
 */
export function DepositArrivalModal({ deposit, onClose, onDone }: {
  deposit: DeviceDeposit; onClose: () => void; onDone?: (d: DeviceDeposit) => void;
}) {
  const draftScope = `deposit.arrival:${deposit.id}:`;   // FIX-242: ร่างอัตโนมัติ
  const discardDraft = useDraftDiscard(draftScope);
  /** ปิดเอง/บันทึกสำเร็จ = ทิ้งร่าง · Refresh ไม่ผ่านตรงนี้ ร่างจึงยังอยู่ */
  const closeAndDiscard = () => { discardDraft(); onClose(); };
  const invalidate = useInvalidateDeposits();
  const imeiLess = isImeiLessName(deposit.productName);   // iPad ไม่มี IMEI → Serial เป็นช่องหลัก (เหมือนหน้ารับเข้า)
  const [imei, setImei] = useDraftState(`${draftScope}imei`, deposit.imei ?? '');
  const [serialNumber, setSerialNumber] = useDraftState(`${draftScope}serialNumber`, deposit.serialNumber ?? '');
  const [color, setColor] = useDraftState(`${draftScope}color`, deposit.deviceColor ?? '');
  const [storage, setStorage] = useDraftState(`${draftScope}storage`, deposit.deviceStorage ?? '');
  const [condition, setCondition] = useDraftState<SerializedCondition>(`${draftScope}condition`, deposit.condition === 'NEW' ? 'NEW' : 'SECOND_HAND');
  const isSecond = condition !== 'NEW';
  const [battery, setBattery] = useDraftState(`${draftScope}battery`, '');
  const [cost, setCost] = useDraftState(`${draftScope}cost`, '');
  const [sell, setSell] = useDraftState(`${draftScope}sell`, deposit.condition !== 'NEW' ? String(deposit.agreedPrice) : '');
  const [modelNumber, setModelNumber] = useDraftState(`${draftScope}modelNumber`, '');
  const [network, setNetwork] = useDraftState(`${draftScope}network`, '');
  const [acq, setAcq] = useDraftState<AcquisitionType>(`${draftScope}acq`, 'PURCHASE');
  const [warrantyTerms, setWarrantyTerms] = useDraftState(`${draftScope}warrantyTerms`, '');
  const [warrantyExpire, setWarrantyExpire] = useDraftState(`${draftScope}warrantyExpire`, '');
  const [hasBox, setHasBox] = useDraftState(`${draftScope}hasBox`, false);
  const [hasCharger, setHasCharger] = useDraftState(`${draftScope}hasCharger`, false);
  const [check, setCheck] = useDraftState(`${draftScope}check`, EMPTY_CHECK);   // ผลตรวจสภาพมือสอง (FIX-220)
  const [parts, setParts] = useDraftState<PartsForm>(`${draftScope}parts`, {});   // ประวัติอะไหล่ (FIX-248)
  const partsRule = usePartsRule(deposit.productName, deposit.productBrand, isSecond);
  const [images, setImages] = useDraftState<string[]>(`${draftScope}images`, []);
  const [downPayment, setDownPayment] = useDraftState(`${draftScope}downPayment`, '');
  const [instPromo, setInstPromo] = useDraftState(`${draftScope}instPromo`, '');
  const [instTerms, setInstTerms] = useDraftState<{ months: string; monthly: string; down: string }[]>(`${draftScope}instTerms`, []);
  const [source, setSource] = useDraftState(`${draftScope}source`, deposit.sourceName ?? '');
  const [note, setNote] = useDraftState(`${draftScope}note`, '');

  const effectiveSerial = (serialNumber.trim() || (imeiLess ? '' : imei)).trim();
  const error = (!imeiLess ? imeiProblem(imei) : null)
    ?? (!effectiveSerial ? (imeiLess ? 'กรอก Serial ของเครื่อง (iPad ไม่มี IMEI)' : 'กรอก IMEI (15 หลัก) หรือ Serial ของเครื่องที่ถึง') : null)
    ?? (!color.trim() || !storage.trim() ? 'กรอกสีและความจุ' : null)
    ?? (battery.trim() !== '' && !(Number(battery) >= 0 && Number(battery) <= 100) ? 'แบตต้องอยู่ระหว่าง 0–100' : null)
    ?? (isSecond ? partsFormProblem(parts, partsRule) : null);

  // ผ่อนรายเครื่อง (มือ 2) → JSON แบบเดียวกับหน้ารับเข้า (กรองแถวไม่ครบทิ้ง)
  const termsJson = (): string | undefined => {
    const clean = instTerms
      .map((t) => {
        const down = t.down.trim() === '' ? undefined : Number(t.down);
        return { months: Number(t.months), monthly: Number(t.monthly),
                 ...(down != null && Number.isFinite(down) && down >= 0 ? { down } : {}) };
      })
      .filter((t) => Number.isFinite(t.months) && t.months > 0 && Number.isFinite(t.monthly) && t.monthly >= 0);
    return clean.length ? JSON.stringify(clean) : undefined;
  };

  const save = useMutation({
    mutationFn: () => deviceDepositsApi.arrive(deposit.id, {
      imei: imeiLess ? undefined : (imei || undefined),
      serialNumber: serialNumber.trim() || undefined,
      color: color.trim(), storage: storage.trim(), condition,
      batteryHealth: isSecond && battery.trim() !== '' ? Number(battery) : undefined,
      purchasePrice: cost.trim() === '' ? undefined : Number(cost),
      sellingPrice: sell.trim() === '' ? undefined : Number(sell),
      modelNumber: modelNumber.trim() || undefined,
      deviceNetwork: network.trim() || undefined,
      acquisitionType: acq,
      warrantyTerms: warrantyTerms.trim() || (isSecond ? undefined : WARRANTY_NEW),
      warrantyExpire: warrantyExpire || undefined,
      hasBox: isSecond ? hasBox : undefined,
      hasCharger: isSecond ? hasCharger : undefined,
      check: isSecond ? checkRequest(check) : undefined,
      parts: isSecond ? partsRequest(parts, partsRule.supported) : undefined,
      imageUrls: images.length ? images : undefined,
      downPayment: isSecond && downPayment.trim() !== '' ? Number(downPayment) : undefined,
      installmentTerms: isSecond ? termsJson() : undefined,
      installmentPromo: isSecond ? (instPromo.trim() || undefined) : undefined,
      source: source.trim() || undefined,
      note: note.trim() || undefined,
    }),
    onSuccess: (d) => {
      toast.success(`รับเครื่องเข้าสต็อกแล้ว (${d.stockCode ?? d.imei ?? ''}) — กันไว้ให้ ${d.customerName} · วันรับเครื่องจ่าย ${formatTHB(d.dueAtSale)}`);
      invalidate();
      onDone?.(d);
      closeAndDiscard();
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  return (
    <Shell title={`เครื่องถึงแล้ว — ${deposit.depositNo}`} icon={<PackageCheck className="h-5 w-5 text-emerald-600" />} onClose={closeAndDiscard}
           footer={<>
             <button className="btn-secondary" onClick={closeAndDiscard}>ยกเลิก</button>
             <button className="btn-primary bg-emerald-600 hover:bg-emerald-700" disabled={!!error || save.isPending}
                     title={error ?? undefined} onClick={() => save.mutate()}>
               {save.isPending ? 'กำลังรับเข้า...' : 'รับเข้าสต็อก + กันไว้ให้ลูกค้า'}
             </button>
           </>}>
      <div className="rounded-lg bg-slate-50 p-3 text-sm">
        <div className="font-semibold">{deposit.productName}</div>
        <div className="text-xs text-slate-600">ลูกค้า {deposit.customerName} · ราคาเต็ม {formatTHB(deposit.agreedPrice)} · มัดจำ {formatTHB(deposit.balance)} · วันรับเครื่องจ่าย {formatTHB(deposit.dueAtSale)}</div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label={imeiLess ? 'IMEI (iPad ไม่มี)' : 'IMEI *'}>
          <ImeiInput value={imei} onChange={setImei} disabled={imeiLess} autoFocus={!imeiLess}
                     placeholder={imeiLess ? 'iPad ไม่มี IMEI' : 'IMEI'} />
        </Field>
        <Field label={imeiLess ? 'Serial *' : 'Serial'} hint={imeiLess ? undefined : 'เว้น = ใช้ IMEI'}>
          <input className={`input font-mono ${imeiLess ? 'border-emerald-400' : ''}`} maxLength={30} autoFocus={imeiLess}
                 value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} />
        </Field>
        <Field label="สี *"><input className="input" list="dep-colors" maxLength={50} value={color} onChange={(e) => setColor(e.target.value)} /></Field>
        <Field label="ความจุ *"><input className="input" list="dep-storages" maxLength={20} value={storage} onChange={(e) => setStorage(e.target.value)} /></Field>
        <Field label="มือ">
          <select className="input" value={condition} onChange={(e) => setCondition(e.target.value as SerializedCondition)}>
            <option value="NEW">มือ 1</option>
            <option value="SECOND_HAND">มือ 2</option>
          </select>
        </Field>
        <Field label="แบต %">
          {isSecond ? (
            <input type="number" min={0} max={100} className="input" placeholder="แบต %" value={battery} onChange={(e) => setBattery(e.target.value)} />
          ) : (
            <div className="rounded-md bg-emerald-50 px-2 py-2 text-center text-sm text-emerald-700">100%</div>
          )}
        </Field>
        <Field label="ราคาทุน (บาท)"><input type="number" step="0.01" min={0} className="input text-right" value={cost} onChange={(e) => setCost(e.target.value)} /></Field>
        <Field label={isSecond ? 'ราคาขาย (มือ 2)' : 'ราคาขาย'} hint={isSecond ? 'ค่าเริ่มต้น = ราคาที่ตกลง' : 'เว้น = ราคา SKU'}>
          <input type="number" step="0.01" min={0} className={`input text-right ${isSecond ? 'border-amber-300' : ''}`}
                 placeholder={isSecond ? 'ราคาขาย (มือ2)' : 'ราคาขาย (=SKU)'} value={sell} onChange={(e) => setSell(e.target.value)} />
        </Field>
        <Field label="เลขรุ่น" hint="เว้น = เลขรุ่นของรุ่น"><input className="input font-mono" maxLength={30} value={modelNumber} onChange={(e) => setModelNumber(e.target.value)} /></Field>
        <Field label="เครือข่าย"><input className="input" list="dep-networks" maxLength={20} value={network} onChange={(e) => setNetwork(e.target.value)} /></Field>
        <Field label="ที่มา">
          <select className="input" value={acq} onChange={(e) => setAcq(e.target.value as AcquisitionType)}>
            {ACQ_ORDER.filter((k) => k !== 'RETURN_CREDIT').map((k) => <option key={k} value={k}>{ACQ_INFO[k].th}</option>)}
          </select>
        </Field>
        <Field label="ประกัน">
          <input className="input" list="dep-warranty" maxLength={100}
                 placeholder={isSecond ? 'เช่น ประกันศูนย์เหลือ / ประกันร้าน 1 เดือน' : `เว้น = ${WARRANTY_NEW}`}
                 value={warrantyTerms} onChange={(e) => setWarrantyTerms(e.target.value)} />
        </Field>
        {(isSecond || warrantyNeedsExpire(warrantyTerms || WARRANTY_NEW)) && (
          <Field label="ประกันถึงวันที่"><input type="date" className="input" value={warrantyExpire} onChange={(e) => setWarrantyExpire(e.target.value)} /></Field>
        )}
      </div>
      <datalist id="dep-colors">{COLOR_OPTIONS.map((c) => <option key={c} value={c} />)}</datalist>
      <datalist id="dep-storages">{STORAGE_OPTIONS.map((c) => <option key={c} value={c} />)}</datalist>
      <datalist id="dep-networks">{NETWORK_OPTIONS.map((c) => <option key={c} value={c} />)}</datalist>
      <datalist id="dep-warranty">{WARRANTY_OPTIONS.map((c) => <option key={c} value={c} />)}</datalist>
      {isSecond && (
        <div className="flex items-center gap-4 rounded-md bg-slate-100 px-3 py-2 text-sm">
          <span className="font-semibold text-slate-600">อุปกรณ์ที่มากับเครื่อง:</span>
          <label className="inline-flex items-center gap-1"><input type="checkbox" checked={hasBox} onChange={(e) => setHasBox(e.target.checked)} /> กล่อง</label>
          <label className="inline-flex items-center gap-1"><input type="checkbox" checked={hasCharger} onChange={(e) => setHasCharger(e.target.checked)} /> สายชาร์จ</label>
        </div>
      )}
      {isSecond && <DeviceCheckFields value={check} onChange={setCheck} />}
      {isSecond && <PartsHistoryFields rule={partsRule} value={parts} onChange={setParts} />}
      {isSecond && (
        <div className="space-y-1.5 rounded-md border border-amber-200 bg-amber-50/60 p-2">
          <div className="text-xs font-semibold text-amber-900">
            ผ่อนเครื่องนี้ (มือ 2) <span className="font-normal text-amber-700">— เว้นว่าง = ใช้ "ตารางผ่อนมือ 2" ของรุ่นอัตโนมัติ</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <input type="number" min={0} className="input text-sm" placeholder="เงินดาวน์ (บาท)" value={downPayment} onChange={(e) => setDownPayment(e.target.value)} />
            <input className="input text-sm" placeholder="โปรโมชัน เช่น ฟรีเคส" maxLength={255} value={instPromo} onChange={(e) => setInstPromo(e.target.value)} />
          </div>
          {instTerms.map((t, ti) => (
            <div key={ti} className="flex flex-wrap items-center gap-1.5 text-xs">
              <input type="number" min={1} className="input w-16 text-xs" placeholder="งวด" value={t.months}
                     onChange={(e) => setInstTerms(instTerms.map((x, j) => j === ti ? { ...x, months: e.target.value } : x))} />
              <span className="text-slate-500">เดือน ×</span>
              <input type="number" min={0} className="input w-24 text-xs" placeholder="บาท/เดือน" value={t.monthly}
                     onChange={(e) => setInstTerms(instTerms.map((x, j) => j === ti ? { ...x, monthly: e.target.value } : x))} />
              <span className="text-slate-500">· ดาวน์</span>
              <input type="number" min={0} className="input w-24 text-xs" placeholder="เว้น=ค่าบน" value={t.down}
                     onChange={(e) => setInstTerms(instTerms.map((x, j) => j === ti ? { ...x, down: e.target.value } : x))} />
              <button type="button" className="rounded p-0.5 text-red-500 hover:bg-red-50"
                      onClick={() => setInstTerms(instTerms.filter((_, j) => j !== ti))}><X className="h-3.5 w-3.5" /></button>
            </div>
          ))}
          <button type="button" className="text-xs font-medium text-amber-700 hover:text-amber-900"
                  onClick={() => setInstTerms([...instTerms, { months: '', monthly: '', down: '' }])}>+ เพิ่มงวด</button>
        </div>
      )}
      <Field label="รูปเครื่องนี้" hint="รูปแรก = ปก · SKU ใหม่ใช้เป็นรูปปกด้วย">
        <ImageEditor value={images} onChange={setImages} />
      </Field>
      <Field label="ซื้อมาจาก / แหล่งที่มา (ไม่บังคับ)" hint="ลงล็อตเดียวกับหน้ารับเข้า · ชื่อใหม่ระบบจำไว้">
        <SourceInput value={source} onChange={setSource} />
      </Field>
      <Field label="หมายเหตุล็อต"><input className="input" maxLength={300} placeholder="เช่น เลขใบกำกับ" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <p className="text-[11px] text-slate-500">รับเข้าเหมือน "รับสินค้าเข้า" ทุกอย่าง (จับ SKU มือ+สี+ความจุ · ไม่มีระบบสร้างให้ · ออกรหัส DD · ลงล็อต) แล้วเป็น "วางมัดจำแล้ว" รอขายให้ลูกค้าคนนี้</p>
    </Shell>
  );
}

// ─── รับมัดจำเพิ่ม ────────────────────────────────────────────────────────

export function DepositPaymentModal({ deposit, onClose, onDone }: { deposit: DeviceDeposit; onClose: () => void; onDone?: (d: DeviceDeposit) => void }) {
  const draftScope = `deposit.payment:${deposit.id}:`;   // FIX-242: ร่างอัตโนมัติ
  const discardDraft = useDraftDiscard(draftScope);
  /** ปิดเอง/บันทึกสำเร็จ = ทิ้งร่าง · Refresh ไม่ผ่านตรงนี้ ร่างจึงยังอยู่ */
  const closeAndDiscard = () => { discardDraft(); onClose(); };
  const invalidate = useInvalidateDeposits();
  // FIX-241: เติมยอดคงเหลือให้เอง (ดาวน์ − จ่ายแล้ว · สด = ราคาเต็ม − จ่ายแล้ว) — เดิมช่องว่าง พนักงานต้องคิดเอง
  // เคสจริง DP-20261204-79A2AC: ดาวน์ 12,900 จ่ายแล้ว 1,000 → พิมพ์ 11,900 เอง · แก้ทับได้ถ้ารับไม่เต็ม
  const [amount, setAmount] = useDraftState(`${draftScope}amount`, deposit.dueAtSale > 0 ? String(deposit.dueAtSale) : '');
  const [method, setMethod] = useDraftState<DepositMethod>(`${draftScope}method`, 'CASH');
  const value = num(amount);
  // FIX-239: ลูกค้าผ่อน รับมัดจำได้ไม่เกินดาวน์ (dueAtSale = ดาวน์ − มัดจำ) · สด = ราคาที่เหลือ
  const calc = depositTopUp(deposit, value);
  const error = calc.problem;
  const full = calc.due > 0 && value === calc.due;
  const save = useMutation({
    mutationFn: () => deviceDepositsApi.addPayment(deposit.id, value, method),
    onSuccess: (d) => { toast.success(`รับเพิ่มแล้ว · มัดจำรวม ${formatTHB(d.balance)} · วันรับเครื่องจ่าย ${formatTHB(d.dueAtSale)}`); invalidate(); onDone?.(d); closeAndDiscard(); },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });
  return (
    <Shell title={`รับมัดจำเพิ่ม — ${deposit.depositNo}`} icon={<Wallet className="h-5 w-5 text-emerald-600" />} onClose={closeAndDiscard}
           footer={<>
             <button className="btn-secondary" onClick={closeAndDiscard}>ยกเลิก</button>
             <button className="btn-primary" disabled={!!error || save.isPending} title={error ?? undefined} onClick={() => save.mutate()}>บันทึกรับเงิน</button>
           </>}>
      <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm">
        {calc.installment && (
          <div className="flex justify-between text-xs text-slate-600">
            <span>ราคาเต็มทั้งเครื่อง · ผ่อน {deposit.installmentMonths} งวด × {formatTHB(deposit.installmentMonthly ?? 0)}/เดือน</span>
            <span>{formatTHB(deposit.agreedPrice)}</span>
          </div>
        )}
        <div className="flex justify-between"><span>{calc.installment ? 'เงินดาวน์ที่ตกลง' : 'ราคาเต็มที่ตกลง'}</span><span className="font-semibold">{formatTHB(calc.base)}</span></div>
        <div className="flex justify-between text-emerald-700"><span>ลูกค้าจ่ายมัดจำแล้ว</span><span>− {formatTHB(calc.paid)}</span></div>
        <div className="flex justify-between border-t border-amber-200 pt-1 font-bold text-amber-900">
          <span>คงเหลือที่ต้องรับ</span><span>{formatTHB(calc.due)}</span>
        </div>
      </div>
      {calc.due > 0 ? (
        <>
          <Field label="ยอดรับเพิ่ม *" hint="ระบบเติมยอดคงเหลือให้แล้ว — รับไม่เต็มให้พิมพ์ยอดที่รับจริงทับ">
            <div className="flex gap-2">
              <input type="number" min={0} max={calc.due} autoFocus className="input flex-1 text-right text-lg font-semibold" value={amount}
                     onFocus={(e) => e.currentTarget.select()} onChange={(e) => setAmount(e.target.value)} />
              <button type="button" className={`rounded-md border px-3 text-sm font-medium ${full ? 'border-emerald-500 bg-emerald-100 text-emerald-800' : 'border-slate-200 bg-white hover:border-slate-300'}`}
                      onClick={() => setAmount(String(calc.due))}>เต็มยอดคงเหลือ</button>
            </div>
          </Field>
          <Field label="รับเป็น"><MethodPicker value={method} onChange={setMethod} /></Field>
          <div className="text-sm text-slate-700">
            หลังรับครั้งนี้ ลูกค้าเหลือจ่ายวันรับเครื่อง <strong className="text-amber-900">{formatTHB(calc.after)}</strong>
            {calc.installment && <> แล้วผ่อนต่อ {deposit.installmentMonths} งวด</>}
          </div>
          {deposit.status === 'READY' && (
            <p className="rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs text-sky-900">
              ลูกค้ามารับเครื่องวันนี้เลย? ปิดหน้าต่างนี้แล้วกด <strong>ขาย (หักมัดจำ)</strong> — ระบบหักมัดจำให้ รับเงินส่วนที่เหลือเป็นสด/โอน
              แล้วปิดบิลออกเครื่องในขั้นตอนเดียว (ปุ่มนี้ใช้เมื่อลูกค้าจ่ายเพิ่มแต่ยังไม่รับเครื่อง)
            </p>
          )}
        </>
      ) : (
        <p className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-sm font-semibold text-emerald-800">
          {calc.installment ? 'ลูกค้าจ่ายเงินดาวน์ครบแล้ว' : 'ลูกค้าจ่ายครบแล้ว'} — ไม่มียอดให้รับเพิ่ม
          {deposit.status === 'READY' && <> · กด "ขาย (หักมัดจำ)" เพื่อปิดบิลออกเครื่องได้เลย</>}
        </p>
      )}
    </Shell>
  );
}

// ─── ยกเลิก (คืน/ริบมัดจำ) ─────────────────────────────────────────────────

export function DepositCancelModal({ deposit, onClose, onDone }: { deposit: DeviceDeposit; onClose: () => void; onDone?: (d: DeviceDeposit) => void }) {
  const draftScope = `deposit.cancel:${deposit.id}:`;   // FIX-242: ร่างอัตโนมัติ
  const discardDraft = useDraftDiscard(draftScope);
  /** ปิดเอง/บันทึกสำเร็จ = ทิ้งร่าง · Refresh ไม่ผ่านตรงนี้ ร่างจึงยังอยู่ */
  const closeAndDiscard = () => { discardDraft(); onClose(); };
  const invalidate = useInvalidateDeposits();
  // FIX-224: เลือกแบบกดง่าย ๆ — ระบบคิดยอดให้เอง (ค่าเริ่มต้น = คืนเต็ม) · เดิมต้องกรอกยอดเอง "0 = ริบ" ทำให้คืนไม่ครบโดยไม่ตั้งใจ
  const [mode, setMode] = useDraftState<CancelMode>(`${draftScope}mode`, 'FULL');
  const [partial, setPartial] = useDraftState(`${draftScope}partial`, '');
  // คืนทางเดียวกับที่ลูกค้าจ่ายมาเป็นค่าเริ่มต้น (รับสด → คืนสด · นอกนั้น → โอนคืน)
  const [method, setMethod] = useDraftState<'CASH' | 'TRANSFER'>(`${draftScope}method`, () => defaultRefundMethod(deposit));
  const [reason, setReason] = useDraftState(`${draftScope}reason`, '');
  const [code, setCode] = useState('');
  const plan = cancelPlan(deposit.balance, mode, num(partial));
  const error = plan.error ?? (!code.trim() ? 'กรอกรหัสความปลอดภัยร้าน' : null);
  const save = useMutation({
    mutationFn: () => deviceDepositsApi.cancel(deposit.id, plan.refund, method, reason.trim(), code.trim()),
    onSuccess: (d) => {
      toast.success(`ยกเลิก ${deposit.depositNo} แล้ว · คืน ${formatTHB(plan.refund)}${plan.kept > 0 ? ` · ร้านเก็บไว้ ${formatTHB(plan.kept)}` : ''}`);
      invalidate();
      onDone?.(d);
      closeAndDiscard();
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });
  const option = (m: CancelMode, title: string, hint: string) => (
    <button type="button" onClick={() => setMode(m)} aria-pressed={mode === m}
            className={`w-full rounded-lg border px-3 py-2 text-left ${mode === m ? 'border-rose-500 bg-rose-50 ring-1 ring-rose-300' : 'border-slate-300 hover:bg-slate-50'}`}>
      <div className="text-sm font-semibold text-slate-800">{title}</div>
      <div className="text-xs text-slate-500">{hint}</div>
    </button>
  );
  return (
    <Shell title={`ยกเลิก — ${deposit.depositNo}`} icon={<XCircle className="h-5 w-5 text-rose-600" />} onClose={closeAndDiscard}
           footer={<>
             <button className="btn-secondary" onClick={closeAndDiscard}>ปิด</button>
             <button className="btn-primary bg-rose-600 hover:bg-rose-700" disabled={!!error || save.isPending}
                     title={error ?? undefined} onClick={() => save.mutate()}>ยืนยันยกเลิก</button>
           </>}>
      <div className="text-sm text-slate-600">{deposit.customerName} · มัดจำที่ร้านรับไว้ <strong>{formatTHB(deposit.balance)}</strong></div>
      {deposit.balance > 0 ? (
        <Field label="เงินมัดจำจะทำอย่างไร">
          <div className="space-y-1.5">
            {option('FULL', `คืนเงินลูกค้าทั้งหมด ${formatTHB(deposit.balance)}`, 'ใช้เมื่อร้านยกเลิกเอง หรือตกลงคืนเต็มจำนวน (แนะนำ)')}
            {option('PARTIAL', 'คืนบางส่วน', 'ระบุยอดที่คืน ส่วนที่เหลือร้านเก็บไว้')}
            {option('NONE', 'ไม่คืนเงิน (ร้านเก็บมัดจำไว้ทั้งหมด)', 'ใช้เมื่อลูกค้าผิดนัด/สละสิทธิ์ตามเงื่อนไขร้าน')}
          </div>
        </Field>
      ) : (
        <div className="rounded bg-slate-50 px-3 py-2 text-sm text-slate-600">ใบนี้ไม่มีเงินมัดจำค้าง — ยกเลิกได้เลย ไม่มีเงินเข้า/ออก</div>
      )}
      {mode === 'PARTIAL' && deposit.balance > 0 && (
        <Field label="ยอดที่คืนลูกค้า (บาท)">
          <input type="number" min={0} max={deposit.balance} className="input text-right" value={partial} autoFocus
                 onChange={(e) => setPartial(e.target.value)} />
        </Field>
      )}
      {plan.refund > 0 && (
        <Field label="คืนเงินทางไหน">
          <MethodPicker value={method} onChange={(m) => setMethod(m as 'CASH' | 'TRANSFER')}
                        options={[{ value: 'CASH', label: 'เงินสด (หยิบจากเก๊ะ)' }, { value: 'TRANSFER', label: 'โอนคืน' }]} />
        </Field>
      )}
      {/* สรุปสิ่งที่จะเกิดขึ้นกับเงิน — อ่านก่อนกดยืนยัน */}
      {!plan.error && deposit.balance > 0 && (
        <div className="space-y-0.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
          <div className="text-xs font-semibold text-slate-500">เมื่อกดยืนยัน ระบบจะทำให้อัตโนมัติ</div>
          {cancelEffects(plan, method).map((line) => <div key={line} className="text-slate-700">• {line}</div>)}
          {deposit.serialItemId && <div className="text-slate-700">• เครื่องกลับเป็น “พร้อมขาย” ทันที (เว็บหน้าร้านอัปเดตตาม)</div>}
          <div className="text-slate-700">• พิมพ์ใบยกเลิก/คืนเงินมัดจำให้ลูกค้า</div>
        </div>
      )}
      <Field label="เหตุผล (ไม่บังคับ)"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="เช่น ลูกค้าเปลี่ยนใจ" /></Field>
      <Field label="รหัสความปลอดภัยร้าน *"><input type="password" className="input" value={code} onChange={(e) => setCode(e.target.value)} /></Field>
    </Shell>
  );
}

// ─── แก้ไขใบ (FIX-215) ─────────────────────────────────────────────────────

export function DepositEditModal({ deposit, onClose }: { deposit: DeviceDeposit; onClose: () => void }) {
  const draftScope = `deposit.edit:${deposit.id}:`;   // FIX-242: ร่างอัตโนมัติ
  const discardDraft = useDraftDiscard(draftScope);
  /** ปิดเอง/บันทึกสำเร็จ = ทิ้งร่าง · Refresh ไม่ผ่านตรงนี้ ร่างจึงยังอยู่ */
  const closeAndDiscard = () => { discardDraft(); onClose(); };
  const invalidate = useInvalidateDeposits();
  const isOrder = deposit.kind === 'ORDER';
  const specEditable = isOrder && deposit.status === 'WAITING_ARRIVAL';   // เครื่องจริงยังไม่มา
  const [customerName, setCustomerName] = useDraftState(`${draftScope}customerName`, deposit.customerName);
  const [customerPhone, setCustomerPhone] = useDraftState(`${draftScope}customerPhone`, deposit.customerPhone ?? '');
  const [agreed, setAgreed] = useDraftState(`${draftScope}agreed`, String(deposit.agreedPrice));
  const [note, setNote] = useDraftState(`${draftScope}note`, deposit.note ?? '');
  const [color, setColor] = useDraftState(`${draftScope}color`, deposit.deviceColor ?? '');
  const [storage, setStorage] = useDraftState(`${draftScope}storage`, deposit.deviceStorage ?? '');
  const [condition, setCondition] = useDraftState<SerializedCondition>(`${draftScope}condition`, deposit.condition ?? 'NEW');
  const [imei, setImei] = useDraftState(`${draftScope}imei`, deposit.imei ?? '');
  const [serialNumber, setSerialNumber] = useDraftState(`${draftScope}serialNumber`, deposit.serialNumber ?? '');
  const [expectedDate, setExpectedDate] = useDraftState(`${draftScope}expectedDate`, deposit.expectedDate ?? '');
  const [source, setSource] = useDraftState(`${draftScope}source`, deposit.sourceName ?? '');
  const plan = usePlanState(deposit, draftScope);
  const [lowPriceOk, setLowPriceOk] = useDraftState(`${draftScope}lowPriceOk`, false);
  // FIX-241: เครื่องอยู่ในร้านแล้ว → ดึงแผนผ่อนที่ร้านตั้งของเครื่องนี้มาให้กด (แก้ใบที่กรอกดาวน์ผิดช่องได้ในคลิกเดียว)
  const shopItem = useQuery({
    queryKey: ['deposit-cart-item', deposit.id],
    queryFn: () => posApi.depositCartItem(deposit.id),
    enabled: deposit.status === 'READY',
    retry: false,
    staleTime: 60_000,
  });

  const agreedNum = num(agreed);
  const error = !customerName.trim() ? 'กรอกชื่อลูกค้า'
    : phoneProblem(customerPhone) ? phoneProblem(customerPhone)
    : !(agreedNum > 0) ? 'กรอกราคาเต็มที่ตกลง'
    : agreedNum < deposit.balance ? `ราคาตกลงต่ำกว่ามัดจำที่รับไว้ (${formatTHB(deposit.balance)})`
    : depositPlanProblem(agreedNum, plan.value, deposit.balance)
      ?? suspiciousPriceError(agreed, deposit.listPrice, lowPriceOk)
      ?? (specEditable && (!color.trim() || !storage.trim()) ? 'กรอกสีและความจุ'
        : specEditable ? imeiProblem(imei) : null);

  const save = useMutation({
    mutationFn: () => deviceDepositsApi.update(deposit.id, {
      customerName: customerName.trim(), customerPhone: customerPhone.trim() || undefined,
      agreedPrice: agreedNum, note: note.trim() || undefined,
      installment: plan.value,
      ...(specEditable ? {
        color: color.trim(), storage: storage.trim(), condition,
        imei: imei || undefined, serialNumber: serialNumber.trim() || undefined,
        expectedDate: expectedDate || undefined,
      } : {}),
      ...(isOrder ? { source: source.trim() || undefined } : {}),
    }),
    onSuccess: (d) => { toast.success(`บันทึก ${d.depositNo} แล้ว · วันรับเครื่องจ่าย ${formatTHB(d.dueAtSale)}`); invalidate(); closeAndDiscard(); },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });

  return (
    <Shell title={`แก้ไข — ${deposit.depositNo}`} icon={<Pencil className="h-5 w-5 text-slate-600" />} onClose={closeAndDiscard}
           footer={<>
             <button className="btn-secondary" onClick={closeAndDiscard}>ยกเลิก</button>
             <button className="btn-primary" disabled={!!error || save.isPending} title={error ?? undefined}
                     onClick={() => save.mutate()}>{save.isPending ? 'กำลังบันทึก...' : 'บันทึก'}</button>
           </>}>
      <div className="grid grid-cols-2 gap-2">
        <Field label="ชื่อลูกค้า *"><input className="input" value={customerName} onChange={(e) => setCustomerName(e.target.value)} /></Field>
        <Field label="เบอร์โทร"><PhoneInput value={customerPhone} onChange={setCustomerPhone} /></Field>
        <AgreedPriceField value={agreed} onChange={setAgreed} listPrice={deposit.listPrice}
                          confirmed={lowPriceOk} setConfirmed={setLowPriceOk}
                          hint={`ไม่ใช่เงินดาวน์ · มัดจำที่รับไว้ ${formatTHB(deposit.balance)}`} />
        {specEditable && (
          <Field label="คาดว่าเครื่องถึง"><input type="date" className="input" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} /></Field>
        )}
      </div>
      <SaleTypeFields plan={plan} shopPlans={shopItem.data?.installmentPlans} />
      {specEditable && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Field label="สี *"><input className="input" list="dep-colors" maxLength={50} value={color} onChange={(e) => setColor(e.target.value)} /></Field>
            <Field label="ความจุ *"><input className="input" list="dep-storages" maxLength={20} value={storage} onChange={(e) => setStorage(e.target.value)} /></Field>
            <Field label="IMEI"><ImeiInput value={imei} onChange={setImei} placeholder="ไม่บังคับ" /></Field>
            <Field label="Serial"><input className="input font-mono" maxLength={30} value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} /></Field>
            <datalist id="dep-colors">{COLOR_OPTIONS.map((c) => <option key={c} value={c} />)}</datalist>
            <datalist id="dep-storages">{STORAGE_OPTIONS.map((c) => <option key={c} value={c} />)}</datalist>
          </div>
          <Field label="สภาพ">
            <div className="flex gap-1.5">
              {(['NEW', 'SECOND_HAND'] as SerializedCondition[]).map((c) => (
                <button key={c} type="button" onClick={() => setCondition(c)}
                        className={`rounded-md border px-3 py-1.5 text-sm ${condition === c ? 'border-brand-500 bg-brand-50 font-semibold text-brand-700' : 'border-slate-200'}`}>
                  {c === 'NEW' ? 'มือ 1' : 'มือ 2'}
                </button>
              ))}
            </div>
          </Field>
        </>
      )}
      {!specEditable && (
        <p className="text-[11px] text-slate-500">เครื่องอยู่ในร้านแล้ว — สเปก/IMEI ยึดตามเครื่องจริง (แก้ที่หน้าเครื่อง)</p>
      )}
      {isOrder && <Field label="แหล่งที่มา (ไม่บังคับ)"><SourceInput value={source} onChange={setSource} /></Field>}
      <Field label="หมายเหตุ"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <MoneySummary agreed={agreedNum} deposit={deposit.balance} plan={plan.value} depositLabel="มัดจำที่รับไว้" />
    </Shell>
  );
}
