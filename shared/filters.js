// Calme : masque les flux de vidéos courtes sur les sites web officiels.
(function () {
  if (typeof window !== "undefined") {
    if (window.__calme) return;
    window.__calme = true;
  }

  // Renvoie { go: "adresse" } pour rediriger, { lock: true } pour figer le défilement.
  function rule(host, path) {
    if (/(^|\.)youtube\.com$/.test(host)) {
      var short = path.match(/^\/shorts\/([\w-]+)/);
      if (short) return { go: "/watch?v=" + short[1] };
      if (/^\/shorts\/?$/.test(path)) return { go: "/" };
    } else if (/(^|\.)instagram\.com$/.test(host)) {
      if (/^\/(reels|explore)(\/|$)/.test(path)) return { go: "/" };
      if (/^\/([\w.]+\/)?reel\/[\w-]+/.test(path)) return { lock: true };
    } else if (/(^|\.)tiktok\.com$/.test(host)) {
      if (/^\/@[\w.]+\/video\/\d+/.test(path)) return { lock: true };
      if (!/^\/(messages|login|signup)(\/|$)/.test(path)) return { go: "/messages" };
    } else if (/(^|\.)snapchat\.com$/.test(host)) {
      if (/^\/spotlight(\/|$)/.test(path)) return { go: "/" };
    } else if (/(^|\.)facebook\.com$/.test(host)) {
      if (/^\/(reel|reels|watch)(\/|$)/.test(path)) return { go: "/" };
    }
    return {};
  }

  if (typeof module !== "undefined") {
    module.exports = rule;
    return;
  }

  var css = {
    "youtube.com": [
      "ytm-reel-shelf-renderer",
      "ytd-reel-shelf-renderer",
      "ytd-rich-shelf-renderer[is-shorts]",
      "ytm-shorts-lockup-view-model",
      "ytm-pivot-bar-item-renderer:has(.pivot-shorts)",
      "a[href^='/shorts/']"
    ],
    "instagram.com": ["a[href='/reels/']", "a[href='/explore/']"],
    "facebook.com": ["a[href^='/reel/']", "a[href^='/watch']"],
    "snapchat.com": ["a[href*='spotlight']"]
  };

  var style = document.createElement("style");
  Object.keys(css).forEach(function (domain) {
    if (location.hostname.endsWith(domain)) {
      // Une règle par sélecteur : un sélecteur refusé n'annule pas les autres.
      style.textContent += css[domain]
        .map(function (s) { return s + "{display:none!important}"; })
        .join("\n");
    }
  });

  var locked = false;
  document.addEventListener("touchmove", function (e) {
    if (locked) e.preventDefault();
  }, { passive: false, capture: true });
  document.addEventListener("wheel", function (e) {
    if (locked) e.preventDefault();
  }, { passive: false, capture: true });

  function check() {
    if (!style.isConnected && document.documentElement) {
      document.documentElement.appendChild(style);
    }
    var r = rule(location.hostname, location.pathname);
    locked = !!r.lock;
    if (r.go) location.replace(r.go);
  }

  check();
  // Ces sites changent de page sans rechargement : on revérifie régulièrement.
  setInterval(check, 300);
})();
