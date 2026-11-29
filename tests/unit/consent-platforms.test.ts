import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeConsent, SOURCE_LABEL, SOURCE_RANK } from '../../src/core/consent';
import { parseUetConsent } from '../../src/core/signals';
import { buildReport } from '../../src/core/rules';
import type { ConsentReceipt, TrackerEvent } from '../../src/core/types';

// ---------- Google Consent Mode: an "update" is the user's choice only after an interaction ----------

test('GCM update sent by the site with no user interaction is not recorded as the user\'s choice', () => {
  const s = normalizeConsent({ type: 'gcm', kind: 'update', state: { ad_storage: 'granted', analytics_storage: 'granted' } });
  assert.equal(s?.userActed, false);
  assert.equal(s?.choice, 'unknown');
  const explicit = normalizeConsent({ type: 'gcm', kind: 'update', interacted: false, state: { ad_storage: 'denied' } });
  assert.equal(explicit?.userActed, false);
});

test('GCM update after a user interaction is the user\'s choice', () => {
  const rej = normalizeConsent({ type: 'gcm', kind: 'update', interacted: true, state: { ad_storage: 'denied', analytics_storage: 'denied' } });
  assert.equal(rej?.userActed, true);
  assert.equal(rej?.choice, 'rejected');
  const acc = normalizeConsent({ type: 'gcm', kind: 'update', interacted: true, state: { ad_storage: 'granted', analytics_storage: 'granted' } });
  assert.equal(acc?.choice, 'accepted');
});

test('GCM default is never the user\'s choice, even after an interaction', () => {
  assert.equal(normalizeConsent({ type: 'gcm', kind: 'default', interacted: true, state: { ad_storage: 'denied' } })?.userActed, false);
});

// ---------- Microsoft UET consent mode ----------

test('UET consent update after an interaction: denied → rejected, granted → accepted', () => {
  const rej = normalizeConsent({ type: 'uet', kind: 'update', adStorage: 'denied', interacted: true });
  assert.equal(rej?.source, 'uet');
  assert.equal(rej?.choice, 'rejected');
  assert.equal(rej?.userActed, true);
  assert.equal(normalizeConsent({ type: 'uet', kind: 'update', adStorage: 'granted', interacted: true })?.choice, 'accepted');
});

test('UET default, or an update with no interaction, is not the user\'s choice', () => {
  assert.equal(normalizeConsent({ type: 'uet', kind: 'default', adStorage: 'denied', interacted: true })?.userActed, false);
  assert.equal(normalizeConsent({ type: 'uet', kind: 'update', adStorage: 'denied' })?.userActed, false);
  assert.equal(normalizeConsent({ type: 'uet', kind: 'update', adStorage: 'maybe', interacted: true }), null);
});

// ---------- vanilla-cookieconsent (orestbida) ----------

test('cookieconsent live API: necessary → rejected, all → accepted, custom → partial', () => {
  const rej = normalizeConsent({ type: 'cookieconsent', valid: true, acceptType: 'necessary', accepted: ['necessary'], rejected: ['analytics', 'ads'] });
  assert.equal(rej?.source, 'cookieconsent');
  assert.equal(rej?.choice, 'rejected');
  assert.equal(rej?.userActed, true);
  assert.equal(normalizeConsent({ type: 'cookieconsent', valid: true, acceptType: 'all', accepted: ['necessary', 'analytics'], rejected: [] })?.choice, 'accepted');
  assert.equal(normalizeConsent({ type: 'cookieconsent', valid: true, acceptType: 'custom', accepted: ['necessary', 'analytics'], rejected: ['ads'] })?.choice, 'partial');
});

test('cookieconsent live API with no valid consent yet is pending', () => {
  const s = normalizeConsent({ type: 'cookieconsent', valid: false, acceptType: '', accepted: [], rejected: [] });
  assert.equal(s?.userActed, false);
  assert.equal(s?.choice, 'unknown');
});

test('cookieconsent stored cookie: only necessary categories → rejected', () => {
  const stored = encodeURIComponent(JSON.stringify({ categories: ['necessary'], revision: 0, data: null, consentId: '0d0f3c1e-1111-4222-8333-444455556666', consentTimestamp: '2026-11-01T10:00:00.000Z' }));
  const s = normalizeConsent({ type: 'cookieconsent', stored });
  assert.equal(s?.choice, 'rejected');
  assert.equal(s?.userActed, true);
  assert.equal(normalizeConsent({ type: 'cookieconsent', stored: JSON.stringify({ categories: [] }) })?.choice, 'rejected');
});

test('cookieconsent stored cookie with optional categories is partial, because the full list is not stored', () => {
  const s = normalizeConsent({ type: 'cookieconsent', stored: JSON.stringify({ categories: ['necessary', 'analytics'] }) });
  assert.equal(s?.choice, 'partial');
  assert.match(s!.raw!, /analytics/);
});

test('cookieconsent summary never carries the stored consent id', () => {
  const id = '0d0f3c1e-1111-4222-8333-444455556666';
  const s = normalizeConsent({ type: 'cookieconsent', stored: JSON.stringify({ categories: ['necessary'], consentId: id }) });
  assert.ok(!JSON.stringify(s).includes(id));
});

test('cookieconsent: unreadable stored value gives no state', () => {
  assert.equal(normalizeConsent({ type: 'cookieconsent', stored: 'not json' }), null);
  assert.equal(normalizeConsent({ type: 'cookieconsent', stored: JSON.stringify({ foo: 1 }) }), null);
  assert.equal(normalizeConsent({ type: 'cookieconsent' }), null);
});

// ---------- Klaro ----------

const klaro = (o: Record<string, boolean>) => encodeURIComponent(JSON.stringify(o));

test('Klaro stored consents: all declined → rejected, all allowed → accepted, mixed → partial', () => {
  const rej = normalizeConsent({ type: 'klaro', stored: klaro({ matomo: false, youtube: false }) });
  assert.equal(rej?.source, 'klaro');
  assert.equal(rej?.choice, 'rejected');
  assert.equal(rej?.userActed, true);
  assert.equal(normalizeConsent({ type: 'klaro', stored: klaro({ matomo: true, youtube: true }) })?.choice, 'accepted');
  assert.equal(normalizeConsent({ type: 'klaro', stored: klaro({ matomo: true, youtube: false }) })?.choice, 'partial');
});

test('Klaro required services do not turn a decline into a partial choice', () => {
  const s = normalizeConsent({ type: 'klaro', stored: klaro({ session: true, matomo: false, ads: false }), required: ['session'] });
  assert.equal(s?.choice, 'rejected');
});

test('Klaro: unreadable value, or only required services, gives no state', () => {
  assert.equal(normalizeConsent({ type: 'klaro', stored: '%7Bbroken' }), null);
  assert.equal(normalizeConsent({ type: 'klaro', stored: klaro({ session: true }), required: ['session'] }), null);
  assert.equal(normalizeConsent({ type: 'klaro' }), null);
});

// ---------- tarteaucitron ----------

test('tarteaucitron cookie: all false → rejected, all true → accepted, mixed → partial', () => {
  const rej = normalizeConsent({ type: 'tarteaucitron', stored: '!gtag=false!youtube=false' });
  assert.equal(rej?.source, 'tarteaucitron');
  assert.equal(rej?.choice, 'rejected');
  assert.equal(rej?.userActed, true);
  assert.equal(normalizeConsent({ type: 'tarteaucitron', stored: '!gtag=true!youtube=true' })?.choice, 'accepted');
  assert.equal(normalizeConsent({ type: 'tarteaucitron', stored: '!gtag=true!youtube=false' })?.choice, 'partial');
});

test('tarteaucitron services still waiting for an answer are pending', () => {
  const s = normalizeConsent({ type: 'tarteaucitron', stored: '!gtag=wait!youtube=wait' });
  assert.equal(s?.userActed, false);
  assert.equal(s?.choice, 'unknown');
});

test('tarteaucitron auto-started services (no consent needed) are not counted as an accept', () => {
  // a consent-free service is switched on by the library itself; the others are still unanswered
  const auto = normalizeConsent({ type: 'tarteaucitron', stored: '!matomocloud=true!gtag=wait' });
  assert.equal(auto?.userActed, false);
  // when the library tells us which services need no consent, they are left out entirely
  const s = normalizeConsent({ type: 'tarteaucitron', stored: '!matomocloud=true!gtag=false', noConsentNeeded: ['matomocloud'] });
  assert.equal(s?.choice, 'rejected');
});

test('tarteaucitron: empty or unrelated value gives no state', () => {
  assert.equal(normalizeConsent({ type: 'tarteaucitron', stored: '' }), null);
  assert.equal(normalizeConsent({ type: 'tarteaucitron', stored: 'hello' }), null);
});

// ---------- c15t ----------

test('c15t v3 compact cookie: measurement and marketing denied → rejected', () => {
  const s = normalizeConsent({ type: 'c15t', stored: 'v=3&sid=sub_abc123DEF456&b=l&fn=0.1764400000000.0&ex=0.1764400000000.0&me=0.1764400000000.0&mk=0.1764400000000.0' });
  assert.equal(s?.source, 'c15t');
  assert.equal(s?.choice, 'rejected');
  assert.equal(s?.userActed, true);
  assert.ok(!JSON.stringify(s).includes('sub_abc123DEF456'), 'subject id must not be kept');
});

test('c15t v3 compact cookie: all granted → accepted; marketing only denied → partial', () => {
  assert.equal(normalizeConsent({ type: 'c15t', stored: 'v=3&b=l&fn=1.1.0&ex=1.1.0&me=1.1.0&mk=1.1.0' })?.choice, 'accepted');
  assert.equal(normalizeConsent({ type: 'c15t', stored: 'v=3&b=l&fn=1.1.0&me=1.1.0&mk=0.1.0' })?.choice, 'partial');
});

test('c15t judges tracking on measurement and marketing, not on functionality', () => {
  // functionality allowed, tracking purposes denied: the visitor rejected tracking
  assert.equal(normalizeConsent({ type: 'c15t', stored: 'v=3&b=l&fn=1.1.0&ex=1.1.0&me=0.1.0&mk=0.1.0' })?.choice, 'rejected');
});

test('c15t v3 JSON record (localStorage) and URL-encoded cookie are read too', () => {
  const json = JSON.stringify({ version: 3, categories: { measurement: { value: false, confirmedAt: 1 }, marketing: { value: false, confirmedAt: 1 } } });
  assert.equal(normalizeConsent({ type: 'c15t', stored: json })?.choice, 'rejected');
  assert.equal(normalizeConsent({ type: 'c15t', stored: encodeURIComponent('v=3&b=l&me=1.1.0&mk=1.1.0') })?.choice, 'accepted');
});

test('c15t: other versions or no category decision give no state', () => {
  assert.equal(normalizeConsent({ type: 'c15t', stored: 'v=9&me=0.1.0' }), null);
  assert.equal(normalizeConsent({ type: 'c15t', stored: 'v=3&sid=sub_x' }), null);
  assert.equal(normalizeConsent({ type: 'c15t', stored: 'garbage' }), null);
});

// ---------- Shopify Customer Privacy API ----------

test('Shopify: marketing and analytics "no" → rejected; "yes" → accepted; mixed → partial', () => {
  const rej = normalizeConsent({ type: 'shopify', marketing: 'no', analytics: 'no', preferences: 'no', saleOfData: 'no' });
  assert.equal(rej?.source, 'shopify');
  assert.equal(rej?.choice, 'rejected');
  assert.equal(rej?.userActed, true);
  assert.equal(normalizeConsent({ type: 'shopify', marketing: 'yes', analytics: 'yes' })?.choice, 'accepted');
  assert.equal(normalizeConsent({ type: 'shopify', marketing: 'no', analytics: 'yes' })?.choice, 'partial');
});

test('Shopify: no decision recorded gives no state', () => {
  assert.equal(normalizeConsent({ type: 'shopify', marketing: '', analytics: '', preferences: '', saleOfData: '' }), null);
});

test('every consent source has a label and a rank', () => {
  for (const src of ['cookieconsent', 'klaro', 'tarteaucitron', 'c15t', 'shopify', 'uet'] as const) {
    assert.ok(SOURCE_LABEL[src], `label for ${src}`);
    assert.ok(SOURCE_RANK[src] > 0, `rank for ${src}`);
  }
});

// ---------- Microsoft UET "consent denied" pings (R10) ----------

test('parseUetConsent reads the asc parameter on UET requests', () => {
  assert.equal(parseUetConsent('https://bat.bing.com/action/0?ti=123&asc=D&evt=pageLoad'), 'denied');
  assert.equal(parseUetConsent('https://bat.bing.com/action/0?ti=123&asc=G'), 'granted');
  assert.equal(parseUetConsent('https://bat.bing.com/action/0?ti=123'), null);
  assert.equal(parseUetConsent('https://bat.bing.com/action/0?asc=X'), null);
  assert.equal(parseUetConsent('not a url'), null);
});

const ev = (p: Partial<TrackerEvent>): TrackerEvent => ({
  ts: 0, tabId: 1, site: 'shop.example', host: 'x', hostSite: 'x', orgId: null, orgName: null, category: null,
  tier: 'unknown', kind: 'request', dataSending: false, phase: 'no_banner', ...p,
});
const rejectedAt10: ConsentReceipt = { site: 'shop.example', ts: 10, choice: 'rejected', source: 'manual', userActed: true, gpc: false };

test('R10 names Microsoft for UET consent-denied pings after a reject', () => {
  const ms = { orgId: 'microsoft', orgName: 'Microsoft', category: 'advertising' as const, tier: 'tracking' as const, host: 'bat.bing.com', hostSite: 'bing.com' };
  const rep = buildReport('shop.example', [ev({ ...ms, ts: 20, dataSending: true, detail: { consentDenied: 'uet' } })], [rejectedAt10], { cmpDetected: true, gpc: false });
  const r10 = rep.findings.find((f) => f.rule === 'R10');
  assert.ok(r10, 'R10 present');
  assert.match(r10!.text, /^Microsoft still received 1 "consent denied" ping/);
  assert.match(r10!.text, /UET consent mode/);
  assert.ok(!/Google/.test(r10!.text));
});

test('R10 still names Google for Consent Mode denied pings', () => {
  const g = { orgId: 'google', orgName: 'Google', category: 'site_analytics' as const, tier: 'tracking' as const, host: 'www.google-analytics.com', hostSite: 'google-analytics.com' };
  const rep = buildReport('shop.example', [ev({ ...g, ts: 20, dataSending: true, detail: { gcmDenied: true } })], [rejectedAt10], { cmpDetected: true, gpc: false });
  assert.match(rep.findings.find((f) => f.rule === 'R10')!.text, /^Google still received 1 "consent denied" ping.*Google Consent Mode/);
});

// ---------- receipt time for a stored choice ----------
import { receiptTime } from '../../src/core/phase';

test('a choice found already stored at page load is dated to the page start', () => {
  assert.equal(receiptTime(1000, 940, true), 940);
});

test('a choice made during the page is dated when it is seen', () => {
  assert.equal(receiptTime(1000, 940, false), 1000);
  assert.equal(receiptTime(1000, 940, undefined), 1000);
});

test('a stored choice is never dated in the future of its report', () => {
  assert.equal(receiptTime(1000, 1200, true), 1000);
});

// ---------- which interaction makes a Consent Mode update the user's choice ----------
import { interactionApplies } from '../../src/core/phase';

test('an interaction on the same page within 15 seconds applies', () => {
  assert.equal(interactionApplies({ ts: 1000, url: 'https://shop.example/cart' }, 9000, 'https://shop.example/cart'), true);
});

test('an old interaction, or none, does not apply', () => {
  assert.equal(interactionApplies({ ts: 1000, url: 'https://shop.example/' }, 17000, 'https://shop.example/'), false);
  assert.equal(interactionApplies(undefined, 1000, 'https://shop.example/'), false);
});

test('an interaction carries over a reload of the same page (banners that reload after a choice)', () => {
  assert.equal(interactionApplies({ ts: 1000, url: 'https://shop.example/a#banner' }, 3000, 'https://shop.example/a'), true);
});

test('clicking a link to another page does not make that page\'s automatic update a choice', () => {
  assert.equal(interactionApplies({ ts: 1000, url: 'https://shop.example/a' }, 2000, 'https://shop.example/b'), false);
});

// ---------- which receipt is shown when two sources record the same choice ----------
import { currentReceipt } from '../../src/core/phase';
const rc = (ts: number, source: ConsentReceipt['source'], choice: ConsentReceipt['choice']): ConsentReceipt =>
  ({ site: 'shop.example', ts, source, choice, userActed: true, gpc: false });

test('when a banner and Consent Mode record the same choice together, the banner is the one shown', () => {
  assert.equal(currentReceipt([rc(1000, 'onetrust', 'rejected'), rc(1200, 'gcm', 'rejected')])?.source, 'onetrust');
});

test('a later different choice is shown, whatever its source', () => {
  assert.equal(currentReceipt([rc(1000, 'onetrust', 'rejected'), rc(1200, 'gcm', 'accepted')])?.source, 'gcm');
});

test('the same choice recorded much later is its own receipt', () => {
  assert.equal(currentReceipt([rc(1000, 'onetrust', 'rejected'), rc(900000, 'gcm', 'rejected')])?.source, 'gcm');
});
