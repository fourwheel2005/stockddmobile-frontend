import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer } from 'lucide-react';
import { ReceiptPrintView } from '@/components/ReceiptPrintView';
import { usePrinter } from '@/hooks/usePrinter';
import { currentBill } from '@/lib/pos/currentBill';
import { printAndConfirmReceipt } from '@/lib/printer/browserPrintConfirmation';
import type { SalesOrderResponse } from '@/types/api';

/** พิมพ์ใบเสร็จของบิลที่เพิ่งแก้ — เป็นยอดใหม่และมี "แก้ไขครั้งที่ n" (ไม่เปิดลิ้นชัก) */
export function ReprintReceiptButton({ order }: { order: SalesOrderResponse }) {
  const printer = usePrinter();
  const [page, setPage] = useState<{ order: SalesOrderResponse; duplicate: boolean } | null>(null);

  const print = () => printer.printReceipt(order.id, {
    openDrawer: false,
    browserPrint: async ({ duplicate, correctionCount }) => {
      setPage({ order: await currentBill(order, correctionCount), duplicate });
      await new Promise((resolve) => setTimeout(resolve, 150));
      printAndConfirmReceipt();
    },
  }).catch(() => undefined);   // usePrinter แสดง error แล้ว

  return (
    <>
      <button type="button" className="btn-secondary px-3 py-1.5" disabled={printer.printing} onClick={() => void print()}>
        <Printer className="h-4 w-4" /> {printer.printing ? 'กำลังพิมพ์…' : 'พิมพ์ใบเสร็จใหม่'}
      </button>
      {/* อยู่นอกหน้าต่าง — ตอนพิมพ์ใบเสร็จวางชิดมุมกระดาษ ไม่ถูกกรอบหน้าต่างตัด */}
      {page && createPortal(<ReceiptPrintView order={page.order} duplicate={page.duplicate} />, document.body)}
    </>
  );
}
