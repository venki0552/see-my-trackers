# See My Trackers v1.0: Implementation Plan

> **For agentic workers:** execute task by task. Each task = write failing test → implement → test passes → commit. Spec: `docs/superpowers/specs/2026-11-24-see-my-trackers-design.md`.

> **Status (2026-11-29, v1.1.0):** Milestones 0–4 are built and released (one spike check, T0.1, was never verified). Milestone 5 is done except the page-load performance measurement (T5.4). Milestone 6 is done except store submission (T6.4), which the owner has put on hold. Milestone 6b (v1.1, consent coverage) is released. Milestone 7 (v2) has not started. Boxes below are ticked only where the work was verified; notes in *italics* say where the build differs from the original plan.

**Goal:** A local-only MV3 extension for Chrome, Edge and Firefox that records consent receipts and shows which companies were contacted after you rejected, with evidence, an optional Enforce mode and GPC.

**Architecture:** Pure TypeScript core (unit-tested with `node:test`) + thin browser adapters. Build with esbuild into `dist/chrome`, `dist/edge`, `dist/firefox`, each with its own manifest.

**Tech stack:** TypeScript, esbuild, tldts, @iabtechlabtcf/core, Ghostery TrackerDB (build-time → `data/trackers.json`), node:test, web-ext (lint/sign). *As built: both e2e suites use puppeteer-core (Chromium over CDP, Firefox over WebDriver BiDi) instead of Playwright and Selenium.*

---

## File structure
*As built: there is no `manifest/` folder (manifests are generated in `scripts/build.mjs`); `tabs`, `badge`, `dnr` and `messages` live inside `src/bg/background.ts`, with `src/bg/report-html.ts` for the HTML export; the limitations page is `src/ui/limits.ts`; `src/core/hmac.ts` was added in 1.0.1. See AGENTS.md for the current layout.*
```
see-my-trackers/
  manifest/base.json, chrome.json, firefox.json   # merged per target
  scripts/build.mjs, build-data.mjs, package.mjs
  data/trackers.json, data/LICENSE (CC BY-NC-SA 4.0 + attribution)
  src/core/{domain,trackers,consent,phase,signals,idsync,rules,redact,cookies,types}.ts
  src/bg/{background,store,tabs,badge,dnr,messages}.ts
  src/content/{probe,relay}.ts
  src/ui/{popup,dashboard,onboarding,limitations}.{html,ts,css}, src/ui/shared.ts
  tests/unit/*.test.ts
  tests/fixtures/site/* (fake site, fake TCF CMP, fake trackers), tests/fixtures/server.mjs
  tests/e2e/chrome.e2e.mjs, tests/e2e/firefox.e2e.mjs
  store/ (listing text, screenshots, privacy policy)
  LICENSE (GPL-3.0-or-later), README.md, PRIVACY.md, LIMITATIONS.md
```

## Milestone 0: Spike (validate platform assumptions)
- [ ] **T0.1** Chrome for Testing: MV3 service worker receives `webRequest.onBeforeRequest`/`onSendHeaders`(`extraHeaders`)/`onHeadersReceived`/`onErrorOccurred` after the worker has been idle and killed. *Accept:* events are logged after a 60 s idle period. *The listeners work in every e2e run, but no test idles the worker for 60 s first, so the idle-restart case is not verified.*
- [x] **T0.2** Firefox: same, with an event-page background; host permission grant flow on install. *The e2e grants host access through a browser preference; the install-time grant prompt (onboarding button) is not covered by an automated test.*
- [x] **T0.3** MAIN-world content script at `document_start` can call `__tcfapi` and see `dataLayer` pushes (Chrome + Firefox 128+).
- [x] **T0.4** DNR-blocked request shows up as `onErrorOccurred` with `net::ERR_BLOCKED_BY_CLIENT` (Chrome) / `NS_ERROR_ABORT` (Firefox).
- [x] **T0.5** License check of every runtime dependency → recorded in `NOTICE`. *Runtime code is Apache-2.0 and MIT; the tracker data is CC BY-NC-SA 4.0.*

## Milestone 1: Core (pure, TDD)
- [x] **T1.1 `domain.ts`:** `siteOf(url)`, `isThirdParty(reqHost, site, ownerOf)`. Tests: subdomains, IPs, localhost, `.co.uk`, same-owner exception.
- [x] **T1.2 `build-data.mjs` + `trackers.ts`:** compact map `{domains: {d: pid}, patterns: {pid: [name, cat, orgId]}, orgs: {orgId: [name, country, contact, policyUrl]}}`; `lookup(host)` walks suffixes. Tests: `www.google-analytics.com` → Google/site_analytics; unknown → null; longest suffix wins.
- [x] **T1.3 `consent.ts`:** normalizers for TCF (`tcData` + decoded string), GPP, OneTrust (`OptanonActiveGroups`), Cookiebot (`Cookiebot.consent`), Didomi, Usercentrics, GCM (`['consent','update',{...}]`). Output `ConsentState`. Tests per platform: reject / accept / partial / still pending.
- [x] **T1.4 `phase.ts`:** latest-receipt-wins timeline; cmp-detected-without-choice → `pre_choice`. Tests: revocation, manual overrides API, events before first receipt.
- [x] **T1.5 `redact.ts`:** salted SHA-256 prefix for values; keep param names; cap URL length. Tests: deterministic per salt, no raw value survives. *1.0.1: HMAC-SHA-256 keyed with a per-install salt (`hmac.ts`); ID-like and personal path segments are hashed too.*
- [x] **T1.6 `signals.ts`:** `dataSending(type, url, hasBody)`, identifier-like param extraction (length ≥ 8, high entropy, not timestamps/common words), `gcs` parse, `usprivacy`/GPP opt-out parse. Tests with real captured URLs (GA4 collect, Meta pixel, DoubleClick).
- [x] **T1.7 `idsync.ts`:** per-tab map hash → orgs; emits a finding when the count of orgs reaches ≥ 2 (excluding the first party). Tests.
- [x] **T1.8 `rules.ts`:** R1–R10 → `Finding {id, severity, confidence, org, count, firstTs, text}`; aggregation per site and per org. Tests per rule + plain-language text snapshot.
- [x] **T1.9 `cookies.ts`:** known-cookie dictionary (~60 common trackers) + `classifyCookie(name, domain)`. Tests.

## Milestone 2: Background adapters
- [x] **T2.1 `tabs.ts`:** tabId → top site from `webNavigation.onCommitted` (frameId 0) plus a request-initiator fallback; handles prerender and back/forward cache.
- [x] **T2.2 `background.ts`:** top-level listener registration (MV3 rule); normalize Chrome `initiator` vs Firefox `documentUrl/originUrl`; drop extension/own requests; classify → event.
- [x] **T2.3 `store.ts`:** IndexedDB with batched writes (500 ms), per-tab in-memory index rebuilt from IDB on worker wake; retention sweep on startup + daily alarm.
- [x] **T2.4 `badge.ts`:** red = after-reject tracking orgs, orange = pre-choice orgs; per tab; resets on navigation.
- [x] **T2.5 `dnr.ts`:** GPC header rule (id 1); Enforce rules per site (ids 1000+); cookie cleanup on enable.
- [x] **T2.6 `messages.ts`:** typed RPC for popup/dashboard (`getTabReport`, `getSiteReport`, `getProfile`, `setManualReceipt`, `setEnforce`, `exportSite`, `wipe`, `settings`). Validate sender is the extension itself.

## Milestone 3: Page probes
- [x] **T3.1 `probe.ts` (MAIN):** consent-platform polling with backoff (0–15 s) plus event listeners; `dataLayer.push` wrapper; GPC navigator property; observe-only fingerprint wrappers with stack → script URL attribution; one tagged postMessage channel. Must not throw into the page (all wrapped in try/catch).
- [x] **T3.2 `relay.ts` (ISOLATED):** accepts only same-window messages with the tag; forwards to background; per-frame rate limit.

## Milestone 4: UI
- [x] **T4.1 Popup:** receipt card + "I rejected / I accepted" buttons; findings grouped (After you rejected / Before you chose / Other third parties); company rows expand to evidence; Enforce toggle; links to dashboard & limitations.
- [x] **T4.2 Dashboard:** company profile table (sites seen, after-reject sites, categories, country), site list, site report view, export JSON/HTML, settings (GPC, retention, wipe).
- [x] **T4.3 Onboarding + Limitations pages;** Firefox host-permission request button.

## Milestone 5: Verification
- [x] **T5.1 Fixture e2e (Chromium):** fake TCF site: reject → tracker beacon → popup report contains R1, R3, R6, R9 and badge = 2. *Passes on 1.0.1 in Chrome for Testing 158 and Edge 158.*
- [x] **T5.2 Fixture e2e (Firefox):** same via Selenium/geckodriver. *Runs through puppeteer-core (WebDriver BiDi); passes on 1.0.1 in Firefox 161.*
- [x] **T5.3 Real sites (Chrome/Edge/Firefox):** ≥15 sites; log the results table in `docs/validation/2026-11-real-sites.md`; investigate every false positive. *Reports: `docs/validation/2026-11-24-validation.md` (Chrome) and `docs/validation/2026-11-29-validation-1.0.1.md` (Edge). Firefox has the fixture e2e only; a real-site run in Firefox is still open.*
- [ ] **T5.4 Performance + "no outbound calls" check.** *Done: the 1.0.1 release bundles contain no `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `EventSource` or `importScripts` calls (static check). Open: the page-load overhead measurement from spec §8 has not been run.*

## Milestone 6: Release
- [x] **T6.1** `npm run package` → `see-my-trackers-chrome.zip`, `-edge.zip`, `-firefox.zip`, plus the source zip for AMO review.
- [ ] **T6.2** Store listings, privacy policy, screenshots in `store/`. *Done: listing text (`store/listing.md`), privacy policy (`PRIVACY.md`), 512 px icon. Open: the 1280×800 store screenshots (`store/screenshots/`) have not been made.*
- [x] **T6.3** GitHub repo + v1.0.0 release (owner's account; owner approves publishing). *v1.0.1 (security hardening) released 2026-11-29.*
- [ ] **T6.4** Owner submits to Chrome Web Store, Edge Add-ons, AMO with the prepared files. *On hold (owner decision, 2026-11-29). Until then the extension is installed from a GitHub release.*

## Milestone 6b (v1.1): Consent coverage (released 2026-11-29 as v1.1.0)
- [x] **T6b.1** Google Consent Mode `update` is the user's choice only after an interaction on the same page, or before a reload of it (`interactionApplies`). *Found by validation: silktide.com and complianz.io gave receipts with no click.*
- [x] **T6b.2** Stored-choice adapters: CookieConsent (`cc_cookie` + live API), Klaro (cookie or localStorage; config from `klaroConfig`, `data-config` or `klaroApiConfigs`), tarteaucitron (cookie), c15t v3 (compact cookie and JSON record). Unit tests per platform; fixture sites; `tests/e2e/consent-platforms.e2e.mjs`.
- [x] **T6b.3** Shopify Customer Privacy API (`currentVisitorConsent()`).
- [x] **T6b.4** Microsoft UET consent mode as a receipt source, and R10 for UET `asc=D` pings.
- [x] **T6b.5** A returning visitor's stored choice is dated to the page start (`receiptTime`).
- [ ] **T6b.6** Open: c15t is checked against its published source and a fixture only, with no live site confirmed. Microsoft Clarity's consent signal is not read (no readable state once its script has loaded; it follows Google Consent Mode). CookieYes and Complianz have no adapter of their own; they are read through Google Consent Mode. Osano's old cookieconsent, Fides and Silktide are not read.

## Milestone 7 (v2): First-party & self-hosted analytics (spec §11)
- [ ] **T7.1** `core/firstparty.ts`: endpoint signature table + matcher (tests with real captured URLs for PostHog, Matomo, Plausible, Umami, Snowplow, Segment, Rudder, Amplitude, Mixpanel, proxied GA4, sGTM).
- [ ] **T7.2** Probe: library-global fingerprints (L1) → `analyticsLib` page messages.
- [ ] **T7.3** Background: stop dropping first-party requests; classify via T7.1 into tier `own_analytics`.
- [ ] **T7.4** Firefox CNAME uncloaking (L3) with a cached `dns.resolve` + CNAME tracker list (license check first).
- [ ] **T7.5** Session-replay heuristic (L4) + stable first-party ID heuristic (L5) with false-positive corpus.
- [ ] **T7.6** Rules R11–R13, popup section "Site's own analytics", dashboard column.
- [ ] **T7.7** Fixture pages for each product + real-site validation (≥10 sites known to self-host PostHog/Matomo/Plausible).
