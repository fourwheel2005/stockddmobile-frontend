/**
 * หน้าที่จะพากลับหลัง login (FIX-242) — session หมดอายุกลางงาน → เด้งไป login → login เสร็จกลับหน้าเดิม
 * (ร่างที่กรอกค้างไว้รอใน sessionStorage อยู่แล้ว) · รับเฉพาะ path ภายในแอป กัน open redirect
 */
export function safeReturnPath(raw: string | null | undefined): string | null {
  if (!raw) return null;
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return null;
  if (raw === '/login' || raw.startsWith('/login?') || raw.startsWith('/login/')) return null;
  return raw;
}

/** URL หน้า login ที่จำหน้าปัจจุบันไว้ เช่น `/login?next=%2Fpos%3Ftab%3Dx` */
export function loginUrlFor(path: string, search = ''): string {
  const next = safeReturnPath(`${path}${search}`);
  return next ? `/login?next=${encodeURIComponent(next)}` : '/login';
}
