import { useId, useState, type FormEvent } from 'react';
import axios from 'axios';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import { moneyControlApi, type MoneyControl, type MoneyControlUpdate } from '@/api/moneyControl';
import { extractErrorMessage } from '@/api/client';
import { MONEY_CONTROL_KEY } from '@/hooks/useMoneyControl';
import { useAuthStore } from '@/stores/authStore';
import { Notice } from './fields';

type Switch = 'billCorrection' | 'otherCorrection' | 'planLock';

const SWITCHES: { key: Switch; title: string; text: string }[] = [
  {
    key: 'billCorrection', title: 'แก้บิล',
    text: 'เปิดแล้ว ADMIN แก้ยอดเงินในบิลที่ขายแล้วได้ด้วยรหัสร้าน · ถ้าปิด ปุ่มแก้ไขบิลหายไป แต่บิลที่แก้แล้วและประวัติยังอยู่',
  },
  {
    key: 'otherCorrection', title: 'แก้เงินมัดจำ งานซ่อม และรายการเก๊ะ',
    text: 'เปิดแล้ว ADMIN แก้ยอดที่พิมพ์ผิดในใบมัดจำ งานซ่อมที่รับเครื่องแล้ว และรายการเก๊ะที่พิมพ์เองได้ด้วยรหัสร้าน · ถ้าปิด แก้ไม่ได้ แต่รายการที่แก้แล้วยังอยู่',
  },
  {
    key: 'planLock', title: 'ล็อกแผนผ่อนที่ POS',
    text: 'เปิดแล้ว พนักงานเลือกได้เฉพาะแผนผ่อนที่ร้านตั้งไว้ของเครื่องนั้น พิมพ์ยอดเองได้เฉพาะ ADMIN · ถ้าปิด พนักงานพิมพ์ยอดเองได้เหมือนเดิม บิลที่ออกแล้วไม่เปลี่ยน',
  },
];

/** สวิตช์แก้ยอดเงิน (FIX-251) ในหน้าข้อมูลร้าน — เฉพาะ ADMIN · บันทึกแยกจากฟอร์มข้อมูลร้าน */
export function MoneyControlCard() {
  const isAdmin = useAuthStore((s) => s.hasRole('ADMIN'));
  const query = useQuery({ queryKey: MONEY_CONTROL_KEY, queryFn: moneyControlApi.get, enabled: isAdmin });
  if (query.data && isAdmin) return <MoneyControlForm saved={query.data} />;
  // 404 = backend รุ่นก่อน FIX-251 หน้าเหมือนเดิม
  if (!query.isError || (axios.isAxiosError(query.error) && query.error.response?.status === 404)) return null;
  return (
    <div className="mx-auto max-w-6xl px-5 pb-5 md:px-8 md:pb-8">
      <Notice role="alert" tone="bad">
        โหลดสวิตช์การแก้ยอดเงินไม่สำเร็จ: {extractErrorMessage(query.error)}
        <button type="button" className="ml-2 font-semibold underline" onClick={() => void query.refetch()}>ลองใหม่</button>
      </Notice>
    </div>
  );
}

function MoneyControlForm({ saved }: { saved: MoneyControl }) {
  const qc = useQueryClient();
  const accountId = useId();
  const [edits, setEdits] = useState<Partial<MoneyControlUpdate>>({});
  const draft = { ...saved, ...edits };
  const account = draft.planLockExempt ?? '';
  const changed = SWITCHES.some((s) => draft[s.key] !== saved[s.key]) || account.trim() !== (saved.planLockExempt ?? '');
  const save = useMutation({
    mutationFn: () => moneyControlApi.update({
      billCorrection: draft.billCorrection, otherCorrection: draft.otherCorrection, planLock: draft.planLock,
      planLockExempt: account.trim() || null, version: saved.version,
    }),
    onSuccess: (next) => {
      qc.setQueryData(MONEY_CONTROL_KEY, next);
      setEdits({});
      toast.success('บันทึกสวิตช์แล้ว');
    },
    onError: (e) => {
      toast.error(extractErrorMessage(e));
      void qc.invalidateQueries({ queryKey: MONEY_CONTROL_KEY });   // มีคนบันทึกก่อน → เอารุ่นล่าสุดมาเทียบ
    },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); if (changed && !save.isPending) save.mutate(); };

  return (
    <form onSubmit={submit} aria-label="การแก้ยอดเงิน" className="mx-auto max-w-6xl px-5 pb-5 md:px-8 md:pb-8">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-start gap-3">
          <div className="rounded-lg bg-brand-50 p-2 text-brand-700"><Banknote className="h-5 w-5" /></div>
          <div>
            <h2 className="font-semibold text-slate-900">การแก้ยอดเงิน</h2>
            <p className="text-xs text-slate-500">เห็นและตั้งได้เฉพาะ ADMIN · ทุกการแก้เก็บประวัติและขึ้นในสรุปปิดเก๊ะ</p>
          </div>
        </div>
        <div className="space-y-4">
          {SWITCHES.map((s) => (
            <label key={s.key} className="flex items-start gap-2 text-sm text-slate-700">
              <input type="checkbox" className="mt-1" checked={draft[s.key]}
                     onChange={(e) => { const on = e.target.checked; setEdits((x) => ({ ...x, [s.key]: on })); }} />
              <span>
                <span className="font-medium">{s.title}</span>
                <span className="block text-xs text-slate-500">{s.text}</span>
              </span>
            </label>
          ))}
          <div className="max-w-md sm:pl-6">
            <label htmlFor={accountId} className="block text-sm font-medium text-slate-700">บัญชีที่ระบบสินเชื่อใช้ออกบิล</label>
            <input id={accountId} className="input mt-1" value={account} autoComplete="off" spellCheck={false} maxLength={100}
                   placeholder="ชื่อผู้ใช้ในระบบนี้" aria-describedby={`${accountId}-hint`}
                   onChange={(e) => { const planLockExempt = e.target.value; setEdits((x) => ({ ...x, planLockExempt })); }} />
            <p id={`${accountId}-hint`} className="mt-1 text-xs text-slate-500">
              บัญชีนี้ไม่ถูกล็อกแผนผ่อน เพราะระบบสินเชื่อตรวจแผนมาแล้ว
            </p>
          </div>
          {draft.planLock && !account.trim() && (
            <Notice role="note">ยังไม่ได้ใส่บัญชีของระบบสินเชื่อ บิลที่ระบบสินเชื่อสั่งออกจะถูกล็อกแผนผ่อนเหมือนพนักงาน</Notice>
          )}
        </div>
        <div className="mt-4 flex justify-end">
          <button type="submit" className="btn-primary" disabled={!changed || save.isPending}>
            <Save className="h-4 w-4" />{save.isPending ? 'กำลังบันทึก...' : 'บันทึกสวิตช์'}
          </button>
        </div>
      </section>
    </form>
  );
}
