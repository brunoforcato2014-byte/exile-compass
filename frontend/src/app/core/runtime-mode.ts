export function standaloneMode(): boolean {
  const config = globalThis as typeof globalThis & { __EXILE_COMPASS_STANDALONE__?: boolean };
  return config.__EXILE_COMPASS_STANDALONE__ === true ||
    (typeof location !== 'undefined' && new URLSearchParams(location.search).get('standalone') === '1');
}
