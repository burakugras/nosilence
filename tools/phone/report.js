// SPDX-License-Identifier: AGPL-3.0-only
// In the page on the phone: tells serve.mjs about errors and the screen, never
// what is on it.
(() => {
  // A live message's file address comes over the WebSocket, which serve.mjs
  // passes on as it is: turned to this page's own here.
  const plain = window.fetch.bind(window);
  window.fetch = (what, init) =>
    plain(
      typeof what === "string"
        ? what.replace(
            /^http:\/\/127\.0\.0\.1:8333\//,
            `${location.origin}/-storage/`,
          )
        : what,
      init,
    );
  const tell = (text) =>
    fetch("/-report", { method: "POST", body: text.slice(0, 1500) }).catch(
      () => undefined,
    );
  addEventListener("error", (e) =>
    tell(`error: ${e.message} ${e.filename}:${e.lineno}:${e.colno}`),
  );
  addEventListener("unhandledrejection", (e) =>
    tell(
      `rejection: ${e.reason?.name} ${e.reason?.message ?? e.reason} ${e.reason?.stack ?? ""}`,
    ),
  );
  document.addEventListener("securitypolicyviolation", (e) =>
    tell(`csp: ${e.violatedDirective} ${e.blockedURI.split("?")[0]}`),
  );
  const screenNow = (why) => {
    const css = getComputedStyle(document.documentElement);
    const root = document.getElementById("root")?.firstElementChild;
    // Where on the seen part of the screen they are.
    const edge = (what, side) => {
      const r = document.querySelector(what)?.getBoundingClientRect();
      return r && Math.round(r[side] - (visualViewport?.offsetTop ?? 0));
    };
    tell(
      `${why}: ${JSON.stringify({
        inner: [innerWidth, innerHeight],
        visual: [
          visualViewport?.width,
          visualViewport?.height,
          visualViewport?.offsetTop,
          visualViewport?.scale,
        ],
        wide: document.documentElement.scrollWidth - innerWidth,
        app: root && Math.round(root.getBoundingClientRect().height),
        scrolled: scrollY,
        header: edge("#main .main-header", "top"),
        box: edge("#main .composer", "bottom"),
        phone: document.documentElement.hasAttribute("data-phone"),
        font: css.fontSize,
      })}`,
    );
  };
  addEventListener("load", () => {
    tell(
      `browser: ${navigator.userAgent}; ${JSON.stringify({
        secure: isSecureContext,
        fieldSizing: CSS.supports("field-sizing", "content"),
        dvh: CSS.supports("height", "1dvh"),
        nesting: CSS.supports("selector(&)"),
        altContent: CSS.supports("content", '"a" / ""'),
        screenShare: !!navigator.mediaDevices?.getDisplayMedia,
        scriptTransform: "RTCRtpScriptTransform" in window,
        wasm: typeof WebAssembly,
      })}`,
    );
    setTimeout(() => screenNow("screen"), 1500);
  });
  // The keyboard coming and going, and the phone being turned.
  let timer;
  visualViewport?.addEventListener("resize", () => {
    clearTimeout(timer);
    timer = setTimeout(() => screenNow("resized"), 400);
  });
})();
