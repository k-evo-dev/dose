// Lancer avec : node Web/test.js
const assert = require("assert");
const d = require("./dose.js");
const on = { reels: "single", ads: true, suggestions: true };
const block = { ...on, reels: "block" }, all = { reels: "all", ads: false, suggestions: false };
const post = (texts, more) => ({ home: true, texts, adLink: false, reelLink: false, ...more });

assert.equal(d.redirect("/reels/", on, null), "/");
assert.equal(d.redirect("/reels/AbC-1_/", on, null), null);
assert.equal(d.redirect("/reels/AbC/", on, "AbC"), null);
assert.equal(d.redirect("/reels/Suivant/", on, "AbC"), "/reel/AbC/");
assert.equal(d.redirect("/tom_bzh/reel/AbC/", block, null), "/");
assert.equal(d.redirect("/tom_bzh/reels/", block, null), null);
assert.equal(d.redirect("/reels/audio/123/", on, null), "/");
assert.equal(d.redirect("/reels/", all, null), null);
assert.equal(d.redirect("/explore/", on, null), "/explore/search/");
assert.equal(d.redirect("/explore/search/", on, null), null);
assert.equal(d.redirect("/explore/", all, null), null);
for (const p of ["/", "/direct/inbox/", "/direct/t/1/", "/p/AbC/", "/stories/tom/1/", "/accounts/login/"])
  assert.equal(d.redirect(p, block, null), null, p);

assert.equal(d.reason(post(["tom_bzh", "sponsorisé"]), on), "ad");
assert.equal(d.reason(post([], { adLink: true }), on), "ad");
assert.equal(d.reason(post(["marque", "suivre"]), on), "suggestion");
assert.equal(d.reason(post(["ami", "suivre"], { home: false }), on), null);
assert.equal(d.reason(post(["ami"]), on), null);
assert.equal(d.reason(post(["ami"], { reelLink: true }), on), null);
assert.equal(d.reason(post(["ami"], { reelLink: true }), block), "reel");
assert.equal(d.reason(post(["sponsorisé", "suivre"]), all), null);
assert.equal(d.clean(" Spon\u200bsorisé\u00a0"), "sponsorisé");
assert.equal(d.palette("#FFF1DC")["--ig-primary-background"], "255, 241, 220");
assert.equal(d.palette("#22303A")["--ig-primary-text"], "248, 246, 252");
const cell = (links, labels = []) => ({ links, labels, icon: true });
const bar = (plus) => [cell(["/"]), cell(["/reels/"]), plus, cell(["/direct/inbox/"]), cell(["/tom_bzh/"])];
assert.equal(d.createCell(bar(cell([], ["nouvelle publication"]))), 2);
assert.equal(d.createCell(bar(cell(["/create/select/"]))), 2);
assert.equal(d.createCell(bar(cell(["#"], ["neuer beitrag"]))), 2);
assert.equal(d.createCell(bar(cell(["/explore/"], ["rechercher"]))), -1);
const rep = (w, h, rate, codecs = "avc1") =>
  `<Representation id="${w}-${codecs}" bandwidth="${rate}" codecs="${codecs}" mimeType="video/mp4" width="${w}" height="${h}"><BaseURL>u</BaseURL></Representation>`;
const mpd = (...reps) => ({ a: [{ video_dash_manifest: `<MPD><AdaptationSet>${reps.join("")}</AdaptationSet></MPD>` }] });
const kept = (data) => d.sharpen(data, (q) => !q.type.includes("av01")).a[0].video_dash_manifest.match(/id="[^"]+/g).map((x) => x.slice(4));
assert.deepEqual(kept(mpd(rep(360, 640, 1), rep(1080, 1920, 5), rep(1080, 1920, 9, "av01"), rep(720, 1280, 3))), ["1080-avc1"]);
assert.deepEqual(kept(mpd(rep(2160, 3840, 9), rep(1440, 2560, 7), rep(720, 1280, 3))), ["1440-avc1"]);
assert.equal(kept(mpd(rep(360, 640, 1, "av01"), rep(720, 1280, 3, "av01"))).length, 2);
assert.deepEqual(d.sharpen({ video_versions: [{ width: 480, height: 854, url: "b" }, { width: 720, height: 1280, url: "a" }] }, () => true),
  { video_versions: [{ width: 720, height: 1280, url: "a" }] });
// Stories : 720p au plus, une seule photo par écran, et la première de chaque personne chargée d'avance.
const shots = [], photo = (url, w) => ({ url, width: w, height: w * 2 });
const tray = { reels_media: [{ items: [
  { image_versions2: { candidates: [photo("petite", 320), photo("grande", 1080)] } },
  { video_versions: [photo("1080", 1080), photo("720", 720)] }] }] };
const items = d.sharpen(tray, () => true, 0, shots).reels_media[0].items;
assert.deepEqual(items[0].image_versions2.candidates, [photo("grande", 1080)]);
assert.deepEqual(items[1].video_versions, [photo("720", 720)]);
assert.deepEqual(shots, [["grande"]]);
assert.equal(d.chatId("/direct/t/12_a/"), "12_a");
assert.equal(d.chatId("/direct/inbox/"), "");
assert.equal(d.profileList("/lili/", "lili"), "");
assert.equal(d.profileList("/lili/saved/", "lili"), "saved");
assert.equal(d.profileList("/your_activity/interactions/likes/", "lili"), "likes");
assert.equal(d.profileList("/tom/saved/", "lili"), null);
assert.equal(d.profileList("/lili/", ""), null);
assert.deepEqual(["/", "/reels/", "/direct/inbox/", "/lili/", "/tom/", "/direct/t/1/"].map((p) => d.menuOf(p, "lili")),
  ["home", "reels", "direct", "profile", "", ""]);
console.log("Filtres : tous les tests passent.");
