# Dose Insta

Instagram sur iPhone, avec tes limites. Gratuit et open source (licence MIT).
Le site officiel d'Instagram s'ouvre dans l'appli, qui applique tes réglages.
Dose Insta n'est pas liée à Instagram ni à Meta.

**[Télécharger Dose.ipa](https://github.com/k-evo-dev/dose-instagram/releases/latest/download/Dose.ipa)** ([étapes d'installation](#installer-sur-iphone))

![Instagram dans Dose](apercu/dose-instagram.png)
![Réglages](apercu/dose-reglages.png)
![Limites et bilan](apercu/dose-limites.png)

Ces images sont des maquettes (`apercu/dose.html`), avec des comptes inventés.
Photos : picsum.photos (Unsplash).

**Version 1.0 : à tester.** Instagram change souvent son site. Si une pub ou une suggestion
passe, il faut compléter les listes de mots en haut de `Web/dose.js`.

## Options

- Reels : tout bloquer, un seul à la fois, ou ne rien bloquer.
- Limite de temps et de vidéos par jour. Une vidéo compte après 3 secondes de lecture, stories comprises.
- « Ignorer la limite » quand le temps est fini : 5 minutes, 15 minutes ou 1 heure de plus. Se coupe dans les réglages.
- Blocage de nuit, avec un bouton pour ouvrir quand même tes messages si tu veux.
- Pubs et suggestions masquées.
- Thème clair, sombre ou couleur au choix, photos en noir et blanc.
- Fond et couleurs des bulles au choix pour chaque conversation, avec tes photos si tu veux. Seul ton téléphone les voit.
- Temps restant à l'écran et bilan de la semaine, gardés sur le téléphone.

## Installer sur iPhone

Il faut un ordinateur, un câble et un compte Apple gratuit.

1. Télécharge [Dose.ipa](https://github.com/k-evo-dev/dose-instagram/releases/latest/download/Dose.ipa) sur l'ordinateur.
2. Installe [Sideloadly](https://sideloadly.io) et branche l'iPhone.
3. Glisse `Dose.ipa` dans Sideloadly, entre ton compte Apple et clique sur **Start**.
4. Sur l'iPhone : Réglages > Général > VPN et gestion de l'appareil, fais confiance à ton compte.
5. Réglages > Confidentialité et sécurité > Mode développeur : active-le et redémarre.

Limite d'Apple : l'appli doit être **rafraîchie tous les 7 jours** (refais l'étape 3).

## Construire l'appli soi-même (gratuit, sans Mac)

Copie ce dépôt avec **Fork**, puis lance « Construire Dose » dans l'onglet **Actions**.
GitHub fabrique l'appli, l'essaie sur un iPhone 14 virtuel (`Essais/Essais.swift`), puis la publie dans **Releases**.

## Remplacer l'appli Instagram

Les étapes sont dans l'appli : Réglages > Ouvrir Dose Insta à la place d'Instagram.
Liens reconnus : `dose://instagram`, `dose://messages`, `dose://open?u=` suivi d'un lien Instagram encodé.

## Limites connues

- Pas de notifications pour les nouveaux messages.
- Les limites ne comptent que le temps passé dans Dose.
- La recherche reste ouverte, mais la page Explorer est remplacée quand les suggestions sont masquées.

## Essayer les filtres

`node Web/test.js`

## Icônes

Icônes de la galerie [Solar](https://www.figma.com/community/file/1166831539721848736), par 480 Design, licence [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), traits épaissis.

## Licence MIT

Copyright (c) 2027 les contributeurs de Dose

Permission is hereby granted, free of charge, to any person obtaining a copy of this
software and associated documentation files (the "Software"), to deal in the Software
without restriction, including without limitation the rights to use, copy, modify, merge,
publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons
to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or
substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED,
INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR
PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE
FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER
DEALINGS IN THE SOFTWARE.
