# See My Trackers

**See which companies your browser talks to after you click "Reject" on a cookie banner.**

Website: **[venki0552.github.io/see-my-trackers](https://venki0552.github.io/see-my-trackers/)** (what it is, how to read it, install steps).

Cookie banners promise a choice. A 2024 study of ~97,000 websites found that over 65% of sites offering an opt-out still collect data after you refuse (Bouhoula et al., USENIX Security 2024). See My Trackers lets you check this yourself on every site you visit, with evidence you can export.

<img src="docs/images/popup.png" alt="See My Trackers popup" width="360">

<sub>Popup on the end-to-end test site (simulated trackers). Real-site results are in the validation report.</sub>

## What it does
- 🧾 **Consent receipt:** records what you chose, when, and how. Supported: IAB TCF, IAB GPP / US Privacy, OneTrust, Cookiebot, Didomi, Usercentrics, Shopify's consent banner, the open-source banners CookieConsent (vanilla-cookieconsent), Klaro, tarteaucitron and c15t, Google Consent Mode, Microsoft UET consent mode, or your own "I rejected" mark. Where a banner stores your choice, it is also picked up on later visits.
- 🔴 **After-reject audit:** which tracking companies were contacted after your "no", and whether they received data, set or read cookies, shared an ID with another company, or ran fingerprinting code.
- 🏢 **Named companies:** domains mapped to the companies that own them, with category, country and privacy contact.
- 🌍 **Cross-site profile:** "Google showed up on 41 sites; 12 of them after you rejected."
- 📄 **Evidence export:** HTML report + JSON, with identifiers hashed.
- 🛑 **Enforce my "No":** one switch blocks those companies on that site and deletes their cookies.
- ✋ **Global Privacy Control:** sends the legally recognized US opt-out signal (on by default).
- 🔒 **Local-only:** no servers, accounts or analytics. The extension makes **no network requests of its own**.

## Install

> See My Trackers is not on the Chrome Web Store, Edge Add-ons or Firefox Add-ons yet. Install it from a release. The file names below use version 1.1.0; newer releases follow the same pattern.

### Chrome, Brave, Opera, Vivaldi (any Chromium 111+)
1. Download `see-my-trackers-1.1.0-chrome.zip` from the [latest release](../../releases/latest) and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and select the unzipped folder (the one that contains `manifest.json`).
4. Pin the 👁 icon: puzzle-piece menu → pin **See My Trackers**.

### Microsoft Edge
1. Download `see-my-trackers-1.1.0-edge.zip` from the [latest release](../../releases/latest) and unzip it.
2. Open `edge://extensions` and turn on **Developer mode** (left panel).
3. Click **Load unpacked** and select the unzipped folder.

### Firefox 140+ (desktop)
1. Download `see-my-trackers-1.1.0-firefox.zip` from the [latest release](../../releases/latest).
2. Open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → select the zip (or `manifest.json` inside it).
3. Temporary add-ons are removed when Firefox restarts. A permanent install needs a signed build, which will come with the Firefox Add-ons listing.

### Safari
Not supported. Safari doesn't let MV3 extensions observe network requests, which is the core of how this works.

## Use it
1. Visit a website and click **Reject all** (or "Necessary only") on its cookie banner.
2. Watch the toolbar icon: **red number** = tracking companies contacted *after* you rejected; **orange** = before any consent choice was recorded.
3. Click the icon to see which companies, what they did, and the findings. **Export report** saves the evidence.
4. Optional: **Enforce my "No"** blocks those companies on that site. **Dashboard** shows the cross-site view.

If a site uses a custom banner the extension can't read, click **I rejected** in the popup so your choice is still recorded.

## Findings
| Rule | Meaning | Severity |
|---|---|---|
| R1 | A tracking company received data (beacon, pixel, collect call) after you rejected | High |
| R2 | A tracking company was contacted after you rejected (shares your IP and the page) | Medium |
| R3 | A tracking cookie was set after you rejected | High |
| R4 | An existing tracking cookie was still sent after you rejected | High |
| R5 | A third-party script used fingerprinting-prone APIs (canvas, WebGL, audio, fonts) after you rejected | Medium (heuristic) |
| R6 | The same identifier was sent to two or more companies (ID sharing) | High |
| R7 | The consent banner recorded "accepted" after you marked "rejected" | High |
| R8 | GPC was sent, but the site's US privacy signal says you didn't opt out | Medium |
| R9 | Tracking before any consent choice was recorded | Medium |
| R10 | "Consent denied" pings still sent to Google (Consent Mode) or Microsoft (UET consent mode): no advertising cookies, but page and device details | Info |

On US sites, "rejected" means **opted out of sale/sharing** (GPP / GPC). US law still allows some processing after that opt-out, and the extension words its findings accordingly.

## Limits (also shown in the extension)
No browser tool can see data that sites forward **server-to-server**. Trackers disguised as the site's own subdomain aren't counted. Fingerprinting detection is heuristic. Results are **observations, not legal verdicts**. Full list: [LIMITATIONS.md](LIMITATIONS.md).

## Validation
- Automated end-to-end tests pass in **Chrome for Testing 158**, **Microsoft Edge 158** and **Firefox 161**: consent receipt, every finding type, GPC header + JS signal, Enforce blocking, no raw IDs in exports.
- **Real sites (owner's Chrome, macOS, 1.0.0):** every company reported after a reject was confirmed in the browser's own network log (6/6). In a 16-site automated Chromium run, 49 of 51 were confirmed; the other 2 were cookie-only events with no network request to match.
- **Real sites (Edge, 1.0.1):** in the same 16-site automated run, 42 of 44 after-reject reports were confirmed by the request log.
- **Consent platforms (1.1.0):** a fixture site per platform passes in Chrome for Testing and Edge; on real sites, Klaro (2 sites), tarteaucitron and CookieConsent gave correct "rejected" receipts. c15t and Shopify's banner are not confirmed on a live site yet.
- Details: [1.1.0 report](docs/validation/2026-11-29-validation-1.1.0.md) (consent platforms), [1.0.1 report](docs/validation/2026-11-29-validation-1.0.1.md) (all three browsers, Edge real sites) and [1.0.0 report](docs/validation/2026-11-24-validation.md) (Chrome real sites, bugs found and fixed).

## Build from source
Requirements: Node 22+, npm.
```bash
npm ci
npm run data        # regenerate data/trackers.json from Ghostery TrackerDB
npm test            # unit tests (node:test)
npm run typecheck
npm run build       # → dist/chrome, dist/edge, dist/firefox
npm run package     # → release/*.zip (+ source zip for AMO review)
npm run site        # → dist/site (the documentation website, published by GitHub Pages)
```
End-to-end tests:
```bash
node tests/e2e/chrome.e2e.mjs                                                  # needs Chrome for Testing, Chromium or Edge (CHROME_BIN)
node tests/e2e/chrome.e2e.mjs dist/edge                                        # same test against the Edge package
node tests/e2e/consent-platforms.e2e.mjs                                       # one fixture site per consent platform (same CHROME_BIN, SMT_PORT)
SMT_TEST=1 node scripts/build.mjs firefox && node tests/e2e/firefox.e2e.mjs    # needs Firefox (FIREFOX_BIN)
node tests/e2e/real-sites.mjs                                                  # real-site run (network)
```
Notes:
- Regular Google Chrome no longer accepts `--load-extension`, so point `CHROME_BIN` at Chrome for Testing (`npx @puppeteer/browsers install chrome@stable`), Chromium or Microsoft Edge.
- The Chromium test serves its fixture site on port 8080. If that port is taken, set `SMT_PORT`, for example `SMT_PORT=18080`. The Firefox test uses port 80.

## How it works
- **Background** (Chrome service worker / Firefox event page) observes requests with `webRequest` (observation only; pages can't hide from it). It classifies third parties with the bundled tracker database and labels each event by phase: *before any choice*, *after you rejected*, *after you accepted*, *no banner*.
- **Page probe** (main world, `document_start`) reads consent platforms' public APIs and notes calls to fingerprinting-prone APIs. It never changes page behavior.
- **Rules engine** (pure TypeScript, unit-tested) turns events + consent receipts into findings with severity and confidence.
- **Enforce** uses `declarativeNetRequest` rules scoped to that site. It blocks only those companies' tracking domains, never sign-in/CAPTCHA hosts or sites you visit directly, so it won't log you out of Google or Microsoft.

Design spec and plan: [`docs/superpowers/`](docs/superpowers/). Contributor/agent guide: [AGENTS.md](AGENTS.md).

## Privacy
Everything stays on your device. URL parameter values and ID-like path segments are replaced with keyed hashes (HMAC-SHA-256, per-install key) before storage. See [PRIVACY.md](PRIVACY.md). To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Roadmap
- v1.1 (released): more consent platforms (Shopify, CookieConsent, Klaro, tarteaucitron, c15t, Microsoft UET), stored choices read on return visits, and Consent Mode updates counted as your choice only after you interact.
- Next: auto-reject banners (via `@duckduckgo/autoconsent`), Firefox CNAME uncloaking.
- v1.2: three evidence levels (identified you / received data / contacted) and a "no declared legal basis" check against the IAB vendor list.
- v2.0: first-party and self-hosted analytics detection (PostHog, Matomo, Plausible, Umami, proxied GA, session replay).

## License
- Code: **GPL-3.0-or-later** ([LICENSE](LICENSE)).
- Tracker data (`data/trackers.json`): derived from [Ghostery TrackerDB](https://github.com/ghostery/trackerdb), **CC BY-NC-SA 4.0** ([data/LICENSE](data/LICENSE)). Distributions that include it are **non-commercial**.
