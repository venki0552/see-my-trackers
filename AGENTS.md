# AGENTS.md: guide for AI coding agents (and humans)

See My Trackers is a local-only, cross-browser (Chrome/Edge/Firefox) MV3 extension that records the user's cookie-consent choice and shows which tracking companies their browser contacts relative to that choice.

## Read first
1. `docs/superpowers/specs/2026-11-24-see-my-trackers-design.md`: the design spec (source of truth for behavior, rules, limits).
2. `docs/superpowers/plans/2026-11-24-see-my-trackers-v1.md`: the task plan, including the v2 milestone.
3. `LIMITATIONS.md` and `PRIVACY.md`: promises to users. Don't break them.

## Commands
```bash
npm ci                 # install
npm test               # unit tests (node:test via tsx) — must stay green
npm run typecheck      # tsc --noEmit — must stay clean
npm run build          # dist/{chrome,edge,firefox}
SMT_TEST=1 node scripts/build.mjs firefox chrome   # test builds with the page→extension test bridge
node tests/e2e/chrome.e2e.mjs                      # Chromium e2e (fixture site); CHROME_BIN = Chrome for Testing, Chromium or Edge
node tests/e2e/chrome.e2e.mjs dist/edge            # the same test against the Edge package
node tests/e2e/consent-platforms.e2e.mjs           # one fixture site per consent platform (Chromium or Edge)
node tests/e2e/firefox.e2e.mjs                     # Firefox e2e (uses dist/firefox-test); FIREFOX_BIN
npx web-ext lint --source-dir dist/firefox --self-hosted   # must report 0 errors / 0 warnings
npm run package        # release zips
npm run site           # documentation website → dist/site (preview: python3 -m http.server -d dist/site)
```

Regular Google Chrome no longer accepts `--load-extension`; use Chrome for Testing (`npx @puppeteer/browsers install chrome@stable`), Chromium or Edge. The Chromium fixture server listens on port 8080 (override with `SMT_PORT`); the Firefox one needs port 80. CI runs unit tests, typecheck, build and lint, not the e2e suites, so run them locally before a release.

## Layout
| Path | What lives there |
|---|---|
| `src/core/` | **Pure TypeScript.** No browser APIs. All logic: domains, tracker lookup, consent normalization, phases, signals, ID-sync, rules, redaction, cookie dictionary. Every change needs unit tests in `tests/unit/`. |
| `src/bg/` | Background adapters: webRequest/cookies/webNavigation listeners, IndexedDB store, badge, DNR (GPC + Enforce), UI RPC. Keep thin. |
| `src/content/probe.ts` | MAIN-world probe at `document_start`. Reads consent-platform APIs; observes fingerprinting APIs. |
| `src/content/relay.ts` | ISOLATED-world relay: probe → background. |
| `src/content/gpc.ts` | MAIN-world `navigator.globalPrivacyControl`, registered only while GPC is on. |
| `src/ui/` | Popup, dashboard, onboarding. Vanilla TS + one CSS file. |
| `scripts/` | `build.mjs` (per-browser manifests), `build-data.mjs` (TrackerDB → `data/trackers.json`), `package.mjs`. |
| `tests/` | `unit/`, `fixtures/` (fake site + fake TCF CMP + fake trackers), `e2e/`. |
| `site/` | The documentation website (GitHub Pages): `layout.html`, `pages/*.html`, `assets/`. Built by `scripts/build-site.mjs`, published by `.github/workflows/pages.yml`. No framework, no external resources (its own CSP forbids them). Keep its facts in step with README, LIMITATIONS.md and PRIVACY.md. |

## Invariants (don't break these)
1. **No network requests by the extension.** No fetch/XHR to any server, no remote config, no telemetry, no remote code (store policy + privacy promise).
2. **Never store raw identifiers.** URL parameter values, and path segments that look like IDs or personal data (emails, long tokens), go through `redactUrl` / `hashValue` (HMAC-SHA-256 keyed with a random per-install salt, truncated to 64 bits) before storage or export. The e2e tests assert that the raw fixture ID never appears in an export. Exports carry only a coarse browser name, never the full user agent.
3. **Page strings are hostile.** In the UI, use `h()` / `textContent`, never `innerHTML`. `report-html.ts` escapes every value with `esc()`.
4. **The probe must never break pages.** Everything is wrapped in try/catch, hooks are observe-only (Proxy + `Reflect.apply`), and there's no spoofing.
5. **Register MV3 listeners synchronously at top level** in `background.ts`. The service worker can restart at any time, so rebuild state from `storage.session` / IndexedDB.
6. **One codebase for all browsers.** Use the `api` handle from `src/shared/api.ts`. Feature-detect (e.g. the `extraHeaders` fallback); don't branch on user agent beyond `IS_FIREFOX`.
7. **Wording is observational.** Say "contacted", "observed", "may indicate"; never "illegal". US/GPP receipts say "opted out of sale/sharing", not "rejected".
8. **Test-only code** stays behind `__TEST__` / `__BRIDGE_READONLY__`. Release builds must not contain the test bridge (check: `grep -c testResult dist/chrome/relay.js` → 0).
9. **Page-world messages are untrusted.** The MAIN-world probe can be imitated by any page script. Consent messages only describe the site's own choice; fingerprinting reports are accepted only for script hosts the background actually saw load on that tab (`scriptHosts`). Per-page events are capped (`MAX_EVENTS_PER_PAGE`).
10. **Enforce must not break sign-in.** It blocks only tracking-category domains (`trackingDomainsOfOrg`), never a site the user visits directly, never auth/CAPTCHA hosts (`AUTH_AND_CAPTCHA_HOSTS`, reCAPTCHA paths allowed), and deletes cookies only for tracker hosts seen on that site.
11. **A site's own signal is not the user's choice.** Consent Mode `update` signals (Google, Microsoft UET) are also sent by sites on their own (regional defaults, replays). They become a receipt only when a click or key press on the same page came first (`interactionApplies`). Any new signal of that kind follows the same rule. Facts like "the user interacted" and "this choice was already stored when the page started" are established in the isolated-world `relay.ts` (trusted events only; its own snapshot of storage at `document_start`), never taken from the page-world probe, which any page can imitate.
12. **Supply chain.** GitHub Actions are pinned to commit SHAs. Never interpolate `${{ github.event.* }}` into `run:`; pass it through `env:`. Build scripts use `execFileSync` with argument arrays, not shell strings.
13. **Licenses.** Code is GPL-3.0-or-later. `data/trackers.json` is CC BY-NC-SA 4.0 (Ghostery TrackerDB): keep the attribution and don't make it commercial. Check any new data source's license before bundling it.

## Adding a consent platform
1. Check the platform's real API or stored format against its published build first; don't write an adapter from memory.
2. Add the source to `ConsentSource` (`types.ts`), a raw payload variant + normalizer in `src/core/consent.ts`, and `SOURCE_LABEL` / `SOURCE_RANK` entries, with unit tests for reject / accept / partial / pending (`tests/unit/consent-platforms.test.ts`).
3. Read it in `probe.ts` (top frame only), emitting a `consent` message only when the state changes. For a stored choice (cookie or localStorage), send the raw value capped in length and parse it in the normalizer; add the platform's default storage name to `STORED_NAME` in `relay.ts`, which checks in the isolated world that this exact value was already there at page start (the name is never taken from the page); a returning visitor's choice then covers the page from its first request. Hold a stored value back until the page's library config is available (`libraryWait`). The receipt summary (`raw`) must never contain IDs from the stored value.
4. Add a fixture in `tests/fixtures/server.mjs` (`CMP_SCRIPTS`) and a row in `tests/e2e/consent-platforms.e2e.mjs`.
5. Update the platform list in README, LIMITATIONS.md, `src/ui/limits.ts` and `store/listing.md`.

## Adding a finding rule
1. Add the rule id to `Finding['rule']` in `src/core/types.ts`.
2. Implement it in `deriveFindings` (`src/core/rules.ts`) with severity, confidence and plain-language text. Add it to `ruleRank`.
3. Add unit tests, plus a README findings-table row.

## Definition of done
Unit tests green · typecheck clean · Chromium and Firefox e2e PASS · `web-ext lint` 0/0/0 · no raw IDs in exports · docs updated (README, spec/plan when behavior changes).
