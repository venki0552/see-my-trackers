/**
 * MAIN-world probe (runs at document_start in every frame, before page scripts).
 * - Reads consent-platform state (TCF, GPP/USP, OneTrust, Cookiebot, Didomi, Usercentrics, Google Consent Mode,
 *   Microsoft UET consent mode, Shopify, and the stored choice of CookieConsent, Klaro, tarteaucitron and c15t).
 * - Observes (never alters) browser APIs commonly used for fingerprinting, attributing calls to the calling script.
 * Everything is wrapped in try/catch: the probe must never break a page.
 */
(() => {
  const TAG = '__smt_v1__';
  const w = window as any;
  if (w[TAG + 'probe']) return;
  try { Object.defineProperty(w, TAG + 'probe', { value: true, enumerable: false }); } catch { return; }

  const isTop = (() => { try { return window.top === window; } catch { return false; } })();
  let ready = false;
  const queue: string[] = [];
  const send = (kind: string, payload: unknown) => {
    let s: string;
    try { s = JSON.stringify({ kind, payload }); } catch { return; }
    if (!ready) { if (queue.length < 200) queue.push(s); return; }
    document.dispatchEvent(new CustomEvent(TAG, { detail: s }));
  };
  document.addEventListener(TAG + 'ready', () => {
    if (ready) return;
    ready = true;
    for (const s of queue.splice(0)) document.dispatchEvent(new CustomEvent(TAG, { detail: s }));
  });
  document.dispatchEvent(new CustomEvent(TAG + 'hello'));

  // ---------------- fingerprinting observation ----------------
  const reported = new Set<string>();
  function callerScript(): string | null {
    const stack = new Error().stack ?? '';
    for (const line of stack.split('\n')) {
      const m = line.match(/(https?:\/\/[^\s)]+?):\d+:\d+/);
      if (m && m[1]) return m[1];
    }
    return null;
  }
  function note(apiName: string) {
    try {
      const src = callerScript();
      const key = apiName + '|' + (src ?? '');
      if (reported.has(key) || reported.size > 100) return;
      reported.add(key);
      send('fingerprint', { api: apiName, scriptUrl: src });
    } catch { /* ignore */ }
  }
  function observe(proto: any, name: string, label: string, when?: (args: any[], self: any) => boolean) {
    try {
      if (!proto) return;
      const desc = Object.getOwnPropertyDescriptor(proto, name);
      if (!desc || typeof desc.value !== 'function') return;
      const orig = desc.value;
      const proxy = new Proxy(orig, {
        apply(target, thisArg, args) {
          try { if (!when || when(args, thisArg)) note(label); } catch { /* ignore */ }
          return Reflect.apply(target, thisArg, args);
        },
      });
      Object.defineProperty(proto, name, { ...desc, value: proxy });
    } catch { /* ignore */ }
  }
  // Canvas readback (classic canvas fingerprinting). Ignore large canvases (likely real images/editors).
  const smallCanvas = (_a: any[], self: any) => {
    const c = self?.canvas ?? self;
    return !c || (c.width * c.height) <= 400 * 200;
  };
  observe(w.HTMLCanvasElement?.prototype, 'toDataURL', 'canvas.toDataURL', smallCanvas);
  observe(w.HTMLCanvasElement?.prototype, 'toBlob', 'canvas.toBlob', smallCanvas);
  observe(w.CanvasRenderingContext2D?.prototype, 'getImageData', 'canvas.getImageData', smallCanvas);
  // WebGL GPU identification (UNMASKED_VENDOR_WEBGL 0x9245 / UNMASKED_RENDERER_WEBGL 0x9246)
  const unmasked = (args: any[]) => args[0] === 0x9245 || args[0] === 0x9246;
  observe(w.WebGLRenderingContext?.prototype, 'getParameter', 'webgl.unmaskedRenderer', unmasked);
  observe(w.WebGL2RenderingContext?.prototype, 'getParameter', 'webgl.unmaskedRenderer', unmasked);
  // Audio fingerprinting (offline rendering of an oscillator)
  observe(w.OfflineAudioContext?.prototype, 'startRendering', 'audio.offlineRender');
  // Font enumeration: many measureText calls with changing fonts
  try {
    const proto = w.CanvasRenderingContext2D?.prototype;
    const fonts = new Set<string>();
    observe(proto, 'measureText', 'fonts.enumeration', (_a, self) => {
      if (fonts.size > 60) return false;
      fonts.add(String(self?.font ?? ''));
      return fonts.size === 60;
    });
  } catch { /* ignore */ }

  if (!isTop) return; // consent platforms are read from the top frame only

  // ---------------- consent platforms ----------------
  const last: Record<string, string> = {};
  const cmpSeen = new Set<string>();
  const emitConsent = (payload: Record<string, unknown>) => {
    const key = String(payload.type);
    const s = JSON.stringify(payload);
    if (last[key] === s) return;
    last[key] = s;
    send('consent', payload);
  };
  const cmp = (name: string) => { if (!cmpSeen.has(name)) { cmpSeen.add(name); send('cmp', { name }); } };
  const plainMap = (o: any): Record<string, boolean> => {
    const out: Record<string, boolean> = {};
    if (o && typeof o === 'object') for (const k of Object.keys(o)) out[k] = o[k] === true;
    return out;
  };

  let tcfListening = false;
  let gppListening = false;
  let dlIndex = 0;

  // Consent Mode signals (Google, Microsoft) are also sent by the site itself, so the background counts
  // them as the user's choice only when they follow an interaction, which is reported from here.
  let lastInteractSent = 0;
  let interactsSent = 0;
  let uetIndex = 0;
  let lastUet = '';

  function pollConsentModes() {
    // Google Consent Mode via dataLayer (gtag('consent', 'default'|'update', {...}))
    try {
      const dl = w.dataLayer;
      if (Array.isArray(dl)) {
        for (; dlIndex < dl.length; dlIndex++) {
          const e = dl[dlIndex];
          if (e && e[0] === 'consent' && (e[1] === 'default' || e[1] === 'update') && e[2] && typeof e[2] === 'object') {
            const state: Record<string, string> = {};
            for (const k of ['ad_storage', 'analytics_storage', 'ad_user_data', 'ad_personalization']) if (typeof e[2][k] === 'string') state[k] = e[2][k];
            cmp('gcm');
            emitConsent({ type: 'gcm', kind: e[1], state });
          }
        }
      }
    } catch { /* ignore */ }
    // Microsoft UET consent mode: uetq is a flat queue until bat.js loads, then an object holding the state.
    try {
      const u = w.uetq;
      const emitUet = (kind: string, adStorage: unknown) => {
        const key = `${kind}|${String(adStorage)}`;
        if (key === lastUet) return; // report a state once, so it is judged against the interactions of that moment
        lastUet = key;
        cmp('uet');
        emitConsent({ type: 'uet', kind, adStorage: String(adStorage) });
      };
      if (Array.isArray(u)) {
        for (; uetIndex < u.length; uetIndex++) {
          if (u[uetIndex] === 'consent' && (u[uetIndex + 1] === 'default' || u[uetIndex + 1] === 'update')) {
            const arg = u[uetIndex + 2];
            if (arg && typeof arg === 'object') emitUet(u[uetIndex + 1], arg.ad_storage);
          }
        }
      } else if (u && typeof u === 'object') {
        const c = u.uetConfig?.consent;
        if (c && c.enabled === true) emitUet(c.adStorageUpdated === true ? 'update' : 'default', c.adStorageAllowed === false ? 'denied' : 'granted');
      }
    } catch { /* ignore */ }
  }

  // ---- consent platforms that keep the visitor's choice in a cookie or localStorage ----
  const MAX_STORED = 4000;
  const cookieValue = (name: string): string | null => {
    try {
      for (const part of document.cookie.split(';')) {
        const i = part.indexOf('=');
        if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim().slice(0, MAX_STORED);
      }
    } catch { /* ignore */ }
    return null;
  };
  const storageValue = (key: string): string | null => {
    try { const v = window.localStorage.getItem(key); return typeof v === 'string' ? v.slice(0, MAX_STORED) : null; } catch { return null; }
  };
  const storedValue = (name: string): string | null => cookieValue(name) ?? storageValue(name);
  // What was already stored at document_start, before any page script ran: a choice still unchanged
  // from then was made on an earlier visit. Kept in memory only, to compare against later reads.
  const cookiesAtLoad = (() => { try { return String(document.cookie); } catch { return ''; } })();
  const storageAtLoad: Record<string, string | null> = {};
  for (const key of ['cc_cookie', 'klaro', 'c15t']) storageAtLoad[key] = storageValue(key);
  const storedAtLoad = (name: string): string | null => {
    for (const part of cookiesAtLoad.split(';')) {
      const i = part.indexOf('=');
      if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim().slice(0, MAX_STORED);
    }
    return storageAtLoad[name] ?? null;
  };
  const unchangedSinceLoad = (name: string, value: string | null): boolean => value !== null && storedAtLoad(name) === value;
  const shortName = (v: unknown, fallback: string): string => (typeof v === 'string' && v.length > 0 && v.length <= 60 ? v : fallback);
  const stringList = (xs: unknown): string[] => (Array.isArray(xs) ? xs.filter((x) => typeof x === 'string').slice(0, 50).map((x) => String(x).slice(0, 60)) : []);

  /**
   * Read on the normal polling schedule, not at document_start: the page's own library config (which
   * services are required, which need no consent) is needed to read a stored choice correctly.
   * Until that library is there, a stored value is held back for a few seconds rather than reported
   * in a form that may turn out wrong. `atLoad` tells the background that the choice predates this page.
   */
  const libraryWait = () => { try { return performance.now() < 4000; } catch { return false; } };
  function pollStored() {
    // vanilla-cookieconsent (orestbida)
    try {
      const cc = w.CookieConsent;
      if (cc && typeof cc.getUserPreferences === 'function' && typeof cc.validConsent === 'function') {
        cmp('cookieconsent');
        const prefs = cc.getUserPreferences() ?? {};
        emitConsent({ type: 'cookieconsent', valid: cc.validConsent() === true, acceptType: String(prefs.acceptType ?? ''),
          accepted: stringList(prefs.acceptedCategories), rejected: stringList(prefs.rejectedCategories),
          atLoad: unchangedSinceLoad('cc_cookie', storedValue('cc_cookie')) });
      } else {
        const stored = storedValue('cc_cookie');
        if (stored) { cmp('cookieconsent'); if (!libraryWait()) emitConsent({ type: 'cookieconsent', stored, atLoad: unchangedSinceLoad('cc_cookie', stored) }); }
      }
    } catch { /* ignore */ }
    // Klaro
    try {
      // Config: the default global, a global named by the script tag's data-config, or the active
      // entry of a hosted config list (window.klaroApiConfigs).
      let cfg = w.klaroConfig;
      if (!cfg || typeof cfg !== 'object') {
        const named = document.querySelector('script[data-config]')?.getAttribute('data-config');
        const fromTag = named && /^[A-Za-z_$][\w$]{0,60}$/.test(named) ? w[named] : null;
        const hosted = Array.isArray(w.klaroApiConfigs) ? w.klaroApiConfigs.find((c: any) => c && c.status === 'active') ?? w.klaroApiConfigs[0] : null;
        cfg = fromTag && typeof fromTag === 'object' && Array.isArray(fromTag.services) ? fromTag : hosted;
      }
      const name = shortName(cfg?.storageName ?? cfg?.cookieName, 'klaro');
      const stored = storedValue(name);
      const atLoad = unchangedSinceLoad(name, stored);
      if (w.klaro || stored) cmp('klaro');
      if (stored && (cfg || !libraryWait())) {
        const required = Array.isArray(cfg?.services) ? cfg.services.filter((sv: any) => sv && sv.required === true).map((sv: any) => sv.name) : [];
        emitConsent({ type: 'klaro', stored, required: stringList(required), atLoad });
      }
    } catch { /* ignore */ }
    // tarteaucitron
    try {
      const tac = w.tarteaucitron;
      const name = shortName(tac?.parameters?.cookieName, 'tarteaucitron');
      const stored = cookieValue(name);
      const atLoad = unchangedSinceLoad(name, stored);
      const tacLoaded = !!(tac && typeof tac === 'object' && tac.parameters);
      if (tacLoaded || stored) cmp('tarteaucitron');
      if (stored && (tacLoaded || !libraryWait())) {
        const svc = tac?.services;
        const noConsentNeeded = svc && typeof svc === 'object' ? Object.keys(svc).filter((k) => svc[k] && svc[k].needConsent === false) : [];
        emitConsent({ type: 'tarteaucitron', stored, noConsentNeeded: stringList(noConsentNeeded), atLoad });
      }
    } catch { /* ignore */ }
    // c15t (bundled into the site's own code, so there is no page global to read)
    try {
      const stored = storedValue('c15t');
      if (stored) { cmp('c15t'); emitConsent({ type: 'c15t', stored, atLoad: unchangedSinceLoad('c15t', stored) }); }
    } catch { /* ignore */ }
  }

  function pollOnce() {
    // IAB TCF v2
    try {
      if (typeof w.__tcfapi === 'function') {
        cmp('tcf');
        if (!tcfListening) {
          tcfListening = true;
          w.__tcfapi('addEventListener', 2, (tc: any, ok: boolean) => {
            try {
              if (!ok || !tc) return;
              emitConsent({
                type: 'tcf', eventStatus: tc.eventStatus, tcString: tc.tcString ? 'present' : '', cmpId: tc.cmpId,
                gdprApplies: tc.gdprApplies, purposeConsents: plainMap(tc.purpose?.consents),
                purposeLI: plainMap(tc.purpose?.legitimateInterests), vendorConsents: plainMap(tc.vendor?.consents),
              });
            } catch { /* ignore */ }
          });
        }
      }
    } catch { /* ignore */ }
    // IAB GPP + legacy USP
    try {
      if (typeof w.__gpp === 'function' && !gppListening) {
        gppListening = true;
        cmp('gpp');
        const handle = (evt: any) => {
          try {
            const pd = evt?.pingData ?? evt;
            const ps = pd?.parsedSections ?? {};
            const usnat = ps.usnat ?? ps.usnatv1 ?? null;
            const flat = Array.isArray(usnat) ? usnat[0] : usnat;
            emitConsent({ type: 'gpp', signalStatus: pd?.signalStatus, cmpDisplayStatus: pd?.cmpDisplayStatus,
              applicableSections: pd?.applicableSections, usnat: flat ? { SaleOptOut: flat.SaleOptOut, SharingOptOut: flat.SharingOptOut, TargetedAdvertisingOptOut: flat.TargetedAdvertisingOptOut, Gpc: flat.Gpc === true } : null,
              uspv1: typeof ps.uspv1 === 'string' ? ps.uspv1 : null });
          } catch { /* ignore */ }
        };
        try { w.__gpp('addEventListener', handle); } catch { /* ignore */ }
        try { w.__gpp('ping', handle); } catch { /* ignore */ }
      }
      if (typeof w.__uspapi === 'function') {
        w.__uspapi('getUSPData', 1, (d: any, ok: boolean) => {
          if (ok && d?.uspString) emitConsent({ type: 'gpp', signalStatus: 'ready', uspv1: String(d.uspString) });
        });
      }
    } catch { /* ignore */ }
    // OneTrust
    try {
      if (typeof w.OptanonActiveGroups === 'string' || w.OneTrust) {
        cmp('onetrust');
        if (typeof w.OptanonActiveGroups === 'string') {
          emitConsent({ type: 'onetrust', activeGroups: w.OptanonActiveGroups, alertClosed: !!w.OneTrust?.IsAlertBoxClosed?.() });
        }
      }
    } catch { /* ignore */ }
    // Cookiebot
    try {
      if (w.Cookiebot && w.Cookiebot.consent) {
        cmp('cookiebot');
        const c = w.Cookiebot.consent;
        emitConsent({ type: 'cookiebot', hasResponse: !!w.Cookiebot.hasResponse,
          consent: { necessary: !!c.necessary, preferences: !!c.preferences, statistics: !!c.statistics, marketing: !!c.marketing } });
      }
    } catch { /* ignore */ }
    // Didomi
    try {
      if (w.Didomi && typeof w.Didomi.getUserStatus === 'function') {
        cmp('didomi');
        const st = w.Didomi.getUserStatus();
        const g = st?.purposes?.global ?? st?.purposes?.consent ?? {};
        emitConsent({ type: 'didomi', enabled: [...(g.enabled ?? [])].map(String), disabled: [...(g.disabled ?? [])].map(String),
          shouldCollect: typeof w.Didomi.shouldConsentBeCollected === 'function' ? !!w.Didomi.shouldConsentBeCollected() : undefined });
      }
    } catch { /* ignore */ }
    // Usercentrics
    try {
      if (w.UC_UI && typeof w.UC_UI.getServicesBaseInfo === 'function') {
        cmp('usercentrics');
        const services = (w.UC_UI.getServicesBaseInfo() ?? []).map((s: any) => ({ status: !!s?.consent?.status, category: String(s?.categorySlug ?? '') }));
        emitConsent({ type: 'usercentrics', services, consentRequired: typeof w.UC_UI.isConsentRequired === 'function' ? !!w.UC_UI.isConsentRequired() : undefined });
      }
    } catch { /* ignore */ }
    // Shopify Customer Privacy API
    try {
      const cp = w.Shopify?.customerPrivacy;
      if (cp && typeof cp.currentVisitorConsent === 'function') {
        const c = cp.currentVisitorConsent() ?? {};
        const decided = ['marketing', 'analytics'].some((k) => c[k] === 'yes' || c[k] === 'no');
        // Every Shopify store has this API; it is a consent banner only where one is shown or answered.
        if (decided || (typeof cp.shouldShowBanner === 'function' && cp.shouldShowBanner() === true)) cmp('shopify');
        if (decided) emitConsent({ type: 'shopify', marketing: String(c.marketing ?? ''), analytics: String(c.analytics ?? ''), preferences: String(c.preferences ?? ''), saleOfData: String(c.sale_of_data ?? '') });
      }
    } catch { /* ignore */ }
    pollStored();
    pollConsentModes();
  }

  const schedule = [300, 800, 1500, 2500, 4000, 6000, 9000, 13000, 20000, 30000, 45000, 60000];
  for (const ms of schedule) setTimeout(pollOnce, ms);
  let burst: ReturnType<typeof setTimeout>[] = [];
  const onInteract = () => {
    // Whatever the site had already sent before this interaction was not caused by it: report that first.
    pollConsentModes();
    const t = Date.now();
    if (t - lastInteractSent > 5000 && interactsSent < 40) { lastInteractSent = t; interactsSent++; send('interact', {}); }
    for (const t of burst) clearTimeout(t);
    burst = [200, 700, 1500, 3000, 6000].map((ms) => setTimeout(pollOnce, ms));
  };
  window.addEventListener('click', onInteract, { capture: true, passive: true });
  window.addEventListener('keydown', onInteract, { capture: true, passive: true });
  for (const ev of ['OneTrustGroupsUpdated', 'CookiebotOnAccept', 'CookiebotOnDecline', 'CookiebotOnConsentReady', 'UC_UI_CMP_EVENT', 'ucEvent']) {
    window.addEventListener(ev, () => setTimeout(pollOnce, 50), { passive: true });
  }
})();
