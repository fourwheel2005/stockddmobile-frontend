import { api } from './client';
import type {
  AdjustmentRequest,
  InboundRequest,
  InventoryResponse,
  OutboundRequest,
  PageResponse,
  SerializedItemResponse,
  ServiceActionRequest,
  StockMovementResponse,
  StockSummaryResponse,
  StockReconciliationRow,
  StockTransactionResponse,
  StockTxType,
  UpdateSerialRequest,
  DeviceServiceLogRequest,
  DeviceServiceLogResponse,
  PartsCheckFilter,
  PartsCheckItem,
  PartsCheckList,
  PartsHistoryRequest,
  PhonePart,
} from '@/types/api';

export const inventoryApi = {
  list: (params: { page?: number; size?: number; lowStockOnly?: boolean; condition?: 'NEW' | 'SECOND_HAND'; stockGroup?: InventoryStockGroup; branchId?: string } = {}) =>
    api.get<PageResponse<InventoryResponse>>('/inventory', { params }).then((r) => r.data),

  summary: (branchId?: string) =>
    api.get<StockSummaryResponse>('/inventory/summary', { params: { branchId } }).then((r) => r.data),

  // F-12 (FIX-135): reconciliation — serialized SKU ที่ยอด inventory ไม่ตรงจำนวน IMEI พร้อมขายจริง
  reconciliation: () =>
    api.get<StockReconciliationRow[]>('/inventory/reconciliation').then((r) => r.data),

  get: (variantId: string) =>
    api.get<InventoryResponse>(`/inventory/${variantId}`).then((r) => r.data),

  getSerials: (variantId: string, params: { status?: string; page?: number; size?: number } = {}) =>
    api.get<PageResponse<SerializedItemResponse>>(`/inventory/${variantId}/serials`, { params }).then((r) => r.data),

  /** มุมมองรายเครื่อง (flat ทุกรุ่น) สำหรับหน้า Stock · productId = เฉพาะเครื่องของรุ่นนั้นทุก SKU */
  listSerials: (params: { partsUnchecked?: boolean; status?: string; condition?: 'NEW' | 'SECOND_HAND'; branchId?: string; productId?: string; stockGroup?: InventoryStockGroup; q?: string; page?: number; size?: number } = {}) =>
    api.get<PageResponse<SerializedItemResponse>>('/inventory/serials', { params }).then((r) => r.data),

  /**
   * เครื่องพร้อมขายเรียง "เข้าใหม่สุดก่อน" สำหรับหน้าปริ้นสติ๊กเกอร์ (FIX-227).
   * sort 2 ชั้น (receivedAt แล้ว id) — เครื่องที่รับเข้าพร้อมกันเวลาเดียวกันจะไม่สลับ/หายข้ามหน้า.
   */
  listNewArrivals: (params: { branchId?: string; q?: string; page: number; size: number }) => {
    const query = new URLSearchParams({ status: 'IN_STOCK', page: String(params.page), size: String(params.size) });
    if (params.branchId) query.set('branchId', params.branchId);
    if (params.q) query.set('q', params.q);
    query.append('sort', 'receivedAt,desc');
    query.append('sort', 'id,desc');
    return api.get<PageResponse<SerializedItemResponse>>('/inventory/serials', { params: query }).then((r) => r.data);
  },

  /** รายเครื่องที่ต้องตรงกับยอดบนการ์ดตรวจนับ: includeHeld=false พร้อมขาย, true ทุกเครื่องที่ยังอยู่จริงในร้าน */
  stockCheckDevices: (params: { condition: 'NEW' | 'SECOND_HAND'; branchId?: string; includeHeld?: boolean; q?: string; page?: number; size?: number }) =>
    api.get<PageResponse<SerializedItemResponse>>('/inventory/serials/stock-check', { params }).then((r) => r.data),

  /** suggestion เลขรุ่น + สี (distinct ที่เคยกรอก) — autocomplete ตอนรับเครื่อง */
  serialSuggestions: () =>
    api.get<{ modelNumbers: string[]; colors: string[] }>('/inventory/serials/suggestions').then((r) => r.data),

  lookupSerial: (q: string) =>
    api.get<SerializedItemResponse>('/inventory/serials/lookup', { params: { q } }).then((r) => r.data),

  getTransactions: (params: {
    variantId?: string;
    type?: StockTxType;
    from?: string;
    to?: string;
    page?: number;
    size?: number;
  } = {}) =>
    api.get<PageResponse<StockTransactionResponse>>('/inventory/transactions', { params }).then((r) => r.data),

  inbound: (req: InboundRequest) =>
    api.post<StockMovementResponse>('/inventory/inbound', req).then((r) => r.data),

  outbound: (req: OutboundRequest) =>
    api.post<StockMovementResponse>('/inventory/outbound', req).then((r) => r.data),

  adjustment: (req: AdjustmentRequest) =>
    api.post<StockMovementResponse>('/inventory/adjustment', req).then((r) => r.data),

  sendToService: (serialItemId: string, req: ServiceActionRequest) =>
    api.post<SerializedItemResponse>(`/inventory/serials/${serialItemId}/service`, req).then((r) => r.data),

  backToStock: (serialItemId: string, parts?: PartsHistoryRequest) =>
    api.post<SerializedItemResponse>(`/inventory/serials/${serialItemId}/back-to-stock`, parts ? { parts } : undefined)
      .then((r) => r.data),

  /** ชิ้นที่ต้องตรวจประวัติอะไหล่ของรุ่นนี้ (มือ 2) — ว่าง = ไม่ต้องตรวจ (FIX-248) */
  partsSupport: (name: string, brand = 'Apple') =>
    api.get<PhonePart[]>('/inventory/parts-support', { params: { name, brand } }).then((r) => r.data),

  /** เครื่องพร้อมขายที่ต้องตรวจอะไหล่ + จำนวนของทุกแท็บ (FIX-250) */
  partsChecks: (params: { check: PartsCheckFilter; branchId?: string; q?: string; page?: number; size?: number }) =>
    api.get<PartsCheckList>('/inventory/serials/parts-check', { params }).then((r) => r.data),

  /** บันทึกเฉพาะประวัติอะไหล่ — ช่องอื่นของเครื่องไม่ถูกแตะ */
  updateParts: (serialItemId: string, version: number, parts: PartsHistoryRequest) =>
    api.patch<PartsCheckItem>(`/inventory/serials/${serialItemId}/parts`, { version, parts }).then((r) => r.data),

  /** แก้ไขข้อมูลเครื่อง (IMEI/Serial/สี/แบต/สภาพ) — แก้ที่พิมพ์ผิด */
  updateSerial: (serialItemId: string, req: UpdateSerialRequest) =>
    api.put<SerializedItemResponse>(`/inventory/serials/${serialItemId}`, req).then((r) => r.data),

  /** ย้ายเครื่อง (พร้อมขาย) ไป SKU อื่นของรุ่นเดียวกัน — แก้ลงผิดมือ 1/มือ 2 */
  /** ลบเครื่อง (FIX-218) — เฉพาะเครื่องพร้อมขายที่ไม่มีประวัติขาย/เทิร์น/โอน/มัดจำ · ต้องใช้รหัสความปลอดภัยร้าน */
  removeSerial: (serialItemId: string, securityCode: string, reason?: string) =>
    api.delete(`/inventory/serials/${serialItemId}`, {
      params: reason ? { reason } : {},
      headers: { 'X-Security-Code': securityCode },
    }),

  moveSerialToVariant: (serialItemId: string, targetVariantId: string) =>
    api.post<void>(`/inventory/serials/${serialItemId}/move-variant`, null,
      { params: { targetVariantId } }).then((r) => r.data),

  /** ย้ายเครื่องไป "รุ่นอื่น" — แก้เพิ่มผิดรุ่น · ระบบจับ SKU ปลายทางตามมือ+สี+ความจุให้เอง (FIX-120) */
  moveSerialToProduct: (serialItemId: string, targetProductId: string) =>
    api.post<void>(`/inventory/serials/${serialItemId}/move-product`, null,
      { params: { targetProductId } }).then((r) => r.data),

  // ─── ประวัติซ่อม/อะไหล่รายเครื่อง (เครื่องมือสอง) ──────────────────
  listServiceLogs: (serialItemId: string) =>
    api.get<DeviceServiceLogResponse[]>(`/inventory/serials/${serialItemId}/service-logs`).then((r) => r.data),

  addServiceLog: (serialItemId: string, req: DeviceServiceLogRequest) =>
    api.post<DeviceServiceLogResponse>(`/inventory/serials/${serialItemId}/service-logs`, req).then((r) => r.data),

  updateServiceLog: (logId: string, req: DeviceServiceLogRequest) =>
    api.put<DeviceServiceLogResponse>(`/inventory/service-logs/${logId}`, req).then((r) => r.data),

  deleteServiceLog: (logId: string) =>
    api.delete<void>(`/inventory/service-logs/${logId}`).then((r) => r.data),
};

export type InventoryStockGroup = 'DEVICE' | 'ACCESSORY' | 'CHARGER_HEAD' | 'CHARGING_CABLE' | 'OTHER_ACCESSORY';
