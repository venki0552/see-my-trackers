"use strict";
(() => {
  // src/content/gpc.ts
  (() => {
    try {
      let proto = window.Navigator?.prototype;
      if (!proto || navigator.globalPrivacyControl === !0) return;
      Object.defineProperty(proto, "globalPrivacyControl", { get: () => !0, configurable: !0, enumerable: !0 });
    } catch {
    }
  })();
})();
