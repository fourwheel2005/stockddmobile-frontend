import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { FilePen, X } from 'lucide-react';
import { useModalChrome } from '@/hooks/useModalChrome';

export type DialogStep = 'FORM' | 'REVIEW' | 'CODE' | 'DONE';

const STEPS: { step: DialogStep; label: string }[] = [
  { step: 'FORM', label: 'แก้ตัวเลข' },
  { step: 'REVIEW', label: 'ดูก่อน–หลัง' },
  { step: 'CODE', label: 'ใส่รหัสร้าน' },
];
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])';

interface Props {
  title: string;
  step: DialogStep;
  /** กำลังส่งคำขอ — ห้ามปิดจนกว่าจะรู้ผล */
  busy: boolean;
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
}

/**
 * กรอบหน้าต่างแก้ยอดเงิน (FIX-251) ใช้ร่วมกันทุกแบบ: แก้ตัวเลข → ดูก่อน–หลัง → รหัสร้าน
 * - Tab วนอยู่ในหน้าต่าง · Esc ปิด · ปิดแล้วโฟกัสกลับไปที่ปุ่มที่เปิด
 * - กดนอกกรอบไม่ปิด เพราะตัวเลขที่พิมพ์ไว้จะหาย
 */
export function CorrectionDialog({ title, step, busy, onClose, footer, children }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement as HTMLElement | null));

  // useModalChrome จำฟังก์ชันตอนเปิดครั้งเดียว — ต้องอ่านค่า busy ล่าสุดผ่าน ref
  const latest = useRef(onClose);
  latest.current = busy ? () => undefined : onClose;
  const close = useCallback(() => latest.current(), []);
  useModalChrome(close);

  useEffect(() => () => { if (opener?.isConnected) opener.focus(); }, [opener]);

  // เปลี่ยนขั้น = เริ่มอ่านจากหัวข้อของขั้นนั้น (ขั้นรหัสไปที่ช่องรหัสเลย)
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
    (body.current?.querySelector<HTMLElement>('[data-autofocus]') ?? heading.current)?.focus();
  }, [step]);

  // ปุ่มที่เพิ่งกดถูกปิดระหว่างส่ง เบราว์เซอร์จะทิ้งโฟกัสไปนอกหน้าต่าง → พักไว้ที่หัวข้อ
  useEffect(() => {
    const at = document.activeElement;
    if (busy && (!at || !box.current?.contains(at) || at.matches(':disabled'))) heading.current?.focus();
  }, [busy]);

  const keepInside = (e: KeyboardEvent) => {
    if (e.key !== 'Tab' || !box.current) return;
    const all = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const [first, last] = [all[0], all[all.length - 1]];
    const at = document.activeElement;
    if (e.shiftKey ? at === first || at === heading.current : at === last) {
      e.preventDefault();
      (e.shiftKey ? last : first)?.focus();
    }
  };

  return (
    <div className="!m-0 fixed inset-0 z-50 flex items-start justify-center bg-slate-900/70 p-2 pt-[3vh] backdrop-blur-sm animate-modal-fade-in sm:p-4 sm:pt-[5vh]">
      <div ref={box} role="dialog" aria-modal="true" aria-label={title} onKeyDown={keepInside}
           className="flex max-h-[94vh] w-full max-w-2xl flex-col rounded-xl bg-white shadow-2xl animate-modal-zoom-in sm:max-h-[90vh]">
        <div className="shrink-0 border-b px-4 py-3 sm:px-5">
          <div className="flex items-start justify-between gap-2">
            <h2 ref={heading} tabIndex={-1} className="flex min-w-0 items-center gap-2 font-semibold outline-none">
              <FilePen className="h-5 w-5 shrink-0 text-brand-600" />
              <span className="min-w-0 break-words">{title}</span>
            </h2>
            <button type="button" onClick={close} disabled={busy} aria-label="ปิด" title="ปิด (Esc)"
                    className="shrink-0 rounded p-1.5 hover:bg-slate-100 disabled:opacity-40">
              <X className="h-4 w-4" />
            </button>
          </div>
          {step !== 'DONE' && (
            <ol className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {STEPS.map((s, i) => (
                <li key={s.step} aria-current={s.step === step ? 'step' : undefined}
                    className={s.step === step ? 'font-semibold text-brand-700' : 'text-slate-400'}>
                  {i + 1}. {s.label}
                </li>
              ))}
            </ol>
          )}
        </div>
        <div ref={body} className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">{children}</div>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 rounded-b-xl border-t bg-slate-50/50 px-4 py-3 sm:px-5">
          {footer}
        </div>
      </div>
    </div>
  );
}
