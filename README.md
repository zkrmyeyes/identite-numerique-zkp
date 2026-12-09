# Identité numérique décentralisée : DID + Verifiable Credentials + zk-SNARK

![Solidity](https://img.shields.io/badge/Solidity-0.8.24-363636?logo=solidity)
![Hardhat](https://img.shields.io/badge/Hardhat-2.22-yellow)
![Circom](https://img.shields.io/badge/Circom-2.1.9-lightgrey)
![snarkjs](https://img.shields.io/badge/snarkjs-0.7-blue)
![React](https://img.shields.io/badge/React-18-61dafb?logo=react&logoColor=white)
![Tests](https://img.shields.io/badge/tests-33%20passing-brightgreen)

**ENSA Marrakech · Filière GCDSTE5 · Module Intelligence Artificielle & Blockchain** · Encadrant : Pr. M. A. AZOUGAGH

Preuve de concept d'un système d'identité auto-souveraine (SSI) : un utilisateur prouve « j'ai 18 ans ou plus » (ou « je suis étudiant ») **sans révéler** sa date de naissance, et la vérification se fait **on-chain**. Implémentation équivalente, inspirée de l'architecture annoncée par l'article 1 (« Digital Identity System Using Blockchain-based Self Sovereign Identity & Zero Knowledge Proof », Raipurkar et al., IEEE OCIT 2023) : DID sur blockchain, attestations W3C, preuves Groth16.

![Architecture](docs/architecture.png)

## Points clés

- **Confidentialité** : la date de naissance et le secret ne quittent jamais le navigateur ; la chaîne ne contient que des engagements.
- **Preuves zk-SNARK Groth16** (Circom, snarkjs) calculées dans le navigateur en environ 250 ms.
- **Vérification on-chain** avec protection contre le rejeu (nullifier), le vol de preuve (liaison au vérificateur) et l'usage d'une attestation révoquée.
- **33 tests automatiques** avec de vraies preuves, et une analyse de sécurité (Slither, revue manuelle, tests d'attaque).
- **Rapport complet** en LaTeX dans `report/`, avec l'analyse des cinq articles scientifiques.

## Contenu du dépôt

| Dossier | Rôle |
|---|---|
| `contracts/` | `DIDRegistry` (partie A), `CredentialRegistry` + `ProofVerifier` (partie C), `libraries/DateLib`, `verifiers/` (générés par snarkjs) |
| `circuits/` | Circuits Circom `age18` et `student` (partie B) |
| `build/` | Artefacts précompilés des circuits (`.wasm`, `.zkey`, clé de vérification) |
| `test/` | 33 tests Hardhat/Chai (dont de vraies preuves vérifiées on-chain et les tests d'attaque) |
| `scripts/` | Build des circuits, déploiement, benchmark, test navigateur de bout en bout |
| `frontend/` | dApp React : émetteur, portefeuille, vérificateur (partie E) |
| `docs/` | `DEMO.md` (scénario), `SECURITY.md` (audit, matrice des risques), `benchmark.json`, schéma d'architecture |
| `security/` | Sorties brutes de Slither (avant et après corrections) |
| `report/` | Rapport LaTeX (chapitres, figures, logos) |

## Prérequis

- Node.js 18 ou plus (testé avec Node 22).
- Pour **recompiler les circuits** seulement : le compilateur [Circom 2.1.x](https://docs.circom.io/getting-started/installation/) dans le `PATH` (ou variable `CIRCOM`). Les circuits précompilés sont déjà fournis dans `build/`.
- Pour l'analyse statique seulement : `pip install slither-analyzer`.
- Optionnel : MetaMask. Sans lui, l'application utilise les comptes de test du nœud local.

## Installation et lancement

Depuis la racine du dépôt (Git Bash, PowerShell ou terminal Linux/macOS) :

```bash
npm install                  # dépendances (contrats, tests, snarkjs)
npm run frontend:install     # dépendances de la dApp
npm test                     # 33 tests : contrats + preuves réelles
```

Pour la démo, **trois terminaux** :

```bash
# Terminal 1 : blockchain locale
npm run node

# Terminal 2 : déploiement (écrit frontend/src/deployment.json et copie les artefacts ZK)
npm run deploy

# Terminal 3 : application web
npm run frontend:dev         # puis ouvrir http://localhost:5173
```

Le déroulé pas à pas est dans [`docs/DEMO.md`](docs/DEMO.md).

> Après chaque redémarrage du nœud (`npm run node`), refaire `npm run deploy`, puis cliquer « Réinitialiser les données locales » dans l'application.

### MetaMask (optionnel)

Choisir « MetaMask » en haut à droite. L'application ajoute le réseau « Hardhat local » (chainId 31337, `http://127.0.0.1:8545`). Importer dans MetaMask les clés de test affichées par `npm run node` (comptes #1 émetteur, #3 utilisateur, #4 vérificateur). **Ces clés sont publiques : ne jamais les utiliser sur un vrai réseau.**

## Commandes utiles

| Commande | Effet |
|---|---|
| `npm test` | Tests des contrats et de la chaîne complète |
| `npm run build:circuits` | Recompile les circuits, refait la cérémonie (**dev uniquement**) et régénère les verifiers Solidity |
| `npm run benchmark` | Mesure temps de preuve / vérification et gas (écrit `docs/benchmark.json`) |
| `npm run slither` | Analyse statique des contrats |
| `node scripts/e2e-ui.js` | Rejoue le scénario complet dans un vrai navigateur (nécessite `npm i -D playwright`) |

## Comment ça marche

1. **Identité** : le titulaire génère un secret local `s` et publie `idCommitment = Poseidon(s)` dans son DID (`did:ethr:<chainId>:<adresse>`).
2. **Attestation** : l'émetteur (approuvé par l'administrateur, avec un DID actif) calcule `commitment = Poseidon(type, attribut, idCommitment)`, le publie via `issue()` et remet au titulaire un **VC W3C signé**. Aucune donnée personnelle n'est sur la chaîne.
3. **Question** : le vérificateur crée une requête `{question, adresse, nonce}`.
4. **Preuve** : dans son navigateur, le titulaire prouve (Groth16) qu'il connaît l'attribut et le secret derrière l'engagement **et** que le prédicat est vrai. La preuve est liée à l'adresse du vérificateur et au nonce, avec un nullifier `Poseidon(s, nonce)`.
5. **Vérification** : `ProofVerifier.submitProof()` contrôle la preuve, la date du bloc (±1 jour), l'attestation (existante, non révoquée, émetteur approuvé, DID actif, bon type), la liaison à `msg.sender` et l'unicité du nullifier.

## Résultats mesurés (2 vCPU, Node 22)

| Mesure | Valeur |
|---|---|
| Contraintes par circuit | 808 |
| Génération d'une preuve (moyenne sur 20) | ≈ 250 ms |
| Vérification hors chaîne | ≈ 17 ms |
| Taille d'une preuve (JSON) | ≈ 720 octets |
| Gas de `submitProof` | ≈ 289 000 |

Détails dans `docs/benchmark.json`. Sécurité : `docs/SECURITY.md`.

## Limites assumées

- **Cérémonie de confiance de développement** (un seul contributeur) : à refaire en multi-parties avant un usage réel.
- **Corrélation** : l'engagement est public et identique d'une preuve à l'autre pour une même attestation, donc deux preuves de la même attestation sont reliables. Piste : preuve d'appartenance à un arbre de Merkle.
- Le secret du titulaire est stocké dans `localStorage` (démo) ; la signature du VC porte sur un JSON canonique simple, pas sur une canonicalisation JSON-LD complète.
- Réseau local uniquement ; le déploiement sur Sepolia demande une clé privée et un RPC (à ajouter dans `hardhat.config.js`).
- Analyse de sécurité académique (Slither + revue + tests d'attaque), pas un audit professionnel.

## Rapport

Les sources LaTeX sont dans `report/` (`main.tex` et `chapters/`). Pour le compiler :

```bash
cd report
latexmk -pdf main.tex      # nécessite une distribution TeX avec babel-french
```

On peut aussi importer le dossier `report/` dans Overleaf. Les captures d'écran vont dans `report/figures/` et les logos des outils dans `report/figures/logos/` (voir `report/LISEZMOI.txt`).

## Équipe

| Nom |
|---|
| Hafsa CHAOULID |
| Jihad DAHOUAS |
| Houda SAS |
| Yasser CHETTOUR |
| Zakaria AOUINATI |

Encadrant : Pr. M. A. AZOUGAGH.

## Contribuer (travail en équipe)

1. Récupérer le projet : `git clone <URL-du-dépôt>` puis `npm install` et `npm run frontend:install`.
2. Toujours se mettre à jour avant de travailler : `git pull`.
3. Créer **une branche par tâche** : `git checkout -b feature/nom-de-la-tache` (ou `report/chapitre-4`).
4. Valider souvent avec un message clair : `git add .` puis `git commit -m "Ajoute la capture du chapitre 4"`.
5. Envoyer la branche : `git push -u origin feature/nom-de-la-tache`, puis ouvrir une **Pull Request** sur GitHub pour relecture par un coéquipier avant fusion dans `main`.
6. Avant de pousser du code, lancer `npm test` : les 33 tests doivent passer.
7. Pour le rapport, se répartir les fichiers (un chapitre par personne) afin d'éviter les conflits de fusion.

Ne jamais publier de clé privée réelle : les clés des comptes de test de Hardhat sont publiques et servent uniquement en local.
