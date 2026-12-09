import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DRAFT_PREFIX, DRAFT_TTL_MS, clearDrafts, draftKey, readDraft, removeDraft, reviveDraft, sameJson, writeDraft,
} from '../draftStorage';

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
let store: MemoryStorage;

beforeEach(() => {
  store = new MemoryStorage();
  g.window = { sessionStorage: store };
});
afterEach(() => { delete g.window; });

describe('draftKey', () => {
  it('scopes by user and needs a user', () => {
    expect(draftKey('u1', 'pos.cart')).toBe(`${DRAFT_PREFIX}u1:pos.cart`);
    expect(draftKey(null, 'pos.cart')).toBeNull();
    expect(draftKey('u1', '')).toBeNull();
  });
});

describe('read/write/remove', () => {
  it('round-trips JSON values', () => {
    const k = draftKey('u1', 'pos.cart');
    writeDraft(k, [{ sku: 'A', sellPrice: 12900 }]);
    expect(readDraft(k)).toEqual([{ sku: 'A', sellPrice: 12900 }]);
    removeDraft(k);
    expect(readDraft(k)).toBeUndefined();
  });

  it('drops drafts older than the TTL', () => {
    const k = draftKey('u1', 'x');
    writeDraft(k, 'hello', 1_000);
    expect(readDraft(k, 1_000 + DRAFT_TTL_MS - 1)).toBe('hello');
    expect(readDraft(k, 1_000 + DRAFT_TTL_MS + 1)).toBeUndefined();
    expect(store.length).toBe(0);
  });

  it('drops corrupt entries instead of throwing', () => {
    const k = draftKey('u1', 'x')!;
    store.setItem(k, '{not json');
    expect(readDraft(k)).toBeUndefined();
    store.setItem(k, JSON.stringify({ nope: 1 }));
    expect(readDraft(k)).toBeUndefined();
    expect(store.length).toBe(0);
  });

  it('does nothing without storage or key', () => {
    delete g.window;
    expect(() => writeDraft('k', 1)).not.toThrow();
    expect(readDraft('k')).toBeUndefined();
    g.window = { sessionStorage: store };
    writeDraft(null, 1);
    expect(store.length).toBe(0);
  });

  it('survives a full storage', () => {
    store.setItem = () => { throw new Error('QuotaExceededError'); };
    expect(() => writeDraft(draftKey('u1', 'x'), 'big')).not.toThrow();
  });
});

describe('clearDrafts', () => {
  it('clears one user only, or one screen of that user', () => {
    writeDraft(draftKey('u1', 'pos.cart'), [1]);
    writeDraft(draftKey('u1', 'repair.intake'), 'a');
    writeDraft(draftKey('u2', 'pos.cart'), [2]);
    store.setItem('other-app-key', 'keep');

    clearDrafts('u1', 'pos.');
    expect(readDraft(draftKey('u1', 'pos.cart'))).toBeUndefined();
    expect(readDraft(draftKey('u1', 'repair.intake'))).toBe('a');

    clearDrafts('u1');
    expect(readDraft(draftKey('u1', 'repair.intake'))).toBeUndefined();
    expect(readDraft(draftKey('u2', 'pos.cart'))).toEqual([2]);
    expect(store.getItem('other-app-key')).toBe('keep');
  });
});

describe('reviveDraft', () => {
  it('accepts values of the same kind', () => {
    expect(reviveDraft('abc', '')).toBe('abc');
    expect(reviveDraft(5, 0)).toBe(5);
    expect(reviveDraft(true, false)).toBe(true);
    expect(reviveDraft([1, 2], [])).toEqual([1, 2]);
  });

  it('rejects a different kind or a non-finite number', () => {
    expect(reviveDraft('5', 0)).toBeUndefined();
    expect(reviveDraft({}, [])).toBeUndefined();
    expect(reviveDraft([], {})).toBeUndefined();
    expect(reviveDraft(null, '')).toBeUndefined();
    expect(reviveDraft(undefined, '')).toBeUndefined();
  });

  it('fills fields an older draft did not have', () => {
    expect(reviveDraft({ cash: 100 }, { cash: 0, transfer: 0 })).toEqual({ cash: 100, transfer: 0 });
  });

  it('takes anything when the initial value is null', () => {
    expect(reviveDraft({ id: 'c1' }, null)).toEqual({ id: 'c1' });
    expect(reviveDraft(null, null)).toBeNull();
  });
});

describe('sameJson', () => {
  it('compares by value', () => {
    expect(sameJson({ a: [1] }, { a: [1] })).toBe(true);
    expect(sameJson('', '')).toBe(true);
    expect(sameJson({ a: 1 }, { a: 2 })).toBe(false);
  });
});
