import { describe, expect, it } from 'vitest';
import { partsRuleOf } from '../usePartsRule';

const base = { enabled: true, typed: 'iPhone 13', asked: 'iPhone 13', pending: false, failed: false, data: ['BATTERY' as const], required: false };

describe('partsRuleOf (FIX-248)', () => {
  it('gives the parts once the answer is for the name on the screen', () => {
    expect(partsRuleOf(base)).toEqual({ supported: ['BATTERY'], required: false, loading: false, failed: false });
  });

  it('is loading while the name is still being typed, never showing the parts of the old name', () => {
    const r = partsRuleOf({ ...base, typed: 'iPhone 13 Pro' });
    expect(r.loading).toBe(true);
    expect(r.supported).toEqual([]);
  });

  it('is loading until an answer comes, also while the browser is offline', () => {
    expect(partsRuleOf({ ...base, pending: true, data: undefined }).loading).toBe(true);
  });

  it('says that it failed instead of "no parts"', () => {
    expect(partsRuleOf({ ...base, failed: true, data: undefined })).toMatchObject({ failed: true, loading: false });
  });

  it('asks nothing for a new phone or an empty name', () => {
    const none = { supported: [], loading: false, failed: false };
    expect(partsRuleOf({ ...base, enabled: false, pending: true })).toMatchObject(none);
    expect(partsRuleOf({ ...base, typed: '', asked: '', pending: true, data: undefined })).toMatchObject(none);
  });
});
