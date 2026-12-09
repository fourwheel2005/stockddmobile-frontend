import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

// SSR ของ zustand อ่าน state เริ่มต้นเสมอ → จำลองผู้ใช้ที่ login อยู่ตรงๆ
vi.mock('@/stores/authStore', () => ({
  useAuthStore: (select: (s: { user: { id: string } | null }) => unknown) => select({ user: { id: 'u1' } }),
}));
import { draftKey, writeDraft } from '@/lib/draft/draftStorage';
import { useDraftState } from '../useDraftState';

class MemoryStorage implements Storage {
  private m = new Map<string, string>();
  get length() { return this.m.size; }
  clear() { this.m.clear(); }
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  removeItem(k: string) { this.m.delete(k); }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
}

const g = globalThis as unknown as { window?: { sessionStorage: Storage } };

function Probe<T>({ k, initial, revive }: { k: string | null; initial: T; revive?: (v: T) => T | undefined }) {
  const [v] = useDraftState<T>(k, initial, { revive });
  return <span>{JSON.stringify(v)}</span>;
}
const html = (el: React.ReactElement) => renderToStaticMarkup(el).replace(/^<span>|<\/span>$/g, '').replace(/&quot;/g, '"');

beforeEach(() => {
  g.window = { sessionStorage: new MemoryStorage() };
});
afterEach(() => { delete g.window; });

describe('useDraftState', () => {
  it('starts from the initial value when there is no draft', () => {
    expect(html(<Probe k="pos.note" initial="" />)).toBe('""');
  });

  it('restores what was typed before the refresh', () => {
    writeDraft(draftKey('u1', 'pos.cart'), [{ sku: 'A', sellPrice: 38900 }]);
    expect(html(<Probe k="pos.cart" initial={[]} />)).toBe('[{"sku":"A","sellPrice":38900}]');
  });

  it("never shows another user's draft", () => {
    writeDraft(draftKey('u2', 'pos.note'), 'ของคนอื่น');
    expect(html(<Probe k="pos.note" initial="" />)).toBe('""');
  });

  it('ignores a draft of the wrong shape and honours revive', () => {
    writeDraft(draftKey('u1', 'pos.discount'), 'abc');
    expect(html(<Probe k="pos.discount" initial={0} />)).toBe('0');
    writeDraft(draftKey('u1', 'pos.method'), 'BITCOIN');
    expect(html(<Probe k="pos.method" initial="CASH"
      revive={(v: string) => (['CASH', 'TRANSFER'].includes(v) ? v : undefined)} />)).toBe('"CASH"');
  });

  it('does not read storage when the key is null', () => {
    writeDraft(draftKey('u1', 'x'), 'saved');
    expect(html(<Probe k={null} initial="fresh" />)).toBe('"fresh"');
  });
});
