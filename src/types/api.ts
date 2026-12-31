// ─── Auth ─────────────────────────────────────────────────────────────────

export type Role = 'FREEDOM' | 'ADMIN' | 'MANAGER' | 'STAFF' | 'TECHNICIAN';

export interface User {
  id: string;
  username: string;
  email: string;
  fullName: string;
  role: Role;
  active: boolean;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  expiresIn: number;
  user: User;
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

// ─── Product / Category ───────────────────────────────────────────────────

export interface Category {
  id: string;
  name: string;
  parentId: string | null;
  parentName: string | null;
  children?: Category[];
}

export interface ProductSummary {
  id: string;
  name: string;
  brand: string;
  modelNumber: string | null;
  serialized: boolean;
  active: boolean;
  categoryId: string;
  categoryName: string;
  createdAt: string;
}

export interface VariantResponse {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  color: string | null;
  storage: string | null;
  network: string | null;
  barcode: string | null;
  costPrice: number | null;   // null สำหรับ STAFF (เห็นได้เฉพาะ ADMIN/MANAGER)
  costCode: string | null;    // รหัสตัวอักษรของต้นทุน (แสดงให้ STAFF)
  sellingPrice: number;
  reorderPoint: number;
  imageUrl: string | null;
  imageUrls?: string[] | null;
  active: boolean;
  /** "มือ" ของ SKU (FIX-113): NEW=มือ1 · SECOND_HAND=มือ2 · null=ยังไม่ผูกมือ (ไม่เคยมีเครื่อง) */
  condition?: 'NEW' | 'SECOND_HAND' | null;
  downPayment?: number | null;         // ผ่อนดาวน์ มือ 1 (แผนแรก · back-compat เว็บหน้าร้าน)
  installmentTerms?: string | null;    // JSON: [{"months":12,"monthly":2190}, ...]
  installmentPromo?: string | null;
  installmentPlans?: string | null;    // JSON แผนหลายแบบ: [{"label","down","promo","terms":[...]}, ...]
  createdAt: string;
  updatedAt: string;
  /** โปรที่กำลังทำงานกับ SKU นี้ (FIX-217) — ราคาตารางด้านบนคือราคาปกติ */
  promotion?: PromoInfo | null;
}

/** รุ่นสินค้าใน catalog สำหรับระบุเครื่องที่ลูกค้านำมา — ไม่มี Stock/SKU/ราคา. */
export interface TradeInProductResponse {
  id: string;
  name: string;
  brand: string;
}

export interface ProductDetail {
  id: string;
  name: string;
  brand: string;
  modelNumber: string | null;
  description: string | null;
  serialized: boolean;
  active: boolean;
  category: Category;
  variants: VariantResponse[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateProductRequest {
  categoryId: string;
  name: string;
  brand?: string;
  modelNumber?: string;
  description?: string;
  serialized: boolean;
}

export interface CreateVariantRequest {
  sku: string;
  color?: string;
  storage?: string;
  network?: string;
  barcode?: string;
  costPrice: number;
  sellingPrice: number;
  reorderPoint: number;
  imageUrl?: string;
  imageUrls?: string[];
  downPayment?: number | null;
  installmentTerms?: string | null;
  installmentPromo?: string | null;
  installmentPlans?: string | null;    // JSON แผนหลายแบบ
}

// ─── Edit (แก้ที่พิมพ์ผิด หลังสร้าง/รับของ) ────────────────────────────
export interface UpdateVariantRequest {
  color?: string;
  storage?: string;
  network?: string;
  barcode?: string;
  costPrice: number;
  sellingPrice: number;
  reorderPoint: number;
  imageUrl?: string;
  imageUrls?: string[];
  active: boolean;
  downPayment?: number | null;
  installmentTerms?: string | null;
  installmentPromo?: string | null;
  installmentPlans?: string | null;    // JSON แผนหลายแบบ
}

export interface UpdateSerialRequest {
  imei?: string;
  imei2?: string;
  serialNumber: string;
  deviceColor?: string;
  modelNumber?: string;
  deviceStorage?: string;
  deviceNetwork?: string;
  warrantyTerms?: string;
  batteryHealth?: number;
  condition?: SerializedCondition;
  acquisitionType?: AcquisitionType;   // ที่มา (null = ไม่แตะค่าเดิม)
  sourceCustomer?: string;             // ชื่อลูกค้าที่คืนเครื่อง (RETURN_CREDIT)
  purchasePrice?: number;              // ราคาทุนรายเครื่อง
  sellingPrice?: number;               // ราคาขายรายเครื่อง
  warrantyExpire?: string;             // YYYY-MM-DD
  note?: string;
  imageUrls?: string[];   // แก้รูปรายเครื่อง (แทนที่ทั้งชุด · รูปแรก = ปก)
  downPayment?: number | null;         // ผ่อนดาวน์ มือ 2 (รายเครื่อง)
  installmentTerms?: string | null;    // JSON: [{"months":12,"monthly":2190}, ...]
  installmentPromo?: string | null;
  installmentProvided?: boolean;       // true = ตั้งใจแก้ตารางผ่อน (ให้ backend เซ็ต/ล้าง)
  /** อุปกรณ์ที่มากับเครื่องมือสอง (FIX-220: แก้ได้หลังรับเข้า) — ไม่ส่ง = ไม่แตะ */
  hasBox?: boolean;
  hasCharger?: boolean;
  /** ผลตรวจสภาพมือสอง (FIX-220) — ส่ง = แทนที่ทั้งชุด · ไม่ส่ง = ไม่แตะ */
  check?: DeviceCheck;
  /** ประวัติอะไหล่ iPhone มือ 2 (FIX-248) — undefined = ไม่แตะ · บังคับเขียนช่องนี้เสมอ กันลืมส่ง */
  parts: PartsHistoryRequest | undefined;
}

// ─── ผลตรวจสภาพเครื่องมือสอง (FIX-220) — โชว์ลูกค้าบนเว็บ (กล่อง "ข้อมูลสภาพเครื่อง") ───
export type DeviceCheckStatus = 'OK' | 'MINOR' | 'ISSUE';
export type DeviceGrade = 'A' | 'B' | 'C' | 'D';

/** ทุกช่องไม่บังคับ · ผลตรวจ: OK = ปกติ · MINOR = มีรอยเล็กน้อย · ISSUE = มีปัญหา */
export interface DeviceCheck {
  grade?: DeviceGrade | null;
  screen?: DeviceCheckStatus | null;
  screenNote?: string | null;
  body?: DeviceCheckStatus | null;
  bodyNote?: string | null;
  camera?: DeviceCheckStatus | null;
  cameraNote?: string | null;
  faceId?: DeviceCheckStatus | null;
  faceIdNote?: string | null;
  /** ตำหนิ/หมายเหตุที่โชว์ลูกค้า (แยกจาก "อาการเสีย" งานซ่อม) */
  conditionNote?: string | null;
}

export interface DeviceInspection extends DeviceCheck {
  /** ตรวจเมื่อ (UTC) — ระบบประทับเองตอนบันทึกผลตรวจ/แบต */
  inspectedAt: string | null;
}

// ─── ประวัติอะไหล่และการซ่อมของ iPhone (FIX-248) ─────────────────────────────
export type PhonePart = 'BATTERY' | 'DISPLAY' | 'REAR_CAMERA' | 'FRONT_CAMERA' | 'LOGIC_BOARD';
/** UNVERIFIED = แผงวงจรหลักเท่านั้น · CANNOT_CHECK = ต้องบอกเหตุผลใน note */
export type PartStatus = 'NO_RECORD' | 'GENUINE' | 'USED' | 'UNKNOWN' | 'UNFINISHED' | 'UNVERIFIED' | 'CANNOT_CHECK';

export interface PartItem {
  part: PhonePart;
  status: PartStatus;
  note: string | null;
}

export interface PartsHistory {
  /** ชิ้นที่เครื่องนี้ต้องตรวจ — ว่าง = ไม่ต้อง (ไม่ใช่ iPhone มือ 2 หรือรุ่นที่ไม่แสดงประวัติ) */
  supported: PhonePart[];
  /** ว่าง = ยังไม่ได้ตรวจ */
  items: PartItem[];
  checkedAt: string | null;
  checkedBy: string | null;
}

/** ส่งครบทุกชิ้นของรุ่น หรือไม่ส่งเลย */
export interface PartsHistoryRequest {
  items: PartItem[];
}

/** เครื่องหนึ่งแถวในหน้า "ประวัติซ่อม / อะไหล่" (FIX-250) */
export interface PartsCheckItem {
  id: string;
  /** ส่งกลับตอนบันทึก — เซิร์ฟเวอร์ไม่รับถ้าเครื่องถูกแก้จากอีกจอไปแล้ว */
  version: number;
  productName: string | null;
  deviceColor: string | null;
  deviceStorage: string | null;
  /** เลขรุ่นของเครื่อง เช่น MJXR4ZP/A */
  modelNumber: string | null;
  serialNumber: string;
  imei: string | null;
  stockCode: string | null;
  batteryHealth: number | null;
  branchName: string | null;
  parts: PartsHistory;
}

export type PartsCheckFilter = 'UNCHECKED' | 'CHECKED' | 'ALL';

export interface PartsCheckList {
  counts: { unchecked: number; checked: number; all: number };
  page: PageResponse<PartsCheckItem>;
}

// ─── Device Service Log (ประวัติซ่อม/อะไหล่รายเครื่อง — เครื่องมือสอง) ────
export type DeviceServiceType = 'SELF' | 'OUTSOURCED';

export interface DeviceServiceLogRequest {
  type: DeviceServiceType;
  detail: string;          // อะไหล่ (SELF) / อาการ (OUTSOURCED)
  vendorName?: string;     // ชื่อช่าง (เฉพาะ OUTSOURCED)
  cost: number;
  servicedAt?: string;     // YYYY-MM-DD (null = วันนี้)
  note?: string;
}

export interface DeviceServiceLogResponse {
  id: string;
  type: DeviceServiceType;
  detail: string;
  vendorName: string | null;
  cost: number | null;         // null สำหรับ STAFF
  costCode: string | null;     // รหัสตัวอักษร (แสดงให้ STAFF)
  servicedAt: string;
  note: string | null;
  createdByName: string | null;
  createdAt: string;
}

// ─── Product Wizard (สร้างหน้าเดียว — atomic, รองรับหลาย variants) ────
export interface WizardVariantSpec {
  sku: string;
  color?: string;
  storage?: string;
  network?: string;
  barcode?: string;
  costPrice: number;
  sellingPrice: number;
  reorderPoint: number;
  imageUrl?: string;
  imageUrls?: string[];
  downPayment?: number;          // ผ่อนดาวน์ มือ1 (ต่อรุ่น) = แผนแรก (back-compat)
  installmentTerms?: string;     // JSON [{months,monthly}]
  installmentPromo?: string;
  installmentPlans?: string;     // JSON แผนหลายแบบ [{"label","down","promo","terms":[...]}, ...]
}

export interface WizardInitialItem {
  serialNumber: string;
  stockCode?: string;
  imei?: string;
  imei2?: string;
  condition?: 'NEW' | 'SECOND_HAND' | 'LIKE_NEW' | 'REFURBISHED' | 'DEFECTIVE';
  batteryHealth?: number;
  // อุปกรณ์เครื่องมือสอง (FIX-108) — ตัวเครื่องเปล่า = ทั้งคู่ false
  hasBox?: boolean;
  hasCharger?: boolean;
  deviceColor?: string;
  modelNumber?: string;
  deviceStorage?: string;
  deviceNetwork?: string;
  acquisitionType?: AcquisitionType;
  sourceCustomer?: string;       // ชื่อลูกค้าที่คืนเครื่อง (RETURN_CREDIT)
  purchasePrice?: number;
  sellingPrice?: number;
  warrantyTerms?: string;
  /** วันหมดประกัน YYYY-MM-DD */
  warrantyExpire?: string;
  /** รูปรายเครื่อง (หลายรูป) — รูปแรก = ปก */
  imageUrls?: string[];
  downPayment?: number;          // ผ่อนดาวน์ มือ2 (ต่อเครื่อง)
  installmentTerms?: string;     // JSON [{months,monthly}]
  installmentPromo?: string;
  /** ผลตรวจสภาพมือสอง (FIX-220) */
  check?: DeviceCheck;
  /** ประวัติอะไหล่ iPhone มือ 2 (FIX-248) — undefined = ไม่แตะ · บังคับเขียนช่องนี้เสมอ กันลืมส่ง */
  parts: PartsHistoryRequest | undefined;
}

export interface WizardVariantBlock {
  spec: WizardVariantSpec;
  // เลือกอย่างใดอย่างหนึ่ง:
  quantity?: number;              // bulk
  items?: WizardInitialItem[];    // serialized
  // bulk lot info (ใช้เฉพาะกรณีอุปกรณ์เสริม)
  acquisitionType?: AcquisitionType;
  unitCost?: number;
  supplierRef?: string;
  invoiceNo?: string;
  lotNote?: string;
}

export interface ProductWizardRequest {
  // Product
  categoryId: string;
  name: string;
  brand?: string;
  modelNumber?: string;
  description?: string;
  serialized: boolean;
  /** รับเข้าสาขาไหน (Phase 2A) — เว้น = สาขาเริ่มต้น (MAIN) */
  branchId?: string;
  // ≥1 variants
  variants: WizardVariantBlock[];
  // shared lot info (serialized only, optional)
  lotNo?: string;
  importDate?: string;   // YYYY-MM-DD
  note?: string;
  /** ซื้อมาจากไหน (ระดับล็อต) — ไม่บังคับ (FIX-197) */
  purchasedFrom?: string;
}

/** เพิ่ม SKU ใหม่ใน Product ที่มีอยู่ + รับสต็อกล็อตแรก (Clone Flow). */
export interface AddVariantWithStockRequest {
  variant: WizardVariantBlock;
  branchId?: string;
  lotNo?: string;
  importDate?: string;
  note?: string;
  purchasedFrom?: string;
}

// ─── Inventory ────────────────────────────────────────────────────────────

export interface InventoryResponse {
  variantId: string;
  sku: string;
  productName: string;
  color: string | null;
  storage: string | null;
  quantity: number;
  reservedQty: number;
  availableQty: number;
  reorderPoint: number;
  lowStock: boolean;
  serialized: boolean;
  newInStock?: number;            // จำนวนพร้อมขาย "มือ 1"
  secondHandInStock?: number;     // จำนวนพร้อมขาย "มือ 2"
  everReceived?: boolean;         // เคยมีเครื่องเข้า SKU นี้ไหม — แยก "ขายหมด" vs "ยังไม่เคยรับเข้า" (FIX-113)
  imageUrl?: string | null;       // รูปปก
  imageUrls?: string[] | null;    // รูปทั้งหมด (เว็บหน้าร้านดึงไปแสดง)
  updatedAt: string;
}

/** สรุปจำนวนเครื่องพร้อมขาย (IN_STOCK) แยกมือ1/มือ2 — total = new + secondHand */
/** F-มือ1 (FIX-138): แถวตารางผ่อนมือ 1 (ต่อ รุ่น×ความจุ) — อ่าน/เขียน ProductVariant มือ 1 โดยตรง */
export interface FirstHandInstallmentRow {
  productId: string;
  productName: string;
  storage: string;                 // digits ("128")
  downPayment: number | null;
  installmentTerms: string | null; // JSON [{months,monthly}]
  variantCount: number;
  /** ราคาซื้อสด = sellingPrice ของ SKU ตัวแทน (FIX-202) */
  cashPrice: number | null;
}

export interface UpsertFirstHandInstallmentRequest {
  productId: string;
  storage: string;
  downPayment?: number | null;     // null = ล้างค่าผ่อนกลุ่มนี้
  installmentTerms?: string | null;
  /** ราคาซื้อสด — เว้น = ไม่เปลี่ยนราคาขายเดิม (FIX-202) */
  cashPrice?: number | null;
}

export interface StockSummaryResponse {
  totalAvailable: number;
  newAvailable: number;
  secondHandAvailable: number;
  totalAccessoriesAvailable: number;
  chargerHeadsAvailable: number;
  chargingCablesAvailable: number;
  otherAccessoriesAvailable: number;
  accessoryInventoryGlobal: boolean;
}

export interface DailyStockHeld {
  pendingIntake: number;
  reserved: number;
  /** รอซ่อม (ยังอยู่ในร้าน) — เครื่องส่งเคลมแยกไป sentClaimOffSite (FIX-205) */
  defective: number;
  returned: number;
}

export interface DailyStockOnHand {
  readyToSell: number;
  held: DailyStockHeld;
  expectedPhysical: number;
  /** ส่งเคลมอยู่นอกร้าน (FIX-205) — ไม่รวมใน expectedPhysical · backend เก่าไม่ส่ง = 0 */
  sentClaimOffSite?: number;
}

export interface DailyStockGroup {
  label: string;
  onHand: DailyStockOnHand;
  soldToday: number;
}

export interface DailyStockBalance {
  context: { businessDate: string; branchId: string | null; accessoryInventoryGlobal: boolean };
  newDevices: DailyStockGroup;
  secondHandDevices: DailyStockGroup;
  total: DailyStockGroup;
  accessories?: {
    chargerHeads: DailyStockGroup;
    chargingCables: DailyStockGroup;
    otherAccessories: DailyStockGroup;
    total: DailyStockGroup;
  };
  /** รับเข้าวันนี้ทุกช่องทาง (FIX-158) */
  intakeToday: {
    total: number;
    purchase: number;   // มือ2/ของซื้อเข้า (รวมซัพพลายเออร์)
    tradeIn: number;    // เทิร์นเข้า
    outright: number;   // ลูกค้ามาขาย (ซื้อขายขาด)
    buyback: number;    // บอลลูนไม่ไปต่อ + ลูกค้าคืนเครื่อง
  };
}

/** ตรวจนับสต็อกเปิด/ปิดร้าน (FIX-158) */
export interface StockCountRequestPayload {
  countedNew: number;
  countedSecondHand: number;
  countedChargerHeads: number;
  countedChargingCables: number;
  countedOtherAccessories: number;
  certified: true;
  certifiedName: string;
  note?: string;
}

export interface StockCountResponse {
  phase: 'OPENING' | 'CLOSING';
  expectedNew: number;
  expectedSecondHand: number;
  expectedChargerHeads: number;
  expectedChargingCables: number;
  expectedOtherAccessories: number;
  countedNew: number;
  countedSecondHand: number;
  countedChargerHeads: number;
  countedChargingCables: number;
  countedOtherAccessories: number;
  varianceNew: number;
  varianceSecondHand: number;
  varianceChargerHeads: number;
  varianceChargingCables: number;
  varianceOtherAccessories: number;
  matched: boolean;
  certifiedName: string;
  countedAt: string;
}

/** F-12 (FIX-135): แถว reconciliation — serialized SKU ที่ inventory.quantity ไม่ตรงจำนวน IMEI พร้อมขายจริง */
export interface StockReconciliationRow {
  variantId: string;
  sku: string;
  productName: string;
  inventoryQty: number;
  actualInStock: number;
  diff: number;
}

/** จำนวนบิล/ยอดรวมต่อวัน — มาร์กวันที่มีการขายบนปฏิทิน */
export interface SalesDayCount {
  date: string;   // YYYY-MM-DD
  count: number;
  total: number;
}

export type SerializedStatus =
  | 'IN_STOCK' | 'PENDING_INTAKE' | 'RESERVED' | 'SOLD' | 'DEFECTIVE' | 'RETURNED' | 'TRANSFERRED';

export type AcquisitionType =
  // ประเภทธุรกรรม
  | 'PURCHASE' | 'TRADE_IN' | 'OUTRIGHT' | 'RETURN_CREDIT' | 'BALLOON_BUYBACK'
  // ซัพพลายเออร์หน้าร้าน
  | 'ICE' | 'BORROW' | 'P_GREEN' | 'GREETER' | 'RED_HEAT' | 'AMP_MOBILE';
export type ServiceState = 'AWAITING_REPAIR' | 'SENT_CLAIM';
export type SerializedCondition = 'NEW' | 'SECOND_HAND' | 'LIKE_NEW' | 'REFURBISHED' | 'DEFECTIVE';

export interface SerializedItemResponse {
  id: string;
  variantId: string;
  productId?: string | null;   // ลิงก์ไปหน้ารุ่นตรงๆ (FIX-124)
  categoryRootName?: string | null;
  sku: string;
  productName: string | null;
  imei: string | null;
  imei2: string | null;
  serialNumber: string;
  stockCode: string | null;
  status: SerializedStatus;
  condition: string;
  receivedAt: string;
  soldAt: string | null;
  warrantyExpire: string | null;
  warrantyTerms: string | null;
  purchasePrice: number | null;
  purchasePriceCode: string | null;   // รหัสต้นทุน (แสดงให้ STAFF)
  refurbCost: number | null;          // ค่าซ่อม/อะไหล่สะสม (null สำหรับ STAFF)
  totalCost: number | null;           // ต้นทุนรวม = ทุน + ค่าซ่อม (null สำหรับ STAFF)
  sellingPrice: number | null;        // ราคาขายรายเครื่อง
  batteryHealth: number | null;
  deviceColor: string | null;
  modelNumber: string | null;
  deviceStorage: string | null;
  deviceNetwork: string | null;
  acquisitionType: AcquisitionType | null;
  sourceCustomer: string | null;   // ชื่อลูกค้าที่คืนเครื่อง (RETURN_CREDIT)
  serviceState: ServiceState | null;
  defectNote: string | null;
  imageUrls?: string[] | null;     // รูปรายเครื่อง — เว็บหน้าร้านดึงไปแสดง
  branchId?: string | null;        // เครื่องอยู่สาขาไหน (Phase 2A)
  branchName?: string | null;
  downPayment?: number | null;         // ผ่อนดาวน์ มือ 2 (เว็บหน้าร้านดึงไปแสดง)
  installmentTerms?: string | null;    // JSON: [{"months":12,"monthly":2190}, ...]
  installmentPromo?: string | null;
  /** โปรที่กำลังทำงานกับเครื่องนี้ (FIX-217) — sellingPrice/ผ่อนด้านบนคือราคาปกติ */
  promotion?: PromoInfo | null;
  /** อุปกรณ์ที่มากับเครื่องมือสอง — null = ไม่ระบุ (FIX-220) */
  hasBox?: boolean | null;
  hasCharger?: boolean | null;
  grade?: DeviceGrade | null;
  /** ผลตรวจสภาพ + ตำหนิ + ตรวจเมื่อ (FIX-220) — null = ยังไม่ตรวจ */
  inspection?: DeviceInspection | null;
  /** ประวัติอะไหล่ iPhone (FIX-248) — ไม่มี = เซิร์ฟเวอร์รุ่นเก่า */
  parts?: PartsHistory | null;
}

/** ยอดขายแยกสาขา (Phase 2C) */
export interface BranchSalesRow {
  branchName: string;
  orders: number;
  revenue: number;
  cost: number;
  profit: number;
}

/** สาขา (Phase 2A) */
export interface Branch {
  id: string;
  code: string;
  name: string;
  address?: string | null;
  phone?: string | null;
  defaultPrinterId?: string | null;
  active: boolean;
}

export interface BranchRequest {
  code: string;
  name: string;
  address?: string;
  phone?: string;
  defaultPrinterId?: string;
  active?: boolean;
}

/** โอนสต๊อกระหว่างสาขา (Phase 2B) */
export type TransferStatus = 'PENDING' | 'RECEIVED' | 'CANCELLED';

export interface TransferItem {
  serialItemId: string;
  stockCode: string | null;
  imei: string | null;
  serialNumber: string;
  productName: string | null;
  deviceColor: string | null;
  deviceStorage: string | null;
}

export interface Transfer {
  id: string;
  transferNo: string;
  fromBranchId: string;
  fromBranchName: string;
  toBranchId: string;
  toBranchName: string;
  status: TransferStatus;
  createdBy: string;
  createdAt: string;
  receivedBy: string | null;
  receivedAt: string | null;
  note: string | null;
  itemCount: number;
  items: TransferItem[];
}

export interface CreateTransferRequest {
  toBranchId: string;
  serialItemIds: string[];
  note?: string;
}

export interface ServiceActionRequest {
  serviceState: ServiceState;
  defectNote?: string;
}

export type StockTxType =
  | 'INBOUND' | 'OUTBOUND' | 'ADJUSTMENT' | 'TRANSFER' | 'RETURN' | 'RESERVE' | 'RESERVE_CANCEL';

export interface StockTransactionResponse {
  id: string;
  transactionNo: string;
  variantId: string;
  sku: string;
  productName: string;
  type: StockTxType;
  quantity: number;
  qtyBefore: number;
  qtyAfter: number;
  referenceNo: string | null;
  referenceType: string | null;
  note: string | null;
  performedBy: string;
  approvedBy: string | null;
  performedAt: string;
}

export interface InboundRequest {
  variantId: string;
  quantity?: number;
  referenceNo?: string;
  referenceType?: string;
  note?: string;
  serializedItems?: Array<{
    serialNumber: string;
    imei?: string;
    imei2?: string;
    condition?: string;
    purchasePrice?: number;
    warrantyExpire?: string;
  }>;
}

export interface OutboundRequest {
  variantId: string;
  quantity?: number;
  serialIdentifiers?: string[];
  referenceNo?: string;
  referenceType?: string;
  note?: string;
}

export interface AdjustmentRequest {
  variantId: string;
  newQuantity: number;
  reason: string;
}

export interface StockMovementResponse {
  transactionId: string;
  transactionNo: string;
  variantId: string;
  qtyBefore: number;
  qtyAfter: number;
  lowStockAlertCreated: boolean;
  affectedSerialItemIds: string[];
}

export type AlertStatus = 'ACTIVE' | 'ACKNOWLEDGED' | 'RESOLVED';

export interface LowStockAlertResponse {
  id: string;
  variantId: string;
  sku: string;
  productName: string;
  currentQty: number;
  thresholdQty: number;
  status: AlertStatus;
  acknowledgedBy: string | null;
  acknowledgedAt: string | null;
  createdAt: string;
}

// ─── Page ─────────────────────────────────────────────────────────────────

export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  last: boolean;
}

export interface ApiError {
  timestamp: string;
  status: number;
  error: string;
  message: string;
  path: string;
  errors?: Array<{ field: string; message: string }>;
}

// ─── Phase 5: Stock Lot ───────────────────────────────────────────────────

export interface LotResponse {
  id: string;
  lotNo: string;
  importDate: string;
  totalItems: number;
  totalCost: number;
  note: string | null;
  /** ซื้อมาจากไหน — null = ไม่ได้ระบุตอนรับเข้า (FIX-197) */
  purchasedFrom: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface LotInboundRequest {
  /** รับเข้าสาขาที่กำลังทำงาน; เว้น = MAIN */
  branchId?: string;
  lotNo: string;
  importDate: string;
  note?: string;
  /** ซื้อมาจากไหน — ไม่บังคับ (FIX-197) */
  purchasedFrom?: string;
  items: Array<{
    variantId: string;
    serialNumber: string;
    imei?: string;
    imei2?: string;
    condition?: string;
    batteryHealth?: number;
    acquisitionType?: AcquisitionType;
    warrantyTerms?: string;
    deviceColor?: string;
    modelNumber?: string;
    deviceStorage?: string;
    deviceNetwork?: string;
    purchasePrice?: number;
    /** วันหมดประกัน YYYY-MM-DD */
    warrantyExpire?: string;
  }>;
}

// ─── Phase 5: POS ─────────────────────────────────────────────────────────

export type PaymentMethod = 'CASH' | 'CARD' | 'TRANSFER' | 'QR' | 'INSTALLMENT' | 'MIXED';
export type SalesOrderStatus = 'DRAFT' | 'PAID' | 'CANCELLED' | 'REFUNDED';
/** วิธีคืนเงินจริงที่พนักงานเลือก (FIX-194) — ไม่ผูกกับวิธีจ่ายเดิมของบิล */
export type RefundMethod = 'CASH' | 'TRANSFER';

/** V31 — Finance partner สำหรับ INSTALLMENT ผ่านสถาบันการเงิน */
export type FinancePartner =
  | 'MBK' | 'SCB' | 'KTC' | 'AEON' | 'KRUNGSRI'
  | 'SAMSUNG_FIN' | 'HOMECREDIT' | 'UMAY' | 'OTHER';

export type FinancePayoutStatus = 'PENDING' | 'APPROVED' | 'RECEIVED' | 'DECLINED';

export const FINANCE_PARTNER_LABEL: Record<FinancePartner, string> = {
  MBK:         'MBK',
  SCB:         'ไทยพาณิชย์ (SCB)',
  KTC:         'กรุงไทย (KTC)',
  AEON:        'อิออน (AEON)',
  KRUNGSRI:    'กรุงศรี',
  SAMSUNG_FIN: 'Samsung Financial',
  HOMECREDIT:  'โฮมเครดิต',
  UMAY:        'อูเมะ',
  OTHER:       'อื่นๆ',
};

export const FINANCE_STATUS_LABEL: Record<FinancePayoutStatus, string> = {
  PENDING:  'รออนุมัติ',
  APPROVED: 'อนุมัติแล้ว รอเงินโอน',
  RECEIVED: 'รับเงินแล้ว',
  DECLINED: 'ปฏิเสธ',
};

/** Split payment ใช้กับ MIXED order — sum ต้อง = grandTotal (±0.01) */
export interface PaymentSplit {
  cash:     number;
  transfer: number;
  card:     number;
  qr:       number;
}

/** Q4 — รายงาน shipping partner */
export interface ShippingPartnerReport {
  fromDate: string;
  toDate: string;
  totalShipments: number;
  totalShippingFee: number;
  totalGrandpa: number;
  totalGrandma: number;
  totalRegister: number;
  rows: ShippingPartnerRow[];
}
export interface ShippingPartnerRow {
  partner: ShippingPartner;
  orderCount: number;
  totalFee: number;
  grandpaFee: number;
  grandmaFee: number;
  registerFee: number;
}

export interface Customer {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  note: string | null;
}

export interface CustomerRequest {
  name: string;
  phone?: string;
  email?: string;
  address?: string;
  note?: string;
}

/** แผนผ่อน 1 แบบจาก backend (InstallmentPlanOption) — FIX-200 */
export interface PosInstallmentPlan {
  label: string | null;
  down: number | null;
  promo: string | null;
  terms: { months: number; monthly: number; down: number | null }[];
}

// ─── โปรโมชันราคา (FIX-217) ───────────────────────────────────────────────
// คิดสดทุกครั้งจากราคาตาราง — ไม่เขียนทับราคาปกติ · หมดเวลาโปร = กลับราคาปกติเอง

export type PromoAdjust = 'NONE' | 'AMOUNT_OFF' | 'PERCENT_OFF' | 'SET';
export type PromotionStatus = 'SCHEDULED' | 'RUNNING' | 'ENDED' | 'INACTIVE';

/** ผลโปรของ SKU/เครื่อง 1 ตัว — ราคาปกติ + ราคาโปรคู่กัน */
export interface PromoInfo {
  id: string;
  name: string;
  startAt: string;   // UTC
  endAt: string;     // UTC
  originalPrice: number | null;
  price: number | null;
  plans: PosInstallmentPlan[];
  originalPlans: PosInstallmentPlan[];
}

/** startAt/endAt = ISO UTC */
export interface PromotionRequest {
  name: string;
  note?: string | null;
  startAt: string;
  endAt: string;
  active?: boolean;
  priority?: number;
  conditionGroup: 'NEW' | 'SECOND_HAND';
  productId: string;
  storage?: string | null;
  variantIds?: string[];
  serialIds?: string[];
  cashMode: PromoAdjust;
  cashValue?: number | null;
  downMode: PromoAdjust;
  downValue?: number | null;
  monthlyMode: PromoAdjust;
  monthlyValue?: number | null;
  termMonths?: string | null;
  rounding?: number;
}

export interface PromotionResponse {
  id: string;
  name: string;
  note: string | null;
  startAt: string;
  endAt: string;
  active: boolean;
  priority: number;
  status: PromotionStatus;
  conditionGroup: 'NEW' | 'SECOND_HAND';
  productId: string;
  productName: string;
  storageDigits: string | null;
  variantIds: string[];
  serialIds: string[];
  cashMode: PromoAdjust;
  cashValue: number | null;
  downMode: PromoAdjust;
  downValue: number | null;
  monthlyMode: PromoAdjust;
  monthlyValue: number | null;
  termMonths: string | null;
  rounding: number;
  createdBy: string | null;
  updatedBy: string | null;
  updatedAt: string | null;
}

export interface PromotionPreviewRow {
  variantId: string | null;
  serialItemId: string | null;
  sku: string | null;
  stockCode: string | null;
  imei: string | null;
  color: string | null;
  storage: string | null;
  originalPrice: number | null;
  promoPrice: number | null;
  originalPlans: PosInstallmentPlan[];
  promoPlans: PosInstallmentPlan[];
  /** โปรอื่นที่ชนะเครื่องนี้อยู่ — null = โปรนี้ใช้จริง */
  overriddenBy: string | null;
}

export interface PromotionConflict { id: string; name: string; priority: number; startAt: string; endAt: string; }
export interface PromotionPreview { rows: PromotionPreviewRow[]; conflicts: PromotionConflict[]; }

export interface RunningPromotion {
  id: string;
  name: string;
  productId: string;
  productName: string;
  storageDigits: string | null;
  conditionGroup: 'NEW' | 'SECOND_HAND';
  endAt: string;
}

export interface CartScanResponse {
  serialized: boolean;
  variantId: string;
  sku: string;
  productName: string;
  color: string | null;
  storage: string | null;
  labelPrice: number;
  sellPrice: number;
  serialItemId: string | null;
  imei: string | null;
  serialNumber: string | null;
  availableQty: number;
  /** อุปกรณ์เสริมตามหมวด (backend StockCountClassifier) — บิลผ่อน default "จ่ายวันนี้" (FIX-198) */
  accessory?: boolean;
  /** แผนผ่อนที่ร้านตั้งของเครื่อง/SKU นี้ — POS เติมดาวน์+ค่างวดตามเดือนที่เลือก (FIX-200) */
  installmentPlans?: PosInstallmentPlan[] | null;
  /** FIX-217: โปรที่ใช้กับเครื่องนี้ — sellPrice/installmentPlans เป็นราคาโปรแล้ว · labelPrice = ราคาปกติ */
  promotion?: PromoInfo | null;
  /** FIX-251: เฉพาะเครื่องของใบมัดจำ — ราคา/แผนที่ร้านตั้งตอนนี้รวมโปร (sellPrice = ราคาที่ตกลงในใบ) · ไม่มี = เทียบกับ labelPrice/installmentPlans */
  stockOffer?: { price: number; plans: PosInstallmentPlan[] | null } | null;
}

export interface CheckoutLine {
  /** เว้นว่าง = รายการพิมพ์เอง (ของที่ไม่ได้ลงสต็อก) → ต้องส่ง customName แทน — FIX-099 */
  variantId?: string;
  /** ชื่อสินค้าที่พนักงานพิมพ์เอง (ใช้คู่กับ variantId ว่าง) */
  customName?: string;
  /** ทุนต่อชิ้นของรายการพิมพ์เอง กรอกเป็นรหัสตัวอักษร (เช่น SRR = 200) — เว้นว่างได้ */
  unitCostCode?: string;
  serialItemId?: string;
  quantity: number;
  labelPrice: number;
  sellPrice: number;
  /** บิลผ่อน: บรรทัดนี้จ่ายสดวันนี้ (อุปกรณ์เสริม) แทนรวมยอดผ่อน — FIX-094
   *  ไม่ส่ง = backend fallback เป็น "ไม่มี serial = จ่ายวันนี้" (เข้ากันได้กับ FIX-090) */
  payToday?: boolean;
}

export type ShippingPartner =
  | 'ICE'
  | 'YUEM_MAI'
  | 'PEE_KEAW'
  | 'GREATER'
  | 'RED_HEAT'
  | 'AMP_MOBILE'
  | 'PICKUP'
  | 'OTHER';

export type OrderChannel = 'WALK_IN' | 'ONLINE';

export type PaidFrom = 'REGISTER' | 'OWNER_GRANDPA' | 'OWNER_GRANDMA' | 'CUSTOMER' | 'BANK';

export type CashMovementType =
  | 'SALE_CASH' | 'SALE_TRANSFER' | 'SALE_CARD' | 'SALE_QR'
  | 'FINANCE_PAYOUT_RECEIVED'
  | 'REFUND_CASH' | 'REFUND_TRANSFER'
  | 'PAYOUT_SHIPPING' | 'PAYOUT_EXPENSE' | 'TRADEIN_PAYOUT'
  | 'CASH_IN' | 'SAFE_DROP' | 'PETTY_CASH_FROM_OWNER' | 'OPENING_FLOAT' | 'ADJUSTMENT';

export type SessionStatus = 'OPEN' | 'CLOSED';

/** แก้ยอดเงินของรายการนี้ได้ไหม (FIX-251 · ส่งให้ ADMIN) · why = เหตุที่แก้ไม่ได้ */
export interface Correctable { allowed: boolean; why: string | null }

export interface CashMovementLine {
  id: string;
  type: CashMovementType;
  amount: number;         // กระทบเก๊ะ (โอน/บัตร/QR = 0)
  displayAmount: number;  // ยอดจริงเพื่อแสดงผล (โอน/บัตร/QR = ยอดที่รับจริง)
  paidFrom: PaidFrom;
  referenceType: string | null;
  referenceNo: string | null;
  note: string | null;
  createdBy: string | null;
  createdAt: string;
  /** FIX-251: รายการที่พิมพ์เอง — ส่งให้ ADMIN เท่านั้น · ไม่มี = แก้ที่นี่ไม่ได้ (เช่นเงินจากบิล) */
  correctable?: Correctable | null;
  /** FIX-251: ยอดหลังแก้ล่าสุด · `amount` คงเป็นยอดที่บันทึกครั้งแรก เพราะส่วนต่างอยู่ในรายการ "แก้ยอดเงิน" แยกต่างหาก */
  correctedAmount?: number | null;
  /** เงินที่ตา/ยายจ่ายแทนเก๊ะ (บวก) — แถวนี้ `amount` = 0 และ `correctedAmount` เป็นยอดลบของเงินที่จ่าย */
  ownerAmount?: number | null;
}

/** V31 — สรุปยอดรับเงินแยกตาม method สำหรับ "เย็นนี้สรุปสด/โอน" */
export interface PaymentBreakdown {
  cashTotal:          number;
  cashOrderCount:     number;
  transferTotal:      number;
  transferOrderCount: number;
  cardTotal:          number;
  cardOrderCount:     number;
  qrTotal:            number;
  qrOrderCount:       number;
  grandTotal:         number;
  totalOrderCount:    number;
  /** ในยอดรับนี้เป็นค่าซ่อมเท่าไหร่ / กี่งาน (FIX-207) — รวมอยู่ในช่องทางด้านบนแล้ว · backend เก่าไม่ส่ง */
  repairTotal?:       number;
  repairCount?:       number;
  /** ในยอดรับนี้เป็นเงินมัดจำ/จองเครื่องเท่าไหร่ / กี่ใบ (FIX-214) — รวมอยู่ในช่องทางด้านบนแล้ว */
  depositTotal?:      number;
  depositCount?:      number;
  /** มัดจำที่คืนลูกค้าในกะ/ช่วงนี้ (FIX-223) — อยู่ในยอดคืนเงินแล้ว · มัดจำสุทธิ = depositTotal − depositRefundTotal */
  depositRefundTotal?: number | null;
}

export interface CashSessionResponse {
  id: string;
  sessionNo: string;
  registerId: string;
  registerName: string;
  status: SessionStatus;
  openedBy: string;
  openedAt: string;
  openingFloat: number;
  closedBy: string | null;
  closedAt: string | null;
  expectedClose: number | null;
  actualClose: number | null;
  variance: number | null;
  note: string | null;
  /** V31 — null สำหรับ session เก่าก่อน V31 */
  breakdown: PaymentBreakdown | null;
  refundCashTotal: number;
  refundTransferTotal: number;
  refundTotal: number;
  refundCount: number;
  netSalesTotal: number;
  cashInTotal: number;
  payoutTotal: number;
  safeDropTotal: number;
  adjustmentTotal: number;
  financePayoutTotal: number;
  ownerPaidTotal: number;
  movements: CashMovementLine[] | null;
  /** ผลตรวจนับสต็อกของกะ (เปิดร้าน/ปิดร้าน) — ใบสรุปปิดเก๊ะพิมพ์ท้ายใบ (FIX-201) */
  stockCounts?: StockCountResponse[] | null;
}

export interface CashPeriodSummaryResponse {
  fromDate: string;
  toDate: string;
  generatedAt: string;
  registerId: string | null;
  registerName: string;
  sessionCount: number;
  balancedSessionCount: number;
  shortageSessionCount: number;
  overageSessionCount: number;
  breakdown: PaymentBreakdown;
  refundCashTotal: number;
  refundTransferTotal: number;
  refundTotal: number;
  refundCount: number;
  netSalesTotal: number;
  cashInTotal: number;
  payoutTotal: number;
  safeDropTotal: number;
  adjustmentTotal: number;
  financePayoutTotal: number;
  ownerPaidTotal: number;
  openingFloatTotal: number;
  expectedCloseTotal: number;
  actualCloseTotal: number;
  varianceTotal: number;
  shortageTotal: number;
  overageTotal: number;
}

export interface OpenSessionRequest {
  registerId?: string;
  branchId?: string;       // เปิดกะของสาขาไหน (Phase 2C)
  /** เว้นว่าง = ใช้เงินทอนตั้งต้นมาตรฐานของร้าน (FIX-100) */
  openingFloat?: number;
  note?: string;
  stockCount: StockCountRequestPayload;   // FIX-158 บังคับ
}

export interface CloseSessionRequest {
  actualClose: number;
  note?: string;
  stockCount: StockCountRequestPayload;   // FIX-158 บังคับ
}

export interface CashMovementRequest {
  type: CashMovementType;
  amount: number;
  paidFrom?: PaidFrom;
  referenceType?: string;
  referenceNo?: string;
  note?: string;
}

export interface OwnerLedgerEntry {
  id: string;
  createdAt: string;
  paidFrom: PaidFrom;
  amount: number;
  referenceType: string | null;
  referenceNo: string | null;
  note: string | null;
  createdBy: string | null;
}

export interface OwnerLedgerResponse {
  fromDate: string;
  toDate: string;
  totalGrandpa: number;
  totalGrandma: number;
  totalAll: number;
  entries: OwnerLedgerEntry[];
}

export interface CheckoutRequest {
  /** F-03 (FIX-132): idempotency key ต่อตะกร้า — กันปิดบิลซ้ำจาก retry/timeout/กดซ้ำ */
  clientRequestId?: string;
  /** ขายเครื่องที่ลูกค้าจอง/วางมัดจำไว้ (FIX-214) — backend หักยอดมัดจำคงเหลือของใบนี้ */
  depositId?: string;
  /** FIX-230: เปลี่ยนเครื่อง — คืนรายการจากบิลเดิม เงินที่ตกลงคืนเป็นเครดิตบิลนี้ (ไม่มีเงินออกเก๊ะ) */
  exchange?: {
    orderId: string;
    lines: ReturnItemLine[];
    creditAmount: number;
    reason?: string;
    batteryHealth?: number;
  };
  /** เงินสดที่ลูกค้ายื่น (FIX-156) — เฉพาะบิลมีส่วนเงินสด · backend คำนวณทอนเอง */
  tenderedAmount?: number;
  customerId?: string;
  branchId?: string;                 // ขายที่สาขาไหน (Phase 2C)
  cashierProfileId?: string;         // ผู้รับเงินที่แสดงบนเอกสาร (ผู้ทำรายการยัง audit จาก login)
  items: CheckoutLine[];
  paymentMethod: PaymentMethod;
  discountAmount?: number;
  vatAmount?: number;
  paymentReference?: string;
  paymentSlipFileId?: string;        // legacy single slip
  slipFileIds?: string[];            // V31 — multi-slip support
  /** V31 — required when paymentMethod=MIXED; sum must equal grandTotal (±0.01) */
  paymentSplit?: PaymentSplit;
  /** null/undefined = ใบเสร็จปกติ; มีค่า = ออกใบกำกับเต็มรูปพร้อม checkout */
  taxInvoice?: import('@/api/taxInvoice').IssueTaxInvoiceRequest;
  // Installment fields (used only when paymentMethod=INSTALLMENT)
  installmentMonths?: number;
  installmentMonthlyAmount?: number;
  downPaymentAmount?: number;
  downPaymentCashAmount?: number;
  downPaymentTransferAmount?: number;
  /** FIX-226: จ่ายงวดแรก (= installmentMonthlyAmount) พร้อมดาวน์ในบิลเดียว · ไม่ส่ง = ดาวน์อย่างเดียว */
  firstInstallmentPaidToday?: boolean;
  /** V31 — ไฟแนนซ์ที่รับผ่อน (ใช้กับ INSTALLMENT เท่านั้น) */
  financePartner?: FinancePartner;
  note?: string;
  // Walk-in customer (used when customerId not picked — also drives LINE name)
  walkInCustomerName?: string;
  walkInCustomerPhone?: string;
  // Shipping
  shippingFee?: number;
  shippingPartner?: ShippingPartner;
  shippingTrackingNo?: string;
  shippingAddress?: string;
  shippingRecipientName?: string;
  shippingRecipientPhone?: string;
  orderChannel?: OrderChannel;
  shippingPaidFrom?: PaidFrom;     // legacy — deprecated
  shippingFeeGrandpa?: number;     // ค่าส่งของตา (บาท)
  shippingFeeGrandma?: number;     // ค่าส่งของยาย (บาท)
  // ─── เทิร์นเครื่องเก่า (FIX-105) — null = ไม่มีเทิร์น ───
  tradeIn?: TradeInRequest;
}

/** เทิร์นที่จุดขาย — เครื่องเก่าลงสต็อก (ทุน = value) + คิดส่วนต่างเข้า/ออกเก๊ะ (FIX-105) */
export interface TradeInRequest {
  productId: string;               // รุ่นของเครื่องลูกค้า ไม่ใช่ Stock/SKU
  color: string;
  storage: string;
  value: number;                   // มูลค่าตีเทิร์น (= ต้นทุนเครื่องเก่า)
  imei?: string;
  serialNumber?: string;
  condition?: SerializedCondition; // เว้น = SECOND_HAND (มือ 2)
  batteryHealth?: number;
  // สภาพตอนรับเทิร์น (FIX-106)
  hasBox?: boolean;
  hasCharger?: boolean;
  hasWarranty?: boolean;
  needsBattery?: boolean;
  needsScreen?: boolean;
  note?: string;                   // อุปกรณ์อื่นที่ต้องเปลี่ยน / โน้ต
  /** วิธีจ่ายส่วนต่างคืน เมื่อราคาเทิร์นเกินยอดที่ต้องชำระวันนี้ — CASH/TRANSFER */
  diffPayoutMethod?: PaymentMethod;
}

export interface SalesOrderItemResponse {
  id: string;
  variantId: string | null;      // null = รายการพิมพ์เอง (FIX-099)
  sku: string | null;
  productName: string;
  custom?: boolean;              // true = รายการพิมพ์เอง ไม่ผูกสต็อก
  imei: string | null;
  serialNumber: string | null;   // แสดง SN เมื่อไม่มี IMEI (iPad WiFi)
  color: string | null;
  storage: string | null;
  condition: string | null;   // "มือ 1" / "มือ 2" ฯลฯ
  labelPrice: number;
  sellPrice: number;
  quantity: number;
  lineTotal: number;
  /** "จ่ายวันนี้" ในบิลผ่อน ตามที่เลือกจริงตอนคิดเงิน (FIX-122) · null = บิลเก่า → FE เดาแบบเดิม */
  payToday?: boolean | null;
  /** โปรตอนขาย (FIX-217) — ชื่อ + ราคาโปรที่ระบบเสนอ (ก่อนส่วนลดมือ) */
  promotionName?: string | null;
  promoPrice?: number | null;
  /** FIX-230: เครื่องของบรรทัดนี้ + จำนวนที่ลูกค้าคืนแล้ว */
  serialItemId?: string | null;
  returnedQuantity?: number;
}

/** FIX-230: รับคืนบางรายการ */
export interface ReturnItemLine {
  itemId: string;
  quantity: number;
  /** FIX-232: ราคาที่ร้านรับซื้อคืน = ทุนใหม่ของเครื่อง (บังคับบิลขายสด · บิลผ่อนว่าง = ทุนเดิม) — ไม่ใช่เงินออกเก๊ะ */
  buybackCost?: number;
}
export interface ReturnItemsRequest {
  lines: ReturnItemLine[];
  /** FIX-231: ต้องเป็น 0 — รับคืน/ขายคืนร้านไม่มีเงินออกจากเก๊ะ (backend ปฏิเสธถ้ามีค่า) */
  refundAmount: 0;
  /** FIX-232: ที่มาของเครื่องรอบใหม่ (ค่าเริ่ม RETURN_CREDIT) */
  acquisitionType?: 'RETURN_CREDIT' | 'BALLOON_BUYBACK';
  /** FIX-232: สาขาที่รับเครื่องคืนจริง (ไม่ส่ง = สาขาของบิล) */
  branchId?: string;
  reason?: string;
  batteryHealth?: number;
}

/** FIX-230: ประวัติรับคืน/เปลี่ยนเครื่องของบิล */
export interface SalesReturnRecord {
  id: string;
  returnedAt: string;
  kind: 'RETURN' | 'EXCHANGE';
  amount: number;
  refundCash: number | null;
  refundExternal: number | null;
  exchangeBillNo: string | null;
  reason: string | null;
  performedBy: string | null;
  lines: Array<{ itemId: string; productName: string; imei: string | null; quantity: number; lineValue: number }>;
}

export interface SalesOrderResponse {
  id: string;
  billNo: string;
  status: SalesOrderStatus;
  customerId: string | null;
  customerName: string | null;
  customerPhone: string | null;
  branchName?: string | null;        // ขายที่สาขาไหน (Phase 2C)
  subtotal: number;
  discountAmount: number;
  vatAmount: number;
  shippingFee: number;
  grandTotal: number;
  paidAmount: number;
  tradeInValue?: number | null;      // มูลค่าตีเทิร์น (FIX-105)
  tradeInSettlementAmount?: number | null;
  tradeInDifferenceAmount?: number | null; // + ลูกค้าจ่ายร้าน · - ร้านจ่ายลูกค้า
  tradeInDifferenceMethod?: PaymentMethod | null;
  tradeInSerialId?: string | null;   // เครื่องเทิร์นที่ลงสต็อก
  paymentMethod: PaymentMethod | null;
  installmentMonths: number | null;
  installmentMonthlyAmount: number | null;
  downPaymentAmount: number | null;
  /** บิลผ่อน: อุปกรณ์จ่ายวันนี้ที่บันทึกตอนปิดบิล (FIX-209) · null = บิลเก่า ให้เดาจากรายการ */
  addOnTodayAmount?: number | null;
  /** บิลผ่อน: ส่วนลดที่หักจากยอดจ่ายวันนี้ (FIX-209) · บิลเก่า = 0 */
  todayDiscountAmount?: number | null;
  /** บิลผ่อน: งวดแรกที่จ่ายพร้อมดาวน์ (FIX-226) · null = ไม่ได้จ่าย (ไม่รวมใน paidAmount) */
  firstInstallmentAmount?: number | null;
  /** มัดจำ/จองเครื่องที่ลูกค้าจ่ายไว้ก่อน หักในบิลนี้ (FIX-214) · null = ไม่มี */
  depositAppliedAmount?: number | null;
  depositNo?: string | null;
  /** FIX-230: เงินที่คืนลูกค้าแล้ว (รวมเครดิตที่โอนไปบิลใหม่) · null = ไม่เคยคืน */
  returnedAmount?: number | null;
  /** FIX-230: คืนเงินได้อีกสูงสุด = เงินที่ลูกค้าจ่ายจริง − ที่คืนแล้ว (ไม่รวมเครดิตเทิร์น) */
  refundableAmount?: number | null;
  /** FIX-230: บิลนี้ใช้เครดิตเปลี่ยนเครื่องจากบิลเดิม */
  exchangeCreditAmount?: number | null;
  exchangeFromBillNo?: string | null;
  paymentSlipUrl: string | null;
  shippingPartner: ShippingPartner | null;
  shippingTrackingNo: string | null;
  shippingAddress: string | null;
  shippingRecipientName: string | null;
  shippingRecipientPhone: string | null;
  orderChannel: OrderChannel | null;
  shippingPaidFrom: PaidFrom | null;
  shippingFeeGrandpa: number;
  shippingFeeGrandma: number;
  // ─── V31 — Payment breakdown ──────────────────────────────────
  cashAmount: number;
  tenderedAmount?: number | null;   // เงินที่ลูกค้ายื่น (FIX-156)
  changeAmount?: number | null;     // เงินทอน (snapshot backend)
  transferAmount: number;
  cardAmount: number;
  qrAmount: number;
  // V31 — multi-slip URLs (populated only on detail response)
  slipUrls: string[] | null;
  // ─── V31 — Finance partner ────────────────────────────────────
  financePartner: FinancePartner | null;
  financePayoutAmount: number | null;
  financePayoutStatus: FinancePayoutStatus | null;
  financePayoutReceivedAt: string | null;
  financePayoutReference: string | null;
  cashSessionId: string | null;
  note: string | null;
  createdBy: string;
  cashierName: string;
  createdAt: string;
  closedAt: string | null;
  saleDate?: string;                    // วันขายสำหรับประวัติ/รายงาน; fallback closedAt/createdAt ระหว่าง rolling deploy
  taxInvoiceNo: string | null;
  taxInvoiceIssuedAt: string | null;
  creditNoteNo: string | null;
  creditNoteIssuedAt: string | null;
  /** FIX-251: ADMIN แก้ยอดเงินบิลนี้มาแล้วกี่ครั้ง */
  correctionCount?: number;
  /** FIX-251: ส่งยอดใหม่ไประบบสินเชื่อแล้ว ยังไม่รู้ผล — ห้ามแก้ซ้ำ ยกเลิก หรือรับคืน */
  correctionPending?: boolean;
  items: SalesOrderItemResponse[];
}

export interface SavedShippingAddress {
  id: string;
  recipientName: string;
  recipientPhone: string;
  address: string;
}

export interface CashierProfile {
  id: string;
  name: string;
}

export interface ShippingAddressInput {
  recipientName: string;
  recipientPhone: string;
  address: string;
}

// ─── Phase 6: Reports ─────────────────────────────────────────────────────

export interface SalesSummaryResponse {
  fromDate: string;
  toDate: string;
  totalOrders: number;
  totalItems: number;
  totalRevenue: number;
  bookedSales: number;             // ยอดขายตามบิล (รวมยอดผ่อนเต็ม) — F-14
  cashCollected: number;           // เก็บชำระแล้ว ณ วันขาย (ผ่อน = เฉพาะดาวน์) — F-14
  uncollectedInstallment: number;  // ยอดผ่อนค้างจากบิลในช่วงนี้ — F-14
  totalCost: number;
  totalProfit: number;
  shippingExpense: number;   // ค่าส่งที่จ่ายออก (รายจ่าย — หักจากกำไรแล้ว)
  avgOrderValue: number;
  profitMargin: number;
  repairCount: number;
  /** เงินค่าซ่อมสุทธิที่รับจริงในช่วง (มัดจำ + ส่วนที่เหลือ − คืน) — FIX-207 */
  repairRevenue: number;
  /** ค่าจ้างช่างนอกของงานที่รับคืนในช่วง (หักกำไรแล้ว) — FIX-207 */
  repairOutsourceCost?: number;
}

export interface DailySalesPoint {
  date: string;
  orderCount: number;
  itemCount: number;
  /** ขายสินค้า + ค่าซ่อมสุทธิ (FIX-207) */
  revenue: number;
  profit: number;
  repairRevenue?: number;
}

export interface TopProductRow {
  variantId: string | null;   // null = รายการพิมพ์เอง (จัดกลุ่มตามชื่อ) — FIX-099
  sku: string | null;
  productName: string;
  color: string | null;
  storage: string | null;
  qtySold: number;
  revenue: number;
  profit: number;
}

// ─── สรุปใบเสร็จส่งบัญชี (FIX-192) ───────────────────────────────────────
export type ReceiptType = 'DOWN_PAYMENT' | 'INSTALLMENT' | 'SALE' | 'REPAIR' | 'DEPOSIT';
/** ช่องทางที่กรองได้ในรายงานส่งบัญชี — null = ทั้งหมด */
export type ReceiptMethodFilter = 'CASH' | 'TRANSFER' | 'CARD' | 'QR';

export interface AccountingReceiptRow {
  seq: number;
  documentNo: string;
  type: ReceiptType;
  typeLabel: string;
  amount: number;
  preVat: number;
  vat: number;
  paidAt: string | null;
  account: string;
  method: PaymentMethod | null;
  methodLabel: string;
  counterparty: string | null;
  note: string | null;
  refunded: boolean;
}

export interface AccountingMethodTotal {
  method: PaymentMethod | null;
  label: string;
  count: number;
  total: number;
}

export interface AccountingTypeTotal {
  type: ReceiptType;
  label: string;
  count: number;
  total: number;
}

export interface AccountingReceiptTotals {
  receiptCount: number;
  receivedTotal: number;
  preVatTotal: number;
  vatTotal: number;
  byMethod: AccountingMethodTotal[];
  byType: AccountingTypeTotal[];
}

export interface AccountingExpenseSummary {
  refundCashTotal: number;
  refundTransferTotal: number;
  refundCount: number;
  shippingPayoutTotal: number;
  ownerShippingTotal: number;
  expensePayoutTotal: number;
  tradeInPayoutCashTotal: number;
  tradeInPayoutTransferTotal: number;
  payoutCount: number;
  total: number;
}

export interface AccountingReceiptReport {
  fromDate: string;
  toDate: string;
  generatedAt: string;
  shopName: string;
  legalName: string;
  scopeLabel: string;
  methodFilter: ReceiptMethodFilter | null;
  methodFilterLabel: string;
  repairIncluded: boolean;
  totals: AccountingReceiptTotals;
  expenses: AccountingExpenseSummary;
  netTotal: number;
  rowCount: number;
  rowLimit: number;
  rows: AccountingReceiptRow[];
}

export interface PaymentMethodSummary {
  method: PaymentMethod;
  orderCount: number;
  total: number;
}

export interface InventoryValueResponse {
  totalUnits: number;
  activeVariants: number;
  totalCostValue: number;
  totalSellValue: number;
  potentialProfit: number;
}

// ─── Phase 7 ──────────────────────────────────────────────────────────────

export interface InStockItem {
  id: string;
  variantId: string;
  sku: string;
  productName: string;
  imei: string | null;
  serialNumber: string;
  color: string | null;
  storage: string | null;
  sellingPrice: number;
  warrantyTerms: string | null;
  warrantyExpire: string | null;
  receivedAt: string;
  /** อุปกรณ์เสริมตามหมวด — บิลผ่อน default "จ่ายวันนี้" (FIX-198) */
  accessory?: boolean;
  installmentPlans?: PosInstallmentPlan[] | null;
  /** FIX-217: sellingPrice/installmentPlans เป็นราคาโปรแล้ว · promotion.originalPrice = ราคาปกติ */
  promotion?: PromoInfo | null;
}

// ─── Repair Tickets (รับซ่อม/เคลมเครื่องลูกค้า) ─────────────────────────────

export type RepairStatus = 'RECEIVED' | 'IN_PROGRESS' | 'DONE' | 'PICKED_UP' | 'CANCELLED';

/** เงินที่รับ/คืนของงานซ่อม (FIX-251) */
export type RepairPaymentLine = DeviceDepositPaymentLine & { id: string };

export interface RepairTicket {
  id: string;
  ticketNo: string;
  status: RepairStatus;
  customerId: string | null;
  customerName: string;
  customerPhone: string | null;
  deviceBrand: string | null;
  deviceModel: string;
  deviceColor: string | null;
  imei: string | null;
  serialNumber: string | null;
  screenCode: string | null;
  reportedSymptom: string;
  workDescription: string | null;
  estimatedCost: number | null;
  repairCost: number;
  depositAmount: number;
  balanceDue: number;
  outsourced: boolean;             // ส่งซ่อมช่างนอก (FIX-093)
  technicianName: string | null;   // ชื่อช่าง
  outsourceCost: number | null;    // ราคาส่งซ่อม (ต้นทุนจ่ายช่าง)
  paymentMethod: PaymentMethod | null;
  receivedBy: string;
  receivedAt: string;
  doneAt: string | null;
  pickedUpAt: string | null;
  note: string | null;
  createdAt: string;
  /** การรับประกัน (FIX-225): รหัส / ข้อความ / หมดวันไหน (ยังไม่รับเครื่อง = null) */
  warranty?: 'NONE' | 'M1' | 'M3' | 'M6' | 'Y1' | null;
  warrantyLabel?: string | null;
  warrantyUntil?: string | null;
  /** อะไหล่ที่ใช้ในงานนี้ (FIX-235) — unitCost = null สำหรับพนักงานหน้าร้าน */
  parts?: RepairTicketPart[];
  partsTotal?: number;
  /** FIX-251: backend ส่งให้ ADMIN · ไม่มี = ไม่มีปุ่มแก้ */
  payments?: RepairPaymentLine[];
}

export interface CreateRepairRequest {
  customerId?: string;
  customerName: string;
  customerPhone?: string;
  deviceBrand?: string;
  deviceModel: string;
  deviceColor?: string;
  imei?: string;
  serialNumber?: string;
  screenCode?: string;
  reportedSymptom: string;
  estimatedCost?: number;
  depositAmount?: number;
  /** วิธีรับมัดจำ (FIX-194) — ไม่ระบุ = เงินสดเข้าเก๊ะ */
  depositPaymentMethod?: PaymentMethod;
  outsourced?: boolean;            // ส่งซ่อมช่างนอก (FIX-093)
  technicianName?: string;
  outsourceCost?: number;
  note?: string;
  /** การรับประกัน (FIX-225) */
  warranty?: 'NONE' | 'M1' | 'M3' | 'M6' | 'Y1';
}

export interface UpdateRepairStatusRequest {
  status: RepairStatus;
  repairCost?: number;
  workDescription?: string;
  /** PICKED_UP: วิธีรับเงินที่เหลือ/คืนมัดจำส่วนเกิน · CANCELLED: วิธีคืนมัดจำ */
  paymentMethod?: PaymentMethod;
  /** CANCELLED: true = ร้านเก็บมัดจำ (นับเป็นรายได้) · false = คืนลูกค้า (FIX-207) */
  keepDeposit?: boolean;
  /** DONE (FIX-235): อะไหล่ที่ใช้ทั้งหมด — ตั้งรายการใหม่ทั้งชุด (ตัด/คืนสต็อกตามส่วนต่าง) · ไม่ส่ง = ไม่แตะรายการเดิม */
  parts?: RepairPartLine[];
}

/** แก้ไข/เพิ่มข้อมูลใบซ่อมระหว่างทาง (partial) */
export interface UpdateRepairRequest {
  customerName?: string;
  customerPhone?: string;
  deviceBrand?: string;
  deviceModel?: string;
  deviceColor?: string;
  imei?: string;
  serialNumber?: string;
  screenCode?: string;
  reportedSymptom?: string;
  workDescription?: string;
  estimatedCost?: number;
  repairCost?: number;
  depositAmount?: number;
  /** วิธีรับ/คืนส่วนต่างเมื่อแก้มัดจำ (FIX-207) */
  depositPaymentMethod?: PaymentMethod;
  outsourced?: boolean;            // ส่งซ่อมช่างนอก (FIX-093)
  technicianName?: string;
  outsourceCost?: number;
  note?: string;
  /** การรับประกัน (FIX-225) */
  warranty?: 'NONE' | 'M1' | 'M3' | 'M6' | 'Y1';
}

export interface WarrantyLookup {
  id: string;
  imei: string | null;
  serialNumber: string;
  status: SerializedStatus;
  productName: string;
  sku: string;
  color: string | null;
  storage: string | null;
  purchasePrice: number | null;
  purchasePriceCode: string | null;   // รหัสต้นทุน (แสดงให้ STAFF)
  sellingPrice: number;
  receivedAt: string;
  soldAt: string | null;
  warrantyExpire: string | null;
  warrantyTerms: string | null;
  daysUntilExpire: number | null;
  isWarrantyActive: boolean | null;
  soldOnBill: string | null;
}

/** Source of truth กลางของข้อมูลหน้าร้าน เอกสารภาษี และใบจัดส่ง. */
export interface StoreProfile {
  version: number;
  shopName: string;
  receiptAddress: string;
  receiptPhone: string;
  website: string;
  legalName: string;
  branchLabel: string;
  taxAddress: string;
  taxId: string;
  taxPhone: string;
  shippingSenderName: string;
  shippingAddressLine1: string;
  shippingAddressLine2: string;
  shippingPhone: string;
  tiktok: string;
  facebook: string;
  /** บังคับกรอกประวัติอะไหล่ iPhone มือ 2 ก่อนเข้าสต็อก (FIX-248) */
  partsRequired?: boolean;
  updatedBy: string;
  updatedAt: string | null;
}

export type UpdateStoreProfileRequest = Omit<StoreProfile, 'updatedBy' | 'updatedAt'>;

// ─── จองเครื่อง / มัดจำสั่งเครื่อง (FIX-214) ───────────────────────────────
export type DeviceDepositKind = 'RESERVE' | 'ORDER';
export type DeviceDepositStatus = 'WAITING_ARRIVAL' | 'READY' | 'COMPLETED' | 'CANCELLED';

export interface DeviceDepositPaymentLine {
  id?: string;
  kind: 'RECEIVE' | 'REFUND';
  amount: number;
  method: PaymentMethod;
  paidAt: string;
  createdBy: string | null;
  note: string | null;
  /** FIX-251: ส่งให้ ADMIN เท่านั้น */
  correctable?: Correctable | null;
  /** ยอดแยก เมื่อแก้ให้จ่ายหลายวิธี */
  cash?: number;
  transfer?: number;
  card?: number;
  qr?: number;
}

export interface DeviceDeposit {
  id: string;
  depositNo: string;
  kind: DeviceDepositKind;
  /** "จองแล้ว" / "วางมัดจำแล้ว" */
  kindLabel: string;
  status: DeviceDepositStatus;
  branchName: string | null;
  customerName: string;
  customerPhone: string | null;
  productId: string;
  productName: string;
  productBrand?: string | null;
  variantId: string | null;
  sku: string | null;
  serialItemId: string | null;
  stockCode: string | null;
  deviceColor: string | null;
  deviceStorage: string | null;
  condition: SerializedCondition | null;
  imei: string | null;
  serialNumber: string | null;
  /** ราคาที่ตกลงกับลูกค้า */
  agreedPrice: number;
  paidTotal: number;
  refundedTotal: number;
  /** มัดจำที่ร้านถืออยู่ = รับ − คืน */
  balance: number;
  /** ยอดคงเหลือที่ลูกค้าต้องจ่าย = ราคาตกลง − balance */
  remaining: number;
  /** FIX-239: ที่ลูกค้าต้องจ่ายวันรับเครื่อง — ผ่อน = ดาวน์ − มัดจำ · สด = remaining */
  dueAtSale: number;
  /** FIX-239: ราคาขายของเครื่องตอนนี้ (null = ยังไม่มีเครื่องจริง) — ไว้เทียบกับราคาตกลง */
  listPrice: number | null;
  /** FIX-239: ลูกค้าจะผ่อน — null ทั้ง 3 ช่อง = ซื้อสด */
  installmentDown: number | null;
  installmentMonths: number | null;
  installmentMonthly: number | null;
  expectedDate: string | null;
  /** แหล่งที่มาของเครื่องที่สั่ง (มัดจำสั่งเครื่อง) — FIX-215 */
  sourceName: string | null;
  note: string | null;
  createdBy: string | null;
  createdAt: string;
  arrivedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
  billNo: string | null;
  appliedAmount: number | null;
  payments: DeviceDepositPaymentLine[];
}

export type DepositMethod = 'CASH' | 'TRANSFER' | 'CARD' | 'QR';

/** แผนผ่อนที่ตกลงตอนจอง (FIX-239) — ราคาที่ตกลง = ราคาเต็มเสมอ · มัดจำรวมไม่เกินดาวน์ */
export interface DepositInstallmentPlan {
  down: number;
  months: number;
  monthly: number;
}

export interface ReserveDeviceRequest {
  serialItemId: string;
  customerName: string;
  customerPhone?: string;
  agreedPrice?: number;
  amount: number;
  method: DepositMethod;
  note?: string;
  /** null/undefined = ซื้อสด (FIX-239) */
  installment?: DepositInstallmentPlan | null;
}

export interface OrderDeviceRequest {
  productId: string;
  color: string;
  storage: string;
  condition: SerializedCondition;
  imei?: string;
  serialNumber?: string;
  customerName: string;
  customerPhone?: string;
  agreedPrice: number;
  amount: number;
  method: DepositMethod;
  expectedDate?: string;
  note?: string;
  branchId?: string;
  /** แหล่งที่มา — ไม่บังคับ · ชื่อใหม่ถูกจำเข้ารายการให้อัตโนมัติ (FIX-215) */
  source?: string;
  installment?: DepositInstallmentPlan | null;
}

/** แก้ใบมัดจำ/จอง (FIX-215) — สเปก/IMEI/วันที่/แหล่งที่มา มีผลเฉพาะมัดจำสั่งเครื่องที่รอเครื่องถึง */
export interface UpdateDepositRequest {
  customerName: string;
  customerPhone?: string;
  agreedPrice: number;
  note?: string;
  color?: string;
  storage?: string;
  condition?: SerializedCondition;
  imei?: string;
  serialNumber?: string;
  expectedDate?: string;
  source?: string;
  /** ส่ง null = เปลี่ยนเป็นซื้อสด (FIX-239) */
  installment?: DepositInstallmentPlan | null;
}

/**
 * เครื่องถึงร้าน (FIX-216) — field ชุดเดียวกับเครื่อง 1 แถวในหน้ารับเข้า · backend รับเข้าด้วยเส้นทางเดียวกัน
 * source = "ซื้อมาจาก" ของล็อต
 */
export interface DepositArrivalRequest {
  imei?: string;
  serialNumber?: string;
  color?: string;
  storage?: string;
  condition?: SerializedCondition;
  batteryHealth?: number;
  purchasePrice?: number;
  sellingPrice?: number;
  modelNumber?: string;
  deviceNetwork?: string;
  acquisitionType?: AcquisitionType;
  warrantyTerms?: string;
  warrantyExpire?: string;
  hasBox?: boolean;
  hasCharger?: boolean;
  imageUrls?: string[];
  downPayment?: number;
  installmentTerms?: string;
  installmentPromo?: string;
  source?: string;
  note?: string;
  /** ผลตรวจสภาพมือสอง (FIX-220) — ชุดเดียวกับหน้ารับเข้า */
  check?: DeviceCheck;
  /** ประวัติอะไหล่ iPhone มือ 2 (FIX-248) — undefined = ไม่แตะ · บังคับเขียนช่องนี้เสมอ กันลืมส่ง */
  parts: PartsHistoryRequest | undefined;
}


// ─── อะไหล่ซ่อม / ค่าแรง (FIX-235) ─────────────────────────────────────────
/** cost/profit = null สำหรับพนักงานหน้าร้าน (backend ตัดให้) */
export interface RepairPart {
  id: string;
  groupId: string;
  name: string;
  grade: string | null;
  cost: number | null;
  partPrice: number;
  laborPrice: number;
  /** ราคาเปลี่ยนรวม = ราคาอะไหล่ + ค่าแรง (ราคาที่บอกลูกค้า) */
  replacePrice: number;
  profit: number | null;
  quantity: number;
  note: string | null;
  sortOrder: number;
  /** รับประกันหลังเปลี่ยน เช่น "3 เดือน" — null = ไม่ระบุ (FIX-237) */
  warranty: string | null;
}

export interface RepairPartGroup {
  id: string;
  name: string;
  general: boolean;
  note: string | null;
  parts: RepairPart[];
}

export type RepairPartMovementType = 'RECEIVE' | 'ADJUST' | 'USE' | 'RETURN';

export interface RepairPartMovement {
  id: string;
  type: RepairPartMovementType;
  quantityChange: number;
  quantityAfter: number;
  unitCost: number | null;
  ticketNo: string | null;
  note: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface RepairTicketPart {
  partId: string;
  partName: string;
  quantity: number;
  unitReplacePrice: number;
  lineTotal: number;
  unitCost: number | null;
}

export interface RepairPartLine {
  partId: string;
  quantity: number;
}

export interface CreateRepairPartGroupRequest {
  name: string;
  general: boolean;
  note?: string;
  withStandardParts: boolean;
  copyFromGroupId?: string;
}

export interface RepairPartRequest {
  groupId: string;
  name: string;
  grade?: string;
  cost: number;
  partPrice: number;
  laborPrice: number;
  note?: string;
  initialQuantity?: number;
  warranty?: string;
}

/** สัญญาผ่อนหน้าร้าน (= บิลขายแบบผ่อน) พร้อมยอดจ่ายแล้ว/คงเหลือ (FIX-244) */
export interface InstallmentAccount {
  orderId: string;
  billNo: string;
  soldAt: string | null;
  customerId: string | null;
  customerName: string | null;
  customerPhone: string | null;
  device: string | null;
  imei: string | null;
  /** false = บิลไม่มีค่างวด/จำนวนงวด → ยอดต่างๆ เป็น null กรอกเอง */
  computable: boolean;
  monthly: number | null;
  months: number | null;
  financed: number | null;
  firstPaid: number | null;
  paid: number | null;
  installmentsPaid: number | null;
  installmentsLeft: number | null;
  nextNo: number | null;
  remaining: number | null;
  /** ยอดให้ครบงวดถัดไป 1 งวด (หักที่จ่ายไว้บางส่วนแล้ว) */
  dueNow: number | null;
  closed: boolean;
  /** บิลค่างวดเก่าเบอร์เดียวกันที่ยังไม่ผูกสัญญา — ยอด "จ่ายแล้ว" ยังไม่นับ */
  unlinkedCount: number;
  unlinkedTotal: number;
  payments: InstallmentCollectionLine[];
}

export interface InstallmentCollectionLine {
  orderId: string;
  billNo: string;
  paidAt: string | null;
  amount: number;
  paymentMethod: string | null;
  status: string | null;
  note: string | null;
}
