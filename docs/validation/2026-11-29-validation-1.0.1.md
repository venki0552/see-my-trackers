# Validation report: See My Trackers 1.0.1 (2026-11-29)

This report covers the 1.0.1 release build (security hardening) and adds Microsoft Edge, which the 1.0.0 report left as a manual checklist. The 1.0.0 report, including the real-site run in the owner's own Chrome, is in [2026-11-24-validation.md](2026-11-24-validation.md).

All runs were on macOS (Apple silicon), from a US network, with fresh browser profiles.

## 1. Automated checks
| Check | Environment | Result |
|---|---|---|
| Unit tests (core engine) | Node 26.3 locally; Node 22 in CI | **17/17 pass** |
| Typecheck (`tsc --noEmit`) | | **clean** |
| Build | `dist/chrome`, `dist/edge`, `dist/firefox`, all at 1.0.1 | **ok** |
| `web-ext lint` on `dist/firefox` | | **0 errors, 0 warnings, 0 notices** |
| Test bridge absent from release build | `grep -c testResult dist/chrome/relay.js` | **0** |
| End-to-end, fixture site, release package `dist/chrome` | Chrome for Testing 158.0.8127.88 | **PASS** |
| End-to-end, fixture site, release package `dist/edge` | Microsoft Edge 158.0.4370.33 | **PASS** |
| End-to-end, fixture site, test build `dist/firefox-test` | Firefox 161.0 | **PASS** |

The fixture run gave the same result in all three browsers: receipt "rejected" from IAB TCF; 2 tracking companies after the reject and 1 before any choice; findings R1, R3, R5, R6 and R9; the CDN not counted as tracking; Enforce blocked 4 domains and 5 blocked attempts were recorded; the raw fixture identifier did not appear in the export. The Chromium and Edge runs also check `navigator.globalPrivacyControl`, the `Sec-GPC: 1` header, and that the popup and dashboard pages render.

CI runs the unit tests, typecheck, build and lint. It does not run the end-to-end suites; those were run by hand for this report.

## 2. Real sites in Microsoft Edge
Method: `tests/e2e/real-sites.mjs` drove headless Edge 158.0.4370.45 with the release package `dist/edge`, a fresh profile and GPC on (the default). For each site it loaded the page, tried to reject on the banner, then read the extension's report. **Ground truth:** for every company reported "after reject", the browser's own request log must contain a request to one of that company's hosts after the choice. The choice time is the reject click or, where the site recorded an opt-out with no click (GPC → GPP), the time of the receipt. Raw results: [real-sites-edge.json](real-sites-edge.json).

| Site | Signals seen | How the choice was made | Receipt recorded | Tracking cos. after reject | Confirmed by request log | Tracking cos. before any choice |
|---|---|---|---|---|---|---|
| theguardian.com | GPP | no click (GPC) | opted out (GPP) | 9 | 9/9 | 1 |
| bbc.com | TCF + GPP | no click (GPC) | opted out (GPP) | 5 | 5/5 | 1 |
| nytimes.com | GPP | no click (GPC) | opted out (GPP) | 13 | 13/13 | 12 |
| elpais.com | TCF + Didomi | Didomi's "disagree to all" API | rejected (Didomi) | 3 | 3/3 | 5 |
| stackoverflow.com | OneTrust + GCM + GPP | clicked OneTrust "reject all" | rejected (OneTrust) | 14 | 12/14 | 3 |
| independent.co.uk | TCF + GPP + GCM | no reject clicked | none | 0 | n/a | 63 |
| corriere.it | TCF | no reject clicked | none | 0 | n/a | 17 |
| cnn.com | OneTrust | no reject clicked | none | 0 | n/a | 4 |
| lemonde.fr | TCF | no reject clicked | none | 0 | n/a | 2 |
| spiegel.de | TCF ("pay or consent" wall) | no free reject | none | 0 | n/a | 1 |
| booking.com | OneTrust | no reject clicked | none | 0 | n/a | 1 |
| weather.com | none | n/a | none | 0 | n/a | 0 (10 tracking cos., no consent platform detected) |
| reuters.com, forbes.com, imdb.com | none | n/a | none | 0 | n/a | 0 |
| dailymail.co.uk | n/a | n/a | run error ("no report") | n/a | n/a | n/a |

"No reject clicked" means the harness found no reject control: either the site offered no banner to this US visitor or the harness did not recognize it.

**Precision (Edge): 42 of 44** after-reject company reports were confirmed by the request log. The 2 unconfirmed were both on stackoverflow.com and were not traced to a specific company in this run. In the 1.0.0 Chrome run the 2 unconfirmed reports were on the same site and were cookie-only events, which have no network request to match.

The same harness change (using the receipt time when there is no click) was not applied retroactively to the 1.0.0 Chrome numbers.

## 3. Edge checklist from the 1.0.0 report
| Step | Result |
|---|---|
| 1. Extension loads in Edge with no errors | The service worker started and the popup and dashboard rendered in every Edge run. The error list on `edge://extensions` itself was not read. |
| 2. lemonde.fr → "Reject all cookies" → popup says "You rejected tracking … via IAB TCF" | **Not reproduced.** From a US network in headless Edge, the harness found no reject button on lemonde.fr (TCF was detected, no choice was recorded). The TCF reject path is covered by the fixture test in Edge ("You rejected tracking" appears in the popup), and a real EU banner by elpais.com (rejected via Didomi, 3/3 confirmed). |
| 3. stackoverflow.com → "Necessary cookies only" → popup lists Google under "After you rejected" | **Pass.** Receipt "rejected (OneTrust)"; Google is among the 14 companies reported after the reject. |
| 4. Popup → Dashboard → Companies tab lists the companies | **Pass.** The dashboard's Companies view rendered in the fixture run, and the cross-site profile after the real-site run listed Google on 11 sites (5 after a reject). |

These runs used headless Edge with a fresh profile. They do not replace a look at the toolbar badge and popup in the owner's everyday Edge profile, which is still worth two minutes by hand.

## 4. "No network requests of its own"
Static check on the 1.0.1 release bundles (`background`, `popup`, `dashboard`, `onboarding`, `relay`, `probe`, `gpc` for all three browsers): no calls to `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `EventSource` or `importScripts`. A capture of the extension's own traffic (`chrome://net-export`) was not made.

## 5. Not done
- Page-load overhead measurement (spec §8: under 5% on the top test sites).
- Real-site run in Firefox (the Firefox fixture test passes).
- A 60-second idle-then-wake test of the Chromium service worker (plan T0.1).
- The real-site run in the owner's logged-in Chrome profile was not repeated for 1.0.1.

## 6. Observations for later versions
- **Google Consent Mode "update" without a click.** On silktide.com (checked separately in Chrome for Testing), the extension recorded "accepted (Google Consent Mode)" although the harness clicked nothing, so the site itself sent the consent update. A consent "update" is currently treated as the user's choice. It should count only after a user interaction, or be worded as "the site recorded".
- **Consent platforms with no adapter.** In the same separate check, a decline on Klaro (klaro.org, kiprotect.com) and on c15t (c15t.com) produced no receipt. CookieYes (cookieyes.com) and Complianz (complianz.io) were recorded through Google Consent Mode on their own sites.
- The harness regex did not match "Reject all cookies" exactly; that wording is now included.
