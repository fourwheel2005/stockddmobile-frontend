import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../client';
import { inventoryApi } from '../inventory';

describe('inventoryApi parts history (FIX-248)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('asks the server for the phones not checked yet', async () => {
    vi.spyOn(api, 'get').mockResolvedValue({ data: { content: [] } });
    await inventoryApi.listSerials({ partsUnchecked: true, page: 0 });
    expect(api.get).toHaveBeenCalledWith('/inventory/serials', { params: { partsUnchecked: true, page: 0 } });
  });

  it('sends the check with "back to stock", and no body without one', async () => {
    vi.spyOn(api, 'post').mockResolvedValue({ data: {} });
    const parts = { items: [{ part: 'BATTERY' as const, status: 'GENUINE' as const, note: null }] };
    await inventoryApi.backToStock('a', parts);
    await inventoryApi.backToStock('b');
    expect(api.post).toHaveBeenNthCalledWith(1, '/inventory/serials/a/back-to-stock', { parts });
    expect(api.post).toHaveBeenNthCalledWith(2, '/inventory/serials/b/back-to-stock', undefined);
  });
});
