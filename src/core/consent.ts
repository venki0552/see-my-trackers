import type { Choice, ConsentSource, ConsentState } from './types';

/** Raw payloads as collected by the page probe (plain, structured-cloneable data). */
export type RawConsent =
  | { type: 'tcf'; eventStatus?: string; tcString?: string; cmpId?: number; gdprApplies?: boolean;
      purposeConsents?: Record<string, boolean>; purposeLI?: Record<string, boolean>; vendorConsents?: Record<string, boolean> }
  | { type: 'gpp'; signalStatus?: string; cmpDisplayStatus?: string; applicableSections?: number[];
      usnat?: Record<string, unknown> | null; uspv1?: string | null }
  | { type: 'onetrust'; activeGroups?: string; alertClosed?: boolean }
  | { type: 'cookiebot'; consent?: Record<string, unknown>; hasResponse?: boolean }
  | { type: 'didomi'; enabled?: string[]; disabled?: string[]; shouldCollect?: boolean }
  | { type: 'usercentrics'; services?: Array<{ status: boolean; category?: string }>; consentRequired?: boolean }
  | { type: 'gcm'; kind: 'default' | 'update'; state: Record<string, string>; interacted?: boolean }
  | { type: 'uet'; kind: 'default' | 'update'; adStorage?: string; interacted?: boolean }
  | { type: 'cookieconsent'; valid?: boolean; acceptType?: string; accepted?: string[]; rejected?: string[]; stored?: string | null }
  | { type: 'klaro'; stored?: string | null; required?: string[] }
  | { type: 'tarteaucitron'; stored?: string | null; noConsentNeeded?: string[] }
  | { type: 'c15t'; stored?: string | null }
  | { type: 'shopify'; marketing?: string; analytics?: string; preferences?: string; saleOfData?: string };

function fromCounts(granted: number, denied: number): Choice {
  if (granted === 0 && denied === 0) return 'unknown';
  if (granted === 0) return 'rejected';
  if (denied === 0) return 'accepted';
  return 'partial';
}

function truthyMap(m: Record<string, unknown> | undefined): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (!m) return out;
  for (const [k, v] of Object.entries(m)) out[k] = v === true || v === 1 || v === '1';
  return out;
}

export function normalizeTcf(r: Extract<RawConsent, { type: 'tcf' }>): ConsentState | null {
  if (r.gdprApplies === false) return null; // TCF says GDPR does not apply → no EU choice to record
  const purposes = truthyMap(r.purposeConsents);
  const li = truthyMap(r.purposeLI);
  const userActed =
    r.eventStatus === 'useractioncomplete' || (r.eventStatus === 'tcloaded' && !!r.tcString);
  // Purpose 1 (store/access on device) alone does not authorise tracking; judge on purposes 2..11.
  let granted = 0;
  let denied = 0;
  for (let p = 2; p <= 11; p++) {
    const v = purposes[String(p)];
    if (v === true) granted++;
    else denied++;
  }
  const vendorConsentCount = Object.values(truthyMap(r.vendorConsents)).filter(Boolean).length;
  return {
    source: 'tcf',
    choice: userActed ? fromCounts(granted, denied) : 'unknown',
    userActed,
    purposes,
    legitimateInterest: li,
    vendorConsentCount,
    cmpId: r.cmpId,
    raw: `TCF purposes granted: ${granted}/10, vendors with consent: ${vendorConsentCount}`,
  };
}

/** US Privacy string (CCPA) "1YNN": char 3 (index 2) = opted out of sale (Y/N/-). */
export function uspOptedOut(usp: string | null | undefined): boolean | null {
  if (!usp || usp.length < 4) return null;
  const c = usp[2]?.toUpperCase();
  if (c === 'Y') return true;
  if (c === 'N') return false;
  return null;
}

export function normalizeGpp(r: Extract<RawConsent, { type: 'gpp' }>): ConsentState | null {
  const n = r.usnat;
  let granted = 0;
  let denied = 0;
  if (n) {
    for (const key of ['SaleOptOut', 'SharingOptOut', 'TargetedAdvertisingOptOut']) {
      const v = Number(n[key]);
      if (v === 1) denied++; // 1 = opted out
      else if (v === 2) granted++; // 2 = did not opt out
    }
  }
  const usp = uspOptedOut(r.uspv1);
  if (usp === true) denied++;
  if (usp === false) granted++;
  if (granted === 0 && denied === 0) return null;
  const gpcHonored = n?.Gpc === true;
  // A recorded opt-out (or GPC) counts as the user's choice even while the site shows its notice.
  const userActed = r.signalStatus !== 'not ready' && (r.cmpDisplayStatus !== 'visible' || denied > 0 || gpcHonored);
  return {
    source: 'gpp',
    choice: fromCounts(granted, denied),
    userActed,
    raw: `US opt-out signals: ${denied} opted out, ${granted} not opted out${gpcHonored ? ' (site recorded your Global Privacy Control signal)' : ''}`,
  };
}

export function normalizeOneTrust(r: Extract<RawConsent, { type: 'onetrust' }>): ConsentState | null {
  if (typeof r.activeGroups !== 'string') return null;
  const groups = new Set(r.activeGroups.split(',').map((s) => s.trim()).filter(Boolean));
  // C0002 performance/analytics, C0004 targeting, C0005 social media
  const optional = ['C0002', 'C0004', 'C0005'];
  const granted = optional.filter((g) => groups.has(g)).length;
  const denied = optional.length - granted;
  const userActed = !!r.alertClosed;
  return {
    source: 'onetrust',
    choice: userActed ? fromCounts(granted, denied) : 'unknown',
    userActed,
    purposes: Object.fromEntries(optional.map((g) => [g, groups.has(g)])),
    raw: `OneTrust active groups: ${[...groups].join(',')}`,
  };
}

export function normalizeCookiebot(r: Extract<RawConsent, { type: 'cookiebot' }>): ConsentState | null {
  if (!r.consent) return null;
  const c = r.consent;
  const keys = ['preferences', 'statistics', 'marketing'];
  const purposes = Object.fromEntries(keys.map((k) => [k, c[k] === true]));
  const granted = ['statistics', 'marketing'].filter((k) => c[k] === true).length;
  const denied = 2 - granted;
  const userActed = !!r.hasResponse;
  return {
    source: 'cookiebot',
    choice: userActed ? fromCounts(granted, denied) : 'unknown',
    userActed,
    purposes,
    raw: `Cookiebot statistics=${c.statistics} marketing=${c.marketing}`,
  };
}

export function normalizeDidomi(r: Extract<RawConsent, { type: 'didomi' }>): ConsentState | null {
  if (!r.enabled && !r.disabled) return null;
  const enabled = r.enabled ?? [];
  const disabled = r.disabled ?? [];
  const userActed = r.shouldCollect === false;
  return {
    source: 'didomi',
    choice: userActed ? fromCounts(enabled.length, disabled.length) : 'unknown',
    userActed,
    raw: `Didomi purposes enabled: ${enabled.length}, disabled: ${disabled.length}`,
  };
}

export function normalizeUsercentrics(r: Extract<RawConsent, { type: 'usercentrics' }>): ConsentState | null {
  if (!r.services?.length) return null;
  const optional = r.services.filter((s) => s.category !== 'essential');
  const granted = optional.filter((s) => s.status).length;
  const denied = optional.length - granted;
  const userActed = r.consentRequired === false;
  return {
    source: 'usercentrics',
    choice: userActed ? fromCounts(granted, denied) : 'unknown',
    userActed,
    raw: `Usercentrics optional services consented: ${granted}/${optional.length}`,
  };
}

export function normalizeGcm(r: Extract<RawConsent, { type: 'gcm' }>): ConsentState | null {
  const keys = ['ad_storage', 'analytics_storage', 'ad_user_data', 'ad_personalization'];
  let granted = 0;
  let denied = 0;
  const purposes: Record<string, boolean> = {};
  for (const k of keys) {
    const v = r.state[k];
    if (v === 'granted') { granted++; purposes[k] = true; }
    else if (v === 'denied') { denied++; purposes[k] = false; }
  }
  if (granted === 0 && denied === 0) return null;
  // Sites also send "update" by script (regional defaults, a replayed earlier choice). It is the
  // user's choice only when it follows an interaction on this page.
  const userActed = r.kind === 'update' && r.interacted === true;
  return {
    source: 'gcm',
    choice: userActed ? fromCounts(granted, denied) : 'unknown',
    userActed,
    purposes,
    raw: `Google Consent Mode ${r.kind}: ${Object.entries(purposes).map(([k, v]) => `${k}=${v ? 'granted' : 'denied'}`).join(', ')}`,
  };
}

export function normalizeUet(r: Extract<RawConsent, { type: 'uet' }>): ConsentState | null {
  if (r.adStorage !== 'granted' && r.adStorage !== 'denied') return null;
  const granted = r.adStorage === 'granted';
  const userActed = r.kind === 'update' && r.interacted === true; // same rule as Google Consent Mode
  return {
    source: 'uet',
    choice: userActed ? (granted ? 'accepted' : 'rejected') : 'unknown',
    userActed,
    purposes: { ad_storage: granted },
    raw: `Microsoft UET consent mode ${r.kind}: ad_storage=${r.adStorage}`,
  };
}

/** Stored values arrive as cookie or localStorage text; cookies are usually URL-encoded. */
function decoded(v: string): string {
  try { return decodeURIComponent(v); } catch { return v; }
}
function parseJsonObject(v: string | null | undefined): Record<string, unknown> | null {
  if (typeof v !== 'string' || !v) return null;
  for (const text of [v, decoded(v)]) {
    try {
      const o: unknown = JSON.parse(text);
      if (o && typeof o === 'object' && !Array.isArray(o)) return o as Record<string, unknown>;
    } catch { /* try the next form */ }
  }
  return null;
}
/** Page-defined names (categories, services) shown in a receipt summary: short, and only a few. */
function names(xs: readonly unknown[], max = 8): string {
  const out = xs.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 30));
  return out.length <= max ? out.join(', ') : `${out.slice(0, max).join(', ')} +${out.length - max} more`;
}

const NECESSARY_CATEGORIES = new Set(['necessary', 'essential', 'required', 'strictly_necessary', 'strictly-necessary', 'strictlynecessary']);

/** vanilla-cookieconsent (orestbida): live `CookieConsent` API, or the stored `cc_cookie` value. */
export function normalizeCookieConsent(r: Extract<RawConsent, { type: 'cookieconsent' }>): ConsentState | null {
  if (typeof r.acceptType === 'string') {
    const userActed = r.valid === true;
    const choice: Choice = r.acceptType === 'all' ? 'accepted' : r.acceptType === 'necessary' ? 'rejected' : r.acceptType === 'custom' ? 'partial' : 'unknown';
    return {
      source: 'cookieconsent',
      choice: userActed ? choice : 'unknown',
      userActed: userActed && choice !== 'unknown',
      raw: `CookieConsent accepted: ${names(r.accepted ?? []) || 'none'}; rejected: ${names(r.rejected ?? []) || 'none'}`,
    };
  }
  const stored = parseJsonObject(r.stored);
  if (!stored || !Array.isArray(stored.categories)) return null;
  const optional = stored.categories.filter((c): c is string => typeof c === 'string' && !NECESSARY_CATEGORIES.has(c.toLowerCase()));
  // The stored value lists accepted categories only, so "everything" cannot be told from "some".
  return {
    source: 'cookieconsent',
    choice: optional.length === 0 ? 'rejected' : 'partial',
    userActed: true,
    raw: optional.length === 0
      ? 'CookieConsent stored choice: only necessary categories accepted'
      : `CookieConsent stored choice: accepted ${names(optional)} (the full category list is not stored)`,
  };
}

/** Klaro: stored consents ({service: boolean}); a stored value exists only once the visitor confirmed. */
export function normalizeKlaro(r: Extract<RawConsent, { type: 'klaro' }>): ConsentState | null {
  const stored = parseJsonObject(r.stored);
  if (!stored) return null;
  const required = new Set(r.required ?? []);
  let granted = 0;
  let denied = 0;
  for (const [name, v] of Object.entries(stored)) {
    if (required.has(name) || typeof v !== 'boolean') continue;
    if (v) granted++; else denied++;
  }
  if (granted === 0 && denied === 0) return null;
  return {
    source: 'klaro',
    choice: fromCounts(granted, denied),
    userActed: true,
    raw: `Klaro optional services allowed: ${granted} of ${granted + denied}`,
  };
}

/** tarteaucitron: cookie value "!service=true!other=false!third=wait". */
export function normalizeTarteaucitron(r: Extract<RawConsent, { type: 'tarteaucitron' }>): ConsentState | null {
  if (typeof r.stored !== 'string') return null;
  const skip = new Set(r.noConsentNeeded ?? []);
  let granted = 0;
  let denied = 0;
  let waiting = 0;
  for (const m of decoded(r.stored).matchAll(/!([^!=]+)=(true|false|wait)/g)) {
    if (skip.has(m[1]!)) continue;
    if (m[2] === 'true') granted++;
    else if (m[2] === 'false') denied++;
    else waiting++;
  }
  if (granted === 0 && denied === 0 && waiting === 0) return null;
  // The library switches consent-free services on by itself, so "true" next to unanswered services
  // is not the visitor's doing. A "false" always is.
  const userActed = denied > 0 || (granted > 0 && waiting === 0);
  return {
    source: 'tarteaucitron',
    choice: userActed ? fromCounts(granted, denied) : 'unknown',
    userActed,
    raw: `tarteaucitron services allowed: ${granted}, denied: ${denied}, unanswered: ${waiting}`,
  };
}

const C15T_CODES: Record<string, string> = { fn: 'functionality', ex: 'experience', me: 'measurement', mk: 'marketing' };
const C15T_TRACKING = ['measurement', 'marketing'];

/** c15t v3: compact cookie "v=3&…&me=0.<time>.<basis>&mk=1.…" or the JSON record in localStorage. */
export function normalizeC15t(r: Extract<RawConsent, { type: 'c15t' }>): ConsentState | null {
  if (typeof r.stored !== 'string' || !r.stored) return null;
  const decisions: Record<string, boolean> = {};
  const json = parseJsonObject(r.stored);
  if (json) {
    const cats = json.categories;
    if (json.version !== 3 || !cats || typeof cats !== 'object') return null;
    for (const name of Object.values(C15T_CODES)) {
      const v = (cats as Record<string, { value?: unknown } | undefined>)[name]?.value;
      if (typeof v === 'boolean') decisions[name] = v;
    }
  } else {
    const text = r.stored.includes('=') ? r.stored : decoded(r.stored);
    const fields = new Map<string, string>();
    for (const part of text.split('&')) {
      const i = part.indexOf('=');
      if (i > 0) fields.set(part.slice(0, i), part.slice(i + 1));
    }
    if (fields.get('v') !== '3') return null;
    for (const [code, name] of Object.entries(C15T_CODES)) {
      const v = fields.get(code);
      if (v && /^[01]\./.test(v)) decisions[name] = v[0] === '1';
    }
  }
  const judged = C15T_TRACKING.some((n) => n in decisions) ? C15T_TRACKING.filter((n) => n in decisions) : Object.keys(decisions);
  if (!judged.length) return null;
  const granted = judged.filter((n) => decisions[n]).length;
  return {
    source: 'c15t',
    choice: fromCounts(granted, judged.length - granted),
    userActed: true,
    purposes: decisions,
    raw: `c15t ${Object.entries(decisions).map(([k, v]) => `${k}=${v ? 'granted' : 'denied'}`).join(', ')}`,
  };
}

/** Shopify Customer Privacy API: currentVisitorConsent() gives "yes" | "no" | "" per purpose. */
export function normalizeShopify(r: Extract<RawConsent, { type: 'shopify' }>): ConsentState | null {
  const tracking = [r.marketing, r.analytics];
  const granted = tracking.filter((v) => v === 'yes').length;
  const denied = tracking.filter((v) => v === 'no').length;
  if (granted === 0 && denied === 0) return null;
  const yn = (v: string | undefined) => (v === 'yes' || v === 'no' ? v : 'not set');
  return {
    source: 'shopify',
    choice: fromCounts(granted, denied),
    userActed: true,
    purposes: { marketing: r.marketing === 'yes', analytics: r.analytics === 'yes' },
    raw: `Shopify consent: marketing=${yn(r.marketing)}, analytics=${yn(r.analytics)}, preferences=${yn(r.preferences)}, sale of data=${yn(r.saleOfData)}`,
  };
}

export function normalizeConsent(r: RawConsent): ConsentState | null {
  switch (r.type) {
    case 'tcf': return normalizeTcf(r);
    case 'gpp': return normalizeGpp(r);
    case 'onetrust': return normalizeOneTrust(r);
    case 'cookiebot': return normalizeCookiebot(r);
    case 'didomi': return normalizeDidomi(r);
    case 'usercentrics': return normalizeUsercentrics(r);
    case 'gcm': return normalizeGcm(r);
    case 'uet': return normalizeUet(r);
    case 'cookieconsent': return normalizeCookieConsent(r);
    case 'klaro': return normalizeKlaro(r);
    case 'tarteaucitron': return normalizeTarteaucitron(r);
    case 'c15t': return normalizeC15t(r);
    case 'shopify': return normalizeShopify(r);
    default: return null;
  }
}

export const SOURCE_LABEL: Record<ConsentSource, string> = {
  tcf: 'IAB TCF consent banner',
  gpp: 'IAB Global Privacy Platform',
  onetrust: 'OneTrust banner',
  cookiebot: 'Cookiebot banner',
  didomi: 'Didomi banner',
  usercentrics: 'Usercentrics banner',
  gcm: 'Google Consent Mode',
  uet: 'Microsoft UET consent mode',
  cookieconsent: 'CookieConsent banner',
  klaro: 'Klaro banner',
  tarteaucitron: 'tarteaucitron banner',
  c15t: 'c15t banner',
  shopify: 'Shopify consent banner',
  manual: 'You (marked manually)',
};

/** Precedence when several CMP signals arrive for one site. Manual always wins. */
export const SOURCE_RANK: Record<ConsentSource, number> = {
  manual: 100, tcf: 60, onetrust: 55, cookiebot: 55, didomi: 55, usercentrics: 55,
  cookieconsent: 55, klaro: 55, tarteaucitron: 55, c15t: 55, shopify: 55, gpp: 40, gcm: 30, uet: 30,
};
