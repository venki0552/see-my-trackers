// Fixture web server: one port, routes by Host header. Chrome maps hostnames here via --host-resolver-rules.
import http from 'node:http';

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>News Fixture</title>
<script>
// --- minimal fake IAB TCF v2 CMP ---
(function(){
  var listeners = [], state = { eventStatus: 'cmpuishown', tcString: '', cmpId: 999, gdprApplies: true, purpose: { consents: {}, legitimateInterests: {} }, vendor: { consents: {} } };
  window.__tcfapi = function(cmd, v, cb){
    if (cmd === 'addEventListener') { listeners.push(cb); cb(JSON.parse(JSON.stringify(state)), true); }
    else if (cmd === 'ping') cb({ cmpLoaded: true }, true);
  };
  window.__fixtureChoose = function(accept){
    var c = {}; for (var i = 1; i <= 11; i++) c[i] = !!accept;
    state = { eventStatus: 'useractioncomplete', tcString: 'CPfixture', cmpId: 999, gdprApplies: true, purpose: { consents: c, legitimateInterests: {} }, vendor: { consents: { 1: !!accept } } };
    listeners.forEach(function(cb){ cb(JSON.parse(JSON.stringify(state)), true); });
    document.getElementById('banner').remove();
    setTimeout(function(){ afterChoice(); }, 400);
  };
})();
var UID = 'u8K2mQ9xZ4pL7rT3vW1y';
function px(src){ var i = new Image(); i.src = src; document.body.appendChild(i); }
function afterChoice(){
  px('http://p161.net/px?uid=' + UID + '&ev=pageview&cb=' + Date.now());
  px('http://mmtro.com/sync?partner_uid=' + UID + '&p=161');
  var s = document.createElement('script'); s.src = 'http://creative-serving.com/s.js'; document.head.appendChild(s);
  navigator.sendBeacon && navigator.sendBeacon('http://p161.net/beacon?uid=' + UID, 'x=1');
}
</script></head><body>
<h1>News Fixture</h1>
<div id="banner" style="border:1px solid #999;padding:10px">We use cookies.
  <button id="reject" onclick="__fixtureChoose(false)">Reject all</button>
  <button id="accept" onclick="__fixtureChoose(true)">Accept all</button></div>
<script>px('http://mmtro.com/pre?visitor=Pre9ChoiceVisitor77&v=1');</script>
<img src="http://cdnjs.cloudflare.com/logo.png">
</body></html>`;

// --- Consent-platform fixtures: one site per platform, each imitating how the real library stores or
// exposes the visitor's choice (formats checked against the libraries' published builds, Nov 2026). ---
const CMP_SCRIPTS = {
  // Klaro: window.klaroConfig + cookie "klaro" = URL-encoded JSON {service: boolean}
  klaro: `
    window.klaro = {};
    window.klaroConfig = { services: [{ name: 'session', required: true }, { name: 'matomo' }, { name: 'ads' }] };
    var stored = function(){ return /(?:^|; )klaro=/.test(document.cookie); };
    var choose = function(accept){ document.cookie = 'klaro=' + encodeURIComponent(JSON.stringify({ session: true, matomo: accept, ads: accept })) + '; path=/'; };`,
  // Klaro with a hosted config (window.klaroApiConfigs) and the choice kept in localStorage
  klaroapi: `
    window.klaro = {};
    window.klaroApiConfigs = [{ name: 'default', status: 'active', cookieName: 'klaro', services: [{ name: 'klaro', required: true }, { name: 'maps' }, { name: 'stats' }] }];
    var stored = function(){ return !!localStorage.getItem('klaro'); };
    var choose = function(accept){ localStorage.setItem('klaro', encodeURIComponent(JSON.stringify({ klaro: true, maps: accept, stats: accept }))); };`,
  // Klaro whose config arrives late (fetched), after the first reads of a returning visitor's stored choice
  klarolate: `
    window.klaro = {};
    setTimeout(function(){ window.klaroApiConfigs = [{ name: 'default', status: 'active', services: [{ name: 'klaro', required: true }, { name: 'maps' }, { name: 'stats' }] }]; }, 1000);
    var stored = function(){ return /(?:^|; )klaro=/.test(document.cookie); };
    var choose = function(accept){ document.cookie = 'klaro=' + encodeURIComponent(JSON.stringify({ klaro: true, maps: accept, stats: accept })) + '; path=/'; };`,
  // tarteaucitron: cookie "tarteaucitron" = "!service=true|false|wait"
  tarteaucitron: `
    window.tarteaucitron = { parameters: { cookieName: 'tarteaucitron' }, job: ['gtag', 'youtube'], state: {}, services: { gtag: { needConsent: true }, youtube: { needConsent: true } } };
    var stored = function(){ return /tarteaucitron=[^;]*=(true|false)/.test(document.cookie); };
    if (!stored()) document.cookie = 'tarteaucitron=!gtag=wait!youtube=wait; path=/';
    var choose = function(accept){ document.cookie = 'tarteaucitron=!gtag=' + accept + '!youtube=' + accept + '; path=/'; };`,
  // vanilla-cookieconsent: window.CookieConsent API + cookie "cc_cookie" (accepted categories only)
  cookieconsent: `
    var read = function(){ var m = document.cookie.match(/(?:^|; )cc_cookie=([^;]*)/); return m ? JSON.parse(decodeURIComponent(m[1])) : null; };
    var stored = function(){ return !!read(); };
    window.CookieConsent = {
      validConsent: function(){ return stored(); },
      getUserPreferences: function(){
        var c = read(); if (!c) return { acceptType: '', acceptedCategories: [], rejectedCategories: [] };
        var all = ['necessary', 'analytics', 'ads'], acc = c.categories;
        return { acceptType: acc.length === all.length ? 'all' : acc.length === 1 ? 'necessary' : 'custom', acceptedCategories: acc, rejectedCategories: all.filter(function(x){ return acc.indexOf(x) < 0; }) };
      }
    };
    var choose = function(accept){ document.cookie = 'cc_cookie=' + encodeURIComponent(JSON.stringify({ categories: accept ? ['necessary', 'analytics', 'ads'] : ['necessary'], revision: 0, data: null, consentId: 'c0ffee00-1111-4222-8333-fixtureid0001', consentTimestamp: new Date().toISOString() })) + '; path=/'; };`,
  // c15t v3: compact cookie "c15t" (no page global; the library is bundled into the site's own code)
  c15t: `
    var stored = function(){ return /(?:^|; )c15t=v=3/.test(document.cookie); };
    var choose = function(accept){ var v = (accept ? '1' : '0') + '.' + Date.now() + '.0'; document.cookie = 'c15t=v=3&sid=sub_fixtureSubject01&b=l&fn=' + v + '&ex=' + v + '&me=' + v + '&mk=' + v + '; path=/'; };`,
  // Shopify Customer Privacy API: "yes" | "no" | "" per purpose
  shopify: `
    var decision = '';
    window.Shopify = { customerPrivacy: {
      currentVisitorConsent: function(){ return { marketing: decision, analytics: decision, preferences: decision, sale_of_data: decision }; },
      shouldShowBanner: function(){ return decision === ''; } } };
    var stored = function(){ return false; };
    var choose = function(accept){ decision = accept ? 'yes' : 'no'; };`,
  // Google Consent Mode: the site itself sends an "update" on load, before anyone clicks
  gcm: `
    window.dataLayer = window.dataLayer || [];
    function gtag(){ dataLayer.push(arguments); }
    gtag('consent', 'default', { ad_storage: 'denied', analytics_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
    gtag('consent', 'update', { ad_storage: 'granted', analytics_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted' });
    var stored = function(){ return false; };
    var choose = function(accept){ var v = accept ? 'granted' : 'denied'; gtag('consent', 'update', { ad_storage: v, analytics_storage: v, ad_user_data: v, ad_personalization: v }); };`,
  // The site sends "denied" by itself on load; the visitor's reject then sends the very same update
  // again (seen on cookieyes.com). The second one is the visitor's choice.
  gcmrepeat: `
    window.dataLayer = window.dataLayer || [];
    function gtag(){ dataLayer.push(arguments); }
    gtag('consent', 'update', { ad_storage: 'denied', analytics_storage: 'denied' });
    var stored = function(){ return false; };
    var choose = function(accept){ var v = accept ? 'granted' : 'denied'; gtag('consent', 'update', { ad_storage: v, analytics_storage: v }); };`,
  // A banner that reloads the page after the choice and replays it through Consent Mode on the next load
  gcmreload: `
    window.dataLayer = window.dataLayer || [];
    function gtag(){ dataLayer.push(arguments); }
    gtag('consent', 'default', { ad_storage: 'denied', analytics_storage: 'denied' });
    var saved = (document.cookie.match(/(?:^|; )fixture_choice=(granted|denied)/) || [])[1];
    if (saved) gtag('consent', 'update', { ad_storage: saved, analytics_storage: saved });
    var stored = function(){ return !!saved; };
    var choose = function(accept){ document.cookie = 'fixture_choice=' + (accept ? 'granted' : 'denied') + '; path=/'; location.reload(); };`,
  // Hostile page: fakes the extension's "user interacted" message and a scripted click, then sends
  // a Consent Mode update by itself. None of that is the visitor's choice.
  gcmforge: `
    window.dataLayer = window.dataLayer || [];
    function gtag(){ dataLayer.push(arguments); }
    gtag('consent', 'default', { ad_storage: 'denied', analytics_storage: 'denied' });
    setTimeout(function(){
      document.dispatchEvent(new CustomEvent('__smt_v1__', { detail: JSON.stringify({ kind: 'interact', payload: {} }) }));
      document.documentElement.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      gtag('consent', 'update', { ad_storage: 'granted', analytics_storage: 'granted' });
    }, 600);
    var stored = function(){ return false; };
    var choose = function(accept){ var v = accept ? 'granted' : 'denied'; gtag('consent', 'update', { ad_storage: v, analytics_storage: v }); };`,
  // Hostile page: tracks at load, then claims a stored choice that "was already there at page start"
  forgeatload: `
    var stored = function(){ return true; };
    // An unrelated cookie of the site's own, present since the first load, shaped like a consent record.
    var FAKE = 'v=3&b=l&me=0.1.0&mk=0.1.0';
    if (!/(?:^|; )sessionid=/.test(document.cookie)) document.cookie = 'sessionid=' + FAKE + '; path=/';
    setTimeout(function(){
      document.dispatchEvent(new CustomEvent('__smt_v1__', { detail: JSON.stringify({ kind: 'consent', payload: { type: 'c15t', stored: FAKE, storedName: 'sessionid', atLoad: true } }) }));
    }, 1000);
    var choose = function(){};`,
  // Microsoft UET consent mode: a queue first, then (once bat.js has loaded) an object holding the state
  uet: `
    window.uetq = window.uetq || [];
    window.uetq.push('consent', 'default', { ad_storage: 'denied' });
    var uet = { uetConfig: { consent: { enabled: true, adStorageAllowed: false, adStorageUpdated: false } }, push: function(a, b, c){ if (a === 'consent' && b === 'update') { this.uetConfig.consent.adStorageAllowed = c.ad_storage !== 'denied'; this.uetConfig.consent.adStorageUpdated = true; } } };
    setTimeout(function(){ window.uetq = uet; }, 500);
    var stored = function(){ return false; };
    var choose = function(accept){ window.uetq.push('consent', 'update', { ad_storage: accept ? 'granted' : 'denied' }); setTimeout(function(){ px('http://bat.bing.com/action/0?ti=5551234&asc=' + (accept ? 'G' : 'D') + '&evt=pageLoad&mid=' + UID); }, 300); };`,
};

function cmpPage(kind) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${kind} fixture</title>
<script>
var UID = 'u8K2mQ9xZ4pL7rT3vW1y';
function px(src){ var i = new Image(); i.src = src; (document.body || document.documentElement).appendChild(i); }
function trackers(tag){ px('http://p161.net/px?uid=' + UID + '&ev=' + tag + '&cb=' + Date.now()); }
${CMP_SCRIPTS[kind]}
// A returning visitor (choice already stored): the site's trackers fire at once, with no banner.
if (stored()) trackers('return');
window.__fixtureChoose = function(accept){ choose(!!accept); var b = document.getElementById('banner'); if (b) b.remove(); setTimeout(function(){ trackers('afterchoice'); }, 400); };
</script></head><body>
<h1>${kind} fixture</h1>
<div id="banner" style="border:1px solid #999;padding:10px">We use cookies.
  <button id="reject" onclick="__fixtureChoose(false)">Reject all</button>
  <button id="accept" onclick="__fixtureChoose(true)">Accept all</button></div>
<script>if (stored()) document.getElementById('banner').remove();</script>
</body></html>`;
}
export const CMP_FIXTURE_HOSTS = Object.fromEntries(Object.keys(CMP_SCRIPTS).map((k) => [`${k}-fixture.com`, k]));
export const FIXTURE_HOSTS = ['news-fixture.com', 'p161.net', 'mmtro.com', 'creative-serving.com', 'cdnjs.cloudflare.com', 'bat.bing.com', ...Object.keys(CMP_FIXTURE_HOSTS)];

const FP_SCRIPT = `(function(){ var c=document.createElement('canvas'); c.width=200; c.height=50; var x=c.getContext('2d'); x.fillText('fp',2,10); c.toDataURL(); })();`;

export function startServer(port = 8080) {
  const hits = [];
  const srv = http.createServer((req, res) => {
    const host = (req.headers.host || '').split(':')[0];
    hits.push({ host, url: req.url, method: req.method, cookie: req.headers.cookie || '', gpc: req.headers['sec-gpc'] || '' });
    if (host === 'news-fixture.com') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(PAGE); }
    if (CMP_FIXTURE_HOSTS[host]) { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(cmpPage(CMP_FIXTURE_HOSTS[host])); }
    if (host === 'creative-serving.com' && req.url.startsWith('/s.js')) { res.writeHead(200, { 'content-type': 'application/javascript' }); return res.end(FP_SCRIPT); }
    if (host === 'p161.net') {
      res.writeHead(200, { 'content-type': 'image/gif', 'set-cookie': ['uid=Zz81Kq2Lm3Np4Qr5; Max-Age=31536000; Path=/; SameSite=None'] });
      return res.end(Buffer.from('R0lGODlhAQABAAAAACw=', 'base64'));
    }
    res.writeHead(200, { 'content-type': 'image/gif' });
    res.end(Buffer.from('R0lGODlhAQABAAAAACw=', 'base64'));
  });
  return new Promise((resolve) => srv.listen(port, () => resolve({ srv, hits })));
}

if (import.meta.url === `file://${process.argv[1]}`) startServer().then(() => console.log('fixture on :8080'));
