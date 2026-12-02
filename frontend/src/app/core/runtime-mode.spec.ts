import { vi } from 'vitest';

describe('standalone session mode', () => {
  it('keeps the initial standalone choice after Angular navigation removes the query', async () => {
    const original = location.href;
    const config = globalThis as typeof globalThis & { __EXILE_COMPASS_STANDALONE__?: boolean };
    const previous = config.__EXILE_COMPASS_STANDALONE__;
    try {
      config.__EXILE_COMPASS_STANDALONE__ = false;
      history.replaceState({}, '', '/?standalone=1');
      vi.resetModules();
      const { standaloneMode } = await import('./runtime-mode');
      expect(standaloneMode()).toBe(true);
      history.replaceState({}, '', '/builds');
      expect(standaloneMode()).toBe(true);
    } finally {
      history.replaceState({}, '', original);
      config.__EXILE_COMPASS_STANDALONE__ = previous;
      vi.resetModules();
    }
  });
});
