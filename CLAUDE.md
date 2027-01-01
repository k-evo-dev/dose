# Passation du projet Dose (1er janvier 2027)

Répondre en français, simplement. Le dossier s'appelle encore « Calme », l'ancien nom.

## Objectif
Appli **iPhone seulement** qui ouvre directement le site officiel d'Instagram, avec des limites
réglables. Gratuite et open source, sans aucun coût pour le développeur ni les utilisateurs.

## Décisions de l'utilisateur
- Nom : **Dose**. Noms refusés : Calme, Mollo. Logo escargot refusé.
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
- Filtres testés dans Chrome sur une fausse page, pas sur un vrai fil Instagram connecté.
- Le code Swift n'a **jamais été compilé** (impossible sur Windows). Rien n'est sur GitHub.

## Prochaines étapes
1. Publier sur un dépôt GitHub public (demander l'accord avant).
2. Lancer la fabrication et corriger les erreurs de compilation.
3. Installer sur l'iPhone avec Sideloadly, puis ajuster les filtres sur un vrai compte.

## Contraintes
- Pas d'App Store sans 99 € par an. Un logo et un usage si proches d'Instagram y seraient aussi risqués.
- Compte Apple gratuit : appli à rafraîchir tous les 7 jours.
