# Le projet, en clair

> Ce document décrit ce que fait l'application, en français, du point de vue de ceux qui
> l'utilisent. Pour l'architecture technique, voir `PLAN.md` et `DATA_MODEL.md`.

## À quoi ça sert

Gérer une équipe de **football à 7** sur une saison : le calendrier, les compositions, le match suivi en
direct, les notes d'après-match et les statistiques de tout le monde.

## Les rôles

- **Super admin** — peut tout faire, sur toutes les équipes. Depuis `/admin`, crée, archive ou supprime une
  équipe et réinitialise le mot de passe de n'importe quel compte.
- **Coach** — gère son équipe : effectif, invitations, nomination d'autres coachs, matchs, compositions,
  mode match, blessures, postes préférés des joueurs, compétitions, publication des moyennes, réglages de
  l'équipe. Il réinitialise aussi le mot de passe d'un coéquipier, si ce compte n'appartient qu'à son équipe.
  Un coach peut aussi être joueur : il fait alors tout ce qu'un joueur fait.
- **Joueur** — se déclare blessé, choisit son flocage, note ses coéquipiers quand il est sélectionné pour un
  match, consulte les données de l'équipe.

Sans équipe, on n'a accès à rien : le seul écran disponible est « rejoindre une équipe » (le super admin,
lui, arrive sur `/admin`). On rejoint avec un code d'invitation donné par un coach.

## Le déroulé d'une semaine

1. Le coach crée le match dans le calendrier : adversaire, date, heure, lieu, domicile ou extérieur, et la
   compétition, choisie dans la liste que l'équipe tient elle-même.
2. Le coach fait la composition sur le terrain, en glissant les joueurs sur les postes, puis indique sous le
   terrain qui est remplaçant ou supporter. **La composition est la sélection** : il n'y a pas de feuille de
   match à part. Il peut préparer d'autres compositions « à partir de la 30ᵉ minute » : l'application en
   déduit toute seule les changements à faire.
3. Le jour du match, le coach lance le **mode match**.
4. Après le match, ceux qui étaient sélectionnés notent ceux qui ont joué, et le coach publie les moyennes.
   La page du match affiche le score, les buteurs et l'homme du match.

Un match joué sans le téléphone se saisit après coup, et un match terminé se corrige.

## La formation

Une formation par équipe, choisie par le coach parmi quatre : 2-3-1 (par défaut), 3-2-1, 2-2-2 et 3-1-2,
sans compter le gardien. Six postes : gardien, défenseur central, latéral, milieu central, ailier, attaquant.

## Le mode match

Un seul téléphone pilote le match : celui du coach, ou celui de la personne qu'il désigne. Les autres
peuvent le suivre en direct.

À l'écran : le chrono et le score en haut, le terrain avec les 7 joueurs, le banc en dessous, et un gros
bouton **ACTION** : but (puis passe décisive), but encaissé, changement, et « Autre… » pour un csc, un
penalty marqué ou manqué, une blessure, une remarque ou un commentaire. On peut aussi appuyer directement
sur un joueur. Un changement peut concerner plusieurs joueurs à la fois et se valide sur le terrain.

La composition de départ s'applique toute seule quand le coach ouvre le mode match avant le coup d'envoi.
Aux minutes prévues, l'application propose les compositions préparées à l'avance, et **rien d'autre ne
s'applique sans validation du coach.**

Le chrono est continu, comme à la télévision : en 2×30, la deuxième période repart de la 30ᵉ minute, et le
temps additionnel s'affiche « 30'+2 ». On peut mettre en pause. Les minutes jouées, elles, comptent le temps
réel.

Tout est enregistré en base au fur et à mesure. Si le réseau tombe au bord du terrain, les actions sont
gardées sur le téléphone avec leur minute exacte et remontent dès que ça revient. Une erreur s'annule, et la
ligne reste visible comme annulée. Le coach peut en revanche supprimer un match entier, après une
confirmation qui compte ce qui disparaît.

## Les notes

Notent : les titulaires, les remplaçants et les supporters du match. Sont notés : ceux qui ont joué, et
jamais soi-même. La note va de 0 à 10, par demi-point, et une note envoyée ne change plus.

Chaque joueur reçoit **la moyenne** des notes des autres, à partir de trois notes. L'équipe voit les moyennes
quand le coach les publie, et il peut les masquer à nouveau. Le détail, qui a mis quoi, est réservé au coach.
L'homme du match est déduit des moyennes. Rien ne ferme la notation : on peut encore noter après la
publication.

Le coach peut activer les **commentaires** dans les réglages de l'équipe (désactivés par défaut) : 280
caractères au plus par note. Quand les moyennes sortent, toute l'équipe lit les commentaires et qui les a
écrits, jamais la note qui allait avec.

## Les statistiques

Par joueur : matchs joués, minutes, buts, passes décisives, fréquence des buts et des passes, buts encaissés
sur le terrain et au goal, minutes comme gardien, moyenne des notes.

Par équipe : bilan, forme, buts pour et contre, meilleurs buteurs, passeurs, joueurs décisifs, défense,
gardiens, temps de jeu, impact par poste et meilleures notes. Tout est filtrable par compétition.

L'**équipe type** propose quatre sept : offensif, défensif, « 7 de légende » et selon les notes. Un modèle de
langage peut les choisir à partir des chiffres ; sans lui, un calcul le fait.

## Le championnat (FSGT)

Pour une équipe reliée à la FSGT Île-de-France, l'onglet **FSGT** montre le classement, les coupes, les
résultats du groupe et la fiche de chaque adversaire, avec les matchs contre nous et la saison archivée.
Tout est lu sur le site de la FSGT ; rien n'y est envoyé et rien n'est recopié dans les matchs de l'équipe.

## Ce que l'application ne fait pas

Volontairement, pour rester simple :

- pas de disponibilités ni d'entraînements : les deux ont existé et ont été retirés en octobre 2026,
  l'équipe s'organise dans sa conversation de groupe ;
- pas de cartons jaunes ni rouges ;
- pas de buteurs adverses, ni de tirs, arrêts ou corners ;
- pas de classement du championnat à saisir à la main : il est lu sur le site de la FSGT ;
- pas de notifications ni d'e-mails ;
- pas de récupération de mot de passe en autonomie : un coach le réinitialise.
