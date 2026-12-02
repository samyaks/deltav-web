// Site analytics (PostHog). Loaded on every page with:
//   <script src="/analytics.js?v=YYYYMMDD" defer></script>
// Cloudflare caches this file at the edge and in browsers for hours. Change
// the ?v= value on every page whenever this file changes, or visitors keep
// running the old copy.
//
// The project token is found in PostHog under Project settings. It is public
// by design, so it is safe to commit. If it is empty, nothing loads.
// Every page, including the law-firm pages, uses the same capture: autocapture,
// session replay with inputs masked, and the funnel events below.
//
// Do not add a public/404.html. Cloudflare Pages serves the home page for
// unknown paths and leaves the path in the address bar; that is what makes
// personal outreach links like /KyleA work without per-person redirects.
// /demo/<word> is a real route (see public/_redirects). Its word is the
// outreach code for a demo landing. The word "index" is ignored.

(function () {
  const PROJECT_TOKEN = "phc_qoV2gvEbFK8KiyuVPGoTeVd8xdpTfbj8hqH92e9cKnmW";
  const API_HOST = "https://us.i.posthog.com"; // EU projects: https://eu.i.posthog.com
  const LIVE_HOSTS = ["deltav.info", "www.deltav.info"];
  const PATH_CODE = /^\/([A-Za-z0-9]{2,40})\/?$/;
  const DEMO_CODE = /^\/demo\/([A-Za-z0-9]{2,40})\/?$/;

  const queue = [];
  let ready = false;

  function run(call) {
    if (ready) call(window.posthog);
    else queue.push(call);
  }

  // Public API for page scripts. Safe to call whether or not PostHog loaded.
  window.deltavAnalytics = {
    track(name, properties) {
      run((posthog) => posthog.capture(name, properties || {}));
    },
    identify(id, properties) {
      run((posthog) => posthog.identify(id, properties || {}));
    },
  };

  function readStoredOutreach() {
    try {
      return sessionStorage.getItem("outreach_code") || "";
    } catch {
      return "";
    }
  }

  function saveOutreach(code) {
    try {
      sessionStorage.setItem("outreach_code", code);
    } catch {
      /* sessionStorage may be blocked */
    }
  }

  // Personal outreach. /KyleA serves the home page. /demo/atlas serves the demo.
  // The path stays in the bar. Prefer ?utm_content= when present; otherwise
  // take the path segment as typed.
  const path = window.location.pathname;
  const utmContent = new URLSearchParams(window.location.search).get("utm_content");
  const page = document.body && document.body.getAttribute("data-page");
  const homeMatch = page === "home" ? path.match(PATH_CODE) : null;
  const demoMatch = page === "demo" ? path.match(DEMO_CODE) : null;
  let pathCode = homeMatch ? homeMatch[1] : "";
  let landing = pathCode ? "home" : "";
  if (!pathCode && demoMatch && demoMatch[1].toLowerCase() !== "index") {
    pathCode = demoMatch[1];
    landing = "demo";
  }
  const outreachCode = utmContent || pathCode || "";

  if (outreachCode) saveOutreach(outreachCode);

  // Campaign tags from the landing URL, kept for the session.
  const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];
  const params = new URLSearchParams(window.location.search);
  let storedUtm = {};
  try {
    storedUtm = JSON.parse(sessionStorage.getItem("dv_utm") || "{}") || {};
  } catch {
    storedUtm = {};
  }
  if (!storedUtm || typeof storedUtm !== "object") storedUtm = {};
  let utmChanged = false;
  UTM_KEYS.forEach((key) => {
    const value = params.get(key);
    if (!value) return;
    storedUtm[key] = value.slice(0, 200);
    utmChanged = true;
  });
  if (utmChanged) {
    try {
      sessionStorage.setItem("dv_utm", JSON.stringify(storedUtm));
    } catch {
      /* sessionStorage may be blocked */
    }
  }

  if (pathCode) {
    window.deltavAnalytics.track("outreach_link_opened", {
      outreach_code: outreachCode,
      landing: landing,
    });
  }

  // Time on page for visits that never tap anything, including sessions with
  // no recording. Skip a mark when the tab is hidden at that moment.
  const aliveAt = [5, 15, 30, 60, 120, 300];
  function armPageAlive() {
    aliveAt.forEach((seconds) => {
      window.setTimeout(() => {
        if (document.visibilityState !== "visible") return;
        window.deltavAnalytics.track("page_alive", { seconds });
      }, seconds * 1000);
    });
  }
  if (document.readyState === "complete") armPageAlive();
  else window.addEventListener("load", armPageAlive);

  const registerCode = outreachCode || readStoredOutreach();

  const live = LIVE_HOSTS.includes(window.location.hostname);
  if (!PROJECT_TOKEN || !live) return;

  const script = document.createElement("script");
  script.async = true;
  script.crossOrigin = "anonymous";
  script.src = API_HOST.replace(".i.posthog.com", "-assets.i.posthog.com") + "/static/array.js";
  script.onload = function () {
    if (!window.posthog || !window.posthog.init) return;

    function markReady() {
      ready = true;
      queue.splice(0).forEach((call) => call(window.posthog));
    }

    const options = {
      api_host: API_HOST,
      defaults: "2026-08-30",
      person_profiles: "identified_only",
      autocapture: true,
      session_recording: { maskAllInputs: true },
    };

    // Register before the first pageview so outreach_code is on that event too.
    // capture_pageview: false also turns off $pageleave, so turn that back on.
    if (registerCode) {
      options.capture_pageview = false;
      options.capture_pageleave = true;
      options.loaded = function (posthog) {
        posthog.register({ outreach_code: registerCode });
        posthog.capture("$pageview");
        markReady();
      };
      window.posthog.init(PROJECT_TOKEN, options);
      return;
    }

    window.posthog.init(PROJECT_TOKEN, options);
    markReady();
  };
  document.head.appendChild(script);

  // Funnel clicks. One listener for the whole page.
  document.addEventListener("click", function (event) {
    const cta = event.target.closest && event.target.closest("[data-demo-cta]");
    if (cta) {
      window.deltavAnalytics.track("demo_cta_click", {
        position: cta.getAttribute("data-demo-cta") || "",
      });
    }

    const link = event.target.closest && event.target.closest("a[href]");
    if (!link) return;

    let url;
    try {
      url = new URL(link.getAttribute("href"), window.location.href);
    } catch {
      return;
    }
    if (url.origin !== window.location.origin) return;

    const here = path.replace(/\/+$/, "");
    const target = url.pathname.replace(/\/+$/, "");
    if (target === here) return;

    if (target === "/talk" || target === "/law-firms/talk") {
      const from = url.searchParams.get("from");
      const known = from === "talk-to-us" || from === "book-20-minutes" || from === "free-audit";
      window.deltavAnalytics.track("cta_clicked", {
        label: known ? from : "other",
        page: path,
      });
    } else if (target.startsWith("/guides/")) {
      window.deltavAnalytics.track("guide_card_clicked", { guide: target.split("/")[2], page: path });
    } else if (target === "/white-paper") {
      window.deltavAnalytics.track("white_paper_clicked", { paper: "software-companies", page: path });
    } else if (target === "/law-firms/insights") {
      window.deltavAnalytics.track("insights_clicked", { page: path });
    } else if (target.startsWith("/law-firms/notes/")) {
      window.deltavAnalytics.track("note_clicked", { note: target.split("/").pop(), page: path });
    }
  });
})();
