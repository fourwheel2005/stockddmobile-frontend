import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { ArrowDownToLine, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { extractErrorMessage } from '@/api/client';
import { inventoryApi } from '@/api/inventory';
import { PartsHistoryFields } from '@/components/inventory/PartsHistoryFields';
import { useModalChrome } from '@/hooks/useModalChrome';
import { useStoreProfile } from '@/hooks/useStoreProfile';
import { partsFormFrom, partsProblem, partsRequest } from '@/lib/partsHistory';
import type { SerializedItemResponse } from '@/types/api';

/** ตรวจประวัติอะไหล่ก่อนเข้าสต็อก (FIX-248) — เครื่องเทิร์นรอลงสต็อก / กลับจากซ่อม / รับคืนจากลูกค้า */
export function BackToStockModal({ item, onClose, onDone }: {
  item: SerializedItemResponse;
  onClose: () => void;
  onDone: () => void;
}) {
  useModalChrome(onClose);
  const supported = item.parts?.supported ?? [];
  const required = useStoreProfile().data?.partsRequired ?? false;
  const [parts, setParts] = useState(() => partsFormFrom(item.parts));
  const problem = partsProblem(parts, supported, required);

  const save = useMutation({
    mutationFn: () => inventoryApi.backToStock(item.id, partsRequest(parts, supported)),
    onSuccess: () => {
      toast.success(`รับเข้าสต็อกแล้ว — ${item.productName ?? 'เครื่อง'} พร้อมขาย`);
      onDone();
      onClose();
    },
    onError: (e) => toast.error(extractErrorMessage(e)),
  });
  const submit = (e: FormEvent) => { e.preventDefault(); if (!problem) save.mutate(); };

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-black/50 p-4">
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-label="ตรวจอะไหล่ก่อนเข้าสต็อก"
            className="w-full max-w-2xl rounded-lg bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b px-5 py-3">
          <div>
            <h3 className="font-semibold">ตรวจอะไหล่ก่อนเข้าสต็อก</h3>
            <p className="text-xs text-slate-500">{item.productName}{item.stockCode ? ` · ${item.stockCode}` : ''}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="ปิด" className="rounded p-2 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </div>
        <div className="space-y-3 p-5">
          {(item.parts?.items.length ?? 0) > 0 && (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
              ค่าด้านล่างเป็นของรอบก่อน ตรวจในเครื่องอีกครั้งแล้วแก้ให้ตรงก่อนบันทึก
            </p>
          )}
          <PartsHistoryFields value={parts} onChange={setParts} saved={item.parts}
                              rule={{ supported, required, loading: false, failed: false, retry: () => undefined }} />
          {problem && <p role="status" className="text-sm text-red-600">{problem}</p>}
        </div>
        <div className="flex justify-end gap-2 border-t px-5 py-3">
          <button type="button" className="btn-secondary" onClick={onClose}>ยกเลิก</button>
          <button type="submit" className="btn-primary" disabled={!!problem || save.isPending}>
            <ArrowDownToLine className="h-4 w-4" /> {save.isPending ? 'กำลังบันทึก...' : 'รับเข้าสต็อก'}
          </button>
        </div>
      </form>
    </div>
  );
}
