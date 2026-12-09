# Rapport de sécurité (Partie D)

Périmètre : `DIDRegistry`, `CredentialRegistry`, `ProofVerifier`, `DateLib` et les circuits `age18` / `student`.
Les verifiers `AgeVerifier` / `StudentVerifier` sont générés par snarkjs et exclus de l'analyse statique.

**Limite importante** : il s'agit d'une analyse académique (outil automatique + revue manuelle + tests d'attaque), pas d'un audit professionnel. La cérémonie de confiance (trusted setup) du dépôt est une cérémonie de **développement à un seul contributeur** : elle ne convient pas à une mise en production.

## 1. Méthode

1. Analyse statique **Slither 0.11.6** (81 détecteurs), avant et après corrections (`security/slither-pass1.json`, `security/slither-final.json`).
2. Revue manuelle du code et du protocole (contrôle d'accès, rejeu, front-running, soundness des circuits).
3. Tests d'attaque automatisés (`test/ProofVerifier.test.js`, `test/CredentialRegistry.test.js`).

## 2. Résultats Slither

| Passe | Résultats | High | Medium | Low |
|---|---|---|---|---|
| 1 (avant corrections) | 14 | 0 | 7 | 7 |
| Finale | 13 | 0 | 7 | 6 |

Aucun résultat High. Triage des résultats restants :

| Détecteur | Où | Verdict | Justification |
|---|---|---|---|
| `divide-before-multiply` (×4) | `DateLib.ymd` | Faux positif | Arithmétique calendaire entière (algorithme de Hinnant). Validée par `test/DateLib.test.js` : identique à JavaScript sur 500 timestamps aléatoires (1970–2100) et sur les années bissextiles / siècles. |
| `incorrect-equality` (×3) | `createdAt == 0`, comparaison de dates | Faux positif | `createdAt == 0` sert de marqueur « inexistant » ; l'égalité de dates YYYYMMDD est exacte par conception. |
| `timestamp` (×6) | issue, resolve, `_dateInWindow` | Accepté | Les comparaisons de temps ne sont pas critiques : la fenêtre de date tolère ±1 jour, très au-dessus de la marge de manipulation d'un mineur de bloc (~15 s). |

## 3. Failles trouvées par la revue manuelle, et corrections

| # | Constat | Gravité | Correction | Test |
|---|---|---|---|---|
| F1 | Un émetteur qui désactivait son DID (clé compromise) voyait ses attestations rester valides. | Moyenne | `isValid` exige aussi `didRegistry.isActive(issuer)`. | « désactiver le DID d'un émetteur invalide ses attestations » |
| F2 | Transfert de propriété en une étape (`Ownable`) : une mauvaise adresse = perte définitive du contrôle administrateur. | Moyenne | Passage à `Ownable2Step` (propose puis accepte). | « transfert de propriété en 2 étapes » |
| F3 | Calcul de date noyé dans `ProofVerifier` et difficile à tester isolément. | Faible | Extrait dans `DateLib`, testé contre JavaScript. | `DateLib.test.js` |

## 4. Attaques testées

| Attaque | Résultat attendu | Test |
|---|---|---|
| Rejeu d'une preuve déjà utilisée | Refus `NULLIFIER_USED` | « ATTAQUE rejeu » |
| Vol de la preuve dans le mempool par un tiers | Refus `WRONG_VERIFIER` : la preuve est liée à l'adresse du vérificateur | « ATTAQUE vol en mempool » |
| Modification d'un signal public | Refus `BAD_PROOF` | « ATTAQUE falsification » |
| Preuve sans connaître le secret du titulaire | Génération impossible (le circuit échoue) | « ATTAQUE faux secret » |
| Attestation inventée (engagement jamais émis) | Refus `CREDENTIAL_INVALID` | « ATTAQUE attestation inventée » |
| Attestation d'un autre type (étudiant utilisée comme preuve d'âge) | Refus | « ATTAQUE mauvais type » |
| Date ancienne / future | Refus `BAD_DATE` | « ATTAQUE vieille date » |
| Attestation révoquée, émetteur retiré | Refus `CREDENTIAL_INVALID` | tests de révocation |
| Émission par un non-autorisé, ajout d'émetteur par un tiers, révocation par un tiers | `revert` | `CredentialRegistry.test.js` |
| Mineur / inscription expirée | Preuve impossible à générer | tests mineur / étudiant |

Réentrance : non applicable. Aucun transfert d'Ether, et l'unique appel externe de `ProofVerifier` est un appel `view` vers le verifier Groth16, effectué avant l'écriture du nullifier.

## 5. Matrice des risques résiduels

| Risque | Probabilité | Impact | Statut | Mitigation / piste |
|---|---|---|---|---|
| Trusted setup compromis (un seul contributeur, cérémonie de dev) | Élevée en l'état | Critique (fausses preuves possibles) | **Ouvert** | Cérémonie multi-parties (ou ptau public Hermez) avant tout usage réel. |
| Émetteur malveillant ou compromis | Moyenne | Élevée | Atténué | Liste blanche administrée ; révocation par l'admin ; DID désactivable (F1). |
| Administrateur unique (centralisation) | Moyenne | Élevée | Atténué | `Ownable2Step` ; piste : multisig ou DAO. |
| Corrélation : l'engagement est public et identique à chaque preuve, donc deux preuves de la même attestation sont reliables | Élevée | Moyenne (vie privée) | **Ouvert, limite connue** | Prouver l'appartenance à un arbre de Merkle d'engagements (anonymat dans un ensemble) ; non implémenté. |
| L'émetteur connaît l'attribut et l'`idCommitment` du titulaire | Certaine (par conception) | Moyenne | Accepté | Inhérent au modèle ; l'émetteur est de confiance pour cet attribut. |
| Compromission du secret du titulaire (stocké dans le navigateur) | Moyenne | Élevée | Ouvert | Démo : `localStorage`. Piste : chiffrement par mot de passe, wallet matériel. |
| Désynchronisation d'horloge (fenêtre ±1 jour) | Faible | Faible | Accepté | Fenêtre documentée. |
| Déni de service par spam de preuves valides | Faible | Faible | Accepté | Coût en gas supporté par l'appelant. |
| Bugs dans le code généré par snarkjs / circomlib | Faible | Élevée | Accepté | Dépendances officielles, versions figées. |

## 6. Ce qui n'a pas été fait

Analyse Mythril / MythX, fuzzing (Echidna), vérification formelle des circuits (Picus), audit externe.
