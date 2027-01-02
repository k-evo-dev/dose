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

  // --- Qualité des vidéos ---

  // Le site reçoit la liste des qualités de chaque vidéo et en choisit souvent une basse.
  // On ne lui laisse que la meilleure, jusqu'à 1440p. `playable` : l'iPhone sait-il lire ce format ?
  function best(list, playable) {
    var good = list.filter(function (q) { return q.w && q.h && Math.min(q.w, q.h) <= 1440 && playable(q); });
    return good.sort(function (a, b) { return b.w * b.h - a.w * a.h || b.rate - a.rate; })[0] || null;
  }
  function bestManifest(xml, playable) {
    return xml.replace(/<AdaptationSet\b[\s\S]*?<\/AdaptationSet>/g, function (set) {
      var all = set.match(/<Representation\b[\s\S]*?<\/Representation>/g) || [];
      var read = function (text, name) { return (new RegExp("\\s" + name + "=\"([^\"]*)\"").exec(text) || ["", ""])[1]; };
      var top = best(all.map(function (r) {
        var tag = r.slice(0, r.indexOf(">"));
        return { text: r, w: +read(tag, "width"), h: +read(tag, "height"), rate: +read(tag, "bandwidth"),
          type: read(tag, "mimeType") + '; codecs="' + read(tag, "codecs") + '"' };
      }), playable);
      return top ? all.reduce(function (left, r) { return r === top.text ? left : left.replace(r, function () { return ""; }); }, set) : set;
    });
  }
  function bestVersions(list) {
    var top = best(list.map(function (v) { return { v: v, w: v && v.width, h: v && v.height, rate: v && v.bandwidth || 0 }; }),
      function () { return true; });
    return top ? [top.v] : list;
  }
  function sharpen(data, playable) {
    if (!data || typeof data !== "object") return data;
    Object.keys(data).forEach(function (key) {
      var value = data[key];
      if (typeof value === "string") {
        if (value.indexOf("<MPD") >= 0) data[key] = bestManifest(value, playable);
      } else if (key === "video_versions" && Array.isArray(value)) data[key] = bestVersions(value);
      else sharpen(value, playable);
    });
    return data;
  }

  if (typeof module !== "undefined") {
    module.exports = { redirect: redirect, reason: reason, palette: palette, reelId: reelId, clean: clean, createCell: createCell,
      sharpen: sharpen };
    return;
  }
  if (!/(^|\.)instagram\.com$/.test(location.hostname)) return;
  if (window.__dose) return;

  var canPlay = function (q) {
    var source = window.ManagedMediaSource || window.MediaSource;
    return !source || source.isTypeSupported(q.type);
  };
  var parse = JSON.parse, readJson = Response.prototype.json;
  JSON.parse = function (text) {
    var data = parse.apply(this, arguments);
    try { if (typeof text === "string" && /MPD|video_versions/.test(text)) sharpen(data, canPlay); } catch (e) { /* laissé tel quel */ }
    return data;
  };
  Response.prototype.json = function () {
    return readJson.call(this).then(function (data) {
      try { sharpen(data, canPlay); } catch (e) { /* laissé tel quel */ }
      return data;
    });
  };

  var config = window.__doseConfig ||
    { reels: "single", ads: true, suggestions: true, grey: false, color: null, videosLeft: true, paused: false };
  var firstReel = null;
  var dirty = true;
  var everything = true; // tout revérifier, sinon seulement les publications de `touched`
  var touched = new Set();
  var known = new WeakSet();
  var changes = 0;
  var lastPath = "";
  var lastPage = "";
  var colored = [];
  var watched = new WeakMap(); // vidéo -> { src, seconds, at }

  function send(message) {
    try { window.webkit.messageHandlers.dose.postMessage(message); } catch (e) { /* hors de l'appli */ }
  }

  // --- Apparence et éléments masqués ---

  // Barre du bas, aux mesures de la vraie appli : capsule de verre, pastille derrière le menu actif.
  // Celle du site est cachée : elle disparaît dans les messages.
  var GLASS =
    "[data-dose-old]{opacity:0!important;visibility:hidden!important;pointer-events:none!important}" +
    "[data-dose-old] *{visibility:hidden!important;pointer-events:none!important}" +
    "[data-dose-nav]{position:fixed;left:22px;right:22px;bottom:max(12px,calc(env(safe-area-inset-bottom,0px) - 11px));" +
      "height:64px;box-sizing:border-box;padding:0 5px;display:flex;border-radius:32px;overflow:hidden;" +
      "background:rgba(var(--ig-primary-background),.4);color:rgb(var(--ig-primary-text));" +
      "-webkit-backdrop-filter:blur(16px) saturate(190%);backdrop-filter:blur(16px) saturate(190%);" +
      "box-shadow:inset 0 0 0 1px rgba(var(--ig-primary-text),.16),inset 0 1px 1px rgba(255,255,255,.35),0 6px 24px rgba(0,0,0,.16)}" +
    "[data-dose-nav][hidden]{display:none}" +
    "[data-dose-nav]::before{content:'';position:absolute;top:5px;bottom:5px;border-radius:26px;" +
      "width:calc((100% - 10px)/var(--dose-tabs,4));left:calc(5px + (100% - 10px)/var(--dose-tabs,4)*var(--dose-tab,0));" +
      "background:rgba(var(--ig-primary-text),.16);transition:left .38s cubic-bezier(.3,1.25,.5,1)}" +
    "[data-dose-tab]{position:relative;flex:1 1 0;min-width:0;display:flex;align-items:center;justify-content:center;" +
      "color:inherit!important;text-decoration:none;-webkit-tap-highlight-color:transparent;-webkit-touch-callout:none}" +
    "[data-dose-tab] svg{width:26px;height:26px}" +
    "[data-dose-own]{fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}" +
    "[data-dose-tab][aria-current] [data-dose-own]{stroke-width:3}" +
    "[data-dose-tab] img{width:27px;height:27px;border-radius:50%;object-fit:cover}" +
    "[data-dose-tab][aria-current] img{box-shadow:0 0 0 2px currentColor}" +
    "[data-dose-tab] b{position:absolute;top:9px;left:calc(50% + 4px);min-width:17px;height:17px;box-sizing:border-box;padding:0 4px;" +
      "border-radius:9px;background:#ff3040;color:#fff;font:600 11px/17px -apple-system,sans-serif;text-align:center}" +
    "[data-dose-inbox] main{padding-bottom:96px!important}";

  // Passage d'un menu à l'autre : l'ancienne page reste affichée jusqu'à ce que la nouvelle soit prête,
  // puis les deux glissent. Les animations sont lancées dans `slide`.
  var MOVE =
    "[data-dose-move] [data-dose-nav]{view-transition-name:dose-bar}" +
    "::view-transition{background:rgb(var(--ig-primary-background))}" +
    "::view-transition-group(dose-bar){border-radius:31px;overflow:hidden;animation:none;" +
      "-webkit-backdrop-filter:blur(16px) saturate(190%);backdrop-filter:blur(16px) saturate(190%)}" +
    "::view-transition-old(dose-bar){display:none}::view-transition-new(dose-bar){animation:none}" +
    "::view-transition-old(root),::view-transition-new(root){animation:none;mix-blend-mode:normal}" +
    "@media (prefers-reduced-motion:reduce){[data-dose-nav]::before{transition:none}}";

  var style = document.createElement("style");
  function paint() {
    var css = "[data-dose-hide]{height:0!important;min-height:0!important;margin:0!important;padding:0!important;" +
      "border:0!important;overflow:hidden!important;visibility:hidden!important}";
    css += GLASS + MOVE + PROFILE;
    css += "[data-dose-stop]{display:none!important}[data-dose-end]::after{content:'Tu as tout vu. Tire vers le bas pour actualiser.';" +
      "display:block;padding:48px 32px 140px;text-align:center;font-size:15px;line-height:1.4;color:rgb(var(--ig-secondary-text))}";
    if (config.reels !== "all") css += "a[href='/reels/']{display:none!important}";
    css += "article,video{touch-action:manipulation}"; // pas de zoom au double appui
    css += "video[data-dose-fill]{object-fit:cover!important}";
    css += "[data-dose-typing]{position:relative;overflow:hidden;border-radius:18px}[data-dose-typing]::after{content:'';" +
      "position:absolute;inset:0;pointer-events:none;background:linear-gradient(100deg,transparent 20%,rgba(0,0,0,.5) 50%,transparent 80%);" +
      "transform:translateX(-100%);animation:dose-wave 1.5s ease-in-out infinite}@keyframes dose-wave{to{transform:translateX(100%)}}";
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

  // Des publications masquées ne prennent pas de place : Instagram croit le fil vide et en charge sans fin,
  // ce qui ralentit tout. Après plusieurs publications masquées à la suite, le chargement s'arrête.
  var HIDDEN_IN_A_ROW = 10;
  function endFeed(home, posts) {
    var row = 0;
    while (row < posts.length && posts[posts.length - 1 - row].hasAttribute("data-dose-hide")) row++;
    var last = posts[posts.length - 1];
    var main = last && last.closest("main");
    var done = home && main && row >= HIDDEN_IN_A_ROW;
    var old = document.querySelector("[data-dose-end]");
    if (old && (!done || old !== last.parentElement)) {
      old.removeAttribute("data-dose-end");
      document.querySelectorAll("[data-dose-stop]").forEach(function (n) { n.removeAttribute("data-dose-stop"); });
    }
    if (!done) return;
    last.parentElement.setAttribute("data-dose-end", "");
    for (var n = last; n !== main; n = n.parentElement) {
      for (var after = n.nextElementSibling; after; after = after.nextElementSibling) {
        if (!after.matches("article,nav,[data-dose-old]") && !after.querySelector("article,nav,[data-dose-old]")) {
          after.setAttribute("data-dose-stop", "");
        }
      }
    }
  }

  // --- Barre du bas ---

  var ICONS = {
    home: "<path d='M3 10.2 12 2.8l9 7.4V20a1.2 1.2 0 0 1-1.2 1.2H15v-6a3 3 0 0 0-6 0v6H4.2A1.2 1.2 0 0 1 3 20z'/>",
    reels: "<rect x='2.5' y='2.5' width='19' height='19' rx='5.5'/><path d='M10 8.600v6.800l5.6-3.400z' fill='currentColor'/>",
    direct: "<path d='M21.3 3.3H2.9l6.3 7.1 2.5 10.3zM9.2 10.4l6.3-3.6' />",
    search: "<circle cx='10.5' cy='10.5' r='8.5'/><path d='M16.6 16.6 22 22'/>",
    profile: "<circle cx='12' cy='12' r='9.8'/><circle cx='12' cy='9.7' r='3.4'/><path d='M5.9 19.300c1.1-2.7 3.4-4 6.1-4s5 1.3 6.1 4'/>"
  };
  var NAMES = { home: "Accueil", reels: "Reels", direct: "Messages", search: "Rechercher", profile: "Profil" };
  var nav = null, oldRow = null, lastBar = 0;
  var hrefs = { home: "/", reels: "/reels/", direct: "/direct/inbox/", profile: "" };
  var me = ""; // mon pseudo
  try { me = localStorage.getItem("dose-me") || ""; } catch (e) { /* stockage refusé */ }
  if (me) hrefs.profile = "/" + me + "/";

  function make(tag, attributes, html) {
    var node = document.createElement(tag);
    Object.keys(attributes || {}).forEach(function (k) { node.setAttribute(k, attributes[k]); });
    if (html) node.innerHTML = html;
    return node;
  }
  function svg(shape) { return "<svg data-dose-own viewBox='0 0 24 24' aria-hidden='true'>" + shape + "</svg>"; }

  // Les icônes de la barre sont celles du site, recopiées quand on les voit : au repos, et menu ouvert (« + »).
  var icons = {}, movedAt = Date.now(), settled = false;
  try { icons = parse(localStorage.getItem("dose-icons")) || {}; } catch (e) { /* stockage refusé */ }
  function learn(name, link) {
    var shape = link.querySelector("svg");
    if (!shape || Date.now() - movedAt < 1000) return; // le site n'a pas fini de changer de menu
    shape = shape.cloneNode(true);
    ["class", "style", "role", "aria-label"].forEach(function (a) { shape.removeAttribute(a); });
    shape.querySelectorAll("title").forEach(function (t) { t.remove(); });
    shape.setAttribute("aria-hidden", "true");
    var key = name + (currentTab() === name ? "+" : "");
    if (icons[key] === shape.outerHTML) return;
    icons[key] = shape.outerHTML;
    try { localStorage.setItem("dose-icons", JSON.stringify(icons)); } catch (e) { /* stockage refusé */ }
  }
  function drawIcons() {
    [].forEach.call(nav.children, function (a) {
      if (a.querySelector("img")) return;
      var name = a.getAttribute("data-dose-tab"), on = a.hasAttribute("aria-current");
      var shape = icons[on ? name + "+" : name] || icons[name] || icons[name + "+"] || svg(ICONS[name]);
      if (a.doseIcon === shape) return;
      a.doseIcon = shape;
      var old = a.querySelector("svg");
      if (old) old.remove();
      a.insertAdjacentHTML("afterbegin", shape);
    });
  }

  function pseudo(path) {
    var m = /^\/([\w.]+)\/$/.exec(path || "");
    return m && ["explore", "reels", "direct", "create", "accounts", "stories", "u", "p"].indexOf(m[1]) < 0 ? m[1] : "";
  }

  // Repère la barre du site à partir de ses liens, car ses classes changent souvent. Elle reste là, cachée :
  // elle donne mon profil, ma photo, les messages non lus et le bouton pour publier.
  function findOld() {
    if (oldRow && oldRow.isConnected) return;
    oldRow = null;
    var links = document.querySelectorAll("a[href='/explore/'],a[href='/reels/'],a[href^='/direct/'],a[href^='/u/direct/'],a[href^='/create/']");
    for (var i = 0; i < links.length && !oldRow; i++) {
      if (!links[i].closest("[data-dose-nav]")) oldRow = inBar(links[i]);
    }
    if (!oldRow) return;
    oldRow.setAttribute("data-dose-old", "");
    for (var n = oldRow.parentElement; n && n !== document.body && n.offsetHeight < 110; n = n.parentElement) {
      if (getComputedStyle(n).position === "fixed") { n.setAttribute("data-dose-old", ""); break; }
    }
  }

  function dock() {
    findOld();
    var photo = null, unread = null;
    if (oldRow) {
      lastBar = Date.now();
      oldRow.querySelectorAll("a[href]").forEach(function (a) {
        var path = a.getAttribute("href");
        var name = pseudo(path);
        if (path === "/") learn("home", a);
        else if (path === "/reels/") learn("reels", a);
        if (/^\/(u\/)?direct\//.test(path)) {
          learn("direct", a);
          hrefs.direct = path;
          unread = (a.textContent.match(/\d+\+?/) || [""])[0];
        } else if (name || path === "/u/profile/") {
          hrefs.profile = path;
          photo = a.querySelector("img");
          if (!photo) learn("profile", a);
          if (name && name !== me) {
            me = name;
            try { localStorage.setItem("dose-me", me); } catch (e) { /* stockage refusé */ }
          }
        }
      });
    }
    if (!nav) {
      nav = make("nav", { "data-dose-nav": "", "aria-label": "Menu" });
      nav.hidden = true;
    }
    if (!nav.isConnected) document.documentElement.appendChild(nav);
    var tabs = ["home"].concat(config.reels === "all" ? ["reels"] : [], ["direct", "search", "profile"]);
    if (nav.getAttribute("data-dose-nav") !== tabs.join()) {
      nav.setAttribute("data-dose-nav", tabs.join());
      nav.textContent = "";
      tabs.forEach(function (name) {
        nav.appendChild(make("a", { "data-dose-tab": name, "aria-label": NAMES[name] }));
      });
      document.documentElement.style.setProperty("--dose-tabs", tabs.length);
    }
    [].forEach.call(nav.children, function (a) {
      var name = a.getAttribute("data-dose-tab");
      var href = name === "search" ? searchPath() : hrefs[name] || "/accounts/login/";
      if (a.getAttribute("href") !== href) a.setAttribute("href", href);
    });
    var mine = nav.querySelector("[data-dose-tab=profile]");
    if (photo && photo.src && (!mine.querySelector("img") || mine.querySelector("img").src !== photo.src)) {
      mine.textContent = "";
      mine.appendChild(make("img", { src: photo.src, alt: "" }));
    }
    var direct = nav.querySelector("[data-dose-tab=direct]"), badge = direct.querySelector("b");
    if (unread !== null && (badge ? badge.textContent : "") !== unread) {
      if (badge) badge.remove();
      if (unread) { badge = make("b"); badge.textContent = unread; direct.appendChild(badge); }
    }
    showTab(currentTab());
    drawIcons();
    showNav();
  }

  // Visible dans la liste des messages, et partout où le site a la sienne. Pas dans une conversation : on y écrit.
  function showNav() {
    var path = location.pathname;
    var inbox = /^\/(u\/)?direct\/(inbox\/?)?$/.test(path);
    var hide = keyboard || /^\/(stories|accounts|challenge|auth_platform|create)\//.test(path) || /^\/(u\/)?direct\/t\//.test(path) ||
      !inbox && !(oldRow && oldRow.isConnected) && Date.now() - lastBar > 600;
    if (nav.hidden !== hide) nav.hidden = hide;
    document.documentElement.toggleAttribute("data-dose-inbox", inbox);
    var fixed = oldRow && oldRow.closest("[data-dose-old]:not([data-dose-old] [data-dose-old])");
    var level = fixed && parseInt(getComputedStyle(fixed).zIndex, 10);
    if (level) nav.style.zIndex = level; else if (!nav.style.zIndex) nav.style.zIndex = 2;
  }
  var keyboard = false; // l'appli nous dit quand le clavier est ouvert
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
      if (!everything && !touched.has(post) && known.has(post)) return; // déjà vue, et rien n'a changé
      known.add(post);
      mark(post, reason({
        home: home,
        texts: smallTexts(post),
        adLink: !!post.querySelector("a[href*='/ads/'],a[href*='ig_redirect']"),
        reelLink: !!post.querySelector("a[href*='/reel/']")
      }, config));
    });
    everything = false;
    touched = new Set();
    endFeed(home, posts);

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

  // --- Stories : passage d'une personne à l'autre trois fois plus rapide ---

  ["transitionrun", "animationstart"].forEach(function (name) {
    document.addEventListener(name, function (e) {
      var node = e.target;
      if (!/^\/stories\//.test(location.pathname) || !node.getAnimations) return;
      var box = node.getBoundingClientRect();
      if (box.width < innerWidth * 0.5 || box.height < 150) return; // la barre de progression garde sa vitesse
      node.getAnimations().forEach(function (a) { a.playbackRate = 3; });
    }, true);
  });

  // --- « En train d'écrire » : une vague plus foncée traverse la bulle ---

  // Instagram n'envoie pas le texte avant son envoi, seulement le fait que quelqu'un écrit.
  var TYPING = /^(.{1,40} )?(est )?(en train d'écrire|is typing|typing)( ?(…|\.\.\.))?$/;
  function typing() {
    var chat = /^\/(u\/)?direct\/t\//.test(location.pathname);
    var found = chat ? [].filter.call(document.querySelectorAll("main [aria-label],main span,main div"), function (n) {
      var name = n.getAttribute("aria-label");
      if (!name && (n.childElementCount || !/(…|\.\.\.)$/.test(n.textContent))) return false;
      return TYPING.test(clean(name || n.textContent).replace(/\u2019/g, "'"));
    }) : [];
    document.querySelectorAll("[data-dose-typing]").forEach(function (n) {
      if (found.indexOf(n) < 0) n.removeAttribute("data-dose-typing");
    });
    found.forEach(function (n) { if (!n.hasAttribute("data-dose-typing")) n.setAttribute("data-dose-typing", ""); });
  }

  // --- Vidéos plein cadre : pas de bandes sur les côtés ---

  // La vidéo remplit tout son cadre ; ce qui dépasse en haut et en bas est coupé, comme dans la vraie appli.
  function fill(video) {
    if (!video.videoWidth || video.videoWidth > video.videoHeight) return; // vidéo en largeur : rien à faire
    var frame = null;
    for (var n = video.parentElement, i = 0; n && n !== document.body && i < 8; n = n.parentElement, i++) {
      var size = n.getBoundingClientRect();
      if (size.width >= innerWidth * 0.97 && size.height >= 200) { frame = n; break; }
    }
    if (!frame) return; // petite vidéo, dans un message par exemple
    var box = frame.getBoundingClientRect();
    var height = Math.min(box.height, innerHeight);
    var key = Math.round(box.width) + "x" + Math.round(height);
    if (video.getAttribute("data-dose-fill") === key) return;
    var own = video.getBoundingClientRect();
    if (own.width < box.width - 2) {
      // Le site a rétréci la vidéo : on l'élargit, avec les cadres qui la serrent.
      for (var m = video; m !== frame; m = m.parentElement) {
        m.style.setProperty("width", "100%", "important");
        m.style.setProperty("max-width", "none", "important");
      }
      video.style.setProperty("height", Math.max(own.height, height) + "px", "important");
    }
    video.setAttribute("data-dose-fill", key);
  }

  // --- Le son activé sur une vidéo reste activé pour les suivantes ---

  var sound = false, touchedAt = 0;
  try { sound = sessionStorage.getItem("dose-sound") === "1"; } catch (e) { /* stockage refusé */ }
  // Seulement un vrai appui : faire défiler la page ne compte pas.
  document.addEventListener("click", function (e) { if (e.isTrusted) touchedAt = Date.now(); }, true);
  function onScreen(video) {
    var box = video.getBoundingClientRect();
    return box.width > 0 && box.top < innerHeight * 0.6 && box.bottom > innerHeight * 0.4;
  }
  function unmute(video) {
    if (!sound || !video.muted || config.paused || video.paused || !onScreen(video)) return;
    video.muted = false;
    if (!video.volume) video.volume = 1;
  }
  document.addEventListener("volumechange", function (e) {
    var video = e.target;
    if (video.tagName !== "VIDEO") return;
    if (Date.now() - touchedAt < 700 && onScreen(video)) { // c'est moi qui ai touché le bouton du son
      sound = !video.muted;
      try { sessionStorage.setItem("dose-sound", sound ? "1" : "0"); } catch (x) { /* stockage refusé */ }
    }
  }, true);
  // Le site coupe le son de chaque nouvelle vidéo : on le remet pour celle qui est à l'écran.
  function videos() {
    document.querySelectorAll("video").forEach(function (video) {
      fill(video);
      if (Date.now() - touchedAt > 700) unmute(video);
    });
  }

  // --- Barre du haut : réduite quand on descend ---

  var small = false, marks = new WeakMap(), turned = 0;
  document.addEventListener("scroll", function (e) {
    var node = e.target === document ? document.scrollingElement : e.target;
    if (!node || node.clientHeight < innerHeight * 0.5 || node.scrollHeight < node.clientHeight + 200) return;
    var y = node.scrollTop, from = marks.has(node) ? marks.get(node) : 0;
    if (y < 10) { marks.set(node, 0); return shrink(false); }
    if (Date.now() - turned < 400) return marks.set(node, y); // la page bouge pendant que la barre change
    if (small ? y > from : y < from) return marks.set(node, y); // même sens : on avance le repère
    if (Math.abs(y - from) > 30) { marks.set(node, y); shrink(y > from); }
  }, { capture: true, passive: true });
  function mine() { return document.documentElement.hasAttribute("data-dose-mine"); }
  function shrink(next) {
    next = next || mine(); // sur mon profil, le haut de l'écran est déjà pris
    if (small === next) return;
    small = next;
    turned = Date.now();
    send({ type: "bar", small: small });
  }

  // --- Deux appuis rapides sur une vidéo ou une photo : « J'aime » ---

  var LIKE = ["j'aime", "like"], LIKED = ["je n'aime plus", "unlike"];
  function label(svg) {
    var title = svg.querySelector("title");
    return clean(svg.getAttribute("aria-label") || title && title.textContent).replace(/\u2019/g, "'");
  }
  // La grande photo ou vidéo sous le doigt, ou null.
  function mediaAt(e) {
    var path = location.pathname;
    if (/^\/(stories|explore)\//.test(path)) return null;
    var post = e.target.closest("article");
    if (!post && !reelId(path) && !/^\/([\w.]+\/)?p\//.test(path) && !reelOverChat(e.target)) return null;
    var button = e.target.closest("button,[role=button],a");
    if (button && button.getBoundingClientRect().width < innerWidth * 0.5) return null; // son, flèches, compte…
    return [].find.call((post || document).querySelectorAll("video,img"), function (m) {
      var box = m.getBoundingClientRect();
      return box.width >= innerWidth * 0.5 && box.height >= 150 && e.clientX >= box.left && e.clientX <= box.right &&
        e.clientY >= box.top && e.clientY <= box.bottom;
    }) || null;
  }
  function heartNear(node) {
    return [].filter.call(node.querySelectorAll("svg"), function (svg) {
      // Les petits cœurs sont ceux des commentaires.
      return svg.getBoundingClientRect().width >= 20 && LIKE.concat(LIKED).indexOf(label(svg)) >= 0;
    })[0];
  }
  function like(media) {
    for (var n = media.parentElement; n && n !== document.body; n = n.parentElement) {
      var icon = heartNear(n);
      if (!icon) continue;
      if (LIKE.indexOf(label(icon)) >= 0) press(n, icon); // déjà aimée : on ne retire rien
      return true;
    }
    return false;
  }
  // Touche le vrai bouton « J'aime » du site : c'est lui qui l'enregistre sur le compte.
  // Le site change aussitôt l'icône. Sinon, on refait un appui complet, puis on prévient.
  function press(post, icon) {
    (icon.closest("button,[role=button]") || icon.parentElement).click();
    var missed = function () {
      var now = post.isConnected && heartNear(post);
      return now && LIKE.indexOf(label(now)) >= 0 ? now : null;
    };
    setTimeout(function () {
      var again = missed();
      if (!again) return;
      var box = again.getBoundingClientRect();
      ["pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach(function (type) {
        var Kind = type.indexOf("pointer") === 0 ? PointerEvent : MouseEvent;
        again.dispatchEvent(new Kind(type, { bubbles: true, cancelable: true, view: window, detail: 1,
          clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 }));
      });
      setTimeout(function () {
        if (missed()) note("Instagram n\u2019a pas enregistré ton J\u2019aime. Touche le cœur sous la publication.");
      }, 1500);
    }, 800);
  }
  function heart(x, y) {
    var box = document.createElement("div");
    box.style.cssText = "position:fixed;z-index:2147483647;pointer-events:none;width:96px;height:96px;left:" + (x - 48) + "px;top:" + (y - 48) + "px";
    box.innerHTML = "<svg viewBox='0 0 48 48' width='96' height='96'><defs><linearGradient id='dose-heart' x1='0' y1='1' x2='1' y2='0'>" +
      "<stop offset='0' stop-color='#ffb02e'/><stop offset='.45' stop-color='#ff2d6f'/><stop offset='1' stop-color='#c52bdc'/></linearGradient></defs>" +
      "<path fill='url(#dose-heart)' d='M34.6 3.1c-4.5 0-7.9 1.8-10.6 5.6-2.7-3.7-6.1-5.5-10.6-5.5C6 3.1 0 9.6 0 17.6c0 7.3 5.4 12 10.6 16.5.6.5 1.3 1.1 1.9 1.7l2.3 2c4.4 3.9 6.6 5.9 7.6 6.5.5.3 1.1.5 1.6.5s1.1-.2 1.6-.5c1-.6 2.8-2.2 7.8-6.8l2-1.8c.7-.6 1.3-1.2 2-1.7C42.7 29.6 48 25 48 17.6c0-8-6-14.5-13.4-14.5z'/></svg>";
    document.documentElement.appendChild(box);
    var tilt = "rotate(" + (Math.random() * 30 - 15) + "deg)";
    box.animate([
      { transform: tilt + " scale(0)", opacity: 1 },
      { transform: tilt + " scale(1.2)", opacity: 1, offset: 0.18 },
      { transform: tilt + " scale(1)", opacity: 1, offset: 0.3 },
      { transform: tilt + " scale(1)", opacity: 1, offset: 0.65 },
      { transform: "translateY(-90px) " + tilt + " scale(.9)", opacity: 0 }
    ], { duration: 900, easing: "ease-out" }).onfinish = function () { box.remove(); };
  }

  var tap = null; // premier appui, gardé un court instant au cas où un deuxième suit
  document.addEventListener("click", function (e) {
    if (!e.isTrusted || config.paused || !e.target.closest) return;
    var media = mediaAt(e);
    if (!media) return;
    e.preventDefault();
    e.stopPropagation();
    if (tap && Math.hypot(tap.x - e.clientX, tap.y - e.clientY) < 60) {
      clearTimeout(tap.timer);
      tap = null;
      if (like(media)) heart(e.clientX, e.clientY);
      return;
    }
    if (tap) clearTimeout(tap.timer);
    var target = e.target, x = e.clientX, y = e.clientY;
    tap = { x: x, y: y, timer: setTimeout(function () {
      tap = null; // un seul appui : on le rend au site
      target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window, detail: 1, clientX: x, clientY: y }));
    }, 280) };
  }, true);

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
  // Un Reel reçu en message peut s'ouvrir par-dessus la conversation, sans changer d'adresse.
  function reelOverChat(node) {
    if (!/^\/(u\/)?direct\//.test(location.pathname)) return false;
    return [].some.call(document.querySelectorAll("video"), function (video) {
      var box = video.getBoundingClientRect();
      if (box.height < innerHeight * 0.55 || box.bottom < innerHeight * 0.3 || box.top > innerHeight * 0.7) return false;
      for (var n = node; n && n !== document.body; n = n.parentElement) if (n.contains(video)) return true;
      return false;
    });
  }
  function hold(e) {
    if (config.reels === "all" || e.touches && e.touches.length > 1) return;
    if ((reelId(location.pathname) || reelOverChat(e.target)) && !commentsUnder(e.target)) e.preventDefault();
  }
  document.addEventListener("touchmove", hold, { passive: false, capture: true });
  document.addEventListener("wheel", hold, { passive: false, capture: true });

  // --- Mon profil, comme dans la vraie appli ---

  var EDIT = ["modifier le profil", "modifier profil", "edit profile"];
  var ARCHIVE = ["voir l'archive", "voir les archives", "view archive"];
  var NEW = ["nouveau", "nouvelle", "new"];
  var STORY = ["story", "votre story", "your story", "ajouter à la story", "add to story"];
  var GEAR = ["options", "paramètres", "réglages", "settings"];
  var PLUS = "<path d='M12 4v16M4 12h16'/>";
  var SHAPES = {
    down: "<path d='m6 9.500 6 6 6-6'/>",
    lock: "<rect x='4.5' y='10' width='15' height='11' rx='3'/><path d='M8 10V7a4 4 0 0 1 8 0v3'/>",
    gear: "<path d='M3 6h18M3 12h18M3 18h18'/>",
    people: "<circle cx='9.5' cy='8' r='4'/><path d='M2.5 20.5c.6-4 3.4-6 7-6s6.4 2 7 6M19 7v6M16 10h6'/>",
    heart: "<path d='M12 20.500C5 15.5 2.5 12.3 2.5 8.700A5 5 0 0 1 12 6.600a5 5 0 0 1 9.5 2.100c0 3.6-2.5 6.8-9.5 11.800z'/>",
    save: "<path d='M19.5 21 12 14.5 4.5 21V3h15z'/>",
    repost: "<path d='M4 12V8.500A3 3 0 0 1 7 5.500h11.500M15.5 2.500l3 3-3 3M20 12v3.500a3 3 0 0 1-3 3H5.500M8.5 21.500l-3-3 3-3'/>",
    post: "<rect x='3' y='3' width='18' height='18' rx='4'/><path d='M12 8v8M8 12h8'/>",
    story: "<circle cx='12' cy='12' r='9' stroke-dasharray='4 3'/><path d='M12 8.500v7M8.5 12h7'/>",
    top: "<circle cx='12' cy='12' r='9'/><path d='m12 7.5 1.4 2.9 3.1.4-2.3 2.2.6 3.1-2.8-1.5-2.8 1.5.6-3.1-2.3-2.2 3.1-.4z'/>"
  };
  SHAPES.reel = ICONS.reels;

  var PROFILE =
    "[data-dose-gone]{display:none!important}" +
    "[data-dose-ui=profile]{box-sizing:border-box;width:100vw;margin-left:calc(50% - 50vw);flex:none;display:flex;align-items:center;" +
      "color:rgb(var(--ig-primary-text));font-family:-apple-system,system-ui,sans-serif}" +
    "[data-dose-ui] svg{width:25px;height:25px;flex:none}" +
    "[data-dose-ui] button{display:flex;align-items:center;justify-content:center;flex:none;margin:0;padding:0;border:0;" +
      "background:none;color:inherit;font:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}" +
    "[data-dose-ui] button:active{opacity:.6}" +
    // Haut : « + », pseudo souligné, menu.
    "[data-dose-top]{padding:6px 18px;gap:12px;justify-content:space-between;position:sticky;top:0;z-index:3;" +
      "background:rgb(var(--ig-primary-background))}" +
    "[data-dose-top]>button{width:48px;height:48px;border-radius:16px;background:rgba(var(--ig-primary-text),.11)}" +
    "[data-dose-ui] [data-dose-do=switch]{flex:0 1 auto;width:auto;min-width:0;gap:7px;background:none}" +
    "[data-dose-do=switch] b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-bottom:3px;line-height:1.1;" +
      "font-size:25px;font-weight:700;border-bottom:2px solid currentColor}" +
    "[data-dose-do=switch] svg{width:18px;height:18px}" +
    // Photo, nom et chiffres.
    "[data-dose-head]{padding:12px 18px 16px;gap:24px}" +
    "[data-dose-ui] [data-dose-do=avatar]{position:relative;width:95px;height:95px;border-radius:50%}" +
    "[data-dose-do=avatar] img{width:100%;height:100%;border-radius:50%;object-fit:cover}" +
    "[data-dose-do=avatar][data-dose-ring]{background:linear-gradient(45deg,#ffb02e,#ff2d6f 50%,#c52bdc)}" +
    "[data-dose-do=avatar][data-dose-ring] img{width:87px;height:87px;border:2px solid rgb(var(--ig-primary-background))}" +
    "[data-dose-do=avatar] i{position:absolute;right:-1px;bottom:-1px;width:25px;height:25px;border-radius:50%;display:flex;" +
      "align-items:center;justify-content:center;background:rgb(var(--ig-primary-text));color:rgb(var(--ig-primary-background));" +
      "box-shadow:0 0 0 3px rgb(var(--ig-primary-background))}[data-dose-do=avatar] i svg{width:15px;height:15px;stroke-width:3}" +
    "[data-dose-info]{flex:1;min-width:0}[data-dose-info] strong{display:block;margin-bottom:12px;font-size:16px;font-weight:700;" +
      "overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    "[data-dose-stats]{display:flex;justify-content:space-between;gap:8px}" +
    "[data-dose-stats] button{flex-direction:column;align-items:flex-start;font-size:15px;line-height:1.3}" +
    "[data-dose-stats] b{font-size:18px;font-weight:700}" +
    // Boutons, puis J'aime, Enregistrés et Republiés sur une ligne.
    "[data-dose-actions]{gap:6px;padding:10px 18px 14px}" +
    "[data-dose-actions] button{height:36px;border-radius:9px;font-size:15px;font-weight:600;white-space:nowrap;" +
      "background:rgba(var(--ig-primary-text),.11)}" +
    "[data-dose-actions] button:not([data-dose-do=people]){flex:1 1 0;min-width:0}" +
    "[data-dose-actions] [data-dose-do=people]{width:36px}[data-dose-actions] svg{width:19px;height:19px}" +
    "[data-dose-lists] button{position:relative;flex:1 1 0;height:56px;color:rgb(var(--ig-secondary-text))}" +
    "[data-dose-lists] button[aria-current]{color:inherit}" +
    "[data-dose-lists] button[aria-current]::after{content:'';position:absolute;bottom:0;left:22%;right:22%;height:2px;" +
      "border-radius:1px;background:currentColor}" +
    "[data-dose-sheet]{position:fixed;inset:0;z-index:2147483000;border:0;background:rgba(0,0,0,.45);display:flex;align-items:flex-end}" +
    "[data-dose-sheet]>div{width:100%;box-sizing:border-box;padding:10px 12px calc(20px + env(safe-area-inset-bottom,0px));" +
      "border-radius:22px 22px 0 0;background:rgb(var(--ig-elevated-background));color:rgb(var(--ig-primary-text));" +
      "font-family:-apple-system,system-ui,sans-serif}" +
    "[data-dose-sheet] h2{margin:12px 0 8px;text-align:center;font-size:17px;font-weight:700}" +
    "[data-dose-sheet] button{width:100%;min-height:54px;justify-content:flex-start;gap:14px;padding:0 10px;font-size:16px}" +
    "[data-dose-note]{position:fixed;left:24px;right:24px;bottom:110px;z-index:2147483001;padding:14px 18px;border-radius:16px;" +
      "background:rgb(var(--ig-primary-text));color:rgb(var(--ig-primary-background));text-align:center;" +
      "font:600 15px/1.35 -apple-system,system-ui,sans-serif}";

  function button(action, icon, text) {
    var b = make("button", { type: "button", "data-dose-do": action }, icon ? svg(SHAPES[icon] || icon) : "");
    if (text) { var t = make("span"); t.textContent = text; b.appendChild(t); }
    return b;
  }
  function named(root, words) {
    return [].filter.call(root.querySelectorAll("a,button,[role=button]"), function (b) {
      if (b.closest("[data-dose-ui]")) return false;
      var icon = b.querySelector("svg");
      return words.indexOf(clean(b.textContent).replace(/\u2019/g, "'")) >= 0 || icon && words.indexOf(label(icon)) >= 0;
    });
  }
  function note(text) {
    document.querySelectorAll("[data-dose-note]").forEach(function (n) { n.remove(); });
    var n = make("div", { "data-dose-note": "", role: "status" });
    n.textContent = text;
    document.documentElement.appendChild(n);
    setTimeout(function () { n.remove(); }, 4000);
  }

  // Mon compte est-il privé ? Lu dans les données que le site met dans sa propre page.
  var secret = null, asked = false;
  function privacy(text) {
    var at = -1, name = '"username":"' + me + '"';
    while ((at = text.indexOf(name, at + 1)) >= 0) {
      var start = text.lastIndexOf("{", at), end = text.indexOf("}", at);
      var found = /"is_private":(true|false)/.exec(text.slice(start, end < 0 ? undefined : end));
      if (found) return found[1] === "true";
    }
    return null;
  }
  function askPrivacy() {
    if (asked) return;
    asked = true;
    [].some.call(document.scripts, function (s) { return (secret = privacy(s.textContent)) !== null; });
    if (secret !== null) return;
    fetch("/" + me + "/").then(function (r) { return r.text(); }).then(function (text) {
      secret = privacy(text);
      dirty = true;
    }).catch(function () { /* sans réponse : pas de cadenas */ });
  }

  // Un texte du site comme « 120 followers » : le plus petit élément qui le contient, ou null.
  var STATS = { posts: "publications?|posts?", followers: "followers?|abonnés?|abonnées?",
    following: "suivi\\(e\\)s|suivie?s?|abonnements?|following" };
  function stat(nodes, words) {
    var test = new RegExp("^(\\d[\\d\\s.,]*(?:[km](?= |$))?)\\s*(" + words + ")$"), found = null;
    nodes.forEach(function (n) {
      if (n.textContent.length > 40) return;
      var m = test.exec(clean(n.textContent));
      if (m) found = { node: n, number: m[1].trim(), name: m[2] };
    });
    return found;
  }

  // Cache un élément, puis les cadres qui n'ont plus rien à montrer : il ne reste pas de trou.
  function gone(node, why) { if (node && !node.hasAttribute("data-dose-gone")) node.setAttribute("data-dose-gone", why || ""); }
  function bare(node) {
    var hidden = function (n) { var g = n.closest("[data-dose-gone]"); return g && g !== node && node.contains(g); };
    if ([].some.call(node.querySelectorAll("img,svg,video,canvas,input,[data-dose-ui]"), function (n) { return !hidden(n); })) return false;
    var walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) if (clean(walk.currentNode.data) && !hidden(walk.currentNode.parentElement)) return false;
    return true;
  }
  function drop(node, main, tabs) {
    if (!node) return;
    gone(node);
    for (var n = node.parentElement; n && n !== main && !n.contains(tabs) && bare(n); n = n.parentElement) gone(n, "empty");
  }
  function write(node, text) { if (node.textContent !== text) node.textContent = text; }

  var site = {}; // les boutons du site que les nôtres remplacent
  function profile() {
    var path = location.pathname;
    var inside = me && (path + "/").indexOf("/" + me + "/") === 0 && /^\/[\w.]+\/?(reels|saved|tagged|reposts)?\/?$/.test(path);
    var main = inside && document.querySelector("main");
    var tabs = main && main.querySelector("[role=tablist]");
    var edit = main && ([].filter.call(main.querySelectorAll("a[href^='/accounts/edit']"), function (a) {
      return !a.closest("[data-dose-ui]");
    })[0] || named(main, EDIT)[0]);
    document.documentElement.toggleAttribute("data-dose-mine", !!(tabs && edit));
    if (!tabs || !edit) { // pas mon profil, ou pas encore affiché
      document.querySelectorAll("[data-dose-ui=profile]").forEach(function (n) { n.remove(); });
      document.querySelectorAll("[data-dose-gone]").forEach(function (n) { n.removeAttribute("data-dose-gone"); });
      site = {};
      return;
    }
    askPrivacy();
    // Un cadre vide a pu se remplir depuis (la bio, par exemple).
    document.querySelectorAll("[data-dose-gone=empty]").forEach(function (n) { if (!bare(n)) n.removeAttribute("data-dose-gone"); });

    // Ce que le site affiche au-dessus de ses onglets.
    var above = [].filter.call(main.querySelectorAll("*"), function (n) {
      return !n.closest("[data-dose-ui],svg") && !n.contains(tabs) && !tabs.contains(n) &&
        tabs.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_PRECEDING;
    });
    var highlight = function (n) { return n.closest("a[href*='/stories/highlights/']"); };
    var photos = above.filter(function (n) { return n.tagName === "IMG" && !highlight(n); });
    var photo = photos.filter(function (n) { return /photo de profil|profile (photo|picture)/.test(clean(n.alt)); })[0] || photos[0];
    var stats = {};
    Object.keys(STATS).forEach(function (k) { stats[k] = stat(above, STATS[k]); });
    var title = /^(?:\(\d+\+?\)\s*)?(.*?)\s*\(@([\w.]+)\)/.exec(document.title);
    var full = title && title[2] === me ? title[1] : "";

    // --- Nos éléments ---
    var top = main.querySelector("[data-dose-top]");
    if (!top) {
      top = make("div", { "data-dose-ui": "profile", "data-dose-top": "" });
      var plus = button("create", PLUS), gear = button("gear", "gear");
      plus.setAttribute("aria-label", "Créer");
      gear.setAttribute("aria-label", "Paramètres");
      top.append(plus, button("switch", ""), gear);
      top.children[1].appendChild(make("b")).textContent = me;
      main.insertBefore(top, main.firstChild);
    }
    var head = main.querySelector("[data-dose-head]");
    if (!head) {
      head = make("div", { "data-dose-ui": "profile", "data-dose-head": "" });
      var face = button("avatar", "");
      face.setAttribute("aria-label", "Ajouter une story");
      face.append(make("img", { alt: "" }), make("i", {}, svg(PLUS)));
      head.append(face, make("div", { "data-dose-info": "" }, "<strong></strong><div data-dose-stats></div>"));
      top.after(head);
    }
    var image = photo || nav && nav.querySelector("[data-dose-tab=profile] img");
    if (image && head.querySelector("img").src !== image.src) head.querySelector("img").src = image.src;
    write(head.querySelector("strong"), full || me);
    var row = head.querySelector("[data-dose-stats]");
    Object.keys(STATS).forEach(function (k) {
      var b = row.querySelector("[data-dose-do=" + k + "]");
      if (!stats[k]) return;
      if (!b) { b = button(k, ""); b.append(make("b"), make("span")); row.appendChild(b); }
      write(b.firstChild, stats[k].number);
      write(b.lastChild, stats[k].name);
      site[k] = stats[k].node.closest("a,button,[role=button],[role=link]") || stats[k].node;
    });

    var actions = main.querySelector("[data-dose-actions]"), lists = main.querySelector("[data-dose-lists]");
    if (!actions) {
      actions = make("div", { "data-dose-ui": "profile", "data-dose-actions": "" });
      var people = button("people", "people");
      people.setAttribute("aria-label", "Suggestions de comptes à suivre");
      actions.append(button("edit", "", "Modifier"), button("share", "", "Partager le profil"), people);
      lists = make("div", { "data-dose-ui": "profile", "data-dose-lists": "" });
      [["likes", "heart", "J\u2019aime"], ["saved", "save", "Enregistrés"], ["reposts", "repost", "Republiés"]].forEach(function (x) {
        var b = button(x[0], x[1]);
        b.setAttribute("aria-label", x[2]);
        lists.appendChild(b);
      });
    }
    // Les boutons passent avant les stories à la une, comme dans la vraie appli.
    var before = main.querySelector("a[href*='/stories/highlights/']") || tabs;
    while (before !== tabs && before.parentElement !== main && !before.parentElement.contains(tabs)) before = before.parentElement;
    if (before === tabs ? actions.nextElementSibling !== lists : actions.nextElementSibling !== before) {
      before.parentElement.insertBefore(actions, before === tabs && lists.isConnected ? lists : before);
    }
    if (lists.nextElementSibling !== tabs) tabs.parentElement.insertBefore(lists, tabs);
    [].forEach.call(lists.children, function (b) {
      var on = path.split("/")[2] === b.getAttribute("data-dose-do");
      if (on !== b.hasAttribute("aria-current")) b.toggleAttribute("aria-current", on);
    });

    // --- Ce que nos éléments remplacent ---
    var hide = function (n) { drop(n, main, tabs); };
    gone(tabs);
    if (photo) {
      site.avatar = photo.closest("button,[role=button],a") || photo;
      var ring = !!(site.avatar.parentElement || site.avatar).querySelector("canvas");
      head.querySelector("[data-dose-do=avatar]").toggleAttribute("data-dose-ring", ring);
      if (ring) gone(site.avatar.parentElement);
      hide(site.avatar);
    }
    Object.keys(stats).forEach(function (k) { if (stats[k]) hide(stats[k].node); });
    hide(edit);
    named(main, ARCHIVE).concat([].slice.call(main.querySelectorAll("a[href^='/archive/'],a[href*='threads.']"))).forEach(hide);
    site.top = named(main, NEW)[0] || site.top;
    above.forEach(function (n) {
      var text = clean(n.textContent);
      if (!n.childElementCount && (text === me.toLowerCase() || full && text === clean(full))) return hide(n);
      // Boutons sans texte : suggestions, Threads, réglages…
      if (n.matches("button,[role=button],a") && !text && n.querySelector("svg") && !highlight(n)) hide(n);
      if (n === site.top) hide(n);
    });

    // L'en-tête du site, hors de la page du profil : il recouvrait le nôtre et laissait un vide.
    var outside = [gearButton()].concat([].filter.call(document.querySelectorAll("h1,h2,header span,header a,nav span"), function (n) {
      return clean(n.textContent) === me.toLowerCase();
    }));
    outside.forEach(function (n) {
      if (!n || main.contains(n) || n.closest("[data-dose-ui],[data-dose-nav],[data-dose-old],[role=dialog]")) return;
      site.switcher = clean(n.textContent) === me.toLowerCase() && n.closest("button,[role=button],a") || site.switcher;
      while (n.parentElement && n.parentElement !== document.body && !n.parentElement.contains(main) &&
             !n.parentElement.contains(oldRow) && n.parentElement.offsetHeight < 160) n = n.parentElement;
      gone(n);
    });

    var name = top.children[1];
    if (secret && !name.querySelector("[data-dose-lock]")) {
      name.insertAdjacentHTML("afterbegin", svg(SHAPES.lock).replace("<svg", "<svg data-dose-lock"));
    }
    if (site.switcher && !name.querySelector("[data-dose-down]")) {
      name.insertAdjacentHTML("beforeend", svg(SHAPES.down).replace("<svg", "<svg data-dose-down"));
    }
    lift(top);
  }
  // Le site garde parfois la place de son en-tête : on remonte le nôtre tout en haut.
  function lift(top) {
    if (document.scrollingElement.scrollTop > 0) return;
    var margin = parseFloat(top.style.marginTop) || 0;
    var hole = top.getBoundingClientRect().top + scrollY - margin;
    if (hole < 1 || hole > 250) hole = 0;
    if (Math.abs(hole + margin) > 1) top.style.marginTop = -hole + "px";
  }

  function gearButton() {
    return [].filter.call(document.querySelectorAll("a[href^='/accounts/settings'],a[href^='/accounts/edit']"), function (a) {
      return a.querySelector("svg") && !a.closest("[data-dose-ui]");
    })[0] || named(document, GEAR)[0];
  }
  // Le « + » de la barre du site, cachée : c'est lui qui ouvre le choix des photos.
  function createButton() {
    if (!oldRow || !oldRow.isConnected) return null;
    var cells = [].slice.call(oldRow.children);
    var at = createCell(cells.map(function (cell) {
      var all = function (selector, name) {
        return [].map.call(cell.querySelectorAll(selector), function (e) { return e.getAttribute(name) || ""; });
      };
      return {
        links: all("a", "href"), icon: !!cell.querySelector("svg"),
        labels: all("[aria-label]", "aria-label").concat([].map.call(cell.querySelectorAll("svg title"), function (t) {
          return t.textContent;
        })).map(clean)
      };
    }));
    return at < 0 ? null : cells[at].querySelector("a,button,[role=button]") || cells[at].querySelector("svg").parentElement;
  }

  function closeSheet() { document.querySelectorAll("[data-dose-sheet]").forEach(function (n) { n.remove(); }); }
  function createSheet() {
    closeSheet();
    var sheet = make("div", { "data-dose-ui": "sheet", "data-dose-sheet": "", role: "dialog", "aria-label": "Créer" });
    var box = make("div");
    box.appendChild(make("h2")).textContent = "Créer";
    box.appendChild(button("new-reel", "reel", "Reel"));
    box.appendChild(button("new-post", "post", "Publication"));
    box.appendChild(button("new-story", "story", "Story"));
    box.appendChild(button("new-top", "top", "Story à la une"));
    sheet.appendChild(box);
    document.documentElement.appendChild(sheet);
  }

  function pressSite(name) { if (site[name] && site[name].isConnected) site[name].click(); }
  var ACTIONS = {
    create: createSheet,
    "switch": function () { pressSite("switcher"); },
    avatar: function () { // ma story s'il y en a une, sinon en ajouter une
      if (document.querySelector("[data-dose-ring]")) pressSite("avatar"); else ACTIONS["new-story"]();
    },
    posts: function () { if (location.pathname !== "/" + me + "/") go("/" + me + "/"); },
    followers: function () { pressSite("followers"); },
    following: function () { pressSite("following"); },
    edit: function () { go("/accounts/edit/"); },
    people: function () { go("/explore/people/"); },
    likes: function () { go("/your_activity/interactions/likes/"); },
    saved: function () { go("/" + me + "/saved/"); },
    reposts: function () { go("/" + me + "/reposts/"); },
    gear: function () {
      var gear = gearButton();
      if (gear) gear.click(); else go("/accounts/settings/");
    },
    share: function () {
      var url = "https://www.instagram.com/" + me + "/";
      if (navigator.share) navigator.share({ url: url }).catch(function () { /* partage annulé */ });
      else navigator.clipboard.writeText(url).then(function () { note("Lien du profil copié"); });
    },
    "new-post": function () {
      var plus = createButton();
      if (plus) plus.click(); else note("Le bouton pour publier n\u2019est pas disponible sur cette page. Essaie depuis l\u2019accueil.");
    },
    "new-story": function () {
      var plus = createButton();
      var find = function () {
        return named(document, STORY).filter(function (b) { return !b.closest("article") && b.offsetWidth > 0; })[0];
      };
      var direct = find();
      if (direct) return direct.click();
      if (plus) plus.click();
      setTimeout(function () {
        var item = find();
        if (item) return item.click();
        if (document.querySelector("[role=dialog]")) return;
        note("Touche « Votre story » en haut de l\u2019accueil pour ajouter une story.");
        if (location.pathname !== "/") go("/");
      }, 450);
    },
    "new-top": function () {
      if (site.top && site.top.isConnected) site.top.click(); else note("Instagram n\u2019affiche pas la création de story à la une sur cette page.");
    }
  };
  ACTIONS["new-reel"] = ACTIONS["new-post"]; // une vidéo publiée devient un Reel

  document.addEventListener("click", function (e) {
    var ui = e.target.closest && e.target.closest("[data-dose-ui]");
    if (!ui) return;
    e.preventDefault();
    e.stopPropagation();
    var b = e.target.closest("[data-dose-do]");
    if (ui.hasAttribute("data-dose-sheet") && (b || e.target === ui)) closeSheet();
    if (b) ACTIONS[b.getAttribute("data-dose-do")]();
  }, true);

  // --- Suivi de la page : Instagram change d'adresse sans recharger ---

  // Change de page comme le fait le site, sans tout recharger. S'il ne réagit pas, recharge.
  function go(path, replace) {
    var before = changes;
    history[replace ? "replaceState" : "pushState"]({}, "", path);
    dispatchEvent(new PopStateEvent("popstate", { state: {} }));
    setTimeout(function () {
      if (changes === before && location.pathname === path) location.reload();
    }, 1500);
  }
  function searchPath() { return config.suggestions ? "/explore/search/" : "/explore/"; }

  // Le menu où l'on se trouve, ou "".
  function currentTab() {
    var first = function (path) { return path.replace(/^\/u\//, "/").split("/")[1]; };
    var here = location.pathname;
    if (here === "/") return "home";
    if (/^\/explore\//.test(here)) return "search";
    return ["direct", "reels", "profile"].filter(function (name) {
      return hrefs[name] && first(hrefs[name]) === first(here);
    })[0] || "";
  }

  // Place la pastille. Sur une page sans menu (une publication…), elle reste où elle était.
  var tab = 0;
  function showTab(name) {
    var link = name && nav.querySelector("[data-dose-tab=" + name + "]");
    if (!link || link.hasAttribute("aria-current")) return;
    nav.querySelectorAll("[aria-current]").forEach(function (a) { a.removeAttribute("aria-current"); });
    link.setAttribute("aria-current", "page");
    tab = [].indexOf.call(nav.children, link);
    document.documentElement.style.setProperty("--dose-tab", tab);
    drawIcons();
  }

  // Ouvre un menu. Le lien du site est le plus rapide ; sinon on change l'adresse nous-mêmes.
  function visit(path) {
    var link = oldRow && oldRow.isConnected && [].find.call(oldRow.querySelectorAll("a[href]"), function (a) {
      return a.getAttribute("href") === path;
    });
    if (link && !/^\/explore\//.test(path)) link.click(); else go(path);
  }

  // La nouvelle page a-t-elle quelque chose à montrer ?
  function filled() {
    var main = document.querySelector("main") || document.body;
    if ([].some.call(main.querySelectorAll("[role=progressbar]"), function (n) { return n.offsetHeight > 0; })) return false;
    var seen = 0;
    var nodes = main.querySelectorAll("img,a,input,h1,h2,[role=button],span");
    for (var i = 0; i < nodes.length && i < 200 && seen < 4; i++) {
      var box = nodes[i].getBoundingClientRect();
      if (box.width > 8 && box.height > 8 && box.top < innerHeight && box.bottom > 0) seen++;
    }
    return seen >= 4;
  }
  // Appelle `done` dès que la page est prête, au plus tard après `most` ms.
  function whenReady(start, before, most, done) {
    var begin = Date.now(), good = 0;
    var timer = setInterval(function () {
      good = location.pathname !== start && changes !== before && filled() ? good + 1 : 0;
      if (good < 3 && Date.now() - begin < most) return;
      clearInterval(timer);
      done();
    }, 40);
  }

  function slide(way, open) {
    var root = document.documentElement;
    var start = location.pathname, before = changes;
    root.setAttribute("data-dose-move", "");
    var move = document.startViewTransition(open);
    move.updateCallbackDone.catch(function () {});
    move.ready.then(function () {
      var animate = function (name, from, to) {
        var a = root.animate([{ transform: "translateX(" + from + "%)" }, { transform: "translateX(" + to + "%)" }],
          { duration: matchMedia("(prefers-reduced-motion:reduce)").matches ? 1 : 340, fill: "both",
            easing: "cubic-bezier(.25,.9,.3,1)", pseudoElement: "::view-transition-" + name + "(root)" });
        a.pause(); // l'ancienne page reste affichée en attendant
        return a;
      };
      var both = [animate("old", 0, way * -100), animate("new", way * 100, 0)];
      whenReady(start, before, 1500, function () { both.forEach(function (a) { a.play(); }); });
    }).catch(function () { /* transition passée : la page change quand même */ });
    var end = function () { root.removeAttribute("data-dose-move"); };
    move.finished.then(end, end);
  }

  document.addEventListener("click", function (e) {
    var link = e.target.closest && e.target.closest("[data-dose-tab]");
    if (!link) return;
    e.preventDefault();
    e.stopPropagation();
    var name = link.getAttribute("data-dose-tab"), path = link.getAttribute("href");
    if (location.pathname === path) { scrollTo({ top: 0, behavior: "smooth" }); return; }
    var from = tab, same = currentTab() === name;
    showTab(name);
    var open = function () { visit(path); };
    if (same || !document.startViewTransition || document.hidden) return open();
    slide(tab >= from ? 1 : -1, open);
  }, true);

  var wasMine = false;
  function check() {
    var root = document.documentElement;
    if (!root) return;
    if (!style.isConnected) root.appendChild(style);

    var path = location.pathname;
    var id = reelId(path);
    if (path !== lastPath) {
      lastPath = path;
      movedAt = Date.now();
      settled = false;
      dirty = everything = true;
      closeSheet();
      shrink(false);
    }
    var target = redirect(path, config, firstReel);
    if (target) {
      if (path.indexOf("/explore") === 0) go(target, true);
      else if (target !== path) location.replace(target);
      return;
    }
    firstReel = id;
    if (!settled && Date.now() - movedAt > 1200) settled = dirty = true;

    if (dirty) {
      dirty = false;
      scan();
      profile();
      typing();
    }
    if (nav) showNav();
    if (mine()) {
      shrink(true);
      var top = document.querySelector("[data-dose-top]");
      if (top) lift(top);
    } else if (wasMine) shrink(false);
    wasMine = mine();
    videos();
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
    keyboard: function (open) { keyboard = open; if (nav) showNav(); },
    apply: function (next) {
      config = next;
      dirty = everything = true;
      paint();
      if (config.paused) document.querySelectorAll("video,audio").forEach(function (m) { m.pause(); });
      check();
    }
  };

  new MutationObserver(function (records) {
    dirty = true;
    changes += records.length;
    records.forEach(function (record) {
      var node = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      var post = node && node.closest("article");
      if (post) touched.add(post);
    });
  })
    .observe(document, { childList: true, subtree: true, characterData: true });
  paint();
  check();
  setInterval(check, 300);
})();
