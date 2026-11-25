# See My Trackers

**See which companies your browser talks to after you click "Reject" on a cookie banner.**

Cookie banners promise a choice. Research on ~100,000 sites found that more than 65% of sites with an opt-out still collect data after you refuse (USENIX Security 2024). See My Trackers lets you check this yourself, on every site you visit, with evidence.

- 🧾 **Consent receipt:** records what you chose, when, and how (IAB TCF, GPP, OneTrust, Cookiebot, Didomi, Usercentrics, Google Consent Mode, or your own "I rejected" mark).
- 🔴 **After-reject audit:** which tracking companies were contacted after your "no", whether they set or read cookies, received data, shared an ID with another company, or ran fingerprinting code.
- 🏢 **Named companies:** domains mapped to the companies that own them (category, country, privacy contact).
- 🌍 **Cross-site profile:** "Google showed up on 41 sites; 12 of them after you rejected."
- 📄 **Evidence export:** HTML report + JSON (identifiers hashed).
- 🛑 **Enforce my "No":** one switch blocks those companies on that site and deletes their cookies.
- ✋ **Global Privacy Control:** sends the legally recognized opt-out signal (on by default).
- 🔒 **Local-only:** no servers, no accounts, no analytics. The extension makes no network requests of its own.

Works in **Chrome, Edge, Brave, Opera, Vivaldi** (Chromium 111+) and **Firefox 140+** (desktop; Android 142+). Not available for Safari: Safari doesn't let extensions observe network requests.

## Install (developer mode, before store approval)
- **Chrome / Edge / Brave:** open `chrome://extensions` (Edge: `edge://extensions`) → turn on **Developer mode** → **Load unpacked** → choose `dist/chrome` (Edge: `dist/edge`).
- **Firefox:** open `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on** → choose `dist/firefox/manifest.json` (temporary until restart; the signed .xpi comes from AMO).

## Build from source
```bash
npm ci
npm run data      # regenerate data/trackers.json from Ghostery TrackerDB
npm test          # unit tests
npm run build     # dist/chrome, dist/edge, dist/firefox
npm run package   # release/*.zip incl. source zip for AMO review
node tests/e2e/chrome.e2e.mjs                                 # Chromium end-to-end (fixture site)
SMT_TEST=1 node scripts/build.mjs firefox && node tests/e2e/firefox.e2e.mjs   # Firefox end-to-end
node tests/e2e/real-sites.mjs                                 # real-site validation run
```

## How it works
- The **background** watches requests with `webRequest` (observation only; pages can't hide from it), classifies each third party with the bundled tracker database, and labels it by phase: *before you chose*, *after you rejected*, *after you accepted*, or *no banner*.
- A **page probe** (main world, document_start) reads the consent banner's public API and notes calls to fingerprinting-prone browser features. It never changes page behavior.
- **Findings** (R1–R10) are generated with a severity and a confidence level. See `docs/superpowers/specs/` for the full design.
- **Enforce** uses `declarativeNetRequest` rules scoped to that site.

## Limitations (also shown in the extension)
See [LIMITATIONS.md](LIMITATIONS.md). Most important: data shared **server-to-server** is invisible to any browser tool, and these are **observations, not legal verdicts**.

## Privacy
See [PRIVACY.md](PRIVACY.md).

## License
- Code: **GPL-3.0-or-later** (see `LICENSE`).
- Tracker data (`data/trackers.json`): derived from [Ghostery TrackerDB](https://github.com/ghostery/trackerdb), **CC BY-NC-SA 4.0** (see `data/LICENSE`). As a result, distributions that include the data are **non-commercial**.
