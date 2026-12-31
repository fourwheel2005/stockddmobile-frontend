import { formatTHB, formatDateTime } from '@/lib/format';
import { hasRealImei } from '@/lib/escpos/ddmobileReceipt';
import { LINE_QR_IMAGE_URL } from '@/assets/lineQr';
import type { PaymentMethod, SalesOrderResponse, ShippingPartner } from '@/types/api';
import { ArrowLeftRight, Banknote, Check, CreditCard, Package, QrCode } from 'lucide-react';

const PAYMENT_TH: Record<PaymentMethod, string> = {
  CASH: 'เงินสด',
  CARD: 'บัตรเครดิต/เดบิต',
  TRANSFER: 'โอนเงิน / QR',
  QR: 'QR / พร้อมเพย์',
  INSTALLMENT: 'ผ่อนชำระรายเดือน',
  MIXED: 'ผสม (สด+โอน/บัตร/QR)',
};

const PARTNER_TH: Record<ShippingPartner, string> = {
  ICE: 'น้ำแข็ง',
  YUEM_MAI: 'ยืมมั้ย',
  PEE_KEAW: 'พี่เขียว',
  GREATER: 'กรีทเตอร์',
  RED_HEAT: 'เรด ฮีท',
  AMP_MOBILE: 'แอมป์ โมบาย',
  PICKUP: 'ลูกค้ารับเอง',
  OTHER: 'อื่นๆ',
};

interface Props {
  order: SalesOrderResponse;
  shopName?: string;
  duplicate?: boolean;
}

/**
 * Print-friendly receipt. Triggers via window.print().
 * Hidden in normal view (display:none) — only visible in print media via CSS.
 */
export function ReceiptPrintView({ order, shopName = 'Stockdd Mobile', duplicate = false }: Props) {
  return (
    <div className="receipt-print">
      <div className="text-center">
        <h1 className="text-xl font-bold">{shopName}</h1>
        <p className="text-xs text-slate-600">ใบเสร็จรับเงิน / Receipt</p>
        {duplicate && <p className="text-sm font-bold">สำเนา / DUPLICATE</p>}
        {(order.correctionCount ?? 0) > 0 && <p className="text-sm font-bold">แก้ไขครั้งที่ {order.correctionCount}</p>}
      </div>

      <hr className="my-3 border-dashed border-slate-400" />

      <div className="text-sm">
        <div className="flex justify-between"><span>เลขที่บิล:</span><strong>{order.billNo}</strong></div>
        <div className="flex justify-between"><span>วันที่:</span><span>{formatDateTime(order.closedAt ?? order.createdAt)}</span></div>
        <div className="flex justify-between"><span>ผู้รับเงิน:</span><span>{order.cashierName || order.createdBy}</span></div>
        {order.customerName && (
          <div className="flex justify-between"><span>ลูกค้า:</span><span>{order.customerName}</span></div>
        )}
        {order.customerPhone && (
          <div className="flex justify-between"><span>เบอร์โทร:</span><span>{order.customerPhone}</span></div>
        )}
        {order.orderChannel === 'ONLINE' && (
          <div className="flex justify-between"><span>ช่องทาง:</span><span>ออนไลน์</span></div>
        )}
      </div>

      <hr className="my-3 border-dashed border-slate-400" />

      {/* ผ่อน → ไม่โชว์ราคาเครื่องเต็ม (ลูกค้าเห็นยอดดาวน์+อุปกรณ์เสริมที่จ่ายวันนี้ + ค่างวด) — FIX-070/FIX-090 */}
      {(() => {
      const hidePrice = order.paymentMethod === 'INSTALLMENT';
      // อุปกรณ์เสริมจ่ายสดวันนี้ในบิลผ่อน (FIX-122): flag จริงจากตอนคิดเงินก่อน · บิลเก่า (null) เดาแบบเดิม
      const isPayToday = (it: (typeof order.items)[number]) =>
        it.payToday ?? (!hasRealImei(it.imei) && !it.serialNumber);
      // FIX-209: บิลใหม่ใช้ยอดอุปกรณ์ที่บันทึกไว้ + ส่วนลดหักจากยอดจ่ายวันนี้ · บิลเก่าส่วนลด = 0
      const addOn = hidePrice
        ? (order.addOnTodayAmount
          ?? order.items.filter(isPayToday).reduce((s, it) => s + (it.lineTotal ?? 0), 0))
        : 0;
      const todayDiscount = hidePrice ? (order.todayDiscountAmount ?? 0) : 0;
      // FIX-226: งวดแรกที่จ่ายพร้อมดาวน์ — รวมในยอดที่ชำระวันนี้ (ไม่ใช่ยอดผ่อนคงเหลือ)
      const firstInst = hidePrice ? (order.firstInstallmentAmount ?? 0) : 0;
      const salePayToday = Math.max(0, (order.downPaymentAmount ?? 0) + addOn - todayDiscount);
      const payToday = salePayToday + firstInst;
      return (
      <>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-300">
            <th className="py-1 text-left">รายการ</th>
            {!hidePrice && <th className="py-1 text-right">จำนวน</th>}
            {!hidePrice && <th className="py-1 text-right">ราคา</th>}
            {!hidePrice && <th className="py-1 text-right">รวม</th>}
          </tr>
        </thead>
        <tbody>
          {order.items.map((it) => {
            const spec = [it.color, it.storage, it.condition].filter(Boolean).join(' · ');
            return (
            <tr key={it.id} className="border-b border-slate-200">
              <td className="py-1.5">
                <div>{it.productName}</div>
                {spec && <div className="text-xs text-slate-600">{spec}</div>}
                {it.promotionName && <div className="text-xs text-slate-600">โปร: {it.promotionName}</div>}
                {hasRealImei(it.imei)
                  ? <div className="text-xs text-slate-600">IMEI: {it.imei}</div>
                  : it.serialNumber
                    ? <div className="text-xs text-slate-600">SN: {it.serialNumber}</div>
                    : <div className="text-xs text-slate-600">{it.sku}</div>}
                {/* บิลผ่อน: อุปกรณ์เสริมจ่ายสดวันนี้ → โชว์ราคา (เครื่องที่ผ่อนไม่โชว์) FIX-090/122 */}
                {hidePrice && isPayToday(it) && (it.lineTotal ?? 0) > 0 && (
                  <div className="text-xs text-emerald-700">
                    จ่ายวันนี้: {it.quantity} × {formatTHB(it.sellPrice)} = {formatTHB(it.lineTotal)}
                  </div>
                )}
              </td>
              {!hidePrice && <td className="py-1.5 text-right">{it.quantity}</td>}
              {!hidePrice && <td className="py-1.5 text-right">{formatTHB(it.sellPrice)}</td>}
              {!hidePrice && <td className="py-1.5 text-right">{formatTHB(it.lineTotal)}</td>}
            </tr>
          ); })}
          {order.items.length === 0 && (
            /* บิลรับค่างวด (FIX-085) — ไม่มีสินค้าจากสต็อก */
            <tr className="border-b border-slate-200">
              <td className="py-1.5"><div>{order.note || 'รับชำระค่างวด'}</div></td>
              {!hidePrice && <td className="py-1.5 text-right">1</td>}
              {!hidePrice && <td className="py-1.5 text-right">{formatTHB(order.grandTotal)}</td>}
              {!hidePrice && <td className="py-1.5 text-right">{formatTHB(order.grandTotal)}</td>}
            </tr>
          )}
        </tbody>
      </table>

      <hr className="my-3 border-dashed border-slate-400" />

      <div className="space-y-1 text-sm">
        {!hidePrice && (
          <>
            <div className="flex justify-between"><span>ยอดรวม:</span><span>{formatTHB(order.subtotal)}</span></div>
            {order.discountAmount > 0 && (
              <div className="flex justify-between"><span>ส่วนลด:</span><span>- {formatTHB(order.discountAmount)}</span></div>
            )}
            {order.vatAmount > 0 && (
              <div className="flex justify-between"><span>ภาษีมูลค่าเพิ่ม:</span><span>{formatTHB(order.vatAmount)}</span></div>
            )}
            {order.shippingFee > 0 && (
              <div className="flex justify-between">
                <span>ค่าจัดส่ง{order.shippingPartner ? ` (${PARTNER_TH[order.shippingPartner]})` : ''}:</span>
                <span>{formatTHB(order.shippingFee)}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-slate-400 pt-1 text-base">
              <strong>ยอดสุทธิ:</strong>
              <strong>{formatTHB(order.grandTotal)}</strong>
            </div>
          </>
        )}
        {hidePrice && (todayDiscount > 0 || firstInst > 0) && (order.tradeInValue ?? 0) <= 0 && (
          <>
            <div className="flex justify-between"><span>เงินดาวน์:</span><span>{formatTHB(order.downPaymentAmount ?? 0)}</span></div>
            {firstInst > 0 && <div className="flex justify-between"><span>ค่างวด งวดที่ 1:</span><span>{formatTHB(firstInst)}</span></div>}
            {addOn > 0 && <div className="flex justify-between"><span>อุปกรณ์จ่ายวันนี้:</span><span>{formatTHB(addOn)}</span></div>}
            {todayDiscount > 0 && <div className="flex justify-between"><span>ส่วนลด:</span><span>- {formatTHB(todayDiscount)}</span></div>}
          </>
        )}
        {hidePrice && (
          // บิลไม่เทิร์นคงยอดเดิม; บิลเทิร์นแสดงส่วนต่างใน block ถัดไป — FIX-183
          <div className="flex justify-between border-t border-slate-400 pt-1 text-base">
            <strong>{(order.tradeInValue ?? 0) > 0 ? 'ยอดวันนี้ก่อนหักเทิร์น:' : 'ยอดที่ต้องชำระวันนี้:'}</strong>
            <strong>{formatTHB(payToday)}</strong>
          </div>
        )}
        {(order.tradeInValue ?? 0) > 0 && (() => {
          const settlement = order.tradeInSettlementAmount
            ?? (hidePrice ? payToday : order.grandTotal);
          const difference = order.tradeInDifferenceAmount
            ?? settlement - (order.tradeInValue ?? 0);
          return (
            <div className="my-2 space-y-1 border-y border-dashed border-violet-300 py-2">
              {hidePrice && <div className="flex justify-between"><span>เงินดาวน์:</span><span>{formatTHB(order.downPaymentAmount ?? 0)}</span></div>}
              {hidePrice && firstInst > 0 && <div className="flex justify-between"><span>ค่างวด งวดที่ 1:</span><span>{formatTHB(firstInst)}</span></div>}
              {hidePrice && addOn > 0 && <div className="flex justify-between"><span>อุปกรณ์จ่ายวันนี้:</span><span>{formatTHB(addOn)}</span></div>}
              {hidePrice && todayDiscount > 0 && <div className="flex justify-between"><span>ส่วนลด:</span><span>- {formatTHB(todayDiscount)}</span></div>}
              <div className="flex justify-between text-violet-700"><span>มูลค่ารับซื้อเครื่องเก่า:</span><span>- {formatTHB(order.tradeInValue ?? 0)}</span></div>
              <div className="flex justify-between font-bold">
                <span>{difference >= 0 ? 'ส่วนต่างลูกค้าจ่ายให้ร้าน:' : 'ส่วนต่างร้านจ่ายให้ลูกค้า:'}</span>
                <span>{formatTHB(Math.abs(difference))}</span>
              </div>
              {order.tradeInDifferenceMethod && (
                <div className="flex justify-between"><span>วิธีรับ/จ่ายส่วนต่าง:</span><span>{PAYMENT_TH[order.tradeInDifferenceMethod]}</span></div>
              )}
            </div>
          );
        })()}
        {/* FIX-214: มัดจำ/จองที่ลูกค้าจ่ายไว้ก่อน · FIX-230: เครดิตเปลี่ยนเครื่องจากบิลเดิม */}
        {((order.depositAppliedAmount ?? 0) > 0 || (order.exchangeCreditAmount ?? 0) > 0) && (() => {
          const before = (order.tradeInValue ?? 0) > 0
            ? (order.tradeInDifferenceAmount ?? ((hidePrice ? payToday : order.grandTotal) - (order.tradeInValue ?? 0)))
            : (hidePrice ? payToday : order.grandTotal);
          return (
            <div className="my-2 space-y-1 border-y border-dashed border-sky-300 py-2">
              {(order.depositAppliedAmount ?? 0) > 0 && (
                <div className="flex justify-between text-sky-700">
                  <span>หักมัดจำ{order.depositNo ? ` (${order.depositNo})` : ''}:</span>
                  <span>- {formatTHB(order.depositAppliedAmount ?? 0)}</span>
                </div>
              )}
              {(order.exchangeCreditAmount ?? 0) > 0 && (
                <div className="flex justify-between text-sky-700">
                  <span>เครดิตเปลี่ยนเครื่อง{order.exchangeFromBillNo ? ` (${order.exchangeFromBillNo})` : ''}:</span>
                  <span>- {formatTHB(order.exchangeCreditAmount ?? 0)}</span>
                </div>
              )}
              <div className="flex justify-between text-base font-bold">
                <span>ชำระวันนี้:</span>
                <span>{formatTHB(Math.max(0, before - (order.depositAppliedAmount ?? 0) - (order.exchangeCreditAmount ?? 0)))}</span>
              </div>
            </div>
          );
        })()}
        <div className="flex justify-between">
          <span>วิธีชำระ:</span>
          <span>{order.paymentMethod ? PAYMENT_TH[order.paymentMethod] : '-'}</span>
        </div>
        {order.tenderedAmount != null && (
          <>
            <div className="flex justify-between">
              <span>รับเงิน:</span>
              <span>{formatTHB(order.tenderedAmount)}</span>
            </div>
            <div className="flex justify-between font-semibold">
              <span>เงินทอน:</span>
              <span>{formatTHB(order.changeAmount ?? 0)}</span>
            </div>
          </>
        )}
        {/* แยกช่องทางของยอดรับวันนี้ (FIX-097) · บิลที่ไม่ผ่อนแยกเฉพาะที่ถูกแก้ (FIX-251) */}
        {((order.paymentMethod === 'INSTALLMENT' && order.installmentMonths) || (order.correctionCount ?? 0) > 0) && ([
          ['เงินสด', order.cashAmount, Banknote], ['เงินโอน', order.transferAmount, ArrowLeftRight],
          ['บัตร', order.cardAmount, CreditCard], ['QR', order.qrAmount, QrCode],
        ] as const).map(([label, amount, Icon]) => (amount ?? 0) > 0 && (
          <div key={label} className="flex justify-between text-slate-500">
            <span className="pl-3"><Icon className="inline h-4 w-4 align-[-2px]" /> {label}:</span>
            <span>{formatTHB(amount)}</span>
          </div>
        ))}
        {order.paymentMethod === 'INSTALLMENT' && order.installmentMonths && (
          <>
            <div className="flex justify-between">
              <span>ผ่อน {order.installmentMonths} เดือน:</span>
              <span>
                {formatTHB(
                  // ค่างวดที่พนักงานกำหนด (รวมดอกเบี้ย) ถ้ามี · ไม่งั้น fallback (ยอด−ดาวน์−อุปกรณ์เสริม)/งวด (FIX-090)
                  order.installmentMonthlyAmount != null && order.installmentMonthlyAmount > 0
                    ? order.installmentMonthlyAmount
                    : Math.max(0, (order.grandTotal ?? 0) - salePayToday) /
                        Math.max(1, order.installmentMonths)
                )} / เดือน
              </span>
            </div>
            {firstInst > 0 && (
              <div className="flex justify-between text-slate-600">
                <span>จ่ายงวดที่ 1 แล้ว (ในบิลนี้):</span>
                <span>เหลือ {Math.max(0, order.installmentMonths - 1)} งวด</span>
              </div>
            )}
          </>
        )}
        {(order.shippingTrackingNo || order.shippingAddress) && (
          <div className="mt-2 border-t border-dashed border-slate-300 pt-2 text-xs">
            <div className="font-semibold"><Package className="inline h-4 w-4 align-[-2px]" /> ข้อมูลจัดส่ง</div>
            {order.shippingTrackingNo && (
              <div>เลขพัสดุ: {order.shippingTrackingNo}</div>
            )}
            {order.shippingAddress && (
              <div className="whitespace-pre-line">{order.shippingAddress}</div>
            )}
          </div>
        )}
      </div>
      </>
      ); })()}

      <hr className="my-3 border-dashed border-slate-400" />

      <p className="text-center text-xs text-slate-600">
        <Check className="inline h-3.5 w-3.5 align-[-2px]" /> ขอบคุณที่ใช้บริการ<br />
        เก็บใบเสร็จเพื่อเป็นหลักฐานการรับประกัน
      </p>
      <div className="mt-3 flex justify-center">
        <img
          src={LINE_QR_IMAGE_URL}
          alt="สแกน LINE DD Mobile"
          className="h-auto w-48"
        />
      </div>
    </div>
  );
}
