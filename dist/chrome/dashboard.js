"use strict";
(() => {
  // src/shared/api.ts
  var api = globalThis.browser ?? globalThis.chrome, IS_FIREFOX = typeof globalThis.browser < "u" && !!globalThis.browser?.runtime?.getBrowserInfo;

  // src/ui/shared.ts
  function h(tag, attrs = {}, ...children) {
    let el = document.createElement(tag);
    for (let [k, v] of Object.entries(attrs))
      v === void 0 || v === !1 || (typeof v == "function" ? el.addEventListener(k.replace(/^on/, ""), v) : k === "class" ? el.className = String(v) : v === !0 ? el.setAttribute(k, "") : el.setAttribute(k, String(v)));
    for (let c of children)
      c == null || c === !1 || el.append(typeof c == "string" ? document.createTextNode(c) : c);
    return el;
  }
  function send(msg) {
    return api.runtime.sendMessage(msg);
  }
  function timeAgo(ts) {
    let s = Math.round((Date.now() - ts) / 1e3);
    return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : new Date(ts).toLocaleDateString();
  }
  function download(filename, content, type) {
    let blob = new Blob([content], { type }), url = URL.createObjectURL(blob), a = h("a", { href: url, download: filename });
    document.body.append(a), a.click(), a.remove(), setTimeout(() => URL.revokeObjectURL(url), 5e3);
  }
  var COUNTRY = { US: "USA", FR: "France", DE: "Germany", GB: "UK", NL: "Netherlands", IE: "Ireland", IL: "Israel", CN: "China", RU: "Russia", JP: "Japan", CA: "Canada", SE: "Sweden", ES: "Spain", IT: "Italy", IN: "India", AU: "Australia", CH: "Switzerland" };

  // src/core/trackers.ts
  var CATEGORY_LABEL = {
    advertising: "Advertising",
    audio_video_player: "Video / audio player",
    consent: "Consent management",
    customer_interaction: "Chat / customer interaction",
    extensions: "Browser extension",
    hosting: "Hosting / CDN",
    misc: "Miscellaneous",
    pornvertising: "Adult advertising",
    site_analytics: "Analytics",
    social_media: "Social media",
    utilities: "Utilities"
  };

  // src/core/consent.ts
  var SOURCE_LABEL = {
    tcf: "IAB TCF consent banner",
    gpp: "IAB Global Privacy Platform",
    onetrust: "OneTrust banner",
    cookiebot: "Cookiebot banner",
    didomi: "Didomi banner",
    usercentrics: "Usercentrics banner",
    gcm: "Google Consent Mode",
    manual: "You (marked manually)"
  };

  // src/core/phase.ts
  var PHASE_LABEL = {
    after_reject: "After you rejected",
    after_partial: "After you allowed only some purposes",
    after_accept: "After you accepted",
    pre_choice: "Before any consent choice",
    no_banner: "No consent banner detected"
  };

  // src/ui/limits.ts
  var LIMITATIONS = [
    ["Server-to-server sharing is invisible", "Once a site has your data it can forward it from its own servers (for example Meta Conversions API or server-side Google Tag Manager). No browser extension can see that."],
    ["Trackers disguised as the site itself", "Some trackers run on the site's own subdomain (CNAME cloaking) and look first-party. They are not counted."],
    ["Unknown companies", 'Domains that are not in the tracker database are shown as "unknown third party", not as trackers.'],
    ["Fingerprinting detection is a heuristic", "We flag scripts that read canvas, GPU or audio details, or enumerate fonts. Some legitimate uses (anti-fraud on login pages, image editors) can look the same."],
    ['"Necessary" exceptions', "Some contacts with ad-tech-owned domains may be legitimate (payments, fraud prevention, video players). We show the category; you judge."],
    ["Legitimate interest", 'Under the IAB framework, sites may claim "legitimate interest" for some purposes even after you reject. Your receipt shows what the site recorded.'],
    ["Other blockers", 'uBlock Origin, Brave Shields or Firefox Tracking Protection may block requests first. When the browser reports it, those show up as "blocked attempts", which still means the site tried.'],
    ["Before install, and very early scripts", "Cookies set before you installed the extension, and a few scripts that run before the probe loads, may be missed."],
    ["Consent banners we can't read", 'We read the common banner platforms (IAB TCF, GPP, OneTrust, Cookiebot, Didomi, Usercentrics, Google Consent Mode). For custom banners, use "I rejected" in the popup.'],
    ["Service workers and other extensions", "Requests made by a site's service worker in the background, or by other extensions, are not attributed to the page."],
    ["Not legal advice", "Whether something breaks the law depends on where you are, the site, and the context. We report what your browser observed."]
  ];

  // src/ui/dashboard.ts
  var main = document.getElementById("main"), nav = document.getElementById("nav"), VIEWS = {
    companies: ["Companies", companies],
    sites: ["Sites", sites],
    settings: ["Settings", settingsView],
    limitations: ["What we can't see", limitations],
    about: ["About", about]
  };
  function navTo(view) {
    location.hash = view;
  }
  async function route() {
    let [view, arg] = decodeURIComponent(location.hash.slice(1)).split(":");
    nav.replaceChildren(...Object.entries(VIEWS).map(([k, [label]]) => h("a", { class: k === (view || "companies") ? "active" : "", onclick: () => navTo(k) }, label))), main.replaceChildren(h("p", { class: "muted" }, "Loading\u2026"));
    try {
      view === "site" && arg ? main.replaceChildren(...await siteView(arg)) : main.replaceChildren(...await (VIEWS[view || "companies"]?.[1] ?? companies)());
    } catch (e) {
      main.replaceChildren(h("p", {}, "Error: " + String(e)));
    }
  }
  async function companies() {
    let p = await send({ type: "getProfile" }), tracking = p.orgs.filter((o) => o.tier === "tracking");
    if (!p.orgs.length) return [h("h1", {}, "Companies"), h("p", { class: "muted" }, "Browse a few websites and come back. Everything stays on this device.")];
    let top = tracking[0];
    return [
      h("h1", {}, "Who follows you across sites"),
      h(
        "p",
        {},
        `Across ${p.totalSites} site${p.totalSites === 1 ? "" : "s"} you visited, ${tracking.length} tracking compan${tracking.length === 1 ? "y" : "ies"} were contacted.`,
        top ? ` ${top.orgName} showed up on ${top.sites.length} site${top.sites.length === 1 ? "" : "s"}${top.afterRejectSites.length ? `, ${top.afterRejectSites.length} of them after you rejected` : ""}.` : ""
      ),
      h(
        "table",
        {},
        h("tr", {}, h("th", {}, "Company"), h("th", {}, "Category"), h("th", {}, "Sites"), h("th", {}, "After you rejected"), h("th", {}, "Before any choice"), h("th", {}, "Last seen")),
        ...tracking.map((o) => h(
          "tr",
          {},
          h("td", {}, h("b", {}, o.orgName)),
          h("td", {}, o.category ? CATEGORY_LABEL[o.category] : "\u2014"),
          h("td", { title: o.sites.join(", ") }, String(o.sites.length)),
          h("td", { title: o.afterRejectSites.join(", ") }, o.afterRejectSites.length ? h("span", { class: "chip red" }, String(o.afterRejectSites.length)) : "0"),
          h("td", { title: o.preChoiceSites.join(", ") }, String(o.preChoiceSites.length)),
          h("td", {}, timeAgo(o.lastTs))
        ))
      ),
      h(
        "details",
        { style: "margin-top:16px" },
        h("summary", {}, `Other third parties (${p.orgs.length - tracking.length})`),
        h("table", {}, ...p.orgs.filter((o) => o.tier !== "tracking").map((o) => h("tr", {}, h("td", {}, o.orgName), h("td", {}, o.category ? CATEGORY_LABEL[o.category] : "Unknown"), h("td", {}, String(o.sites.length)))))
      )
    ];
  }
  async function sites() {
    let list = await send({ type: "listSites" });
    return list.length ? [
      h("h1", {}, "Sites"),
      h(
        "table",
        {},
        h("tr", {}, h("th", {}, "Site"), h("th", {}, "Your choice"), h("th", {}, "Tracking companies"), h("th", {}, "After you rejected"), h("th", {}, "Last activity"), h("th", {}, "")),
        ...list.map((s) => h(
          "tr",
          {},
          h("td", {}, h("a", { onclick: () => navTo("site:" + s.site) }, s.site)),
          h("td", {}, s.choice ? h("span", { class: `chip ${s.choice === "rejected" ? "green" : s.choice === "accepted" ? "red" : "orange"}` }, s.choice) : h("span", { class: "muted" }, "\u2014")),
          h("td", {}, String(s.trackingOrgs)),
          h("td", {}, s.afterRejectOrgs ? h("span", { class: "chip red" }, String(s.afterRejectOrgs)) : "0"),
          h("td", {}, s.lastTs ? timeAgo(s.lastTs) : "\u2014"),
          h("td", {}, h("a", { onclick: () => navTo("site:" + s.site) }, "Report"))
        ))
      )
    ] : [h("h1", {}, "Sites"), h("p", { class: "muted" }, "No sites yet.")];
  }
  function statsText(st) {
    let b = [];
    return st.requests && b.push(`${st.requests} req${st.dataSending ? ` (${st.dataSending} sending data)` : ""}`), st.cookiesSet.length && b.push(`set: ${st.cookiesSet.join(", ")}`), st.cookiesSent.length && b.push(`read: ${st.cookiesSent.join(", ")}`), st.fingerprint.length && b.push(`fingerprint: ${st.fingerprint.join(", ")}`), st.idSync && b.push("ID shared"), st.blocked && b.push(`${st.blocked} blocked`), b.join(" \xB7 ");
  }
  async function siteView(site) {
    let rep = await send({ type: "getSiteReport", site }), phases = ["after_reject", "after_partial", "pre_choice", "no_banner", "after_accept"], exportBtns = h(
      "div",
      { class: "row" },
      h("button", { onclick: async () => {
        let r = await send({ type: "exportSite", site });
        download(`see-my-trackers-${site}.json`, JSON.stringify(r.json, null, 2), "application/json");
      } }, "Export evidence (JSON)"),
      h("button", { onclick: async () => {
        let r = await send({ type: "exportSite", site });
        download(`see-my-trackers-${site}.html`, r.html, "text/html");
      } }, "Export report (HTML)")
    );
    return [
      h("p", {}, h("a", { onclick: () => navTo("sites") }, "\u2190 All sites")),
      h("h1", {}, site),
      h("p", {}, rep.receipt ? `Your current choice: ${rep.receipt.choice} (${SOURCE_LABEL[rep.receipt.source]}, ${new Date(rep.receipt.ts).toLocaleString()}).` : "No consent choice recorded."),
      h("p", {}, `${rep.counts.afterRejectTrackingOrgs} tracking companies after you rejected \xB7 ${rep.counts.preChoiceTrackingOrgs} before any choice \xB7 ${rep.counts.thirdPartyOrgs} third parties (last 30 days).`),
      exportBtns,
      h("h2", {}, "Findings"),
      ...rep.findings.length ? rep.findings.map((f) => h("div", { class: `finding ${f.severity}` }, f.text, " ", h("small", {}, `${f.rule} \xB7 confidence ${f.confidence} \xB7 ${new Date(f.firstTs).toLocaleString()}`))) : [h("p", { class: "muted" }, "None.")],
      h("h2", {}, "Companies"),
      h(
        "table",
        {},
        h("tr", {}, h("th", {}, "Company"), ...phases.map((p) => h("th", {}, PHASE_LABEL[p]))),
        ...rep.orgs.filter((o) => o.tier !== "functional").map((o) => h(
          "tr",
          {},
          h("td", {}, h("b", {}, o.orgName), h("br"), h("small", {}, `${o.category ? CATEGORY_LABEL[o.category] : "Unknown"}${o.country ? " \xB7 " + (COUNTRY[o.country] ?? o.country) : ""}`), h("br"), h("small", { class: "mono" }, o.hosts.join(", "))),
          ...phases.map((p) => h("td", {}, o.phases[p] ? statsText(o.phases[p]) : "\u2014"))
        ))
      ),
      h("h2", {}, "Consent receipts"),
      h("ul", {}, ...rep.receipts.map((r) => h("li", {}, `${new Date(r.ts).toLocaleString()}: ${r.choice} via ${SOURCE_LABEL[r.source]}${r.raw ? ` (${r.raw})` : ""}${r.gpc ? " \xB7 GPC sent" : ""}`)))
    ];
  }
  async function settingsView() {
    let s = await send({ type: "getSettings" }), st = await send({ type: "stats" }), msg = h("p", { class: "muted" }), perm = await api.permissions.contains({ origins: ["<all_urls>"] });
    return [
      h("h1", {}, "Settings"),
      perm ? null : h(
        "div",
        { class: "card", style: "border-color:var(--red)" },
        "See My Trackers needs access to all websites to watch requests. ",
        h("button", { class: "primary", onclick: async () => {
          await api.permissions.request({ origins: ["<all_urls>"] }), location.reload();
        } }, "Grant access")
      ),
      h(
        "label",
        { class: "switch" },
        h("input", { type: "checkbox", checked: s.gpc, onchange: async (e) => {
          await send({ type: "setSettings", patch: { gpc: e.target.checked } }), msg.textContent = "Saved.";
        } }),
        h("span", {}, "Send Global Privacy Control (GPC): tells sites you opt out of sale/sharing of your data. Legally binding in California and other US states.")
      ),
      h(
        "p",
        {},
        "Keep history for ",
        h(
          "select",
          { onchange: async (e) => {
            await send({ type: "setSettings", patch: { retentionDays: Number(e.target.value) } }), msg.textContent = "Saved.";
          } },
          ...[7, 14, 30, 90, 365].map((d) => h("option", { value: String(d), selected: d === s.retentionDays }, `${d} days`))
        )
      ),
      h("p", {}, `Stored on this device: ${st.events.toLocaleString()} observations, ${st.sites} sites with consent receipts.`),
      h("button", { class: "danger", onclick: async () => {
        confirm("Delete all history and consent receipts from this device? This cannot be undone.") && (await send({ type: "wipe" }), msg.textContent = "All data deleted.");
      } }, "Delete all data"),
      msg,
      h("p", { class: "muted" }, `Version ${s.version} \xB7 Tracker data: Ghostery TrackerDB ${s.trackerDb} (CC BY-NC-SA 4.0)`)
    ].filter(Boolean);
  }
  async function limitations() {
    return [
      h("h1", {}, "What See My Trackers can't see"),
      h("p", {}, "We want you to trust what we show, so here is exactly where the limits are."),
      ...LIMITATIONS.map(([t, d]) => h("div", { class: "card", style: "margin:8px 0" }, h("b", {}, t), h("div", {}, d)))
    ];
  }
  async function about() {
    return [
      h("h1", {}, "About"),
      h("p", {}, 'See My Trackers is free, open-source software (GPL-3.0). It shows which companies your browser talks to after you say "no" on a cookie banner.'),
      h("div", { class: "card" }, h("b", {}, "Your data stays here. "), "No accounts, no servers, no analytics. The extension makes no network requests of its own. Everything is stored on this device and deleted after your retention period."),
      h("p", {}, "Identifiers in URLs are replaced by salted hashes before anything is saved, so the evidence never contains your personal values."),
      h("p", { class: "muted" }, "Company data: Ghostery TrackerDB, CC BY-NC-SA 4.0.")
    ];
  }
  window.addEventListener("hashchange", () => {
    route();
  });
  route();
})();
