"use strict";
(() => {
  // src/content/probe.ts
  (() => {
    let TAG = "__smt_v1__", w = window;
    if (w[TAG + "probe"]) return;
    try {
      Object.defineProperty(w, TAG + "probe", { value: !0, enumerable: !1 });
    } catch {
      return;
    }
    let isTop = (() => {
      try {
        return window.top === window;
      } catch {
        return !1;
      }
    })(), ready = !1, queue = [], send = (kind, payload) => {
      let s;
      try {
        s = JSON.stringify({ kind, payload });
      } catch {
        return;
      }
      if (!ready) {
        queue.length < 200 && queue.push(s);
        return;
      }
      document.dispatchEvent(new CustomEvent(TAG, { detail: s }));
    };
    document.addEventListener(TAG + "ready", () => {
      if (!ready) {
        ready = !0;
        for (let s of queue.splice(0)) document.dispatchEvent(new CustomEvent(TAG, { detail: s }));
      }
    }), document.dispatchEvent(new CustomEvent(TAG + "hello"));
    let reported = /* @__PURE__ */ new Set();
    function callerScript() {
      let stack = new Error().stack ?? "";
      for (let line of stack.split(`
`)) {
        let m = line.match(/(https?:\/\/[^\s)]+?):\d+:\d+/);
        if (m && m[1]) return m[1];
      }
      return null;
    }
    function note(apiName) {
      try {
        let src = callerScript(), key = apiName + "|" + (src ?? "");
        if (reported.has(key) || reported.size > 100) return;
        reported.add(key), send("fingerprint", { api: apiName, scriptUrl: src });
      } catch {
      }
    }
    function observe(proto, name, label, when) {
      try {
        if (!proto) return;
        let desc = Object.getOwnPropertyDescriptor(proto, name);
        if (!desc || typeof desc.value != "function") return;
        let orig = desc.value, proxy = new Proxy(orig, {
          apply(target, thisArg, args) {
            try {
              (!when || when(args, thisArg)) && note(label);
            } catch {
            }
            return Reflect.apply(target, thisArg, args);
          }
        });
        Object.defineProperty(proto, name, { ...desc, value: proxy });
      } catch {
      }
    }
    let smallCanvas = (_a, self) => {
      let c = self?.canvas ?? self;
      return !c || c.width * c.height <= 400 * 200;
    };
    observe(w.HTMLCanvasElement?.prototype, "toDataURL", "canvas.toDataURL", smallCanvas), observe(w.HTMLCanvasElement?.prototype, "toBlob", "canvas.toBlob", smallCanvas), observe(w.CanvasRenderingContext2D?.prototype, "getImageData", "canvas.getImageData", smallCanvas);
    let unmasked = (args) => args[0] === 37445 || args[0] === 37446;
    observe(w.WebGLRenderingContext?.prototype, "getParameter", "webgl.unmaskedRenderer", unmasked), observe(w.WebGL2RenderingContext?.prototype, "getParameter", "webgl.unmaskedRenderer", unmasked), observe(w.OfflineAudioContext?.prototype, "startRendering", "audio.offlineRender");
    try {
      let proto = w.CanvasRenderingContext2D?.prototype, fonts = /* @__PURE__ */ new Set();
      observe(proto, "measureText", "fonts.enumeration", (_a, self) => fonts.size > 60 ? !1 : (fonts.add(String(self?.font ?? "")), fonts.size === 60));
    } catch {
    }
    if (!isTop) return;
    let last = {}, cmpSeen = /* @__PURE__ */ new Set(), emitConsent = (payload) => {
      let key = String(payload.type), s = JSON.stringify(payload);
      last[key] !== s && (last[key] = s, send("consent", payload));
    }, cmp = (name) => {
      cmpSeen.has(name) || (cmpSeen.add(name), send("cmp", { name }));
    }, plainMap = (o) => {
      let out = {};
      if (o && typeof o == "object") for (let k of Object.keys(o)) out[k] = o[k] === !0;
      return out;
    }, tcfListening = !1, gppListening = !1, dlIndex = 0;
    function pollOnce() {
      try {
        typeof w.__tcfapi == "function" && (cmp("tcf"), tcfListening || (tcfListening = !0, w.__tcfapi("addEventListener", 2, (tc, ok) => {
          try {
            if (!ok || !tc) return;
            emitConsent({
              type: "tcf",
              eventStatus: tc.eventStatus,
              tcString: tc.tcString ? "present" : "",
              cmpId: tc.cmpId,
              gdprApplies: tc.gdprApplies,
              purposeConsents: plainMap(tc.purpose?.consents),
              purposeLI: plainMap(tc.purpose?.legitimateInterests),
              vendorConsents: plainMap(tc.vendor?.consents)
            });
          } catch {
          }
        })));
      } catch {
      }
      try {
        if (typeof w.__gpp == "function" && !gppListening) {
          gppListening = !0, cmp("gpp");
          let handle = (evt) => {
            try {
              let pd = evt?.pingData ?? evt, ps = pd?.parsedSections ?? {}, usnat = ps.usnat ?? ps.usnatv1 ?? null, flat = Array.isArray(usnat) ? usnat[0] : usnat;
              emitConsent({
                type: "gpp",
                signalStatus: pd?.signalStatus,
                cmpDisplayStatus: pd?.cmpDisplayStatus,
                applicableSections: pd?.applicableSections,
                usnat: flat ? { SaleOptOut: flat.SaleOptOut, SharingOptOut: flat.SharingOptOut, TargetedAdvertisingOptOut: flat.TargetedAdvertisingOptOut, Gpc: flat.Gpc === !0 } : null,
                uspv1: typeof ps.uspv1 == "string" ? ps.uspv1 : null
              });
            } catch {
            }
          };
          try {
            w.__gpp("addEventListener", handle);
          } catch {
          }
          try {
            w.__gpp("ping", handle);
          } catch {
          }
        }
        typeof w.__uspapi == "function" && w.__uspapi("getUSPData", 1, (d, ok) => {
          ok && d?.uspString && emitConsent({ type: "gpp", signalStatus: "ready", uspv1: String(d.uspString) });
        });
      } catch {
      }
      try {
        (typeof w.OptanonActiveGroups == "string" || w.OneTrust) && (cmp("onetrust"), typeof w.OptanonActiveGroups == "string" && emitConsent({ type: "onetrust", activeGroups: w.OptanonActiveGroups, alertClosed: !!w.OneTrust?.IsAlertBoxClosed?.() }));
      } catch {
      }
      try {
        if (w.Cookiebot && w.Cookiebot.consent) {
          cmp("cookiebot");
          let c = w.Cookiebot.consent;
          emitConsent({
            type: "cookiebot",
            hasResponse: !!w.Cookiebot.hasResponse,
            consent: { necessary: !!c.necessary, preferences: !!c.preferences, statistics: !!c.statistics, marketing: !!c.marketing }
          });
        }
      } catch {
      }
      try {
        if (w.Didomi && typeof w.Didomi.getUserStatus == "function") {
          cmp("didomi");
          let st = w.Didomi.getUserStatus(), g = st?.purposes?.global ?? st?.purposes?.consent ?? {};
          emitConsent({
            type: "didomi",
            enabled: [...g.enabled ?? []].map(String),
            disabled: [...g.disabled ?? []].map(String),
            shouldCollect: typeof w.Didomi.shouldConsentBeCollected == "function" ? !!w.Didomi.shouldConsentBeCollected() : void 0
          });
        }
      } catch {
      }
      try {
        if (w.UC_UI && typeof w.UC_UI.getServicesBaseInfo == "function") {
          cmp("usercentrics");
          let services = (w.UC_UI.getServicesBaseInfo() ?? []).map((s) => ({ status: !!s?.consent?.status, category: String(s?.categorySlug ?? "") }));
          emitConsent({ type: "usercentrics", services, consentRequired: typeof w.UC_UI.isConsentRequired == "function" ? !!w.UC_UI.isConsentRequired() : void 0 });
        }
      } catch {
      }
      try {
        let dl = w.dataLayer;
        if (Array.isArray(dl))
          for (; dlIndex < dl.length; dlIndex++) {
            let e = dl[dlIndex];
            if (e && e[0] === "consent" && (e[1] === "default" || e[1] === "update") && e[2] && typeof e[2] == "object") {
              let state = {};
              for (let k of ["ad_storage", "analytics_storage", "ad_user_data", "ad_personalization"]) typeof e[2][k] == "string" && (state[k] = e[2][k]);
              cmp("gcm"), emitConsent({ type: "gcm", kind: e[1], state });
            }
          }
      } catch {
      }
    }
    let schedule = [300, 800, 1500, 2500, 4e3, 6e3, 9e3, 13e3, 2e4, 3e4, 45e3, 6e4];
    for (let ms of schedule) setTimeout(pollOnce, ms);
    let burst = [], onInteract = () => {
      for (let t of burst) clearTimeout(t);
      burst = [200, 700, 1500, 3e3, 6e3].map((ms) => setTimeout(pollOnce, ms));
    };
    window.addEventListener("click", onInteract, { capture: !0, passive: !0 }), window.addEventListener("keydown", onInteract, { capture: !0, passive: !0 });
    for (let ev of ["OneTrustGroupsUpdated", "CookiebotOnAccept", "CookiebotOnDecline", "CookiebotOnConsentReady", "UC_UI_CMP_EVENT", "ucEvent"])
      window.addEventListener(ev, () => setTimeout(pollOnce, 50), { passive: !0 });
  })();
})();
