# Passation du projet Dose (1er janvier 2027)

Répondre en français, simplement.

## Objectif
Appli **iPhone seulement** qui ouvre directement le site officiel d'Instagram, avec des limites
réglables. Gratuite et open source, sans aucun coût pour le développeur ni les utilisateurs.

## Décisions de l'utilisateur
- Nom : **Dose Insta** (sous l'icône et dans l'appli) ; le code, le fichier et l'identifiant restent `Dose`. Noms refusés : Calme, Mollo. Logo escargot refusé.
- Logo dans l'esprit d'Instagram, sans appareil photo. Couleurs violet et jaune.
- La version Android ne l'intéresse pas : `android/` et `shared/filters.js` sont l'ancien projet, plus construits.
- Idées non retenues : fil abonnements seulement, réglages protégés, page d'ouverture au choix,
  masquer stories ou « J'aime », pause avant d'ouvrir, horaires selon le jour.

## Code
- `Web/dose.js` : filtres injectés dans Instagram. Tests : `node Web/test.js`.
- `Sources/Page.swift` : une fenêtre du site par menu (`Tab`, `Page`) et le glissement entre elles (`Stage`).
  `Browser.swift` : crée, garde et prépare ces fenêtres, reçoit les messages de dose.js, suit le clavier.
  `GlassBar.swift` : barre du bas et icônes. `DoseApp.swift` : écran principal, barre du haut, blocages.
  `ChatLook.swift` : fond et couleurs par conversation. `Options.swift` : réglages, modes, compteurs.
  `Screens.swift` : style et écrans violets. `SettingsView.swift` : réglages, bilan, aide.
- `Essais/Essais.swift` : essai automatique qui touche l'écran d'un iPhone 14 virtuel, avec le faux compte `Web/essai.html`.
- `project.yml` (XcodeGen), `.github/workflows/build.yml` et `.github/xcode.sh` (fabrication sur GitHub).
- Branche `captures` : captures du dernier essai, remplacées à chaque fois, même s'il échoue. Les erreurs et les « MESURE » sont dans le résumé public.
  Le faux site s'y charge avec `loadSimulatedRequest` : avec `loadHTMLString`, WebKit ne garde pas d'historique et « retour » ne fait rien.
- `apercu/dose.html` : maquettes (`?vue=reglages`, `?vue=limites`, `?vue=icone` pour refaire le logo).

### Entre dose.js et l'appli
- L'appli donne `__doseConfig` et `__doseTab`, puis appelle `__dose.go / top / search / wear / keyboard / apply`.
- dose.js envoie `page` (adresse, barre visible, loupe, retour, prête, connexion), `turn` puis `arrived` (glissement d'une page à l'autre), `me` (pseudo, non lus), `chat` (conversation ouverte),
  `open` (lien vers un autre menu) et `video`. Un message identique au précédent n'est pas renvoyé, sauf `video` et `open`.

## État
- Dépôt public : https://github.com/k-evo-dev/dose-instagram (ex-`dose`). Jamais de signature Claude dans les commits.
- Chaque envoi sur `main` fabrique l'appli, l'essaie, puis la publie dans Releases si l'essai réussit. `[skip ci]` pour l'éviter.
- Compile sur GitHub (Mac Intel, car `macos-latest` restait sans machine libre ; GitHub retire les Mac Intel en 2027).
- Installée sur l'iPhone 14 de l'utilisateur, compte connecté.
- Vu sur le vrai site connecté le 2 janvier 2027 (navigateur intégré, dose.js chargé à la main) : accueil, stories, liste des messages,
  une conversation, profil, J'aime, Enregistrés, Republiés, contacts, Modifier. Pas encore vus : Reel reçu, appel, demandes de messages.

### Le vrai site, ce qui surprend
- Les messages n'ont ni `main` ni `role=row`. La liste des discussions reste dans la page, cachée (0 x 0), sous la conversation.
- Les bulles sont arrondies par un contour (`outline`) de la couleur du fond du site : le rendre transparent sur un autre fond.
- La flèche de retour des pages du profil est un lien vers `/`.
- Stories : le cube entre deux personnes est un `Element.animate()` de 350 ms, sans évènement. La vidéo suivante démarre à sa fin.
- Panneau du navigateur caché : une image par seconde. Ne pas y mesurer de durées.

## À ne pas casser
- Fluidité d'abord. Mesurer avant et après dans Chrome (processeur ralenti 4 fois) : rien qui relise toute la page à chaque changement.
- Changer de menu = changer de fenêtre, jamais recharger. Dans une page, `go()` (pushState + popstate).
- La barre du bas est celle de l'appli (Swift), fixe. Celle du site reste cachée (`data-dose-old`) et fournit pseudo, non lus et bouton « + ».
- Icônes : toutes de la galerie Solar (bords arrondis), en contour. Celles que Dose ajoute en haut (réglages, fond) sont jaunes. Cloche rouge s'il y a du nouveau. Dans la barre du bas, seule celle du menu actif est pleine.
- Jamais d'écouteur `touchmove` ou `touchend` non passif sur toute la page : l'iPhone attendrait le site avant de défiler (`guard`, `oneTap`).
- Le temps passé dans les messages compte. Après la limite, l'écran de blocage s'affiche partout, avec un bouton vers les messages.
- `go()` touche le vrai lien du site s'il existe, sinon annonce l'adresse, et recharge en dernier recours (6 à 12 s, jamais plus tôt). Retour : `back()`, jamais vers un autre menu.
- La page ne change pas de taille quand on défile. Elle se réduit seulement pour le clavier (`Browser.keyboard`),
  et la barre « OK » d'iOS est retirée (`SiteView`) : elle créait l'écart au-dessus du clavier.
- Recherche : loupe sur l'accueil, avant la cloche. Si elle n'a pas de place, l'appli la montre dans la barre du haut.
- Fil : après 10 publications masquées à la suite, `endFeed` arrête le chargement, sinon Instagram charge sans fin.
- Profil : une seule carte (`data-dose-card`), posée avant le site et non dedans, sinon elle se dédouble. Redessiné d'après la vraie appli. Trois onglets (J'aime, Enregistrés, Republiés) qui restent dans le profil. Note en bulle sur la photo. Pas de Threads.
- Vidéos : meilleure qualité, 1440p au plus. Stories : 720p et chargées d'avance, pour passer vite d'une personne à l'autre.
- Voir le texte de quelqu'un avant son envoi est impossible : Instagram signale seulement qu'il écrit.
- Protection du compte ado : ne pas la désactiver ni la contourner.
- Dans Chrome, simuler le bas de l'iPhone (`Emulation.setSafeAreaInsetsOverride`, 34 px).

## Prochaines étapes
1. Confirmer sur l'iPhone : fluidité, stories, thèmes, taille des photos reçues.
2. Ajuster les filtres (pubs, suggestions, Reel unique) selon ses retours.

## Contraintes
- Pas d'App Store sans 99 € par an. Un logo et un usage si proches d'Instagram y seraient aussi risqués.
- Compte Apple gratuit : appli à rafraîchir tous les 7 jours.
