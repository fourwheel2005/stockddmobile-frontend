import { useId, type ReactNode } from 'react';
import { ArrowLeftRight, Banknote, Receipt, Wallet } from 'lucide-react';
import type { BillCorrectionInfo, CorrectionBillLine } from '@/api/corrections';
import {
  CHANNELS, changeText, payAllBy, whyNot, withCash, type BillForm, type BillKind, type DueTerm, type FieldErrors,
} from '@/lib/corrections/billCorrection';
import { bahtText, parseMoney, satangText } from '@/lib/corrections/money';
import { ContractPart } from './ContractPart';
import { Group, LockedField, MoneyField } from './fields';

export interface Balance {
  /** สตางค์ */
  due: number;
  received: number;
  /** ที่มาของยอดที่ต้องรับ · null = ไม่แสดง */
  terms: DueTerm[] | null;
}

interface Props {
  kind: BillKind;
  info: BillCorrectionInfo;
  form: BillForm;
  setForm: (form: BillForm) => void;
  errors: FieldErrors;
  balance: Balance;
}

/** ขั้นที่ 1: แก้ได้เฉพาะช่องที่ระบบอนุญาต ช่องอื่นเห็นค่าเดิมพร้อมเหตุผล */
export function BillCorrectionForm({ kind, info, form, setForm, errors, balance }: Props) {
  return (
    <>
      <ContractPart kind={kind} info={info} form={form} setForm={setForm} />
      <Figures kind={kind} info={info} form={form} setForm={setForm} errors={errors} />
      <Channels info={info} form={form} setForm={setForm} errors={errors} balance={balance} />
      <Note value={form.note} onChange={(note) => setForm({ ...form, note })} />
    </>
  );
}

function Figures({ kind, info, form, setForm, errors }: Omit<Props, 'balance'>) {
  const id = useId();
  const { figures: f, can } = info;
  const set = (over: Partial<BillForm>) => setForm({ ...form, ...over });
  if (kind === 'COLLECTION') {
    return (
      <Group title="ยอดค่างวดที่รับ" icon={Receipt}>
        {can.amount && !form.move
          ? <MoneyField id={`${id}-amount`} label="ยอดค่างวด (บาท)" value={form.amount} error={errors.amount} onChange={(amount) => set({ amount })} />
          : <LockedField label="ยอดค่างวด (บาท)" value={bahtText(f.amount)} why={form.move ? 'ย้ายสัญญา ยอดเงินต้องเท่าเดิม' : whyNot(info, 'amount')} />}
      </Group>
    );
  }
  const devicesLocked = !can.devicePrice && f.lines.some((l) => l.device);
  const othersLocked = !can.lines && f.lines.some((l) => !l.device);
  return (
    <Group title="ยอดของบิล" icon={Receipt}>
      {kind === 'INSTALLMENT' && (
        <div className="grid gap-3 sm:grid-cols-3">
          {can.down
            ? <MoneyField id={`${id}-down`} label="เงินดาวน์ (บาท)" value={form.down} error={errors.down} onChange={(down) => set({ down })} />
            : <LockedField label="เงินดาวน์ (บาท)" value={bahtText(f.down)} why={whyNot(info, 'down')} />}
          {can.plan ? (
            <>
              <MoneyField id={`${id}-monthly`} label="ยอดต่องวด (บาท)" value={form.monthly} error={errors.monthly} onChange={(monthly) => set({ monthly })} />
              <MoneyField id={`${id}-months`} label="จำนวนงวด" whole value={form.months} error={errors.months} onChange={(months) => set({ months })} />
            </>
          ) : (
            <>
              <LockedField label="ยอดต่องวด (บาท)" value={bahtText(f.monthly)} why={whyNot(info, 'plan')} />
              <LockedField label="จำนวนงวด" value={f.months ?? '-'} />
            </>
          )}
        </div>
      )}
      {f.lines.length > 0 && (
        <div className="space-y-2">
          {f.lines.map((l) => <LineField key={l.id} line={l} id={`${id}-line-${l.id}`} info={info} form={form} setForm={setForm} error={errors[`price:${l.id}`]} />)}
          {devicesLocked && <p className="text-xs text-slate-500">ราคาเครื่อง: {whyNot(info, 'devicePrice')}</p>}
          {othersLocked && <p className="text-xs text-slate-500">ราคาอุปกรณ์: {whyNot(info, 'lines')}</p>}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {can.discount
          ? <MoneyField id={`${id}-discount`} label="ส่วนลด (บาท)" value={form.discount} error={errors.discount} onChange={(discount) => set({ discount })} />
          : f.discount !== 0 && <LockedField label="ส่วนลด (บาท)" value={bahtText(f.discount)} why={whyNot(info, 'discount')} />}
        {can.shipping
          ? <MoneyField id={`${id}-shipping`} label="ค่าส่งที่ลูกค้าจ่าย (บาท)" value={form.shippingFee} error={errors.shippingFee}
                        hint={kind === 'INSTALLMENT' ? 'บิลผ่อน: ค่าส่งอยู่ในยอดผ่อน ไม่ใช่เงินที่รับวันนั้น' : undefined}
                        onChange={(shippingFee) => set({ shippingFee })} />
          : f.shippingFee !== 0 && <LockedField label="ค่าส่งที่ลูกค้าจ่าย (บาท)" value={bahtText(f.shippingFee)} why={whyNot(info, 'shipping')} />}
      </div>
    </Group>
  );
}

function LineField({ line, id, info, form, setForm, error }: {
  line: CorrectionBillLine; id: string; info: BillCorrectionInfo; form: BillForm; setForm: (f: BillForm) => void; error?: string;
}) {
  const open = line.device ? info.can.devicePrice : info.can.lines;
  const name: ReactNode = <>{line.name}{line.quantity > 1 && <span className="font-normal text-slate-500"> ราคาต่อชิ้น × {line.quantity}</span>}</>;
  return open
    ? <MoneyField id={id} label={name} value={form.prices[line.id] ?? ''} error={error}
                  onChange={(price) => setForm({ ...form, prices: { ...form.prices, [line.id]: price } })} />
    : (
      <div className="flex items-baseline justify-between gap-3 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-600">
        <span className="min-w-0 break-words">{name}</span>
        <span className="shrink-0 tabular-nums">{bahtText(line.sellPrice)}</span>
      </div>
    );
}

function Channels({ info, form, setForm, errors, balance }: Omit<Props, 'kind'>) {
  const id = useId();
  const { figures: f, can } = info;
  const cash = parseMoney(form.cash);
  const change = changeText(form);
  return (
    <Group title="เงินที่รับ" icon={Wallet}>
      {can.split ? (
        <>
          {balance.due > 0 && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => setForm(payAllBy(form, 'cash', balance.due))}>
                <Banknote className="h-3.5 w-3.5" /> เงินสดทั้งหมด
              </button>
              <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={() => setForm(payAllBy(form, 'transfer', balance.due))}>
                <ArrowLeftRight className="h-3.5 w-3.5" /> โอนทั้งหมด
              </button>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            {CHANNELS.map((c) => (
              <MoneyField key={c.key} id={`${id}-${c.key}`} label={`${c.label} (บาท)`} value={form[c.key]} error={errors[c.key]}
                          onChange={(v) => setForm(c.key === 'cash' ? withCash(form, v) : { ...form, [c.key]: v })} />
            ))}
          </div>
          {cash != null && cash > 0 && (
            <MoneyField id={`${id}-tendered`} label="รับเงินสดมา (ไม่บังคับ)" value={form.tendered} error={errors.tendered}
                        hint={change != null ? `เงินทอน ${change} บาท`
                          : form.tenderedAside ? `ล้างยอดเดิม ${satangText(parseMoney(form.tenderedAside) || 0)} แล้ว เพราะน้อยกว่าเงินสดใหม่` : undefined}
                        onChange={(tendered) => setForm({ ...form, tendered, tenderedAside: '' })} />
          )}
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            {CHANNELS.filter((c) => f[c.key] !== 0).map((c) => <LockedField key={c.key} label={`${c.label} (บาท)`} value={bahtText(f[c.key])} />)}
          </div>
          <p className="text-xs text-slate-500">{whyNot(info, 'split')}</p>
        </>
      )}
      <BalanceBox balance={balance} />
    </Group>
  );
}

/** ต้องรับ / รับแล้ว / ขาด-เกิน — คิดเป็นสตางค์ ยืนยันไม่ได้จนกว่าจะพอดี (M1) */
export function BalanceBox({ balance }: { balance: Balance }) {
  const { due, received, terms } = balance;
  const difference = received - due;
  const even = difference === 0;
  return (
    <div role="status" aria-live="polite" className={`space-y-1 rounded-lg border p-3 text-sm ${even ? 'border-emerald-200 bg-emerald-50' : 'border-red-300 bg-red-50'}`}>
      <div className="flex justify-between gap-3"><span className="text-slate-600">ต้องรับ</span><span className="tabular-nums font-semibold">{satangText(due)} บาท</span></div>
      {terms && (
        <div className="text-xs text-slate-500">
          = {terms.map((t, i) => `${i === 0 ? (t.satang < 0 ? '− ' : '') : t.satang < 0 ? ' − ' : ' + '}${t.label} ${satangText(Math.abs(t.satang))}`).join('')}
        </div>
      )}
      <div className="flex justify-between gap-3"><span className="text-slate-600">รับแล้ว</span><span className="tabular-nums font-semibold">{satangText(received)} บาท</span></div>
      <div className={`flex justify-between gap-3 border-t pt-1 font-bold ${even ? 'border-emerald-200 text-emerald-800' : 'border-red-200 text-red-700'}`}>
        {even ? <span>รับครบพอดี</span>
          : <><span>{difference < 0 ? 'ขาด' : 'เกิน'}</span><span className="tabular-nums">{satangText(Math.abs(difference))} บาท</span></>}
      </div>
    </div>
  );
}

export const NOTE_MAX = 200;

export function Note({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-700">
        หมายเหตุ <span className="font-normal text-slate-500">(ไม่บังคับ)</span>
      </label>
      <textarea id={id} className="input" rows={2} maxLength={NOTE_MAX} value={value} placeholder="เช่น ลูกค้าโอนมา แต่กดเป็นเงินสด"
                onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}
