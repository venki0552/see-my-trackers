# Validation report: See My Trackers 1.1.0 (2026-11-29)

1.1.0 adds consent platforms, reads stored choices on return visits, and stops treating a Consent Mode "update" the site sent on its own as the visitor's choice. This report covers those changes. Earlier reports: [1.0.1](2026-11-29-validation-1.0.1.md), [1.0.0](2026-11-24-validation.md).

All runs were on macOS (Apple silicon), from a US network, with fresh browser profiles.

## 1. Automated checks
| Check | Environment | Result |
|---|---|---|
| Unit tests | Node 26.3 | **59/59 pass** (42 new) |
| Typecheck, build (all three packages at 1.1.0) | | **clean** |
| `web-ext lint` on `dist/firefox` | | **0 errors, 0 warnings, 0 notices** |
| Test bridge absent from release build; no outbound network calls in the bundles (static check) | | **ok** |
| End-to-end, news fixture (`chrome.e2e.mjs`) | Chrome for Testing 158, Edge 158 | **PASS** |
| End-to-end, news fixture (`firefox.e2e.mjs`) | Firefox 161 | **PASS**, 20 runs of 20 after the fix in section 4 |
| End-to-end, consent platforms (`consent-platforms.e2e.mjs`), 13 fixture sites | Chrome for Testing 158, Edge 158 | **PASS** |

The consent-platform suite has one fixture site per case: Klaro (plain config, hosted config with localStorage, config that loads late), tarteaucitron, CookieConsent, c15t, Shopify, Google Consent Mode with an update the site sends on load, the same with a reject that repeats what the site already sent, a banner that reloads the page after the choice, Microsoft UET, and two hostile pages (one fakes the "user interacted" signal and a scripted click, one claims a stored choice that was not there). Each checks that there is no receipt before a choice, that clicking "Reject all" gives a "rejected" receipt from the right source, and that the tracker fired afterwards is labeled "after reject". The platforms that store the choice are then loaded again with the extension's own data wiped: the stored choice must give exactly one receipt, and the tracker fired at page load must count as after the reject. The suite is not run in Firefox.

## 2. Real sites, new platforms (Chrome for Testing 158, release build)
| Site | Platform on the page | What was done | 1.0.1 | 1.1.0 |
|---|---|---|---|---|
| klaro.org | Klaro | clicked "I decline" | no receipt | rejected (Klaro) |
| kiprotect.com | Klaro, hosted config | clicked "I decline" | no receipt | rejected (Klaro), 0 of 2 optional services |
| culture.gouv.fr | tarteaucitron | clicked "Deny all" | not tested | rejected (tarteaucitron), 6 services denied |
| playground.cookieconsent.orestbida.com | CookieConsent | called the library's own `acceptCategory([])` (no banner is shown there) | not tested | rejected (CookieConsent) |
| cookieyes.com | CookieYes + Consent Mode + UET | clicked "Reject All" | rejected (Consent Mode) | rejected (Consent Mode), rejected (Microsoft UET) |
| complianz.io | Complianz + Consent Mode | nothing | **rejected (Consent Mode), with no click** | no receipt |
| silktide.com | Silktide + Consent Mode | nothing | **accepted (Consent Mode), with no click** | no receipt |
| allbirds.com | Shopify | nothing (no banner for US visitors) | no receipt | no receipt |
| c15t.com | c15t | clicked "Reject All" | no receipt | no receipt |

The two bold cells are the false receipts this version fixes.

**c15t is not confirmed on a live site.** On c15t.com the buttons stored no consent record for this US visitor, so there was nothing to read. The adapter follows the record format in the published `@c15t/core` 3.3.0 source and passes its fixture.

**Shopify is not confirmed with a real banner.** The API shape was read from a live store (allbirds.com), which shows no banner in the US.

## 3. Real sites in Microsoft Edge, regression run
The same 16-site run as for 1.0.1, in headless Edge 158 with `dist/edge` at 1.1.0. Raw results: [real-sites-edge-1.1.0.json](real-sites-edge-1.1.0.json).

- **15 of 16 sites gave the same receipt as in the 1.0.1 run**: theguardian.com and bbc.com opted out (GPP), elpais.com rejected (Didomi), stackoverflow.com rejected (OneTrust), and no receipt on the sites where none was recorded before.
- **Precision: 32 of 33** after-reject company reports confirmed by the request log (guardian 9/9, bbc 8/8, elpais 3/3, stackoverflow 12/13).
- On stackoverflow.com both OneTrust and Consent Mode recorded the reject, and this run showed the later one ("via Google Consent Mode"). The receipt shown now prefers the banner when two sources record the same choice together; a repeat of that site alone shows "rejected (OneTrust)" with 12 of 14 confirmed.
- **nytimes.com could not be compared.** In this run, and in a repeat on its own, the site returned a near-empty page to the automated browser (16 requests instead of 583, no consent platform, no trackers), most likely a bot check after the day's repeated visits. In the 1.0.1 run it gave an opt-out receipt with 13/13 confirmed.
- dailymail.co.uk gave the same "no report" harness error as in every earlier run.

## 4. Bugs found and fixed while validating
1. **Consent Mode "update" with no click was recorded as the visitor's choice** (silktide.com "accepted", complianz.io "rejected"). Now an update counts only when a click or key press on the same page came first, or came just before a reload of that page (some banners reload after a choice).
2. **A stored Klaro choice was misread as "partial" on a return visit** until the page's config had loaded, which also mislabeled the first requests. Stored choices are now read once the page's library config is available (or after 4 seconds without one).
3. **Fingerprinting reports were sometimes dropped (finding R5), also in 1.0.1.** The Firefox fixture test failed in 4 of 10 runs on both versions. A fast script could run and report before the extension had noted that script's own network request, and the report was then discarded as unverified. The extension now waits up to about two seconds for that request before discarding. After the fix: 20 of 20 runs pass.

4. **A page could fake two signals for its own site** (found by a security review of the first 1.1.0 commit, before release). The "user interacted" signal and the "already stored at page start" flag came from the page-world script, which a page can imitate. Both are now established in the extension's isolated script: interactions from trusted click and key events only, and the stored-at-start check against that script's own snapshot of the platform's own storage entry (a fixed name per platform, never one the page supplies, and the exact value). Two hostile-page fixtures cover this, including a page that points the claim at an unrelated cookie of its own. A site that writes a false choice into its real consent storage still changes only its own receipt.
5. **A reject that repeats what the site already sent was dropped.** cookieyes.com sends "denied" by itself on load and the same update again when the visitor rejects; the second was discarded as a duplicate. Updates are now reported again after each interaction.

Clicks in the real-site checks are real input events (as a user's are); the extension ignores clicks made by page scripts.

## 5. Limits of this version
- Microsoft Clarity's consent signal is not read: once its script has loaded there is no readable state, and Clarity follows Google Consent Mode, which is read.
- CookieYes and Complianz have no adapter of their own. They were recorded through Google Consent Mode on the sites checked; a site that uses them without Consent Mode gives no receipt.
- Osano's old cookieconsent, Fides and Silktide's own storage are not read.
- A stored CookieConsent choice read without the library's API lists accepted categories only, so "some" cannot be told from "all" and it is shown as "partial".
- A Consent Mode choice made before the extension was installed is not picked up until the visitor uses the banner again, because a replayed update looks the same as one the site sends by itself.
- Not run for 1.1.0: the consent-platform suite in Firefox, a real-site run in Firefox, the page-load overhead measurement, and the run in the owner's logged-in Chrome profile.
