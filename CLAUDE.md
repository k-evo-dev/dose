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
- `Sources/Options.swift` : réglages, modes, compteurs. `Browser.swift` : la page web.
  `DoseApp.swift` : écran principal et blocages. `Screens.swift` : style et écrans violets.
  `SettingsView.swift` : réglages, bilan, aide.
- `project.yml` (XcodeGen), `.github/workflows/build.yml` (fabrication sur GitHub).
- `apercu/dose.html` : maquettes (`?vue=reglages`, `?vue=limites`, `?vue=icone` pour refaire le logo).

## État
- Dépôt public : https://github.com/k-evo-dev/dose-instagram (ex-`dose`). Jamais de signature Claude dans les commits.
- Chaque envoi sur `main` fabrique l'appli, l'ouvre sur un iPhone virtuel, puis la publie dans Releases. `[skip ci]` pour l'éviter.
- Compile sur GitHub (Mac Intel, car `macos-latest` restait sans machine libre ; GitHub retire les Mac Intel en 2027).
- Essayée sur un iPhone virtuel : accueil et page de connexion d'Instagram s'affichent.
- Installée sur l'iPhone de l'utilisateur, compte connecté (1er janvier 2027). Filtres du fil pas encore confirmés.
- Fil : après 10 publications masquées à la suite, `endFeed` arrête le chargement, sinon Instagram charge sans fin.
- Changer de page avec `go()` (pushState + popstate), jamais avec un rechargement, trop lent.
- Modèle visuel : la vraie appli Instagram, sans les Reels (barre en capsule, pastille du menu actif, pages qui glissent, double appui pour aimer).
- Dans Chrome, simuler le bas de l'iPhone (`Emulation.setSafeAreaInsetsOverride`, 34 px) : le site y ajoute des éléments invisibles sinon.
- La barre du bas est la nôtre (`data-dose-nav`) ; celle du site reste cachée (`data-dose-old`) et fournit profil, photo, non lus et bouton « + ».
- `Web/essai.html` : faux compte connecté, chargé sur l'iPhone virtuel (`DOSE_ESSAI`, version Debug seulement). Le vrai site connecté n'a jamais été vu : profil, son et vidéos restent à confirmer par l'utilisateur.
- Protection du compte ado : ne pas la désactiver ni la contourner.
- Barre du bas : toujours vérifier que les icônes reçoivent la touche (`elementFromPoint`), pas seulement le rendu.

## Prochaines étapes
1. Installer `Dose.ipa` sur l'iPhone avec Sideloadly.
   Vérifier que la recherche remplace bien le « + » de la barre du bas.
2. Ajuster les filtres (pubs, suggestions, Reel unique) sur un vrai compte.

## Contraintes
- Pas d'App Store sans 99 € par an. Un logo et un usage si proches d'Instagram y seraient aussi risqués.
- Compte Apple gratuit : appli à rafraîchir tous les 7 jours.
