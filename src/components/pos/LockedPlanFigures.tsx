import { Lock } from 'lucide-react';
import { formatTHB } from '@/lib/format';
import type { PlanFigures } from '@/lib/pos/planLock';

/** ยอดผ่อนแบบอ่านอย่างเดียว เมื่อร้านล็อกแผน (FIX-251, S8) */
export function LockedPlanFigures({ figures, chosen }: { figures: PlanFigures; chosen: boolean }) {
  const rows: [string, string][] = [
    ['เงินดาวน์', formatTHB(figures.down)], ['จำนวนงวด', `${figures.months} งวด`],
    ['ค่างวดต่อเดือน', formatTHB(figures.monthly)], ['รวมที่ต้องผ่อน', formatTHB(figures.monthly * figures.months)],
  ];
  return (
    <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-slate-500">{label}</dt>
            <dd className="text-base font-semibold tabular-nums text-slate-800">{chosen ? value : '-'}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-xs text-slate-600">
        <Lock className="inline h-3.5 w-3.5 align-[-2px]" aria-hidden /> {chosen ? '' : 'ยังไม่ได้เลือกแผน · '}ยอดเป็นไปตามแผนที่ร้านตั้ง ถ้าลูกค้าขอยอดอื่นต้องให้ ADMIN ทำรายการให้
      </p>
    </div>
  );
}
