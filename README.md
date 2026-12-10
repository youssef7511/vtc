# Kours France VTC

Pilote sur invitation en Île-de-France, avec réservation, espace chauffeur, opérations centrales et espace exploitant. Le site et les interfaces en euros s’appuient sur une base France dédiée. Les données de l’ancien pilote VTC tunisien restent dans le projet Docker `kours-tunisia`. Le projet de livraison tunisien se trouve dans `VTC/kours-tn-delivery`.

## Démarrage local

Créer `.env.fr` à partir de `.env.fr.example` si nécessaire. Définir les mots de passe et utiliser `postgresql://kours_fr:<mot-de-passe>@127.0.0.1:5547/kours_fr_vtc` avec le même mot de passe dans `KOURS_FR_DB_PASSWORD`.

```powershell
npm ci
docker compose --env-file .env.fr -f compose.france.yml up -d --wait db redis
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
- Les montants de test sont saisis après la course. Le rapport conserve les centimes EUR, le détail HT et TVA selon le régime enregistré, et les dates en heure de Paris. Activer `KOURS_VTC_TEST_MODE=1` uniquement dans un environnement de test. La tarification kilométrique et les encaissements réels relèvent d’une phase ultérieure.
- Les contours administratifs proviennent d’[Etalab](https://etalab-datasets.geo.data.gouv.fr/contours-administratifs/). Le routeur OSRM lit un extrait [Île-de-France](https://download.geofabrik.de/europe/france/ile-de-france/) préparé en mode MLD dans `.osrm-fr`. Démarrer avec `docker compose --env-file .env.fr -f compose.france.yml --profile routing up -d routing`. Si `KOURS_IGN_ROUTING_ENABLED=1`, le service d’itinéraire de la Géoplateforme peut servir de repli quand OSRM est indisponible.

## Préparation Android

Le passager utilise Capacitor et le chauffeur utilise le client de développement Expo. Les identifiants Android France sont `fr.kours.rider` et `fr.kours.driver`. Les APKs de la France et de la livraison tunisienne peuvent coexister.

- Passager : renseigner `VITE_KOURS_API_URL`, exécuter `npm run prepare:android -w @kours/rider`, puis compiler `:app:assembleDebug` dans `apps/rider/android`.
- Chauffeur : renseigner `EXPO_PUBLIC_KOURS_API_URL`, construire le client Android avec Expo et lancer `npm run start -w @kours/driver -- --localhost`.
- Pour le test USB local, exposer le serveur via `adb reverse tcp:3000 tcp:3000` et Metro via `adb reverse tcp:8081 tcp:8081`. Les IP de développement sont `127.0.0.1`. Préparer et signer les apps iOS sur macOS.

Le précédent mode VTC Tunisien est documenté dans [l’archive](docs/archive-tunisia-vtc.md).

## Image d’accueil

La photo [kours-france-city-cars.webp](apps/web/public/brand/kours-france-city-cars.webp) a été produite avec l’outil ImageGen à partir du visuel Kours original.

> Edit the reference into a photorealistic landing-page photo for Kours VTC in Île-de-France. Retain the recognizable Kours wrap from the input on ordinary compact city hatchbacks, with midnight navy, emerald-green accents, the white Kours wordmark spelled exactly 'Kours', and the small Kours arrow emblem. Frame the lead car in three-quarter front view in the center-right foreground in a 3:2 landscape crop. Replace the Tunisian street scene with a quiet, tree-lined Paris neighborhood street, limestone apartment façades, French road markings, and soft afternoon daylight. The vehicle has an ordinary city license plate, without legible numbers, roof signage, roof lights or taxi markings. Keep the composition clean and realistic for a French mobility site. The sole text is the Kours wordmark on the vehicle wrap.
