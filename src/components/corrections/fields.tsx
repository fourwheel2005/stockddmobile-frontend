import { useEffect, useRef, type ComponentProps, type ReactNode } from 'react';
import { TriangleAlert, type LucideIcon } from 'lucide-react';

interface MoneyFieldProps {
  id: string;
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: ReactNode;
  /** จำนวนนับ (งวด) แทนจำนวนเงิน */
  whole?: boolean;
}

/** ช่องเงิน: ป้ายชื่อ + ข้อผิดพลาดใต้ช่อง ผูกกันให้โปรแกรมอ่านหน้าจอ */
export function MoneyField({ id, label, value, onChange, error, hint, whole }: MoneyFieldProps) {
  const describedBy = [error ? `${id}-error` : '', hint ? `${id}-hint` : ''].filter(Boolean).join(' ') || undefined;
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-700">{label}</label>
      <input id={id} type="number" min={whole ? 1 : 0} step={whole ? 1 : '0.01'} inputMode={whole ? 'numeric' : 'decimal'}
             className={`input text-right tabular-nums ${error ? 'border-red-400 bg-red-50' : ''}`}
             value={value} placeholder={whole ? '' : '0'} aria-invalid={error ? true : undefined} aria-describedby={describedBy}
             onChange={(e) => onChange(e.target.value)} />
      {error && <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-red-600">{error}</p>}
      {hint && <p id={`${id}-hint`} className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

/** ช่องที่บิลนี้แก้ไม่ได้ — เห็นค่าเดิมและเหตุผลตรงนั้นเลย */
export function LockedField({ label, value, why }: { label: ReactNode; value: ReactNode; why?: string }) {
  return (
    <div className="min-w-0">
      <div className="mb-1 text-sm font-medium text-slate-700">{label}</div>
      <div className="rounded-lg border border-slate-200 bg-slate-100 px-3.5 py-2 text-right text-sm tabular-nums text-slate-600">{value}</div>
      {why && <p className="mt-1 text-xs text-slate-500">{why}</p>}
    </div>
  );
}

const TONES = {
  warn: 'border-amber-300 bg-amber-50 text-amber-900',
  bad: 'border-red-300 bg-red-50 text-red-800',
  info: 'border-sky-200 bg-sky-50 text-sky-900',
  good: 'border-emerald-200 bg-emerald-50 text-emerald-900',
};

export function Notice({ tone = 'warn', icon: Icon = TriangleAlert, role, children }: {
  tone?: keyof typeof TONES; icon?: LucideIcon; role?: 'alert' | 'status' | 'note'; children: ReactNode;
}) {
  return (
    <div role={role} className={`flex gap-2 rounded-lg border p-3 text-sm ${TONES[tone]}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 break-words">{children}</div>
    </div>
  );
}

/**
 * ข้อความที่ขึ้นหลังกดปุ่มท้ายหน้าต่าง — บนมือถือหัวฟอร์มอยู่นอกจอ จึงเลื่อนไปหาและย้ายโฟกัสมาที่นี่
 * `data-autofocus` = ถ้าเปลี่ยนขั้นพร้อมกัน CorrectionDialog จะโฟกัสที่นี่แทนหัวข้อ
 */
export function SeenNotice(props: ComponentProps<typeof Notice>) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollIntoView({ block: 'nearest' });
    box.current?.focus();
  }, []);
  return <div ref={box} tabIndex={-1} data-autofocus className="outline-none"><Notice {...props} /></div>;
}

export function Group({ title, icon: Icon, children }: { title: string; icon: LucideIcon; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-slate-200">
      <h3 className="flex items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-800">
        <Icon className="h-4 w-4 text-slate-500" aria-hidden /> {title}
      </h3>
      <div className="space-y-3 p-3">{children}</div>
    </section>
  );
}
