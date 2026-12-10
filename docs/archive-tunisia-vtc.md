# Kours — Tunisie

Kours relie passagers, chauffeurs et opérations sur une même file de courses pour le Grand Tunis. Les comptes et l’historique sont conservés dans PostgreSQL. L’application locale est conçue pour les essais sans encaissement.

## Lancer le projet

Utiliser Node.js 24, npm et Docker Desktop. Copier `.env.tunisia.example` vers `.env` si le fichier n’existe pas. Choisir un mot de passe de base local et le reporter dans `DATABASE_URL`. Définir l’adresse et le mot de passe opérations.

```sh
npm ci
docker compose -p kours-tunisia -f compose.tunisia.yml up -d --wait db redis
npm run tn:migrate
npm run tn:admin
docker compose -p kours-tunisia -f compose.tunisia.yml up -d --build --wait worker
npm run tn:dev
```

Ouvrir [la présentation Kours](http://127.0.0.1:3000), [l’espace passager](http://127.0.0.1:3000/app) ou [l’espace chauffeur](http://127.0.0.1:3000/chauffeur). Pour essayer les trois rôles, utiliser trois profils de navigateur ou fenêtres privées indépendantes. Dans l’espace administration, se connecter avec le compte opérations de `.env`. Inscrire le chauffeur et le passager depuis leur espace respectif. Pour les inscriptions, saisir la valeur de `KOURS_INVITE_CODE` si elle est définie dans `.env`.

1. Approuver le chauffeur dans **Opérations**. Sélectionner au moins un moyen accepté et passer **En ligne**. Le téléphone peut garder sa localisation désactivée.
2. Demander une course dans **Passager**. Accepter l’offre dans **Chauffeur**, passer **En route** puis **Je suis arrivé**.
3. Relever le code affiché au passager, le saisir dans **Chauffeur**, puis terminer la course. Suivre les trois écrans et le journal des opérations.
4. Vérifier la suspension des nouvelles réservations et les annulations dans **Opérations**.

`npm run tn:build` prépare le serveur compilé et `npm run tn:start` le lance en local. Un déploiement pilote utilise HTTPS, un code d’invitation, une origine web explicite et une configuration de carte autorisée. Les routes historiques France sont désactivées par défaut. La démo historique reste sur `/demo` en développement.

Le worker utilise BullMQ et Redis pour faire expirer les offres et entretenir les sessions même sans utilisateur connecté. Le web et le worker utilisent le même Redis pour les mises à jour en direct. `npm run tn:worker:check` vérifie sa dernière exécution. Le serveur web expose `GET /api/v1/health` pour vérifier la connexion à PostgreSQL. Voir [préparation de l’hébergement](docs/tunisia.md#préparation-de-lhébergement).

## Applications mobiles

- **Passager** utilise Capacitor et les composants React du web. Dans `apps/rider/.env`, définir `VITE_KOURS_API_URL` à l’origine HTTPS du serveur et `VITE_KOURS_MAP_STYLE` au style de carte autorisé. Définir sur le serveur `KOURS_NATIVE_ORIGINS=capacitor://localhost,https://localhost` pour les origines natives par défaut. En développement navigateur sur Vite, ajouter aussi son origine locale au serveur. Les commandes `npm run prepare:android -w @kours/rider` et `npm run prepare:ios -w @kours/rider` reconstruisent les ressources et les synchronisent dans les projets natifs inclus.
- **Chauffeur** utilise Expo. Dans `apps/driver/.env`, définir `EXPO_PUBLIC_KOURS_API_URL` à l’origine HTTPS du serveur. Créer une version de développement Android/iOS, puis utiliser `npm run start -w @kours/driver`. Les chauffeurs s’inscrivent via le web et se connectent ensuite à l’application. Le téléphone doit pouvoir joindre l’URL du serveur. Le partage de position est facultatif et désactivé par défaut dans le pilote.

### Test Android sur ce PC

Utiliser le JDK et le SDK Android, activer le débogage USB sur le téléphone et lancer le serveur Kours sur le port 3000. Pour un build de développement USB, définir `VITE_KOURS_API_URL` et `EXPO_PUBLIC_KOURS_API_URL` sur `http://127.0.0.1:3000`, puis exécuter `adb reverse tcp:3000 tcp:3000`. Compiler le passager avec `assembleDebug` depuis `apps/rider/android` et créer le client chauffeur avec `npm exec -w @kours/driver -- expo run:android`. Pour relancer ce client avec Metro en USB, utiliser aussi `adb reverse tcp:8081 tcp:8081` et démarrer Metro avec `npm run start -w @kours/driver -- --localhost`.

Sous Windows, utiliser des chemins courts pour le projet et le cache Gradle si Ninja atteint la limite de longueur des chemins. Après un changement de chemin, supprimer le fichier généré `.ninja_deps` du dossier de compilation CMake concerné si Ninja utilise encore les anciens chemins.

Pour iOS, utiliser l’origine HTTPS du pilote. Ouvrir `apps/rider/ios/App/App.xcodeproj` avec Xcode après la préparation du passager. Pour le chauffeur, exécuter `npm exec -w @kours/driver -- expo run:ios` sur macOS afin de générer et compiler le projet natif. L’export `npm run export -w @kours/driver` vérifie les bundles JavaScript Android et iOS.

## Vérification et préparation du pilote

```sh
npm run typecheck
npm test
npm run build -w @kours/rider
npm run typecheck -w @kours/driver
```

Voir [API, GPS en Tunisie et plan de paiement](docs/tunisia.md). La commission Kours est de 6 % pour une course Classique et 7 % pour un Van. L’assiette de commission, les taxes et les tarifs restent à définir avant d’activer un flux financier. Une mise en service publique nécessite la validation locale du modèle chauffeur, des données personnelles et des contrôles opérations.
