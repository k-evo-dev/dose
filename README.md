# Dose

Instagram sur iPhone, avec tes limites. Gratuit et open source (licence MIT).
Le site officiel d'Instagram s'ouvre dans l'appli, qui applique tes réglages.
Dose n'est pas liée à Instagram ni à Meta.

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
- Rallonge de 5 minutes, une fois par jour.
- Blocage de nuit, avec les messages toujours ouverts si tu veux.
- Pubs et suggestions masquées.
- Thème clair, sombre ou couleur au choix, photos en noir et blanc.
- Temps restant à l'écran et bilan de la semaine, gardés sur le téléphone.

## Construire l'appli (gratuit, sans Mac)

1. Mets ce dossier dans un dépôt GitHub **public**, avec le dossier caché `.github`.
2. Ouvre l'onglet **Actions** et attends la fin de « Construire Dose ».
3. Télécharge `Dose-iPhone`, qui contient `Dose.ipa`.

## Installer sur iPhone

Installe `Dose.ipa` avec Sideloadly ou AltStore (gratuits) et un compte Apple gratuit.
Limite d'Apple : l'appli doit être **rafraîchie tous les 7 jours**.

## Remplacer l'appli Instagram

Les étapes sont dans l'appli : Réglages > Ouvrir Dose à la place d'Instagram.
Liens reconnus : `dose://instagram`, `dose://messages`, `dose://open?u=` suivi d'un lien Instagram encodé.

## Limites connues

- Pas de notifications pour les nouveaux messages.
- Les limites ne comptent que le temps passé dans Dose.
- La recherche reste ouverte, mais la page Explorer est remplacée quand les suggestions sont masquées.

## Essayer les filtres

`node Web/test.js`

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
