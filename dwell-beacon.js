/**
 * Privacy-safe active dwell-time beacon (<5s bounce · 5–30s · 30s–2m · 2m+)
 * - Zero cookies, zero PII, zero fingerprinting
 * - Tracks cumulative foreground (visibilityState === "visible") seconds per page visit
 * - Single in-memory visit_id per page load so tab-switching updates the same visit
 * - Respects bt_ignore_analytics / skipgc owner isolation (Visitors vs Only me)
 * - Strictly disabled on /stats/ and bot/headless user-agents
 */
(function () {
  "use strict";

  if (typeof window === "undefined" || typeof document === "undefined") return;
  if (window.__BT_DWELL_BEACON_ACTIVE__) return;

  var loc = window.location;
  if (!loc || (loc.protocol !== "http:" && loc.protocol !== "https:")) return;

  var rawPathname = String(loc.pathname || "/");
  if (/^\/stats(\/|$)/i.test(rawPathname) || /^\/review-sketches(\/|$)/i.test(rawPathname)) {
    return;
  }

  var allowTestBot = Boolean(window.__BT_ALLOW_TEST_DWELL__ === true);
  if (!allowTestBot) {
    if (typeof navigator !== "undefined" && navigator.webdriver) return;
    var ua = (typeof navigator !== "undefined" && navigator.userAgent) || "";
    if (
      /HeadlessChrome|PhantomJS|Playwright|Puppeteer|Selenium|Googlebot|bingbot|Baiduspider|YandexBot|DuckDuckBot|Slurp|AhrefsBot|SemrushBot|MJ12bot|DotBot|PetalBot|Bytespider|facebookexternalhit|Facebot|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|TelegramBot|Applebot|ia_archiver/i.test(
        ua
      )
    ) {
      return;
    }
  }

  window.__BT_DWELL_BEACON_ACTIVE__ = true;

  var DEFAULT_ENDPOINT = "https://music-map-events.billtribble.workers.dev/api/dwell";
  var IGNORE_ANALYTICS_KEY = "bt_ignore_analytics";
  var SKIPGC_KEY = "skipgc";
  var OWNER_SEED_KEY = "btmm.visitor_seed";
  var TAB_SEED_KEY = "bt_dwell_tab_seed";

  // Foreground milestone thresholds (ms):
  // 250ms initial registration ensures <5s mobile/Instagram WebView bounces are recorded even if killed without pagehide;
  // 5.1s, 30.1s, and 120.1s upgrade the same visit_id across bucket boundaries while visible.
  var MILESTONES_MS = [250, 5100, 30100, 120100];
  var HEARTBEAT_AFTER_2M_MS = 60000;
  var MAX_HEARTBEAT_MS = 30 * 60 * 1000;

  function nowMs() {
    return typeof performance !== "undefined" && typeof performance.now === "function"
      ? performance.now()
      : Date.now();
  }

  function randomHex(byteLen) {
    var bytes = new Uint8Array(byteLen);
    if (window.crypto && typeof window.crypto.getRandomValues === "function") {
      window.crypto.getRandomValues(bytes);
    } else {
      for (var i = 0; i < byteLen; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    var out = "";
    for (var j = 0; j < bytes.length; j++) {
      out += bytes[j].toString(16).padStart(2, "0");
    }
    return out;
  }

  function resolveEndpoint() {
    if (typeof window.BT_DWELL_API_URL === "string" && window.BT_DWELL_API_URL.trim()) {
      return window.BT_DWELL_API_URL.trim();
    }
    if (typeof window.BTMM_EVENTS_API_URL === "string" && window.BTMM_EVENTS_API_URL.trim()) {
      return window.BTMM_EVENTS_API_URL.trim().replace(/\/+$/, "") + "/api/dwell";
    }
    try {
      var qp = new URL(loc.href).searchParams.get("events_api");
      if (qp && /^https?:\/\//i.test(qp)) {
        return qp.trim().replace(/\/+$/, "") + "/api/dwell";
      }
    } catch (_) {}
    return DEFAULT_ENDPOINT;
  }

  function resolveSite() {
    if (typeof window.BT_DWELL_SITE === "string" && window.BT_DWELL_SITE.trim()) {
      return window.BT_DWELL_SITE.trim();
    }
    var host = String(loc.hostname || "").toLowerCase().replace(/^www\./, "");
    if (host === "billtribble.com") return "billtribble.com";
    if (host === "awake-in.com") return "awake-in.com";
    if (host === "btribble.com" || host.endsWith(".btribble.com")) return host;
    if (host === "lab.btribble.com" || host.endsWith(".billtribble.com")) return host;
    return "lab.btribble.com";
  }

  function isOwnerBrowser() {
    try {
      if (localStorage.getItem(IGNORE_ANALYTICS_KEY) === "1") return true;
      if (localStorage.getItem(SKIPGC_KEY) === "t") return true;
    } catch (_) {}
    return Boolean(window.__BT_SKIP_GC__ === true);
  }

  var volatileSessionSeed = "";
  function resolveSessionSeed(isOwner) {
    try {
      var existingOwnerSeed = localStorage.getItem(OWNER_SEED_KEY);
      if (existingOwnerSeed && existingOwnerSeed.length >= 16) {
        return existingOwnerSeed;
      }
      if (isOwner) {
        var newOwnerSeed = randomHex(16);
        localStorage.setItem(OWNER_SEED_KEY, newOwnerSeed);
        return newOwnerSeed;
      }
    } catch (_) {}

    try {
      var tabSeed = sessionStorage.getItem(TAB_SEED_KEY);
      if (tabSeed && tabSeed.length >= 16) return tabSeed;
      tabSeed = randomHex(16);
      sessionStorage.setItem(TAB_SEED_KEY, tabSeed);
      return tabSeed;
    } catch (_) {}

    if (!volatileSessionSeed) volatileSessionSeed = randomHex(16);
    return volatileSessionSeed;
  }

  var visitId = "dv_" + randomHex(12);
  var siteName = resolveSite();
  var initialRef = String(document.referrer || "").slice(0, 240);

  var accumulatedMs = 0;
  var visibleSinceMs = document.visibilityState === "hidden" ? null : nowMs();
  var hasSentAny = false;
  var lastSentSec = -1;
  var milestoneTimer = null;

  function pauseClock() {
    if (visibleSinceMs !== null) {
      accumulatedMs += Math.max(0, nowMs() - visibleSinceMs);
      visibleSinceMs = null;
    }
  }

  function resumeClock() {
    if (visibleSinceMs === null && document.visibilityState !== "hidden") {
      visibleSinceMs = nowMs();
    }
  }

  function currentActiveMs() {
    var extra = visibleSinceMs !== null ? Math.max(0, nowMs() - visibleSinceMs) : 0;
    return accumulatedMs + extra;
  }

  function sendDwellPing(forceSend) {
    var activeSec = Math.round(Math.min(14400, currentActiveMs() / 1000) * 100) / 100;
    if (!forceSend && hasSentAny && activeSec - lastSentSec < 0.8) {
      return;
    }
    if (hasSentAny && activeSec <= lastSentSec && activeSec > 0) {
      return;
    }

    var ownerFlag = isOwnerBrowser();
    var payloadObj = {
      visit_id: visitId,
      site: siteName,
      path: rawPathname,
      title: String(document.title || "").slice(0, 140),
      dwell_sec: activeSec,
      session_id: resolveSessionSeed(ownerFlag),
      is_owner: ownerFlag,
      referrer: initialRef,
    };
    if (allowTestBot) {
      payloadObj.allow_test_bot = true;
    }

    var bodyStr = JSON.stringify(payloadObj);
    var endpoint = resolveEndpoint();
    hasSentAny = true;
    lastSentSec = Math.max(lastSentSec, activeSec);

    var sentViaBeacon = false;
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
      try {
        // String body uses text/plain;charset=UTF-8 (CORS simple request -> zero OPTIONS preflight on mobile tab close)
        sentViaBeacon = navigator.sendBeacon(endpoint, bodyStr);
      } catch (_) {
        sentViaBeacon = false;
      }
    }

    if (!sentViaBeacon && typeof fetch === "function") {
      try {
        fetch(endpoint, {
          method: "POST",
          mode: "cors",
          credentials: "omit",
          keepalive: true,
          headers: { "Content-Type": "text/plain;charset=UTF-8" },
          body: bodyStr,
        }).catch(function () {});
      } catch (_) {}
    }
  }

  function clearMilestoneTimer() {
    if (milestoneTimer !== null) {
      clearTimeout(milestoneTimer);
      milestoneTimer = null;
    }
  }

  function scheduleNextMilestone() {
    clearMilestoneTimer();
    if (document.visibilityState === "hidden") return;

    var curMs = currentActiveMs();
    var targetMs = null;

    if (!hasSentAny && curMs < MILESTONES_MS[0]) {
      targetMs = MILESTONES_MS[0];
    } else {
      for (var i = 0; i < MILESTONES_MS.length; i++) {
        if (curMs < MILESTONES_MS[i]) {
          targetMs = MILESTONES_MS[i];
          break;
        }
      }
      if (targetMs === null && curMs < MAX_HEARTBEAT_MS) {
        var stepsPast2m = Math.floor((curMs - MILESTONES_MS[MILESTONES_MS.length - 1]) / HEARTBEAT_AFTER_2M_MS) + 1;
        targetMs = MILESTONES_MS[MILESTONES_MS.length - 1] + stepsPast2m * HEARTBEAT_AFTER_2M_MS;
      }
    }

    if (targetMs === null) return;
    var waitMs = Math.max(50, Math.ceil(targetMs - curMs));
    milestoneTimer = setTimeout(function () {
      milestoneTimer = null;
      if (document.visibilityState !== "hidden") {
        sendDwellPing(true);
        scheduleNextMilestone();
      }
    }, waitMs);
  }

  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "hidden") {
      pauseClock();
      clearMilestoneTimer();
      sendDwellPing(true);
    } else {
      resumeClock();
      scheduleNextMilestone();
    }
  });

  window.addEventListener("pagehide", function () {
    pauseClock();
    clearMilestoneTimer();
    sendDwellPing(true);
  });

  if (document.visibilityState !== "hidden") {
    scheduleNextMilestone();
  }
})();
