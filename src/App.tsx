import { Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { AppShell } from '@/components/AppShell';
import { LoginPage } from '@/pages/LoginPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { InventoryPage } from '@/pages/InventoryPage';
import { ProductsPage } from '@/pages/ProductsPage';
import { ProductDetailPage } from '@/pages/ProductDetailPage';
import { ProductRegisterPage } from '@/pages/ProductRegisterPage';
import { OutboundPage } from '@/pages/OutboundPage';
import { TransactionsPage } from '@/pages/TransactionsPage';
import { AlertsPage } from '@/pages/AlertsPage';
import { AdjustmentPage } from '@/pages/AdjustmentPage';
import { PosTerminalPage } from '@/pages/PosTerminalPage';
import { RepairListPage } from '@/pages/RepairListPage';
import { DeviceDepositsPage } from '@/pages/DeviceDepositsPage';
import { CustomersPage } from '@/pages/CustomersPage';
import { LotsPage } from '@/pages/LotsPage';
import { InstallmentPresetsPage } from '@/pages/InstallmentPresetsPage';
import { FirstHandInstallmentPage } from '@/pages/FirstHandInstallmentPage';
import { PromotionsPage } from '@/pages/PromotionsPage';
import { PartsCheckPage } from '@/pages/PartsCheckPage';
import { PendingIntakePage } from '@/pages/PendingIntakePage';
import { SalesHistoryPage } from '@/pages/SalesHistoryPage';
import { OrderDetailPage } from '@/pages/OrderDetailPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { BranchesPage } from '@/pages/BranchesPage';
import { TransfersPage } from '@/pages/TransfersPage';
import { WarrantyPage } from '@/pages/WarrantyPage';
import { ScannerTestPage } from '@/pages/ScannerTestPage';
import { PrintLabelsPage } from '@/pages/PrintLabelsPage';
import { StickerPrintPage } from '@/pages/StickerPrintPage';
import { ShippingLabelsPage } from '@/pages/ShippingLabelsPage';
import { CashRegisterPage } from '@/pages/CashRegisterPage';
import { FinancePendingPage } from '@/pages/FinancePendingPage';
import { UsersPage } from '@/pages/UsersPage';
import { AuditTrailPage } from '@/pages/AuditTrailPage';
import { StoreProfilePage } from '@/pages/StoreProfilePage';
import { useAuthStore } from '@/stores/authStore';
import { FRONT_COUNTER_ROLES, REPAIR_ROLES, homePathFor } from '@/lib/auth/homePath';
import { TechStockPage } from '@/pages/TechStockPage';
import { RepairPartsPage } from '@/pages/RepairPartsPage';
import { useKeyboardOnlyNumberInputs } from '@/hooks/useKeyboardOnlyNumberInputs';

/** หน้าแรกต่างกันตาม role — STAFF ไม่มี Dashboard (FIX-102) · ช่างเริ่มที่งานซ่อม (FIX-234) */
function HomeRedirect() {
  const role = useAuthStore((s) => s.user?.role);
  return <Navigate to={homePathFor(role)} replace />;
}

export default function App() {
  useKeyboardOnlyNumberInputs();   // FIX-233: ทุกหน้า — ช่องตัวเลขไม่มีลูกศร/ล้อเมาส์เปลี่ยนยอด
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      {/* ─── หน้าร้าน (STAFF ขึ้นไป): POS + พิมพ์ใบจัดส่ง + เก๊ะ + มัดจำ + ประวัติบิลทั้งร้าน — ช่างไม่เข้า (FIX-234) ─── */}
      <Route element={<ProtectedRoute roles={FRONT_COUNTER_ROLES} />}>
        <Route element={<AppShell />}>
          <Route path="/pos" element={<PosTerminalPage />} />
          <Route path="/shipping-labels" element={<ShippingLabelsPage />} />
          <Route path="/cash-register" element={<CashRegisterPage />} />
          <Route path="/deposits" element={<DeviceDepositsPage />} />
          <Route path="/sales" element={<SalesHistoryPage />} />
          <Route path="/pos/orders/:id" element={<OrderDetailPage />} />
        </Route>
      </Route>

      {/* ─── งานซ่อม: หน้าร้าน + ช่าง (FIX-234) ─── */}
      <Route element={<ProtectedRoute roles={REPAIR_ROLES} />}>
        <Route element={<AppShell />}>
          <Route path="/repairs" element={<RepairListPage />} />
          {/* อะไหล่ซ่อม/ค่าแรง (FIX-235) — ช่าง/ADMIN/MANAGER แก้ได้ · หน้าร้านดูราคา */}
          <Route path="/repair-parts" element={<RepairPartsPage />} />
        </Route>
      </Route>

      {/* ─── ช่าง: ดูเครื่องในสต็อก (IMEI/แบต/สภาพ) ไม่มีราคา (FIX-234) ─── */}
      <Route element={<ProtectedRoute roles={['TECHNICIAN']} />}>
        <Route element={<AppShell />}>
          <Route path="/tech-stock" element={<TechStockPage />} />
        </Route>
      </Route>

      {/* ─── หลังร้าน: ข้อมูลต้นทุน/สต็อก/รายงาน — STAFF ห้ามเข้า ─── */}
      <Route element={<ProtectedRoute roles={['ADMIN', 'MANAGER']} />}>
        <Route element={<AppShell />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/inventory" element={<InventoryPage />} />
          <Route path="/products" element={<ProductsPage />} />
          {/* Redirect routes เก่า → /products (รวมเป็นหน้าเดียว) */}
          <Route path="/receive" element={<Navigate to="/products" replace />} />
          <Route path="/inbound" element={<Navigate to="/products" replace />} />
          {/* สร้างสินค้าใหม่ (FIX-089: ลบ wizard เก่า /products/new/advanced — ไม่มีลิงก์ชี้ไปแล้ว
              clone/add-variant ใช้ ProductRegisterPage + AddVariantModal แทนครบ) */}
          <Route path="/products/new" element={<ProductRegisterPage />} />
          <Route path="/products/new/advanced" element={<Navigate to="/products/new" replace />} />
          <Route path="/products/:id" element={<ProductDetailPage />} />
          <Route path="/outbound" element={<OutboundPage />} />
          <Route path="/customers" element={<CustomersPage />} />
          <Route path="/warranty" element={<WarrantyPage />} />
          <Route path="/scanner-test" element={<ScannerTestPage />} />
          <Route path="/labels" element={<PrintLabelsPage />} />
          <Route path="/branches" element={<BranchesPage />} />
          <Route path="/transfers" element={<TransfersPage />} />
          {/* /inbound-legacy ถูกลบ (FIX-114) — รับเข้าใช้ปุ่ม "รับสินค้าเข้า" ที่ /products */}
          <Route path="/inbound-legacy" element={<Navigate to="/products" replace />} />
          <Route path="/adjustment" element={<AdjustmentPage />} />
          <Route path="/transactions" element={<TransactionsPage />} />
          <Route path="/alerts" element={<AlertsPage />} />
          <Route path="/lots" element={<LotsPage />} />
          {/* ตารางดาวน์/ผ่อนมือ 2 ต่อ รุ่น×ความจุ — auto-apply ตอนรับเครื่องเข้า (FIX-123) */}
          <Route path="/installment-presets" element={<InstallmentPresetsPage />} />
          {/* ตารางดาวน์/ผ่อนมือ 1 ต่อ รุ่น×ความจุ — เขียนลง SKU มือ 1 (FIX-138) */}
          <Route path="/firsthand-installment" element={<FirstHandInstallmentPage />} />
          <Route path="/promotions" element={<PromotionsPage />} />
          {/* เครื่องเทิร์นรอลงสต็อก — แก้ข้อมูล/เพิ่มรูป แล้วรับเข้าสต็อก (FIX-142) */}
          <Route path="/pending-intake" element={<PendingIntakePage />} />
          {/* ตรวจ/บันทึกประวัติอะไหล่ของเครื่องมือ 2 ที่พร้อมขาย — สิทธิ์เดียวกับแก้ไขเครื่อง (FIX-250) */}
          <Route path="/parts-check" element={<PartsCheckPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/store-profile" element={<StoreProfilePage />} />
          {/* V31 — ไฟแนนซ์ค้างจ่าย */}
          <Route path="/finance-pending" element={<FinancePendingPage />} />
        </Route>
      </Route>

      {/* ─── จัดการพนักงาน — ADMIN เท่านั้น (FIX-104) ─── */}
      <Route element={<ProtectedRoute roles={['ADMIN']} />}>
        <Route element={<AppShell />}>
          <Route path="/users" element={<UsersPage />} />
          {/* ปริ้นสติ๊กเกอร์เครื่องเข้าใหม่ — สิทธิ์เดียวกับปุ่มพิมพ์ป้ายใน "เครื่องในรุ่นนี้" (FIX-227) */}
          <Route path="/stickers" element={<StickerPrintPage />} />
        </Route>
      </Route>

      {/* ─── รายงานหลังบ้านทั้งหมด — เจ้าของ (FREEDOM) คนเดียว (FIX-159) ─── */}
      <Route element={<ProtectedRoute roles={['FREEDOM']} />}>
        <Route element={<AppShell />}>
          <Route path="/audit" element={<AuditTrailPage />} />
        </Route>
      </Route>

      <Route path="*" element={<HomeRedirect />} />
    </Routes>
  );
}
