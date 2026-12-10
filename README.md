# Kours France VTC

Pilote sur invitation en Île-de-France, avec réservation, espace chauffeur, opérations centrales et espace exploitant. Le site et les interfaces en euros s’appuient sur une base France dédiée. Les données de l’ancien pilote VTC tunisien restent dans le projet Docker `kours-tunisia`. Le projet de livraison tunisien se trouve dans `VTC/kours-tn-delivery`.

## Démarrage local

Créer `.env.fr` à partir de `.env.fr.example` si nécessaire. Définir les mots de passe et utiliser `postgresql://kours_fr:<mot-de-passe>@127.0.0.1:5547/kours_fr_vtc` avec le même mot de passe dans `KOURS_FR_DB_PASSWORD`.

```powershell
npm ci
docker compose --env-file .env.fr -f compose.france.yml up -d --build --wait db redis
npm run fr:migrate
npm run fr:admin
npm run fr:seed
npm run fr:worker
```

Dans un autre terminal, lancer `npm run fr:dev` ou `npm run fr:build` puis `npm run fr:start`. Les liens locaux sont [Passager](http://127.0.0.1:3000/app), [Chauffeur](http://127.0.0.1:3000/chauffeur), [Exploitant](http://127.0.0.1:3000/franchise) et [Super Admin](http://127.0.0.1:3000/super-admin). Ouvrir les espaces avec des profils de navigateur séparés pour tester plusieurs rôles à la fois.

Les comptes de test utilisent `KOURS_TEST_PASSWORD`. Adresses passager et chauffeur de Paris : `passager@kours-fr.example.test` et `chauffeur.paris.classic@kours-fr.example.test`. Les comptes exploitants sont `franchise.paris@kours-fr.example.test` et `franchise.ouest@kours-fr.example.test`. Le Super Admin utilise `KOURS_ADMIN_EMAIL` et `KOURS_ADMIN_PASSWORD`.

## Réservations, franchises et carte

- Le département du point de départ désigne l’exploitant. Les deux adresses doivent être en Île-de-France. Le justificatif de réservation conserve les coordonnées et identifiants du vendeur au moment de la demande.
- Le Super Admin crée les exploitants, leur attribue des départements et rattache les chauffeurs. Chaque exploitant accède à ses courses et à son rapport. Les deux taux contractuels restent facultatifs pendant le pilote et ne déclenchent aucun prélèvement.
- Les offres chauffeur affichent des zones approximatives. Les adresses précises et le justificatif sont accessibles au chauffeur après acceptation. Désactiver un exploitant révoque ses sessions.
- Les montants de test sont saisis après la course. Le rapport conserve les centimes EUR, le détail HT et TVA selon le régime enregistré, et les dates en heure de Paris. Activer `KOURS_VTC_TEST_MODE=1` uniquement dans un environnement de test. La tarification kilométrique et les encaissements réels relèvent d’une phase ultérieure.
- Les contours administratifs proviennent d’[Etalab](https://etalab-datasets.geo.data.gouv.fr/contours-administratifs/). Le routeur lit un extrait [Île-de-France](https://download.geofabrik.de/europe/france/ile-de-france/) au format MLD d’OSRM 26.11.0. Si `KOURS_IGN_ROUTING_ENABLED=1`, le service d’itinéraire de la Géoplateforme peut servir de repli quand OSRM est indisponible.

## Mise à niveau PostGIS et OSRM

PostGIS 3.7 distribue le géocodeur TIGER des États-Unis séparément. Les deux bases pilotes contenaient uniquement les données TIGER d’origine, vérifiées contre `template_postgis`. Pour restaurer leurs archives sur cette image, éditer la liste de `pg_restore --list` pour écarter l’extension `postgis_tiger_geocoder`, son commentaire et les objets des schémas `tiger` et `tiger_data`, puis fournir cette liste avec `--use-list`. Conserver les archives complètes.

Pour une installation existante sur PostGIS 3.4, arrêter le web et le worker pendant la bascule. Effectuer un `pg_dump -Fc` de `kours_fr_vtc` et conserver l’archive hors du dépôt. Restaurer avec `pg_restore --exit-on-error --single-transaction` dans une base vide de même nom créée depuis `template0` sur le nouveau volume `kours-fr-vtc_fr_pg_debian13`. Comparer les tables et vérifier un calcul PostGIS avant de redémarrer le pilote. Le volume historique `kours-fr-vtc_fr_pg` reste disponible pour un retour à l’ancienne image tant qu’aucune écriture utile n’a été faite dans le nouveau volume.

Préparer le graphe à partir d’un extrait PBF, puis démarrer le routeur.

```powershell
./scripts/rebuild-osrm.ps1 -InputPbf .osrm-fr/ile-de-france.osm.pbf
docker compose --env-file .env.fr -f compose.france.yml --profile routing up -d --build routing
```

Le graphe est écrit dans `.osrm-fr/v26.11.0`. Pour le rafraîchir, produire le nouvel extrait dans un dossier séparé, le vérifier puis basculer le montage. Les images PostGIS et OSRM utilisent une base Debian 13 épinglée et appliquent les mises à jour système à la construction. Utiliser `docker compose --env-file .env.fr -f compose.france.yml --profile routing build --no-cache db routing` pour récupérer de nouveaux correctifs.

Le Dockerfile PostGIS recompile le paquet Debian `libxml2` avec le correctif de sécurité de Canonical pour `CVE-2026-6653`. Le paquet local porte le suffixe `+kours1` et conserve le nom de bibliothèque `libxml2.so.2` attendu par PostgreSQL et PostGIS. Revenir au paquet Debian standard une fois le correctif disponible dans Trixie. [Suivi Debian](https://security-tracker.debian.org/tracker/CVE-2026-6653) · [Avis Canonical](https://ubuntu.com/security/CVE-2026-6653)

Le scan Debian brut peut encore signaler cette CVE, car il consulte le suivi du paquet officiel Trixie. Le document OpenVEX indique le correctif pour la version exacte du paquet recompilé sur AMD64.

```powershell
trivy image --vex infra/postgis/trivy.openvex.json kours-postgis:16-debian13
```

## Préparation Android

Le passager utilise Capacitor et le chauffeur utilise le client de développement Expo. Les identifiants Android France sont `fr.kours.rider` et `fr.kours.driver`. Les APKs de la France et de la livraison tunisienne peuvent coexister.

- Passager : renseigner `VITE_KOURS_API_URL`, exécuter `npm run prepare:android -w @kours/rider`, puis compiler `:app:assembleDebug` dans `apps/rider/android`.
- Chauffeur : renseigner `EXPO_PUBLIC_KOURS_API_URL`, construire le client Android avec Expo et lancer `npm run start -w @kours/driver -- --localhost`.
- Pour le test USB local, exposer le serveur via `adb reverse tcp:3000 tcp:3000` et Metro via `adb reverse tcp:8081 tcp:8081`. Les IP de développement sont `127.0.0.1`. Préparer et signer les apps iOS sur macOS.

Le précédent mode VTC Tunisien est documenté dans [l’archive](docs/archive-tunisia-vtc.md).

## Configuration de sécurité

Utiliser `compose.france.yml` pour le pilote. L’ancienne pile `docker-compose.yml` demande le profil `legacy` et des secrets explicites. Ses services de données restent sur le réseau Docker. Le WebSocket archivé demande une activation explicite et vérifie le compte et l’affectation à la course.

Pour l’hébergement, configurer `KOURS_SITE_ORIGIN` avec l’origine HTTPS publique. Activer `KOURS_TRUST_PROXY_IP=1` uniquement si le proxy remplace `X-Real-IP` par l’adresse cliente vérifiée et si l’application est joignable seulement par ce proxy. Les plafonds de connexion par e-mail et pour l’ensemble du service s’appliquent aussi au test local.

## Image d’accueil

La photo [kours-france-city-cars.webp](apps/web/public/brand/kours-france-city-cars.webp) a été produite avec l’outil ImageGen à partir du visuel Kours original.

> Edit the reference into a photorealistic landing-page photo for Kours VTC in Île-de-France. Retain the recognizable Kours wrap from the input on ordinary compact city hatchbacks, with midnight navy, emerald-green accents, the white Kours wordmark spelled exactly 'Kours', and the small Kours arrow emblem. Frame the lead car in three-quarter front view in the center-right foreground in a 3:2 landscape crop. Replace the Tunisian street scene with a quiet, tree-lined Paris neighborhood street, limestone apartment façades, French road markings, and soft afternoon daylight. The vehicle has an ordinary city license plate, without legible numbers, roof signage, roof lights or taxi markings. Keep the composition clean and realistic for a French mobility site. The sole text is the Kours wordmark on the vehicle wrap.
