import { formatTHB, formatDateTime } from '@/lib/format';
import type { RepairTicket } from '@/types/api';
import { PAY_LABEL } from '@/lib/escpos/repairEscpos';
import { repairWarrantyText } from '@/lib/repairWarranty';

interface Props { ticket: RepairTicket; shopName?: string; mode?: 'INTAKE' | 'RECEIPT'; }

/**
 * ใบซ่อม (print-friendly, browser fallback).
 *  - INTAKE  = ใบรับซ่อม (ตอนรับเครื่อง)
 *  - RECEIPT = ใบเสร็จค่าซ่อม (ตอนรับคืน)
 * Triggers via window.print(); ใช้ class `receipt-print` โชว์เฉพาะตอนพิมพ์.
 */
export function RepairBillPrintView({ ticket, shopName = 'Stockdd Mobile', mode = 'INTAKE' }: Props) {
  const isReceipt = mode === 'RECEIPT';
  return (
    <div className="receipt-print">
      <div className="text-center">
        <h1 className="text-xl font-bold">{shopName}</h1>
        <p className="text-xs text-slate-600">{isReceipt ? 'ใบเสร็จรับเงิน (ค่าซ่อม)' : 'ใบรับซ่อม / Repair Ticket'}</p>
      </div>

      <hr className="my-3 border-dashed border-slate-400" />

      <div className="text-sm">
        <div className="flex justify-between"><span>เลขที่ใบรับซ่อม:</span><strong>{ticket.ticketNo}</strong></div>
        <div className="flex justify-between"><span>วันที่รับเครื่อง:</span><span>{formatDateTime(ticket.receivedAt)}</span></div>
        <div className="flex justify-between"><span>ผู้รับเครื่อง:</span><span>{ticket.receivedBy}</span></div>
      </div>

      <hr className="my-3 border-dashed border-slate-400" />

      <div className="space-y-1 text-sm">
        <div className="flex justify-between"><span>ลูกค้า:</span><strong>{ticket.customerName}</strong></div>
        {ticket.customerPhone && (
          <div className="flex justify-between"><span>เบอร์โทร:</span><span>{ticket.customerPhone}</span></div>
        )}
      </div>

      <hr className="my-3 border-dashed border-slate-400" />

      <div className="space-y-1 text-sm">
        <div className="flex justify-between">
          <span>เครื่อง:</span>
          <span>{[ticket.deviceBrand, ticket.deviceModel, ticket.deviceColor].filter(Boolean).join(' ')}</span>
        </div>
        {ticket.imei && <div className="flex justify-between"><span>IMEI:</span><span>{ticket.imei}</span></div>}
        {ticket.serialNumber && <div className="flex justify-between"><span>Serial:</span><span>{ticket.serialNumber}</span></div>}
        {ticket.screenCode && (
          <div className="flex justify-between"><span>รหัสหน้าจอ:</span><span className="font-mono">{ticket.screenCode}</span></div>
        )}
        <div className="mt-1">
          <div className="text-slate-600">อาการที่แจ้ง:</div>
          <div className="whitespace-pre-wrap">{ticket.reportedSymptom}</div>
        </div>
      </div>

      <hr className="my-3 border-dashed border-slate-400" />

      <div className="space-y-1 text-sm">
        {ticket.estimatedCost != null && (
          <div className="flex justify-between"><span>ค่าซ่อมประเมิน:</span><span>{formatTHB(ticket.estimatedCost)}</span></div>
        )}
        <div className="flex justify-between"><span>มัดจำ:</span><span>{formatTHB(ticket.depositAmount)}</span></div>
        {ticket.repairCost > 0 && (
          <>
            <div className="flex justify-between"><span>ค่าซ่อมจริง:</span><span>{formatTHB(ticket.repairCost)}</span></div>
            <div className="flex justify-between border-t border-slate-400 pt-1 text-base">
              <strong>{isReceipt ? 'ชำระเพิ่ม:' : 'ยอดค้างชำระ:'}</strong>
              <strong>{formatTHB(ticket.balanceDue)}</strong>
            </div>
          </>
        )}
        {isReceipt && ticket.paymentMethod && (
          <div className="flex justify-between"><span>วิธีชำระ:</span><span>{PAY_LABEL[ticket.paymentMethod] ?? ticket.paymentMethod}</span></div>
        )}
        {repairWarrantyText(ticket) && (
          <div className="flex justify-between"><span>การรับประกัน:</span><span>{repairWarrantyText(ticket)}</span></div>
        )}
      </div>

      <hr className="my-3 border-dashed border-slate-400" />

      {isReceipt ? (
        <p className="text-center text-sm font-semibold">*** ชำระเงินแล้ว ***</p>
      ) : (
        <p className="text-center text-xs text-slate-600">
          กรุณาเก็บใบรับซ่อมนี้ไว้เป็นหลักฐาน<br />
          และนำมาแสดงเมื่อมารับเครื่องคืน
        </p>
      )}
    </div>
  );
}
