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
  function rejectVerb(receipt) {
    return receipt && receipt.source === "gpp" ? { past: "opted out of sale/sharing", short: "opted out" } : { past: "rejected tracking", short: "rejected" };
  }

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

  // src/ui/popup.ts
  var root = document.getElementById("app"), tabId = -1;
  async function main() {
    let forced = Number(new URLSearchParams(location.search).get("tabId")), tab = forced ? await api.tabs.get(forced) : (await api.tabs.query({ active: !0, currentWindow: !0 }))[0];
    if (tabId = tab?.id ?? -1, !tab?.url || !/^https?:/.test(tab.url)) {
      root.replaceChildren(header(""), h("div", { class: "card" }, "Open a website to see who it shares data with."), footer(null));
      return;
    }
    await load();
  }
  async function load() {
    let rep = await send({ type: "getTabReport", tabId });
    if (!rep) {
      root.replaceChildren(header(""), h("div", { class: "card" }, "Reload the page so See My Trackers can watch it from the start."), footer(null));
      return;
    }
    render(rep);
  }
  function header(site) {
    return h(
      "div",
      { class: "row spread", style: "margin-bottom:10px" },
      h("div", { class: "row" }, h("img", { src: "icons/icon-32.png", width: "22", height: "22", alt: "" }), h("b", {}, "See My Trackers")),
      h("span", { class: "muted mono", title: site }, site)
    );
  }
  function receiptCard(rep) {
    let r = rep.receipt, mark = (choice) => async () => {
      let next = await send({ type: "setManualReceipt", tabId, choice });
      next && render(next);
    }, status;
    if (r) {
      let cls = r.choice === "rejected" ? "green" : r.choice === "accepted" ? "red" : "orange", word = r.choice === "rejected" ? r.source === "gpp" ? "You opted out of sale/sharing (US)" : "You rejected tracking" : r.choice === "accepted" ? "You accepted tracking" : "You allowed some purposes";
      status = h("div", {}, h("span", { class: `chip ${cls}` }, word), " ", h("small", {}, `${timeAgo(r.ts)} \xB7 via ${SOURCE_LABEL[r.source]}`));
    } else rep.cmpDetected ? status = h("div", {}, h("span", { class: "chip orange" }, "Banner detected, no choice yet"), " ", h("small", {}, rep.cmpNames.map((n) => SOURCE_LABEL[n] ?? n).join(", "))) : status = h("div", {}, h("span", { class: "chip" }, "No consent banner detected"), h("div", {}, h("small", {}, "If you used a banner we could not read, mark your choice:")));
    return h(
      "div",
      { class: "card" },
      status,
      h(
        "div",
        { class: "row", style: "margin-top:8px" },
        h("button", { onclick: mark("rejected"), title: "Record that you rejected tracking on this site" }, "I rejected"),
        h("button", { onclick: mark("accepted"), title: "Record that you accepted tracking on this site" }, "I accepted"),
        rep.gpc ? h("span", { class: "chip", title: "Global Privacy Control opt-out signal is being sent" }, "GPC on") : null
      )
    );
  }
  function nums(rep) {
    let other = rep.orgs.filter((o) => o.tier !== "functional" && o.tier !== "tracking").length;
    return h(
      "div",
      { class: "nums", style: "margin-top:10px" },
      h("div", { class: "num red" }, h("b", {}, String(rep.counts.afterRejectTrackingOrgs)), h("small", {}, `tracking companies after you ${rejectVerb(rep.receipt).short}`)),
      h("div", { class: "num orange" }, h("b", {}, String(rep.counts.preChoiceTrackingOrgs)), h("small", {}, "before any choice")),
      h("div", { class: "num" }, h("b", {}, String(rep.counts.trackingOrgs)), h("small", {}, `tracking total \xB7 ${other} other 3rd parties`))
    );
  }
  function statsLine(st) {
    let bits = [];
    return st.requests && bits.push(`${st.requests} request${st.requests > 1 ? "s" : ""}${st.dataSending ? ` (${st.dataSending} sent data)` : ""}`), st.cookiesSet.length && bits.push(`set cookies: ${st.cookiesSet.join(", ")}`), st.cookiesSent.length && bits.push(`read cookies: ${st.cookiesSent.join(", ")}`), st.fingerprint.length && bits.push(`fingerprinting APIs: ${st.fingerprint.join(", ")}`), st.idSync && bits.push("shared an ID with another company"), st.blocked && bits.push(`${st.blocked} blocked attempt${st.blocked > 1 ? "s" : ""}`), bits.join(" \xB7 ") || "\u2014";
  }
  var PHASE_SHORT = { after_reject: "After reject", after_partial: "After partial", after_accept: "After accept", pre_choice: "Before choice", no_banner: "No banner" };
  function orgRow(o, focus) {
    let st = focus ? o.phases[focus] : void 0, cat = o.category ? CATEGORY_LABEL[o.category] : "Unknown third party", n = st ? st.requests + st.cookiesSet.length + st.cookiesSent.length : 0, right = n ? `${n} hit${n > 1 ? "s" : ""}` : "";
    return h(
      "details",
      { class: "org" },
      h("summary", {}, h("span", {}, h("b", {}, o.orgName), " ", h("small", {}, cat + (o.country ? ` \xB7 ${COUNTRY[o.country] ?? o.country}` : ""))), h("small", {}, right)),
      h(
        "div",
        { class: "body" },
        ...Object.entries(o.phases).map(([p, s]) => h("div", {}, h("b", {}, PHASE_SHORT[p] + ": "), statsLine(s))),
        h("div", { class: "muted" }, "Domains: ", h("span", { class: "mono" }, o.hosts.join(", "))),
        o.sampleUrls.length ? h("div", { class: "muted" }, "Example (values hashed): ", h("div", { class: "mono" }, o.sampleUrls[0])) : null,
        o.privacyContact ? h("div", { class: "muted" }, "Privacy contact: ", h("span", { class: "mono" }, o.privacyContact)) : null
      )
    );
  }
  function groups(rep) {
    let out = [], has = (o, p) => {
      let s = o.phases[p];
      return !!s && (s.requests > 0 || s.cookiesSet.length > 0 || s.cookiesSent.length > 0 || s.fingerprint.length > 0 || s.blocked > 0);
    }, tracking = rep.orgs.filter((o) => o.tier === "tracking"), afterReject = tracking.filter((o) => has(o, "after_reject")), pre = tracking.filter((o) => has(o, "pre_choice") && !afterReject.includes(o)), rest = tracking.filter((o) => !afterReject.includes(o) && !pre.includes(o)), others = rep.orgs.filter((o) => o.tier === "other" || o.tier === "unknown");
    return afterReject.length && out.push(h("div", { class: "section-title" }, `After you ${rejectVerb(rep.receipt).short} (${afterReject.length})`), ...afterReject.map((o) => orgRow(o, "after_reject"))), pre.length && out.push(h("div", { class: "section-title" }, `Before any consent choice (${pre.length})`), ...pre.map((o) => orgRow(o, "pre_choice"))), rest.length && out.push(h("div", { class: "section-title" }, `Other tracking on this page (${rest.length})`), ...rest.map((o) => orgRow(o, null))), others.length && out.push(h("details", {}, h("summary", { class: "section-title" }, `Other third parties (${others.length})`), ...others.map((o) => orgRow(o, null)))), out.length || out.push(h("div", { class: "card", style: "margin-top:10px" }, "No third-party tracking seen on this page yet.")), out;
  }
  function findings(rep) {
    if (!rep.findings.length) return null;
    let top = rep.findings.filter((f) => f.severity !== "info").slice(0, 5), info = rep.findings.filter((f) => f.severity === "info");
    return h(
      "div",
      {},
      h("div", { class: "section-title" }, "What we noticed"),
      ...[...top, ...info.slice(0, 1)].map((f) => h("div", { class: `finding ${f.severity}` }, f.text, " ", h("small", {}, `(${f.rule}, confidence: ${f.confidence})`)))
    );
  }
  function footer(rep) {
    let enforce = rep ? h(
      "label",
      { class: "switch", title: "Block the tracking companies seen on this site and delete their cookies" },
      h("input", { type: "checkbox", checked: rep.enforce, onchange: async (e) => {
        let on = e.target.checked, res = await send({ type: "setEnforce", site: rep.site, on });
        note.textContent = on ? `Blocking ${res.blockedDomains} tracking domains on ${rep.site}. Reload the page.` : "Enforcement off. Reload the page.";
      } }),
      h("span", {}, 'Enforce my "No" on this site')
    ) : null, pause = rep ? h("label", { class: "switch" }, h("input", { type: "checkbox", checked: rep.paused, onchange: async (e) => {
      await send({ type: "setPaused", site: rep.site, on: e.target.checked }), note.textContent = "Saved. Reload the page.";
    } }), h("span", {}, "Pause watching this site")) : null, note = h("div", { class: "muted", style: "min-height:16px" }), exp = rep ? h("a", { onclick: async () => {
      let res = await send({ type: "exportSite", site: rep.site });
      download(`see-my-trackers-${rep.site}-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.html`, res.html, "text/html");
    } }, "Export report") : null;
    return h(
      "div",
      { style: "margin-top:12px;border-top:1px solid var(--line);padding-top:10px" },
      enforce,
      pause,
      note,
      h(
        "div",
        { class: "row spread" },
        h("a", { onclick: () => api.tabs.create({ url: api.runtime.getURL("dashboard.html") }) }, "Dashboard"),
        exp,
        h("a", { onclick: () => api.tabs.create({ url: api.runtime.getURL("dashboard.html#limitations") }) }, "What we can't see")
      )
    );
  }
  function render(rep) {
    root.replaceChildren(header(rep.site), receiptCard(rep), nums(rep), findings(rep) ?? "", ...groups(rep), footer(rep));
  }
  main().catch((e) => {
    root.textContent = "Error: " + String(e);
  });
})();
