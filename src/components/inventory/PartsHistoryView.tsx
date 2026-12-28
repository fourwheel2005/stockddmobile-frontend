import { Wrench } from 'lucide-react';
import { formatDateTime } from '@/lib/format';
import { PART_LABEL, hasEveryPart, partStatus, partsSummary, type PartTone } from '@/lib/partsHistory';
import type { PartsHistory } from '@/types/api';

const TEXT: Record<PartTone, string> = { ok: 'text-emerald-700', info: 'text-sky-700', warn: 'text-amber-700' };

/** ประวัติอะไหล่ครบทุกชิ้น (FIX-248) — ตอนสแกนที่ POS และหน้าช่าง */
export function PartsHistoryView({ parts }: { parts: PartsHistory | null | undefined }) {
  if (!parts || parts.supported.length === 0) return null;
  return (
    <div className="mt-2 space-y-1 break-words text-xs">
      <div className="flex items-center gap-1 font-semibold text-slate-700">
        <Wrench className="h-3.5 w-3.5" aria-hidden /> ประวัติอะไหล่และการซ่อม
      </div>
      {!hasEveryPart(parts) ? <div className={TEXT.warn}>ยังไม่ได้ตรวจอะไหล่</div> : (
        <>
          {parts.items.map((i) => (
            <div key={i.part}>
              <span className="text-slate-500">{PART_LABEL[i.part] ?? i.part}:</span>{' '}
              <span className={`font-medium ${TEXT[partStatus(i.status).tone]}`}>{partStatus(i.status).label}</span>
              {i.note && <span className="text-slate-600"> — {i.note}</span>}
            </div>
          ))}
          {parts.checkedAt && (
            <div className="text-slate-500">ตรวจเมื่อ {formatDateTime(parts.checkedAt)}{parts.checkedBy ? ` โดย ${parts.checkedBy}` : ''}</div>
          )}
        </>
      )}
    </div>
  );
}

/** บรรทัดสรุปในตารางเครื่อง */
export function PartsHistoryNote({ parts }: { parts: PartsHistory | null | undefined }) {
  const summary = partsSummary(parts);
  return summary && <div className={`mt-0.5 break-words text-[11px] ${TEXT[summary.tone]}`}>{summary.text}</div>;
}
