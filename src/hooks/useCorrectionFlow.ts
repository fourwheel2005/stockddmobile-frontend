import { useRef, useState } from 'react';
import type { ConfirmMark, CorrectionState } from '@/api/corrections';
import { extractErrorMessage } from '@/api/client';
import { commandKey, confirmFailure, type CommandKey } from '@/lib/corrections/confirm';

export type FlowStep = 'FORM' | 'REVIEW' | 'CODE' | 'DONE';

interface Options<E, P extends { check: string | null }, R> {
  preview: (edit: E) => Promise<P>;
  confirm: (edit: E, mark: ConfirmMark, securityCode: string) => Promise<R>;
  /** คำตอบที่ไม่ใช่ error แต่ระบบไม่ให้แก้ (บิล: state = REFUSED) */
  outcome?: (result: R) => { state: CorrectionState; message: string | null };
  onDone: (result: R) => void;
  /** ถูกปฏิเสธ หรือไม่รู้ผล → ตัวเลขที่หน้าจอถืออยู่อาจเก่าแล้ว */
  onStale: () => void;
}

/**
 * ลำดับ แก้ตัวเลข → ดูก่อน–หลัง → รหัสร้าน ใช้ร่วมกันทุกแบบ (FIX-251)
 *
 * รหัสคำสั่ง (requestKey): ตัวเลขเดิม ผลเดิม หมายเหตุเดิม = รหัสเดิม → เน็ตหลุดแล้วกดซ้ำ ระบบแก้ครั้งเดียว
 * ถูกปฏิเสธ = ทิ้งรหัส กลับไปแก้ตัวเลข และต้องดูผลใหม่ก่อนยืนยัน (S4)
 */
export function useCorrectionFlow<E, P extends { check: string | null }, R>({
  preview, confirm, outcome, onDone, onStale,
}: Options<E, P, R>) {
  const [step, setStep] = useState<FlowStep>('FORM');
  const [review, setReview] = useState<{ edit: E; preview: P } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [unknown, setUnknown] = useState<string | null>(null);
  const [result, setResult] = useState<R | null>(null);
  const command = useRef<CommandKey | null>(null);

  /** ขอดูผล · `accept` = ผลนี้ไปขั้นถัดไปได้ไหม (เงินต้องพอดี) */
  const ask = async (edit: E, accept: (p: P) => boolean = () => true) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const p = await preview(edit);
      if (!accept(p)) return;
      setReview({ edit, preview: p });
      setCodeError(null);
      setUnknown(null);
      setStep('REVIEW');
    } catch (e) {
      setProblem(extractErrorMessage(e));
      onStale();
    } finally {
      setBusy(false);
    }
  };

  const refused = (message: string) => {
    command.current = null;
    setReview(null);
    setUnknown(null);
    setProblem(message);
    setStep('FORM');
    onStale();
  };

  const send = async (securityCode: string, note: string) => {
    if (busy || !review?.preview.check) return;
    const { edit } = review;
    const { check } = review.preview;
    const written = note.trim() || null;
    command.current = commandKey(command.current, { edit, check, note: written });
    setBusy(true);
    setCodeError(null);
    try {
      const r = await confirm(edit, { requestKey: command.current.key, check, note: written }, securityCode);
      const o = outcome?.(r);
      if (o?.state === 'REFUSED') {
        refused(o.message ?? 'แก้ไม่ได้ ตัวเลขเดิมยังอยู่ครบ');
        return;
      }
      setUnknown(null);
      setResult(r);
      setStep('DONE');
      onDone(r);
    } catch (e) {
      const message = extractErrorMessage(e);
      const failure = confirmFailure(e);
      if (failure === 'REFUSED') refused(message);
      else if (failure === 'CODE') setCodeError(message);
      else {
        setUnknown(message);
        onStale();
      }
    } finally {
      setBusy(false);
    }
  };

  const back = () => {
    if (step === 'CODE') setStep('REVIEW');
    if (step === 'REVIEW') setStep('FORM');
  };

  return {
    step, preview: review?.preview ?? null, busy, problem, codeError, unknown, result,
    ask, send, back, toCode: () => setStep('CODE'), clearProblem: () => setProblem(null),
  };
}
