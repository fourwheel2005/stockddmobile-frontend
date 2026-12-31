import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import type { CorrectionChange } from '@/api/corrections';
import { ChangeRow } from './BeforeAfter';
import { SeenNotice } from './fields';

interface Props {
  formId: string;
  /** สิ่งที่กำลังจะยืนยัน เช่น "แก้บิล INV-…" */
  action: string;
  changes: CorrectionChange[];
  code: string;
  onCode: (code: string) => void;
  /** รหัสไม่ผ่าน — ยังไม่ได้แก้อะไร */
  error: string | null;
  /** ไม่ได้รับคำตอบ — ไม่รู้ว่าแก้ไปแล้วหรือยัง กดยืนยันซ้ำได้ */
  unknown: string | null;
  busy: boolean;
  onSubmit: () => void;
  children?: ReactNode;
}

/** ขั้นสุดท้าย: รหัสร้าน (หน้าตาเดียวกับ SecurityCodeModal) — รหัสไม่ถูกเก็บที่ไหน ปิดหน้าต่างแล้วหาย */
export function CodeStep({ formId, action, changes, code, onCode, error, unknown, busy, onSubmit, children }: Props) {
  const id = useId();
  const [reveal, setReveal] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (error) input.current?.focus(); }, [error]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (code.trim() && !busy) onSubmit();
  };
  return (
    <form id={formId} onSubmit={submit} className="space-y-4">
      {unknown && (
        <SeenNotice role="alert" tone="warn">
          <div className="font-semibold">ยังไม่รู้ว่าแก้ไปแล้วหรือยัง</div>
          <div className="text-xs">{unknown} · กดยืนยันอีกครั้งได้เลย ระบบจะไม่แก้ซ้ำ</div>
        </SeenNotice>
      )}
      <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
        <div className="text-sm font-semibold text-slate-900">{action}</div>
        {changes.map((c) => <ChangeRow key={c.label} {...c} />)}
        {children}
      </div>
      <div>
        <label htmlFor={id} className="mb-1 block text-sm font-medium">
          <KeyRound className="mr-1 inline h-4 w-4 text-slate-500" aria-hidden />รหัสความปลอดภัยของร้าน
        </label>
        <div className="relative">
          <input ref={input} id={id} data-autofocus type={reveal ? 'text' : 'password'} value={code} onChange={(e) => onCode(e.target.value)}
                 className={`input pr-11 tracking-widest ${error ? 'border-red-400 bg-red-50' : ''}`}
                 autoComplete="off" maxLength={64} placeholder="••••••••"
                 aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error ${id}-hint` : `${id}-hint`} />
          <button type="button" onClick={() => setReveal((v) => !v)}
                  className="absolute inset-y-0 right-0 grid w-11 place-items-center text-slate-400 hover:text-slate-700"
                  title={reveal ? 'ซ่อนรหัส' : 'แสดงรหัส'} aria-label={reveal ? 'ซ่อนรหัส' : 'แสดงรหัส'}>
            {reveal ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
        {error && <p id={`${id}-error`} role="alert" className="mt-1 text-xs text-red-600">{error}</p>}
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-slate-500">
          กรอกผิดหลายครั้งระบบจะล็อกชั่วคราว และบันทึกไว้ทุกครั้งว่าใครใช้
        </p>
      </div>
    </form>
  );
}
