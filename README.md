# Code du livre « Construire des applications IA avec TypeScript »

Ce dépôt contient le code de chaque chapitre du livre (dossiers `chapitre-NN/code/` et `annexe-X/code/`), avec ses tests.
Le texte du livre n'est pas dans ce dépôt : il est disponible en ebook Kindle sur Amazon.fr, https://www.amazon.fr/dp/B0HWR5PMVM
Dépôt : https://github.com/babbou3008/ia-typescript-livre-code

## Pour commencer

Il faut **Node 22.18 ou plus** (le code a été vérifié avec Node 26.13.1). Chaque dossier `code/` est autonome :

```
cd chapitre-04/code
npm install
node --test          # les tests, sans modèle et sans réseau
node main-extract.ts # un exemple
```

## Quel moteur ?

Tous les exemples tournent d'abord **sans clé et sans réseau**, avec un moteur simulé. Pour utiliser un vrai modèle, changez la
variable `ENGINE` (voir le chapitre 2 et `commun/engine.ts`) :

| `ENGINE` | Moteur | Ce qu'il faut |
|---|---|---|
| `simulated` (défaut) | réponses écrites à l'avance | rien |
| `subscription` | `claude -p` (Claude Code) | Claude Code installé et connecté à un abonnement |
| `api` | API Claude | `ANTHROPIC_API_KEY` dans l'environnement (jamais dans le code) |
| `ollama` | modèle local Ollama | Ollama lancé |

Un vrai modèle consomme des jetons, donc du quota ou de l'argent : lisez le chapitre 20 avant de lancer les exemples en boucle.

## Les fichiers `essai-reel-*.txt`

Ce sont les sorties brutes des essais faits avec un vrai modèle le 18/12/2026 (la première ligne donne la date, la version et la commande).
Une exécution n'est pas une mesure : relancez-les vous-même, les résultats peuvent différer.

## À savoir

- Les données de portefeuille, de cours et de personnes sont fictives. Rien ici ne constitue un conseil en investissement.
- Le projet PortfolioLab, fil rouge de la partie 5, n'est pas inclus : le code des chapitres 23 à 27 en reprend la logique utile.
- Licence MIT pour le code. Le livre lui-même reste sous droits réservés.
