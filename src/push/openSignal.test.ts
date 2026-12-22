import { describe, expect, it, vi } from 'vitest';

import { onOpenMessagesRequest, requestOpenMessages } from './openSignal';

describe('permintaan membuka layar pesan', () => {
  it('menyimpan ketukan sebelum UI siap, lalu menyampaikannya sekali', () => {
    requestOpenMessages();
    const first = vi.fn();
    const stopFirst = onOpenMessagesRequest(first);
    expect(first).toHaveBeenCalledTimes(1);
    stopFirst();

    const second = vi.fn();
    const stopSecond = onOpenMessagesRequest(second);
    expect(second).not.toHaveBeenCalled();
    requestOpenMessages();
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalledTimes(1);
    stopSecond();
  });
});
