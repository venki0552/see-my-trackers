/** ISOLATED-world relay: forwards tagged probe events to the background. */
declare const __TEST__: boolean;
(() => {
  const TAG = '__smt_v1__';
  const api: typeof chrome = ((globalThis as any).browser ?? (globalThis as any).chrome) as typeof chrome;
  // Kinds the page-world probe may send. Anything on this channel can be imitated by the page itself,
  // so facts the background must be able to trust are established here, in the isolated world.
  const KINDS = new Set(['consent', 'cmp', 'fingerprint']);
  const isTop = (() => { try { return window.top === window; } catch { return false; } })();

  // ---- what the site had stored before any of its scripts ran (a returning visitor's choice) ----
  const cookieIn = (cookies: string, name: string): string | null => {
    for (const part of cookies.split(';')) {
      const i = part.indexOf('=');
      if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
    }
    return null;
  };
  const readCookies = (): string => { try { return String(document.cookie); } catch { return ''; } };
  const readStorage = (key: string): string | null => { try { return window.localStorage.getItem(key); } catch { return null; } };
  const STORAGE_KEYS = ['cc_cookie', 'klaro', 'c15t'];
  const cookiesAtLoad = isTop ? readCookies() : '';
  const storageAtLoad: Record<string, string | null> = {};
  if (isTop) for (const key of STORAGE_KEYS) storageAtLoad[key] = readStorage(key);
  /**
   * Where each platform keeps its choice by default. The name is fixed here per consent type, never
   * taken from the message, so a page cannot point the check at some unrelated cookie of its own.
   * (Sites that rename the storage lose only the "already stored at page start" dating.)
   */
  const STORED_NAME: Record<string, string> = { cookieconsent: 'cc_cookie', klaro: 'klaro', tarteaucitron: 'tarteaucitron', c15t: 'c15t' };
  /** True when the platform's own storage held `quoted` at document_start and still holds it. */
  const storedSinceLoad = (type: unknown, quoted: unknown): boolean => {
    const name = typeof type === 'string' && Object.prototype.hasOwnProperty.call(STORED_NAME, type) ? STORED_NAME[type]! : null;
    if (name === null || typeof quoted !== 'string' || !quoted) return false;
    const before = cookieIn(cookiesAtLoad, name) ?? storageAtLoad[name] ?? null;
    if (before === null) return false;
    const current = cookieIn(readCookies(), name) ?? (STORAGE_KEYS.includes(name) ? readStorage(name) : null);
    return before === current && current.slice(0, 4000) === quoted;
  };

  let count = 0;
  document.addEventListener(TAG, (e: Event) => {
    try {
      if (count++ > 300) return;
      const detail = (e as CustomEvent).detail;
      if (typeof detail !== 'string' || detail.length > 20000) return;
      const msg = JSON.parse(detail);
      if (!msg || !KINDS.has(msg.kind)) return;
      let payload = msg.payload;
      if (msg.kind === 'consent' && payload && typeof payload === 'object') {
        // "This choice was already stored when the page started" is checked here, never taken from the page.
        payload = { ...payload, atLoad: storedSinceLoad(payload.type, payload.stored) };
      }
      api.runtime.sendMessage({ type: 'page', kind: msg.kind, payload }).catch?.(() => {});
    } catch { /* ignore */ }
  });

  // ---- real user interactions (top frame): only the browser can make a trusted event ----
  if (isTop) {
    let lastSent = 0;
    let sent = 0;
    const onInteract = (e: Event) => {
      try {
        if (!e.isTrusted) return;
        // Let the probe report what the site had already sent, so it is not credited to this interaction.
        document.dispatchEvent(new CustomEvent(TAG + 'flush'));
        const t = Date.now();
        if (t - lastSent > 5000 && sent < 40) {
          lastSent = t;
          sent++;
          api.runtime.sendMessage({ type: 'page', kind: 'interact', payload: {} }).catch?.(() => {});
        }
      } catch { /* ignore */ }
    };
    window.addEventListener('click', onInteract, { capture: true, passive: true });
    window.addEventListener('keydown', onInteract, { capture: true, passive: true });
  }
  if (__TEST__) {
    // Test-only bridge (never present in release builds): lets e2e tests read this tab's report.
    document.addEventListener(TAG + 'test', (e: Event) => {
      const req = JSON.parse(String((e as CustomEvent).detail ?? '{}'));
      api.runtime.sendMessage({ type: 'page', kind: 'test', payload: req }).then((res: unknown) => {
        document.dispatchEvent(new CustomEvent(TAG + 'testResult', { detail: JSON.stringify(res ?? null) }));
      });
    });
  }
  const announce = () => document.dispatchEvent(new CustomEvent(TAG + 'ready'));
  document.addEventListener(TAG + 'hello', announce);
  announce();
})();
