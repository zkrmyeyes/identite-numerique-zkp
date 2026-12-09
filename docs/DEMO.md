# Scénario de démonstration (fil rouge)

Cas d'usage : un service en ligne demande « avez-vous 18 ans ou plus ? ». L'utilisateur répond avec une preuve, sans révéler sa date de naissance.

Prérequis : la chaîne tourne et le déploiement est fait (voir le README). Ouvrir `http://localhost:5173`. Mode **Comptes de test** (en haut à droite).

| # | Écran | Action | Ce que le jury doit voir |
|---|---|---|---|
| 1 | Portefeuille | « Créer mon identité » | DID `did:ethr:31337:0x…` créé sur la chaîne ; le **secret reste dans le navigateur**, seule son empreinte (`idCommitment`) est publique. Ouvrir « DID Document » : JSON W3C résolu depuis le contrat. |
| 2 | Émetteur | Choisir « ENSA Marrakech », titulaire = utilisateur, date de naissance `2000-05-14`, « Délivrer » | Transaction ; le VC W3C signé apparaît. Sur la chaîne : **uniquement un engagement** (hash), pas la date. |
| 3 | Portefeuille | « Récupérer les nouvelles attestations » | L'attestation est vérifiée localement (signature de l'émetteur, engagement, présence dans le registre) puis rangée. |
| 4 | Vérificateur | Question « Avez-vous 18 ans ou plus ? » → « Demander une preuve » | Une requête avec un **nonce** et l'adresse du site est créée. |
| 5 | Portefeuille | « Prouver : J'ai 18 ans ou plus » (≈ 0,3 à 0,6 s) puis « Envoyer » | La preuve est calculée **dans le navigateur**. Les signaux publics ne contiennent ni la date ni le secret. |
| 6 | Vérificateur | « Vérifier la preuve » | ✔ **Accès accordé**, transaction et gas (≈ 289 000). |
| 7 | Vérificateur | « Test d'attaque : rejouer cette preuve » | ✘ **Preuve déjà utilisée (rejeu détecté)**. |
| 8 | Émetteur | « Révoquer » sur l'attestation | Statut « Révoquée ». |
| 9 | Vérificateur → Portefeuille → Vérificateur | Nouvelle question, nouvelle preuve, vérification | ✘ **Attestation inexistante, révoquée, ou émetteur non reconnu**. |
| 10 | Émetteur | Nouvelle attestation avec une date de naissance **récente** (ex. 2015-01-01) | Délivrée normalement (l'émetteur atteste la date). |
| 11 | Portefeuille | Choisir cette attestation, « Prouver » | ✘ **Preuve impossible** : le circuit refuse de produire une preuve pour un mineur. |

Variante étudiant : choisir « Statut étudiant » (date de fin d'inscription dans le futur), puis la question « Êtes-vous étudiant(e) ? ».

## Conseils pour la soutenance

- Lancer `npm run node` et `npm run deploy` **juste avant** la démo (état propre). Cliquer « Réinitialiser les données locales » si le navigateur a déjà servi.
- Répéter une fois en entier : la première génération de preuve charge ~3 Mo de fichiers (ensuite c'est en cache).
- Avoir sous la main : `docs/benchmark.json` (temps et gas), `docs/SECURITY.md` (attaques testées), et `npm test` (33 tests).
- Test automatisé de ce scénario complet : `scripts/e2e-ui.js` (voir README).
