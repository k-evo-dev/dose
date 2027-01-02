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
  // Pour les stories, `limit` vaut 720 : elles doivent démarrer tout de suite.
  function best(list, playable, limit) {
    var good = list.filter(function (q) { return q.w && q.h && Math.min(q.w, q.h) <= (limit || 1440) && playable(q); });
    return good.sort(function (a, b) { return b.w * b.h - a.w * a.h || easy(b) - easy(a) || b.rate - a.rate; })[0] || null;
  }
  function easy(q) { return /avc1|hvc1|hev1/.test(q.type || "") ? 1 : 0; } // décodé par la puce de l'iPhone, sans chauffer
  function bestManifest(xml, playable, limit) {
    return xml.replace(/<AdaptationSet\b[\s\S]*?<\/AdaptationSet>/g, function (set) {
      var all = set.match(/<Representation\b[\s\S]*?<\/Representation>/g) || [];
      var read = function (text, name) { return (new RegExp("\\s" + name + "=\"([^\"]*)\"").exec(text) || ["", ""])[1]; };
      var top = best(all.map(function (r) {
        var tag = r.slice(0, r.indexOf(">"));
        return { text: r, w: +read(tag, "width"), h: +read(tag, "height"), rate: +read(tag, "bandwidth"),
          type: read(tag, "mimeType") + '; codecs="' + read(tag, "codecs") + '"' };
      }), playable, limit);
      return top ? all.reduce(function (left, r) { return r === top.text ? left : left.replace(r, function () { return ""; }); }, set) : set;
    });
  }
  function bestVersions(list, limit) {
    var top = best(list.map(function (v) { return { v: v, w: v && v.width, h: v && v.height, rate: v && v.bandwidth || 0 }; }),
      function () { return true; }, limit);
    return top ? [top.v] : list;
  }
  // `shots` reçoit, personne par personne, les photos des stories : on les charge d'avance.
  function sharpen(data, playable, limit, shots) {
    if (!data || typeof data !== "object") return data;
    Object.keys(data).forEach(function (key) {
      var value = data[key];
      if (typeof value === "string") {
        if (value.indexOf("<MPD") >= 0) data[key] = bestManifest(value, playable, limit);
      } else if (key === "video_versions" && Array.isArray(value)) data[key] = bestVersions(value, limit);
      else if (limit && shots && key === "items" && Array.isArray(value)) {
        shots.push(value.map(firstShot).filter(Boolean));
        sharpen(value, playable, limit, shots);
      } else sharpen(value, playable, /reels_media/.test(key) ? 720 : limit, shots);
    });
    return data;
  }
  // Ne garde que la meilleure photo d'une story, pour que le site demande celle qui est déjà chargée.
  function firstShot(item) {
    var photos = item && item.image_versions2;
    if (!photos || !Array.isArray(photos.candidates)) return null;
    photos.candidates = bestVersions(photos.candidates);
    return photos.candidates[0] && photos.candidates[0].url || null;
  }

  // La conversation ouverte, ou "".
  function chatId(path) {
    var m = /^\/(?:u\/)?direct\/(?:\w+\/)?t\/([\w-]+)/.exec(path);
    return m ? m[1] : "";
  }
  // La liste de mon profil affichée à cette adresse : "" pour les publications, null ailleurs que sur mon profil.
  var LIKES = "/your_activity/interactions/likes/";
  function profileList(path, me) {
    if (!me) return null;
    if (path.indexOf(LIKES.slice(0, -1)) === 0) return "likes";
    var parts = path.split("/").filter(Boolean);
    if (parts[0] !== me || parts.length > 2) return null;
    return !parts[1] ? "" : ["saved", "reposts", "reels", "tagged"].indexOf(parts[1]) >= 0 ? parts[1] : null;
  }
  // Le menu de la barre du bas auquel appartient une adresse, ou "".
  function menuOf(path, me) {
    if (path === "/") return "home";
    if (/^\/reels\/?$/.test(path)) return "reels";
    if (/^\/(u\/)?direct\/(inbox\/?)?$/.test(path)) return "direct";
    return me && path === "/" + me + "/" ? "profile" : "";
  }

  if (typeof module !== "undefined") {
    module.exports = { redirect: redirect, reason: reason, palette: palette, reelId: reelId, clean: clean, createCell: createCell,
      sharpen: sharpen, chatId: chatId, profileList: profileList, menuOf: menuOf };
    return;
  }
  if (!/(^|\.)instagram\.com$/.test(location.hostname)) return;
  if (window.__dose) return;

  var canPlay = function (q) {
    var source = window.ManagedMediaSource || window.MediaSource;
    return !source || source.isTypeSupported(q.type);
  };
  var parse = JSON.parse;
  JSON.parse = function (text) {
    var data = parse.apply(this, arguments);
    try {
      if (typeof text === "string" && /MPD|video_versions|reels_media/.test(text)) {
        var shots = [];
        sharpen(data, canPlay, 0, shots);
        preload(shots);
      }
    } catch (e) { /* laissé tel quel */ }
    return data;
  };
  // Passe par notre JSON.parse : un texte sans vidéo n'est pas relu une deuxième fois.
  Response.prototype.json = function () {
    return this.text().then(function (text) { return JSON.parse(text); });
  };
  // La première story de chaque personne, puis la suite de celle qui est ouverte.
  var loaded = new Set();
  function preload(shots) {
    shots.map(function (s) { return s[0]; }).concat(shots.length ? shots[0].slice(1) : []).filter(function (url) {
      return url && !loaded.has(url);
    }).slice(0, 12).forEach(function (url) {
      loaded.add(url);
      new Image().src = url;
    });
  }

  var config = window.__doseConfig ||
    { reels: "single", ads: true, suggestions: true, grey: false, color: null, videosLeft: true, paused: false };
  var tab = window.__doseTab || ""; // le menu dont cette page est la fenêtre : home, reels, direct ou profile
  var firstReel = null;
  var dirty = true;
  var everything = true; // tout revérifier, sinon seulement les publications de `touched`
  var touched = new Set();
  var known = new WeakMap(); // publication -> nombre de relectures
  var lastPath = "";
  var movedAt = Date.now();
  var sent = {};
  var colored = [];
  var watched = new WeakMap(); // vidéo -> { src, seconds, at }

  // N'envoie un message à l'appli que s'il a changé.
  function send(message, always) {
    var text = JSON.stringify(message);
    if (!always && sent[message.type] === text) return;
    sent[message.type] = text;
    try { window.webkit.messageHandlers.dose.postMessage(message); } catch (e) { /* hors de l'appli */ }
  }
  function keep(name, value) { try { localStorage.setItem(name, value); } catch (e) { /* stockage refusé */ } }
  function kept(name) { try { return localStorage.getItem(name) || ""; } catch (e) { return ""; } }

  // --- Icônes : toutes de la même galerie, Solar (480 Design, licence CC BY 4.0) ---

  var ICONS = {
    bell: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8"><path d="M18.75 9.71V9C18.75 5.14 15.73 2 12 2C8.27 2 5.25 5.14 5.25 9V9.71C5.25 10.56 5.01 11.38 4.56 12.09L3.45 13.81C2.44 15.38 3.21 17.52 4.97 18.02C9.57 19.33 14.43 19.33 19.03 18.02C20.79 17.52 21.56 15.38 20.55 13.81L19.44 12.09C18.99 11.38 18.75 10.56 18.75 9.71Z"/><path d="M7.5 19C8.16 20.75 9.92 22 12 22C14.08 22 15.85 20.75 16.5 19"/></g>',
    search: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8"><circle cx="11.5" cy="11.5" r="9.5"/><path d="M18.22 18.22L22 22"/></g>',
    plus: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8"><path d="M4 12L20 12"/><path d="M12.02 4L12.02 20"/></g>',
    gear: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8"><path d="M20 7L4 7"/><path d="M20 12L4 12"/><path d="M20 17L4 17"/></g>',
    lock: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8"><path d="M8 22H16C18.83 22 20.24 22 21.12 21.12C22 20.24 22 18.83 22 16C22 13.17 22 11.76 21.12 10.88C20.24 10 18.83 10 16 10H8C5.17 10 3.76 10 2.88 10.88C2 11.76 2 13.17 2 16C2 18.83 2 20.24 2.88 21.12C3.76 22 5.17 22 8 22Z"/><path d="M12 14V18"/><path d="M6 10V8C6 4.69 8.69 2 12 2C15.31 2 18 4.69 18 8V10"/></g>',
    down: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M19 9L12 15L5 9"/>',
    people: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8"><circle cx="12" cy="6" r="4"/><path stroke-linejoin="round" d="M17 16.67V19.33"/><path stroke-linejoin="round" d="M15.67 18L18.33 18"/><path d="M21 18C21 20.21 19.21 22 17 22C15.89 22 14.88 21.55 14.15 20.81C13.44 20.09 13 19.1 13 18C13 15.9 14.62 14.17 16.68 14.01C16.79 14 16.89 14 17 14C19.21 14 21 15.79 21 18Z"/><path d="M16.68 14.01C15.44 13.38 13.81 13 12.02 13C8.14 13 5 14.79 5 17C5 19.21 8.14 21 12.02 21C12.76 21 13.48 20.93 14.15 20.81"/></g>',
    heart: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M8.96 18.91C6.02 16.59 2 14 2 9.14C2 4.27 7.5 0.83 12 5.5C16.5 0.83 22 4.27 22 9.14C22 14 17.98 16.59 15.04 18.91C14 19.73 13 20.5 12 20.5C11 20.5 10 19.73 8.96 18.91Z"/>',
    save: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8"><path d="M21 11.1V16.09C21 19.19 21 20.74 20.27 21.41C19.92 21.73 19.47 21.94 19 21.99C18.02 22.1 16.86 21.08 14.56 19.05C13.54 18.14 13.03 17.69 12.44 17.58C12.15 17.52 11.85 17.52 11.56 17.58C10.97 17.69 10.46 18.14 9.44 19.05C7.14 21.08 5.98 22.1 5 21.99C4.53 21.94 4.08 21.73 3.73 21.41C3 20.74 3 19.19 3 16.09V11.1C3 6.81 3 4.66 4.32 3.33C5.64 2 7.76 2 12 2C16.24 2 18.36 2 19.68 3.33C21 4.66 21 6.81 21 11.1Z"/><path d="M15 6H9"/></g>',
    repost: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="M9.5 19H9C5.13 19 2 15.87 2 12C2 8.13 5.13 5 9 5H11L9 3"/><path d="M15 21L13 19H15C18.87 19 22 15.87 22 12C22 8.13 18.87 5 15 5H14.5"/></g>',
    reel: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8"><path d="M12 22C7.29 22 4.93 22 3.46 20.54C2 19.07 2 16.71 2 12C2 7.29 2 4.93 3.46 3.46C4.93 2 7.29 2 12 2C16.71 2 19.07 2 20.54 3.46C22 4.93 22 7.29 22 12C22 16.71 22 19.07 20.54 20.54C19.07 22 16.71 22 12 22Z"/><path d="M21.5 8H2.5"/><path d="M7 8L10.5 2.5"/><path d="M13.5 8L17 2.5"/><path d="M13.01 12.59C14.34 13.44 15 13.87 15 14.5C15 15.13 14.34 15.56 13.01 16.41C11.67 17.28 11 17.71 10.5 17.4C10 17.08 10 16.22 10 14.5C10 12.78 10 11.92 10.5 11.6C11 11.29 11.67 11.72 13.01 12.59Z"/></g>',
    post: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8"><path d="M12 22C7.29 22 4.93 22 3.46 20.54C2 19.07 2 16.71 2 12C2 7.29 2 4.93 3.46 3.46C4.93 2 7.29 2 12 2C16.71 2 19.07 2 20.54 3.46C22 4.93 22 7.29 22 12C22 16.71 22 19.07 20.54 20.54C19.07 22 16.71 22 12 22Z"/><circle cx="16" cy="8" r="2"/><path d="M2 12.5L3.75 10.97C4.66 10.17 6.04 10.22 6.89 11.07L11.18 15.36C11.87 16.05 12.95 16.14 13.75 15.58L14.04 15.37C15.19 14.57 16.74 14.66 17.78 15.6L21 18.5"/></g>',
    story: '<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8"><circle cx="12" cy="12" r="10"/><path d="M15 12L12 12M12 12L9 12M12 12L12 9M12 12L12 15"/></g>',
    top: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="1.8" d="M6.68 7.63L6.04 7.77C3.58 8.33 2.35 8.61 2.06 9.55C1.76 10.49 2.6 11.47 4.28 13.43L4.71 13.94C5.19 14.49 5.43 14.77 5.54 15.12C5.64 15.46 5.61 15.83 5.53 16.58L5.47 17.25C5.22 19.87 5.09 21.18 5.86 21.76C6.62 22.34 7.77 21.81 10.08 20.75L10.67 20.48C11.33 20.18 11.65 20.02 12 20.02C12.35 20.02 12.67 20.18 13.33 20.48L13.92 20.75C16.23 21.81 17.38 22.34 18.14 21.76C18.91 21.18 18.78 19.87 18.53 17.25L18.46 16.58C18.39 15.83 18.36 15.46 18.46 15.12C18.57 14.77 18.81 14.49 19.29 13.94L19.72 13.43C21.4 11.47 22.24 10.49 21.94 9.55C21.65 8.61 20.42 8.33 17.96 7.77L17.32 7.63C16.63 7.47 16.28 7.39 16 7.18C15.71 6.96 15.53 6.64 15.17 6L14.85 5.41C13.58 3.14 12.95 2 12 2C11.05 2 10.42 3.14 9.15 5.41L8.83 6C8.47 6.64 8.29 6.96 8 7.18C7.72 7.39 7.37 7.47 6.68 7.63Z"/>',
    back: '<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M15 5L9 12L15 19"/>'
  };
  function svg(name, more) {
    return "<svg data-dose-own " + (more || "") + " viewBox='0 0 24 24' fill='none' aria-hidden='true'>" + ICONS[name] + "</svg>";
  }
  function make(tag, attributes, html) {
    var node = document.createElement(tag);
    Object.keys(attributes || {}).forEach(function (k) { node.setAttribute(k, attributes[k]); });
    if (html) node.innerHTML = html;
    return node;
  }

  // --- Apparence et éléments masqués ---

  // La barre du bas appartient à l'appli. Celle du site reste là, cachée : elle donne mon profil et le bouton « + ».
  var BARS =
    "[data-dose-old]{opacity:0!important;visibility:hidden!important;pointer-events:none!important}" +
    "[data-dose-old] *{visibility:hidden!important;pointer-events:none!important}" +
    "[data-dose-inbox] main{padding-bottom:96px!important}" +
    "[data-dose-bell] svg:not([data-dose-own]){display:none!important}" +
    "[data-dose-bell] svg[data-dose-own],[data-dose-search] svg{width:25px;height:25px;display:block}" +
    "[data-dose-search]{display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;flex:none;margin-left:auto;" +
      "color:rgb(var(--ig-primary-text))!important;-webkit-tap-highlight-color:transparent}" +
    "[data-dose-search]:active{opacity:.5}" +
    "[data-dose-bell] svg[data-dose-own]{color:rgb(var(--ig-primary-text))}[data-dose-bell][data-dose-new] svg[data-dose-own]{color:#ff3040}" +
    "[data-dose-bell][data-dose-new] svg[data-dose-own] path:first-child{fill:currentColor}" +
    // Comme dans une vraie appli : pas de texte qui se sélectionne, pas de bulle d'aperçu, pas de barre de défilement.
    "html{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;touch-action:manipulation}" +
    "input,textarea,[contenteditable=true],[role=textbox]{-webkit-user-select:text!important;user-select:text!important}" +
    "::-webkit-scrollbar{display:none}" +
    "[data-dose-wait]{position:fixed;left:50%;top:50%;z-index:2147482000;width:30px;height:30px;margin:-15px;border-radius:50%;pointer-events:none;" +
      "box-sizing:border-box;border:3px solid rgba(var(--ig-primary-text),.18);border-top-color:rgb(var(--ig-primary-text));animation:dose-turn .8s linear infinite}" +
    "@keyframes dose-turn{to{transform:rotate(360deg)}}";

  var CHAT =
    "[data-dose-bubble]{font-size:16px!important;line-height:21px!important}" +
    "[data-dose-bubble] [dir=auto],[data-dose-bubble] span{font-size:inherit!important;line-height:inherit!important}" +
    "[data-dose-bubble=mine]{background:var(--dose-mine,linear-gradient(135deg,#7a4dfb,#4a5cf6))!important}" +
    "[data-dose-bubble=mine],[data-dose-bubble=mine] *{color:var(--dose-mine-ink,#fff)!important}" +
    "[data-dose-look=theirs] [data-dose-bubble=theirs]{background:var(--dose-theirs)!important}" +
    "[data-dose-look=theirs] [data-dose-bubble=theirs],[data-dose-look=theirs] [data-dose-bubble=theirs] *{color:var(--dose-theirs-ink)!important}" +
    "[data-dose-walled] [data-dose-wall]{background:var(--dose-wall) center/cover no-repeat!important}" +
    "[data-dose-walled] [data-dose-clear]{background:transparent!important}" +
    // Le site arrondit ses bulles avec un contour de la couleur de son fond : sur un autre fond, il se voit.
    "[data-dose-walled] [data-dose-bubble],[data-dose-walled] [data-dose-wall] [role=presentation]{outline-color:transparent!important}" +
    "[data-dose-photo]{width:var(--dose-w)!important;height:var(--dose-h)!important;max-width:none!important;max-height:none!important;" +
      "min-width:0!important;min-height:0!important;padding:0!important}img[data-dose-photo]{object-fit:cover}" +
    "[data-dose-typing]{position:relative;overflow:hidden;border-radius:18px}[data-dose-typing]::after{content:'';" +
      "position:absolute;inset:0;pointer-events:none;background:linear-gradient(100deg,transparent 20%,rgba(0,0,0,.5) 50%,transparent 80%);" +
      "transform:translateX(-100%);animation:dose-wave 1.5s ease-in-out infinite}@keyframes dose-wave{to{transform:translateX(100%)}}" +
    "[data-dose-typing=inline]{display:inline-block}";

  var style = document.createElement("style");
  function paint() {
    var css = "[data-dose-hide]{height:0!important;min-height:0!important;margin:0!important;padding:0!important;" +
      "border:0!important;overflow:hidden!important;visibility:hidden!important}";
    css += BARS + CHAT + PROFILE;
    css += "[data-dose-stop]{display:none!important}[data-dose-end]::after{content:'Tu as tout vu. Tire vers le bas pour actualiser.';" +
      "display:block;padding:48px 32px 140px;text-align:center;font-size:15px;line-height:1.4;color:rgb(var(--ig-secondary-text))}";
    if (config.reels !== "all") css += "a[href='/reels/']{display:none!important}";
    css += "video[data-dose-fill]{object-fit:cover!important}";
    if (config.grey) css += "img,video{filter:grayscale(1)!important}";
    if (!config.videosLeft) css += "video:not([data-dose-ok]){filter:blur(24px)!important}";
    if (style.textContent !== css) style.textContent = css;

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

  // --- Ce que la barre du site nous apprend ---

  var oldRow = null, lastBar = 0;
  var me = kept("dose-me"); // mon pseudo

  function pseudo(path) {
    var m = /^\/([\w.]+)\/$/.exec(path || "");
    return m && ["explore", "reels", "direct", "create", "accounts", "stories", "u", "p"].indexOf(m[1]) < 0 ? m[1] : "";
  }
  // Repère la barre du site à partir de ses liens, car ses classes changent souvent.
  function findOld() {
    if (oldRow && oldRow.isConnected) return;
    oldRow = null;
    var links = document.querySelectorAll("a[href='/explore/'],a[href='/reels/'],a[href^='/direct/'],a[href^='/u/direct/'],a[href^='/create/']");
    for (var i = 0; i < links.length && !oldRow; i++) oldRow = inBar(links[i]);
    if (!oldRow) return;
    oldRow.setAttribute("data-dose-old", "");
    for (var n = oldRow.parentElement; n && n !== document.body && n.offsetHeight < 110; n = n.parentElement) {
      if (getComputedStyle(n).position === "fixed") { n.setAttribute("data-dose-old", ""); break; }
    }
  }
  function inBar(link) {
    for (var n = link.parentElement, i = 0; n && i < 5; n = n.parentElement, i++) {
      if (n.childElementCount < 3) continue;
      var box = n.getBoundingClientRect();
      return box.height > 0 && box.height < 90 && box.bottom > innerHeight - 50 && box.width > innerWidth * 0.8 ? n : null;
    }
    return null;
  }
  function learn() {
    findOld();
    if (!oldRow) return;
    lastBar = Date.now();
    var unread = "";
    oldRow.querySelectorAll("a[href]").forEach(function (a) {
      var path = a.getAttribute("href"), name = pseudo(path);
      if (/^\/(u\/)?direct\//.test(path)) unread = (a.textContent.match(/\d+\+?/) || [""])[0];
      if (!name || name === me) return;
      me = name;
      card = {};
      keep("dose-me", me);
    });
    if (me) send({ type: "me", name: me, unread: unread });
  }

  // Une fenêtre du site (commentaires, partage, menu) occupe-t-elle le bas de l'écran ?
  function covered() {
    return [].some.call(document.querySelectorAll("[role=dialog]"), function (d) {
      var box = d.getBoundingClientRect();
      return box.width > innerWidth * 0.5 && box.height > 80 && box.bottom > innerHeight - 90;
    });
  }
  // La barre de l'appli se montre dans mes menus, et partout où le site a la sienne.
  var keyboard = false;
  function barShown(path) {
    if (keyboard || chatId(path) || /^\/(stories|challenge|auth_platform|create)\//.test(path) ||
      /^\/accounts\//.test(path) && (!me || /^\/accounts\/(login|password|signup|emailsignup|onetap|suspended)/.test(path)) ||
      /\/comments\/?$/.test(path)) return false;
    var mine = menuOf(path, me) || profileList(path, me) !== null || /^\/(explore|accounts|your_activity)\//.test(path);
    return !!(mine || oldRow && oldRow.isConnected || Date.now() - lastBar < 800) && !covered();
  }

  // --- Haut de l'accueil : recherche, puis cloche ---

  // Le site signale une nouveauté par une pastille rouge ou un nombre : la cloche devient rouge à la place.
  function ring(bell) {
    var fresh = [].some.call((bell.parentElement || bell).querySelectorAll("*"), function (n) {
      if (n.closest("svg,[data-dose-search]")) return false;
      if (!n.childElementCount && /^\d+\+?$/.test(n.textContent.trim())) return true;
      var color = /^rgba?\((\d+), (\d+), (\d+)(?:, (0))?\)$/.exec(getComputedStyle(n).backgroundColor);
      return !!color && !color[4] && +color[1] > 200 && +color[2] < 100 && +color[3] < 130;
    });
    bell.toggleAttribute("data-dose-new", fresh);
  }
  // Une page sans flèche de retour : l'appli en montre une.
  function needsBack(path) {
    return !!(tab && me) && !menuOf(path, me) && profileList(path, me) === null && !reelId(path) &&
      !/^\/(stories|create|challenge|auth_platform)\//.test(path) && Date.now() - movedAt > 600 && !backIcons().length;
  }

  var NOTICES = "a[href^='/notifications'],a[href^='/accounts/activity'],[aria-label='Notifications'],[aria-label='Notification']";
  function topIcons(path) {
    if (path !== "/") return;
    var bell = document.querySelector("[data-dose-bell]");
    if (!bell) {
      var found = [].filter.call(document.querySelectorAll(NOTICES), function (n) {
        return !n.closest("article,[data-dose-old],[role=dialog]") && n.getBoundingClientRect().top < 160 && n.getClientRects().length;
      })[0];
      bell = found && (found.closest("a,button,[role=button]") || found.parentElement);
      if (!bell) return;
      bell.setAttribute("data-dose-bell", "");
    }
    if (!bell.querySelector("svg[data-dose-own]")) {
      var old = bell.querySelector("svg");
      if (old) old.insertAdjacentHTML("afterend", svg("bell")); else bell.insertAdjacentHTML("afterbegin", svg("bell"));
    }
    ring(bell);
    var search = document.querySelector("[data-dose-search]");
    if (search && search.nextElementSibling && search.nextElementSibling.contains(bell) || bell.hasAttribute("data-dose-full")) return;
    if (search) search.remove();
    // La case de la cloche : le plus grand cadre qui ne contient qu'elle.
    var cell = bell;
    while (cell.parentElement && cell.parentElement !== document.body && cell.parentElement.offsetWidth < 120 &&
      cell.parentElement.querySelectorAll("a,button,[role=button]").length === 1) cell = cell.parentElement;
    search = make("a", { "data-dose-search": "", href: searchPath(), role: "button", "aria-label": "Rechercher" }, svg("search"));
    cell.parentElement.insertBefore(search, cell);
    var a = search.getBoundingClientRect(), b = bell.getBoundingClientRect();
    if (a.right > innerWidth || a.left < 0 || a.bottom < b.top || a.top > b.bottom) { // pas de place ici
      search.remove();
      bell.setAttribute("data-dose-full", "");
    }
  }
  function searchPath() { return config.suggestions ? "/explore/search/" : "/explore/"; }
  // Pas réussi à la placer dans la page : l'appli la montre dans sa propre barre.
  function searchMissing(path) {
    return path === "/" && !!me && Date.now() - movedAt > 2500 && !document.querySelector("[data-dose-search]");
  }

  // Bandeau « Utiliser l'application », collé en bas de l'écran.
  var banner = null;
  function hideBanner() {
    if (banner && banner.isConnected) return;
    var press = [].filter.call(document.querySelectorAll("button"), function (b) {
      return !b.closest("article,[data-dose-ui]") && /^(utiliser l.application|ouvrir l.application|use the app|open app)$/.test(clean(b.textContent));
    })[0];
    for (banner = press || null; banner && getComputedStyle(banner).position !== "fixed"; banner = banner.parentElement);
    if (banner && banner.offsetHeight < 90) banner.setAttribute("data-dose-banner", ""); else banner = null;
  }

  function scan(path) {
    learn();
    topIcons(path);
    hideBanner();
    var home = path === "/";
    var posts = document.querySelectorAll("article");
    posts.forEach(function (post) {
      // Déjà vue, et rien n'a changé, ou déjà relue plusieurs fois (les compteurs bougent sans arrêt).
      var times = known.get(post) || 0;
      if (!everything && times && (!touched.has(post) || times > 5)) return;
      known.set(post, everything ? 1 : times + 1);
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

    if (Date.now() - blocksAt > 1000 || posts.length !== blocksFor) {
      blocksAt = Date.now();
      blocksFor = posts.length;
      suggestions(home && config.suggestions ? posts : []);
    }
  }

  // Blocs « Suggestions pour vous » placés entre les publications : des voisins sans publication à l'intérieur.
  var blocks = [], blocksAt = 0, blocksFor = -1;
  function suggestions(posts) {
    var parents = new Set(), found = [];
    posts.forEach(function (post) {
      for (var n = post.parentElement; n && n !== document.body && !parents.has(n); n = n.parentElement) {
        parents.add(n);
        if (n.tagName === "MAIN") break;
      }
    });
    parents.forEach(function (parent) {
      [].forEach.call(parent.children, function (child) {
        if (child.tagName === "ARTICLE" || parents.has(child) || child.closest("[data-dose-old]")) return;
        if ([].some.call(child.querySelectorAll("span,h2,h3,h4"), function (title) {
          return !title.childElementCount && title.textContent.length < 40 && SUGGESTION_WORDS.indexOf(clean(title.textContent)) >= 0;
        })) found.push(child);
      });
    });
    blocks.forEach(function (b) { if (found.indexOf(b) < 0) mark(b, null); });
    found.forEach(function (b) { mark(b, "block"); });
    blocks = found;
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
      send({ type: "video" }, true);
    }
  }
  ["play", "playing", "timeupdate"].forEach(function (name) {
    document.addEventListener(name, playing, true); // ces évènements ne remontent pas : capture
  });

  // --- Stories : passage immédiat d'une personne à l'autre ---

  ["transitionrun", "animationstart"].forEach(function (name) {
    document.addEventListener(name, function (e) {
      var node = e.target;
      if (!/^\/stories\//.test(location.pathname) || !node.getAnimations) return;
      var box = node.getBoundingClientRect();
      if (box.width < innerWidth * 0.5 || box.height < 150) return; // la barre de progression garde sa vitesse
      node.getAnimations().forEach(function (a) {
        var time = a.effect && a.effect.getComputedTiming().duration;
        if (time > 0 && time <= 1500) a.playbackRate = 12;
      });
    }, true);
  });
  // Le cube qui tourne entre deux personnes (350 ms) est lancé par animate(), sans aucun évènement.
  // La vidéo suivante, déjà prête, n'attend que sa fin pour démarrer.
  var animate = Element.prototype.animate;
  if (animate) Element.prototype.animate = function (frames, options) {
    var time = typeof options === "number" ? options : options && options.duration;
    if (time >= 200 && time <= 1500 && /^\/stories\//.test(location.pathname) && this.offsetWidth > innerWidth * 0.5 && this.offsetHeight > 150) {
      options = typeof options === "number" ? 90 : Object.assign({}, options, { duration: 90 });
    }
    return animate.call(this, frames, options);
  };

  // --- Vidéos plein cadre : pas de bandes sur les côtés ---

  // La vidéo remplit tout son cadre ; ce qui dépasse en haut et en bas est coupé, comme dans la vraie appli.
  function fill(video) {
    if (!video.videoWidth || video.videoWidth > video.videoHeight) return; // vidéo en largeur : rien à faire
    var stamp = [innerWidth, innerHeight, video.videoWidth, video.currentSrc].join();
    if (video.doseStamp === stamp) return; // déjà réglée
    var frame = null;
    for (var n = video.parentElement, i = 0; n && n !== document.body && i < 8; n = n.parentElement, i++) {
      var size = n.getBoundingClientRect();
      if (size.width >= innerWidth * 0.97 && size.height >= 200) { frame = n; break; }
    }
    if (!frame) return; // petite vidéo, dans un message par exemple
    var box = frame.getBoundingClientRect();
    var height = Math.min(box.height, innerHeight);
    var key = Math.round(box.width) + "x" + Math.round(height);
    video.doseStamp = stamp;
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
      click(target, x, y);
    }, 230) };
  }, true);
  function click(target, x, y) {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, view: window, detail: 1, clientX: x, clientY: y }));
  }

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
  // Un écouteur qui peut bloquer le doigt oblige l'iPhone à attendre le site avant de défiler :
  // on ne le pose que devant un Reel seul.
  var holding = false;
  function guard() {
    var wanted = config.reels !== "all" && (!!reelId(location.pathname) || /^\/(u\/)?direct\//.test(location.pathname) &&
      [].some.call(document.querySelectorAll("video"), function (v) { return v.offsetHeight > innerHeight * 0.55; }));
    if (wanted === holding) return;
    holding = wanted;
    ["touchmove", "wheel"].forEach(function (name) {
      document[wanted ? "addEventListener" : "removeEventListener"](name, hold, { passive: false, capture: true });
    });
  }

  // --- Conversations ---

  var INPUT = "textarea,input,[contenteditable=true],[role=textbox]";
  var room = { id: "", list: null, name: "" };
  var seen = new WeakSet(); // éléments de la conversation déjà examinés
  var look = null; // fond et couleurs choisis dans l'appli pour cette personne

  // La zone qui défile et contient les messages, sans la ligne où l'on écrit.
  function findList() {
    // Le site garde la liste des discussions, cachée, sous la conversation : elle ne compte pas.
    if (room.list && room.list.isConnected && room.list.clientHeight > 60) return room.list;
    room.list = null;
    // Tant que la conversation charge, la ligne où l'on écrit n'existe pas, et la liste d'avant est encore dessous.
    var line = [].some.call(document.querySelectorAll("textarea,[contenteditable=true],[role=textbox]"), function (n) { return n.offsetWidth > 0; });
    if (!line && Date.now() - movedAt < 6000) return null;
    var found = null;
    var inside = document.querySelector("main") ? "main div,main section,main ul" : "div,section,ul";
    [].filter.call(document.querySelectorAll(inside), function (n) {
      return n.clientHeight > innerHeight * 0.3 && n.clientWidth > innerWidth * 0.8;
    }).forEach(function (n) {
      var flow = getComputedStyle(n).overflowY;
      if ((flow === "auto" || flow === "scroll") && !n.querySelector(INPUT)) found = found && found.contains(n) && n.scrollHeight <= n.clientHeight ? found : n;
    });
    room.list = found;
    return found;
  }
  // Le fond se pose sur la zone des messages. Ce que le site peint par-dessus, sur toute la largeur, devient transparent.
  var bared = new WeakMap();
  function paper(zone) {
    var old = document.querySelector("[data-dose-wall]");
    if (old && old !== zone) old.removeAttribute("data-dose-wall");
    if (old !== zone) zone.setAttribute("data-dose-wall", "");
    if (!look || !look.wall) return;
    zone.querySelectorAll("div,section,ul,li").forEach(function (n) {
      var times = bared.get(n) || 0;
      if (times > 3 || n.hasAttribute("data-dose-clear")) return;
      bared.set(n, times + 1);
      if (n.offsetWidth > innerWidth * 0.9 && !n.closest("[data-dose-bubble]") && solid(getComputedStyle(n))) n.setAttribute("data-dose-clear", "");
    });
  }
  function solid(style) { return style.backgroundImage !== "none" || !/^(transparent|rgba\(.*, 0\))$/.test(style.backgroundColor); }

  // Repère les bulles : un fond de couleur, arrondi, autour d'un texte. À droite, ce sont les miennes.
  var tries = new WeakMap(); // le site pose parfois ses couleurs après le texte : on regarde plusieurs fois
  function bubbles(zone) {
    var walk = document.createTreeWalker(zone, NodeFilter.SHOW_TEXT), found = [];
    while (walk.nextNode()) {
      var text = walk.currentNode, n = text.parentElement;
      if (!n || seen.has(n) || !text.data.trim()) continue;
      var tried = (tries.get(n) || 0) + 1, last = tried >= 8, line = [];
      tries.set(n, tried);
      for (var done = false; n && n !== zone && !seen.has(n); n = n.parentElement) {
        line.push(n);
        if (n.closest("svg,[data-dose-ui]")) break;
        var s = getComputedStyle(n);
        if (!solid(s)) continue;
        var box = n.getBoundingClientRect();
        if (box.width > innerWidth * 0.9) { found.push([n, "clear"]); continue; }
        if (done || parseFloat(s.borderTopLeftRadius) + parseFloat(s.borderBottomRightRadius) < 10 || box.height < 26 || box.width < 26) continue;
        done = true;
        // Une carte avec une image (Reel, publication partagée) garde son fond neutre.
        if ([].some.call(n.querySelectorAll("img,video"), function (m) { return m.offsetWidth >= 90; })) continue;
        found.push([n, box.left > innerWidth - box.right ? "mine" : "theirs"]);
      }
      if (done || last) line.forEach(function (x) { seen.add(x); });
    }
    found.forEach(function (f) {
      f[0].setAttribute(f[1] === "clear" ? "data-dose-clear" : "data-dose-bubble", f[1]);
    });
  }

  // Le code du Reel ou de la publication derrière une vignette, ou "".
  var CODE = /\/(?:reels?|p)\/([\w-]{5,})/;
  function codeOf(img) {
    for (var n = img, i = 0; n && i < 6; n = n.parentElement, i++) {
      var link = n.matches("a[href]") ? n : n.querySelector("a[href*='/reel'],a[href*='/p/']");
      var m = link && CODE.exec(link.getAttribute("href"));
      if (m) return m[1];
      if (n.offsetWidth > innerWidth * 0.8) break;
    }
    // Sans lien, l'adresse est dans les données que le site attache à la vignette.
    var key = Object.keys(img).filter(function (k) { return k.indexOf("__reactFiber$") === 0; })[0];
    for (var f = key && img[key], up = 0; f && up < 22; f = f.return, up++) {
      var code = codeIn(f.memoizedProps, 3);
      if (code) return code;
    }
    return "";
  }
  function codeIn(value, depth) {
    if (typeof value === "string") { var m = CODE.exec(value); return m && /instagram\.com|^\//.test(value) ? m[1] : ""; }
    if (!value || typeof value !== "object" || depth === 0 || value.nodeType || value.$$typeof) return "";
    var keys = Object.keys(value);
    for (var i = 0; i < keys.length && i < 40; i++) {
      var found = keys[i] !== "children" && codeIn(value[keys[i]], depth - 1);
      if (found) return found;
    }
    return "";
  }
  // Les messages n'ont qu'une petite image du Reel : on la remplace par la grande.
  function sharpThumb(img, code) {
    var big = new Image();
    big.onload = function () {
      if (big.naturalWidth <= img.naturalWidth * 1.2) return;
      img.removeAttribute("srcset");
      img.src = big.src;
    };
    big.src = "/p/" + code + "/media/?size=l";
  }

  // Une photo reçue prend presque toute la largeur, à ses vraies proportions.
  function enlarge(img, box) {
    var ratio = img.naturalHeight / img.naturalWidth;
    var w = Math.min(innerWidth * 0.72, 330), h = w * ratio;
    if (h > innerHeight * 0.58) { h = innerHeight * 0.58; w = h / ratio; }
    if (w < box.width * 1.05) return;
    var frames = [img];
    for (var n = img.parentElement; n && n !== room.list; n = n.parentElement) {
      var b = n.getBoundingClientRect();
      if (Math.abs(b.width - box.width) > 6 || Math.abs(b.height - box.height) > 6) break;
      frames.push(n);
    }
    if (!n || clean(n.textContent).length > 40) return; // une carte avec du texte, pas une photo seule
    frames.forEach(function (f) {
      f.style.setProperty("--dose-w", Math.round(w) + "px");
      f.style.setProperty("--dose-h", Math.round(h) + "px");
      f.setAttribute("data-dose-photo", "");
    });
    // Le site réserve parfois une hauteur fixe : on n'insiste pas, sinon la photo couvre le message suivant.
    if (n.getBoundingClientRect().height < h - 4) frames.forEach(function (f) { f.removeAttribute("data-dose-photo"); });
  }
  function pictures(zone) {
    zone.querySelectorAll("video,canvas").forEach(function (v) { if (v.offsetWidth >= 90 && !reelOverChat(v)) oneTap(v); });
    [].forEach.call(zone.querySelectorAll("img"), function (img) {
      if (seen.has(img) || !img.complete || !img.naturalWidth) return;
      seen.add(img);
      var box = img.getBoundingClientRect();
      if (box.width < 90 || box.height < 60) return; // photo de profil, emoji
      var code = codeOf(img);
      if (code) sharpThumb(img, code); else enlarge(img, box);
      oneTap(img);
    });
  }

  function atBottom(list) {
    return getComputedStyle(list).flexDirection === "column-reverse" ? Math.abs(list.scrollTop) < 60 :
      list.scrollHeight - list.scrollTop - list.clientHeight < 60;
  }
  function toBottom(list) {
    list.scrollTop = getComputedStyle(list).flexDirection === "column-reverse" ? 0 : list.scrollHeight;
  }
  function personName() {
    var found = [].filter.call(document.querySelectorAll("main h1,main h2,main header span,header span,h1,h2,a[href^='/'] span"), function (n) {
      if (n.childElementCount || !n.textContent.trim() || n.textContent.length > 40) return false;
      var box = n.getBoundingClientRect();
      return box.top < 110 && box.width > 0 && box.bottom > 0;
    })[0];
    return found ? found.textContent.trim() : "";
  }
  function chat(path) {
    var id = chatId(path);
    if (id !== room.id) {
      document.querySelectorAll("[data-dose-wall]").forEach(function (n) { n.removeAttribute("data-dose-wall"); });
      room = { id: id, list: null, name: "" };
      wear(null);
      send({ type: "chat", id: id, name: "" });
    }
    if (/^\/(u\/)?direct\//.test(path)) french(document.querySelector("main") || document.body);
    if (!id) return;
    var zone = findList();
    if (!zone) return;
    paper(zone);
    var stay = room.list && atBottom(room.list);
    bubbles(zone);
    pictures(zone);
    if (stay) toBottom(room.list);
    typing(zone);
    if (!room.name && (room.name = personName())) send({ type: "chat", id: id, name: room.name });
  }

  // Applique le fond et les couleurs choisis pour cette personne.
  function wear(next) {
    look = next || {};
    var root = document.documentElement;
    var set = function (name, value) { if (value) root.style.setProperty(name, value); else root.style.removeProperty(name); };
    set("--dose-mine", look.mine);
    set("--dose-mine-ink", look.mineInk);
    set("--dose-theirs", look.theirs);
    set("--dose-theirs-ink", look.theirsInk);
    set("--dose-wall", look.wall);
    root.setAttribute("data-dose-look", look.theirs ? "theirs" : "");
    root.toggleAttribute("data-dose-walled", !!look.wall);
    dirty = true;
    plan(true);
  }

  // Un seul appui ouvre une photo ou une vidéo reçue. Sans ceci, iOS garde le premier pour « survoler » l'image.
  var finger = null;
  function mediaUnder(target) {
    var zone = room.list || document.querySelector("main");
    if (!zone || !zone.contains(target) || target.closest(INPUT)) return false;
    for (var n = target, i = 0; n && n !== zone && i < 7; n = n.parentElement, i++) {
      var box = n.getBoundingClientRect();
      if (box.width > innerWidth * 0.85) return false;
      if (n.matches("img,video,canvas") ? box.width >= 60 && box.height >= 60 : [].some.call(n.querySelectorAll("img,video,canvas"), function (m) {
        return m.offsetWidth >= 90 && m.offsetHeight >= 60;
      })) return true;
    }
    return false;
  }
  document.addEventListener("touchstart", function (e) {
    var t = e.touches[0];
    finger = room.id && e.touches.length === 1 ? { x: t.clientX, y: t.clientY, at: Date.now(), target: e.target, low: t.clientY } : null;
  }, { capture: true, passive: true });
  document.addEventListener("touchmove", function (e) {
    if (!finger) return;
    var t = e.touches[0];
    // Le doigt descend dans les messages : le clavier se baisse, comme dans la vraie appli.
    if (keyboard && t.clientY - finger.y > 24 && !finger.target.closest(INPUT)) hideKeyboard();
    if (Math.hypot(t.clientX - finger.x, t.clientY - finger.y) > 10) finger.moved = true;
  }, { capture: true, passive: true });
  function quick(t) { return t && !t.moved && Date.now() - t.at <= 450 && !config.paused; }
  document.addEventListener("touchend", function () {
    var t = finger;
    finger = null;
    if (quick(t) && keyboard && room.list && room.list.contains(t.target) && !t.target.closest("a,button,[role=button]," + INPUT)) hideKeyboard();
  }, { passive: true });
  // Posé sur la photo elle-même, pas sur toute la page : le reste défile sans attendre.
  var framed = new WeakSet();
  function oneTap(media) {
    var frame = media;
    for (var n = media.parentElement, i = 0; n && n !== room.list && i < 7 && n.offsetWidth <= innerWidth * 0.85 &&
      n.offsetHeight < media.offsetHeight + 90; n = n.parentElement, i++) frame = n;
    if (framed.has(frame)) return;
    framed.add(frame);
    frame.addEventListener("touchend", function (e) {
      var t = finger;
      if (!quick(t) || !e.cancelable || !mediaUnder(t.target) || reelOverChat(t.target)) return;
      finger = null;
      e.preventDefault();
      click(t.target, t.x, t.y);
    }, { passive: false });
  }
  function hideKeyboard() {
    var field = document.activeElement;
    if (field && field !== document.body) field.blur();
  }

  // « En train d'écrire » : une vague plus foncée traverse la bulle.
  // Instagram n'envoie pas le texte avant son envoi, seulement le fait que quelqu'un écrit.
  var TYPING = /^(.{1,40} )?(est )?(en train d'écrire|écrit|is typing|typing)( ?(…|\.\.\.))?$/;
  function typing(zone) {
    var isTyping = function (text) { return text.length < 70 && TYPING.test(clean(text).replace(/\u2019/g, "'")); };
    var found = [].filter.call(zone.querySelectorAll("[aria-label*='crire'],[aria-label*='yping']"), function (n) {
      return isTyping(n.getAttribute("aria-label"));
    });
    var walk = document.createTreeWalker(zone, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) if (/(…|\.\.\.)$/.test(walk.currentNode.data) && isTyping(walk.currentNode.data)) found.push(walk.currentNode.parentElement);
    // La vague passe sur toute la bulle. Sur un simple bout de texte, elle en débordait.
    found = found.map(function (n) { return n.closest("[data-dose-bubble]") || n; });
    document.querySelectorAll("[data-dose-typing]").forEach(function (n) {
      if (found.indexOf(n) < 0) n.removeAttribute("data-dose-typing");
    });
    found.forEach(function (n) {
      if (!n.hasAttribute("data-dose-typing")) n.setAttribute("data-dose-typing", getComputedStyle(n).display === "inline" ? "inline" : "");
    });
  }

  // Le site laisse quelques mots en anglais dans les messages.
  var ENGLISH = [
    [/^(.{1,40}) (?:is|are) typing(?:…|\.\.\.)?$/i, "$1 écrit…"], [/^typing(?:…|\.\.\.)?$/i, "Écrit…"], [/^active now$/i, "En ligne"],
    [/^active (\d+) ?m(?:in)? ago$/i, "En ligne il y a $1 min"], [/^active (\d+) ?h ago$/i, "En ligne il y a $1 h"],
    [/^active today$/i, "En ligne aujourd\u2019hui"], [/^active yesterday$/i, "En ligne hier"]
  ];
  function french(root) {
    var walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      var node = walk.currentNode, text = node.data;
      if (text.length > 60 || !/typing|active/i.test(text) || node.parentElement.closest("[data-dose-bubble]," + INPUT)) continue;
      for (var i = 0; i < ENGLISH.length; i++) if (ENGLISH[i][0].test(text.trim())) { node.data = text.trim().replace(ENGLISH[i][0], ENGLISH[i][1]); break; }
    }
  }

  // --- Mon profil, comme dans la vraie appli ---

  var EDIT = ["modifier le profil", "modifier profil", "edit profile"];
  var NEW = ["nouveau", "nouvelle", "new"];
  var STORY = ["story", "votre story", "your story", "ajouter à la story", "add to story"];
  var GEAR = ["options", "paramètres", "réglages", "settings"];
  var NOTE = /^(note|notes|(ajouter|laisser|partager|créer|modifier) une note|votre note|ta note|your note|(leave|add|share) a note)( ?(…|\.\.\.))?$/;
  var BACK = ["retour", "back", "précédent"];

  var PROFILE =
    "[data-dose-gone],[data-dose-banner]{display:none!important}" +
    // Vignettes des J'aime : le site les laisse étroites, avec du noir autour.
    "[data-dose-mine] main [role=button]:has(>img[style*='object-fit: cover'])," +
      "[data-dose-mine] main [role=button]>img[style*='object-fit: cover']{width:100%!important}" +
    "[data-dose-ui=profile]{box-sizing:border-box;width:100vw;margin-left:calc(50% - 50vw);flex:none;display:flex;align-items:center;" +
      "color:rgb(var(--ig-primary-text));font-family:-apple-system,system-ui,sans-serif}" +
    "[data-dose-ui] svg{width:25px;height:25px;flex:none}" +
    "[data-dose-ui] button{display:flex;align-items:center;justify-content:center;flex:none;margin:0;padding:0;border:0;" +
      "background:none;color:inherit;font:inherit;cursor:pointer;-webkit-tap-highlight-color:transparent}" +
    "[data-dose-ui] button:active{opacity:.6}" +
    // Haut : « + », pseudo souligné, menu.
    "[data-dose-card]{display:contents}[data-dose-top]{padding:6px 18px;gap:12px;justify-content:space-between;position:sticky;top:0;z-index:3;" +
      "background:rgb(var(--ig-primary-background))}" +
    "[data-dose-top]>button{width:48px;height:48px;border-radius:16px;background:rgba(var(--ig-primary-text),.11)}" +
    "[data-dose-ui] [data-dose-do=switch]{flex:0 1 auto;width:auto;min-width:0;gap:7px;background:none}" +
    "[data-dose-do=switch] b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding-bottom:3px;line-height:1.1;" +
      "font-size:25px;font-weight:700;border-bottom:2px solid currentColor}" +
    "[data-dose-do=switch] svg{width:19px;height:19px}" +
    // Photo, nom et chiffres. La note est une bulle posée sur la photo.
    "[data-dose-head]{padding:12px 18px 16px;gap:24px}[data-dose-head][data-dose-noted]{padding-top:34px}" +
    "[data-dose-face]{position:relative;flex:none;width:95px;height:95px}" +
    "[data-dose-ui] [data-dose-do=avatar]{width:95px;height:95px;border-radius:50%;background:rgba(var(--ig-primary-text),.11)}" +
    "[data-dose-do=avatar] img{width:100%;height:100%;border-radius:50%;object-fit:cover}" +
    "[data-dose-ui] [data-dose-do=avatar][data-dose-ring]{background:linear-gradient(45deg,#ffb02e,#ff2d6f 50%,#c52bdc)}" +
    "[data-dose-do=avatar][data-dose-ring] img{width:87px;height:87px;border:2px solid rgb(var(--ig-primary-background))}" +
    "[data-dose-do=avatar] i{position:absolute;right:-1px;bottom:-1px;width:25px;height:25px;border-radius:50%;display:flex;" +
      "align-items:center;justify-content:center;background:rgb(var(--ig-primary-text));color:rgb(var(--ig-primary-background));" +
      "box-shadow:0 0 0 3px rgb(var(--ig-primary-background))}[data-dose-do=avatar] i svg{width:15px;height:15px}" +
    "[data-dose-ui] [data-dose-do=note]{position:absolute;left:-6px;top:-24px;z-index:1;max-width:116px;min-height:34px;padding:7px 12px;" +
      "border-radius:17px;background:rgb(var(--ig-elevated-background));box-shadow:0 1px 8px rgba(0,0,0,.28);font-size:12px;line-height:15px;text-align:left}" +
    "[data-dose-do=note]::before,[data-dose-do=note]::after{content:'';position:absolute;border-radius:50%;background:inherit}" +
    "[data-dose-do=note]::before{width:10px;height:10px;left:18px;bottom:-4px}[data-dose-do=note]::after{width:5px;height:5px;left:26px;bottom:-11px}" +
    "[data-dose-do=note] span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere}" +
    "[data-dose-do=note][data-dose-blank] span{color:rgb(var(--ig-secondary-text))}" +
    "[data-dose-info]{flex:1;min-width:0}[data-dose-info] strong{display:block;margin-bottom:12px;font-size:16px;font-weight:700;" +
      "overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    "[data-dose-stats]{display:flex;justify-content:space-between;gap:8px}" +
    "[data-dose-ui] [data-dose-stats] button{flex-direction:column;align-items:flex-start;font-size:15px;line-height:1.3}" +
    "[data-dose-stats] b{font-size:18px;font-weight:700}" +
    "[data-dose-ui][data-dose-bio]{display:block;padding:0 18px 8px;font-size:14px;line-height:1.35;white-space:pre-line}[data-dose-bio]:empty,[data-dose-best]:empty{display:none!important}" +
    "[data-dose-best]{gap:14px;padding:4px 18px 10px;overflow-x:auto}[data-dose-ui] [data-dose-best] button,[data-dose-best] button{flex-direction:column;gap:5px;width:68px;font-size:12px}" +
    "[data-dose-best] img{width:62px;height:62px;border-radius:50%;object-fit:cover}[data-dose-best] span{max-width:68px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    // Boutons, puis J'aime, Enregistrés et Republiés sur une ligne.
    "[data-dose-actions]{gap:6px;padding:10px 18px 14px}" +
    "[data-dose-actions] button{height:36px;border-radius:9px;font-size:15px;font-weight:600;white-space:nowrap;" +
      "background:rgba(var(--ig-primary-text),.11)}" +
    "[data-dose-actions] button:not([data-dose-do=people]){flex:1 1 0;min-width:0}" +
    "[data-dose-actions] [data-dose-do=people]{width:36px}[data-dose-actions] svg{width:19px;height:19px}" +
    "[data-dose-lists] button{position:relative;flex:1 1 0;height:52px;color:rgb(var(--ig-secondary-text))}" +
    "[data-dose-lists] button[aria-current]{color:inherit}" +
    "[data-dose-lists] button[aria-current]::after{content:'';position:absolute;bottom:0;left:22%;right:22%;height:2px;" +
      "border-radius:1px;background:currentColor}" +
    "[data-dose-sheet]{position:fixed;inset:0;z-index:2147483000;border:0;background:rgba(0,0,0,.45);display:flex;align-items:flex-end}" +
    "[data-dose-sheet]>div{width:100%;box-sizing:border-box;padding:10px 12px calc(20px + env(safe-area-inset-bottom,0px));" +
      "border-radius:22px 22px 0 0;background:rgb(var(--ig-elevated-background));color:rgb(var(--ig-primary-text));" +
      "font-family:-apple-system,system-ui,sans-serif;animation:dose-rise .25s cubic-bezier(.2,.9,.3,1)}" +
    "@keyframes dose-rise{from{transform:translateY(100%)}}" +
    "[data-dose-sheet] h2{margin:12px 0 8px;text-align:center;font-size:17px;font-weight:700}" +
    "[data-dose-ui] [data-dose-sheet] button,[data-dose-sheet] button{width:100%;min-height:54px;justify-content:flex-start;gap:14px;padding:0 10px;font-size:16px}" +
    "[data-dose-note]{position:fixed;left:24px;right:24px;bottom:110px;z-index:2147483001;padding:14px 18px;border-radius:16px;" +
      "background:rgb(var(--ig-primary-text));color:rgb(var(--ig-primary-background));text-align:center;" +
      "font:600 15px/1.35 -apple-system,system-ui,sans-serif}";

  function button(action, icon, text) {
    var b = make("button", { type: "button", "data-dose-do": action }, icon ? svg(icon) : "");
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
    var n = make("div", { "data-dose-note": "", "data-dose-ui": "note", role: "status" });
    n.textContent = text;
    document.documentElement.appendChild(n);
    setTimeout(function () { n.remove(); }, 4000);
  }

  // Ce que l'on sait de mon profil : il s'affiche tout de suite, même avant que le site ait répondu.
  var card = {};
  try { card = parse(kept("dose-card")) || {}; } catch (e) { /* rien de gardé */ }
  if (card.me !== me) card = {};
  function learnCard(next) {
    next.me = me;
    var text = JSON.stringify(next);
    if (text === JSON.stringify(card)) return;
    card = next;
    keep("dose-card", text);
  }

  // Mon compte est-il privé ? Lu dans les données que le site met dans sa propre page.
  var asked = false;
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
    var secret = null;
    var save = function () { if (secret !== null) { learnCard(Object.assign({}, card, { secret: secret })); stale = true; plan(true); } };
    [].some.call(document.scripts, function (s) { return (secret = privacy(s.textContent)) !== null; });
    if (secret !== null) return save();
    fetch("/" + me + "/").then(function (r) { return r.text(); }).then(function (text) {
      secret = privacy(text);
      save();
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

  function gone(node) { if (node && !node.hasAttribute("data-dose-gone")) node.setAttribute("data-dose-gone", ""); }
  function write(node, text) { if (node.textContent !== text) node.textContent = text; }

  var site = {}; // les boutons du site que les nôtres remplacent
  var stale = true; // le haut du profil a changé
  var drawn = ""; // ce que la carte montre déjà
  function cardBox() { return document.querySelector("[data-dose-card]"); }
  function profile(path) {
    var list = profileList(path, me);
    if (list === null) return clearProfile();
    var main = document.querySelector("main");
    var tabs = !list && main && main.querySelector("[role=tablist]");
    var edit = tabs && ([].filter.call(main.querySelectorAll("a[href^='/accounts/edit']"), function (a) {
      return !a.closest("[data-dose-ui]");
    })[0] || named(main, EDIT)[0]);
    var whole = !!(tabs && edit);
    // Mon profil n'a pas la forme attendue : on laisse celui du site.
    if (!whole && (!card.stats || !list && Date.now() - movedAt > 5000)) return clearProfile();
    if (cardBox() && !stale && drawn === list) return;
    stale = false;
    drawn = list;
    document.documentElement.setAttribute("data-dose-mine", "");
    if (whole) { askPrivacy(); harvest(main, tabs, edit); }
    draw(list);
    hideHeader(main);
  }
  function clearProfile() {
    if (!document.documentElement.hasAttribute("data-dose-mine")) return;
    document.documentElement.removeAttribute("data-dose-mine");
    document.querySelectorAll("[data-dose-card]").forEach(function (n) { n.remove(); });
    document.querySelectorAll("[data-dose-gone]").forEach(function (n) { n.removeAttribute("data-dose-gone"); });
    site = {};
    stale = true;
  }

  // Lit la photo, le nom, la note, la bio et les chiffres du site, puis cache tout ce qu'il affiche au-dessus de ses photos.
  function harvest(main, tabs, edit) {
    var blocks = [];
    for (var n = tabs; n && n !== main; n = n.parentElement) {
      for (var before = n.previousElementSibling; before; before = before.previousElementSibling) blocks.push(before);
    }
    var above = [];
    blocks.forEach(function (b) { above.push(b); above.push.apply(above, b.querySelectorAll("*")); });
    above = above.filter(function (n) { return !n.closest("svg"); });
    var highlight = function (n) { return n.closest("a[href*='/stories/highlights/']"); };
    var photos = above.filter(function (n) { return n.tagName === "IMG" && !highlight(n); });
    var photo = photos.filter(function (n) { return /photo de profil|profile (photo|picture)/.test(clean(n.alt)); })[0] || photos[0];
    var title = /^(?:\(\d+\+?\)\s*)?(.*?)\s*\(@([\w.]+)\)/.exec(document.title);
    var full = title && title[2] === me ? title[1] : "";
    var next = { full: full || card.full || "", photo: photo ? photo.src : card.photo || "", secret: card.secret, ring: false, stats: {}, bio: "", best: [] };
    var used = [edit];
    Object.keys(STATS).forEach(function (k) {
      var found = stat(above, STATS[k]);
      if (!found) { if (card.stats && card.stats[k]) next.stats[k] = card.stats[k]; return; }
      next.stats[k] = { number: found.number, name: found.name };
      site[k] = found.node.closest("a,button,[role=button],[role=link]") || found.node;
      used.push(found.node);
    });
    above.forEach(function (n) { // stories à la une
      if (!n.matches("a[href*='/stories/highlights/']")) return;
      var image = n.querySelector("img"), href = n.getAttribute("href");
      if (image && !next.best.some(function (b) { return b.href === href; })) next.best.push({ href: href, src: image.src, name: n.textContent.trim().slice(0, 30) });
    });
    var names = above.filter(function (n) {
      var text = clean(n.textContent);
      return !n.childElementCount && (text === me.toLowerCase() || full && text === clean(full));
    });
    var zone = photo;
    if (photo) {
      site.avatar = photo.closest("button,[role=button],a") || photo;
      // Le cadre autour de ma photo : il contient aussi ma note.
      var borders = used.concat(names, tabs).filter(Boolean);
      while (zone.parentElement && zone.parentElement !== main && !borders.some(function (b) { return zone.parentElement.contains(b); }) &&
        !zone.parentElement.querySelector("a[href*='/stories/highlights/']")) zone = zone.parentElement;
      next.ring = !!zone.querySelector("canvas");
      var said = [].filter.call(zone.querySelectorAll("*"), function (n) {
        return !n.childElementCount && !n.closest("svg") && n.textContent.trim();
      }).map(function (n) { return { node: n, text: n.textContent.trim() }; })[0];
      var icon = said ? null : above.filter(function (n) {
        return n !== photo && !n.contains(photo) && NOTE.test(clean(n.getAttribute("aria-label") || n.childElementCount < 3 && n.textContent));
      })[0];
      if (said || icon) {
        var bubble = said ? said.node : icon;
        site.note = bubble.closest("button,[role=button],a") || bubble;
        next.note = said && !NOTE.test(clean(said.text)) ? said.text.slice(0, 80) : "";
      }
    }
    // La bio : le texte sans bouton qui suit mon nom.
    var bio = above.filter(function (n) {
      return !n.childElementCount && n.textContent.trim() && !n.closest("a,button,[role=button],h1,h2,li,ul") && !(zone && zone.contains(n)) &&
        names.indexOf(n) < 0 && !used.some(function (u) { return u && (u.contains(n) || n.contains(u)); });
    }).map(function (n) { return n.textContent.trim(); });
    next.bio = bio.filter(function (t, i) { return bio.indexOf(t) === i && !/^@?[\w.]+$/.test(t); }).join("\n").slice(0, 300);
    site.top = named(main, NEW)[0];
    learnCard(next);
    blocks.concat(tabs).forEach(function (b) { gone(b); });
  }

  // Dessine le haut du profil. Il est posé avant le site, pas dedans : il ne peut donc exister qu'une fois,
  // et reste en place quand le site passe des J'aime aux Enregistrés.
  function draw(list) {
    var box = cardBox();
    if (!box) {
      box = make("div", { "data-dose-ui": "card", "data-dose-card": "" });
      var top = make("div", { "data-dose-ui": "profile", "data-dose-top": "" }), plus = button("create", "plus"), gear = button("gear", "gear");
      plus.setAttribute("aria-label", "Créer");
      gear.setAttribute("aria-label", "Paramètres");
      top.append(plus, button("switch", ""), gear);
      top.children[1].appendChild(make("b")).textContent = me;
      var head = make("div", { "data-dose-ui": "profile", "data-dose-head": "" });
      var face = make("div", { "data-dose-face": "" }), avatar = button("avatar", "");
      avatar.setAttribute("aria-label", "Ajouter une story");
      avatar.append(make("img", { alt: "" }), make("i", {}, svg("plus")));
      face.appendChild(avatar);
      head.append(face, make("div", { "data-dose-info": "" }, "<strong></strong><div data-dose-stats></div>"));
      var actions = make("div", { "data-dose-ui": "profile", "data-dose-actions": "" }), people = button("people", "people");
      people.setAttribute("aria-label", "Suggestions de comptes à suivre");
      actions.append(button("edit", "", "Modifier"), button("share", "", "Partager le profil"), people);
      var lists = make("div", { "data-dose-ui": "profile", "data-dose-lists": "" });
      [["likes", "heart", "J\u2019aime"], ["saved", "save", "Enregistrés"], ["reposts", "repost", "Republiés"]].forEach(function (x) {
        var b = button(x[0], x[1]);
        b.setAttribute("aria-label", x[2]);
        lists.appendChild(b);
      });
      box.append(top, head, make("div", { "data-dose-ui": "profile", "data-dose-bio": "" }), actions,
        make("div", { "data-dose-ui": "profile", "data-dose-best": "" }), lists);
    }
    if (box.parentElement !== document.body || document.body.firstElementChild !== box) document.body.insertBefore(box, document.body.firstChild);
    var find = function (name) { return box.querySelector("[data-dose-" + name + "]"); };

    var image = find("head").querySelector("img");
    if (card.photo && image.src !== card.photo) image.src = card.photo;
    find("do=avatar").toggleAttribute("data-dose-ring", !!card.ring);
    write(box.querySelector("strong"), card.full || me);
    var say = find("do=note");
    find("head").toggleAttribute("data-dose-noted", card.note !== undefined);
    if (card.note === undefined) { if (say) say.remove(); } else {
      if (!say) { say = button("note", "", "…"); find("face").appendChild(say); }
      write(say.firstChild, card.note || "Note…");
      say.setAttribute("aria-label", card.note ? "Ma note : " + card.note : "Ajouter une note");
      say.toggleAttribute("data-dose-blank", !card.note);
    }
    Object.keys(STATS).forEach(function (k) {
      var b = find("do=" + k), s = card.stats && card.stats[k];
      if (!s) return;
      if (!b) { b = button(k, ""); b.append(make("b"), make("span")); find("stats").appendChild(b); }
      write(b.firstChild, s.number);
      write(b.lastChild, s.name);
    });
    write(find("bio"), card.bio || "");
    var best = card.best || [], row = find("best"), key = JSON.stringify(best);
    if (row.doseKey !== key) {
      row.doseKey = key;
      row.textContent = "";
      best.forEach(function (x) {
        var b = button("best", "");
        b.doseHref = x.href;
        b.append(make("img", { alt: "", src: x.src }), make("span"));
        b.lastChild.textContent = x.name;
        row.appendChild(b);
      });
    }
    [].forEach.call(find("lists").children, function (b) {
      var on = list === b.getAttribute("data-dose-do");
      if (on !== b.hasAttribute("aria-current")) b.toggleAttribute("aria-current", on);
    });
    var name = find("top").children[1];
    if (card.secret && !name.querySelector("[data-dose-lock]")) name.insertAdjacentHTML("afterbegin", svg("lock", "data-dose-lock"));
  }

  // L'en-tête du site ferait doublon avec le nôtre : on le cache, avec sa flèche de retour.
  function hideHeader(main) {
    var back = backIcons()[0];
    var inner = back && main && main.contains(back);
    [gearButton(), back].concat([].filter.call(document.querySelectorAll("h1,h2,header span,header a,nav span"), function (n) {
      return clean(n.textContent) === me.toLowerCase();
    })).forEach(function (n) {
      if (!n || main && main.contains(n) && !(inner && n === back) || n.closest("[data-dose-ui],[data-dose-old],[role=dialog]")) return;
      site.switcher = clean(n.textContent) === me.toLowerCase() && n.closest("button,[role=button],a") || site.switcher;
      if (n.closest("[data-dose-gone]")) return;
      while (n.parentElement && n.parentElement !== document.body && n.parentElement !== main && !(main && n.parentElement.contains(main)) &&
             !n.parentElement.contains(oldRow) && !n.parentElement.querySelector("[data-dose-ui]") && n.parentElement.offsetHeight < 160) n = n.parentElement;
      gone(n);
    });
  }
  // Les flèches de retour du site, en haut de l'écran.
  function backIcons() {
    return [].filter.call(document.querySelectorAll("svg"), function (n) {
      if (n.hasAttribute("data-dose-own") || BACK.indexOf(label(n)) < 0 || n.closest("[data-dose-ui]")) return false;
      var box = n.getBoundingClientRect();
      return box.width > 0 && box.top > -5 && box.top < 130;
    });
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

  function closeSheet() {
    document.querySelectorAll("[data-dose-sheet]").forEach(function (n) { n.remove(); plan(true); });
  }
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
    plan(true);
  }

  // Appuie sur le bouton du site. Il n'existe que sur la page du profil : on y revient s'il le faut.
  function pressSite(name) {
    if (site[name] && site[name].isConnected) return site[name].click();
    var home = "/" + me + "/", begin = Date.now();
    if (location.pathname === home) return;
    go(home);
    var timer = setInterval(function () {
      var ready = site[name] && site[name].isConnected;
      if (!ready && Date.now() - begin < 4000) return;
      clearInterval(timer);
      if (ready) site[name].click();
    }, 100);
  }
  // Ouvre une liste sans quitter le profil. Touchée une deuxième fois, elle revient aux publications.
  function openList(name, path) {
    var home = "/" + me + "/", here = profileList(location.pathname, me);
    scrollTo(0, 0);
    if (here === name) return go(home);
    // Les onglets du site n'existent que sur mon profil : depuis une autre liste, on passe par lui.
    if (name === "likes" || !here || siteLink(path)) return go(path);
    go(home, false, function () {
      var begin = Date.now();
      (function look() {
        if (location.pathname !== home) return;
        var tabs = document.querySelector("main [role=tablist]");
        if (siteLink(path) || tabs && Date.now() - begin > 250 || Date.now() - begin > 1500) return go(path);
        setTimeout(look, 40);
      })();
    });
  }
  var ACTIONS = {
    create: createSheet,
    "switch": function () { pressSite("switcher"); },
    avatar: function () { // ma story s'il y en a une, sinon en ajouter une
      if (!card.ring) ACTIONS["new-story"]();
      else if (site.avatar && site.avatar.isConnected) site.avatar.click();
      else go("/stories/" + me + "/");
    },
    note: function () { pressSite("note"); },
    posts: function () { if (location.pathname !== "/" + me + "/") go("/" + me + "/"); },
    followers: function () { pressSite("followers"); },
    following: function () { pressSite("following"); },
    best: function (b) { go(b.doseHref); },
    edit: function () { go("/accounts/edit/"); },
    people: function () { go("/explore/people/"); },
    likes: function () { openList("likes", LIKES); },
    saved: function () { openList("saved", "/" + me + "/saved/"); },
    reposts: function () { openList("reposts", "/" + me + "/reposts/"); },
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
        if (document.querySelector("[role=dialog]:not([data-dose-ui])")) return;
        note("Touche « Votre story » en haut de l\u2019accueil pour ajouter une story.");
        leave("home", "/");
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
    if (b) ACTIONS[b.getAttribute("data-dose-do")](b);
  }, true);

  // --- Suivi de la page : Instagram change d'adresse sans recharger ---

  // Change de page comme le fait le site, sans tout recharger. Le plus sûr : toucher son propre lien, même caché.
  // À défaut, on lui annonce la nouvelle adresse. S'il n'affiche rien, la page se recharge.
  function plain(path) { return path.replace(/[?#].*$/, ""); }
  function siteLink(path) {
    return [].filter.call(document.querySelectorAll("a[href]"), function (a) {
      return a.getAttribute("href") === path && !a.hasAttribute("data-dose-search") && !a.closest("[data-dose-ui],article,[role=dialog]");
    })[0];
  }
  var announcing = false; // c'est nous qui annonçons l'adresse, pas un vrai retour
  var going = 0; // moment où l'on a demandé une page : c'est alors go() qui vérifie qu'elle s'affiche
  function go(path, replace, then) {
    if (plain(path) === location.pathname) return scrollTo(0, 0);
    var link = !replace && siteLink(path);
    var before = pageStamp();
    going = Date.now();
    if (link) link.click(); else {
      history[replace ? "replaceState" : "pushState"]({}, "", path);
      announcing = true;
      dispatchEvent(new PopStateEvent("popstate", { state: {} }));
      announcing = false;
    }
    arrive(before, function (shown) {
      going = 0;
      if (!shown) { if (location.pathname === plain(path)) location.reload(); else location.assign(path); } else if (then) then();
    }, link ? 12000 : 6000);
  }
  // Ce qui change forcément quand le site affiche une autre page.
  var inMain = 0;
  function pageStamp() {
    var main = document.querySelector("main");
    return { main: main, first: main && main.firstElementChild, count: inMain, path: location.pathname, spots: main ? null : spots() };
  }
  // Les messages n'ont pas de balise main, et le site y montre ou cache des blocs déjà là : on regarde ce qui est à l'écran.
  function spots() {
    return [0.1, 0.3, 0.5, 0.7, 0.93].map(function (y) { return document.elementFromPoint(innerWidth * 0.5, innerHeight * y); });
  }
  function changedSince(old) {
    var main = document.querySelector("main");
    if (!main && old.spots) {
      return location.pathname !== old.path && spots().filter(function (n, i) { return n !== old.spots[i]; }).length > 1;
    }
    return !!main && location.pathname !== old.path && (main !== old.main || main.firstElementChild !== old.first || inMain - old.count > 2);
  }
  var waiting = 0;
  // `patience` : au bout de ce temps, le site n'a rien affiché. Recharger trop tôt relance tout de zéro : plus lent encore.
  function arrive(before, done, patience) {
    var turn = ++waiting, begin = Date.now();
    var wheel = null;
    (function look() {
      if (turn !== waiting) { if (wheel) wheel.remove(); return; }
      var shown = changedSince(before), late = Date.now() - begin;
      if (!shown && late > 250 && !wheel) document.documentElement.appendChild(wheel = make("div", { "data-dose-wait": "", "data-dose-own": "" }));
      if (!shown && late < (patience || 2500)) return setTimeout(look, 40);
      if (wheel) wheel.remove();
      send({ type: "arrived" }, true);
      if (done) done(shown);
    })();
  }

  // Retour : vers la page d'avant, et jamais vers un autre menu.
  var depth = 0; // pages ouvertes depuis la première de ce menu
  function back() {
    if (depth <= 0) return go(rootPath());
    var before = pageStamp();
    send({ type: "turn", way: -1 }, true);
    history.back();
    arrive(before, function (shown) { if (!shown && location.pathname !== before.path) location.reload(); }, 12000);
    // L'historique n'a pas bougé : plutôt la première page du menu qu'un rond qui tourne.
    var turn = waiting;
    setTimeout(function () {
      if (turn !== waiting || location.pathname !== before.path || changedSince(before)) return;
      waiting++;
      depth = 0;
      go(rootPath());
    }, 2500);
  }
  document.addEventListener("click", function (e) {
    if (!tab || !e.isTrusted || !e.target.closest || /^\/(stories|create|accounts\/(login|password|signup|emailsignup))\//.test(location.pathname)) return;
    var pressed = e.target.closest("a,button,[role=button]");
    var icon = pressed && pressed.querySelector("svg");
    if (!icon || e.target.closest("[role=dialog],[data-dose-ui]") || backIcons().indexOf(icon) < 0) return;
    e.preventDefault();
    e.stopImmediatePropagation(); // c'est un lien vers l'accueil : la règle suivante changerait de menu
    back();
  }, true);

  // Chaque menu a sa propre fenêtre du site, gérée par l'appli. Un lien vers un autre menu y mène.
  function leave(name, path) {
    if (tab && tab !== name) send({ type: "open", tab: name, path: path }, true); else go(path);
  }
  document.addEventListener("click", function (e) {
    var link = e.target.closest && e.target.closest("a[href]");
    if (!link) return;
    var path = link.getAttribute("href");
    if (link.hasAttribute("data-dose-search")) {
      e.preventDefault();
      e.stopPropagation();
      return go(path);
    }
    var name = e.isTrusted && tab && !link.closest("[data-dose-old]") && menuOf(path, me);
    if (!name || name === tab) return;
    e.preventDefault();
    e.stopPropagation();
    leave(name, path);
  }, true);
  // Le site a ouvert lui-même un autre menu : on l'ouvre dans sa fenêtre, et celle-ci revient où elle était.
  var strayAt = 0;
  function stray(path) {
    var name = tab && me && menuOf(path, me);
    if (!name || name === tab || !lastPath) return false;
    // Sans page précédente, le site revient de lui-même à l'accueil. On reste dans ce menu.
    if (name === "home" && Date.now() - strayAt > 4000) {
      strayAt = Date.now();
      go(rootPath(), true);
      return true;
    }
    leave(name, path);
    history.back();
    setTimeout(function () { if (menuOf(location.pathname, me) === name) go(rootPath(), true); }, 700);
    return true;
  }
  function rootPath() {
    return tab === "direct" ? "/direct/inbox/" : tab === "profile" ? "/" + me + "/" : tab === "reels" ? "/reels/" : "/";
  }

  function check() {
    var root = document.documentElement;
    if (!root) return;
    if (!style.isConnected) root.appendChild(style);

    var path = location.pathname;
    var id = reelId(path);
    var moved = path !== lastPath;
    var target = redirect(path, config, firstReel);
    if (target) {
      if (path.indexOf("/explore") === 0) go(target, true);
      else if (target !== path) location.replace(target);
      return;
    }
    if (moved && stray(path)) return;
    if (moved) {
      lastPath = path;
      movedAt = Date.now();
      dirty = everything = stale = true;
      closeSheet();
    }
    firstReel = id;
    // La zone de messages choisie vient d'être cachée par le site : on cherche la bonne.
    if (room.id && (!room.list || room.list.clientHeight < 60)) dirty = true;
    if (dirty) {
      dirty = false;
      if (Date.now() - movedAt < 3000) stale = true; // le site pose encore son en-tête
      scan(path);
      profile(path);
      chat(path);
    }
    videos();
    guard();
    // Sans barre du site, un champ de mot de passe veut dire que personne n'est connecté.
    var login = !oldRow && /^\/(accounts\/login\/?)?$/.test(path) && !!document.querySelector("input[type=password]");
    send({
      type: "page", path: path, reel: !!id, login: login, bar: !login && barShown(path), search: !login && searchMissing(path),
      back: !login && needsBack(path), ready: document.readyState === "complete" || !!document.querySelector("main a[href],main img,main input,input[type=password]"),
      noVideo: !!id && !config.videosLeft && !document.querySelector("video[data-dose-ok]")
    });
  }

  // Un passage par image au plus quand une page ou une publication arrive, cinq par seconde sinon.
  var timer = 0, frame = 0, ranAt = 0;
  function run() {
    clearTimeout(timer);
    cancelAnimationFrame(frame);
    timer = frame = 0;
    check();
    ranAt = performance.now();
  }
  function plan(now) {
    if (now) { if (!frame) frame = requestAnimationFrame(run); } else if (!timer && !frame) {
      timer = setTimeout(run, Math.max(16, 200 - (performance.now() - ranAt)));
    }
  }
  // Les pages qui s'ouvrent glissent depuis la droite, comme dans une appli. Pas les stories, ni les listes du profil.
  function slides(path) {
    var from = location.pathname;
    return !!(tab && me) && path !== from && !/^\/(stories|create|challenge|auth_platform)\//.test(path) && !/^\/stories\//.test(from) &&
      !reelId(from) && (!menuOf(path, me)) && !(profileList(path, me) !== null && profileList(from, me) !== null);
  }
  ["pushState", "replaceState"].forEach(function (name) {
    var real = history[name];
    history[name] = function (state, title, url) {
      var path = url === undefined || url === null ? location.pathname : new URL(url, location.href).pathname;
      if (name === "pushState" && path !== location.pathname) {
        depth++;
        if (slides(path)) {
          send({ type: "turn", way: 1 }, true);
          if (Date.now() - going > 12000) arrive(pageStamp());
        }
      }
      var result = real.apply(this, arguments);
      plan(true);
      return result;
    };
  });
  addEventListener("popstate", function (e) { if (!announcing) depth = Math.max(0, depth - 1); plan(true); });
  document.addEventListener("load", function (e) { // une photo de la conversation vient d'arriver
    if (room.id && e.target.tagName === "IMG") { dirty = true; plan(); }
  }, true);

  window.__dose = {
    go: go,
    wear: wear,
    search: function () { go(searchPath()); },
    keyboard: function (open) {
      keyboard = open;
      var list = room.list, stay = list && atBottom(list);
      if (stay) [0, 120, 320].forEach(function (ms) { setTimeout(function () { toBottom(list); }, ms); });
      check();
    },
    // Le menu où l'on est déjà est touché : haut de la page, ou retour à sa première page.
    back: back,
    top: function () {
      depth = menuOf(location.pathname, me) === tab ? depth : 0;
      if (menuOf(location.pathname, me) === tab) scrollTo({ top: 0, behavior: "smooth" }); else go(rootPath());
    },
    apply: function (next) {
      config = next;
      dirty = everything = true;
      paint();
      if (config.paused) document.querySelectorAll("video,audio").forEach(function (m) { m.pause(); });
      check();
    }
  };

  new MutationObserver(function (records) {
    var now = false;
    records.forEach(function (record) {
      var node = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      if (node && node.closest("[data-dose-ui]")) return;
      var added = [].filter.call(record.addedNodes, function (n) { return n.nodeType === 1; });
      var ours = function (n) { return n.nodeType === 1 && (n.hasAttribute("data-dose-ui") || n.hasAttribute("data-dose-own") || n === style); };
      if (added.length ? added.every(ours) : record.removedNodes.length && [].every.call(record.removedNodes, ours)) return;
      dirty = true;
      var post = node && node.closest("article");
      if (post) touched.add(post);
      if (added.length && node && !post && node.closest("main")) inMain += added.length;
      if (!now) now = added.some(function (n) { return n.matches("article,main") || !!n.querySelector("article,main,[role=tablist]"); });
      if (!stale && node && node.closest("[data-dose-gone]")) stale = true; // le haut de mon profil, que l'on cache
    });
    if (now) stale = true;
    if (dirty) plan(now);
  }).observe(document, { childList: true, subtree: true });
  paint();
  check();
  setInterval(check, 1000); // les pages en attente n'ont pas d'image à dessiner
})();
