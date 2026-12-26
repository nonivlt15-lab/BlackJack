# Blackjack

Un blackjack simple et rapide, sans publicité et sans rien à acheter. L'argent est fictif. Il s'installe sur un téléphone et marche sans connexion.

**Pour jouer : <https://nonivlt15-lab.github.io/BlackJack/>**

<p>
  <img src="capture-1.jpg" width="230" alt="L'accueil">
  <img src="capture-2.jpg" width="230" alt="Une main en cours">
  <img src="capture-3.jpg" width="230" alt="Trois mains séparées">
</p>

## L'installer sur un téléphone

Ouvrir l'adresse : le jeu propose lui-même de s'installer. Après « Plus tard », le bouton « Installer » reste dans les réglages (les trois points en haut à droite).

- **Android** : toucher « Installer ». Si le navigateur ne le fait pas tout seul, le jeu montre où toucher.
- **iPhone** : dans Safari, toucher le bouton Partager, puis « Sur l'écran d'accueil ».

## Changer quelque chose

Ouvrir le fichier sur GitHub, cliquer sur le crayon, modifier, puis « Commit changes ». Le site se met à jour en une ou deux minutes. Un téléphone qui a déjà le jeu montre la nouvelle version à la deuxième ouverture.

| Fichier | À quoi il sert |
|---|---|
| `index.html` | La page : l'accueil, les boutons, les réglages, le texte des règles |
| `style.css` | L'apparence. Les couleurs sont tout en haut |
| `regles.js` | Les règles : mélange, comptage, paiements, conseils de stratégie |
| `jeu.js` | Ce qui bouge à l'écran. Le solde de départ et les vitesses sont tout en haut |
| `sw.js` | Garde le jeu sur le téléphone pour qu'il s'ouvre sans connexion |
| `manifest.webmanifest`, `icone-*.png` | Le nom et l'icône une fois le jeu installé |
| `partage.jpg`, `capture-*.jpg` | L'image du lien dans une conversation, et celles de l'installation |

## Les règles choisies

- 4 jeux de 52 cartes (6 ou 8 au choix), remélangés quand les trois quarts sont sortis.
- La banque a une seule carte pendant que le joueur joue. Elle tire jusqu'à 16 et reste à 17.
- Le blackjack paie 3 pour 2, l'assurance 2 pour 1.
- On peut doubler sur deux cartes, séparer jusqu'à quatre mains et abandonner sauf contre un as.
- L'ampoule donne le meilleur coup, calculé pour ces règles précises. Même en suivant tous les conseils, la banque garde un petit avantage, environ 0,3 % de la mise.

Le solde et les réglages restent sur l'appareil. Le jeu n'envoie rien.
