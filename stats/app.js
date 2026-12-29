(function () {
  "use strict";

  // Prevent any accidental GoatCounter beacon from firing on /stats/
  window.goatcounter = { no_onload: true };

  // Pillar 6.1: Early runtime diagnostics listener (ignores benign ViewTransition AbortError)
  function showRuntimeDiagnostic(msg) {
    var toast = document.getElementById("runtime-error-toast");
    if (!toast) return;
    toast.textContent = "Runtime error: " + msg;
    toast.hidden = false;
  }

  window.addEventListener("error", function (ev) {
    if (!ev || !ev.message) return;
    if (String(ev.message).indexOf("ResizeObserver") !== -1) return;
    showRuntimeDiagnostic(ev.message);
  });

  window.addEventListener("unhandledrejection", function (ev) {
    var reason = ev && ev.reason;
    if (reason && (reason.name === "AbortError" || String(reason).indexOf("Transition") !== -1)) {
      return;
    }
    if (reason) {
      showRuntimeDiagnostic(reason.message || String(reason));
    }
  });

  function safeViewTransition(updateFn) {
    if (document.startViewTransition && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      try {
        var vt = document.startViewTransition(function () {
          updateFn();
        });
        if (vt && vt.ready && vt.ready.catch) vt.ready.catch(function () {});
        if (vt && vt.finished && vt.finished.catch) vt.finished.catch(function () {});
        return;
      } catch (_) {}
    }
    updateFn();
  }

  // Encrypted read-only GoatCounter stats configuration (PBKDF2-HMAC-SHA256 600k iter + AES-256-GCM).
  // Zero plaintext tokens or passwords exist in source.
  var VAULT = {
    kdf: "PBKDF2-SHA256",
    iter: 600000,
    cipher: "AES-256-GCM",
    salt: "5cw4VfDohkSCqnuyR+Jjwg==",
    iv: "YkLoav2A+fMyrbzV",
    ct: "nfHBWWSJjV5cneyXVpt3HOx0nbLJhH5Rc5fc1uQaq9hX1/UVBcEYhWT1n47xnUtj32QoQBQ/eq9fKbxtSV4r2OlO2n50mIBEdOfxR1QATLXqoA0sVB0W8OX2ofgg1cCgx5RVtFqBOPsRgUU4fk3iXlQNq0GcCdZIxsuyJs1WpM5aPQSnPfjR/TzwNXMIFfdl5wuXPQYtDka35B+dq7rtA/qkoZu0O7gZbwanc59dJCdyGaRObFGMwLx46iweFVKBk/TmOd9AVm9XxzeHmf4LPzlVa8vciUWvIx2ts1IsLlx7NeaZzpr436KIiMQxnenGrB2o3aZQizhW9I2ydCbjGxbdGt2Q9KBaOj2gbukO8L5lHLf1iRhvuieJOKwF6dqYFr+1/u09rpPklSLH9vStO8sHeMKijNzaySb7DgIlmeyfK0uPKEdpFy2KmlNTKNox3iIGz1im2tGJi6oSyj+r5apyHzSOeA=="
  };

  var SESSION_STORAGE_KEY = "bt_stats_session_v1";
  var CACHE_STORAGE_KEY = "bt_stats_cache_v2";
  var CACHE_TTL_MS = 60 * 1000;
  var SNAPSHOT_PATH = "./vault-snapshot.json";
  var TOKEN_WRAP_DOMAIN = "bt-stats-snapshot-wrap-v1:";
  var DEFAULT_MUSIC_MAP_API = "https://music-map-events.billtribble.workers.dev";
  var VISITOR_SEED_KEY = "btmm.visitor_seed";
  var IGNORE_ANALYTICS_KEY = "bt_ignore_analytics";
  var SKIPGC_STORAGE_KEY = "skipgc";

  var PROJECT_DIRECTORY = {
    "/music-map": { name: "Music Map", url: "https://musicmap.btribble.com/" },
    "/groove-explorer": { name: "Groove Explorer", url: "https://lab.btribble.com/groove-explorer/" },
    "/sangha-looper": { name: "Sangha-Looper", url: "https://sangha.btribble.com/" },
    "/crystal-transformer": { name: "Crystal Transformer", url: "https://crystal-transformer.btribble.com/" },
    "/crystals": { name: "Crystals", url: "https://crystals.btribble.com/" },
    "/lifesim": { name: "LifeSim", url: "https://lifesim.btribble.com/" },
    "/hybridizer": { name: "Hybridizer", url: "https://lab.btribble.com/hybridizer/" },
    "/enso-soundscapes": { name: "Enso-Soundscapes", url: "https://enso.btribble.com/" },
    "/prismata-ui": { name: "Prismata-UI", url: "https://prismata.btribble.com/" },
    "/film-lab": { name: "Film Lab", url: "https://filmlab.btribble.com/" },
    "/psychedelic-explorer": { name: "Psychedelic Explorer", url: "https://psychedelic.btribble.com/" },
    "/ai-impact": { name: "AI Impact", url: "https://ai-impact.btribble.com/" },
    "/mac-signing-guide": { name: "Mac Signing Guide", url: "https://macsigning.btribble.com/" },
    "/music-style-studio": { name: "Music Style Studio", url: "https://stylestudio.btribble.com/" },
    "/sprig": { name: "Sprig", url: "https://lab.btribble.com/sprig/" },
    "/spiral": { name: "Spiral", url: "https://spiral.btribble.com/" },
    "/blog": {
      name: "Blog",
      url: "https://billtribble.com/blog",
      siteCode: "billtribble-com",
      siteDomain: "billtribble.com",
      paths: [
        "/blog",
        "/blog.html",
        "/posts/a-mirror-not-a-mind",
        "/posts/a-mirror-not-a-mind.html",
        "/posts/huge-range-zero-instincts",
        "/posts/huge-range-zero-instincts.html",
        "/posts/how-to-get-started-with-ux",
        "/posts/how-to-get-started-with-ux.html"
      ]
    },
    "/design": { name: "Design", url: "https://www.billtribble.com/design.html" }
  };

  function isAppScope(siteKey) {
    return typeof siteKey === "string" && siteKey.indexOf("app:") === 0;
  }

  function getAppScopePrefix(siteKey) {
    return isAppScope(siteKey) ? siteKey.slice(4) : "";
  }

  function getScopeLabel(siteKey) {
    if (!siteKey || siteKey === "all") return "All apps & sites";
    if (isAppScope(siteKey)) {
      var prefix = getAppScopePrefix(siteKey).toLowerCase();
      return (PROJECT_DIRECTORY[prefix] && PROJECT_DIRECTORY[prefix].name) || prefix;
    }
    var found = session && session.sites && session.sites.find(function (s) { return s.code === siteKey; });
    return (found && found.domain) || siteKey;
  }

  function populateSiteSwitcherApps() {
    var group = document.getElementById("site-switcher-apps-group");
    if (!group) return;
    clearChildren(group);
    Object.keys(PROJECT_DIRECTORY)
      .filter(function (pathKey) { return pathKey !== "/design"; })
      .map(function (pathKey) { return { key: pathKey, name: PROJECT_DIRECTORY[pathKey].name }; })
      .sort(function (a, b) { return a.name.localeCompare(b.name); })
      .forEach(function (entry) {
        var opt = document.createElement("option");
        opt.value = "app:" + entry.key;
        opt.textContent = entry.name;
        group.appendChild(opt);
      });
  }

  function matchesAppScopePath(prefix, rawPath, pageSiteDomain) {
    var entry = PROJECT_DIRECTORY[prefix];
    if (entry && entry.siteDomain && pageSiteDomain && String(pageSiteDomain).toLowerCase() !== entry.siteDomain) {
      return false;
    }
    var np = normalizePath(rawPath).toLowerCase();
    if (entry && Array.isArray(entry.paths)) {
      for (var i = 0; i < entry.paths.length; i++) {
        var target = entry.paths[i].toLowerCase();
        if (np === target || np.indexOf(target + "/") === 0) return true;
      }
      return false;
    }
    return np === prefix || np.indexOf(prefix + "/") === 0;
  }

  function filterMergedForApp(merged, siteKey) {
    if (!merged || !isAppScope(siteKey)) return merged;
    var prefix = getAppScopePrefix(siteKey).toLowerCase();
    var matchedPages = (merged.pages || []).filter(function (p) {
      return matchesAppScopePath(prefix, p && p.pathDisplay, p && p.domain);
    });
    var dayMap = {};
    (merged.days || []).forEach(function (d) {
      dayMap[d.day] = { day: d.day, daily: 0, hourly: new Array(24).fill(0) };
    });
    var pagesSum = 0;
    matchedPages.forEach(function (p) {
      pagesSum += Number(p.count || 0);
      (p.daySlices || []).forEach(function (s) {
        if (!dayMap[s.day]) {
          dayMap[s.day] = { day: s.day, daily: 0, hourly: new Array(24).fill(0) };
        }
        dayMap[s.day].daily += Number(s.daily || 0);
        var hr = s.hourly || [];
        for (var i = 0; i < 24; i++) {
          dayMap[s.day].hourly[i] += Number(hr[i] || 0);
        }
      });
    });
    var sortedDays = Object.keys(dayMap).sort().map(function (k) { return dayMap[k]; });
    var daysSum = sortedDays.reduce(function (sum, d) { return sum + d.daily; }, 0);
    var totalViews = Math.max(pagesSum, daysSum);
    return {
      win: merged.win,
      totalViews: totalViews,
      siteTotals: [{ site: { code: siteKey, domain: getScopeLabel(siteKey) }, count: totalViews }],
      days: sortedDays,
      pages: matchedPages,
      referrers: merged.referrers || [],
      browsers: merged.browsers || [],
      systems: merged.systems || [],
      locations: merged.locations || [],
      sizes: merged.sizes || [],
      fetchedAt: merged.fetchedAt
    };
  }

  var SIZE_LABELS = {
    phone: { label: "Phone", sub: "Up to 600px", icon: "smartphone" },
    tablet: { label: "Tablet", sub: "600px to 1024px", icon: "tablet_mac" },
    desktop: { label: "Desktop", sub: "1024px to 1920px", icon: "computer" },
    desktophd: { label: "Widescreen HD", sub: "Above 1920px", icon: "desktop_windows" },
    unknown: { label: "Unknown viewport", sub: "Size not reported", icon: "devices" }
  };

  // State
  var session = null;
  var state = {
    audience: "visitors",
    site: "all",
    range: "7d",
    granularity: "hourly",
    granularityManual: false,
    pageFilter: "",
    loading: false,
    liveBlocked: false,
    loadSeq: 0,
    lastData: null,
    lastDataRange: null,
    lastDataSite: null,
    selectedPage: null,
    hotlistFilter: "all",
    lastHotlist: null,
    popmapMetric: "combined",
    popmapScope: "window",
    popmapHoverId: null,
    popmapPinnedId: null,
    lastPopular: null,
    sanghaScope: "all",
    lastSanghaWaitlist: null,
    geScope: "all",
    lastGeWaitlist: null,
    gigsScope: "all",
    gigsTopic: "all",
    lastGigsList: null,
    dwellScope: "window",
    lastDwell: null
  };
  var memoryCache = {};
  var decryptedSnapshotCache = null;
  var catalogGeometryCache = null;
  var catalogGeometryPromise = null;
  var cacheEpoch = 0;
  var warmPrefetchTimer = null;
  var ownerBearerCache = { token: "", bearer: "" };
  var popmapPaletteCache = { light: null, dark: null };
  var popmapBaseLayer = { canvas: null, key: "" };
  var renderedVisitorPanelsSig = null;
  var viewCache = {
    gcMerged: Object.create(null),
    popular: Object.create(null),
    hotlist: Object.create(null),
    waitlist: Object.create(null),
    geWaitlist: Object.create(null),
    gigsList: Object.create(null),
    dwell: Object.create(null)
  };
  var inFlightFetches = {
    gcMerged: Object.create(null),
    popular: Object.create(null),
    hotlist: Object.create(null),
    waitlist: Object.create(null),
    geWaitlist: Object.create(null),
    gigsList: Object.create(null),
    dwell: Object.create(null),
    snapshot: null
  };

  function invalidateAllCaches(clearSessionStorage) {
    if (warmPrefetchTimer) {
      clearTimeout(warmPrefetchTimer);
      warmPrefetchTimer = null;
    }
    cacheEpoch++;
    memoryCache = {};
    decryptedSnapshotCache = null;
    renderedVisitorPanelsSig = null;
    viewCache.gcMerged = Object.create(null);
    viewCache.popular = Object.create(null);
    viewCache.hotlist = Object.create(null);
    viewCache.waitlist = Object.create(null);
    viewCache.geWaitlist = Object.create(null);
    viewCache.gigsList = Object.create(null);
    viewCache.dwell = Object.create(null);
    inFlightFetches.gcMerged = Object.create(null);
    inFlightFetches.popular = Object.create(null);
    inFlightFetches.hotlist = Object.create(null);
    inFlightFetches.waitlist = Object.create(null);
    inFlightFetches.geWaitlist = Object.create(null);
    inFlightFetches.gigsList = Object.create(null);
    inFlightFetches.dwell = Object.create(null);
    inFlightFetches.snapshot = null;
    if (clearSessionStorage) {
      try {
        sessionStorage.removeItem(CACHE_STORAGE_KEY);
      } catch (_) {}
    }
  }
  var popmapScreenNodes = [];
  var POPMAP_MIN_ZOOM = 1;
  var POPMAP_MAX_ZOOM = 10;
  var POPMAP_DRAG_THRESHOLD_PX = 4;
  var popmapCam = {
    zoom: 1,
    panX: 0,
    panY: 0,
    stageW: 0,
    stageH: 0,
    tweenRaf: 0
  };

  // --------------------------------------------------------------------------
  // Theme Controller (Must initialize in 'auto' mode per BillSkill Pillar 2.5)
  // --------------------------------------------------------------------------
  var themeMode = localStorage.getItem("gm3_theme_mode") || "auto";
  var mql = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  function resolveTheme() {
    if (themeMode === "dark") return "dark";
    if (themeMode === "light") return "light";
    return mql && mql.matches ? "dark" : "light";
  }

  function applyTheme() {
    var active = resolveTheme();
    if (active === "dark") {
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
    popmapPaletteCache.light = null;
    popmapPaletteCache.dark = null;
    popmapBaseLayer.key = "";
    var icon = document.getElementById("theme-toggle-icon");
    var btn = document.getElementById("theme-toggle-btn");
    if (!icon || !btn) return;
    if (themeMode === "auto") {
      icon.textContent = "brightness_auto";
      btn.title = "Theme: Auto (system)";
      btn.setAttribute("aria-label", "Theme: Auto (system)");
    } else if (themeMode === "dark") {
      icon.textContent = "dark_mode";
      btn.title = "Theme: Dark";
      btn.setAttribute("aria-label", "Theme: Dark");
    } else {
      icon.textContent = "light_mode";
      btn.title = "Theme: Light";
      btn.setAttribute("aria-label", "Theme: Light");
    }
    if (typeof paintPopularityCanvas === "function" && catalogGeometryCache) {
      paintPopularityCanvas();
    }
  }

  function cycleTheme() {
    if (themeMode === "auto") themeMode = "dark";
    else if (themeMode === "dark") themeMode = "light";
    else themeMode = "auto";
    localStorage.setItem("gm3_theme_mode", themeMode);
    applyTheme();
  }

  if (mql && mql.addEventListener) {
    mql.addEventListener("change", function () {
      if (themeMode === "auto") applyTheme();
    });
  }
  applyTheme();

  // --------------------------------------------------------------------------
  // WebCrypto PBKDF2-SHA256 + AES-256-GCM Decryption
  // --------------------------------------------------------------------------
  function base64ToBytes(b64) {
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }

  function bytesToBase64(bytes) {
    var bin = "";
    for (var i = 0; i < bytes.length; i++) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin);
  }

  function normalizeSites(sites) {
    if (!Array.isArray(sites)) return [];
    return sites.map(function (site) {
      if (site && site.code === "billtribble") {
        return Object.assign({}, site, {
          domain: "lab.btribble.com",
          label: "lab.btribble.com"
        });
      }
      return site;
    });
  }

  async function unlockVault(emailInput, passwordInput) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error("WebCrypto API requires a secure HTTPS or localhost context.");
    }
    var salt = base64ToBytes(VAULT.salt);
    var iv = base64ToBytes(VAULT.iv);
    var ct = base64ToBytes(VAULT.ct);
    var enc = new TextEncoder();

    var keyMaterial = await window.crypto.subtle.importKey(
      "raw",
      enc.encode(passwordInput),
      "PBKDF2",
      false,
      ["deriveKey"]
    );

    var aesKey = await window.crypto.subtle.deriveKey(
      {
        name: "PBKDF2",
        salt: salt,
        iterations: VAULT.iter,
        hash: "SHA-256"
      },
      keyMaterial,
      { name: "AES-GCM", length: 256 },
      true,
      ["decrypt"]
    );

    var decryptedBuf = await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv },
      aesKey,
      ct
    );

    var parsed = JSON.parse(new TextDecoder().decode(decryptedBuf));
    if (!parsed || parsed.v !== 1 || !parsed.token || !Array.isArray(parsed.sites)) {
      throw new Error("Invalid vault payload.");
    }
    if (emailInput.trim().toLowerCase() !== String(parsed.email || "").toLowerCase()) {
      throw new Error("Email mismatch.");
    }

    parsed.sites = normalizeSites(parsed.sites);
    var rawKeyBuf = await window.crypto.subtle.exportKey("raw", aesKey);
    parsed.snapshotKey = bytesToBase64(new Uint8Array(rawKeyBuf));
    return parsed;
  }

  async function resolveSnapshotAesKey(envelope) {
    if (!window.crypto || !window.crypto.subtle) {
      throw new Error("WebCrypto unavailable.");
    }
    if (session && session.snapshotKey) {
      return window.crypto.subtle.importKey(
        "raw",
        base64ToBytes(session.snapshotKey),
        { name: "AES-GCM" },
        false,
        ["decrypt"]
      );
    }
    if (session && session.token && envelope && envelope.tokenWrap && envelope.tokenWrap.iv && envelope.tokenWrap.ct) {
      var wrapBytes = new TextEncoder().encode(TOKEN_WRAP_DOMAIN + session.token);
      var wrapDigest = await window.crypto.subtle.digest("SHA-256", wrapBytes);
      var wrapKey = await window.crypto.subtle.importKey(
        "raw",
        wrapDigest,
        { name: "AES-GCM" },
        false,
        ["decrypt"]
      );
      var rawSnapKeyBuf = await window.crypto.subtle.decrypt(
        { name: "AES-GCM", iv: base64ToBytes(envelope.tokenWrap.iv) },
        wrapKey,
        base64ToBytes(envelope.tokenWrap.ct)
      );
      session.snapshotKey = bytesToBase64(new Uint8Array(rawSnapKeyBuf));
      session.v = 2;
      try {
        localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
      } catch (_) {}
      return window.crypto.subtle.importKey(
        "raw",
        rawSnapKeyBuf,
        { name: "AES-GCM" },
        false,
        ["decrypt"]
      );
    }
    throw new Error("Missing snapshot decryption key.");
  }

  async function fetchDecryptedSnapshot(forceRefresh) {
    if (!forceRefresh && decryptedSnapshotCache) {
      return decryptedSnapshotCache;
    }
    if (!forceRefresh && inFlightFetches.snapshot) {
      return inFlightFetches.snapshot;
    }
    var reqEpoch = cacheEpoch;
    var p = (async function () {
      var resp = await fetch(SNAPSHOT_PATH, {
        method: "GET",
        credentials: "same-origin",
        cache: forceRefresh ? "no-store" : "default"
      });
      if (!resp.ok) {
        throw new Error("Failed to fetch");
      }
      var envelope = await resp.json();
      if (!envelope || !envelope.iv || !envelope.ct) {
        throw new Error("Invalid snapshot envelope.");
      }
      var aesKey = await resolveSnapshotAesKey(envelope);
      var plainBuf = await window.crypto.subtle.decrypt(
        { name: "AES-GCM", iv: base64ToBytes(envelope.iv) },
        aesKey,
        base64ToBytes(envelope.ct)
      );
      var parsed = JSON.parse(new TextDecoder().decode(plainBuf));
      if (!parsed || !parsed.ranges) {
        throw new Error("Invalid snapshot payload.");
      }
      if (reqEpoch === cacheEpoch) {
        decryptedSnapshotCache = parsed;
      }
      return parsed;
    })();
    if (!forceRefresh) {
      inFlightFetches.snapshot = p;
    }
    try {
      return await p;
    } finally {
      if (inFlightFetches.snapshot === p) {
        inFlightFetches.snapshot = null;
      }
    }
  }

  // --------------------------------------------------------------------------
  // Rate-Limited GoatCounter API Client
  // Each cross-origin GET with Authorization triggers an OPTIONS preflight + GET (2 HTTP reqs)
  // on cold browsers against GoatCounter's 4 req/s sliding window, so we pace calls >= 620ms apart,
  // retry HTTP 429 cleanly, and fail fast (~220ms) on ad-blocker network blocks so Personal Chrome
  // falls back immediately to same-origin ./vault-snapshot.json.
  // --------------------------------------------------------------------------
  var requestQueue = Promise.resolve();
  var lastRequestAt = 0;

  function sleep(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  function scheduleApiFetch(url, token) {
    var run = async function () {
      var minSpacingMs = 620;
      var elapsed = Date.now() - lastRequestAt;
      if (elapsed < minSpacingMs) {
        await sleep(minSpacingMs - elapsed);
      }

      for (var attempt = 0; attempt < 4; attempt++) {
        lastRequestAt = Date.now();
        var resp;
        try {
          resp = await fetch(url, {
            method: "GET",
            mode: "cors",
            credentials: "omit",
            headers: {
              Authorization: "Bearer " + token
            }
          });
        } catch (netErr) {
          // Ad-blockers (ERR_BLOCKED_BY_CLIENT) throw TypeError immediately; retry once briefly
          // for transient preflight blips, then fall back immediately to ./vault-snapshot.json.
          if (attempt === 0) {
            await sleep(220);
            continue;
          }
          netErr.isNetworkBlocked = true;
          throw netErr;
        }

        if (resp.status === 429) {
          var resetSec = parseFloat(resp.headers.get("X-Rate-Limit-Reset") || "1");
          var delay = Math.max(1150, Math.ceil((isNaN(resetSec) ? 1 : resetSec) * 1000) + 300);
          await sleep(delay);
          continue;
        }
        if (resp.status === 401 || resp.status === 403) {
          var authErr = new Error("GoatCounter session expired or unauthorized (HTTP " + resp.status + ").");
          authErr.isAuthError = true;
          throw authErr;
        }
        if (!resp.ok) {
          var txt = await resp.text().catch(function () { return ""; });
          throw new Error("GoatCounter HTTP " + resp.status + (txt ? ": " + txt.slice(0, 140) : ""));
        }
        return resp.json();
      }
      throw new Error("GoatCounter API rate limit exceeded.");
    };

    var task = requestQueue.then(run, run);
    requestQueue = task.then(function () {}, function () {});
    return task;
  }

  // --------------------------------------------------------------------------
  // Browser-Local Timezone Formatting & UTC -> Local Bucket Conversion
  // --------------------------------------------------------------------------
  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function formatLocalYmd(dateObj) {
    return (
      dateObj.getFullYear() + "-" +
      pad2(dateObj.getMonth() + 1) + "-" +
      pad2(dateObj.getDate())
    );
  }

  var cachedTzId = "";
  var shortZoneFmt = null;
  var updatedTimeFmt = null;
  var utcDayShortFmt = null;
  var eventTimeFmt = null;

  function getLocalTimeZoneId() {
    if (cachedTzId) return cachedTzId;
    try {
      cachedTzId = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch (_) {
      cachedTzId = "UTC";
    }
    return cachedTzId;
  }

  function getLocalShortZone(dateObj) {
    var target = dateObj instanceof Date && !isNaN(dateObj.getTime()) ? dateObj : new Date();
    try {
      if (!shortZoneFmt) {
        shortZoneFmt = new Intl.DateTimeFormat(undefined, { timeZoneName: "short" });
      }
      var parts = shortZoneFmt.formatToParts(target);
      for (var i = 0; i < parts.length; i++) {
        if (parts[i].type === "timeZoneName" && parts[i].value) {
          return parts[i].value;
        }
      }
    } catch (_) {}
    return getLocalTimeZoneId();
  }

  function formatLocalZoneSubtitle(dateObj) {
    var iana = getLocalTimeZoneId();
    var shortZone = getLocalShortZone(dateObj);
    if (shortZone && shortZone !== iana) {
      return iana + " (" + shortZone + ")";
    }
    return iana;
  }

  function formatLocalUpdatedTime(dateObj) {
    var target = dateObj instanceof Date && !isNaN(dateObj.getTime()) ? dateObj : new Date();
    try {
      if (!updatedTimeFmt) {
        updatedTimeFmt = new Intl.DateTimeFormat(undefined, {
          hour: "numeric",
          minute: "2-digit",
          timeZoneName: "short"
        });
      }
      return updatedTimeFmt.format(target);
    } catch (_) {
      return target.toTimeString().slice(0, 5) + " " + getLocalShortZone(target);
    }
  }

  function utcBucketToLocal(utcDayStr, utcHour) {
    var parts = String(utcDayStr || "").split("-");
    var y = parseInt(parts[0], 10);
    var m = parseInt(parts[1], 10);
    var d = parseInt(parts[2], 10);
    var dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, utcHour || 0, 0, 0));
    return {
      localDay: formatLocalYmd(dt),
      localHour: dt.getHours()
    };
  }

  function rebucketUtcDaysToLocal(rawSlices, win) {
    var localMap = {};
    (rawSlices || []).forEach(function (s) {
      if (!s || !s.day) return;
      var hr = s.hourly;
      if (Array.isArray(hr) && hr.length > 0) {
        var hrSum = 0;
        for (var h = 0; h < hr.length; h++) {
          var val = hr[h] || 0;
          hrSum += val;
          var mapped = utcBucketToLocal(s.day, h);
          if (mapped.localDay < win.minDay || mapped.localDay > win.todayLocal) continue;
          if (!localMap[mapped.localDay]) {
            localMap[mapped.localDay] = { day: mapped.localDay, daily: 0, hourly: new Array(24).fill(0) };
          }
          if (val > 0) {
            localMap[mapped.localDay].daily += val;
            localMap[mapped.localDay].hourly[mapped.localHour] += val;
          }
        }
        if (hrSum === 0 && (s.daily || 0) > 0) {
          var mid = utcBucketToLocal(s.day, 12);
          if (mid.localDay >= win.minDay && mid.localDay <= win.todayLocal) {
            if (!localMap[mid.localDay]) {
              localMap[mid.localDay] = { day: mid.localDay, daily: 0, hourly: new Array(24).fill(0) };
            }
            localMap[mid.localDay].daily += s.daily;
            localMap[mid.localDay].hourly[mid.localHour] += s.daily;
          }
        }
      } else if ((s.daily || 0) >= 0) {
        var fallback = utcBucketToLocal(s.day, 12);
        if (fallback.localDay >= win.minDay && fallback.localDay <= win.todayLocal) {
          if (!localMap[fallback.localDay]) {
            localMap[fallback.localDay] = { day: fallback.localDay, daily: 0, hourly: new Array(24).fill(0) };
          }
          localMap[fallback.localDay].daily += s.daily || 0;
        }
      }
    });
    return Object.keys(localMap).sort().map(function (k) { return localMap[k]; });
  }

  function computeRangeWindow(rangeKey) {
    var now = new Date();
    var daysBack = 6;
    var label = "Last 7 days";
    if (rangeKey === "today") {
      daysBack = 0;
      label = "Today";
    } else if (rangeKey === "30d") {
      daysBack = 29;
      label = "Last 30 days";
    } else if (rangeKey === "90d") {
      daysBack = 89;
      label = "Last 90 days";
    }

    var localStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysBack, 0, 0, 0);
    var localEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 0);

    // Align query timestamps to whole UTC hours so GoatCounter's API accepts half-hour offset zones too
    var startUtcAligned = new Date(localStart.getTime());
    startUtcAligned.setUTCMinutes(0, 0, 0);
    var endUtcAligned = new Date(localEnd.getTime());
    if (endUtcAligned.getUTCMinutes() > 0 || endUtcAligned.getUTCSeconds() > 0) {
      endUtcAligned.setUTCHours(endUtcAligned.getUTCHours() + 1, 0, 0, 0);
    }

    return {
      startIso: startUtcAligned.toISOString().replace(".000Z", "Z"),
      endIso: endUtcAligned.toISOString().replace(".000Z", "Z"),
      minDay: formatLocalYmd(localStart),
      todayLocal: formatLocalYmd(now),
      label: label
    };
  }

  // --------------------------------------------------------------------------
  // Caching & Multi-Site Aggregation
  // --------------------------------------------------------------------------
  function readSessionCache() {
    try {
      var raw = sessionStorage.getItem(CACHE_STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function writeSessionCache(store) {
    try {
      sessionStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(store));
    } catch (_) {}
  }

  function buildBundleCacheKey(siteObj, win, rangeKey) {
    return siteObj.code + ":" + (rangeKey || state.range) + ":" + getLocalTimeZoneId() + ":" + win.minDay;
  }

  function readCachedSiteBundle(siteObj, win, forceRefresh, rangeKey) {
    if (forceRefresh) return null;
    var cacheKey = buildBundleCacheKey(siteObj, win, rangeKey);
    var mem = memoryCache[cacheKey];
    if (mem && mem.data) return mem.data;
    var persisted = readSessionCache()[cacheKey];
    if (persisted && Date.now() - persisted.ts < CACHE_TTL_MS) {
      memoryCache[cacheKey] = persisted;
      return persisted.data;
    }
    return null;
  }

  async function fetchSitesTwoPhase(targetSites, win, token, forceRefresh, onTotalsReady, rangeKey) {
    var effRange = rangeKey || state.range;
    var reqEpoch = cacheEpoch;
    var qs = "start=" + encodeURIComponent(win.startIso) + "&end=" + encodeURIComponent(win.endIso);
    var slots = [];

    // Phase 1: Fetch total + hits across all target sites so KPIs, Trend, and Pages are 100% accurate
    // while Breakdown panels remain cleanly in their Loading… spinner state.
    for (var i = 0; i < targetSites.length; i++) {
      var siteObj = targetSites[i];
      var cached = readCachedSiteBundle(siteObj, win, forceRefresh, effRange);
      if (cached) {
        slots.push({ siteObj: siteObj, complete: true, bundle: cached });
        continue;
      }

      var base = "https://" + siteObj.code + ".goatcounter.com/api/v0/";
      var totalResp = await scheduleApiFetch(base + "stats/total?" + qs, token);
      var rawUtcDays = totalResp.stats || [];
      var localDaysPreview = rebucketUtcDaysToLocal(rawUtcDays, win);
      var computedTotal = localDaysPreview.reduce(function (acc, d) {
        return acc + (d.daily || 0);
      }, 0);

      if ((totalResp.total || 0) === 0 && computedTotal === 0) {
        var emptyBundle = {
          site: siteObj,
          total: 0,
          days: rawUtcDays,
          hits: [],
          toprefs: [],
          browsers: [],
          systems: [],
          locations: [],
          sizes: []
        };
        if (reqEpoch === cacheEpoch) {
          saveBundleCache(buildBundleCacheKey(siteObj, win, effRange), emptyBundle);
        }
        slots.push({ siteObj: siteObj, complete: true, bundle: emptyBundle });
      } else {
        var hitsResp = await scheduleApiFetch(base + "stats/hits?" + qs + "&limit=50", token);
        slots.push({
          siteObj: siteObj,
          complete: false,
          base: base,
          qs: qs,
          bundle: {
            site: siteObj,
            total: computedTotal,
            days: rawUtcDays,
            hits: hitsResp.hits || [],
            toprefs: [],
            browsers: [],
            systems: [],
            locations: [],
            sizes: []
          }
        });
      }
    }

    var anyIncomplete = slots.some(function (s) { return !s.complete; });
    if (anyIncomplete && typeof onTotalsReady === "function") {
      var partialBundles = slots.map(function (s) { return s.bundle; });
      onTotalsReady(mergeBundles(partialBundles, win));
    }

    // Phase 2: Fetch breakdown dimensions for sites with non-zero traffic
    for (var j = 0; j < slots.length; j++) {
      var slot = slots[j];
      if (slot.complete) continue;
      var toprefsResp = await scheduleApiFetch(slot.base + "stats/toprefs?" + slot.qs + "&limit=20", token);
      var browsersResp = await scheduleApiFetch(slot.base + "stats/browsers?" + slot.qs + "&limit=20", token);
      var systemsResp = await scheduleApiFetch(slot.base + "stats/systems?" + slot.qs + "&limit=20", token);
      var locationsResp = await scheduleApiFetch(slot.base + "stats/locations?" + slot.qs + "&limit=20", token);
      var sizesResp = await scheduleApiFetch(slot.base + "stats/sizes?" + slot.qs + "&limit=20", token);

      slot.bundle = {
        site: slot.siteObj,
        total: slot.bundle.total,
        days: slot.bundle.days,
        hits: slot.bundle.hits,
        toprefs: toprefsResp.stats || [],
        browsers: browsersResp.stats || [],
        systems: systemsResp.stats || [],
        locations: locationsResp.stats || [],
        sizes: sizesResp.stats || []
      };
      slot.complete = true;
      if (reqEpoch === cacheEpoch) {
        saveBundleCache(buildBundleCacheKey(slot.siteObj, win, effRange), slot.bundle);
      }
    }

    return mergeBundles(slots.map(function (s) { return s.bundle; }), win);
  }

  function buildMergedFromSnapshotObj(snap, targetSites, rangeKey, localWin) {
    var rangeEntry = snap && snap.ranges && snap.ranges[rangeKey];
    if (!rangeEntry || !rangeEntry.bundles) {
      throw new Error("Missing range in snapshot.");
    }
    var bundles = [];
    for (var i = 0; i < targetSites.length; i++) {
      var siteObj = targetSites[i];
      var b = rangeEntry.bundles[siteObj.code];
      if (b) {
        bundles.push({
          site: siteObj,
          total: b.total || 0,
          days: b.days || [],
          hits: b.hits || [],
          toprefs: b.toprefs || [],
          browsers: b.browsers || [],
          systems: b.systems || [],
          locations: b.locations || [],
          sizes: b.sizes || []
        });
      } else {
        bundles.push({
          site: siteObj,
          total: 0,
          days: [],
          hits: [],
          toprefs: [],
          browsers: [],
          systems: [],
          locations: [],
          sizes: []
        });
      }
    }
    var merged = mergeBundles(bundles, localWin);
    if (snap.generatedAt) {
      var parsedTs = new Date(snap.generatedAt);
      if (!isNaN(parsedTs.getTime())) merged.fetchedAt = parsedTs;
    }
    merged.fromSnapshot = true;
    return merged;
  }

  async function loadMergedFromSnapshot(targetSites, localWin, forceRefresh, rangeKey) {
    var snap = await fetchDecryptedSnapshot(forceRefresh);
    return buildMergedFromSnapshotObj(snap, targetSites, rangeKey || state.range, localWin);
  }

  function resolveTargetSites(siteKey) {
    if (!session || !Array.isArray(session.sites)) return [];
    if (siteKey === "all") return session.sites;
    if (siteKey === "app:/music-map") {
      return session.sites.filter(function (s) {
        return s.code === "billtribble" || s.code === "billtribble-com";
      });
    }
    if (isAppScope(siteKey)) {
      var prefix = getAppScopePrefix(siteKey).toLowerCase();
      var targetCode = (PROJECT_DIRECTORY[prefix] && PROJECT_DIRECTORY[prefix].siteCode) || "billtribble";
      return session.sites.filter(function (s) { return s.code === targetCode; });
    }
    return session.sites.filter(function (s) { return s.code === siteKey; });
  }

  function getCachedGcMergedSync(siteKey, rangeKey) {
    var mergedKey = siteKey + ":" + rangeKey;
    if (viewCache.gcMerged[mergedKey]) {
      return viewCache.gcMerged[mergedKey].data;
    }
    var targetSites = resolveTargetSites(siteKey);
    if (!targetSites.length) return null;
    var win = computeRangeWindow(rangeKey);
    if (!state.liveBlocked) {
      var bundles = [];
      for (var i = 0; i < targetSites.length; i++) {
        var b = readCachedSiteBundle(targetSites[i], win, false, rangeKey);
        if (!b) {
          bundles = null;
          break;
        }
        bundles.push(b);
      }
      if (bundles) {
        var mergedLive = filterMergedForApp(mergeBundles(bundles, win), siteKey);
        viewCache.gcMerged[mergedKey] = { data: mergedLive, fetchedAt: mergedLive.fetchedAt };
        return mergedLive;
      }
    }
    if (state.liveBlocked && decryptedSnapshotCache) {
      try {
        var mergedSnap = filterMergedForApp(buildMergedFromSnapshotObj(decryptedSnapshotCache, targetSites, rangeKey, win), siteKey);
        viewCache.gcMerged[mergedKey] = { data: mergedSnap, fetchedAt: mergedSnap.fetchedAt };
        return mergedSnap;
      } catch (_) {}
    }
    return null;
  }

  function fetchGcMergedDataset(siteKey, rangeKey, forceRefresh, onTotalsReady) {
    var mergedKey = siteKey + ":" + rangeKey;
    if (!forceRefresh) {
      var syncHit = getCachedGcMergedSync(siteKey, rangeKey);
      if (syncHit) return Promise.resolve(syncHit);
      if (inFlightFetches.gcMerged[mergedKey]) {
        return inFlightFetches.gcMerged[mergedKey];
      }
    }
    var reqEpoch = cacheEpoch;
    var win = computeRangeWindow(rangeKey);
    var targetSites = resolveTargetSites(siteKey);

    var p = (async function () {
      if (state.liveBlocked && !forceRefresh) {
        var snapMerged = filterMergedForApp(await loadMergedFromSnapshot(targetSites, win, false, rangeKey), siteKey);
        if (reqEpoch === cacheEpoch) {
          viewCache.gcMerged[mergedKey] = { data: snapMerged, fetchedAt: snapMerged.fetchedAt || new Date() };
        }
        return snapMerged;
      }
      try {
        var wrappedTotalsReady = onTotalsReady
          ? function (partial) { onTotalsReady(filterMergedForApp(partial, siteKey)); }
          : undefined;
        var liveMerged = filterMergedForApp(await fetchSitesTwoPhase(
          targetSites,
          win,
          session.token,
          Boolean(forceRefresh),
          wrappedTotalsReady,
          rangeKey
        ), siteKey);
        if (reqEpoch === cacheEpoch) {
          viewCache.gcMerged[mergedKey] = { data: liveMerged, fetchedAt: liveMerged.fetchedAt || new Date() };
        }
        return liveMerged;
      } catch (liveErr) {
        if (liveErr && liveErr.isAuthError) {
          throw liveErr;
        }
        if (liveErr && liveErr.isNetworkBlocked) {
          state.liveBlocked = true;
        }
        var fallbackMerged = filterMergedForApp(await loadMergedFromSnapshot(targetSites, win, Boolean(forceRefresh), rangeKey), siteKey);
        if (reqEpoch === cacheEpoch) {
          viewCache.gcMerged[mergedKey] = { data: fallbackMerged, fetchedAt: fallbackMerged.fetchedAt || new Date() };
        }
        return fallbackMerged;
      }
    })();

    if (!forceRefresh) {
      inFlightFetches.gcMerged[mergedKey] = p;
    }
    p.finally(function () {
      if (inFlightFetches.gcMerged[mergedKey] === p) {
        delete inFlightFetches.gcMerged[mergedKey];
      }
    });
    return p;
  }

  function saveBundleCache(key, data) {
    var entry = { ts: Date.now(), data: data };
    memoryCache[key] = entry;
    var store = readSessionCache();
    store[key] = entry;
    writeSessionCache(store);
  }

  function normalizePath(rawPath) {
    var p = String(rawPath || "/").trim() || "/";
    if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
    return p;
  }

  function resolvePageMeta(hit, siteObj) {
    var cleanPath = normalizePath(hit.path);
    var lower = cleanPath.toLowerCase();
    if ((siteObj.code === "billtribble" || (siteObj.code === "billtribble-com" && (lower === "/music-map" || lower === "/blog"))) && PROJECT_DIRECTORY[lower]) {
      return {
        name: PROJECT_DIRECTORY[lower].name,
        url: PROJECT_DIRECTORY[lower].url,
        pathDisplay: cleanPath,
        domain: siteObj.domain
      };
    }
    if (cleanPath === "/") {
      var homeTitle = siteObj.code === "billtribble"
        ? "Lab home"
        : siteObj.domain + " home";
      return {
        name: homeTitle,
        url: "https://" + siteObj.domain + "/",
        pathDisplay: "/",
        domain: siteObj.domain
      };
    }
    var cleanTitle = String(hit.title || "").trim();
    if (cleanTitle) {
      cleanTitle = cleanTitle.split(" — ")[0].split(" – ")[0].trim();
    }
    var fallbackName = cleanTitle || cleanPath.replace(/^\//, "");
    var safePath = cleanPath.startsWith("/") ? cleanPath : "/" + cleanPath;
    return {
      name: fallbackName,
      url: "https://" + siteObj.domain + safePath,
      pathDisplay: safePath,
      domain: siteObj.domain
    };
  }

  function mergeBundles(bundles, win) {
    var dayMap = {};
    var siteTotals = [];
    var allPages = [];
    var refMap = {};
    var browserMap = {};
    var systemMap = {};
    var locationMap = {};
    var sizeMap = {};

    bundles.forEach(function (b) {
      var siteFilteredViews = 0;
      (b.hits || []).forEach(function (h) {
        if (h.event) return;
        var norm = normalizePath(h.path);
        // Exclude /stats self-hits if any ever existed
        if (norm === "/stats" || norm.indexOf("/stats/") === 0) return;

        var hasSliceStats = Array.isArray(h.stats) && h.stats.length > 0;
        var daySlices = rebucketUtcDaysToLocal(h.stats || [], win);
        var countInWin = hasSliceStats
          ? daySlices.reduce(function (sum, s) { return sum + (s.daily || 0); }, 0)
          : (h.count || 0);
        if (countInWin <= 0) return;
        siteFilteredViews += countInWin;

        var meta = resolvePageMeta(h, b.site);
        allPages.push({
          key: b.site.code + ":" + norm,
          name: meta.name,
          url: meta.url,
          pathDisplay: meta.pathDisplay,
          domain: meta.domain,
          rawTitle: h.title || "",
          count: countInWin,
          daySlices: daySlices
        });
      });

      var localSiteDays = rebucketUtcDaysToLocal(b.days || [], win);
      var siteDaysViews = localSiteDays.reduce(function (sum, d) { return sum + (d.daily || 0); }, 0);
      var effectiveSiteTotal = Math.max(siteDaysViews, siteFilteredViews);
      siteTotals.push({ site: b.site, count: effectiveSiteTotal });

      localSiteDays.forEach(function (d) {
        if (!dayMap[d.day]) {
          dayMap[d.day] = { day: d.day, daily: 0, hourly: new Array(24).fill(0) };
        }
        dayMap[d.day].daily += d.daily || 0;
        var hr = d.hourly || [];
        for (var i = 0; i < 24; i++) {
          dayMap[d.day].hourly[i] += hr[i] || 0;
        }
      });

      function mergeCounter(list, targetMap, transformItem) {
        (list || []).forEach(function (item) {
          var count = item.count || 0;
          if (count <= 0) return;
          var info = transformItem(item);
          if (!targetMap[info.key]) {
            targetMap[info.key] = {
              key: info.key,
              label: info.label,
              sub: info.sub || "",
              icon: info.icon || "",
              href: info.href || "",
              count: 0
            };
          }
          targetMap[info.key].count += count;
        });
      }

      mergeCounter(b.toprefs, refMap, function (r) {
        var raw = String(r.name || r.id || "").trim();
        if (!raw) {
          return { key: "direct", label: "Direct & bookmarks", sub: "No referrer header", icon: "bookmark" };
        }
        var href = r.ref_scheme === "h" && /^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(raw)
          ? "https://" + raw
          : "";
        return {
          key: raw.toLowerCase(),
          label: raw,
          sub: r.ref_scheme === "g" ? "Search / social" : "Referral link",
          icon: r.ref_scheme === "g" ? "travel_explore" : "link",
          href: href
        };
      });

      mergeCounter(b.browsers, browserMap, function (it) {
        var name = it.name || it.id || "Unknown";
        return { key: name, label: name, icon: "web" };
      });

      mergeCounter(b.systems, systemMap, function (it) {
        var name = it.name || it.id || "Unknown";
        return { key: name, label: name, icon: "memory" };
      });

      mergeCounter(b.locations, locationMap, function (it) {
        var code = it.id || "";
        var name = it.name || code || "Unknown region";
        return { key: code || name, label: name, sub: code && code !== "00" ? code : "", icon: "public" };
      });

      mergeCounter(b.sizes, sizeMap, function (it) {
        var id = it.id || "unknown";
        var meta = SIZE_LABELS[id] || SIZE_LABELS.unknown;
        return { key: id, label: meta.label, sub: meta.sub, icon: meta.icon };
      });
    });

    var sortedDays = Object.keys(dayMap).sort().map(function (k) { return dayMap[k]; });
    allPages.sort(function (a, b) { return b.count - a.count; });

    function sortValues(mapObj) {
      return Object.keys(mapObj).map(function (k) { return mapObj[k]; }).sort(function (a, b) {
        return b.count - a.count;
      });
    }

    var totalViews = sortedDays.reduce(function (s, d) { return s + d.daily; }, 0);
    var pagesSum = allPages.reduce(function (s, p) { return s + p.count; }, 0);
    if (pagesSum > totalViews) totalViews = pagesSum;

    return {
      win: win,
      totalViews: totalViews,
      siteTotals: siteTotals,
      days: sortedDays,
      pages: allPages,
      referrers: sortValues(refMap),
      browsers: sortValues(browserMap),
      systems: sortValues(systemMap),
      locations: sortValues(locationMap),
      sizes: sortValues(sizeMap),
      fetchedAt: new Date()
    };
  }

  // --------------------------------------------------------------------------
  // Tokenized SVG Sparklines & Interactive Trend Chart (Zero Raw Hex!)
  // --------------------------------------------------------------------------
  var SVG_NS = "http://www.w3.org/2000/svg";

  function createSvgEl(tag, attrs) {
    var el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        el.setAttribute(k, String(attrs[k]));
      });
    }
    return el;
  }

  function renderMiniSparkline(svgEl, values) {
    while (svgEl.firstChild) svgEl.removeChild(svgEl.firstChild);
    var w = 132;
    var h = 36;
    if (svgEl.classList.contains("page-row-spark")) {
      w = 104;
      h = 28;
    }
    svgEl.setAttribute("viewBox", "0 0 " + w + " " + h);
    var pts = values && values.length ? values.slice() : [0, 0];
    if (pts.length === 1) pts = [0, pts[0]];
    var maxVal = Math.max.apply(null, pts.concat([1]));
    var padX = 3;
    var padY = 4;
    var plotW = w - padX * 2;
    var plotH = h - padY * 2;

    var coords = pts.map(function (v, idx) {
      var x = padX + (idx / (pts.length - 1)) * plotW;
      var y = padY + plotH - (v / maxVal) * plotH;
      return [x, y];
    });

    var lineD = coords.map(function (c, i) {
      return (i === 0 ? "M" : "L") + c[0].toFixed(1) + " " + c[1].toFixed(1);
    }).join(" ");

    var areaD = lineD + " L" + coords[coords.length - 1][0].toFixed(1) + " " + (h - 2) +
      " L" + coords[0][0].toFixed(1) + " " + (h - 2) + " Z";

    svgEl.appendChild(createSvgEl("path", {
      d: areaD,
      fill: "var(--md-sys-color-primary-container)",
      opacity: "0.48"
    }));
    svgEl.appendChild(createSvgEl("path", {
      d: lineD,
      fill: "none",
      stroke: "var(--md-sys-color-primary)",
      "stroke-width": "2.2",
      "stroke-linecap": "round",
      "stroke-linejoin": "round"
    }));
  }

  function formatDayShort(dayStr) {
    var parts = dayStr.split("-").map(Number);
    var d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12, 0, 0));
    if (!utcDayShortFmt) {
      utcDayShortFmt = new Intl.DateTimeFormat("en-US", {
        timeZone: "UTC",
        month: "short",
        day: "numeric"
      });
    }
    return utcDayShortFmt.format(d);
  }

  function formatLocalHour(hr, refDate) {
    var base = refDate instanceof Date && !isNaN(refDate.getTime()) ? refDate : new Date();
    var hourDate = new Date(base.getFullYear(), base.getMonth(), base.getDate(), hr, 0, 0);
    var tzShort = getLocalShortZone(hourDate);
    var h12 = hr === 0 ? "12 AM" : hr < 12 ? hr + " AM" : hr === 12 ? "12 PM" : (hr - 12) + " PM";
    return h12 + " " + tzShort;
  }

  function buildChartSeries(data) {
    var useHourly = state.range === "today" || state.granularity === "hourly";
    if (useHourly) {
      // Aggregate browser-local hourly distribution across active days (or Today's 24 local hours)
      var targetDays = state.range === "today"
        ? data.days.filter(function (d) { return d.day === data.win.todayLocal; })
        : data.days;
      var buckets = new Array(24).fill(0);
      targetDays.forEach(function (d) {
        for (var h = 0; h < 24; h++) {
          buckets[h] += (d.hourly && d.hourly[h]) || 0;
        }
      });
      return buckets.map(function (v, h) {
        return {
          label: formatLocalHour(h, data.fetchedAt),
          shortLabel: h % 6 === 0 ? (h === 0 ? "12a" : h < 12 ? h + "a" : h === 12 ? "12p" : (h - 12) + "p") : "",
          value: v
        };
      });
    }

    var days = data.days.length ? data.days : [{ day: data.win.todayLocal, daily: 0 }];
    var step = Math.max(1, Math.ceil(days.length / 6));
    return days.map(function (d, idx) {
      var nice = formatDayShort(d.day);
      return {
        label: nice,
        shortLabel: idx % step === 0 || idx === days.length - 1 ? nice : "",
        value: d.daily || 0
      };
    });
  }

  function renderMainTrendChart(svgEl, readoutEl, data) {
    while (svgEl.firstChild) svgEl.removeChild(svgEl.firstChild);
    var series = buildChartSeries(data);
    var measuredW = svgEl.getBoundingClientRect().width;
    var w = measuredW > 240 ? Math.round(measuredW) : 680;
    var h = 216;
    var padLeft = 36;
    var padRight = 16;
    var padTop = 16;
    var padBottom = 28;
    var plotW = w - padLeft - padRight;
    var plotH = h - padTop - padBottom;
    svgEl.setAttribute("viewBox", "0 0 " + w + " " + h);

    var maxVal = Math.max.apply(null, series.map(function (s) { return s.value; }).concat([4]));
    // Nice ceiling divisible by 2 or 4
    var niceMax = maxVal <= 4 ? 4 : Math.ceil(maxVal / 4) * 4;

    // Horizontal reference gridlines
    [0, 0.5, 1].forEach(function (frac) {
      var y = padTop + plotH - frac * plotH;
      var tickVal = Math.round(frac * niceMax);
      svgEl.appendChild(createSvgEl("line", {
        x1: padLeft,
        y1: y.toFixed(1),
        x2: w - padRight,
        y2: y.toFixed(1),
        stroke: "var(--md-sys-color-surface-container-highest)",
        "stroke-width": "1",
        "stroke-dasharray": frac === 0 ? "none" : "4 4"
      }));
      var lbl = createSvgEl("text", {
        x: padLeft - 8,
        y: (y + 4).toFixed(1),
        "text-anchor": "end",
        fill: "var(--md-sys-color-on-surface-variant)",
        "font-size": "11"
      });
      lbl.textContent = String(tickVal);
      svgEl.appendChild(lbl);
    });

    var count = series.length;
    var points = series.map(function (pt, idx) {
      var x = count === 1 ? padLeft + plotW / 2 : padLeft + (idx / (count - 1)) * plotW;
      var y = padTop + plotH - (pt.value / niceMax) * plotH;
      return { x: x, y: y, item: pt, idx: idx };
    });

    if (points.length >= 2) {
      var lineD = points.map(function (p, i) {
        return (i === 0 ? "M" : "L") + p.x.toFixed(1) + " " + p.y.toFixed(1);
      }).join(" ");
      var baseLineY = (padTop + plotH).toFixed(1);
      var areaD = lineD + " L" + points[points.length - 1].x.toFixed(1) + " " + baseLineY +
        " L" + points[0].x.toFixed(1) + " " + baseLineY + " Z";

      svgEl.appendChild(createSvgEl("path", {
        d: areaD,
        fill: "var(--md-sys-color-primary-container)",
        opacity: "0.5"
      }));
      svgEl.appendChild(createSvgEl("path", {
        d: lineD,
        fill: "none",
        stroke: "var(--md-sys-color-primary)",
        "stroke-width": "2.6",
        "stroke-linecap": "round",
        "stroke-linejoin": "round"
      }));
    }

    // X-axis tick labels
    points.forEach(function (p) {
      if (!p.item.shortLabel) return;
      var tx = createSvgEl("text", {
        x: p.x.toFixed(1),
        y: h - 6,
        "text-anchor": p.idx === 0 ? "start" : p.idx === count - 1 ? "end" : "middle",
        fill: "var(--md-sys-color-on-surface-variant)",
        "font-size": "11"
      });
      tx.textContent = p.item.shortLabel;
      svgEl.appendChild(tx);
    });

    // Peak or active point markers + interactive hover crosshair
    var hoverLine = createSvgEl("line", {
      x1: 0,
      y1: padTop,
      x2: 0,
      y2: padTop + plotH,
      stroke: "var(--md-sys-color-outline)",
      "stroke-width": "1",
      "stroke-dasharray": "3 3",
      visibility: "hidden"
    });
    svgEl.appendChild(hoverLine);

    var hoverDot = createSvgEl("circle", {
      cx: 0,
      cy: 0,
      r: "5",
      fill: "var(--md-sys-color-primary)",
      stroke: "var(--md-sys-color-surface-container-lowest)",
      "stroke-width": "2",
      visibility: "hidden"
    });

    points.forEach(function (p) {
      if (p.item.value > 0) {
        svgEl.appendChild(createSvgEl("circle", {
          cx: p.x.toFixed(1),
          cy: p.y.toFixed(1),
          r: "3.2",
          fill: "var(--md-sys-color-primary)"
        }));
      }
    });
    svgEl.appendChild(hoverDot);

    var peak = points.reduce(function (best, cur) {
      return cur.item.value >= best.item.value ? cur : best;
    }, points[0]);

    function setReadout(p, isHover) {
      if (!readoutEl || !p) return;
      while (readoutEl.firstChild) readoutEl.removeChild(readoutEl.firstChild);
      var left = document.createElement("span");
      var strong = document.createElement("strong");
      strong.textContent = p.item.value + (p.item.value === 1 ? " visit" : " visits");
      left.appendChild(strong);
      left.appendChild(document.createTextNode(" · " + p.item.label));

      var right = document.createElement("span");
      right.textContent = isHover ? "Selected interval" : (peak.item.value > 0 ? "Peak interval highlighted" : "Hover chart to inspect");
      readoutEl.appendChild(left);
      readoutEl.appendChild(right);
    }

    setReadout(peak, false);

    // Invisible full-plot hit target for smooth mouse & touch scrubbing
    var hitRect = createSvgEl("rect", {
      x: padLeft - 8,
      y: padTop - 8,
      width: plotW + 16,
      height: plotH + 16,
      fill: "transparent",
      style: "cursor: crosshair;"
    });

    function onPointer(clientX) {
      var rect = svgEl.getBoundingClientRect();
      if (!rect.width) return;
      var svgX = ((clientX - rect.left) / rect.width) * w;
      var best = points[0];
      var bestDist = Math.abs(svgX - best.x);
      for (var i = 1; i < points.length; i++) {
        var dist = Math.abs(svgX - points[i].x);
        if (dist < bestDist) {
          best = points[i];
          bestDist = dist;
        }
      }
      hoverLine.setAttribute("x1", best.x.toFixed(1));
      hoverLine.setAttribute("x2", best.x.toFixed(1));
      hoverLine.setAttribute("visibility", "visible");
      hoverDot.setAttribute("cx", best.x.toFixed(1));
      hoverDot.setAttribute("cy", best.y.toFixed(1));
      hoverDot.setAttribute("visibility", "visible");
      setReadout(best, true);
    }

    hitRect.addEventListener("mousemove", function (e) {
      onPointer(e.clientX);
    });
    hitRect.addEventListener("touchstart", function (e) {
      if (e.touches && e.touches[0]) onPointer(e.touches[0].clientX);
    }, { passive: true });
    hitRect.addEventListener("touchmove", function (e) {
      if (e.touches && e.touches[0]) onPointer(e.touches[0].clientX);
    }, { passive: true });
    hitRect.addEventListener("mouseleave", function () {
      hoverLine.setAttribute("visibility", "hidden");
      hoverDot.setAttribute("visibility", "hidden");
      setReadout(peak, false);
    });

    svgEl.appendChild(hitRect);
  }

  // --------------------------------------------------------------------------
  // DOM Rendering (100% Safe DOM Construction — Zero innerHTML with Untrusted Text)
  // --------------------------------------------------------------------------
  function renderBreakdownRows(container, items, denominator, emptyMessage) {
    while (container.firstChild) container.removeChild(container.firstChild);
    if (!items || items.length === 0) {
      var p = document.createElement("p");
      p.className = "empty-hint";
      p.textContent = emptyMessage;
      container.appendChild(p);
      return;
    }
    var sumItems = items.reduce(function (s, i) { return s + i.count; }, 0);
    var base = Math.max(denominator || 0, sumItems, 1);

    items.slice(0, 8).forEach(function (it) {
      var row = document.createElement("div");
      row.className = "breakdown-row";

      var top = document.createElement("div");
      top.className = "breakdown-row-top";

      var labelWrap = document.createElement("div");
      labelWrap.className = "breakdown-label";

      if (it.icon) {
        var ic = document.createElement("span");
        ic.className = "material-symbols-outlined";
        ic.setAttribute("aria-hidden", "true");
        ic.textContent = it.icon;
        labelWrap.appendChild(ic);
      }

      if (it.href) {
        var link = document.createElement("a");
        link.href = it.href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = it.label;
        labelWrap.appendChild(link);
      } else {
        var nameSpan = document.createElement("span");
        nameSpan.textContent = it.label;
        labelWrap.appendChild(nameSpan);
      }

      if (it.sub) {
        var sub = document.createElement("span");
        sub.className = "breakdown-sub";
        sub.textContent = "· " + it.sub;
        labelWrap.appendChild(sub);
      }

      var nums = document.createElement("div");
      nums.className = "breakdown-numbers";

      var pct = Math.round((it.count / base) * 100);
      var pctSpan = document.createElement("span");
      pctSpan.className = "breakdown-pct";
      pctSpan.textContent = pct + "%";

      var cntSpan = document.createElement("span");
      cntSpan.className = "breakdown-count";
      cntSpan.textContent = it.count.toLocaleString();

      nums.appendChild(pctSpan);
      nums.appendChild(cntSpan);

      top.appendChild(labelWrap);
      top.appendChild(nums);

      var track = document.createElement("div");
      track.className = "share-track";
      var fill = document.createElement("div");
      fill.className = "share-fill";
      fill.style.width = Math.max(3, Math.min(100, (it.count / base) * 100)).toFixed(1) + "%";
      track.appendChild(fill);

      row.appendChild(top);
      row.appendChild(track);
      container.appendChild(row);
    });
  }

  function extractPageSeries(page, data) {
    var slices = page.daySlices || [];
    if (state.range === "today" || state.granularity === "hourly") {
      var hourly = new Array(24).fill(0);
      slices.forEach(function (s) {
        if (state.range === "today" && s.day !== data.win.todayLocal) return;
        var hr = s.hourly || [];
        for (var i = 0; i < 24; i++) hourly[i] += hr[i] || 0;
      });
      return hourly;
    }
    if (slices.length > 0) {
      return slices.map(function (s) { return s.daily || 0; });
    }
    return [0, page.count];
  }

  function renderPagesList(data) {
    var listEl = document.getElementById("pages-list");
    var countLabel = document.getElementById("pages-count-label");
    if (!listEl) return;
    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);

    var q = state.pageFilter.trim().toLowerCase();
    var filtered = data.pages.filter(function (p) {
      if (!q) return true;
      return (
        p.name.toLowerCase().indexOf(q) !== -1 ||
        p.pathDisplay.toLowerCase().indexOf(q) !== -1 ||
        p.domain.toLowerCase().indexOf(q) !== -1
      );
    });

    if (countLabel) {
      countLabel.textContent = "· " + filtered.length + (filtered.length === 1 ? " page" : " pages");
    }

    if (filtered.length === 0) {
      var empty = document.createElement("p");
      empty.className = "empty-hint";
      empty.textContent = q
        ? "No pages match \"" + state.pageFilter.trim() + "\" in this range."
        : "No pageviews recorded yet for this site and date range.";
      listEl.appendChild(empty);
      return;
    }

    var denom = Math.max(data.totalViews, 1);

    filtered.forEach(function (page) {
      var row = document.createElement("div");
      row.className = "page-row";
      row.tabIndex = 0;
      row.setAttribute("role", "button");
      row.setAttribute("aria-label", "Inspect " + page.name + " (" + page.count + " views)");

      var main = document.createElement("div");
      main.className = "page-row-main";

      var titleLine = document.createElement("div");
      titleLine.className = "page-row-title-line";

      var titleSpan = document.createElement("span");
      titleSpan.className = "page-row-title";
      titleSpan.textContent = page.name;

      var extLink = document.createElement("a");
      extLink.className = "page-ext-anchor";
      extLink.href = page.url;
      extLink.target = "_blank";
      extLink.rel = "noopener noreferrer";
      extLink.title = "Open " + page.url;
      extLink.setAttribute("aria-label", "Open " + page.name + " in new tab");
      var extIcon = document.createElement("span");
      extIcon.className = "material-symbols-outlined";
      extIcon.setAttribute("aria-hidden", "true");
      extIcon.textContent = "open_in_new";
      extLink.appendChild(extIcon);
      extLink.addEventListener("click", function (ev) {
        ev.stopPropagation();
      });

      titleLine.appendChild(titleSpan);
      titleLine.appendChild(extLink);

      var sub = document.createElement("div");
      sub.className = "page-row-sub";
      sub.textContent = state.site === "all"
        ? page.pathDisplay + " · " + page.domain
        : page.pathDisplay + (page.rawTitle ? " · " + page.rawTitle : "");

      main.appendChild(titleLine);
      main.appendChild(sub);

      var spark = createSvgEl("svg", {
        class: "page-row-spark",
        "aria-hidden": "true"
      });
      renderMiniSparkline(spark, extractPageSeries(page, data));

      var shareWrap = document.createElement("div");
      shareWrap.className = "page-row-share";
      var track = document.createElement("div");
      track.className = "share-track";
      var fill = document.createElement("div");
      fill.className = "share-fill";
      var pctFloat = (page.count / denom) * 100;
      fill.style.width = Math.max(3, Math.min(100, pctFloat)).toFixed(1) + "%";
      track.appendChild(fill);

      var pctText = document.createElement("span");
      pctText.className = "page-row-pct";
      pctText.textContent = Math.round(pctFloat) + "%";
      shareWrap.appendChild(track);
      shareWrap.appendChild(pctText);

      var viewsEl = document.createElement("div");
      viewsEl.className = "page-row-views";
      viewsEl.textContent = page.count.toLocaleString();

      row.appendChild(main);
      row.appendChild(spark);
      row.appendChild(shareWrap);
      row.appendChild(viewsEl);

      row.addEventListener("click", function () {
        openPageDrawer(page, data);
      });
      row.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          openPageDrawer(page, data);
        }
      });

      listEl.appendChild(row);
    });
  }

  // --------------------------------------------------------------------------
  // Tokenized GM3 Panel Loading Spinners & Honest Total-Failure Error States
  // --------------------------------------------------------------------------
  function clearChildren(el) {
    if (!el) return;
    while (el.firstChild) el.removeChild(el.firstChild);
  }

  function createGm3SpinnerSvg() {
    var svg = createSvgEl("svg", {
      class: "gm3-spinner",
      viewBox: "0 0 24 24",
      "aria-hidden": "true"
    });
    svg.appendChild(createSvgEl("circle", {
      class: "gm3-spinner-track",
      cx: "12",
      cy: "12",
      r: "9",
      fill: "none",
      "stroke-width": "2.5"
    }));
    svg.appendChild(createSvgEl("circle", {
      class: "gm3-spinner-arc",
      cx: "12",
      cy: "12",
      r: "9",
      fill: "none",
      "stroke-width": "2.5",
      "stroke-linecap": "round"
    }));
    return svg;
  }

  function createPanelLoadingNode(compact) {
    var wrap = document.createElement("div");
    wrap.className = compact ? "kpi-loading-inline" : "panel-state panel-state--loading";
    wrap.setAttribute("role", "status");
    wrap.setAttribute("aria-live", "polite");
    if (compact) {
      wrap.style.display = "inline-flex";
      wrap.style.alignItems = "center";
      wrap.style.gap = "10px";
    }
    wrap.appendChild(createGm3SpinnerSvg());
    var lbl = document.createElement("span");
    lbl.className = "panel-state-label";
    lbl.textContent = "Loading…";
    wrap.appendChild(lbl);
    return wrap;
  }

  function createPanelErrorNode(message) {
    var wrap = document.createElement("div");
    wrap.className = "panel-state panel-state--error";
    wrap.setAttribute("role", "alert");

    var icon = document.createElement("span");
    icon.className = "material-symbols-outlined panel-error-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "cloud_off";
    wrap.appendChild(icon);

    var lbl = document.createElement("span");
    lbl.className = "panel-state-label";
    lbl.textContent = message || "Failed to fetch";
    wrap.appendChild(lbl);

    var retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "btn btn-tonal btn-compact panel-retry-btn";
    retryBtn.textContent = "Retry";
    retryBtn.addEventListener("click", function () {
      loadAnalytics(true);
    });
    wrap.appendChild(retryBtn);
    return wrap;
  }

  function renderPanelLoadingInto(container) {
    if (!container) return;
    clearChildren(container);
    container.appendChild(createPanelLoadingNode(false));
  }

  function renderPanelErrorInto(container, message) {
    if (!container) return;
    clearChildren(container);
    container.appendChild(createPanelErrorNode(message));
  }

  function setKpisLoading() {
    var pvState = document.getElementById("kpi-pageviews-state");
    var pvBody = document.getElementById("kpi-pageviews-body");
    var pvMeta = document.getElementById("kpi-pageviews-meta");
    var heroBadge = document.getElementById("kpi-hero-badge");
    if (pvState) {
      clearChildren(pvState);
      pvState.appendChild(createPanelLoadingNode(true));
      pvState.hidden = false;
    }
    if (pvBody) pvBody.hidden = true;
    if (pvMeta) pvMeta.textContent = "";
    if (heroBadge) heroBadge.hidden = true;

    var uqState = document.getElementById("kpi-unique-state");
    var uqVal = document.getElementById("kpi-unique-visits");
    var uqMeta = document.getElementById("kpi-unique-meta");
    if (uqState) {
      clearChildren(uqState);
      uqState.appendChild(createPanelLoadingNode(true));
      uqState.hidden = false;
    }
    if (uqVal) uqVal.hidden = true;
    if (uqMeta) uqMeta.textContent = "";

    var tpState = document.getElementById("kpi-top-project-state");
    var tpName = document.getElementById("kpi-top-project-name");
    var tpStats = document.getElementById("kpi-top-project-stats");
    var tpLink = document.getElementById("kpi-top-project-link");
    if (tpState) {
      clearChildren(tpState);
      tpState.appendChild(createPanelLoadingNode(true));
      tpState.hidden = false;
    }
    if (tpName) tpName.hidden = true;
    if (tpStats) tpStats.textContent = "";
    if (tpLink) tpLink.hidden = true;
  }

  function setAllPanelsLoading() {
    state.lastData = null;
    state.lastDataRange = null;
    state.lastDataSite = null;
    renderedVisitorPanelsSig = null;
    setKpisLoading();

    var syncLabel = document.getElementById("sync-status-label");
    if (syncLabel) syncLabel.textContent = "Loading…";

    var chartState = document.getElementById("trend-chart-state");
    var trendSvg = document.getElementById("trend-chart-svg");
    var trendReadout = document.getElementById("trend-chart-readout");
    if (chartState) {
      renderPanelLoadingInto(chartState);
      chartState.hidden = false;
    }
    if (trendSvg) trendSvg.hidden = true;
    if (trendReadout) trendReadout.hidden = true;

    [
      "referrers-count-label",
      "pages-count-label",
      "browsers-count-label",
      "systems-count-label",
      "sizes-count-label",
      "locations-count-label"
    ].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.textContent = "";
    });

    [
      "referrers-list",
      "pages-list",
      "browsers-breakdown-list",
      "systems-breakdown-list",
      "sizes-breakdown-list",
      "locations-breakdown-list"
    ].forEach(function (id) {
      renderPanelLoadingInto(document.getElementById(id));
    });
  }

  function setAllPanelsError(message) {
    state.lastData = null;
    renderedVisitorPanelsSig = null;
    var msg = message || "Failed to fetch";

    var syncLabel = document.getElementById("sync-status-label");
    if (syncLabel) syncLabel.textContent = msg;

    var pvState = document.getElementById("kpi-pageviews-state");
    var pvBody = document.getElementById("kpi-pageviews-body");
    var pvViews = document.getElementById("kpi-pageviews");
    var pvSpark = document.getElementById("kpi-hero-sparkline");
    var pvMeta = document.getElementById("kpi-pageviews-meta");
    var heroBadge = document.getElementById("kpi-hero-badge");
    if (pvState) {
      clearChildren(pvState);
      pvState.hidden = true;
    }
    if (pvBody) pvBody.hidden = false;
    if (pvViews) pvViews.textContent = "—";
    if (pvSpark) clearChildren(pvSpark);
    if (pvMeta) pvMeta.textContent = msg;
    if (heroBadge) heroBadge.hidden = true;

    var uqState = document.getElementById("kpi-unique-state");
    var uqVal = document.getElementById("kpi-unique-visits");
    var uqMeta = document.getElementById("kpi-unique-meta");
    if (uqState) {
      clearChildren(uqState);
      uqState.hidden = true;
    }
    if (uqVal) {
      uqVal.hidden = false;
      uqVal.textContent = "—";
    }
    if (uqMeta) uqMeta.textContent = msg;

    var tpState = document.getElementById("kpi-top-project-state");
    var tpName = document.getElementById("kpi-top-project-name");
    var tpStats = document.getElementById("kpi-top-project-stats");
    var tpLink = document.getElementById("kpi-top-project-link");
    if (tpState) {
      clearChildren(tpState);
      tpState.hidden = true;
    }
    if (tpName) {
      tpName.hidden = false;
      tpName.textContent = "—";
    }
    if (tpStats) tpStats.textContent = msg;
    if (tpLink) tpLink.hidden = true;

    var chartState = document.getElementById("trend-chart-state");
    var trendSvg = document.getElementById("trend-chart-svg");
    var trendReadout = document.getElementById("trend-chart-readout");
    if (chartState) {
      renderPanelErrorInto(chartState, msg);
      chartState.hidden = false;
    }
    if (trendSvg) trendSvg.hidden = true;
    if (trendReadout) trendReadout.hidden = true;

    [
      "referrers-list",
      "pages-list",
      "browsers-breakdown-list",
      "systems-breakdown-list",
      "sizes-breakdown-list",
      "locations-breakdown-list"
    ].forEach(function (id) {
      renderPanelErrorInto(document.getElementById(id), msg);
    });
  }

  function renderDashboard(data, opts) {
    var breakdownsPending = Boolean(opts && opts.breakdownsPending);
    state.lastData = data;
    state.lastDataRange = (opts && opts.rangeKey) || state.range;
    state.lastDataSite = (opts && opts.siteKey) || state.site;

    var updatedText = "Updated " + formatLocalUpdatedTime(data.fetchedAt);
    // Sync timestamp
    var syncLabel = document.getElementById("sync-status-label");
    if (syncLabel) {
      syncLabel.textContent = updatedText;
      syncLabel.title = getLocalTimeZoneId();
    }

    if (state.audience === "owner") {
      return;
    }

    // Subtitle & Trend timezone label (browser-local timezone)
    var scopeLabel = getScopeLabel(state.site);
    var subEl = document.getElementById("active-scope-subtitle");
    if (subEl) {
      clearChildren(subEl);
      subEl.appendChild(document.createTextNode(
        scopeLabel + " · " + data.win.label + " · " + formatLocalZoneSubtitle(data.fetchedAt)
      ));
      var mobSync = document.createElement("span");
      mobSync.className = "mobile-sync-inline";
      mobSync.textContent = " · " + updatedText;
      subEl.appendChild(mobSync);
    }

    var trendTzEl = document.getElementById("trend-tz-label");
    if (trendTzEl) {
      trendTzEl.textContent = getLocalShortZone(data.fetchedAt);
      trendTzEl.title = getLocalTimeZoneId();
    }

    // Hero KPI 1: Total Pageviews + Sparkline + Site Breakdown
    var pvState = document.getElementById("kpi-pageviews-state");
    var pvBody = document.getElementById("kpi-pageviews-body");
    if (pvState) {
      clearChildren(pvState);
      pvState.hidden = true;
    }
    if (pvBody) pvBody.hidden = false;

    var kpiViews = document.getElementById("kpi-pageviews");
    if (kpiViews) kpiViews.textContent = data.totalViews.toLocaleString();

    var todayEntry = data.days.find(function (d) { return d.day === data.win.todayLocal; });
    var todayCount = todayEntry ? todayEntry.daily : 0;
    var heroBadge = document.getElementById("kpi-hero-badge");
    if (heroBadge) {
      heroBadge.hidden = false;
      if (todayCount > 0) {
        heroBadge.className = "badge badge-success";
        heroBadge.textContent = "+" + todayCount.toLocaleString() + " today";
      } else {
        heroBadge.className = "badge badge-neutral";
        heroBadge.textContent = data.win.label;
      }
    }

    var heroSpark = document.getElementById("kpi-hero-sparkline");
    if (heroSpark) {
      var sparkSeries = buildChartSeries(data).map(function (s) { return s.value; });
      renderMiniSparkline(heroSpark, sparkSeries);
    }

    var heroMeta = document.getElementById("kpi-pageviews-meta");
    if (heroMeta) {
      if (state.site === "all") {
        heroMeta.textContent = data.siteTotals.map(function (st) {
          return st.count.toLocaleString() + " on " + st.site.domain;
        }).join(" · ");
      } else {
        var peakHour = 0;
        var peakVal = 0;
        data.days.forEach(function (d) {
          (d.hourly || []).forEach(function (v, idx) {
            if (v > peakVal) {
              peakVal = v;
              peakHour = idx;
            }
          });
        });
        heroMeta.textContent = peakVal > 0
          ? "Peak hour: " + formatLocalHour(peakHour, data.fetchedAt) + " (" + peakVal + " views)"
          : "No traffic spikes in selected window";
      }
    }

    // KPI 2: Unique Visits
    var uqState = document.getElementById("kpi-unique-state");
    var kpiUnique = document.getElementById("kpi-unique-visits");
    var kpiUniqueMeta = document.getElementById("kpi-unique-meta");
    if (uqState) {
      clearChildren(uqState);
      uqState.hidden = true;
    }
    if (kpiUnique) {
      kpiUnique.hidden = false;
      kpiUnique.textContent = data.totalViews.toLocaleString();
    }
    if (kpiUniqueMeta) {
      if (breakdownsPending) {
        kpiUniqueMeta.textContent = "Loading country & source breakdown…";
      } else {
        var numCountries = data.locations.length;
        var numRefs = data.referrers.length;
        kpiUniqueMeta.textContent =
          numCountries + (numCountries === 1 ? " country" : " countries") + " · " +
          numRefs + (numRefs === 1 ? " source" : " sources") + " · Cookieless";
      }
    }

    // KPI 3: Top Project (e.g. Groove Explorer highlighted cleanly with external link!)
    var tpState = document.getElementById("kpi-top-project-state");
    var topPage = data.pages[0] || null;
    var topNameEl = document.getElementById("kpi-top-project-name");
    var topMetaText = document.getElementById("kpi-top-project-stats");
    var topLinkEl = document.getElementById("kpi-top-project-link");
    if (tpState) {
      clearChildren(tpState);
      tpState.hidden = true;
    }
    if (topNameEl) topNameEl.hidden = false;
    if (topPage) {
      if (topNameEl) topNameEl.textContent = topPage.name;
      var sharePct = data.totalViews > 0 ? Math.round((topPage.count / data.totalViews) * 100) : 100;
      if (topMetaText) {
        topMetaText.textContent = topPage.count.toLocaleString() +
          (topPage.count === 1 ? " visit" : " visits") + " · " + sharePct + "% share";
      }
      if (topLinkEl) {
        topLinkEl.href = topPage.url;
        topLinkEl.hidden = false;
      }
    } else {
      if (topNameEl) topNameEl.textContent = "No visits yet";
      if (topMetaText) topMetaText.textContent = "Waiting for first visitor";
      if (topLinkEl) topLinkEl.hidden = true;
    }

    // Main Trend Chart & Visitor-only Breakdowns (skip full DOM rebuild if already rendered for exact state)
    if (
      !breakdownsPending &&
      renderedVisitorPanelsSig &&
      renderedVisitorPanelsSig.data === data &&
      renderedVisitorPanelsSig.rangeKey === state.lastDataRange &&
      renderedVisitorPanelsSig.siteKey === state.lastDataSite &&
      renderedVisitorPanelsSig.granularity === state.granularity &&
      renderedVisitorPanelsSig.pageFilter === state.pageFilter
    ) {
      return;
    }

    var chartState = document.getElementById("trend-chart-state");
    var trendSvg = document.getElementById("trend-chart-svg");
    var trendReadout = document.getElementById("trend-chart-readout");
    if (chartState) {
      clearChildren(chartState);
      chartState.hidden = true;
    }
    if (trendSvg) trendSvg.hidden = false;
    if (trendReadout) trendReadout.hidden = false;
    if (trendSvg) renderMainTrendChart(trendSvg, trendReadout, data);

    // Per-page / Per-project Breakdown
    renderPagesList(data);

    // If breakdowns are still queued/in-flight during Phase 1 streaming, keep those 5 panels spinning!
    if (breakdownsPending) {
      renderedVisitorPanelsSig = null;
      [
        "referrers-list",
        "browsers-breakdown-list",
        "systems-breakdown-list",
        "sizes-breakdown-list",
        "locations-breakdown-list"
      ].forEach(function (id) {
        renderPanelLoadingInto(document.getElementById(id));
      });
      return;
    }

    renderedVisitorPanelsSig = {
      data: data,
      rangeKey: state.lastDataRange,
      siteKey: state.lastDataSite,
      granularity: state.granularity,
      pageFilter: state.pageFilter
    };

    // Top Referrers
    var refsCountEl = document.getElementById("referrers-count-label");
    if (refsCountEl) {
      refsCountEl.textContent = "· " + data.referrers.length + (data.referrers.length === 1 ? " source" : " sources");
    }
    var refsList = document.getElementById("referrers-list");
    if (refsList) {
      renderBreakdownRows(refsList, data.referrers, data.totalViews, "No referrer data recorded in this window.");
    }

    // Separate Browsers Panel
    var browsersCountEl = document.getElementById("browsers-count-label");
    if (browsersCountEl) {
      browsersCountEl.textContent = "· " + data.browsers.length + (data.browsers.length === 1 ? " browser" : " browsers");
    }
    var browsersList = document.getElementById("browsers-breakdown-list");
    if (browsersList) {
      renderBreakdownRows(browsersList, data.browsers, data.totalViews, "No browser data recorded in this window.");
    }

    // Separate Systems Panel
    var systemsCountEl = document.getElementById("systems-count-label");
    if (systemsCountEl) {
      systemsCountEl.textContent = "· " + data.systems.length + (data.systems.length === 1 ? " system" : " systems");
    }
    var systemsList = document.getElementById("systems-breakdown-list");
    if (systemsList) {
      renderBreakdownRows(systemsList, data.systems, data.totalViews, "No operating system data recorded in this window.");
    }

    // Screen Sizes Panel
    var sizesCountEl = document.getElementById("sizes-count-label");
    if (sizesCountEl) {
      sizesCountEl.textContent = "· " + data.sizes.length + (data.sizes.length === 1 ? " viewport" : " viewports");
    }
    var sizesList = document.getElementById("sizes-breakdown-list");
    if (sizesList) {
      renderBreakdownRows(sizesList, data.sizes, data.totalViews, "No screen size data recorded in this window.");
    }

    // Locations Panel
    var locCountEl = document.getElementById("locations-count-label");
    if (locCountEl) {
      locCountEl.textContent = "· " + data.locations.length + (data.locations.length === 1 ? " country" : " countries");
    }
    var locList = document.getElementById("locations-breakdown-list");
    if (locList) {
      renderBreakdownRows(locList, data.locations, data.totalViews, "No country data recorded in this window.");
    }
  }

  // --------------------------------------------------------------------------
  // Music Map 2D Popularity Constellation Map & Hot List (Cloudflare D1 + Snapshot)
  // --------------------------------------------------------------------------
  function getMusicMapApiBase() {
    if (typeof window !== "undefined") {
      if (typeof window.BTMM_STATS_HOTLIST_API_URL === "string" && window.BTMM_STATS_HOTLIST_API_URL.trim()) {
        return window.BTMM_STATS_HOTLIST_API_URL.trim().replace(/\/+$/, "");
      }
      try {
        var u = new URL(window.location.href);
        var qp = u.searchParams.get("events_api");
        if (qp && /^https?:\/\//i.test(qp)) {
          return qp.trim().replace(/\/+$/, "");
        }
      } catch (_) {}
    }
    return DEFAULT_MUSIC_MAP_API.replace(/\/+$/, "");
  }

  function getOrCreateVisitorSeed() {
    try {
      var existing = localStorage.getItem(VISITOR_SEED_KEY);
      if (existing && existing.length >= 16) return existing;
      var bytes = new Uint8Array(16);
      if (window.crypto && window.crypto.getRandomValues) {
        window.crypto.getRandomValues(bytes);
      } else {
        for (var i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
      }
      var seed = Array.from(bytes).map(function (b) { return b.toString(16).padStart(2, "0"); }).join("");
      localStorage.setItem(VISITOR_SEED_KEY, seed);
      return seed;
    } catch (_) {
      return "";
    }
  }

  function isOwnerDevice() {
    try {
      return localStorage.getItem(IGNORE_ANALYTICS_KEY) === "1";
    } catch (_) {
      return false;
    }
  }

  function setOwnerDeviceLocal(isOwner) {
    try {
      if (isOwner) {
        localStorage.setItem(IGNORE_ANALYTICS_KEY, "1");
        localStorage.setItem(SKIPGC_STORAGE_KEY, "t");
      } else {
        localStorage.setItem(IGNORE_ANALYTICS_KEY, "0");
        localStorage.removeItem(SKIPGC_STORAGE_KEY);
      }
    } catch (_) {}
  }

  async function enrollOwnerSessionRemote(isOwner) {
    var seed = getOrCreateVisitorSeed();
    if (!seed || seed.length < 16) return null;
    try {
      var resp = await fetch(getMusicMapApiBase() + "/api/enroll-owner-session", {
        method: "POST",
        mode: "cors",
        credentials: "omit",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: seed, is_owner: Boolean(isOwner) })
      });
      if (!resp.ok) return null;
      return await resp.json().catch(function () { return null; });
    } catch (_) {
      return null;
    }
  }

  function applyUrlOwnerParam() {
    try {
      var u = new URL(window.location.href);
      var p = u.searchParams.get("owner");
      if (p === "1") {
        setOwnerDeviceLocal(true);
        u.searchParams.delete("owner");
        if (window.history && window.history.replaceState) {
          window.history.replaceState(null, "", u.pathname + u.search + u.hash);
        }
        return true;
      } else if (p === "0") {
        setOwnerDeviceLocal(false);
        u.searchParams.delete("owner");
        if (window.history && window.history.replaceState) {
          window.history.replaceState(null, "", u.pathname + u.search + u.hash);
        }
        return false;
      }
    } catch (_) {}
    return null;
  }

  function syncDeviceStatusPill() {
    var btn = document.getElementById("device-ignore-btn");
    var icon = document.getElementById("device-ignore-icon");
    var label = document.getElementById("device-ignore-label");
    if (!btn || !icon || !label) return;
    var owner = isOwnerDevice();
    btn.classList.toggle("is-owner", owner);
    btn.setAttribute("aria-pressed", owner ? "true" : "false");
    icon.textContent = owner ? "verified_user" : "visibility";
    label.textContent = owner ? "Owner ✓" : "Visitor";
    btn.title = owner
      ? "This device is enrolled as Owner: GoatCounter pageviews are skipped and Music Map plays, stars, and downloads are saved under Only me. Click to count this device as Visitor."
      : "This device is currently counted as a public Visitor. Click to enroll as Owner (excludes from Visitor stats and saves under Only me).";
  }

  function renderOwnerKpisFromHotlist(payload) {
    if (state.audience !== "owner") return;
    var sum = (payload && payload.summary) || {};
    var winInfo = computeRangeWindow(state.range);
    var hasWindowFields = Object.prototype.hasOwnProperty.call(sum, "window_plays");
    var winPlays = Number(hasWindowFields ? sum.window_plays : sum.total_plays) || 0;
    var winManualPlays = Number(hasWindowFields ? sum.window_manual_plays : sum.manual_plays) || 0;
    var winAutoplayPlays = Number(hasWindowFields ? sum.window_autoplay_plays : sum.autoplay_plays) || 0;
    var winListenSec = Number(hasWindowFields ? sum.window_listen_sec : sum.total_listen_sec) || 0;
    var activeStars = Number(sum.active_stars || 0);
    var winStars = Number(hasWindowFields ? sum.window_stars : sum.active_stars) || 0;
    var winDownloads = Number(hasWindowFields ? sum.window_downloads : sum.total_downloads) || 0;
    var winFlacDownloads = Number(
      Object.prototype.hasOwnProperty.call(sum, "window_flac_downloads") ? sum.window_flac_downloads : sum.flac_downloads
    ) || 0;
    var winMp3Downloads = Number(
      Object.prototype.hasOwnProperty.call(sum, "window_mp3_downloads") ? sum.window_mp3_downloads : sum.mp3_downloads
    ) || 0;

    var rawTracks = (payload && Array.isArray(payload.top_tracks)) ? payload.top_tracks : [];
    var windowTracks = rawTracks
      .filter(function (t) {
        if (!hasWindowFields) {
          return Number(t.total_plays || 0) > 0 || Number(t.active_stars || 0) > 0 || Number(t.total_downloads || 0) > 0;
        }
        return Number(t.window_plays || 0) > 0 || Number(t.window_stars || 0) > 0 || Number(t.window_downloads || 0) > 0;
      })
      .sort(function (a, b) {
        return (
          (Number(b.window_popularity_score || 0) - Number(a.window_popularity_score || 0)) ||
          (Number(b.window_plays || 0) - Number(a.window_plays || 0)) ||
          (Number(b.window_stars || 0) - Number(a.window_stars || 0)) ||
          (Number(b.window_downloads || 0) - Number(a.window_downloads || 0))
        );
      });
    var topTrack = windowTracks[0] || null;

    var pvState = document.getElementById("kpi-pageviews-state");
    var pvBody = document.getElementById("kpi-pageviews-body");
    if (pvState) {
      clearChildren(pvState);
      pvState.hidden = true;
    }
    if (pvBody) pvBody.hidden = false;

    var kpiViews = document.getElementById("kpi-pageviews");
    if (kpiViews) kpiViews.textContent = winPlays.toLocaleString();

    var heroBadge = document.getElementById("kpi-hero-badge");
    if (heroBadge) {
      heroBadge.hidden = false;
      heroBadge.className = "badge badge-play";
      heroBadge.textContent = winInfo.label;
    }

    var heroSpark = document.getElementById("kpi-hero-sparkline");
    if (heroSpark) clearChildren(heroSpark);

    var heroMeta = document.getElementById("kpi-pageviews-meta");
    if (heroMeta) {
      heroMeta.textContent = winPlays > 0
        ? (formatListenDuration(winListenSec) + " listened · " + winManualPlays + " manual · " + winAutoplayPlays + " autoplay")
        : "No owner plays in " + winInfo.label.toLowerCase();
    }

    var uqState = document.getElementById("kpi-unique-state");
    var kpiUnique = document.getElementById("kpi-unique-visits");
    var kpiUniqueMeta = document.getElementById("kpi-unique-meta");
    if (uqState) {
      clearChildren(uqState);
      uqState.hidden = true;
    }
    if (kpiUnique) {
      kpiUnique.hidden = false;
      kpiUnique.textContent = activeStars.toLocaleString() + " ★";
    }
    if (kpiUniqueMeta) {
      var starPrefix = winStars > 0 ? ("+" + winStars.toLocaleString() + " ★ in window · ") : "";
      kpiUniqueMeta.textContent =
        starPrefix +
        winDownloads.toLocaleString() +
        (winDownloads === 1 ? " download" : " downloads") +
        " (" + winFlacDownloads + " FLAC · " + winMp3Downloads + " MP3)";
    }

    var tpState = document.getElementById("kpi-top-project-state");
    var topNameEl = document.getElementById("kpi-top-project-name");
    var topMetaText = document.getElementById("kpi-top-project-stats");
    var topLinkEl = document.getElementById("kpi-top-project-link");
    if (tpState) {
      clearChildren(tpState);
      tpState.hidden = true;
    }
    if (topNameEl) topNameEl.hidden = false;
    if (topTrack) {
      if (topNameEl) topNameEl.textContent = topTrack.track_title || topTrack.track_id;
      if (topMetaText) {
        var trPlays = Number(hasWindowFields ? topTrack.window_plays : topTrack.total_plays) || 0;
        var trListen = Number(hasWindowFields ? topTrack.window_listen_sec : topTrack.total_listen_sec) || 0;
        var trStars = Number(hasWindowFields ? topTrack.window_stars : topTrack.active_stars) || 0;
        var trDownloads = Number(hasWindowFields ? topTrack.window_downloads : topTrack.total_downloads) || 0;
        var bits = [];
        if (trPlays > 0) {
          bits.push(trPlays.toLocaleString() + (trPlays === 1 ? " play" : " plays"));
        }
        if (trListen > 0) {
          bits.push(formatListenDuration(trListen));
        }
        if (trStars > 0) {
          bits.push(trStars + " ★");
        }
        if (trDownloads > 0) {
          bits.push(trDownloads + (trDownloads === 1 ? " download" : " downloads"));
        }
        if (!bits.length) bits.push("Recent owner activity");
        topMetaText.textContent = bits.join(" · ");
      }
      if (topLinkEl) {
        topLinkEl.href = topTrack.url || ("https://musicmap.btribble.com/?track=" + encodeURIComponent(topTrack.track_id));
        topLinkEl.hidden = false;
      }
    } else {
      if (topNameEl) topNameEl.textContent = "No activity in window";
      if (topMetaText) topMetaText.textContent = "No owner plays, stars, or downloads in " + winInfo.label.toLowerCase();
      if (topLinkEl) topLinkEl.hidden = true;
    }
  }

  function syncAudienceChrome() {
    var isOwnerMode = state.audience === "owner";
    document.querySelectorAll("[data-audience]").forEach(function (btn) {
      var active = btn.getAttribute("data-audience") === state.audience;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
      btn.setAttribute("tabindex", active ? "0" : "-1");
    });

    var controlsBar = document.getElementById("controls-bar");
    if (controlsBar) controlsBar.classList.toggle("is-owner-mode", isOwnerMode);

    var siteWrap = document.getElementById("site-switcher-wrap");
    if (siteWrap) siteWrap.hidden = isOwnerMode;

    var trendBento = document.getElementById("visitor-bento-trend");
    if (trendBento) trendBento.hidden = isOwnerMode;

    var pagesCard = document.getElementById("pages-card");
    if (pagesCard) pagesCard.hidden = isOwnerMode;

    var fourBento = document.getElementById("visitor-bento-four");
    if (fourBento) fourBento.hidden = isOwnerMode;

    var headingEl = document.getElementById("dashboard-heading");
    if (headingEl) headingEl.textContent = isOwnerMode ? "Only me" : "Site traffic";

    var popHeading = document.getElementById("popmap-card-heading");
    if (popHeading) popHeading.textContent = isOwnerMode ? "My Music Map constellation" : "Music Map popularity map";

    var hotHeading = document.getElementById("hotlist-card-heading");
    if (hotHeading) hotHeading.textContent = isOwnerMode ? "My Music Map activity" : "Music Map hot list";

    var sanghaHeading = document.getElementById("sangha-waitlist-heading");
    if (sanghaHeading) {
      sanghaHeading.textContent = isOwnerMode
        ? "My Sangha waitlist tests"
        : "Sangha Looper — Early access waitlist";
    }
    var geHeading = document.getElementById("ge-waitlist-heading");
    if (geHeading) {
      geHeading.textContent = isOwnerMode
        ? "My Groove Explorer waitlist tests"
        : "Groove Explorer — Max for Live waitlist";
    }
    var gigsHeading = document.getElementById("gigs-list-heading");
    if (gigsHeading) {
      gigsHeading.textContent = isOwnerMode
        ? "My Gigs & Events tests"
        : "Gigs & Events — Mailing list";
    }

    var dwellHeading = document.getElementById("dwell-card-heading");
    if (dwellHeading) {
      dwellHeading.textContent = isOwnerMode ? "My dwell time" : "Dwell time";
    }

    var lbl1 = document.getElementById("kpi-label-pageviews");
    var lbl2 = document.getElementById("kpi-label-unique");
    var pill2 = document.getElementById("kpi-unique-pill-label");
    var lbl3 = document.getElementById("kpi-label-top-project");
    if (lbl1) lbl1.textContent = isOwnerMode ? "My track plays" : "Total pageviews";
    if (lbl2) lbl2.textContent = isOwnerMode ? "My starred & downloads" : "Unique visits";
    if (pill2) pill2.textContent = isOwnerMode ? "Personal library" : "Session deduplicated";
    if (lbl3) lbl3.textContent = isOwnerMode ? "My top track" : "Top project";

    if (isOwnerMode) {
      var win = computeRangeWindow(state.range);
      var subEl = document.getElementById("active-scope-subtitle");
      if (subEl) {
        subEl.textContent = "Enrolled owner devices · " + win.label + " · Pageviews skipped in GoatCounter";
      }
    } else {
      var winVis = computeRangeWindow(state.range);
      var scopeVis = getScopeLabel(state.site);
      var subVis = document.getElementById("active-scope-subtitle");
      if (subVis) {
        subVis.textContent = scopeVis + " · " + winVis.label + " · " + formatLocalZoneSubtitle(new Date());
      }
    }
    syncMusicMapCardsVisibility();
    syncPopmapScopeButtons();
    syncDwellScopeButtons();
  }

  function syncAudienceModeUI() {
    syncAudienceChrome();
    if (state.audience === "owner") {
      if (state.lastHotlist) {
        renderOwnerKpisFromHotlist(state.lastHotlist);
      }
    } else if (state.lastData && state.lastDataRange === state.range && state.lastDataSite === state.site) {
      renderDashboard(state.lastData, {
        breakdownsPending: false,
        rangeKey: state.lastDataRange,
        siteKey: state.lastDataSite
      });
    } else {
      setAllPanelsLoading();
    }
  }

  function captureAudienceScrollAnchor(nextAud) {
    if (typeof window === "undefined") return null;
    var scrollY = window.scrollY || window.pageYOffset || 0;
    var mapEngaged = isPopmapTransformed() || Boolean(state.popmapPinnedId) || Boolean(state.popmapHoverId);
    if (scrollY <= 48 && !mapEngaged) {
      return null;
    }
    var vh = window.innerHeight || 800;
    var kpiGrid = document.querySelector(".kpi-focal-grid");
    var kpiScrolledPast = kpiGrid ? (kpiGrid.getBoundingClientRect().bottom <= 72) : (scrollY > 280);

    var popCard = document.getElementById("music-map-popularity-card");
    var popRect = popCard && !popCard.hidden ? popCard.getBoundingClientRect() : null;
    var popFocusedScroll = Boolean(
      popRect && scrollY > 48 && popRect.top <= Math.max(260, vh * 0.45) && popRect.bottom > 80
    );

    if (!kpiScrolledPast && !mapEngaged && !popFocusedScroll) {
      return null;
    }

    var nextShowsMusicMap = nextAud === "owner" || state.site === "all" || state.site === "billtribble" || state.site === "billtribble-com" || state.site === "app:/music-map";
    var nextShowsSangha = nextAud === "owner" || state.site === "all" || state.site === "billtribble" || state.site === "app:/sangha-looper";
    var nextShowsGe = nextAud === "owner" || state.site === "all" || state.site === "billtribble" || state.site === "app:/groove-explorer";
    var nextShowsGigs = nextAud === "owner" || state.site === "all" || state.site === "billtribble" || state.site === "billtribble-com";
    var candidates = [document.getElementById("dwell-buckets-card")];
    if (nextShowsMusicMap) {
      candidates.push(popCard);
      candidates.push(document.getElementById("music-map-hotlist-card"));
    }
    if (nextShowsSangha) {
      candidates.push(document.getElementById("sangha-waitlist-card"));
    }
    if (nextShowsGe) {
      candidates.push(document.getElementById("ge-waitlist-card"));
    }
    if (nextShowsGigs) {
      candidates.push(document.getElementById("gigs-list-card"));
    }

    for (var i = 0; i < candidates.length; i++) {
      var el = candidates[i];
      if (!el || el.hidden) continue;
      var r = el.getBoundingClientRect();
      if (r.bottom > 80 && r.top < vh - 60) {
        return { el: el, top: r.top };
      }
    }
    return null;
  }

  function restoreAudienceScrollAnchor(anchor) {
    if (!anchor || !anchor.el || anchor.el.hidden) return;
    var afterTop = anchor.el.getBoundingClientRect().top;
    var delta = afterTop - anchor.top;
    if (Math.abs(delta) > 0.5) {
      var curY = window.scrollY || window.pageYOffset || 0;
      window.scrollTo(0, Math.max(0, Math.round(curY + delta)));
    }
  }

  function formatListenDuration(rawSec) {
    var sec = Math.max(0, Math.round(Number(rawSec) || 0));
    if (sec < 60) return sec + "s";
    var mins = Math.floor(sec / 60);
    var remSec = sec % 60;
    if (mins < 60) {
      return remSec > 0 ? (mins + "m " + remSec + "s") : (mins + "m");
    }
    var hrs = Math.floor(mins / 60);
    var remMin = mins % 60;
    return remMin > 0 ? (hrs + "h " + remMin + "m") : (hrs + "h");
  }

  function formatHotlistEventTime(isoStr) {
    if (!isoStr) return "";
    var dt = new Date(isoStr);
    if (isNaN(dt.getTime())) return String(isoStr);
    var diffSec = Math.round((Date.now() - dt.getTime()) / 1000);
    if (diffSec >= 0 && diffSec < 60) return "Just now";
    if (diffSec >= 60 && diffSec < 3600) return Math.floor(diffSec / 60) + "m ago";
    if (diffSec >= 3600 && diffSec < 86400) return Math.floor(diffSec / 3600) + "h ago";
    try {
      if (!eventTimeFmt) {
        eventTimeFmt = new Intl.DateTimeFormat(undefined, {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit"
        });
      }
      return eventTimeFmt.format(dt);
    } catch (_) {
      return formatLocalYmd(dt);
    }
  }

  function syncMusicMapCardsVisibility() {
    var show = state.audience === "owner" || state.site === "all" || state.site === "billtribble" || state.site === "billtribble-com" || state.site === "app:/music-map";
    var popCard = document.getElementById("music-map-popularity-card");
    var hotCard = document.getElementById("music-map-hotlist-card");
    if (popCard) popCard.hidden = !show;
    if (hotCard) hotCard.hidden = !show;
    syncSanghaWaitlistVisibility();
    return show;
  }

  function shouldShowGigsList() {
    return state.audience === "owner" || state.site === "all" || state.site === "billtribble" || state.site === "billtribble-com";
  }

  function syncSanghaWaitlistVisibility() {
    var showSangha = state.audience === "owner" || state.site === "all" || state.site === "billtribble" || state.site === "app:/sangha-looper";
    var card = document.getElementById("sangha-waitlist-card");
    if (card) card.hidden = !showSangha;
    var showGe = state.audience === "owner" || state.site === "all" || state.site === "billtribble" || state.site === "app:/groove-explorer";
    var geCard = document.getElementById("ge-waitlist-card");
    if (geCard) geCard.hidden = !showGe;
    var showGigs = shouldShowGigsList();
    var gigsCard = document.getElementById("gigs-list-card");
    if (gigsCard) gigsCard.hidden = !showGigs;
    syncSanghaScopeButtons();
    syncGeScopeButtons();
    syncGigsScopeButtons();
    return showSangha;
  }

  function syncGigsScopeButtons() {
    var winBtn = document.getElementById("gigs-scope-window-btn");
    if (winBtn) {
      winBtn.textContent = state.range === "today" ? "Today" : state.range;
    }
    document.querySelectorAll("[data-gigs-scope]").forEach(function (btn) {
      var active = btn.getAttribute("data-gigs-scope") === state.gigsScope;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    document.querySelectorAll("[data-gigs-topic]").forEach(function (btn) {
      var active = btn.getAttribute("data-gigs-topic") === state.gigsTopic;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
  }

  function syncGeScopeButtons() {
    var winBtn = document.getElementById("ge-scope-window-btn");
    if (winBtn) {
      winBtn.textContent = state.range === "today" ? "Today" : state.range;
    }
    document.querySelectorAll("[data-ge-scope]").forEach(function (btn) {
      var active = btn.getAttribute("data-ge-scope") === state.geScope;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
  }

  function syncSanghaScopeButtons() {
    var winBtn = document.getElementById("sangha-scope-window-btn");
    if (winBtn) {
      winBtn.textContent = state.range === "today" ? "Today" : state.range;
    }
    document.querySelectorAll("[data-sangha-scope]").forEach(function (btn) {
      var active = btn.getAttribute("data-sangha-scope") === state.sanghaScope;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
  }

  function syncHotlistCardVisibility() {
    return syncMusicMapCardsVisibility();
  }

  function syncPopmapScopeButtons() {
    var winBtn = document.getElementById("popmap-scope-window-btn");
    if (winBtn) {
      winBtn.textContent = state.range === "today" ? "Today" : state.range;
    }
    document.querySelectorAll("[data-popmap-scope]").forEach(function (btn) {
      var active = btn.getAttribute("data-popmap-scope") === state.popmapScope;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
  }

  function getEffectivePopmapRange() {
    return state.popmapScope === "all" ? "all" : state.range;
  }

  function syncDwellScopeButtons() {
    var winBtn = document.getElementById("dwell-scope-window-btn");
    if (winBtn) {
      winBtn.textContent = state.range === "today" ? "Today" : state.range;
    }
    document.querySelectorAll("[data-dwell-scope]").forEach(function (btn) {
      var active = btn.getAttribute("data-dwell-scope") === state.dwellScope;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
  }

  function getEffectiveDwellRange() {
    return state.dwellScope === "all" ? "all" : state.range;
  }

  function parseCorpusDataToGeometry(corpus) {
    if (!corpus || !Array.isArray(corpus.tracks)) return null;
    var meta = corpus.meta || {};
    var mapObj = corpus.map || {};
    var trackMap = meta.track_map || corpus.track_map || mapObj.track_map || {};
    var trackNear = meta.track_near || corpus.track_near || mapObj.track_near || {};
    var styleGroups = meta.style_groups || corpus.style_groups || mapObj.style_groups || [];
    var erasById = {};
    (corpus.eras || []).forEach(function (e) {
      if (e && e.id) erasById[e.id] = e.label || e.id;
    });

    var minX = Infinity;
    var maxX = -Infinity;
    var minY = Infinity;
    var maxY = -Infinity;
    var rawNodes = [];

    corpus.tracks.forEach(function (t) {
      if (!t || !t.id) return;
      var tm = trackMap[t.id];
      var coords = (tm && (tm.vibe || tm.similarity)) || null;
      if (!Array.isArray(coords) || coords.length < 2) return;
      var x = Number(coords[0]);
      var y = Number(coords[1]);
      if (!isFinite(x) || !isFinite(y)) return;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      var eraLabel = t.is_ai
        ? ("Gen AI (" + (t.year || "2025") + ")")
        : (erasById[t.era] || t.era || "");
      rawNodes.push({
        id: t.id,
        title: t.title || t.id,
        era: eraLabel,
        clusterIdx: Number.isFinite(Number(t.cluster_idx)) ? Number(t.cluster_idx) : 0,
        clusterLabel: t.cluster_label || "",
        isAi: Boolean(t.is_ai),
        isSketch: Boolean(t.is_sketch),
        rawX: x,
        rawY: y
      });
    });

    if (!rawNodes.length) return null;
    var spanX = Math.max(0.001, maxX - minX);
    var spanY = Math.max(0.001, maxY - minY);

    var nodeById = {};
    rawNodes.forEach(function (n) {
      n.nx = (n.rawX - minX) / spanX;
      n.ny = (n.rawY - minY) / spanY;
      nodeById[n.id] = n;
    });

    // Build subtle intra-island constellation filaments (short nearest-neighbor links)
    var edgeKeys = {};
    var filaments = [];
    rawNodes.forEach(function (n) {
      var nearList = trackNear[n.id];
      if (!Array.isArray(nearList)) return;
      for (var i = 0; i < Math.min(2, nearList.length); i++) {
        var entry = nearList[i];
        var otherId = typeof entry === "string"
          ? entry
          : (Array.isArray(entry) ? entry[0] : (entry && entry.id));
        if (!otherId || !nodeById[otherId] || otherId === n.id) continue;
        var other = nodeById[otherId];
        if (other.clusterIdx !== n.clusterIdx) continue;
        var dx = n.nx - other.nx;
        var dy = n.ny - other.ny;
        if (Math.sqrt(dx * dx + dy * dy) > 0.095) continue;
        var pairKey = n.id < otherId ? (n.id + "|" + otherId) : (otherId + "|" + n.id);
        if (edgeKeys[pairKey]) continue;
        edgeKeys[pairKey] = true;
        filaments.push([n, other]);
      }
    });

    var islands = [];
    styleGroups.forEach(function (g) {
      if (!g || !isFinite(Number(g.cx)) || !isFinite(Number(g.cy))) return;
      if (g.id === "d10_genai" && Array.isArray(g.subclusters) && g.subclusters.length > 0) {
        var sumX = 0;
        var sumY = 0;
        var cnt = 0;
        g.subclusters.forEach(function (sc) {
          if (sc && isFinite(Number(sc.cx)) && isFinite(Number(sc.cy))) {
            sumX += Number(sc.cx);
            sumY += Number(sc.cy);
            cnt++;
          }
        });
        islands.push({
          label: g.short_label || g.label || "Gen AI",
          nx: ((cnt ? sumX / cnt : Number(g.cx)) - minX) / spanX,
          ny: ((cnt ? sumY / cnt : Number(g.cy)) - minY) / spanY,
          clusterIdx: Number.isFinite(Number(g.idx)) ? Number(g.idx) : 10
        });
        return;
      }
      islands.push({
        label: g.short_label || g.label || "",
        nx: (Number(g.cx) - minX) / spanX,
        ny: (Number(g.cy) - minY) / spanY,
        clusterIdx: Number.isFinite(Number(g.idx)) ? Number(g.idx) : 0
      });
    });

    return {
      nodes: rawNodes,
      nodeById: nodeById,
      filaments: filaments,
      islands: islands
    };
  }

  function extractJsonFromDataScript(rawJs) {
    var text = String(rawJs || "");
    var firstBrace = text.indexOf("{");
    var lastBrace = text.lastIndexOf("}");
    if (firstBrace === -1 || lastBrace <= firstBrace) {
      throw new Error("Invalid data.js format");
    }
    return JSON.parse(text.slice(firstBrace, lastBrace + 1));
  }

  function loadMusicMapCatalogGeometry() {
    if (catalogGeometryCache) return Promise.resolve(catalogGeometryCache);
    if (typeof window !== "undefined" && window.CORPUS_DATA) {
      catalogGeometryCache = parseCorpusDataToGeometry(window.CORPUS_DATA);
      if (catalogGeometryCache) return Promise.resolve(catalogGeometryCache);
    }
    if (catalogGeometryPromise) return catalogGeometryPromise;

    var candidateUrls = [];
    if (typeof window !== "undefined" && typeof window.BTMM_STATS_DATA_JS_URL === "string" && window.BTMM_STATS_DATA_JS_URL.trim()) {
      candidateUrls.push(window.BTMM_STATS_DATA_JS_URL.trim());
    }
    candidateUrls.push("https://musicmap.btribble.com/js/data.js");
    candidateUrls.push("/music-map/js/data.js");

    catalogGeometryPromise = (async function () {
      for (var i = 0; i < candidateUrls.length; i++) {
        try {
          var resp = await fetch(candidateUrls[i], { method: "GET", credentials: "omit" });
          if (!resp.ok) continue;
          var text = await resp.text();
          var parsed = extractJsonFromDataScript(text);
          var geom = parseCorpusDataToGeometry(parsed);
          if (geom) {
            catalogGeometryCache = geom;
            return geom;
          }
        } catch (_) {}
      }
      catalogGeometryPromise = null;
      return null;
    })();

    return catalogGeometryPromise;
  }

  function samplePopmapTokens() {
    var activeTheme = resolveTheme();
    if (popmapPaletteCache[activeTheme]) {
      return popmapPaletteCache[activeTheme];
    }
    var cs = getComputedStyle(document.documentElement);
    function tok(name, fb) {
      var v = (cs.getPropertyValue(name) || "").trim();
      return v || fb;
    }
    var clusters = [];
    for (var i = 0; i <= 10; i++) {
      clusters.push(tok("--md-sys-color-cluster-" + i, "rgb(14, 87, 208)"));
    }
    var built = {
      isDark: activeTheme === "dark",
      clusters: clusters,
      primary: tok("--md-sys-color-primary", "rgb(14, 87, 208)"),
      primaryContainer: tok("--md-sys-color-primary-container", "rgb(211, 227, 253)"),
      surfaceContainer: tok("--md-sys-color-surface-container", "rgb(240, 244, 249)"),
      surfaceLowest: tok("--md-sys-color-surface-container-lowest", "rgb(255, 255, 255)"),
      onSurface: tok("--md-sys-color-on-surface", "rgb(31, 31, 31)"),
      onSurfaceVariant: tok("--md-sys-color-on-surface-variant", "rgb(68, 71, 70)"),
      outlineVariant: tok("--md-sys-color-outline-variant", "rgb(196, 199, 197)")
    };
    popmapPaletteCache[activeTheme] = built;
    return built;
  }

  function getPopmapMetricValue(trackStat, metricKey) {
    if (!trackStat) return 0;
    if (metricKey === "plays") return Number(trackStat.plays || 0);
    if (metricKey === "stars") return Number(trackStat.stars || 0);
    if (metricKey === "downloads") return Number(trackStat.downloads || 0);
    return Number(trackStat.popularity_score || 0);
  }

  function formatPopmapMetricBadge(trackStat, metricKey) {
    if (!trackStat) return "";
    if (metricKey === "plays") {
      var p = Number(trackStat.plays || 0);
      return p + (p === 1 ? " play" : " plays");
    }
    if (metricKey === "stars") {
      var s = Number(trackStat.stars || 0);
      return s + (s === 1 ? " star" : " stars");
    }
    if (metricKey === "downloads") {
      var d = Number(trackStat.downloads || 0);
      return d + (d === 1 ? " dl" : " dls");
    }
    var sc = Number(trackStat.popularity_score || 0);
    return (Math.round(sc * 10) / 10) + " pts";
  }

  function updatePopmapInspector(nodeEntry, pal) {
    var dotEl = document.getElementById("popmap-inspector-dot");
    var nameEl = document.getElementById("popmap-inspector-name");
    var subEl = document.getElementById("popmap-inspector-sub");
    var pillsEl = document.getElementById("popmap-inspector-pills");
    var openEl = document.getElementById("popmap-inspector-open");
    if (!nameEl || !subEl || !pillsEl || !openEl) return;

    clearChildren(pillsEl);
    var palette = pal || samplePopmapTokens();

    if (!nodeEntry) {
      var geomCount = catalogGeometryCache ? catalogGeometryCache.nodes.length : 0;
      var activeCount = popmapScreenNodes.filter(function (x) { return x.metricVal > 0; }).length;
      if (dotEl) {
        dotEl.style.backgroundColor = "var(--md-sys-color-outline-variant)";
        dotEl.classList.remove("is-active");
      }
      if (activeCount === 0) {
        nameEl.textContent = "No plays, stars, or downloads recorded in this window yet";
        subEl.textContent = geomCount
          ? ("Catalog constellation ready (" + geomCount + " tracks) · Hover or tap any node to inspect")
          : "Hover or tap any node on the constellation to inspect";
      } else {
        nameEl.textContent = "Hover or tap any glowing node to inspect track popularity";
        subEl.textContent = activeCount + " active " + (activeCount === 1 ? "track" : "tracks") + " across " + geomCount + " catalog coordinates · Scroll or pinch to zoom";
      }
      openEl.hidden = true;
      return;
    }

    var n = nodeEntry.node;
    var st = nodeEntry.stat;
    var clusterColor = palette.clusters[((n.clusterIdx % palette.clusters.length) + palette.clusters.length) % palette.clusters.length];
    if (dotEl) {
      dotEl.style.backgroundColor = clusterColor;
      dotEl.classList.add("is-active");
    }

    var prefix = nodeEntry.metricRank > 0 ? ("#" + nodeEntry.metricRank + " · ") : "";
    nameEl.textContent = prefix + n.title;

    var subBits = [];
    if (n.clusterLabel) subBits.push(n.clusterLabel);
    if (n.era) subBits.push(n.era);
    if (st && Number(st.listened_sec || 0) > 0) {
      subBits.push(formatListenDuration(st.listened_sec) + " listened");
    }
    if (st && Number(st.plays || 0) > 0) {
      subBits.push(Number(st.manual_plays || 0) + " manual · " + Number(st.autoplay_plays || 0) + " auto-play");
    }
    if (!st) {
      subBits.push("0 activity in selected window");
    }
    subEl.textContent = subBits.join(" · ");

    if (st) {
      if (Number(st.popularity_score || 0) > 0) {
        pillsEl.appendChild(createMetricPill(
          "badge-score",
          "bolt",
          String(Math.round(Number(st.popularity_score) * 10) / 10),
          "Weighted popularity score"
        ));
      }
      if (Number(st.plays || 0) > 0) {
        pillsEl.appendChild(createMetricPill(
          "badge-play",
          "play_arrow",
          String(st.plays),
          st.plays + (st.plays === 1 ? " qualified play" : " qualified plays") + " (" + Number(st.unique_listeners || 0) + " listeners)"
        ));
      }
      if (Number(st.stars || 0) > 0) {
        pillsEl.appendChild(createMetricPill(
          "badge-star",
          "star",
          String(st.stars),
          st.stars + (st.stars === 1 ? " star" : " stars")
        ));
      }
      if (Number(st.downloads || 0) > 0) {
        pillsEl.appendChild(createMetricPill(
          "badge-download",
          "download",
          String(st.downloads),
          st.downloads + (st.downloads === 1 ? " download" : " downloads")
        ));
      }
    }

    openEl.href = (st && st.url) || ("https://musicmap.btribble.com/?track=" + encodeURIComponent(n.id));
    openEl.hidden = false;
  }

  function drawRoundedRectPath(ctx, x, y, w, h, r) {
    var rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function isPopmapTransformed() {
    return Math.abs(popmapCam.zoom - 1) > 0.01 || Math.hypot(popmapCam.panX, popmapCam.panY) > 2;
  }

  function stopPopmapTween() {
    if (popmapCam.tweenRaf) {
      cancelAnimationFrame(popmapCam.tweenRaf);
      popmapCam.tweenRaf = 0;
    }
  }

  function clampPopmapValues(z, px, py, cssW, cssH) {
    var w = Math.max(1, cssW || popmapCam.stageW || 800);
    var h = Math.max(1, cssH || popmapCam.stageH || 356);
    var cz = Math.max(POPMAP_MIN_ZOOM, Math.min(POPMAP_MAX_ZOOM, Number.isFinite(z) ? z : 1));
    var scaledW = w * cz;
    var scaledH = h * cz;
    var keepX = w * 0.32;
    var keepY = h * 0.32;
    var minX = keepX - scaledW;
    var maxX = w - keepX;
    var minY = keepY - scaledH;
    var maxY = h - keepY;
    return {
      zoom: cz,
      panX: Math.max(minX, Math.min(maxX, Number.isFinite(px) ? px : 0)),
      panY: Math.max(minY, Math.min(maxY, Number.isFinite(py) ? py : 0))
    };
  }

  function clampPopmapCamera(cssW, cssH) {
    var clamped = clampPopmapValues(popmapCam.zoom, popmapCam.panX, popmapCam.panY, cssW, cssH);
    popmapCam.zoom = clamped.zoom;
    popmapCam.panX = clamped.panX;
    popmapCam.panY = clamped.panY;
  }

  function screenToPopmapWorld(screenX, screenY) {
    var z = Math.max(POPMAP_MIN_ZOOM, popmapCam.zoom || 1);
    return {
      wx: (screenX - popmapCam.panX) / z,
      wy: (screenY - popmapCam.panY) / z
    };
  }

  function formatPopmapZoomFactor(z) {
    var rounded = Math.round(z * 10) / 10;
    return (Math.abs(rounded - Math.round(rounded)) < 0.05 ? String(Math.round(rounded)) : rounded.toFixed(1)) + "×";
  }

  function syncPopmapZoomControlsUI() {
    var transformed = isPopmapTransformed();
    var canvas = document.getElementById("popmap-canvas");
    var resetBtn = document.getElementById("popmap-zoom-reset");
    var resetLbl = document.getElementById("popmap-zoom-reset-label");
    var outBtn = document.getElementById("popmap-zoom-out");
    var inBtn = document.getElementById("popmap-zoom-in");

    if (canvas) {
      canvas.classList.toggle("is-zoomed", transformed);
    }
    if (resetBtn) {
      if (!transformed && !resetBtn.hidden && document.activeElement === resetBtn && canvas) {
        canvas.focus({ preventScroll: true });
      }
      resetBtn.hidden = !transformed;
    }
    if (resetLbl) {
      resetLbl.textContent = popmapCam.zoom > 1.02
        ? ("Reset · " + formatPopmapZoomFactor(popmapCam.zoom))
        : "Reset";
    }
    if (outBtn) {
      if (!transformed && !outBtn.disabled && document.activeElement === outBtn && inBtn) {
        inBtn.focus({ preventScroll: true });
      }
      outBtn.disabled = !transformed;
    }
    if (inBtn) {
      inBtn.disabled = popmapCam.zoom >= POPMAP_MAX_ZOOM - 0.01;
    }
  }

  function animatePopmapCamera(targetZoom, targetPanX, targetPanY, durationMs) {
    stopPopmapTween();
    var target = clampPopmapValues(targetZoom, targetPanX, targetPanY, popmapCam.stageW, popmapCam.stageH);
    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || !durationMs || durationMs <= 0) {
      popmapCam.zoom = target.zoom;
      popmapCam.panX = target.panX;
      popmapCam.panY = target.panY;
      paintPopularityCanvas();
      return;
    }

    var startZ = popmapCam.zoom;
    var startX = popmapCam.panX;
    var startY = popmapCam.panY;
    var startTs = performance.now();

    function step(now) {
      var u = Math.min(1, Math.max(0, (now - startTs) / durationMs));
      var ease = 1 - Math.pow(1 - u, 3);
      popmapCam.zoom = startZ + (target.zoom - startZ) * ease;
      popmapCam.panX = startX + (target.panX - startX) * ease;
      popmapCam.panY = startY + (target.panY - startY) * ease;
      clampPopmapCamera(popmapCam.stageW, popmapCam.stageH);
      paintPopularityCanvas();
      if (u < 1) {
        popmapCam.tweenRaf = requestAnimationFrame(step);
      } else {
        popmapCam.tweenRaf = 0;
      }
    }
    popmapCam.tweenRaf = requestAnimationFrame(step);
  }

  function zoomPopmapAtPoint(nextZoom, focalX, focalY, animateMs) {
    var prevZ = Math.max(POPMAP_MIN_ZOOM, popmapCam.zoom || 1);
    var clampedZ = Math.max(POPMAP_MIN_ZOOM, Math.min(POPMAP_MAX_ZOOM, nextZoom));
    if (clampedZ < prevZ && clampedZ <= 1.005) {
      animatePopmapCamera(1, 0, 0, animateMs || 0);
      return;
    }
    var ratio = clampedZ / prevZ;
    var nextPanX = focalX - (focalX - popmapCam.panX) * ratio;
    var nextPanY = focalY - (focalY - popmapCam.panY) * ratio;

    if (!animateMs && clampedZ < prevZ && clampedZ < 1.35 && prevZ > 1.005) {
      var homeBlend = Math.min(1, Math.max(0, (prevZ - clampedZ) / (prevZ - 1)));
      nextPanX *= (1 - homeBlend);
      nextPanY *= (1 - homeBlend);
    }

    animatePopmapCamera(clampedZ, nextPanX, nextPanY, animateMs || 0);
  }

  function resetPopmapCamera(animate) {
    animatePopmapCamera(1, 0, 0, animate ? 180 : 0);
  }

  function paintPopularityCanvas() {
    var canvas = document.getElementById("popmap-canvas");
    var stage = document.getElementById("popmap-stage");
    var stateSlot = document.getElementById("popmap-state-slot");
    var zoomControls = document.getElementById("popmap-zoom-controls");
    var sumEl = document.getElementById("popmap-summary-label");
    if (!canvas || !stage || !syncMusicMapCardsVisibility()) return;

    if (!catalogGeometryCache) {
      return;
    }

    if (stateSlot) stateSlot.hidden = true;
    canvas.hidden = false;
    if (zoomControls) zoomControls.hidden = false;

    var cssW = popmapCam.stageW;
    var cssH = popmapCam.stageH;
    if (!cssW || !cssH || popmapCam.stageDirty) {
      var rect = stage.getBoundingClientRect();
      cssW = Math.max(260, Math.round(rect.width || stage.clientWidth || 800));
      cssH = Math.max(220, Math.round(rect.height || stage.clientHeight || 356));
      if (popmapCam.stageW > 0 && popmapCam.stageH > 0 && (popmapCam.stageW !== cssW || popmapCam.stageH !== cssH)) {
        if (Math.abs(popmapCam.panX) > 0.5) popmapCam.panX *= cssW / popmapCam.stageW;
        if (Math.abs(popmapCam.panY) > 0.5) popmapCam.panY *= cssH / popmapCam.stageH;
      }
      popmapCam.stageW = cssW;
      popmapCam.stageH = cssH;
      popmapCam.stageDirty = false;
    }
    clampPopmapCamera(cssW, cssH);
    syncPopmapZoomControlsUI();

    var dpr = Math.min(2.5, Math.max(1, window.devicePixelRatio || 1));
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }

    var ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    var pal = samplePopmapTokens();
    var isMobile = cssW < 540;
    var padX = isMobile ? 20 : 38;
    var padY = isMobile ? 22 : 30;
    var plotW = Math.max(80, cssW - padX * 2);
    var plotH = Math.max(80, cssH - padY * 2);

    var z = popmapCam.zoom;
    var pxOff = popmapCam.panX;
    var pyOff = popmapCam.panY;
    var bgRadScale = z > 1 ? Math.pow(z, 0.22) : 1;
    var actRadScale = z > 1 ? Math.pow(z, 0.16) : 1;

    var popTracks = (state.lastPopular && Array.isArray(state.lastPopular.tracks)) ? state.lastPopular.tracks : [];
    var statById = {};
    popTracks.forEach(function (tr) {
      if (tr && tr.track_id) statById[tr.track_id] = tr;
    });

    var activeList = [];
    var allMapped = [];
    catalogGeometryCache.nodes.forEach(function (n) {
      var wx = padX + n.nx * plotW;
      var wy = padY + n.ny * plotH;
      var sx = wx * z + pxOff;
      var sy = wy * z + pyOff;
      var st = statById[n.id] || null;
      var val = getPopmapMetricValue(st, state.popmapMetric);
      var entry = {
        node: n,
        stat: st,
        wx: wx,
        wy: wy,
        sx: sx,
        sy: sy,
        metricVal: val,
        metricRank: 0,
        radius: (isMobile ? 1.85 : 2.35) * bgRadScale
      };
      allMapped.push(entry);
      if (val > 0) activeList.push(entry);
    });

    activeList.sort(function (a, b) {
      return (b.metricVal - a.metricVal) ||
             ((b.stat ? b.stat.popularity_score : 0) - (a.stat ? a.stat.popularity_score : 0));
    });
    var maxMetric = activeList.length ? Math.max(0.001, activeList[0].metricVal) : 1;
    activeList.forEach(function (e, idx) {
      e.metricRank = idx + 1;
      var norm = Math.sqrt(Math.max(0, e.metricVal) / maxMetric);
      e.radius = ((isMobile ? 4.6 : 5.6) + norm * (isMobile ? 7.4 : 10.6)) * actRadScale;
    });

    popmapScreenNodes = allMapped;

    // Update header summary
    if (sumEl) {
      var scopeWord = state.popmapScope === "all" ? "all time" : (state.range === "today" ? "today" : state.range);
      if (activeList.length > 0) {
        sumEl.textContent = "· " + activeList.length + " active of " + allMapped.length + " tracks · " + scopeWord;
      } else {
        sumEl.textContent = "· " + allMapped.length + " catalog tracks · 0 active (" + scopeWord + ")";
      }
    }

    function paintBaseConstellation(bCtx) {
      // 1. Subtle constellation filaments (projected in vector camera space)
      bCtx.lineWidth = z > 1 ? Math.min(1.25, 0.8 * Math.pow(z, 0.15)) : 0.8;
      bCtx.strokeStyle = pal.outlineVariant;
      bCtx.globalAlpha = pal.isDark ? 0.16 : 0.22;
      bCtx.beginPath();
      catalogGeometryCache.filaments.forEach(function (pair) {
        var ax = (padX + pair[0].nx * plotW) * z + pxOff;
        var ay = (padY + pair[0].ny * plotH) * z + pyOff;
        var bx = (padX + pair[1].nx * plotW) * z + pxOff;
        var by = (padY + pair[1].ny * plotH) * z + pyOff;
        if ((ax < -32 && bx < -32) || (ax > cssW + 32 && bx > cssW + 32) ||
            (ay < -32 && by < -32) || (ay > cssH + 32 && by > cssH + 32)) {
          return;
        }
        bCtx.moveTo(ax, ay);
        bCtx.lineTo(bx, by);
      });
      bCtx.stroke();

      // 2. Background catalog silhouette dots (batched per cluster color)
      var bgAlpha = (pal.isDark ? 0.30 : 0.24) + Math.min(0.22, (z - 1) * 0.045);
      var baseRad = (isMobile ? 1.85 : 2.35) * bgRadScale;
      var clusterBuckets = new Array(pal.clusters.length);
      for (var bIdx = 0; bIdx < pal.clusters.length; bIdx++) {
        clusterBuckets[bIdx] = [];
      }
      for (var mIdx = 0; mIdx < allMapped.length; mIdx++) {
        var e = allMapped[mIdx];
        if (e.sx < -12 || e.sx > cssW + 12 || e.sy < -12 || e.sy > cssH + 12) continue;
        var cBucket = ((e.node.clusterIdx % pal.clusters.length) + pal.clusters.length) % pal.clusters.length;
        clusterBuckets[cBucket].push(e);
      }
      bCtx.globalAlpha = bgAlpha;
      for (var cb = 0; cb < clusterBuckets.length; cb++) {
        var list = clusterBuckets[cb];
        if (!list.length) continue;
        bCtx.fillStyle = pal.clusters[cb];
        bCtx.beginPath();
        for (var li = 0; li < list.length; li++) {
          var dot = list[li];
          bCtx.moveTo(dot.sx + baseRad, dot.sy);
          bCtx.arc(dot.sx, dot.sy, baseRad, 0, Math.PI * 2);
        }
        bCtx.fill();
      }

      // 3. Subtle genre-island watermarks (anchored to world coordinates)
      var islandFontPx = ((isMobile ? 10 : 11) + Math.min(2, (z - 1) * 0.35)).toFixed(1);
      bCtx.font = "500 " + islandFontPx + "px Inter, system-ui, sans-serif";
      bCtx.textAlign = "center";
      bCtx.textBaseline = "middle";
      bCtx.fillStyle = pal.onSurfaceVariant;
      bCtx.globalAlpha = pal.isDark ? 0.44 : 0.48;
      var islandBoxes = [];
      catalogGeometryCache.islands.forEach(function (isl) {
        if (!isl.label) return;
        var baseIx = Math.max(padX + 26, Math.min(cssW - padX - 26, padX + isl.nx * plotW));
        var baseIy = Math.max(padY + 10, Math.min(cssH - padY - 10, padY + isl.ny * plotH));
        var ix = baseIx * z + pxOff;
        var iy = baseIy * z + pyOff;
        if (ix < -80 || ix > cssW + 80 || iy < -24 || iy > cssH + 24) return;
        var tw = bCtx.measureText(isl.label).width + 10;
        var box = { x1: ix - tw / 2, y1: iy - 8, x2: ix + tw / 2, y2: iy + 8 };
        var collides = islandBoxes.some(function (b) {
          return !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2);
        });
        if (!collides) {
          islandBoxes.push(box);
          bCtx.fillText(isl.label, ix, iy);
        }
      });
    }

    var cameraMoving = Boolean(popmapCam.tweenRaf) || canvas.classList.contains("is-interacting");
    if (cameraMoving) {
      paintBaseConstellation(ctx);
    } else {
      var baseKey =
        cssW + ":" + cssH + ":" + dpr + ":" +
        z.toFixed(4) + ":" + pxOff.toFixed(2) + ":" + pyOff.toFixed(2) + ":" +
        (pal.isDark ? "d" : "l");
      if (popmapBaseLayer.key !== baseKey || !popmapBaseLayer.canvas) {
        if (!popmapBaseLayer.canvas) {
          popmapBaseLayer.canvas = document.createElement("canvas");
        }
        var bCan = popmapBaseLayer.canvas;
        var physW = Math.round(cssW * dpr);
        var physH = Math.round(cssH * dpr);
        if (bCan.width !== physW || bCan.height !== physH) {
          bCan.width = physW;
          bCan.height = physH;
        }
        var bCtx = bCan.getContext("2d");
        if (bCtx) {
          bCtx.save();
          bCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
          bCtx.clearRect(0, 0, cssW, cssH);
          paintBaseConstellation(bCtx);
          bCtx.restore();
          popmapBaseLayer.key = baseKey;
        }
      }
      if (popmapBaseLayer.canvas && popmapBaseLayer.key === baseKey) {
        ctx.globalAlpha = 1;
        ctx.drawImage(popmapBaseLayer.canvas, 0, 0, cssW, cssH);
      } else {
        paintBaseConstellation(ctx);
      }
    }

    // 4. Active nodes (lowest -> highest so top tracks sit crisply on top)
    var explicitFocusId = state.popmapHoverId || state.popmapPinnedId;
    var focusId = explicitFocusId || (activeList[0] ? activeList[0].node.id : null);
    var focusEntry = null;
    allMapped.forEach(function (e) {
      if (e.node.id === focusId) focusEntry = e;
    });

    for (var k = activeList.length - 1; k >= 0; k--) {
      var act = activeList[k];
      var glowR = act.radius * 2.55;
      if (act.sx < -glowR || act.sx > cssW + glowR || act.sy < -glowR || act.sy > cssH + glowR) {
        continue;
      }
      var col = pal.clusters[((act.node.clusterIdx % pal.clusters.length) + pal.clusters.length) % pal.clusters.length];

      // Soft radial tonal glow
      ctx.save();
      ctx.globalAlpha = pal.isDark ? 0.34 : 0.24;
      var grad = ctx.createRadialGradient(act.sx, act.sy, act.radius * 0.25, act.sx, act.sy, glowR);
      grad.addColorStop(0, col);
      grad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(act.sx, act.sy, glowR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Surface contrast collar
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = pal.surfaceContainer;
      ctx.beginPath();
      ctx.arc(act.sx, act.sy, act.radius + 1.5, 0, Math.PI * 2);
      ctx.fill();

      // Core node circle
      ctx.globalAlpha = 0.96;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(act.sx, act.sy, act.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Focus ring on hovered / pinned / #1 node
    var focusVisible = focusEntry &&
      focusEntry.sx >= -24 && focusEntry.sx <= cssW + 24 &&
      focusEntry.sy >= -24 && focusEntry.sy <= cssH + 24;
    if (focusEntry && focusVisible) {
      var fCol = pal.clusters[((focusEntry.node.clusterIdx % pal.clusters.length) + pal.clusters.length) % pal.clusters.length];
      ctx.globalAlpha = 1;
      var focusDotR = Math.max(4.5, focusEntry.radius);
      if (focusEntry.metricVal <= 0) {
        ctx.fillStyle = fCol;
        ctx.beginPath();
        ctx.arc(focusEntry.sx, focusEntry.sy, focusDotR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.lineWidth = 2;
      ctx.strokeStyle = pal.onSurface;
      ctx.beginPath();
      ctx.arc(focusEntry.sx, focusEntry.sy, focusDotR + 3.8, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 5. Collision-free callout pills for visible active tracks (+ hovered/pinned node)
    var baseCallouts = isMobile ? 3 : 5;
    var maxCallouts = baseCallouts + Math.min(5, Math.floor((z - 1) * 1.4));
    var calloutCandidates = [];
    if (focusEntry && focusVisible && (focusEntry.metricVal > 0 || explicitFocusId)) {
      calloutCandidates.push(focusEntry);
    }
    for (var cIdx = 0; cIdx < activeList.length && calloutCandidates.length < maxCallouts + 4; cIdx++) {
      var candNode = activeList[cIdx];
      if (candNode === focusEntry) continue;
      if (candNode.sx < 4 || candNode.sx > cssW - 4 || candNode.sy < 4 || candNode.sy > cssH - 4) continue;
      calloutCandidates.push(candNode);
    }

    var placedCallouts = [];
    if (zoomControls && !zoomControls.hidden) {
      var zcWidth = isPopmapTransformed() ? 196 : 92;
      placedCallouts.push({
        x1: cssW - zcWidth - 20,
        y1: cssH - 54,
        x2: cssW,
        y2: cssH
      });
    }

    ctx.font = (isMobile ? "600 11px " : "600 11.5px ") + "Inter, system-ui, sans-serif";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";

    var placedLabelCount = 0;
    calloutCandidates.forEach(function (cand) {
      if (placedLabelCount >= maxCallouts && cand !== focusEntry) return;
      var shortTitle = cand.node.title.length > 24 ? (cand.node.title.slice(0, 23) + "…") : cand.node.title;
      var metricSuffix = cand.metricVal > 0 ? formatPopmapMetricBadge(cand.stat, state.popmapMetric) : "";
      var rankPrefix = cand.metricRank > 0 ? ("#" + cand.metricRank + " ") : "";
      var labelText = rankPrefix + shortTitle + (metricSuffix ? (" · " + metricSuffix) : "");
      var textW = Math.ceil(ctx.measureText(labelText).width);
      var pillW = textW + 16;
      var pillH = 22;

      var effR = Math.max(4.5, cand.radius);
      var placeRight = cand.sx + effR + 8 + pillW <= cssW - 8;
      var px = placeRight ? (cand.sx + effR + 7) : Math.max(8, cand.sx - effR - 7 - pillW);
      var py = Math.max(8, Math.min(cssH - pillH - 8, cand.sy - pillH / 2));

      var box = { x1: px - 3, y1: py - 2, x2: px + pillW + 3, y2: py + pillH + 2 };
      var overlaps = placedCallouts.some(function (b) {
        return !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2);
      });
      if (overlaps && cand !== focusEntry) return;
      placedCallouts.push(box);
      placedLabelCount++;

      ctx.globalAlpha = 0.94;
      ctx.fillStyle = pal.surfaceLowest;
      drawRoundedRectPath(ctx, px, py, pillW, pillH, 11);
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.fillStyle = pal.onSurface;
      ctx.fillText(labelText, px + 8, py + pillH / 2 + 0.5);
    });

    ctx.restore();
    updatePopmapInspector(focusEntry, pal);
  }

  function findNearestPopmapNode(clientX, clientY) {
    var canvas = document.getElementById("popmap-canvas");
    if (!canvas || !popmapScreenNodes.length) return null;
    var rect = canvas.getBoundingClientRect();
    var screenX = clientX - rect.left;
    var screenY = clientY - rect.top;
    if (screenX < 0 || screenY < 0 || screenX > rect.width || screenY > rect.height) return null;

    var worldPt = screenToPopmapWorld(screenX, screenY);
    var z = Math.max(POPMAP_MIN_ZOOM, popmapCam.zoom || 1);

    var bestDirect = null;
    var bestDirectScore = Infinity;
    var bestActive = null;
    var bestActiveDist = z > 1.6 ? 22 : 30;
    var bestAny = null;
    var bestAnyDist = 16;

    for (var i = 0; i < popmapScreenNodes.length; i++) {
      var item = popmapScreenNodes[i];
      var dx = (item.wx - worldPt.wx) * z;
      var dy = (item.wy - worldPt.wy) * z;
      var dist = Math.sqrt(dx * dx + dy * dy);

      if (dist <= item.radius + 4) {
        var directScore = item.metricVal > 0 ? dist - 2 : dist;
        if (directScore < bestDirectScore) {
          bestDirectScore = directScore;
          bestDirect = item;
        }
      }
      if (item.metricVal > 0) {
        var effDist = Math.max(0, dist - item.radius * 0.45);
        if (effDist < bestActiveDist) {
          bestActiveDist = effDist;
          bestActive = item;
        }
      } else if (dist < bestAnyDist) {
        bestAnyDist = dist;
        bestAny = item;
      }
    }
    return bestDirect || bestActive || bestAny;
  }

  function setPopmapLoading() {
    if (!syncMusicMapCardsVisibility()) return;
    var canvas = document.getElementById("popmap-canvas");
    var stateSlot = document.getElementById("popmap-state-slot");
    var zoomControls = document.getElementById("popmap-zoom-controls");
    if (canvas) canvas.hidden = true;
    if (zoomControls) zoomControls.hidden = true;
    if (stateSlot) {
      stateSlot.hidden = false;
      renderPanelLoadingInto(stateSlot);
    }
  }

  function fetchPopularDataset(reqAudience, effectiveRange, forceRefresh) {
    var cacheKey = reqAudience + ":" + effectiveRange;
    if (!forceRefresh && viewCache.popular[cacheKey]) {
      return loadMusicMapCatalogGeometry().then(function () {
        return viewCache.popular[cacheKey] ? viewCache.popular[cacheKey].data : null;
      });
    }
    if (!forceRefresh && inFlightFetches.popular[cacheKey]) {
      return inFlightFetches.popular[cacheKey];
    }
    var reqEpoch = cacheEpoch;
    var apiBase = getMusicMapApiBase();
    var p = (async function () {
      var geomPromise = loadMusicMapCatalogGeometry();
      var popPayload = null;
      try {
        var freshParam = forceRefresh ? "&fresh=1" : "";
        var resp = await fetch(
          apiBase +
            "/api/popular?range=" +
            encodeURIComponent(effectiveRange) +
            "&limit=500&audience=" +
            encodeURIComponent(reqAudience) +
            freshParam,
          {
            method: "GET",
            mode: "cors",
            credentials: "omit",
            cache: forceRefresh ? "no-store" : "default"
          }
        );
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        var json = await resp.json();
        if (json && json.ok) {
          popPayload = json;
        }
      } catch (_) {
        if (reqAudience === "visitors") {
          try {
            var snap = await fetchDecryptedSnapshot(Boolean(forceRefresh));
            if (snap && snap.musicMapPopular) {
              popPayload = snap.musicMapPopular[effectiveRange] || snap.musicMapPopular.all || null;
            }
          } catch (_snapErr) {}
        }
      }

      await geomPromise;
      var normalized = popPayload || {
        ok: true,
        range: effectiveRange,
        summary: { active_tracks: 0, plays: 0, stars: 0, downloads: 0 },
        tracks: []
      };
      if (reqEpoch === cacheEpoch) {
        viewCache.popular[cacheKey] = { data: normalized, fetchedAt: new Date() };
      }
      return normalized;
    })();

    if (!forceRefresh) {
      inFlightFetches.popular[cacheKey] = p;
    }
    p.finally(function () {
      if (inFlightFetches.popular[cacheKey] === p) {
        delete inFlightFetches.popular[cacheKey];
      }
    });
    return p;
  }

  function loadMusicMapPopular(expectedSeq, forceRefresh) {
    if (!syncMusicMapCardsVisibility()) return Promise.resolve();
    syncPopmapScopeButtons();
    var effectiveRange = getEffectivePopmapRange();
    var reqAudience = state.audience;
    var cacheKey = reqAudience + ":" + effectiveRange;

    if (!forceRefresh && viewCache.popular[cacheKey] && catalogGeometryCache) {
      state.lastPopular = viewCache.popular[cacheKey].data;
      paintPopularityCanvas();
      return Promise.resolve();
    }

    if (!catalogGeometryCache) {
      setPopmapLoading();
    }

    return fetchPopularDataset(reqAudience, effectiveRange, forceRefresh).then(function (data) {
      if (expectedSeq !== state.loadSeq || reqAudience !== state.audience || effectiveRange !== getEffectivePopmapRange()) {
        return;
      }
      state.lastPopular = data;
      paintPopularityCanvas();
    });
  }

  function setHotlistLoading() {
    if (!syncMusicMapCardsVisibility()) return;
    var sumEl = document.getElementById("hotlist-summary-label");
    if (sumEl) sumEl.textContent = "";
    renderPanelLoadingInto(document.getElementById("hotlist-tracks-list"));
    renderPanelLoadingInto(document.getElementById("hotlist-recent-list"));
  }

  function createMetricPill(cls, iconName, text, titleText) {
    var pill = document.createElement("span");
    pill.className = "badge " + cls;
    if (titleText) pill.title = titleText;
    var ic = document.createElement("span");
    ic.className = "material-symbols-outlined";
    ic.setAttribute("aria-hidden", "true");
    ic.textContent = iconName;
    pill.appendChild(ic);
    var sp = document.createElement("span");
    sp.textContent = text;
    pill.appendChild(sp);
    return pill;
  }

  function renderMusicMapHotlist(payload) {
    state.lastHotlist = payload || null;
    if (state.audience === "owner") {
      renderOwnerKpisFromHotlist(payload);
    }
    if (!syncMusicMapCardsVisibility()) return;

    var tracksEl = document.getElementById("hotlist-tracks-list");
    var recentEl = document.getElementById("hotlist-recent-list");
    var sumEl = document.getElementById("hotlist-summary-label");
    var tracksCountEl = document.getElementById("hotlist-tracks-count");
    var recentCountEl = document.getElementById("hotlist-recent-count");

    if (!tracksEl || !recentEl) return;
    clearChildren(tracksEl);
    clearChildren(recentEl);

    if (!payload || !payload.summary) {
      var emptyMsg = document.createElement("p");
      emptyMsg.className = "empty-hint";
      emptyMsg.textContent = state.audience === "owner"
        ? "No personal Music Map plays, stars, or downloads recorded yet."
        : "No Music Map play, star, or download activity recorded yet.";
      tracksEl.appendChild(emptyMsg);
      var emptyRecent = document.createElement("p");
      emptyRecent.className = "empty-hint";
      emptyRecent.textContent = state.audience === "owner"
        ? "Plays, stars, and downloads from enrolled owner devices appear here."
        : "Waiting for first qualified play, star, or download.";
      recentEl.appendChild(emptyRecent);
      return;
    }

    var sum = payload.summary;
    var totalPlays = Number(sum.total_plays || 0);
    var activeStars = Number(sum.active_stars || 0);
    var totalDownloads = Number(sum.total_downloads || 0);
    var totalRequests = Number(sum.total_requests || 0);

    if (sumEl) {
      var summaryParts = [
        totalPlays.toLocaleString() + (totalPlays === 1 ? " play" : " plays"),
        activeStars.toLocaleString() + (activeStars === 1 ? " star" : " stars"),
        totalDownloads.toLocaleString() + (totalDownloads === 1 ? " download" : " downloads")
      ];
      if (totalRequests > 0) {
        summaryParts.push(totalRequests.toLocaleString() + (totalRequests === 1 ? " request" : " requests"));
      }
      sumEl.textContent = "· " + summaryParts.join(" · ");
    }

    var rawTracks = Array.isArray(payload.top_tracks) ? payload.top_tracks.slice() : [];
    var filteredTracks = rawTracks.filter(function (t) {
      if (state.hotlistFilter === "played") return Number(t.total_plays || 0) > 0;
      if (state.hotlistFilter === "starred") return Number(t.active_stars || 0) > 0;
      if (state.hotlistFilter === "downloaded") return Number(t.total_downloads || 0) > 0;
      return (Number(t.total_plays || 0) + Number(t.active_stars || 0) + Number(t.total_downloads || 0) + Number(t.total_requests || 0)) > 0;
    });

    function hotlistRowScore(t) {
      if (state.hotlistFilter === "played") return Number(t.total_plays || 0);
      if (state.hotlistFilter === "starred") return Number(t.active_stars || 0);
      if (state.hotlistFilter === "downloaded") return Number(t.total_downloads || 0);
      if (Number.isFinite(Number(t.popularity_score)) && Number(t.popularity_score) > 0) {
        return Number(t.popularity_score);
      }
      return (Number(t.active_stars || 0) * 5) + (Number(t.total_downloads || 0) * 4) + (Number(t.total_plays || 0) * 1.5) + Number(t.total_requests || 0);
    }

    filteredTracks.sort(function (a, b) {
      if (state.hotlistFilter === "played") {
        return (Number(b.total_plays || 0) - Number(a.total_plays || 0)) ||
               (Number(b.total_listen_sec || 0) - Number(a.total_listen_sec || 0)) ||
               (Number(b.active_stars || 0) - Number(a.active_stars || 0));
      }
      if (state.hotlistFilter === "starred") {
        return (Number(b.active_stars || 0) - Number(a.active_stars || 0)) ||
               (Number(b.total_plays || 0) - Number(a.total_plays || 0));
      }
      if (state.hotlistFilter === "downloaded") {
        return (Number(b.total_downloads || 0) - Number(a.total_downloads || 0)) ||
               (Number(b.active_stars || 0) - Number(a.active_stars || 0));
      }
      return hotlistRowScore(b) - hotlistRowScore(a);
    });

    if (tracksCountEl) {
      tracksCountEl.textContent = filteredTracks.length
        ? filteredTracks.length + (filteredTracks.length === 1 ? " track" : " tracks")
        : "";
    }

    if (!filteredTracks.length) {
      var emptyTrackP = document.createElement("p");
      emptyTrackP.className = "empty-hint";
      emptyTrackP.textContent = state.hotlistFilter === "played"
        ? "No qualified plays (10s+) recorded yet."
        : state.hotlistFilter === "starred"
          ? "No starred tracks yet — stars appear here as visitors tap ★ on Music Map."
          : state.hotlistFilter === "downloaded"
            ? "No track downloads recorded yet."
            : "No played, starred, or downloaded tracks yet — events appear live here.";
      tracksEl.appendChild(emptyTrackP);
    } else {
      var maxScore = Math.max.apply(null, filteredTracks.map(hotlistRowScore).concat([1]));

      filteredTracks.slice(0, 10).forEach(function (t, idx) {
        var row = document.createElement("a");
        row.className = "hotlist-track-row";
        row.href = t.url || ("https://musicmap.btribble.com/?track=" + encodeURIComponent(t.track_id));
        row.target = "_blank";
        row.rel = "noopener noreferrer";

        var topLine = document.createElement("div");
        topLine.className = "hotlist-track-top";

        var infoWrap = document.createElement("div");
        infoWrap.className = "hotlist-track-info";

        var rankBadge = document.createElement("span");
        rankBadge.className = "hotlist-rank";
        rankBadge.textContent = String(idx + 1);

        var titlesCol = document.createElement("div");
        titlesCol.className = "hotlist-track-titles";

        var nameLine = document.createElement("div");
        nameLine.className = "hotlist-track-name-line";
        var nameSpan = document.createElement("span");
        nameSpan.className = "hotlist-track-name";
        nameSpan.textContent = t.track_title || t.track_id;
        var openIc = document.createElement("span");
        openIc.className = "material-symbols-outlined hotlist-track-open-icon";
        openIc.setAttribute("aria-hidden", "true");
        openIc.textContent = "open_in_new";
        nameLine.appendChild(nameSpan);
        nameLine.appendChild(openIc);

        var eraSub = document.createElement("div");
        eraSub.className = "hotlist-track-era";
        var subParts = [];
        if (t.era) subParts.push(t.era);
        if (Number(t.total_plays || 0) > 0) {
          var playBreak = Number(t.manual_plays || 0) + " manual";
          if (Number(t.autoplay_plays || 0) > 0) {
            playBreak += " · " + Number(t.autoplay_plays || 0) + " auto";
          }
          if (Number(t.total_listen_sec || 0) > 0) {
            playBreak += " · " + formatListenDuration(t.total_listen_sec);
          }
          subParts.push(playBreak);
        }
        if (t.mp3_downloads > 0 || t.flac_downloads > 0) {
          var fmtParts = [];
          if (t.mp3_downloads > 0) fmtParts.push(t.mp3_downloads + " MP3");
          if (t.flac_downloads > 0) fmtParts.push(t.flac_downloads + " FLAC");
          subParts.push(fmtParts.join(" · "));
        }
        eraSub.textContent = subParts.join(" · ") || t.track_id;

        titlesCol.appendChild(nameLine);
        titlesCol.appendChild(eraSub);
        infoWrap.appendChild(rankBadge);
        infoWrap.appendChild(titlesCol);

        var pills = document.createElement("div");
        pills.className = "hotlist-metric-pills";
        if (Number(t.total_plays || 0) > 0) {
          pills.appendChild(createMetricPill(
            "badge-play",
            "play_arrow",
            String(t.total_plays),
            t.total_plays + (t.total_plays === 1 ? " qualified play" : " qualified plays") +
              " (" + Number(t.manual_plays || 0) + " manual, " + Number(t.autoplay_plays || 0) + " auto-play)"
          ));
        }
        if (Number(t.active_stars || 0) > 0) {
          pills.appendChild(createMetricPill(
            "badge-star",
            "star",
            String(t.active_stars),
            t.active_stars + (t.active_stars === 1 ? " active star" : " active stars")
          ));
        }
        if (Number(t.total_downloads || 0) > 0) {
          pills.appendChild(createMetricPill(
            "badge-download",
            "download",
            String(t.total_downloads),
            t.total_downloads + (t.total_downloads === 1 ? " download" : " downloads")
          ));
        }
        if (Number(t.total_requests || 0) > 0) {
          pills.appendChild(createMetricPill(
            "badge-request",
            "mail",
            String(t.total_requests),
            t.total_requests + (t.total_requests === 1 ? " track request" : " track requests")
          ));
        }

        topLine.appendChild(infoWrap);
        topLine.appendChild(pills);

        var scoreVal = hotlistRowScore(t);

        var barTrack = document.createElement("div");
        barTrack.className = "share-track";
        var barFill = document.createElement("div");
        barFill.className = "share-fill";
        barFill.style.width = Math.max(4, Math.min(100, (scoreVal / maxScore) * 100)).toFixed(1) + "%";
        barTrack.appendChild(barFill);

        row.appendChild(topLine);
        row.appendChild(barTrack);
        tracksEl.appendChild(row);
      });
    }

    var rawRecent = Array.isArray(payload.recent_events) ? payload.recent_events : [];
    var filteredRecent = rawRecent.filter(function (ev) {
      if (state.hotlistFilter === "played") return ev.event_type === "play";
      if (state.hotlistFilter === "starred") return ev.event_type === "star";
      if (state.hotlistFilter === "downloaded") return ev.event_type === "download";
      return true;
    });

    if (recentCountEl) {
      recentCountEl.textContent = filteredRecent.length
        ? filteredRecent.length + " recent"
        : "";
    }

    if (!filteredRecent.length) {
      var noRec = document.createElement("p");
      noRec.className = "empty-hint";
      noRec.textContent = "No recent events in this filter.";
      recentEl.appendChild(noRec);
    } else {
      filteredRecent.slice(0, 8).forEach(function (ev) {
        var erow = document.createElement("a");
        erow.className = "hotlist-event-row";
        erow.href = ev.url || ("https://musicmap.btribble.com/?track=" + encodeURIComponent(ev.track_id));
        erow.target = "_blank";
        erow.rel = "noopener noreferrer";

        var left = document.createElement("div");
        left.className = "hotlist-event-left";

        var iconWrap = document.createElement("span");
        var kindCls = ev.event_type === "play"
          ? "hotlist-event-icon--play"
          : ev.event_type === "star"
            ? "hotlist-event-icon--star"
            : ev.event_type === "download"
              ? "hotlist-event-icon--download"
              : "hotlist-event-icon--request";
        iconWrap.className = "hotlist-event-icon " + kindCls;
        var icEl = document.createElement("span");
        icEl.className = "material-symbols-outlined";
        icEl.setAttribute("aria-hidden", "true");
        icEl.textContent = ev.event_type === "play"
          ? "play_arrow"
          : ev.event_type === "star"
            ? "star"
            : ev.event_type === "download"
              ? "download"
              : "mail";
        iconWrap.appendChild(icEl);

        var metaCol = document.createElement("div");
        metaCol.className = "hotlist-event-meta";

        var evTitle = document.createElement("div");
        evTitle.className = "hotlist-event-title";
        evTitle.textContent = ev.track_title || ev.track_id;

        var evSub = document.createElement("div");
        evSub.className = "hotlist-event-sub";
        var actionWord = "";
        if (ev.event_type === "play") {
          actionWord = ev.source === "autoplay" ? "Auto-played" : "Played";
          if (Number(ev.listened_sec || 0) > 0) {
            actionWord += " (" + formatListenDuration(ev.listened_sec) + ")";
          }
        } else if (ev.event_type === "star") {
          actionWord = "Starred";
        } else if (ev.event_type === "download") {
          actionWord = "Downloaded " + (ev.format_label || ev.format || "audio");
        } else {
          actionWord = "Requested track";
        }
        var detailBits = [actionWord];
        if (ev.era) detailBits.push(ev.era);
        if (ev.country) detailBits.push(ev.country);
        evSub.textContent = detailBits.join(" · ");

        metaCol.appendChild(evTitle);
        metaCol.appendChild(evSub);
        left.appendChild(iconWrap);
        left.appendChild(metaCol);

        var timeSpan = document.createElement("span");
        timeSpan.className = "hotlist-event-time";
        timeSpan.textContent = formatHotlistEventTime(ev.created_at);
        if (ev.created_at) timeSpan.title = ev.created_at;

        erow.appendChild(left);
        erow.appendChild(timeSpan);
        recentEl.appendChild(erow);
      });
    }
  }

  function fetchHotlistDataset(reqAudience, reqRange, forceRefresh) {
    var cacheKey = reqAudience + ":" + reqRange;
    if (!forceRefresh && viewCache.hotlist[cacheKey]) {
      return Promise.resolve(viewCache.hotlist[cacheKey].data);
    }
    if (!forceRefresh && inFlightFetches.hotlist[cacheKey]) {
      return inFlightFetches.hotlist[cacheKey];
    }
    var reqEpoch = cacheEpoch;
    var apiBase = getMusicMapApiBase();
    var p = (async function () {
      try {
        var freshParam = forceRefresh ? "&fresh=1" : "";
        var resp = await fetch(
          apiBase +
            "/api/hotlist?range=" +
            encodeURIComponent(reqRange) +
            "&audience=" +
            encodeURIComponent(reqAudience) +
            freshParam,
          {
            method: "GET",
            mode: "cors",
            credentials: "omit",
            cache: forceRefresh ? "no-store" : "default"
          }
        );
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        var json = await resp.json();
        if (json && json.ok) {
          if (reqEpoch === cacheEpoch) {
            viewCache.hotlist[cacheKey] = { data: json, fetchedAt: new Date() };
          }
          return json;
        }
        throw new Error("Invalid hotlist payload");
      } catch (_) {
        if (reqAudience === "visitors") {
          try {
            var snap = await fetchDecryptedSnapshot(Boolean(forceRefresh));
            if (snap && snap.musicMapHotlist) {
              if (reqEpoch === cacheEpoch) {
                viewCache.hotlist[cacheKey] = { data: snap.musicMapHotlist, fetchedAt: new Date() };
              }
              return snap.musicMapHotlist;
            }
          } catch (_snapErr) {}
        }
        var emptyHotlist = {
          summary: { total_plays: 0, active_stars: 0, total_downloads: 0, total_requests: 0 },
          top_tracks: [],
          recent_events: []
        };
        if (reqEpoch === cacheEpoch) {
          viewCache.hotlist[cacheKey] = { data: emptyHotlist, fetchedAt: new Date() };
        }
        return emptyHotlist;
      }
    })();

    if (!forceRefresh) {
      inFlightFetches.hotlist[cacheKey] = p;
    }
    p.finally(function () {
      if (inFlightFetches.hotlist[cacheKey] === p) {
        delete inFlightFetches.hotlist[cacheKey];
      }
    });
    return p;
  }

  function loadMusicMapHotlist(expectedSeq, forceRefresh) {
    if (!syncMusicMapCardsVisibility()) return Promise.resolve();
    var reqAudience = state.audience;
    var reqRange = state.range;
    var cacheKey = reqAudience + ":" + reqRange;
    var popPromise = loadMusicMapPopular(expectedSeq, forceRefresh);

    if (!forceRefresh && viewCache.hotlist[cacheKey]) {
      renderMusicMapHotlist(viewCache.hotlist[cacheKey].data);
      return popPromise;
    }

    setHotlistLoading();
    if (reqAudience === "owner") {
      setKpisLoading();
    }
    var hotPromise = fetchHotlistDataset(reqAudience, reqRange, forceRefresh).then(function (data) {
      if (expectedSeq !== state.loadSeq || reqAudience !== state.audience || reqRange !== state.range) return;
      renderMusicMapHotlist(data);
    });
    return Promise.all([popPromise, hotPromise]);
  }

  // --------------------------------------------------------------------------
  // Sangha Looper — Early Access Waitlist (Cloudflare D1 + Owner-Gated PII)
  // --------------------------------------------------------------------------
  var SANGHA_PLATFORM_META = [
    { key: "macos", label: "macOS", icon: "laptop_mac" },
    { key: "windows", label: "Windows", icon: "desktop_windows" },
    { key: "ios", label: "iOS", icon: "phone_iphone" },
    { key: "android", label: "Android", icon: "phone_android" },
    { key: "unspecified", label: "Not specified", icon: "more_horiz" }
  ];
  var copyBccTimer = null;

  async function deriveOwnerWaitlistBearer() {
    if (!session || !session.token || !window.crypto || !window.crypto.subtle) {
      return "";
    }
    var cleanTok = String(session.token).trim();
    if (ownerBearerCache.token === cleanTok && ownerBearerCache.bearer) {
      return ownerBearerCache.bearer;
    }
    var rawBytes = new TextEncoder().encode("bt-stats-owner-waitlist-v1:" + cleanTok);
    var digest = await window.crypto.subtle.digest("SHA-256", rawBytes);
    var arr = Array.from(new Uint8Array(digest));
    var hex = arr.map(function (b) { return b.toString(16).padStart(2, "0"); }).join("");
    ownerBearerCache = { token: cleanTok, bearer: hex };
    return hex;
  }

  function formatSanghaPlatformLabel(key) {
    var k = String(key || "").toLowerCase();
    for (var i = 0; i < SANGHA_PLATFORM_META.length; i++) {
      if (SANGHA_PLATFORM_META[i].key === k) return SANGHA_PLATFORM_META[i].label;
    }
    return "Not specified";
  }

  function getFilteredSanghaSignups(payload) {
    var list = (payload && Array.isArray(payload.signups)) ? payload.signups : [];
    if (state.sanghaScope === "window") {
      return list.filter(function (s) { return s && s.in_window !== false; });
    }
    return list;
  }

  function formatWaitlistConversion(signups, clicks, apiRate) {
    var s = Math.max(0, Number(signups || 0));
    var c = Math.max(0, Number(clicks || 0));
    if (!Number.isFinite(c) || c <= 0) {
      return {
        text: "—",
        muted: true,
        subText: "No clicks yet",
        title: ""
      };
    }
    var rate =
      typeof apiRate === "number" && Number.isFinite(apiRate)
        ? apiRate
        : Math.round((s / c) * 1000) / 10;
    var formatted =
      Math.abs(rate - Math.round(rate)) < 0.05
        ? Math.round(rate) + "%"
        : rate.toFixed(1) + "%";
    var title =
      s > c
        ? s.toLocaleString() + " signups ÷ " + c.toLocaleString() + " tracked clicks (includes signups before click tracking or direct form visits)"
        : s.toLocaleString() + " signups ÷ " + c.toLocaleString() + " button clicks";
    return {
      text: formatted,
      muted: false,
      subText: s.toLocaleString() + " of " + c.toLocaleString(),
      title: title
    };
  }

  function clearSanghaWaitlistDom() {
    var totalEl = document.getElementById("sangha-kpi-total");
    var winEl = document.getElementById("sangha-kpi-window");
    var clicksEl = document.getElementById("sangha-kpi-clicks");
    var clicksSubEl = document.getElementById("sangha-kpi-clicks-sub");
    var convEl = document.getElementById("sangha-kpi-conv");
    var convSubEl = document.getElementById("sangha-kpi-conv-sub");
    var sumEl = document.getElementById("sangha-waitlist-summary");
    var countEl = document.getElementById("sangha-subscribers-count");
    var platEl = document.getElementById("sangha-platform-list");
    var listEl = document.getElementById("sangha-subscribers-list");
    var copyBtn = document.getElementById("sangha-copy-bcc-btn");
    var csvBtn = document.getElementById("sangha-export-csv-btn");
    if (totalEl) totalEl.textContent = "0";
    if (winEl) winEl.textContent = "0";
    if (clicksEl) clicksEl.textContent = "0";
    if (clicksSubEl) clicksSubEl.textContent = "";
    if (convEl) {
      convEl.textContent = "—";
      convEl.classList.add("is-muted");
      convEl.removeAttribute("title");
    }
    if (convSubEl) convSubEl.textContent = "";
    if (sumEl) sumEl.textContent = "";
    if (countEl) countEl.textContent = "";
    if (platEl) {
      while (platEl.firstChild) platEl.removeChild(platEl.firstChild);
    }
    if (listEl) {
      while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
    }
    if (copyBtn) copyBtn.disabled = true;
    if (csvBtn) csvBtn.disabled = true;
  }

  function setSanghaWaitlistLoading() {
    var listEl = document.getElementById("sangha-subscribers-list");
    if (!listEl) return;
    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
    var p = document.createElement("p");
    p.className = "empty-hint";
    p.textContent = "Loading waitlist…";
    listEl.appendChild(p);
  }

  function renderSanghaWaitlist(payload) {
    state.lastSanghaWaitlist = payload;
    syncSanghaScopeButtons();

    var winInfo = computeRangeWindow(state.range);
    var total = Math.max(0, Number((payload && payload.total) || 0));
    var winCount = Math.max(0, Number((payload && payload.window_count) || 0));
    var clicksTotal = Math.max(0, Number((payload && payload.clicks_total) || 0));
    var clicksWin = Math.max(0, Number((payload && payload.clicks_window) || 0));
    var isWindowScope = state.sanghaScope === "window";
    var shortRange = state.range === "today" ? "Today" : state.range;
    var activeClicks = isWindowScope ? clicksWin : clicksTotal;
    var activeSignupsForConv = isWindowScope ? winCount : total;
    var activeApiRate = isWindowScope
      ? (payload && payload.window_conversion_rate)
      : (payload && payload.conversion_rate);
    var conv = formatWaitlistConversion(activeSignupsForConv, activeClicks, activeApiRate);

    var totalLabelEl = document.getElementById("sangha-kpi-total-label");
    var totalEl = document.getElementById("sangha-kpi-total");
    var winLabelEl = document.getElementById("sangha-kpi-window-label");
    var winEl = document.getElementById("sangha-kpi-window");
    var clicksLabelEl = document.getElementById("sangha-kpi-clicks-label");
    var clicksEl = document.getElementById("sangha-kpi-clicks");
    var clicksSubEl = document.getElementById("sangha-kpi-clicks-sub");
    var convLabelEl = document.getElementById("sangha-kpi-conv-label");
    var convEl = document.getElementById("sangha-kpi-conv");
    var convSubEl = document.getElementById("sangha-kpi-conv-sub");
    var sumEl = document.getElementById("sangha-waitlist-summary");
    var platScopeEl = document.getElementById("sangha-platform-scope-label");
    var platListEl = document.getElementById("sangha-platform-list");
    var subHeadingEl = document.getElementById("sangha-subscribers-heading");
    var subCountEl = document.getElementById("sangha-subscribers-count");
    var subListEl = document.getElementById("sangha-subscribers-list");
    var copyBtn = document.getElementById("sangha-copy-bcc-btn");
    var csvBtn = document.getElementById("sangha-export-csv-btn");

    if (totalLabelEl) {
      totalLabelEl.textContent = state.audience === "owner" ? "Owner tests" : "Total signups";
    }
    if (totalEl) totalEl.textContent = total.toLocaleString();
    if (winLabelEl) winLabelEl.textContent = winInfo.label;
    if (winEl) winEl.textContent = winCount.toLocaleString();
    if (clicksLabelEl) {
      clicksLabelEl.textContent = isWindowScope && state.range !== "all"
        ? "Waitlist clicks (" + shortRange + ")"
        : "Waitlist clicks";
    }
    if (clicksEl) clicksEl.textContent = activeClicks.toLocaleString();
    if (clicksSubEl) {
      if (state.range === "all") {
        clicksSubEl.textContent = "";
      } else if (isWindowScope) {
        clicksSubEl.textContent = clicksTotal.toLocaleString() + " all time";
      } else {
        clicksSubEl.textContent = clicksWin.toLocaleString() + " in " + winInfo.label.toLowerCase();
      }
    }
    if (convLabelEl) {
      convLabelEl.textContent = isWindowScope && state.range !== "all"
        ? "Conversion (" + shortRange + ")"
        : "Conversion rate";
    }
    if (convEl) {
      convEl.textContent = conv.text;
      convEl.classList.toggle("is-muted", conv.muted);
      if (conv.title) convEl.setAttribute("title", conv.title);
      else convEl.removeAttribute("title");
    }
    if (convSubEl) convSubEl.textContent = conv.subText;
    if (sumEl) {
      var clicksSummary =
        activeClicks.toLocaleString() +
        (activeClicks === 1 ? " click" : " clicks") +
        (conv.muted ? "" : " (" + conv.text + ")");
      sumEl.textContent =
        total.toLocaleString() +
        (total === 1 ? " signup" : " signups") +
        " · +" +
        winCount.toLocaleString() +
        " in " +
        winInfo.label.toLowerCase() +
        " · " +
        clicksSummary;
    }
    if (platScopeEl) {
      platScopeEl.textContent = isWindowScope ? winInfo.label : "All time";
    }

    var platCounts = isWindowScope
      ? ((payload && payload.window_by_platform) || (payload && payload.by_platform) || {})
      : ((payload && payload.by_platform) || {});
    var platDenominator = isWindowScope ? winCount : total;
    var platItems = SANGHA_PLATFORM_META
      .map(function (m) {
        return { label: m.label, icon: m.icon, count: Math.max(0, Number(platCounts[m.key] || 0)) };
      })
      .filter(function (x) { return x.count > 0; })
      .sort(function (a, b) { return b.count - a.count; });

    if (platListEl) {
      renderBreakdownRows(
        platListEl,
        platItems,
        platDenominator,
        isWindowScope
          ? "No platform selections in " + winInfo.label.toLowerCase() + "."
          : "No platform selections recorded yet."
      );
    }

    var platClicksScopeEl = document.getElementById("sangha-platform-clicks-scope-label");
    var platClicksListEl = document.getElementById("sangha-platform-clicks-list");
    if (platClicksScopeEl) {
      platClicksScopeEl.textContent = isWindowScope ? winInfo.label : "All time";
    }
    var platClickCounts = isWindowScope
      ? ((payload && payload.window_platform_clicks) || (payload && payload.platform_clicks) || {})
      : ((payload && payload.platform_clicks) || {});
    var platClickItems = SANGHA_PLATFORM_META
      .filter(function (m) { return m.key !== "unspecified"; })
      .map(function (m) {
        return { label: m.label, icon: m.icon, count: Math.max(0, Number(platClickCounts[m.key] || 0)) };
      })
      .filter(function (x) { return x.count > 0; })
      .sort(function (a, b) { return b.count - a.count; });
    var platClickTotal = platClickCounts.total != null
      ? Math.max(0, Number(platClickCounts.total || 0))
      : platClickItems.reduce(function (acc, x) { return acc + x.count; }, 0);
    if (platClicksListEl) {
      renderBreakdownRows(
        platClicksListEl,
        platClickItems,
        platClickTotal,
        isWindowScope
          ? "No platform clicks in " + winInfo.label.toLowerCase() + "."
          : "No platform clicks recorded yet."
      );
    }

    var activeSignups = getFilteredSanghaSignups(payload);
    var isAuthed = Boolean(payload && payload.authenticated && session);

    if (subHeadingEl) {
      subHeadingEl.textContent = isWindowScope
        ? ("Subscribers (" + winInfo.label.toLowerCase() + ")")
        : "Subscribers (all time)";
    }
    if (subCountEl) {
      subCountEl.textContent = isAuthed
        ? (activeSignups.length.toLocaleString() + (activeSignups.length === 1 ? " email" : " emails"))
        : "Owner sign-in required";
    }

    if (copyBtn) copyBtn.disabled = !isAuthed || activeSignups.length === 0;
    if (csvBtn) csvBtn.disabled = !isAuthed || activeSignups.length === 0;

    if (!subListEl) return;
    while (subListEl.firstChild) subListEl.removeChild(subListEl.firstChild);

    if (!isAuthed) {
      var lockHint = document.createElement("p");
      lockHint.className = "empty-hint";
      lockHint.textContent = "Sign in as Owner to view subscriber emails and export the waitlist.";
      subListEl.appendChild(lockHint);
      return;
    }

    if (activeSignups.length === 0) {
      var emptyP = document.createElement("p");
      emptyP.className = "empty-hint";
      emptyP.textContent = state.audience === "owner"
        ? "No owner test signups in this view."
        : (isWindowScope
            ? "No visitor early-access signups in " + winInfo.label.toLowerCase() + "."
            : "No visitor early-access signups yet.");
      subListEl.appendChild(emptyP);
      return;
    }

    activeSignups.forEach(function (item) {
      var row = document.createElement("div");
      row.className = "sangha-subscriber-row";

      var left = document.createElement("div");
      left.className = "sangha-sub-left";

      var iconWrap = document.createElement("span");
      iconWrap.className = "sangha-sub-icon";
      var iconSpan = document.createElement("span");
      iconSpan.className = "material-symbols-outlined";
      iconSpan.setAttribute("aria-hidden", "true");
      iconSpan.textContent = "mail";
      iconWrap.appendChild(iconSpan);

      var meta = document.createElement("div");
      meta.className = "sangha-sub-meta";

      var emailStr = String((item && item.email) || "").trim();
      var emailLink = document.createElement("a");
      emailLink.className = "sangha-sub-email";
      emailLink.href =
        "mailto:" +
        encodeURIComponent(emailStr) +
        "?subject=" +
        encodeURIComponent("Sangha Looper — Early Access");
      emailLink.textContent = emailStr;

      var detail = document.createElement("div");
      detail.className = "sangha-sub-detail";
      var detailParts = [];
      if (item && item.country) detailParts.push(String(item.country));
      if (item && item.created_at) detailParts.push(formatHotlistEventTime(item.created_at));
      detail.textContent = detailParts.join(" · ") || "Sangha Looper";

      meta.appendChild(emailLink);
      meta.appendChild(detail);
      left.appendChild(iconWrap);
      left.appendChild(meta);

      var right = document.createElement("div");
      right.className = "sangha-sub-right";

      var pill = document.createElement("span");
      var hasPlat = Boolean(item && item.platform);
      pill.className = hasPlat ? "sangha-platform-pill" : "sangha-platform-pill is-unspecified";
      pill.textContent = hasPlat ? formatSanghaPlatformLabel(item.platform) : "No platform chosen";
      right.appendChild(pill);

      row.appendChild(left);
      row.appendChild(right);
      subListEl.appendChild(row);
    });
  }

  function fetchWaitlistDataset(reqAudience, reqRange, forceRefresh) {
    if (!session) return Promise.resolve(null);
    var cacheKey = reqAudience + ":" + reqRange;
    if (!forceRefresh && viewCache.waitlist[cacheKey]) {
      return Promise.resolve(viewCache.waitlist[cacheKey].data);
    }
    if (!forceRefresh && inFlightFetches.waitlist[cacheKey]) {
      return inFlightFetches.waitlist[cacheKey];
    }
    var reqEpoch = cacheEpoch;
    var apiBase = getMusicMapApiBase();
    var p = (async function () {
      try {
        var bearer = await deriveOwnerWaitlistBearer();
        var headers = {};
        if (bearer) {
          headers.Authorization = "Bearer " + bearer;
        }
        var freshParam = forceRefresh ? "&fresh=1" : "";
        var resp = await fetch(
          apiBase +
            "/api/sangha-waitlist?range=" +
            encodeURIComponent(reqRange) +
            "&audience=" +
            encodeURIComponent(reqAudience) +
            freshParam,
          {
            method: "GET",
            mode: "cors",
            credentials: "omit",
            cache: forceRefresh ? "no-store" : "default",
            headers: headers
          }
        );
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        var json = await resp.json();
        if (json && json.ok) {
          if (reqEpoch === cacheEpoch) {
            viewCache.waitlist[cacheKey] = { data: json, fetchedAt: new Date() };
          }
          return json;
        }
        throw new Error("Invalid waitlist payload");
      } catch (_) {
        try {
          var snap = await fetchDecryptedSnapshot(Boolean(forceRefresh));
          var snapWl = reqAudience === "owner" ? (snap && snap.sanghaWaitlistOwner) : (snap && snap.sanghaWaitlist);
          if (snapWl && typeof snapWl === "object") {
            var snapAuth = Boolean(snapWl.authenticated && session);
            var sinceMs = Date.now() - (reqRange === "today" ? 86400000 : reqRange === "30d" ? 30 * 86400000 : reqRange === "90d" ? 90 * 86400000 : 7 * 86400000);
            var sinceIso = new Date(sinceMs).toISOString().replace(/\.\d{3}Z$/, "Z");
            var rawSignups = snapAuth && Array.isArray(snapWl.signups) ? snapWl.signups : [];
            var mappedSignups = rawSignups.map(function (s) {
              return Object.assign({}, s, {
                in_window: String((s && s.created_at) || "") >= sinceIso
              });
            });
            var winByPlat = { macos: 0, windows: 0, ios: 0, android: 0, unspecified: 0 };
            var winCnt = 0;
            if (snapAuth) {
              mappedSignups.forEach(function (s) {
                if (!s.in_window) return;
                winCnt++;
                var pk = String((s && s.platform) || "").toLowerCase();
                if (Object.prototype.hasOwnProperty.call(winByPlat, pk) && pk !== "unspecified") {
                  winByPlat[pk]++;
                } else {
                  winByPlat.unspecified++;
                }
              });
            } else {
              var rangeEntry = snapWl.by_range && snapWl.by_range[reqRange];
              winCnt = rangeEntry && rangeEntry.window_count != null
                ? Number(rangeEntry.window_count)
                : Number(snapWl.window_count != null ? snapWl.window_count : (snapWl.total || 0));
              winByPlat = (rangeEntry && rangeEntry.window_by_platform) || snapWl.window_by_platform || snapWl.by_platform || {};
            }
            var snapRangeEntry = snapWl.by_range && snapWl.by_range[reqRange];
            var snapClicksTotal = Math.max(0, Number(snapWl.clicks_total || 0));
            var snapClicksWin = Math.max(
              0,
              Number(
                reqRange === "all"
                  ? snapClicksTotal
                  : (snapRangeEntry && snapRangeEntry.clicks_window != null
                      ? snapRangeEntry.clicks_window
                      : (snapWl.clicks_window != null ? snapWl.clicks_window : 0))
              )
            );
            var snapTotalNum = Number(snapWl.total != null ? snapWl.total : mappedSignups.length);
            var snapBuilt = {
              ok: true,
              authenticated: snapAuth,
              audience: reqAudience,
              range: reqRange,
              total: snapTotalNum,
              window_count: winCnt,
              clicks_total: snapClicksTotal,
              clicks_window: snapClicksWin,
              conversion_rate: snapClicksTotal > 0 ? Math.round((snapTotalNum / snapClicksTotal) * 1000) / 10 : null,
              window_conversion_rate: snapClicksWin > 0 ? Math.round((winCnt / snapClicksWin) * 1000) / 10 : null,
              by_platform: snapWl.by_platform || {},
              window_by_platform: winByPlat,
              signups: mappedSignups
            };
            if (reqEpoch === cacheEpoch) {
              viewCache.waitlist[cacheKey] = { data: snapBuilt, fetchedAt: new Date() };
            }
            return snapBuilt;
          }
        } catch (_snapErr) {}
        var emptyWl = {
          ok: true,
          authenticated: false,
          audience: reqAudience,
          range: reqRange,
          total: 0,
          window_count: 0,
          clicks_total: 0,
          clicks_window: 0,
          conversion_rate: null,
          window_conversion_rate: null,
          by_platform: {},
          window_by_platform: {},
          signups: []
        };
        if (reqEpoch === cacheEpoch) {
          viewCache.waitlist[cacheKey] = { data: emptyWl, fetchedAt: new Date() };
        }
        return emptyWl;
      }
    })();

    if (!forceRefresh) {
      inFlightFetches.waitlist[cacheKey] = p;
    }
    p.finally(function () {
      if (inFlightFetches.waitlist[cacheKey] === p) {
        delete inFlightFetches.waitlist[cacheKey];
      }
    });
    return p;
  }

  function loadSanghaWaitlist(expectedSeq, forceRefresh) {
    if (!syncSanghaWaitlistVisibility()) return Promise.resolve();
    if (!session) {
      clearSanghaWaitlistDom();
      return Promise.resolve();
    }
    var reqAudience = state.audience;
    var reqRange = state.range;
    var cacheKey = reqAudience + ":" + reqRange;
    if (!forceRefresh && viewCache.waitlist[cacheKey]) {
      renderSanghaWaitlist(viewCache.waitlist[cacheKey].data);
      return Promise.resolve();
    }
    setSanghaWaitlistLoading();
    return fetchWaitlistDataset(reqAudience, reqRange, forceRefresh).then(function (data) {
      if (!data || expectedSeq !== state.loadSeq || reqAudience !== state.audience || reqRange !== state.range) {
        return;
      }
      renderSanghaWaitlist(data);
    });
  }

  async function copySanghaBccEmails() {
    if (!session || !state.lastSanghaWaitlist || !state.lastSanghaWaitlist.authenticated) return;
    var rows = getFilteredSanghaSignups(state.lastSanghaWaitlist);
    var seen = Object.create(null);
    var emails = [];
    rows.forEach(function (r) {
      var e = String((r && r.email) || "").trim();
      var norm = e.toLowerCase();
      if (e && !seen[norm]) {
        seen[norm] = true;
        emails.push(e);
      }
    });
    if (emails.length === 0) return;

    var text = emails.join(", ");
    var copiedOk = false;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        copiedOk = true;
      } catch (_) {}
    }
    if (!copiedOk) {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "readonly");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        copiedOk = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch (_) {}
    }

    var btn = document.getElementById("sangha-copy-bcc-btn");
    var icon = document.getElementById("sangha-copy-bcc-icon");
    var lbl = document.getElementById("sangha-copy-bcc-label");
    if (btn && lbl && copiedOk) {
      btn.classList.add("is-copied");
      if (icon) icon.textContent = "check";
      lbl.textContent = "Copied " + emails.length + (emails.length === 1 ? " email" : " emails");
      if (copyBccTimer) clearTimeout(copyBccTimer);
      copyBccTimer = setTimeout(function () {
        btn.classList.remove("is-copied");
        if (icon) icon.textContent = "content_copy";
        lbl.textContent = "Copy BCC emails";
      }, 2200);
    }
  }

  function escapeCsvCell(val) {
    var s = String(val == null ? "" : val).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    if (/^[=+\-@\t\r]/.test(s)) {
      s = "'" + s;
    }
    if (/[",\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function exportSanghaCsv() {
    if (!session || !state.lastSanghaWaitlist || !state.lastSanghaWaitlist.authenticated) return;
    var rows = getFilteredSanghaSignups(state.lastSanghaWaitlist);
    if (rows.length === 0) return;

    var lines = ["email,platform,country,created_at,audience"];
    rows.forEach(function (r) {
      lines.push(
        [
          escapeCsvCell(r.email || ""),
          escapeCsvCell(r.platform ? formatSanghaPlatformLabel(r.platform) : ""),
          escapeCsvCell(r.country || ""),
          escapeCsvCell(r.created_at || ""),
          escapeCsvCell(r.is_owner ? "owner" : "visitor")
        ].join(",")
      );
    });

    var csvText = lines.join("\r\n") + "\r\n";
    var blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "sangha-early-access-waitlist-" + formatLocalYmd(new Date()) + ".csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  // --------------------------------------------------------------------------
  // Groove Explorer — Max for Live Waitlist (Cloudflare D1 + Owner-Gated PII)
  // --------------------------------------------------------------------------
  function getFilteredGeSignups(payload) {
    var list = (payload && Array.isArray(payload.signups)) ? payload.signups : [];
    if (state.geScope === "window") {
      return list.filter(function (s) { return s && s.in_window !== false; });
    }
    return list;
  }

  function clearGeWaitlistDom() {
    var totalEl = document.getElementById("ge-kpi-total");
    var winEl = document.getElementById("ge-kpi-window");
    var clicksEl = document.getElementById("ge-kpi-clicks");
    var clicksSubEl = document.getElementById("ge-kpi-clicks-sub");
    var convEl = document.getElementById("ge-kpi-conv");
    var convSubEl = document.getElementById("ge-kpi-conv-sub");
    var sumEl = document.getElementById("ge-waitlist-summary");
    var countEl = document.getElementById("ge-subscribers-count");
    var listEl = document.getElementById("ge-subscribers-list");
    var copyBtn = document.getElementById("ge-copy-bcc-btn");
    var csvBtn = document.getElementById("ge-export-csv-btn");
    if (totalEl) totalEl.textContent = "0";
    if (winEl) winEl.textContent = "0";
    if (clicksEl) clicksEl.textContent = "0";
    if (clicksSubEl) clicksSubEl.textContent = "";
    if (convEl) {
      convEl.textContent = "—";
      convEl.classList.add("is-muted");
      convEl.removeAttribute("title");
    }
    if (convSubEl) convSubEl.textContent = "";
    if (sumEl) sumEl.textContent = "";
    if (countEl) countEl.textContent = "";
    if (listEl) {
      while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
    }
    if (copyBtn) copyBtn.disabled = true;
    if (csvBtn) csvBtn.disabled = true;
  }

  function setGeWaitlistLoading() {
    var listEl = document.getElementById("ge-subscribers-list");
    if (!listEl) return;
    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
    var p = document.createElement("p");
    p.className = "empty-hint";
    p.textContent = "Loading waitlist…";
    listEl.appendChild(p);
  }

  function renderGeWaitlist(payload) {
    state.lastGeWaitlist = payload;
    syncGeScopeButtons();

    var winInfo = computeRangeWindow(state.range);
    var total = Math.max(0, Number((payload && payload.total) || 0));
    var winCount = Math.max(0, Number((payload && payload.window_count) || 0));
    var clicksTotal = Math.max(0, Number((payload && payload.clicks_total) || 0));
    var clicksWin = Math.max(0, Number((payload && payload.clicks_window) || 0));
    var isWindowScope = state.geScope === "window";
    var shortRange = state.range === "today" ? "Today" : state.range;
    var activeClicks = isWindowScope ? clicksWin : clicksTotal;
    var activeSignupsForConv = isWindowScope ? winCount : total;
    var activeApiRate = isWindowScope
      ? (payload && payload.window_conversion_rate)
      : (payload && payload.conversion_rate);
    var conv = formatWaitlistConversion(activeSignupsForConv, activeClicks, activeApiRate);

    var totalLabelEl = document.getElementById("ge-kpi-total-label");
    var totalEl = document.getElementById("ge-kpi-total");
    var winLabelEl = document.getElementById("ge-kpi-window-label");
    var winEl = document.getElementById("ge-kpi-window");
    var clicksLabelEl = document.getElementById("ge-kpi-clicks-label");
    var clicksEl = document.getElementById("ge-kpi-clicks");
    var clicksSubEl = document.getElementById("ge-kpi-clicks-sub");
    var convLabelEl = document.getElementById("ge-kpi-conv-label");
    var convEl = document.getElementById("ge-kpi-conv");
    var convSubEl = document.getElementById("ge-kpi-conv-sub");
    var sumEl = document.getElementById("ge-waitlist-summary");
    var subHeadingEl = document.getElementById("ge-subscribers-heading");
    var subCountEl = document.getElementById("ge-subscribers-count");
    var subListEl = document.getElementById("ge-subscribers-list");
    var copyBtn = document.getElementById("ge-copy-bcc-btn");
    var csvBtn = document.getElementById("ge-export-csv-btn");

    if (totalLabelEl) {
      totalLabelEl.textContent = state.audience === "owner" ? "Owner tests" : "Total signups";
    }
    if (totalEl) totalEl.textContent = total.toLocaleString();
    if (winLabelEl) winLabelEl.textContent = winInfo.label;
    if (winEl) winEl.textContent = winCount.toLocaleString();
    if (clicksLabelEl) {
      clicksLabelEl.textContent = isWindowScope && state.range !== "all"
        ? "Ableton clicks (" + shortRange + ")"
        : "Ableton clicks";
    }
    if (clicksEl) clicksEl.textContent = activeClicks.toLocaleString();
    if (clicksSubEl) {
      if (state.range === "all") {
        clicksSubEl.textContent = "";
      } else if (isWindowScope) {
        clicksSubEl.textContent = clicksTotal.toLocaleString() + " all time";
      } else {
        clicksSubEl.textContent = clicksWin.toLocaleString() + " in " + winInfo.label.toLowerCase();
      }
    }
    if (convLabelEl) {
      convLabelEl.textContent = isWindowScope && state.range !== "all"
        ? "Conversion (" + shortRange + ")"
        : "Conversion rate";
    }
    if (convEl) {
      convEl.textContent = conv.text;
      convEl.classList.toggle("is-muted", conv.muted);
      if (conv.title) convEl.setAttribute("title", conv.title);
      else convEl.removeAttribute("title");
    }
    if (convSubEl) convSubEl.textContent = conv.subText;
    if (sumEl) {
      var clicksSummary =
        activeClicks.toLocaleString() +
        (activeClicks === 1 ? " click" : " clicks") +
        (conv.muted ? "" : " (" + conv.text + ")");
      sumEl.textContent =
        total.toLocaleString() +
        (total === 1 ? " signup" : " signups") +
        " · +" +
        winCount.toLocaleString() +
        " in " +
        winInfo.label.toLowerCase() +
        " · " +
        clicksSummary;
    }

    var activeSignups = getFilteredGeSignups(payload);
    var isAuthed = Boolean(payload && payload.authenticated && session);

    if (subHeadingEl) {
      subHeadingEl.textContent = isWindowScope
        ? ("Subscribers (" + winInfo.label.toLowerCase() + ")")
        : "Subscribers (all time)";
    }
    if (subCountEl) {
      subCountEl.textContent = isAuthed
        ? (activeSignups.length.toLocaleString() + (activeSignups.length === 1 ? " email" : " emails"))
        : "Owner sign-in required";
    }

    if (copyBtn) copyBtn.disabled = !isAuthed || activeSignups.length === 0;
    if (csvBtn) csvBtn.disabled = !isAuthed || activeSignups.length === 0;

    if (!subListEl) return;
    while (subListEl.firstChild) subListEl.removeChild(subListEl.firstChild);

    if (!isAuthed) {
      var lockHint = document.createElement("p");
      lockHint.className = "empty-hint";
      lockHint.textContent = "Sign in as Owner to view subscriber emails and export the waitlist.";
      subListEl.appendChild(lockHint);
      return;
    }

    if (activeSignups.length === 0) {
      var emptyP = document.createElement("p");
      emptyP.className = "empty-hint";
      emptyP.textContent = state.audience === "owner"
        ? "No owner test signups in this view."
        : (isWindowScope
            ? "No visitor Max for Live signups in " + winInfo.label.toLowerCase() + "."
            : "No visitor Max for Live signups yet.");
      subListEl.appendChild(emptyP);
      return;
    }

    activeSignups.forEach(function (item) {
      var row = document.createElement("div");
      row.className = "sangha-subscriber-row";

      var left = document.createElement("div");
      left.className = "sangha-sub-left";

      var iconWrap = document.createElement("span");
      iconWrap.className = "sangha-sub-icon";
      var iconSpan = document.createElement("span");
      iconSpan.className = "material-symbols-outlined";
      iconSpan.setAttribute("aria-hidden", "true");
      iconSpan.textContent = "mail";
      iconWrap.appendChild(iconSpan);

      var meta = document.createElement("div");
      meta.className = "sangha-sub-meta";

      var emailStr = String((item && item.email) || "").trim();
      var emailLink = document.createElement("a");
      emailLink.className = "sangha-sub-email";
      emailLink.href =
        "mailto:" +
        encodeURIComponent(emailStr) +
        "?subject=" +
        encodeURIComponent("Groove Explorer — Max for Live Plugin");
      emailLink.textContent = emailStr;

      var detail = document.createElement("div");
      detail.className = "sangha-sub-detail";
      var detailParts = [];
      if (item && item.country) detailParts.push(String(item.country));
      if (item && item.created_at) detailParts.push(formatHotlistEventTime(item.created_at));
      detail.textContent = detailParts.join(" · ") || "Groove Explorer";

      meta.appendChild(emailLink);
      meta.appendChild(detail);
      left.appendChild(iconWrap);
      left.appendChild(meta);
      row.appendChild(left);
      subListEl.appendChild(row);
    });
  }

  function fetchGeWaitlistDataset(reqAudience, reqRange, forceRefresh) {
    if (!session) return Promise.resolve(null);
    var cacheKey = reqAudience + ":" + reqRange;
    if (!forceRefresh && viewCache.geWaitlist[cacheKey]) {
      return Promise.resolve(viewCache.geWaitlist[cacheKey].data);
    }
    if (!forceRefresh && inFlightFetches.geWaitlist[cacheKey]) {
      return inFlightFetches.geWaitlist[cacheKey];
    }
    var reqEpoch = cacheEpoch;
    var apiBase = getMusicMapApiBase();
    var p = (async function () {
      try {
        var bearer = await deriveOwnerWaitlistBearer();
        var headers = {};
        if (bearer) headers.Authorization = "Bearer " + bearer;
        var freshParam = forceRefresh ? "&fresh=1" : "";
        var resp = await fetch(
          apiBase +
            "/api/groove-explorer-waitlist?range=" +
            encodeURIComponent(reqRange) +
            "&audience=" +
            encodeURIComponent(reqAudience) +
            freshParam,
          {
            method: "GET",
            mode: "cors",
            credentials: "omit",
            cache: forceRefresh ? "no-store" : "default",
            headers: headers
          }
        );
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        var json = await resp.json();
        if (json && json.ok) {
          if (reqEpoch === cacheEpoch) {
            viewCache.geWaitlist[cacheKey] = { data: json, fetchedAt: new Date() };
          }
          return json;
        }
        throw new Error("Invalid Groove Explorer waitlist payload");
      } catch (_) {
        try {
          var snap = await fetchDecryptedSnapshot(Boolean(forceRefresh));
          var snapWl = reqAudience === "owner" ? (snap && snap.grooveExplorerWaitlistOwner) : (snap && snap.grooveExplorerWaitlist);
          if (snapWl && typeof snapWl === "object") {
            var snapAuth = Boolean(snapWl.authenticated && session);
            var sinceMs = Date.now() - (reqRange === "today" ? 86400000 : reqRange === "30d" ? 30 * 86400000 : reqRange === "90d" ? 90 * 86400000 : 7 * 86400000);
            var sinceIso = new Date(sinceMs).toISOString().replace(/\.\d{3}Z$/, "Z");
            var rawSignups = snapAuth && Array.isArray(snapWl.signups) ? snapWl.signups : [];
            var mappedSignups = rawSignups.map(function (s) {
              return Object.assign({}, s, {
                in_window: String((s && s.created_at) || "") >= sinceIso
              });
            });
            var winCnt = snapAuth
              ? mappedSignups.filter(function (s) { return s.in_window; }).length
              : Number(
                  (snapWl.by_range && snapWl.by_range[reqRange] && snapWl.by_range[reqRange].window_count != null)
                    ? snapWl.by_range[reqRange].window_count
                    : (snapWl.window_count != null ? snapWl.window_count : (snapWl.total || 0))
                );
            var snapRangeEntry = snapWl.by_range && snapWl.by_range[reqRange];
            var snapClicksTotal = Math.max(0, Number(snapWl.clicks_total || 0));
            var snapClicksWin = Math.max(
              0,
              Number(
                reqRange === "all"
                  ? snapClicksTotal
                  : (snapRangeEntry && snapRangeEntry.clicks_window != null
                      ? snapRangeEntry.clicks_window
                      : (snapWl.clicks_window != null ? snapWl.clicks_window : 0))
              )
            );
            var snapTotalNum = Number(snapWl.total != null ? snapWl.total : mappedSignups.length);
            var snapBuilt = {
              ok: true,
              authenticated: snapAuth,
              audience: reqAudience,
              range: reqRange,
              total: snapTotalNum,
              window_count: winCnt,
              clicks_total: snapClicksTotal,
              clicks_window: snapClicksWin,
              conversion_rate: snapClicksTotal > 0 ? Math.round((snapTotalNum / snapClicksTotal) * 1000) / 10 : null,
              window_conversion_rate: snapClicksWin > 0 ? Math.round((winCnt / snapClicksWin) * 1000) / 10 : null,
              signups: mappedSignups
            };
            if (reqEpoch === cacheEpoch) {
              viewCache.geWaitlist[cacheKey] = { data: snapBuilt, fetchedAt: new Date() };
            }
            return snapBuilt;
          }
        } catch (_snapErr) {}
        var emptyWl = {
          ok: true,
          authenticated: false,
          audience: reqAudience,
          range: reqRange,
          total: 0,
          window_count: 0,
          clicks_total: 0,
          clicks_window: 0,
          conversion_rate: null,
          window_conversion_rate: null,
          signups: []
        };
        if (reqEpoch === cacheEpoch) {
          viewCache.geWaitlist[cacheKey] = { data: emptyWl, fetchedAt: new Date() };
        }
        return emptyWl;
      }
    })();

    if (!forceRefresh) {
      inFlightFetches.geWaitlist[cacheKey] = p;
    }
    p.finally(function () {
      if (inFlightFetches.geWaitlist[cacheKey] === p) {
        delete inFlightFetches.geWaitlist[cacheKey];
      }
    });
    return p;
  }

  function loadGeWaitlist(expectedSeq, forceRefresh) {
    if (!syncSanghaWaitlistVisibility()) return Promise.resolve();
    if (!session) {
      clearGeWaitlistDom();
      return Promise.resolve();
    }
    var reqAudience = state.audience;
    var reqRange = state.range;
    var cacheKey = reqAudience + ":" + reqRange;
    if (!forceRefresh && viewCache.geWaitlist[cacheKey]) {
      renderGeWaitlist(viewCache.geWaitlist[cacheKey].data);
      return Promise.resolve();
    }
    setGeWaitlistLoading();
    return fetchGeWaitlistDataset(reqAudience, reqRange, forceRefresh).then(function (data) {
      if (!data || expectedSeq !== state.loadSeq || reqAudience !== state.audience || reqRange !== state.range) {
        return;
      }
      renderGeWaitlist(data);
    });
  }

  async function copyGeBccEmails() {
    if (!session || !state.lastGeWaitlist || !state.lastGeWaitlist.authenticated) return;
    var rows = getFilteredGeSignups(state.lastGeWaitlist);
    var seen = Object.create(null);
    var emails = [];
    rows.forEach(function (r) {
      var e = String((r && r.email) || "").trim();
      if (!e) return;
      var k = e.toLowerCase();
      if (seen[k]) return;
      seen[k] = true;
      emails.push(e);
    });
    if (emails.length === 0) return;

    var text = emails.join(", ");
    var copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch (_) {}
    if (!copied) {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch (_) {}
    }

    var btn = document.getElementById("ge-copy-bcc-btn");
    var icon = document.getElementById("ge-copy-bcc-icon");
    var lbl = document.getElementById("ge-copy-bcc-label");
    if (copied && btn && icon && lbl) {
      icon.textContent = "check";
      lbl.textContent = "Copied " + emails.length + (emails.length === 1 ? " email" : " emails");
      clearTimeout(btn._resetTimer);
      btn._resetTimer = setTimeout(function () {
        icon.textContent = "content_copy";
        lbl.textContent = "Copy BCC emails";
      }, 2200);
    }
  }

  function exportGeCsv() {
    if (!session || !state.lastGeWaitlist || !state.lastGeWaitlist.authenticated) return;
    var rows = getFilteredGeSignups(state.lastGeWaitlist);
    if (rows.length === 0) return;

    var lines = ["email,country,created_at,audience"];
    rows.forEach(function (r) {
      lines.push(
        [
          escapeCsvCell(r.email || ""),
          escapeCsvCell(r.country || ""),
          escapeCsvCell(r.created_at || ""),
          escapeCsvCell(r.is_owner ? "owner" : "visitor")
        ].join(",")
      );
    });

    var csvText = lines.join("\r\n") + "\r\n";
    var blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "groove-explorer-max-for-live-waitlist-" + formatLocalYmd(new Date()) + ".csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function getSignupTopicsList(item) {
    if (item && Array.isArray(item.topics_list) && item.topics_list.length) {
      return item.topics_list;
    }
    var raw = String((item && item.topics) || "gigs");
    return raw.split(",").map(function (t) { return t.trim().toLowerCase(); }).filter(Boolean);
  }

  function formatSignupTopics(item) {
    var list = getSignupTopicsList(item);
    var labels = list.map(function (t) {
      if (t === "apps") return "Music apps";
      if (t === "gigs") return "Gigs";
      if (t === "writing") return "Writing";
      return t;
    });
    if (!labels.length) return "Gigs";
    if (labels.length === 1) return labels[0];
    if (labels.length === 2) return labels[0] + " & " + labels[1];
    return labels.slice(0, -1).join(", ") + " & " + labels[labels.length - 1];
  }

  function getFilteredGigsSignups(payload) {
    if (!payload || !payload.authenticated || !Array.isArray(payload.signups)) {
      return [];
    }
    return payload.signups.filter(function (s) {
      if (!s) return false;
      if (state.gigsScope === "window" && !s.in_window) return false;
      if (state.gigsTopic === "apps" || state.gigsTopic === "gigs" || state.gigsTopic === "writing") {
        var topics = getSignupTopicsList(s);
        if (topics.indexOf(state.gigsTopic) === -1) return false;
      }
      return true;
    });
  }

  function clearGigsListDom() {
    var totalEl = document.getElementById("gigs-kpi-total");
    var winEl = document.getElementById("gigs-kpi-window");
    var sumEl = document.getElementById("gigs-list-summary");
    var countEl = document.getElementById("gigs-subscribers-count");
    var listEl = document.getElementById("gigs-subscribers-list");
    var copyBtn = document.getElementById("gigs-copy-bcc-btn");
    var csvBtn = document.getElementById("gigs-export-csv-btn");
    if (totalEl) totalEl.textContent = "0";
    if (winEl) winEl.textContent = "0";
    if (sumEl) sumEl.textContent = "";
    if (countEl) countEl.textContent = "";
    if (listEl) {
      while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
    }
    if (copyBtn) copyBtn.disabled = true;
    if (csvBtn) csvBtn.disabled = true;
  }

  function setGigsListLoading() {
    var listEl = document.getElementById("gigs-subscribers-list");
    if (!listEl) return;
    while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
    var p = document.createElement("p");
    p.className = "empty-hint";
    p.textContent = "Loading mailing list…";
    listEl.appendChild(p);
  }

  function renderGigsList(payload) {
    state.lastGigsList = payload;
    syncGigsScopeButtons();

    var winInfo = computeRangeWindow(state.range);
    var total = Math.max(0, Number((payload && payload.total) || 0));
    var winCount = Math.max(0, Number((payload && payload.window_count) || 0));
    var isWindowScope = state.gigsScope === "window";

    var totalLabelEl = document.getElementById("gigs-kpi-total-label");
    var totalEl = document.getElementById("gigs-kpi-total");
    var winLabelEl = document.getElementById("gigs-kpi-window-label");
    var winEl = document.getElementById("gigs-kpi-window");
    var sumEl = document.getElementById("gigs-list-summary");
    var subHeadingEl = document.getElementById("gigs-subscribers-heading");
    var subCountEl = document.getElementById("gigs-subscribers-count");
    var subListEl = document.getElementById("gigs-subscribers-list");
    var copyBtn = document.getElementById("gigs-copy-bcc-btn");
    var csvBtn = document.getElementById("gigs-export-csv-btn");

    if (totalLabelEl) {
      totalLabelEl.textContent = state.audience === "owner" ? "Owner tests" : "Total subscribers";
    }
    if (totalEl) totalEl.textContent = total.toLocaleString();
    if (winLabelEl) winLabelEl.textContent = winInfo.label;
    if (winEl) winEl.textContent = winCount.toLocaleString();
    if (sumEl) {
      sumEl.textContent =
        total.toLocaleString() +
        (total === 1 ? " subscriber" : " subscribers") +
        " · +" +
        winCount.toLocaleString() +
        " in " +
        winInfo.label.toLowerCase();
    }

    var activeSignups = getFilteredGigsSignups(payload);
    var isAuthed = Boolean(payload && payload.authenticated && session);

    if (subHeadingEl) {
      subHeadingEl.textContent = isWindowScope
        ? ("Subscribers (" + winInfo.label.toLowerCase() + ")")
        : "Subscribers (all time)";
    }
    if (subCountEl) {
      subCountEl.textContent = isAuthed
        ? (activeSignups.length.toLocaleString() + (activeSignups.length === 1 ? " email" : " emails"))
        : "Owner sign-in required";
    }

    if (copyBtn) copyBtn.disabled = !isAuthed || activeSignups.length === 0;
    if (csvBtn) csvBtn.disabled = !isAuthed || activeSignups.length === 0;

    if (!subListEl) return;
    while (subListEl.firstChild) subListEl.removeChild(subListEl.firstChild);

    if (!isAuthed) {
      var lockHint = document.createElement("p");
      lockHint.className = "empty-hint";
      lockHint.textContent = "Sign in as Owner to view subscriber emails and export the mailing list.";
      subListEl.appendChild(lockHint);
      return;
    }

    if (activeSignups.length === 0) {
      var emptyP = document.createElement("p");
      emptyP.className = "empty-hint";
      emptyP.textContent = state.audience === "owner"
        ? "No owner test entries in this view."
        : (isWindowScope
            ? "No new gigs subscribers in " + winInfo.label.toLowerCase() + "."
            : "No gigs subscribers yet.");
      subListEl.appendChild(emptyP);
      return;
    }

    activeSignups.forEach(function (item) {
      var row = document.createElement("div");
      row.className = "sangha-subscriber-row";

      var left = document.createElement("div");
      left.className = "sangha-sub-left";

      var iconWrap = document.createElement("span");
      iconWrap.className = "sangha-sub-icon";
      var iconSpan = document.createElement("span");
      iconSpan.className = "material-symbols-outlined";
      iconSpan.setAttribute("aria-hidden", "true");
      iconSpan.textContent = "event";
      iconWrap.appendChild(iconSpan);

      var meta = document.createElement("div");
      meta.className = "sangha-sub-meta";

      var emailStr = String((item && item.email) || "").trim();
      var emailLink = document.createElement("a");
      emailLink.className = "sangha-sub-email";
      emailLink.href =
        "mailto:" +
        encodeURIComponent(emailStr) +
        "?subject=" +
        encodeURIComponent("Upcoming gigs — Bill Tribble");
      emailLink.textContent = emailStr;

      var detail = document.createElement("div");
      detail.className = "sangha-sub-detail";
      var detailParts = [formatSignupTopics(item)];
      if (item && item.name) {
        detailParts.push(item.handle ? (item.name + " (" + item.handle + ")") : String(item.name));
      } else if (item && item.handle) {
        detailParts.push(String(item.handle));
      }
      if (item && item.source) detailParts.push(String(item.source));
      if (item && item.note) detailParts.push(String(item.note));
      if (item && item.created_at) detailParts.push(formatHotlistEventTime(item.created_at));
      detail.textContent = detailParts.join(" · ") || "Mailing list";

      meta.appendChild(emailLink);
      meta.appendChild(detail);
      left.appendChild(iconWrap);
      left.appendChild(meta);
      row.appendChild(left);
      subListEl.appendChild(row);
    });
  }

  function fetchGigsListDataset(reqAudience, reqRange, forceRefresh) {
    if (!session) return Promise.resolve(null);
    var cacheKey = reqAudience + ":" + reqRange;
    if (!forceRefresh && viewCache.gigsList[cacheKey]) {
      return Promise.resolve(viewCache.gigsList[cacheKey].data);
    }
    if (!forceRefresh && inFlightFetches.gigsList[cacheKey]) {
      return inFlightFetches.gigsList[cacheKey];
    }
    var reqEpoch = cacheEpoch;
    var apiBase = getMusicMapApiBase();
    var p = (async function () {
      try {
        var bearer = await deriveOwnerWaitlistBearer();
        var headers = {};
        if (bearer) headers.Authorization = "Bearer " + bearer;
        var freshParam = forceRefresh ? "&fresh=1" : "";
        var resp = await fetch(
          apiBase +
            "/api/gigs-list?range=" +
            encodeURIComponent(reqRange) +
            "&audience=" +
            encodeURIComponent(reqAudience) +
            freshParam,
          {
            method: "GET",
            mode: "cors",
            credentials: "omit",
            cache: forceRefresh ? "no-store" : "default",
            headers: headers
          }
        );
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        var json = await resp.json();
        if (json && json.ok) {
          if (reqEpoch === cacheEpoch) {
            viewCache.gigsList[cacheKey] = { data: json, fetchedAt: new Date() };
          }
          return json;
        }
        throw new Error("Invalid Gigs list payload");
      } catch (_) {
        var emptyList = {
          ok: true,
          authenticated: false,
          audience: reqAudience,
          range: reqRange,
          total: 0,
          window_count: 0,
          signups: []
        };
        if (reqEpoch === cacheEpoch) {
          viewCache.gigsList[cacheKey] = { data: emptyList, fetchedAt: new Date() };
        }
        return emptyList;
      }
    })();

    if (!forceRefresh) {
      inFlightFetches.gigsList[cacheKey] = p;
    }
    p.finally(function () {
      if (inFlightFetches.gigsList[cacheKey] === p) {
        delete inFlightFetches.gigsList[cacheKey];
      }
    });
    return p;
  }

  function loadGigsList(expectedSeq, forceRefresh) {
    syncSanghaWaitlistVisibility();
    if (!shouldShowGigsList()) return Promise.resolve();
    if (!session) {
      clearGigsListDom();
      return Promise.resolve();
    }
    var reqAudience = state.audience;
    var reqRange = state.range;
    var cacheKey = reqAudience + ":" + reqRange;
    if (!forceRefresh && viewCache.gigsList[cacheKey]) {
      renderGigsList(viewCache.gigsList[cacheKey].data);
      return Promise.resolve();
    }
    setGigsListLoading();
    return fetchGigsListDataset(reqAudience, reqRange, forceRefresh).then(function (data) {
      if (!data || expectedSeq !== state.loadSeq || reqAudience !== state.audience || reqRange !== state.range) {
        return;
      }
      renderGigsList(data);
    });
  }

  async function copyGigsBccEmails() {
    if (!session || !state.lastGigsList || !state.lastGigsList.authenticated) return;
    var rows = getFilteredGigsSignups(state.lastGigsList);
    var seen = Object.create(null);
    var emails = [];
    rows.forEach(function (r) {
      var e = String((r && r.email) || "").trim();
      if (!e) return;
      var k = e.toLowerCase();
      if (seen[k]) return;
      seen[k] = true;
      emails.push(e);
    });
    if (emails.length === 0) return;

    var text = emails.join(", ");
    var copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch (_) {}
    if (!copied) {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch (_) {}
    }

    var btn = document.getElementById("gigs-copy-bcc-btn");
    var icon = document.getElementById("gigs-copy-bcc-icon");
    var lbl = document.getElementById("gigs-copy-bcc-label");
    if (copied && btn && icon && lbl) {
      icon.textContent = "check";
      lbl.textContent = "Copied " + emails.length + (emails.length === 1 ? " email" : " emails");
      clearTimeout(btn._resetTimer);
      btn._resetTimer = setTimeout(function () {
        icon.textContent = "content_copy";
        lbl.textContent = "Copy BCC emails";
      }, 2200);
    }
  }

  function exportGigsCsv() {
    if (!session || !state.lastGigsList || !state.lastGigsList.authenticated) return;
    var rows = getFilteredGigsSignups(state.lastGigsList);
    if (rows.length === 0) return;

    var lines = ["email,topics,name,handle,source,note,created_at"];
    rows.forEach(function (r) {
      lines.push(
        [
          escapeCsvCell(r.email || ""),
          escapeCsvCell(getSignupTopicsList(r).join("|")),
          escapeCsvCell(r.name || ""),
          escapeCsvCell(r.handle || ""),
          escapeCsvCell(r.source || ""),
          escapeCsvCell(r.note || ""),
          escapeCsvCell(r.created_at || "")
        ].join(",")
      );
    });

    var csvText = lines.join("\r\n") + "\r\n";
    var blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    var topicSuffix = state.gigsTopic === "all" ? "" : ("-" + state.gigsTopic);
    a.download = "mailing-list" + topicSuffix + "-" + formatLocalYmd(new Date()) + ".csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  // --------------------------------------------------------------------------
  // Zone C Page Detail Drawer & Account Popover (3-Way Dismissal)
  // --------------------------------------------------------------------------
  function openPageDrawer(page, data) {
    state.selectedPage = page;
    var drawer = document.getElementById("page-detail-drawer");
    var scrim = document.getElementById("drawer-scrim");
    if (!drawer || !scrim) return;

    document.getElementById("drawer-page-title").textContent = page.name;
    document.getElementById("drawer-page-sub").textContent = page.pathDisplay + " · " + page.domain;
    document.getElementById("drawer-page-views").textContent = page.count.toLocaleString();

    var sharePct = data.totalViews > 0 ? Math.round((page.count / data.totalViews) * 100) : 100;
    document.getElementById("drawer-page-share").textContent = sharePct + "% of total traffic (" + data.win.label + ")";

    var linkBtn = document.getElementById("drawer-open-page-btn");
    linkBtn.href = page.url;

    // Hourly distribution for this page
    var hourly = new Array(24).fill(0);
    (page.daySlices || []).forEach(function (s) {
      for (var i = 0; i < 24; i++) hourly[i] += (s.hourly && s.hourly[i]) || 0;
    });
    var drawerSpark = document.getElementById("drawer-sparkline-svg");
    renderMiniSparkline(drawerSpark, hourly);

    var drawerHoursHeading = document.getElementById("drawer-hours-heading");
    if (drawerHoursHeading) {
      drawerHoursHeading.textContent = "Active hours (" + getLocalShortZone(data.fetchedAt) + ")";
    }

    var topHours = hourly
      .map(function (c, hr) { return { label: formatLocalHour(hr, data.fetchedAt), count: c, icon: "schedule" }; })
      .filter(function (x) { return x.count > 0; })
      .sort(function (a, b) { return b.count - a.count; });

    renderBreakdownRows(
      document.getElementById("drawer-hours-list"),
      topHours,
      page.count,
      "Hourly breakdown matches total count."
    );

    scrim.hidden = false;
    drawer.hidden = false;
  }

  function closePageDrawer() {
    var drawer = document.getElementById("page-detail-drawer");
    var scrim = document.getElementById("drawer-scrim");
    if (drawer) drawer.hidden = true;
    if (scrim) scrim.hidden = true;
    state.selectedPage = null;
  }

  function closeAccountPopover() {
    var pop = document.getElementById("account-popover");
    if (pop) pop.hidden = true;
  }

  // --------------------------------------------------------------------------
  // Privacy-Safe Active Dwell Time Buckets (<5s bounce · 5–30s · 30s–2m · 2m+)
  // --------------------------------------------------------------------------
  var DWELL_BUCKET_META = [
    {
      key: "bounce_lt_5s",
      label: "<5s bounce",
      shortLabel: "<5s",
      segCls: "dwell-seg--bounce",
      dotCls: "dwell-bucket-dot--bounce"
    },
    {
      key: "short_5_30s",
      label: "5–30s",
      shortLabel: "5–30s",
      segCls: "dwell-seg--short",
      dotCls: "dwell-bucket-dot--short"
    },
    {
      key: "engaged_30_120s",
      label: "30s–2m",
      shortLabel: "30s–2m",
      segCls: "dwell-seg--engaged",
      dotCls: "dwell-bucket-dot--engaged"
    },
    {
      key: "deep_120s_plus",
      label: "2m+",
      shortLabel: "2m+",
      segCls: "dwell-seg--deep",
      dotCls: "dwell-bucket-dot--deep"
    }
  ];

  function formatDwellDuration(rawSec) {
    var sec = Number(rawSec);
    if (!isFinite(sec) || sec <= 0) return "0s";
    if (sec < 10) {
      var tenth = Math.round(sec * 10) / 10;
      return tenth + "s";
    }
    return formatListenDuration(sec);
  }

  function mapSiteFilterToDomain(siteKey) {
    if (siteKey === "billtribble") return "billtribble.github.io";
    if (siteKey === "billtribble-com") return "billtribble.com";
    if (siteKey === "awake-in") return "awake-in.com";
    return null;
  }

  function clearDwellDom() {
    var sumEl = document.getElementById("dwell-summary-label");
    var visitsEl = document.getElementById("dwell-kpi-visits");
    var medEl = document.getElementById("dwell-kpi-median");
    var engEl = document.getElementById("dwell-kpi-engaged");
    var barEl = document.getElementById("dwell-stacked-bar");
    var listEl = document.getElementById("dwell-buckets-list");
    var pagesCountEl = document.getElementById("dwell-pages-count");
    var pagesListEl = document.getElementById("dwell-pages-list");
    if (sumEl) sumEl.textContent = "";
    if (visitsEl) visitsEl.textContent = "0";
    if (medEl) medEl.textContent = "—";
    if (engEl) engEl.textContent = "—";
    if (pagesCountEl) pagesCountEl.textContent = "";
    if (barEl) clearChildren(barEl);
    if (listEl) clearChildren(listEl);
    if (pagesListEl) clearChildren(pagesListEl);
  }

  function setDwellLoading() {
    var listEl = document.getElementById("dwell-buckets-list");
    var pagesListEl = document.getElementById("dwell-pages-list");
    if (listEl) renderPanelLoadingInto(listEl);
    if (pagesListEl) renderPanelLoadingInto(pagesListEl);
  }

  function appendStackedSegments(container, bucketsObj, totalVisits) {
    clearChildren(container);
    if (!totalVisits || totalVisits <= 0) return;
    DWELL_BUCKET_META.forEach(function (meta) {
      var count = Number((bucketsObj && bucketsObj[meta.key]) || 0);
      if (count <= 0) return;
      var pct = (count / totalVisits) * 100;
      var seg = document.createElement("div");
      seg.className = "dwell-seg " + meta.segCls;
      seg.style.width = Math.max(2, pct).toFixed(2) + "%";
      seg.title = meta.label + ": " + count.toLocaleString() + " (" + Math.round(pct) + "%)";
      container.appendChild(seg);
    });
  }

  function renderDwellBucketsCard(payload) {
    state.lastDwell = payload || null;
    syncDwellScopeButtons();

    var sumLabelEl = document.getElementById("dwell-summary-label");
    var visitsLabelEl = document.getElementById("dwell-kpi-visits-label");
    var visitsEl = document.getElementById("dwell-kpi-visits");
    var medEl = document.getElementById("dwell-kpi-median");
    var engEl = document.getElementById("dwell-kpi-engaged");
    var barEl = document.getElementById("dwell-stacked-bar");
    var bucketsListEl = document.getElementById("dwell-buckets-list");
    var provEl = document.getElementById("dwell-provenance-note");
    var pagesCountEl = document.getElementById("dwell-pages-count");
    var pagesListEl = document.getElementById("dwell-pages-list");

    if (!bucketsListEl || !pagesListEl) return;
    clearChildren(bucketsListEl);
    clearChildren(pagesListEl);
    if (barEl) clearChildren(barEl);

    if (visitsLabelEl) {
      visitsLabelEl.textContent = state.audience === "owner" ? "Owner visits" : "Tracked visits";
    }

    var isAppFilter = state.audience === "visitors" && isAppScope(state.site);
    var filterDomain = (state.audience === "visitors" && !isAppFilter) ? mapSiteFilterToDomain(state.site) : null;
    var activeSummary = (payload && payload.summary) || {};
    var activeBuckets = (payload && payload.buckets) || {};
    var rawPages = (payload && Array.isArray(payload.by_page)) ? payload.by_page : [];
    var filteredPages = rawPages;

    if (isAppFilter) {
      var appPrefix = getAppScopePrefix(state.site).toLowerCase();
      filteredPages = rawPages.filter(function (p) {
        if (!p) return false;
        return matchesAppScopePath(appPrefix, p.page_path, p.site);
      });
      var aggVisits = 0;
      var aggBeacon = 0;
      var aggBackfill = 0;
      var aggDwellSec = 0;
      var aggMedianWeighted = 0;
      var aggBounceWeighted = 0;
      var aggEngagedWeighted = 0;
      var aggBuckets = { bounce_lt_5s: 0, short_5_30s: 0, engaged_30_120s: 0, deep_120s_plus: 0 };
      filteredPages.forEach(function (p) {
        var v = Number(p.total_visits || 0);
        aggVisits += v;
        aggBeacon += Number(p.beacon_visits || 0);
        aggBackfill += Number(p.backfilled_visits || 0);
        aggDwellSec += Number(p.total_dwell_sec || (Number(p.avg_dwell_sec || 0) * v));
        aggMedianWeighted += Number(p.median_dwell_sec || 0) * v;
        aggBounceWeighted += Number(p.bounce_rate_pct || 0) * v;
        aggEngagedWeighted += Number(p.engaged_30s_plus_pct || 0) * v;
        var pb = p.buckets || {};
        aggBuckets.bounce_lt_5s += Number(pb.bounce_lt_5s || 0);
        aggBuckets.short_5_30s += Number(pb.short_5_30s || 0);
        aggBuckets.engaged_30_120s += Number(pb.engaged_30_120s || 0);
        aggBuckets.deep_120s_plus += Number(pb.deep_120s_plus || 0);
      });
      activeBuckets = aggBuckets;
      activeSummary = aggVisits > 0
        ? {
            total_visits: aggVisits,
            beacon_visits: aggBeacon,
            backfilled_visits: aggBackfill,
            total_dwell_sec: aggDwellSec,
            avg_dwell_sec: aggDwellSec / aggVisits,
            median_dwell_sec: filteredPages.length === 1
              ? Number(filteredPages[0].median_dwell_sec || 0)
              : (aggMedianWeighted / aggVisits),
            bounce_rate_pct: aggBounceWeighted / aggVisits,
            engaged_30s_plus_pct: aggEngagedWeighted / aggVisits
          }
        : { total_visits: 0, median_dwell_sec: 0, avg_dwell_sec: 0, engaged_30s_plus_pct: 0, bounce_rate_pct: 0 };
    } else if (filterDomain) {
      var siteEntry = payload && payload.by_site && payload.by_site[filterDomain];
      if (siteEntry) {
        activeSummary = siteEntry;
        activeBuckets = siteEntry.buckets || {};
      } else {
        activeSummary = { total_visits: 0, median_dwell_sec: 0, avg_dwell_sec: 0, engaged_30s_plus_pct: 0, bounce_rate_pct: 0 };
        activeBuckets = {};
      }
      filteredPages = rawPages.filter(function (p) {
        return p && p.site === filterDomain;
      });
    }

    var totalVisits = Number(activeSummary.total_visits || 0);
    var medSec = Number(activeSummary.median_dwell_sec || 0);
    var avgSec = Number(activeSummary.avg_dwell_sec || 0);
    var engPct = Number(activeSummary.engaged_30s_plus_pct || 0);
    var bouncePct = Number(activeSummary.bounce_rate_pct || 0);
    var beaconVisits = Number(activeSummary.beacon_visits || 0);
    var backfilledVisits = Number(activeSummary.backfilled_visits || 0);

    if (visitsEl) visitsEl.textContent = totalVisits.toLocaleString();
    if (medEl) medEl.textContent = totalVisits > 0 ? formatDwellDuration(medSec) : "—";
    if (engEl) engEl.textContent = totalVisits > 0 ? (Math.round(engPct) + "%") : "—";

    if (sumLabelEl) {
      if (totalVisits > 0) {
        sumLabelEl.textContent =
          "· " +
          totalVisits.toLocaleString() +
          (totalVisits === 1 ? " visit" : " visits") +
          " · " +
          formatDwellDuration(medSec) +
          " median · " +
          Math.round(bouncePct) +
          "% <5s bounce";
      } else {
        sumLabelEl.textContent = "· 0 tracked visits in window";
      }
    }

    if (barEl) {
      appendStackedSegments(barEl, activeBuckets, totalVisits);
    }

    var denom = Math.max(totalVisits, 1);
    DWELL_BUCKET_META.forEach(function (meta) {
      var cnt = Number(activeBuckets[meta.key] || 0);
      var pctFloat = totalVisits > 0 ? (cnt / denom) * 100 : 0;

      var row = document.createElement("div");
      row.className = "dwell-bucket-row";

      var labelGrp = document.createElement("div");
      labelGrp.className = "dwell-bucket-label-group";
      var dot = document.createElement("span");
      dot.className = "dwell-bucket-dot " + meta.dotCls;
      dot.setAttribute("aria-hidden", "true");
      var lbl = document.createElement("span");
      lbl.className = "dwell-bucket-label";
      lbl.textContent = meta.label;
      labelGrp.appendChild(dot);
      labelGrp.appendChild(lbl);

      var track = document.createElement("div");
      track.className = "dwell-bucket-track";
      var fill = document.createElement("div");
      fill.className = "dwell-bucket-fill " + meta.segCls;
      fill.style.width = (cnt > 0 ? Math.max(3, Math.min(100, pctFloat)) : 0).toFixed(1) + "%";
      track.appendChild(fill);

      var counts = document.createElement("div");
      counts.className = "dwell-bucket-counts";
      var valSpan = document.createElement("span");
      valSpan.className = "dwell-bucket-val";
      valSpan.textContent = cnt.toLocaleString();
      var pctSpan = document.createElement("span");
      pctSpan.className = "dwell-bucket-pct";
      pctSpan.textContent = totalVisits > 0 ? (Math.round(pctFloat) + "%") : "0%";
      counts.appendChild(valSpan);
      counts.appendChild(pctSpan);

      row.appendChild(labelGrp);
      row.appendChild(track);
      row.appendChild(counts);
      bucketsListEl.appendChild(row);
    });

    if (provEl) {
      if (beaconVisits > 0 && backfilledVisits > 0) {
        provEl.textContent =
          "Foreground tab time (" +
          beaconVisits.toLocaleString() +
          " live beacon " +
          (beaconVisits === 1 ? "visit" : "visits") +
          " + " +
          backfilledVisits.toLocaleString() +
          " backfilled Music Map " +
          (backfilledVisits === 1 ? "session" : "sessions") +
          " · " +
          formatDwellDuration(avgSec) +
          " avg).";
      } else if (backfilledVisits > 0 && beaconVisits === 0) {
        provEl.textContent =
          "Showing " +
          backfilledVisits.toLocaleString() +
          " backfilled Music Map listening " +
          (backfilledVisits === 1 ? "session" : "sessions") +
          " (" +
          formatDwellDuration(avgSec) +
          " avg); Groove Explorer & portfolio beacons accumulate live from today.";
      } else if (beaconVisits > 0) {
        provEl.textContent =
          "Foreground tab time across " +
          beaconVisits.toLocaleString() +
          " cookieless visibility-beacon " +
          (beaconVisits === 1 ? "visit" : "visits") +
          " (" +
          formatDwellDuration(avgSec) +
          " avg).";
      } else {
        provEl.textContent =
          "Cookieless visibility beacon active across Groove Explorer & portfolio — dwell buckets populate as visits arrive.";
      }
    }

    if (pagesCountEl) {
      pagesCountEl.textContent =
        filteredPages.length + (filteredPages.length === 1 ? " page" : " pages");
    }

    if (!filteredPages.length) {
      var emptyP = document.createElement("p");
      emptyP.className = "empty-hint";
      emptyP.textContent =
        state.audience === "owner"
          ? "No owner dwell sessions recorded in this window."
          : "No dwell sessions recorded for this scope yet — new Groove Explorer & portfolio visits appear automatically.";
      pagesListEl.appendChild(emptyP);
      return;
    }

    filteredPages.slice(0, 12).forEach(function (pg) {
      var pVisits = Number(pg.total_visits || 0);
      var pBuckets = pg.buckets || {};
      var prow = document.createElement("div");
      prow.className = "dwell-page-row";

      var mainCol = document.createElement("div");
      mainCol.className = "dwell-page-main";

      var titleLine = document.createElement("div");
      titleLine.className = "page-row-title-line";

      var titleSpan = document.createElement("span");
      titleSpan.className = "page-row-title";
      titleSpan.textContent = pg.page_title || pg.page_path || "/";
      titleLine.appendChild(titleSpan);

      if (pg.url && /^https?:\/\//i.test(String(pg.url))) {
        var extA = document.createElement("a");
        extA.className = "page-ext-anchor";
        extA.href = String(pg.url);
        extA.target = "_blank";
        extA.rel = "noopener noreferrer";
        extA.title = "Open " + String(pg.url);
        extA.setAttribute("aria-label", "Open " + (pg.page_title || pg.page_path) + " in new tab");
        var extIc = document.createElement("span");
        extIc.className = "material-symbols-outlined";
        extIc.setAttribute("aria-hidden", "true");
        extIc.textContent = "open_in_new";
        extA.appendChild(extIc);
        titleLine.appendChild(extA);
      }

      var subLine = document.createElement("div");
      subLine.className = "page-row-sub";
      var subBits = [
        pVisits.toLocaleString() + (pVisits === 1 ? " visit" : " visits"),
        formatDwellDuration(pg.median_dwell_sec) + " median",
        formatDwellDuration(pg.avg_dwell_sec) + " avg"
      ];
      if (!filterDomain && pg.site) {
        subBits.push(pg.site);
      }
      subLine.textContent = subBits.join(" · ");

      mainCol.appendChild(titleLine);
      mainCol.appendChild(subLine);

      var rightCol = document.createElement("div");
      rightCol.className = "dwell-page-right";

      var miniBar = document.createElement("div");
      miniBar.className = "dwell-page-mini-bar";
      appendStackedSegments(miniBar, pBuckets, pVisits);

      var chips = document.createElement("div");
      chips.className = "dwell-page-chips";
      DWELL_BUCKET_META.forEach(function (meta) {
        var cVal = Number(pBuckets[meta.key] || 0);
        var chip = document.createElement("span");
        chip.className = "dwell-chip-item";
        var dot = document.createElement("span");
        dot.className = "dwell-bucket-dot " + meta.dotCls;
        dot.setAttribute("aria-hidden", "true");
        var txt = document.createElement("span");
        txt.textContent = meta.shortLabel + " ";
        var strong = document.createElement("strong");
        strong.textContent = cVal.toLocaleString();
        chip.appendChild(dot);
        chip.appendChild(txt);
        chip.appendChild(strong);
        chips.appendChild(chip);
      });

      rightCol.appendChild(miniBar);
      rightCol.appendChild(chips);

      prow.appendChild(mainCol);
      prow.appendChild(rightCol);
      pagesListEl.appendChild(prow);
    });
  }

  function buildEmptyDwellPayload(reqAudience, reqRange) {
    return {
      ok: true,
      audience: reqAudience,
      range: reqRange,
      summary: {
        total_visits: 0,
        total_dwell_sec: 0,
        avg_dwell_sec: 0,
        median_dwell_sec: 0,
        bounce_rate_pct: 0,
        engaged_30s_plus_pct: 0,
        beacon_visits: 0,
        backfilled_visits: 0
      },
      buckets: {
        bounce_lt_5s: 0,
        short_5_30s: 0,
        engaged_30_120s: 0,
        deep_120s_plus: 0
      },
      by_site: {},
      by_page: []
    };
  }

  function fetchDwellDataset(reqAudience, reqRange, forceRefresh) {
    var cacheKey = reqAudience + ":" + reqRange;
    if (!forceRefresh && viewCache.dwell[cacheKey]) {
      return Promise.resolve(viewCache.dwell[cacheKey].data);
    }
    if (!forceRefresh && inFlightFetches.dwell[cacheKey]) {
      return inFlightFetches.dwell[cacheKey];
    }
    var reqEpoch = cacheEpoch;
    var apiBase = getMusicMapApiBase();
    var p = (async function () {
      try {
        var freshParam = forceRefresh ? "&fresh=1" : "";
        var resp = await fetch(
          apiBase +
            "/api/dwell?range=" +
            encodeURIComponent(reqRange) +
            "&audience=" +
            encodeURIComponent(reqAudience) +
            freshParam,
          {
            method: "GET",
            mode: "cors",
            credentials: "omit",
            cache: forceRefresh ? "no-store" : "default"
          }
        );
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        var json = await resp.json();
        if (json && json.ok) {
          if (reqEpoch === cacheEpoch) {
            viewCache.dwell[cacheKey] = { data: json, fetchedAt: new Date() };
          }
          return json;
        }
        throw new Error("Invalid dwell payload");
      } catch (_) {
        try {
          var snap = await fetchDecryptedSnapshot(Boolean(forceRefresh));
          var snapMap = reqAudience === "owner"
            ? (snap && snap.pageDwellOwner)
            : (snap && snap.pageDwell);
          if (snapMap && snapMap[reqRange]) {
            if (reqEpoch === cacheEpoch) {
              viewCache.dwell[cacheKey] = { data: snapMap[reqRange], fetchedAt: new Date() };
            }
            return snapMap[reqRange];
          }
        } catch (_snapErr) {}

        var emptyDwell = buildEmptyDwellPayload(reqAudience, reqRange);
        if (reqEpoch === cacheEpoch) {
          viewCache.dwell[cacheKey] = { data: emptyDwell, fetchedAt: new Date() };
        }
        return emptyDwell;
      }
    })();

    if (!forceRefresh) {
      inFlightFetches.dwell[cacheKey] = p;
    }
    p.finally(function () {
      if (inFlightFetches.dwell[cacheKey] === p) {
        delete inFlightFetches.dwell[cacheKey];
      }
    });
    return p;
  }

  function loadDwellBuckets(expectedSeq, forceRefresh) {
    var reqAudience = state.audience;
    var effRange = getEffectiveDwellRange();
    var cacheKey = reqAudience + ":" + effRange;

    if (!forceRefresh && viewCache.dwell[cacheKey]) {
      renderDwellBucketsCard(viewCache.dwell[cacheKey].data);
      return Promise.resolve();
    }

    setDwellLoading();
    return fetchDwellDataset(reqAudience, effRange, forceRefresh).then(function (data) {
      if (expectedSeq !== state.loadSeq || reqAudience !== state.audience || effRange !== getEffectiveDwellRange()) {
        return;
      }
      renderDwellBucketsCard(data);
    });
  }

  // --------------------------------------------------------------------------
  // Load Orchestrator, Synchronous Cache Switcher & Warm Prefetch
  // --------------------------------------------------------------------------
  function tryRenderActiveViewFromCache() {
    if (!session) return false;
    var aud = state.audience;
    var range = state.range;
    var site = state.site;
    var popRange = getEffectivePopmapRange();
    var dwellRange = getEffectiveDwellRange();

    if (aud === "owner") {
      var ownerHot = viewCache.hotlist["owner:" + range];
      var ownerPop = viewCache.popular["owner:" + popRange];
      var ownerWl = viewCache.waitlist["owner:" + range];
      var ownerGeWl = viewCache.geWaitlist["owner:" + range];
      var ownerGigs = viewCache.gigsList["owner:" + range];
      var ownerDwell = viewCache.dwell["owner:" + dwellRange];
      if (!ownerHot || !ownerPop || !ownerWl || !ownerGeWl || !ownerGigs || !ownerDwell || !catalogGeometryCache) {
        return false;
      }
      state.loading = false;
      var rBtnOwner = document.getElementById("refresh-btn");
      if (rBtnOwner) rBtnOwner.classList.remove("is-spinning");

      syncAudienceChrome();
      renderDwellBucketsCard(ownerDwell.data);
      renderMusicMapHotlist(ownerHot.data);
      state.lastPopular = ownerPop.data;
      paintPopularityCanvas();
      renderSanghaWaitlist(ownerWl.data);
      renderGeWaitlist(ownerGeWl.data);
      renderGigsList(ownerGigs.data);

      var syncLabelOwner = document.getElementById("sync-status-label");
      if (syncLabelOwner) {
        syncLabelOwner.textContent = "Updated " + formatLocalUpdatedTime(ownerHot.fetchedAt || new Date());
        syncLabelOwner.title = getLocalTimeZoneId();
      }
      return true;
    }

    var gcData = getCachedGcMergedSync(site, range);
    if (!gcData) return false;

    var needMusicMap = site !== "awake-in";
    var needSangha = site === "all" || site === "billtribble";
    var needGigs = site === "all" || site === "billtribble" || site === "billtribble-com";
    var visHot = needMusicMap ? viewCache.hotlist["visitors:" + range] : null;
    var visPop = needMusicMap ? viewCache.popular["visitors:" + popRange] : null;
    var visWl = needSangha ? viewCache.waitlist["visitors:" + range] : null;
    var visGeWl = needSangha ? viewCache.geWaitlist["visitors:" + range] : null;
    var visGigs = needGigs ? viewCache.gigsList["visitors:" + range] : null;
    var visDwell = viewCache.dwell["visitors:" + dwellRange];

    if (!visDwell) {
      return false;
    }
    if (needMusicMap && (!visHot || !visPop || !catalogGeometryCache)) {
      return false;
    }
    if (needSangha && (!visWl || !visGeWl)) {
      return false;
    }
    if (needGigs && !visGigs) {
      return false;
    }

    state.loading = false;
    var rBtnVis = document.getElementById("refresh-btn");
    if (rBtnVis) rBtnVis.classList.remove("is-spinning");

    syncAudienceChrome();
    renderDashboard(gcData, { breakdownsPending: false, rangeKey: range, siteKey: site });
    renderDwellBucketsCard(visDwell.data);
    if (needMusicMap) {
      renderMusicMapHotlist(visHot.data);
      state.lastPopular = visPop.data;
      paintPopularityCanvas();
    }
    if (needSangha) {
      renderSanghaWaitlist(visWl.data);
      renderGeWaitlist(visGeWl.data);
    }
    if (needGigs) {
      renderGigsList(visGigs.data);
    }
    return true;
  }

  function runWarmPrefetch() {
    if (!session) return;
    var range = state.range;
    var site = state.site;
    var oppAud = state.audience === "owner" ? "visitors" : "owner";

    loadMusicMapCatalogGeometry().catch(function () {});

    var popRanges = [range, "all"];
    if (range !== "7d") popRanges.push("7d");
    ["visitors", "owner"].forEach(function (aud) {
      popRanges.forEach(function (pr) {
        fetchPopularDataset(aud, pr, false).catch(function () {});
        fetchDwellDataset(aud, pr, false).catch(function () {});
      });
    });

    var dataRanges = range === "7d" ? ["7d"] : [range, "7d"];
    ["visitors", "owner"].forEach(function (aud) {
      dataRanges.forEach(function (r) {
        fetchHotlistDataset(aud, r, false).catch(function () {});
        fetchWaitlistDataset(aud, r, false).catch(function () {});
        fetchGeWaitlistDataset(aud, r, false).catch(function () {});
      });
    });

    if (oppAud === "visitors" || !getCachedGcMergedSync(site, range)) {
      fetchGcMergedDataset(site, range, false, null).catch(function () {});
    }
  }

  function scheduleWarmPrefetch() {
    if (warmPrefetchTimer) {
      clearTimeout(warmPrefetchTimer);
      warmPrefetchTimer = null;
    }
    if (!session) return;
    warmPrefetchTimer = setTimeout(function () {
      warmPrefetchTimer = null;
      runWarmPrefetch();
    }, 150);
  }

  async function loadAnalytics(forceRefresh) {
    if (!session) return;
    if (!forceRefresh) {
      state.loadSeq++;
      if (tryRenderActiveViewFromCache()) {
        scheduleWarmPrefetch();
        return;
      }
    } else {
      state.liveBlocked = false;
      invalidateAllCaches(true);
    }

    var seq = ++state.loadSeq;
    state.loading = true;

    var refreshBtn = document.getElementById("refresh-btn");
    if (refreshBtn) refreshBtn.classList.add("is-spinning");

    syncAudienceChrome();

    if (state.audience === "owner") {
      if (forceRefresh || !viewCache.hotlist["owner:" + state.range]) {
        setKpisLoading();
      }
      try {
        await Promise.all([
          loadDwellBuckets(seq, Boolean(forceRefresh)),
          loadMusicMapHotlist(seq, Boolean(forceRefresh)),
          loadSanghaWaitlist(seq, Boolean(forceRefresh)),
          loadGeWaitlist(seq, Boolean(forceRefresh)),
          loadGigsList(seq, Boolean(forceRefresh))
        ]);
        if (seq === state.loadSeq && session) {
          var syncLabelOwner = document.getElementById("sync-status-label");
          if (syncLabelOwner) {
            syncLabelOwner.textContent = "Updated " + formatLocalUpdatedTime(new Date());
            syncLabelOwner.title = getLocalTimeZoneId();
          }
          scheduleWarmPrefetch();
        }
      } finally {
        if (seq === state.loadSeq) {
          state.loading = false;
          if (refreshBtn) refreshBtn.classList.remove("is-spinning");
        }
      }
      return;
    }

    var reqRange = state.range;
    var reqSite = state.site;
    var cachedGcNow = !forceRefresh ? getCachedGcMergedSync(reqSite, reqRange) : null;

    if (cachedGcNow) {
      renderDashboard(cachedGcNow, { breakdownsPending: false, rangeKey: reqRange, siteKey: reqSite });
    } else {
      setAllPanelsLoading();
    }

    var dwellPromise = loadDwellBuckets(seq, Boolean(forceRefresh));
    var mmPromise = loadMusicMapHotlist(seq, Boolean(forceRefresh));
    var wlPromise = loadSanghaWaitlist(seq, Boolean(forceRefresh));
    var geWlPromise = loadGeWaitlist(seq, Boolean(forceRefresh));
    var gigsPromise = loadGigsList(seq, Boolean(forceRefresh));
    Promise.allSettled([dwellPromise, mmPromise, wlPromise, geWlPromise, gigsPromise]).then(function () {
      if (seq === state.loadSeq && session) {
        scheduleWarmPrefetch();
      }
    });

    try {
      if (!cachedGcNow) {
        var gcMerged = await fetchGcMergedDataset(
          reqSite,
          reqRange,
          Boolean(forceRefresh),
          function (partialMerged) {
            if (seq !== state.loadSeq || state.audience !== "visitors") return;
            renderDashboard(partialMerged, { breakdownsPending: true, rangeKey: reqRange, siteKey: reqSite });
          }
        );
        if (seq !== state.loadSeq) return;
        if (state.audience === "visitors") {
          renderDashboard(gcMerged, { breakdownsPending: false, rangeKey: reqRange, siteKey: reqSite });
        }
      }
      await Promise.allSettled([dwellPromise, mmPromise, wlPromise, geWlPromise, gigsPromise]);
      if (seq === state.loadSeq && session) {
        scheduleWarmPrefetch();
      }
    } catch (err) {
      if (seq !== state.loadSeq) return;
      if (err && err.isAuthError) {
        performSignOut("Session expired. Sign in again with your GoatCounter password.");
        return;
      }
      // ONLY render "Failed to fetch" inside panels after BOTH live retries AND
      // same-origin ./vault-snapshot.json fallback have definitively failed!
      setAllPanelsError("Failed to fetch");
    } finally {
      if (seq === state.loadSeq) {
        state.loading = false;
        if (refreshBtn) refreshBtn.classList.remove("is-spinning");
      }
    }
  }

  function enterSignedInState(unlockedSession) {
    session = unlockedSession;
    try {
      if (localStorage.getItem(IGNORE_ANALYTICS_KEY) === null) {
        setOwnerDeviceLocal(true);
      }
    } catch (_) {}
    syncDeviceStatusPill();
    syncAudienceChrome();

    var bootTriggered = false;
    function runPostRevealLoads() {
      if (bootTriggered || !session) return;
      bootTriggered = true;
      if (isOwnerDevice()) {
        enrollOwnerSessionRemote(true).then(function (res) {
          if (!session || !res) return;
          var migEvents = Number(res.migrated_events || 0) > 0;
          var migWl = Number(res.migrated_waitlist || 0) > 0;
          var migDwell = Number(res.migrated_dwell || 0) > 0;
          if (migEvents) {
            viewCache.hotlist = Object.create(null);
            viewCache.popular = Object.create(null);
            loadMusicMapHotlist(state.loadSeq, true).then(function () {
              scheduleWarmPrefetch();
            });
          }
          if (migWl) {
            viewCache.waitlist = Object.create(null);
            viewCache.geWaitlist = Object.create(null);
            viewCache.gigsList = Object.create(null);
            Promise.all([
              loadSanghaWaitlist(state.loadSeq, true),
              loadGeWaitlist(state.loadSeq, true),
              loadGigsList(state.loadSeq, true)
            ]).then(function () {
              scheduleWarmPrefetch();
            });
          }
          if (migDwell) {
            viewCache.dwell = Object.create(null);
            loadDwellBuckets(state.loadSeq, true).then(function () {
              scheduleWarmPrefetch();
            });
          }
        });
      }
      loadAnalytics(false);
    }

    safeViewTransition(function () {
      document.getElementById("signin-screen").hidden = true;
      document.getElementById("dashboard-screen").hidden = false;
      var audTabs = document.getElementById("audience-tabs");
      if (audTabs) audTabs.hidden = false;
      document.getElementById("refresh-btn").hidden = false;
      document.getElementById("signout-btn").hidden = false;
      document.getElementById("sync-status").hidden = false;
      var popEmail = document.getElementById("popover-email");
      if (popEmail) popEmail.textContent = session.email || "bill@btribble.com";
      runPostRevealLoads();
    });
  }

  function performSignOut(optionalErrorMsg) {
    session = null;
    ownerBearerCache = { token: "", bearer: "" };
    invalidateAllCaches(true);
    state.liveBlocked = false;
    state.lastData = null;
    state.lastDataRange = null;
    state.lastDataSite = null;
    state.lastHotlist = null;
    state.lastPopular = null;
    state.lastSanghaWaitlist = null;
    state.lastGeWaitlist = null;
    state.lastGigsList = null;
    state.lastDwell = null;
    state.popmapHoverId = null;
    state.popmapPinnedId = null;
    stopPopmapTween();
    popmapCam.zoom = 1;
    popmapCam.panX = 0;
    popmapCam.panY = 0;
    syncPopmapZoomControlsUI();
    state.loadSeq++;
    clearSanghaWaitlistDom();
    clearGeWaitlistDom();
    clearGigsListDom();
    clearGeWaitlistDom();
    clearDwellDom();
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } catch (_) {}
    closePageDrawer();
    closeAccountPopover();

    safeViewTransition(function () {
      document.getElementById("dashboard-screen").hidden = true;
      document.getElementById("signin-screen").hidden = false;
      var audTabs = document.getElementById("audience-tabs");
      if (audTabs) audTabs.hidden = true;
      document.getElementById("refresh-btn").hidden = true;
      document.getElementById("signout-btn").hidden = true;
      document.getElementById("sync-status").hidden = true;

      var errBox = document.getElementById("signin-error");
      var errText = document.getElementById("signin-error-text");
      if (optionalErrorMsg && errBox && errText) {
        errText.textContent = optionalErrorMsg;
        errBox.hidden = false;
      } else if (errBox) {
        errBox.hidden = true;
      }
      var pw = document.getElementById("signin-password");
      if (pw) pw.value = "";
    });
  }

  // --------------------------------------------------------------------------
  // Event Wiring
  // --------------------------------------------------------------------------
  function wireControls() {
    var themeBtn = document.getElementById("theme-toggle-btn");
    if (themeBtn) themeBtn.addEventListener("click", cycleTheme);

    // Password reveal button
    var pwInput = document.getElementById("signin-password");
    var pwRevealBtn = document.getElementById("pw-reveal-btn");
    var pwRevealIcon = document.getElementById("pw-reveal-icon");
    if (pwRevealBtn && pwInput && pwRevealIcon) {
      pwRevealBtn.addEventListener("click", function () {
        var showing = pwInput.type === "text";
        pwInput.type = showing ? "password" : "text";
        pwRevealIcon.textContent = showing ? "visibility" : "visibility_off";
        pwRevealBtn.setAttribute("aria-label", showing ? "Show password" : "Hide password");
        pwRevealBtn.title = showing ? "Show password" : "Hide password";
      });
    }

    // Sign-in semantic form submit (supports Chrome / Safari / Keychain / 1Password autofill & save)
    var form = document.getElementById("signin-form");
    if (form) {
      form.addEventListener("submit", async function (ev) {
        ev.preventDefault();
        var emailEl = document.getElementById("signin-email");
        var passEl = document.getElementById("signin-password");
        var submitBtn = document.getElementById("signin-submit");
        var submitLabel = document.getElementById("signin-submit-label");
        var errBox = document.getElementById("signin-error");
        var errText = document.getElementById("signin-error-text");

        if (errBox) errBox.hidden = true;
        if (submitBtn) submitBtn.disabled = true;
        if (submitLabel) submitLabel.textContent = "Unlocking…";

        try {
          var unlocked = await unlockVault(emailEl.value, passEl.value);
          var sessionRecord = {
            v: 2,
            email: unlocked.email,
            token: unlocked.token,
            sites: unlocked.sites,
            snapshotKey: unlocked.snapshotKey,
            unlockedAt: Date.now()
          };
          localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(sessionRecord));

          // Notify Credential Management API where supported before clearing field
          if (window.PasswordCredential && navigator.credentials && navigator.credentials.store) {
            try {
              var cred = new window.PasswordCredential(form);
              navigator.credentials.store(cred).catch(function () {});
            } catch (_) {}
          }

          if (passEl) {
            passEl.type = "password";
            passEl.value = "";
          }
          if (pwRevealIcon) pwRevealIcon.textContent = "visibility";

          enterSignedInState(sessionRecord);
        } catch (_) {
          if (errText) {
            errText.textContent = "Incorrect email or password. Enter the GoatCounter credentials for bill@btribble.com.";
          }
          if (errBox) errBox.hidden = false;
          if (passEl) passEl.focus();
        } finally {
          if (submitBtn) submitBtn.disabled = false;
          if (submitLabel) submitLabel.textContent = "Sign in";
        }
      });
    }

    // Refresh & Sign out buttons
    var refreshBtn = document.getElementById("refresh-btn");
    if (refreshBtn) {
      refreshBtn.addEventListener("click", function () {
        loadAnalytics(true);
      });
    }

    var signoutBtn = document.getElementById("signout-btn");
    if (signoutBtn) {
      signoutBtn.addEventListener("click", function () {
        performSignOut("");
      });
    }

    // Top-right user avatar popover
    var avatarBtn = document.getElementById("top-user-avatar-host");
    var popover = document.getElementById("account-popover");
    var popClose = document.getElementById("popover-close-btn");
    var popSignout = document.getElementById("popover-signout-btn");

    if (avatarBtn && popover) {
      avatarBtn.addEventListener("click", function (ev) {
        ev.stopPropagation();
        if (!session) {
          var passField = document.getElementById("signin-password");
          if (passField) passField.focus();
          return;
        }
        popover.hidden = !popover.hidden;
      });
    }
    if (popClose) popClose.addEventListener("click", closeAccountPopover);
    if (popSignout) {
      popSignout.addEventListener("click", function () {
        performSignOut("");
      });
    }

    // Audience switcher (Visitors <-> Only me) + This-device Owner status pill
    var audienceTabList = Array.prototype.slice.call(document.querySelectorAll("[data-audience]"));
    function setAudienceMode(nextAud) {
      if (!nextAud || nextAud === state.audience) return;
      var scrollAnchor = captureAudienceScrollAnchor(nextAud);
      state.audience = nextAud;
      state.popmapHoverId = null;
      if (state.popmapPinnedId && catalogGeometryCache && !catalogGeometryCache.nodeById[state.popmapPinnedId]) {
        state.popmapPinnedId = null;
      }
      state.loadSeq++;
      if (tryRenderActiveViewFromCache()) {
        restoreAudienceScrollAnchor(scrollAnchor);
        scheduleWarmPrefetch();
        return;
      }
      syncAudienceChrome();
      restoreAudienceScrollAnchor(scrollAnchor);
      loadAnalytics(false);
    }

    audienceTabList.forEach(function (tab, idx) {
      tab.addEventListener("click", function () {
        setAudienceMode(tab.getAttribute("data-audience"));
      });
      tab.addEventListener("keydown", function (ev) {
        if (!audienceTabList.length) return;
        var nextIdx = -1;
        if (ev.key === "ArrowRight") {
          nextIdx = (idx + 1) % audienceTabList.length;
        } else if (ev.key === "ArrowLeft") {
          nextIdx = (idx - 1 + audienceTabList.length) % audienceTabList.length;
        } else if (ev.key === "Home") {
          nextIdx = 0;
        } else if (ev.key === "End") {
          nextIdx = audienceTabList.length - 1;
        }
        if (nextIdx >= 0) {
          ev.preventDefault();
          var targetTab = audienceTabList[nextIdx];
          if (targetTab) {
            setAudienceMode(targetTab.getAttribute("data-audience"));
            targetTab.focus();
          }
        }
      });
    });

    var deviceBtn = document.getElementById("device-ignore-btn");
    if (deviceBtn) {
      deviceBtn.addEventListener("click", async function () {
        var nextOwner = !isOwnerDevice();
        setOwnerDeviceLocal(nextOwner);
        syncDeviceStatusPill();
        await enrollOwnerSessionRemote(nextOwner);
        if (session) {
          viewCache.hotlist = Object.create(null);
          viewCache.popular = Object.create(null);
          viewCache.waitlist = Object.create(null);
          viewCache.geWaitlist = Object.create(null);
          viewCache.gigsList = Object.create(null);
          viewCache.dwell = Object.create(null);
          var seq = ++state.loadSeq;
          Promise.all([
            loadDwellBuckets(seq, true),
            loadMusicMapHotlist(seq, true),
            loadSanghaWaitlist(seq, true),
            loadGeWaitlist(seq, true),
            loadGigsList(seq, true)
          ]).then(function () {
            if (seq === state.loadSeq) scheduleWarmPrefetch();
          });
        }
      });
    }

    // App & site switcher dropdown (default: All apps & sites)
    populateSiteSwitcherApps();
    var siteSwitcherSelect = document.getElementById("site-switcher-select");
    if (siteSwitcherSelect) {
      siteSwitcherSelect.value = state.site || "all";
      siteSwitcherSelect.addEventListener("change", function () {
        var nextSite = siteSwitcherSelect.value || "all";
        if (nextSite === state.site) return;
        state.site = nextSite;
        loadAnalytics(false);
      });
    }

    // Date range morphing tabs (desktop) + mobile select sync
    var mobileRangeSelect = document.getElementById("mobile-range-select");
    function setDateRange(nextRange) {
      if (!nextRange || nextRange === state.range) return;
      state.range = nextRange;
      if (!state.granularityManual) {
        state.granularity = nextRange === "today" ? "hourly" : "daily";
        syncGranularityTabs();
      }
      document.querySelectorAll("[data-range]").forEach(function (t) {
        var active = t.getAttribute("data-range") === nextRange;
        t.classList.toggle("active", active);
        t.setAttribute("aria-selected", active ? "true" : "false");
      });
      if (mobileRangeSelect && mobileRangeSelect.value !== nextRange) {
        mobileRangeSelect.value = nextRange;
      }
      loadAnalytics(false);
    }

    document.querySelectorAll("[data-range]").forEach(function (tab) {
      tab.addEventListener("click", function () {
        setDateRange(tab.getAttribute("data-range"));
      });
    });

    if (mobileRangeSelect) {
      mobileRangeSelect.addEventListener("change", function () {
        setDateRange(mobileRangeSelect.value);
      });
    }

    // Auto-hiding scrollbars: reveal thin scrollbar only while actively scrolling
    document.addEventListener("scroll", function (ev) {
      var el = ev.target;
      if (!el || el === document || el === document.documentElement || el === document.body || !el.classList) return;
      el.classList.add("is-scrolling");
      if (el.__scrollIdleTimer) clearTimeout(el.__scrollIdleTimer);
      el.__scrollIdleTimer = setTimeout(function () {
        el.classList.remove("is-scrolling");
      }, 800);
    }, { capture: true, passive: true });

    // Chart granularity switcher (Hourly / Daily)
    function syncGranularityTabs() {
      document.querySelectorAll("[data-granularity]").forEach(function (t) {
        var active = t.getAttribute("data-granularity") === state.granularity;
        t.classList.toggle("active", active);
        t.setAttribute("aria-selected", active ? "true" : "false");
      });
    }

    document.querySelectorAll("[data-granularity]").forEach(function (tab) {
      tab.addEventListener("click", function () {
        var g = tab.getAttribute("data-granularity");
        if (!g || g === state.granularity) return;
        state.granularity = g;
        state.granularityManual = true;
        syncGranularityTabs();
        if (state.lastData) {
          var trendSvg = document.getElementById("trend-chart-svg");
          var trendReadout = document.getElementById("trend-chart-readout");
          if (trendSvg) renderMainTrendChart(trendSvg, trendReadout, state.lastData);
          if (renderedVisitorPanelsSig) renderedVisitorPanelsSig.granularity = state.granularity;
        }
      });
    });

    // Music Map Popularity Map metric & scope controls + canvas pointer inspector
    document.querySelectorAll("[data-popmap-metric]").forEach(function (tab) {
      tab.addEventListener("click", function () {
        var m = tab.getAttribute("data-popmap-metric");
        if (!m || m === state.popmapMetric) return;
        state.popmapMetric = m;
        state.popmapHoverId = null;
        document.querySelectorAll("[data-popmap-metric]").forEach(function (t) {
          var active = t === tab;
          t.classList.toggle("active", active);
          t.setAttribute("aria-selected", active ? "true" : "false");
        });
        paintPopularityCanvas();
      });
    });

    document.querySelectorAll("[data-popmap-scope]").forEach(function (tab) {
      tab.addEventListener("click", function () {
        var sc = tab.getAttribute("data-popmap-scope");
        if (!sc || sc === state.popmapScope) return;
        state.popmapScope = sc;
        syncPopmapScopeButtons();
        loadMusicMapPopular(state.loadSeq, false);
      });
    });

    var popCanvas = document.getElementById("popmap-canvas");
    var popCard = document.getElementById("music-map-popularity-card");
    var popZoomInBtn = document.getElementById("popmap-zoom-in");
    var popZoomOutBtn = document.getElementById("popmap-zoom-out");
    var popZoomResetBtn = document.getElementById("popmap-zoom-reset");

    if (popZoomInBtn) {
      popZoomInBtn.addEventListener("click", function () {
        var cx = (popmapCam.stageW || 800) * 0.5;
        var cy = (popmapCam.stageH || 356) * 0.5;
        zoomPopmapAtPoint(popmapCam.zoom * 1.6, cx, cy, 180);
      });
    }

    if (popZoomOutBtn) {
      popZoomOutBtn.addEventListener("click", function () {
        var nextZ = popmapCam.zoom / 1.6;
        if (nextZ <= 1.03) {
          resetPopmapCamera(true);
        } else {
          var cx = (popmapCam.stageW || 800) * 0.5;
          var cy = (popmapCam.stageH || 356) * 0.5;
          zoomPopmapAtPoint(nextZ, cx, cy, 180);
        }
      });
    }

    if (popZoomResetBtn) {
      popZoomResetBtn.addEventListener("click", function () {
        resetPopmapCamera(true);
      });
    }

    if (popCanvas) {
      var activePointers = new Map();
      var dragging = false;
      var moved = false;
      var startClientX = 0;
      var startClientY = 0;
      var basePanX = 0;
      var basePanY = 0;
      var pinchPrevDist = 0;
      var pinchPrevMid = null;
      var suppressClickUntil = 0;
      var rawTouchPrevDist = 0;
      var rawTouchPrevMid = null;
      var rawTouchStart = null;

      function popmapLocalXY(clientX, clientY) {
        var r = popCanvas.getBoundingClientRect();
        return [clientX - r.left, clientY - r.top];
      }

      popCanvas.addEventListener("dragstart", function (ev) {
        ev.preventDefault();
      });

      popCanvas.addEventListener("pointerdown", function (ev) {
        if (ev.pointerType === "mouse" && ev.button !== 0) return;
        stopPopmapTween();
        activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, type: ev.pointerType });

        if (activePointers.size >= 2) {
          var pts = Array.from(activePointers.values());
          pinchPrevDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          pinchPrevMid = popmapLocalXY((pts[0].x + pts[1].x) * 0.5, (pts[0].y + pts[1].y) * 0.5);
          dragging = false;
          moved = true;
          popCanvas.classList.remove("is-dragging");
          popCanvas.classList.add("is-interacting");
          return;
        }

        if (ev.pointerType === "touch" && !isPopmapTransformed()) {
          dragging = false;
          moved = false;
          return;
        }

        dragging = true;
        moved = false;
        startClientX = ev.clientX;
        startClientY = ev.clientY;
        basePanX = popmapCam.panX;
        basePanY = popmapCam.panY;
      });

      window.addEventListener("pointermove", function (ev) {
        if (activePointers.has(ev.pointerId)) {
          activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, type: ev.pointerType });
        }

        if (activePointers.size >= 2) {
          var pts = Array.from(activePointers.values());
          var dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          var mid = popmapLocalXY((pts[0].x + pts[1].x) * 0.5, (pts[0].y + pts[1].y) * 0.5);
          if (pinchPrevDist > 8 && dist > 8 && pinchPrevMid) {
            var prevZ = popmapCam.zoom;
            var nextZ = Math.max(POPMAP_MIN_ZOOM, Math.min(POPMAP_MAX_ZOOM, prevZ * (dist / pinchPrevDist)));
            var ratio = nextZ / prevZ;
            popmapCam.panX = mid[0] - (pinchPrevMid[0] - popmapCam.panX) * ratio;
            popmapCam.panY = mid[1] - (pinchPrevMid[1] - popmapCam.panY) * ratio;
            popmapCam.zoom = nextZ;
            clampPopmapCamera(popmapCam.stageW, popmapCam.stageH);
            paintPopularityCanvas();
          }
          pinchPrevDist = dist;
          pinchPrevMid = mid;
          return;
        }

        if (!dragging) return;
        var dx = ev.clientX - startClientX;
        var dy = ev.clientY - startClientY;
        var travel = Math.hypot(dx, dy);

        if (!moved && travel > POPMAP_DRAG_THRESHOLD_PX) {
          moved = true;
          basePanX = popmapCam.panX - dx;
          basePanY = popmapCam.panY - dy;
          popCanvas.classList.add("is-dragging", "is-interacting");
        }

        if (moved) {
          popmapCam.panX = basePanX + dx;
          popmapCam.panY = basePanY + dy;
          clampPopmapCamera(popmapCam.stageW, popmapCam.stageH);
          paintPopularityCanvas();
        }
      });

      function finishPopmapPointer(ev) {
        if (!activePointers.has(ev.pointerId) && !dragging) return;
        var wasPinching = activePointers.size >= 2;
        activePointers.delete(ev.pointerId);

        if (wasPinching) {
          suppressClickUntil = performance.now() + 280;
          if (activePointers.size === 1) {
            var rem = Array.from(activePointers.values())[0];
            if (isPopmapTransformed()) {
              dragging = true;
              moved = false;
              startClientX = rem.x;
              startClientY = rem.y;
              basePanX = popmapCam.panX;
              basePanY = popmapCam.panY;
            } else {
              dragging = false;
              moved = false;
              popCanvas.classList.remove("is-dragging", "is-interacting");
            }
            return;
          }
          dragging = false;
          moved = false;
          popCanvas.classList.remove("is-dragging", "is-interacting");
          return;
        }

        if (dragging && moved) {
          suppressClickUntil = performance.now() + 280;
        }
        dragging = false;
        moved = false;
        if (activePointers.size === 0) {
          popCanvas.classList.remove("is-dragging", "is-interacting");
        }
      }

      window.addEventListener("pointerup", finishPopmapPointer);
      window.addEventListener("pointercancel", finishPopmapPointer);

      // Touch pinch & zoomed 1-finger pan guard (prevents browser pinch-zoom and supports TouchEvent-only dispatch)
      popCanvas.addEventListener("touchstart", function (ev) {
        if (ev.touches.length >= 2) {
          stopPopmapTween();
          popCanvas.classList.add("is-interacting");
          if (activePointers.size < 2) {
            var t0 = ev.touches[0];
            var t1 = ev.touches[1];
            rawTouchPrevDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
            rawTouchPrevMid = popmapLocalXY((t0.clientX + t1.clientX) * 0.5, (t0.clientY + t1.clientY) * 0.5);
          }
          rawTouchStart = null;
        } else if (ev.touches.length === 1 && isPopmapTransformed() && activePointers.size === 0) {
          var t = ev.touches[0];
          rawTouchStart = { x: t.clientX, y: t.clientY, panX: popmapCam.panX, panY: popmapCam.panY, moved: false };
        } else {
          rawTouchStart = null;
        }
      }, { passive: true });

      popCanvas.addEventListener("touchmove", function (ev) {
        if (ev.touches.length >= 2) {
          ev.preventDefault();
          if (activePointers.size < 2) {
            var t0 = ev.touches[0];
            var t1 = ev.touches[1];
            var dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
            var mid = popmapLocalXY((t0.clientX + t1.clientX) * 0.5, (t0.clientY + t1.clientY) * 0.5);
            if (rawTouchPrevDist > 8 && dist > 8 && rawTouchPrevMid) {
              var prevZ = popmapCam.zoom;
              var nextZ = Math.max(POPMAP_MIN_ZOOM, Math.min(POPMAP_MAX_ZOOM, prevZ * (dist / rawTouchPrevDist)));
              var ratio = nextZ / prevZ;
              popmapCam.panX = mid[0] - (rawTouchPrevMid[0] - popmapCam.panX) * ratio;
              popmapCam.panY = mid[1] - (rawTouchPrevMid[1] - popmapCam.panY) * ratio;
              popmapCam.zoom = nextZ;
              clampPopmapCamera(popmapCam.stageW, popmapCam.stageH);
              paintPopularityCanvas();
              suppressClickUntil = performance.now() + 280;
            }
            rawTouchPrevDist = dist;
            rawTouchPrevMid = mid;
          }
          return;
        }
        if (ev.touches.length === 1 && isPopmapTransformed()) {
          if (activePointers.size > 0) {
            if (dragging && moved) ev.preventDefault();
            return;
          }
          if (rawTouchStart) {
            var tc = ev.touches[0];
            var dx = tc.clientX - rawTouchStart.x;
            var dy = tc.clientY - rawTouchStart.y;
            if (!rawTouchStart.moved && Math.hypot(dx, dy) > POPMAP_DRAG_THRESHOLD_PX) {
              rawTouchStart.moved = true;
            }
            if (rawTouchStart.moved) {
              ev.preventDefault();
              popmapCam.panX = rawTouchStart.panX + dx;
              popmapCam.panY = rawTouchStart.panY + dy;
              clampPopmapCamera(popmapCam.stageW, popmapCam.stageH);
              paintPopularityCanvas();
              suppressClickUntil = performance.now() + 280;
            }
          }
        }
      }, { passive: false });

      popCanvas.addEventListener("touchend", function (ev) {
        if (ev.touches.length === 0) {
          rawTouchPrevDist = 0;
          rawTouchPrevMid = null;
          rawTouchStart = null;
          if (activePointers.size === 0) {
            popCanvas.classList.remove("is-interacting");
          }
        }
      }, { passive: true });

      popCanvas.addEventListener("pointermove", function (ev) {
        if (ev.pointerType === "touch" || (dragging && moved) || activePointers.size >= 2) return;
        var hit = findNearestPopmapNode(ev.clientX, ev.clientY);
        var nextId = hit ? hit.node.id : null;
        popCanvas.classList.toggle("is-node-hovered", Boolean(hit));
        if (nextId !== state.popmapHoverId) {
          state.popmapHoverId = nextId;
          paintPopularityCanvas();
        }
      });

      popCanvas.addEventListener("pointerleave", function () {
        popCanvas.classList.remove("is-node-hovered");
        if (state.popmapHoverId !== null) {
          state.popmapHoverId = null;
          paintPopularityCanvas();
        }
      });

      popCanvas.addEventListener("wheel", function (ev) {
        ev.preventDefault();
        stopPopmapTween();
        var loc = popmapLocalXY(ev.clientX, ev.clientY);
        var mult = ev.deltaMode === 1 ? 18 : (ev.deltaMode === 2 ? 120 : 1);
        var isPinch = ev.ctrlKey || ev.metaKey;

        if (!isPinch && ev.shiftKey && Math.abs(ev.deltaX) < 0.5) {
          popmapCam.panX -= ev.deltaY * mult;
          clampPopmapCamera(popmapCam.stageW, popmapCam.stageH);
          paintPopularityCanvas();
          return;
        }

        var dLog = -ev.deltaY * mult * (isPinch ? 0.0085 : 0.0026);
        if (Math.abs(dLog) > 1e-6) {
          zoomPopmapAtPoint(popmapCam.zoom * Math.exp(dLog), loc[0], loc[1], 0);
        }

        var wHit = findNearestPopmapNode(ev.clientX, ev.clientY);
        var wNext = wHit ? wHit.node.id : null;
        popCanvas.classList.toggle("is-node-hovered", Boolean(wHit));
        if (wNext !== state.popmapHoverId) {
          state.popmapHoverId = wNext;
          paintPopularityCanvas();
        }
      }, { passive: false });

      popCanvas.addEventListener("dblclick", function (ev) {
        if (performance.now() < suppressClickUntil) return;
        var hit = findNearestPopmapNode(ev.clientX, ev.clientY);
        if (hit) return;
        ev.preventDefault();
        if (isPopmapTransformed()) {
          resetPopmapCamera(true);
        } else {
          var loc = popmapLocalXY(ev.clientX, ev.clientY);
          zoomPopmapAtPoint(popmapCam.zoom * 2, loc[0], loc[1], 200);
        }
      });

      popCanvas.addEventListener("click", function (ev) {
        if (performance.now() < suppressClickUntil) {
          suppressClickUntil = 0;
          ev.preventDefault();
          ev.stopPropagation();
          return;
        }
        var hit = findNearestPopmapNode(ev.clientX, ev.clientY);
        if (!hit) {
          state.popmapPinnedId = null;
          paintPopularityCanvas();
          return;
        }
        if (state.popmapPinnedId !== hit.node.id) {
          state.popmapPinnedId = hit.node.id;
          paintPopularityCanvas();
          return;
        }
        var targetUrl = (hit.stat && hit.stat.url) || ("https://musicmap.btribble.com/?track=" + encodeURIComponent(hit.node.id));
        window.open(targetUrl, "_blank", "noopener,noreferrer");
      });
    }

    if (popCard) {
      popCard.addEventListener("keydown", function (ev) {
        var tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : "";
        if (tag === "input" || tag === "textarea" || tag === "select") return;
        if ((ev.key === "Escape" || ev.key === "0") && isPopmapTransformed()) {
          ev.preventDefault();
          resetPopmapCamera(true);
          return;
        }
        if (ev.target === popCanvas && (ev.key === "+" || ev.key === "=")) {
          ev.preventDefault();
          zoomPopmapAtPoint(popmapCam.zoom * 1.6, (popmapCam.stageW || 800) * 0.5, (popmapCam.stageH || 356) * 0.5, 180);
          return;
        }
        if (ev.target === popCanvas && (ev.key === "-" || ev.key === "_")) {
          ev.preventDefault();
          var nz = popmapCam.zoom / 1.6;
          if (nz <= 1.03) resetPopmapCamera(true);
          else zoomPopmapAtPoint(nz, (popmapCam.stageW || 800) * 0.5, (popmapCam.stageH || 356) * 0.5, 180);
        }
      });
    }

    // Music Map Hot List filter tabs (All / Played / Starred / Downloaded)
    document.querySelectorAll("[data-hotlist-filter]").forEach(function (tab) {
      tab.addEventListener("click", function () {
        var f = tab.getAttribute("data-hotlist-filter");
        if (!f || f === state.hotlistFilter) return;
        state.hotlistFilter = f;
        document.querySelectorAll("[data-hotlist-filter]").forEach(function (t) {
          var active = t === tab;
          t.classList.toggle("active", active);
          t.setAttribute("aria-selected", active ? "true" : "false");
        });
        if (state.lastHotlist) {
          renderMusicMapHotlist(state.lastHotlist);
        }
      });
    });

    // Dwell Time Buckets scope tabs (window vs all)
    document.querySelectorAll("[data-dwell-scope]").forEach(function (tab) {
      tab.addEventListener("click", function () {
        var sc = tab.getAttribute("data-dwell-scope");
        if (!sc || sc === state.dwellScope) return;
        state.dwellScope = sc;
        syncDwellScopeButtons();
        loadDwellBuckets(state.loadSeq, false).then(function () {
          scheduleWarmPrefetch();
        });
      });
    });

    // Sangha Looper Waitlist scope tabs + Copy BCC emails + Export CSV
    document.querySelectorAll("[data-sangha-scope]").forEach(function (tab) {
      tab.addEventListener("click", function () {
        var sc = tab.getAttribute("data-sangha-scope");
        if (!sc || sc === state.sanghaScope) return;
        state.sanghaScope = sc;
        syncSanghaScopeButtons();
        if (state.lastSanghaWaitlist) {
          renderSanghaWaitlist(state.lastSanghaWaitlist);
        }
      });
    });

    var copyBccBtn = document.getElementById("sangha-copy-bcc-btn");
    if (copyBccBtn) {
      copyBccBtn.addEventListener("click", function () {
        copySanghaBccEmails();
      });
    }

    var exportCsvBtn = document.getElementById("sangha-export-csv-btn");
    if (exportCsvBtn) {
      exportCsvBtn.addEventListener("click", function () {
        exportSanghaCsv();
      });
    }

    // Groove Explorer Max for Live Waitlist scope tabs + Copy BCC emails + Export CSV
    document.querySelectorAll("[data-ge-scope]").forEach(function (tab) {
      tab.addEventListener("click", function () {
        var sc = tab.getAttribute("data-ge-scope");
        if (!sc || sc === state.geScope) return;
        state.geScope = sc;
        syncGeScopeButtons();
        if (state.lastGeWaitlist) {
          renderGeWaitlist(state.lastGeWaitlist);
        }
      });
    });

    var geCopyBccBtn = document.getElementById("ge-copy-bcc-btn");
    if (geCopyBccBtn) {
      geCopyBccBtn.addEventListener("click", function () {
        copyGeBccEmails();
      });
    }

    var geExportCsvBtn = document.getElementById("ge-export-csv-btn");
    if (geExportCsvBtn) {
      geExportCsvBtn.addEventListener("click", function () {
        exportGeCsv();
      });
    }

    // Mailing List topic + scope tabs + Copy BCC emails + Export CSV
    document.querySelectorAll("[data-gigs-topic]").forEach(function (tab) {
      tab.addEventListener("click", function () {
        var tp = tab.getAttribute("data-gigs-topic");
        if (!tp || tp === state.gigsTopic) return;
        state.gigsTopic = tp;
        syncGigsScopeButtons();
        if (state.lastGigsList) {
          renderGigsList(state.lastGigsList);
        }
      });
    });

    document.querySelectorAll("[data-gigs-scope]").forEach(function (tab) {
      tab.addEventListener("click", function () {
        var sc = tab.getAttribute("data-gigs-scope");
        if (!sc || sc === state.gigsScope) return;
        state.gigsScope = sc;
        syncGigsScopeButtons();
        if (state.lastGigsList) {
          renderGigsList(state.lastGigsList);
        }
      });
    });

    var gigsCopyBccBtn = document.getElementById("gigs-copy-bcc-btn");
    if (gigsCopyBccBtn) {
      gigsCopyBccBtn.addEventListener("click", function () {
        copyGigsBccEmails();
      });
    }

    var gigsExportCsvBtn = document.getElementById("gigs-export-csv-btn");
    if (gigsExportCsvBtn) {
      gigsExportCsvBtn.addEventListener("click", function () {
        exportGigsCsv();
      });
    }

    // Per-page filter input + inline clear button
    var filterInput = document.getElementById("page-filter-input");
    var filterClear = document.getElementById("page-filter-clear");
    if (filterInput && filterClear) {
      filterInput.addEventListener("input", function () {
        state.pageFilter = filterInput.value || "";
        filterClear.hidden = state.pageFilter.length === 0;
        if (state.lastData) {
          renderPagesList(state.lastData);
          if (renderedVisitorPanelsSig) renderedVisitorPanelsSig.pageFilter = state.pageFilter;
        }
      });
      filterClear.addEventListener("click", function () {
        filterInput.value = "";
        state.pageFilter = "";
        filterClear.hidden = true;
        if (state.lastData) {
          renderPagesList(state.lastData);
          if (renderedVisitorPanelsSig) renderedVisitorPanelsSig.pageFilter = "";
        }
        filterInput.focus();
      });
    }

    // Drawer 3-way dismissal (scrim click, close button, Escape key)
    var scrim = document.getElementById("drawer-scrim");
    var drawerClose = document.getElementById("drawer-close-btn");
    if (scrim) scrim.addEventListener("click", closePageDrawer);
    if (drawerClose) drawerClose.addEventListener("click", closePageDrawer);

    document.addEventListener("click", function (ev) {
      if (popover && !popover.hidden && !popover.contains(ev.target) && ev.target !== avatarBtn) {
        closeAccountPopover();
      }
    });

    window.addEventListener("resize", function () {
      renderedVisitorPanelsSig = null;
      popmapCam.stageDirty = true;
      if (state.lastData) {
        var trendSvg = document.getElementById("trend-chart-svg");
        var trendReadout = document.getElementById("trend-chart-readout");
        if (trendSvg && !trendSvg.hidden) {
          renderMainTrendChart(trendSvg, trendReadout, state.lastData);
          renderedVisitorPanelsSig = {
            data: state.lastData,
            rangeKey: state.lastDataRange,
            siteKey: state.lastDataSite,
            granularity: state.granularity,
            pageFilter: state.pageFilter
          };
        }
      }
      if (catalogGeometryCache) {
        paintPopularityCanvas();
      }
    }, { passive: true });

    document.addEventListener("keydown", function (ev) {
      if (ev.key === "Escape") {
        var drawer = document.getElementById("page-detail-drawer");
        if (drawer && !drawer.hidden) {
          closePageDrawer();
          return;
        }
        if (popover && !popover.hidden) {
          closeAccountPopover();
        }
      }
    });
  }

  // Boot initialization
  function hydrateStaticTimezoneLabels() {
    var now = new Date();
    var subEl = document.getElementById("active-scope-subtitle");
    if (subEl) {
      subEl.textContent = "All 3 properties · Last 7 days · " + formatLocalZoneSubtitle(now);
    }
    var trendTzEl = document.getElementById("trend-tz-label");
    if (trendTzEl) {
      trendTzEl.textContent = getLocalShortZone(now);
      trendTzEl.title = getLocalTimeZoneId();
    }
    var drawerHoursHeading = document.getElementById("drawer-hours-heading");
    if (drawerHoursHeading) {
      drawerHoursHeading.textContent = "Active hours (" + getLocalShortZone(now) + ")";
    }
  }

  function init() {
    var explicitOwner = applyUrlOwnerParam();
    syncDeviceStatusPill();
    syncAudienceModeUI();
    if (explicitOwner !== null) {
      enrollOwnerSessionRemote(explicitOwner);
    }
    hydrateStaticTimezoneLabels();
    wireControls();
    try {
      var saved = localStorage.getItem(SESSION_STORAGE_KEY);
      if (saved) {
        var parsed = JSON.parse(saved);
        if (parsed && (parsed.v === 1 || parsed.v === 2) && parsed.token && Array.isArray(parsed.sites)) {
          parsed.sites = normalizeSites(parsed.sites);
          enterSignedInState(parsed);
          document.documentElement.dataset.bootReady = "1";
          return;
        }
      }
    } catch (_) {}
    document.documentElement.dataset.bootReady = "1";
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
