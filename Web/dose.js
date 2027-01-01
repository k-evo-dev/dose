// Dose : applique les options de l'appli sur le site officiel d'Instagram.
// L'appli fournit window.__doseConfig avant chaque page, puis appelle window.__dose.apply(config).
(function () {
  // Mots affichés par Instagram. À compléter si une pub ou une suggestion passe.
  var AD_WORDS = ["sponsorisé", "sponsorisée", "sponsored", "publicité", "partenariat rémunéré sponsorisé"];
  var SUGGESTION_WORDS = ["suggestions pour vous", "suggestion pour vous", "suggéré pour vous", "suggérée pour vous",
    "suggested for you", "suggested posts", "publications suggérées"];
  var FOLLOW_WORDS = ["suivre", "follow"];
  var CREATE_WORDS = ["nouvelle publication", "nouveau post", "créer", "new post", "create"];

  function clean(text) {
    return (text || "").replace(/[\u200b-\u200f\u2060\ufeff\u00ad]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  }

  function reelId(path) {
    var m = path.match(/^\/(?:[\w.]+\/)?reels?\/([\w-]+)\/?$/);
    return m && m[1] !== "audio" ? m[1] : null;
  }

  // Adresse vers laquelle rediriger, ou null. `first` : le Reel ouvert en premier.
  function redirect(path, config, first) {
    if (/^\/explore\/?$/.test(path) && config.suggestions) return "/explore/search/";
    if (config.reels === "all") return null;
    if (/^\/reels\/?$/.test(path) || /^\/reels\/audio\//.test(path)) return "/";
    var id = reelId(path);
    if (!id) return null;
    if (config.reels === "block") return "/";
    return first && first !== id ? "/reel/" + first + "/" : null;
  }

  // Pourquoi masquer une publication, ou null. `texts` : petits textes de la publication.
  function reason(post, config) {
    var has = function (words) {
      return post.texts.some(function (t) { return words.indexOf(t) >= 0; });
    };
    if (config.ads && (post.adLink || has(AD_WORDS))) return "ad";
    // Dans le fil, un bouton « Suivre » signale un compte que l'on ne suit pas.
    if (config.suggestions && post.home && (has(SUGGESTION_WORDS) || has(FOLLOW_WORDS))) return "suggestion";
    if (config.reels === "block" && post.reelLink) return "reel";
    return null;
  }

  // Quelle case de la barre du bas est le « + » ? `cells` : { links, labels, icon }. Rend son numéro, ou -1.
  function createCell(cells) {
    var find = function (test) {
      var found = cells.map(function (c, i) { return test(c) ? i : -1; }).filter(function (i) { return i >= 0; });
      return found.length === 1 ? found[0] : -1;
    };
    var named = find(function (c) {
      return c.links.some(function (l) { return /^\/create\//.test(l); }) ||
        c.labels.some(function (l) { return CREATE_WORDS.indexOf(l) >= 0; });
    });
    if (named >= 0 || cells.length < 4) return named;
    // Autre langue : le « + » est la seule icône qui ne mène à aucune page.
    return find(function (c) { return c.icon && !c.links.some(function (l) { return /^\/./.test(l) || l === "/"; }); });
  }

  function palette(hex) {
    var n = parseInt(hex.slice(1), 16);
    var bg = [n >> 16 & 255, n >> 8 & 255, n & 255];
    var light = (0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2]) > 140;
    var ink = light ? [20, 16, 28] : [248, 246, 252];
    var mix = function (part) {
      return bg.map(function (c, i) { return Math.round(c + (ink[i] - c) * part); }).join(", ");
    };
    return {
      "--ig-primary-background": mix(0), "--ig-elevated-background": mix(0), "--ig-banner-background": mix(0),
      "--ig-secondary-background": mix(0.06), "--ig-highlight-background": mix(0.08),
      "--ig-dropdown-background": mix(0.06), "--ig-bubble-background": mix(0.06),
      "--ig-elevated-highlight-background": mix(0.1), "--ig-secondary-button-background": mix(0.1),
      "--ig-separator": mix(0.16), "--ig-elevated-separator": mix(0.16), "--ig-stroke": mix(0.18),
      "--ig-primary-text": mix(1), "--ig-secondary-text": mix(0.68), "--ig-tertiary-text": mix(0.5)
    };
  }

  if (typeof module !== "undefined") {
    module.exports = { redirect: redirect, reason: reason, palette: palette, reelId: reelId, clean: clean, createCell: createCell };
    return;
  }
  if (!/(^|\.)instagram\.com$/.test(location.hostname)) return;
  if (window.__dose) return;

  var config = window.__doseConfig ||
    { reels: "single", ads: true, suggestions: true, grey: false, color: null, videosLeft: true, paused: false };
  var firstReel = null;
  var dirty = true;
  var lastPage = "";
  var colored = [];
  var watched = new WeakMap(); // vidéo -> { src, seconds, at }

  function send(message) {
    try { window.webkit.messageHandlers.dose.postMessage(message); } catch (e) { /* hors de l'appli */ }
  }

  // --- Apparence et éléments masqués ---

  // Barre du bas en verre : capsule flottante, translucide, aux couleurs du thème.
  var GLASS =
    "[data-dose-bar=clear]{background:none!important;border:0!important;box-shadow:none!important;pointer-events:none!important}" +
    "[data-dose-bar=glass]{pointer-events:auto!important;left:20px!important;right:20px!important;bottom:max(8px,calc(env(safe-area-inset-bottom,0px) - 12px))!important;" +
      "width:auto!important;height:58px!important;min-height:0!important;padding:0!important;margin:0!important;border:0!important;border-radius:29px!important;overflow:hidden!important;" +
      "background:linear-gradient(rgba(var(--ig-primary-background),.5),rgba(var(--ig-primary-background),.28))!important;" +
      "-webkit-backdrop-filter:blur(10px) saturate(190%);backdrop-filter:blur(10px) saturate(190%);" +
      "box-shadow:inset 0 1.5px 1px -0.5px rgba(255,255,255,.75),inset 0 -1.5px 1px -0.5px rgba(255,255,255,.35)," +
      "inset 0 0 0 .75px rgba(255,255,255,.3),0 0 0 .5px rgba(0,0,0,.1),0 8px 28px rgba(0,0,0,.2)!important}" +
    "[data-dose-bar=glass] [data-dose-bar]{pointer-events:auto!important;width:100%!important;height:58px!important;" +
      "margin:0!important;padding:0!important}" +
    "[data-dose-bar=row]{display:flex!important;flex-direction:row!important;align-items:stretch!important;" +
      "box-sizing:border-box!important;padding:0 8px!important}" +
    // Chaque case prend la même largeur, avec son icône au milieu.
    "[data-dose-bar=row]>*,[data-dose-bar=row] [data-dose-wrap]{display:flex!important;flex:1 1 0!important;" +
      "flex-direction:row!important;align-items:center!important;justify-content:center!important;align-self:stretch!important;" +
      "min-width:0!important;width:auto!important;height:auto!important;margin:0!important;padding:0!important;" +
      "top:auto!important;bottom:auto!important;transform:none!important}" +
    "[data-dose-cell=create]>:not([data-dose-search]),[data-dose-bar=row]>[data-dose-cell=explore]," +
      "[data-dose-bar=row]>[data-dose-cell=empty]{display:none!important}" +
    "[data-dose-search]{display:flex;flex:1;align-self:stretch;align-items:center;justify-content:center;min-height:44px;" +
      "color:rgb(var(--ig-primary-text))!important;-webkit-tap-highlight-color:transparent}";

  var style = document.createElement("style");
  function paint() {
    var css = "[data-dose-hide]{height:0!important;min-height:0!important;margin:0!important;padding:0!important;" +
      "border:0!important;overflow:hidden!important;visibility:hidden!important}";
    css += GLASS;
    if (config.reels !== "all") css += "a[href='/reels/'],[data-dose-bar=row]>[data-dose-cell=reels]{display:none!important}";
    if (config.grey) css += "img,video{filter:grayscale(1)!important}";
    if (!config.videosLeft) css += "video:not([data-dose-ok]){filter:blur(24px)!important}";
    style.textContent = css;

    var root = document.documentElement;
    colored.forEach(function (name) { root.style.removeProperty(name); });
    colored = [];
    if (config.color) {
      var colors = palette(config.color);
      colored = Object.keys(colors);
      colored.forEach(function (name) { root.style.setProperty(name, colors[name], "important"); });
    }
  }

  function smallTexts(root) {
    var texts = [];
    var nodes = root.querySelectorAll("span,a,h2,h3,button,[role=button]");
    for (var i = 0; i < nodes.length && i < 80; i++) {
      var t = nodes[i].textContent;
      if (t && t.length <= 40) texts.push(clean(t));
    }
    return texts;
  }

  function mark(node, why) {
    if (why) {
      if (node.getAttribute("data-dose-hide") !== why) node.setAttribute("data-dose-hide", why);
    } else if (node.hasAttribute("data-dose-hide")) {
      node.removeAttribute("data-dose-hide");
    }
  }

  // Repère la barre du bas à partir de ses liens, car ses classes changent souvent.
  function dock() {
    var row = document.querySelector("[data-dose-bar=row]");
    if (!row) {
      var links = document.querySelectorAll("a[href='/explore/'],a[href='/reels/'],a[href^='/direct/'],a[href^='/create/']");
      for (var i = 0; i < links.length && !row; i++) row = inBar(links[i]);
      if (!row) return;
      row.setAttribute("data-dose-bar", "row");
      var glass = false;
      for (var n = row.parentElement; n && n !== document.body && n.offsetHeight < 90; n = n.parentElement) {
        var isGlass = !glass && getComputedStyle(n).position === "fixed";
        glass = glass || isGlass;
        n.setAttribute("data-dose-bar", isGlass ? "glass" : "clear");
      }
    }
    var cells = [].slice.call(row.children);
    var plus = createCell(cells.map(function (cell) {
      var own = function (selector, name) {
        return [].filter.call(cell.querySelectorAll(selector), function (e) { return !e.closest("[data-dose-search]"); })
          .map(function (e) { return e.getAttribute(name) || ""; });
      };
      return {
        links: own("a", "href"), icon: own("svg", "class").length > 0,
        labels: own("[aria-label]", "aria-label").concat([].map.call(cell.querySelectorAll("svg title"), function (t) {
          return t.textContent;
        })).map(clean)
      };
    }));
    cells.forEach(function (cell, i) {
      var role = i === plus ? "create" : cell.querySelector("a[href='/reels/']") ? "reels" :
        plus >= 0 && cell.querySelector("a[href='/explore/']") ? "explore" :
        cell.querySelector("svg,img,canvas,a,button,[role=button]") ? null : "empty";
      var search = cell.querySelector("[data-dose-search]");
      if (role !== "create" && search) search.remove();
      if (role === "create" && !search) cell.appendChild(searchTab());
      if (!role) cell.removeAttribute("data-dose-cell");
      else if (cell.getAttribute("data-dose-cell") !== role) cell.setAttribute("data-dose-cell", role);
      // De la case jusqu'à l'icône, tout est centré : les icônes s'alignent et toute la case se touche.
      var icon = cell.querySelector("svg,img");
      for (var w = icon && icon.parentElement; w && w !== cell; w = w.parentElement) {
        var box = w.getBoundingClientRect();
        var small = w.childElementCount > 1 && !w.matches("a,button,[role=button]") && box.width <= 40; // photo, pastille
        if (!small && !w.closest("[data-dose-search]")) w.setAttribute("data-dose-wrap", "");
      }
    });
    var tab = row.querySelector("[data-dose-search] svg");
    if (tab) tab.setAttribute("stroke-width", /^\/explore\//.test(location.pathname) ? "3" : "2");
  }

  // L'onglet Recherche qui prend la place du « + ».
  function searchTab() {
    var tab = document.createElement("a");
    tab.setAttribute("data-dose-search", "");
    tab.setAttribute("aria-label", "Rechercher");
    tab.href = "/explore/search/";
    var ns = "http://www.w3.org/2000/svg";
    var icon = document.createElementNS(ns, "svg");
    var set = function (node, values) {
      Object.keys(values).forEach(function (k) { node.setAttribute(k, values[k]); });
      return node;
    };
    set(icon, { width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 2,
      "stroke-linecap": "round", "aria-hidden": "true" });
    icon.appendChild(set(document.createElementNS(ns, "circle"), { cx: 10.5, cy: 10.5, r: 8.5 }));
    icon.appendChild(set(document.createElementNS(ns, "path"), { d: "M16.6 16.6 22 22" }));
    tab.appendChild(icon);
    return tab;
  }
  function inBar(link) {
    for (var n = link.parentElement, i = 0; n && i < 5; n = n.parentElement, i++) {
      if (n.childElementCount < 3) continue;
      var box = n.getBoundingClientRect();
      return box.height > 0 && box.height < 90 && box.bottom > innerHeight - 50 && box.width > innerWidth * 0.8 ? n : null;
    }
    return null;
  }

  function scan() {
    dock();
    var home = location.pathname === "/";
    var posts = document.querySelectorAll("article");
    posts.forEach(function (post) {
      mark(post, reason({
        home: home,
        texts: smallTexts(post),
        adLink: !!post.querySelector("a[href*='/ads/'],a[href*='ig_redirect']"),
        reelLink: !!post.querySelector("a[href*='/reel/']")
      }, config));
    });

    // Blocs « Suggestions pour vous » placés entre les publications.
    document.querySelectorAll("[data-dose-hide=block]").forEach(function (b) { mark(b, null); });
    if (!home || !config.suggestions || !posts.length) return;
    document.querySelectorAll("main span, main h2, main h3, main h4").forEach(function (title) {
      if (title.childElementCount || title.closest("article")) return;
      if (SUGGESTION_WORDS.indexOf(clean(title.textContent)) < 0) return;
      var block = title;
      while (block.parentElement && block.parentElement.tagName !== "MAIN" &&
             !block.parentElement.querySelector("article")) block = block.parentElement;
      mark(block, "block");
    });
  }

  // --- Vidéos : comptées après 3 secondes de lecture ---

  function playing(e) {
    var video = e.target;
    if (!video || video.tagName !== "VIDEO") return;
    var src = video.currentSrc || video.src;
    var seen = watched.get(video);
    if (!seen || seen.src !== src) {
      seen = { src: src, seconds: 0, at: video.currentTime, counted: false };
      watched.set(video, seen);
      video.removeAttribute("data-dose-ok");
    }
    if (config.paused || video.closest("[data-dose-hide]") || (!config.videosLeft && !seen.counted)) {
      video.pause();
      return;
    }
    var step = video.currentTime - seen.at;
    seen.at = video.currentTime;
    if (step > 0 && step < 1.5) seen.seconds += step;
    if (!seen.counted && seen.seconds >= 3) {
      seen.counted = true;
      video.setAttribute("data-dose-ok", "");
      send({ type: "video" });
    }
  }
  ["play", "playing", "timeupdate"].forEach(function (name) {
    document.addEventListener(name, playing, true); // ces évènements ne remontent pas : capture
  });

  // --- Un seul Reel : pas de passage au suivant ---

  function commentsUnder(node) {
    for (var n = node; n && n !== document.body && n.nodeType === 1; n = n.parentElement) {
      var flow = getComputedStyle(n).overflowY;
      if ((flow === "auto" || flow === "scroll") && n.scrollHeight > n.clientHeight + 1) {
        return !n.querySelector("video");
      }
    }
    return false;
  }
  function hold(e) {
    if (config.reels === "single" && reelId(location.pathname) && !commentsUnder(e.target)) e.preventDefault();
  }
  document.addEventListener("touchmove", hold, { passive: false, capture: true });
  document.addEventListener("wheel", hold, { passive: false, capture: true });

  // --- Suivi de la page : Instagram change d'adresse sans recharger ---

  function check() {
    var root = document.documentElement;
    if (!root) return;
    if (!style.isConnected) root.appendChild(style);

    var path = location.pathname;
    var id = reelId(path);
    var go = redirect(path, config, firstReel);
    if (go) {
      if (go !== path) location.replace(go);
      return;
    }
    firstReel = id;

    if (dirty) {
      dirty = false;
      scan();
    }
    var page = {
      type: "page", path: path, reel: !!id,
      noVideo: !!id && !config.videosLeft && !document.querySelector("video[data-dose-ok]")
    };
    var key = JSON.stringify(page);
    if (key !== lastPage) {
      lastPage = key;
      send(page);
    }
  }

  window.__dose = {
    apply: function (next) {
      config = next;
      dirty = true;
      paint();
      if (config.paused) document.querySelectorAll("video,audio").forEach(function (m) { m.pause(); });
      check();
    }
  };

  new MutationObserver(function () { dirty = true; })
    .observe(document, { childList: true, subtree: true, characterData: true });
  paint();
  check();
  setInterval(check, 300);
})();
