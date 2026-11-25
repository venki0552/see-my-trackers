"use strict";
(() => {
  // src/content/relay.ts
  (() => {
    let TAG = "__smt_v1__", api = globalThis.browser ?? globalThis.chrome, KINDS = /* @__PURE__ */ new Set(["consent", "cmp", "fingerprint"]), count = 0;
    document.addEventListener(TAG, (e) => {
      try {
        if (count++ > 300) return;
        let detail = e.detail;
        if (typeof detail != "string" || detail.length > 2e4) return;
        let msg = JSON.parse(detail);
        if (!msg || !KINDS.has(msg.kind)) return;
        api.runtime.sendMessage({ type: "page", kind: msg.kind, payload: msg.payload }).catch?.(() => {
        });
      } catch {
      }
    });
    let announce = () => document.dispatchEvent(new CustomEvent(TAG + "ready"));
    document.addEventListener(TAG + "hello", announce), announce();
  })();
})();
