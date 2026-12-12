/**
 * รับค่างวดหน้าร้าน (FIX-244) — สูตรเดียวกับ backend `InstallmentAccount` (คิดเป็นสตางค์ กัน float)
 * backend ตรวจ/บันทึกจริงเสมอ · ที่นี่แค่คำนวณให้พนักงานเห็นก่อนกด
 */
import type { InstallmentAccount } from '@/types/api';
import { changeFromTender, toSatang } from '@/lib/pos/tender';

type Amounts = Pick<InstallmentAccount, 'monthly' | 'months' | 'paid' | 'remaining'>;

function parts(a: Amounts) {
  const monthly = toSatang(a.monthly ?? 0);
  const months = a.months ?? 0;
  const paid = toSatang(a.paid ?? 0);
  const financed = monthly * months;
  const full = monthly > 0 ? Math.min(months, Math.floor(paid / monthly)) : 0;
  return { monthly, months, paid, financed, full, remaining: Math.max(0, financed - paid) };
}

/** ยอดให้ครบ `count` งวดถัดไป (หักส่วนที่จ่ายไว้บางส่วน · ไม่เกินคงเหลือ) — บาท */
export function dueFor(a: Amounts, count: number): number {
  const p = parts(a);
  if (p.monthly <= 0 || count < 1) return 0;
  const partial = Math.max(0, p.paid - p.full * p.monthly);
  return Math.min(p.remaining, count * p.monthly - partial) / 100;
}

/** ข้อความงวดที่ยอดนี้ครอบคลุม — ตรงกับที่ backend เขียนลงบิล */
export function coverLabel(a: Amounts, amount: number): string {
  const p = parts(a);
  if (p.monthly <= 0) return '';
  const range = (from: number, to: number) => `งวดที่ ${from === to ? from : `${from}-${to}`}/${p.months}`;
  const from = p.full + 1;
  const after = p.paid + toSatang(amount);
  if (after >= p.financed) return `ปิดยอด ${range(from, p.months)}`;
  const fullAfter = Math.min(p.months, Math.floor(after / p.monthly));
  if (fullAfter < from) return `${range(from, from)} (บางส่วน)`;
  const partialAfter = after > fullAfter * p.monthly;
  return range(from, fullAfter) + (partialAfter ? ` + งวดที่ ${fullAfter + 1} บางส่วน` : '');
}

const baht = (v: number) => v.toLocaleString('th-TH', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** เหตุที่ยังออกบิลไม่ได้ · null = ผ่าน */
export function collectionProblem(input: {
  amount: number;
  account: InstallmentAccount | null;
  method: 'CASH' | 'TRANSFER';
  tenderedText: string;
}): string | null {
  const { amount, account, method, tenderedText } = input;
  if (!(amount > 0)) return 'กรอกยอดค่างวดที่รับ';
  if (account && account.computable) {
    if (account.closed) return 'สัญญานี้จ่ายครบแล้ว';
    const remaining = account.remaining ?? 0;
    if (toSatang(amount) > toSatang(remaining)) {
      return `ยอดค่างวดเกินยอดคงเหลือของสัญญา (${baht(remaining)}) — ถ้าลูกค้าให้เงินมาเกิน ให้ใส่ในช่อง "รับเงินมา" ระบบจะคิดเงินทอนให้`;
    }
  }
  if (method === 'CASH') {
    const change = changeFromTender(tenderedText, amount);
    if (change != null && change < 0) return `รับเงินมาไม่พอ ขาดอีก ${baht(-change)} บาท`;
  }
  return null;
}
