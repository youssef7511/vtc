# Kours en Tunisie

## API et synchronisation

PostgreSQL conserve les comptes, demandes, attributions et événements. Le rôle est porté par le compte côté serveur. Chaque passager voit ses courses. Un chauffeur approuvé et disponible voit les demandes compatibles avec son véhicule et ses moyens de paiement, puis les informations de la course qui lui est attribuée. Les opérations voient la file des demandes et les dossiers chauffeur.

| Route | Rôle |
| --- | --- |
| `GET /api/v1/session` | Renvoie le compte de la session |
| `POST /api/v1/session` | Connexion, inscription passager ou chauffeur, déconnexion |
| `GET /api/v1/workspace` | Renvoie uniquement les courses, offres et données autorisées |
| `POST /api/v1/workspace` | Demande, disponibilité, échantillon GPS, acceptation, refus, départ, arrivée, code, fin, annulation et opérations |
| `GET /api/v1/events` | Flux SSE authentifié avec un signal de réactualisation |
| `GET /api/v1/health` | État du serveur web et de la base initialisée |

Le navigateur utilise REST pour les commandes et SSE pour les notifications. Après validation d’une modification dans PostgreSQL, le serveur ou le worker envoie via Redis un signal de réactualisation aux espaces concernés. Le client récupère alors son instantané filtré. Une actualisation à la reconnexion et à intervalles réguliers couvre les interruptions du flux. Le serveur et le worker utilisent le même Redis et le même canal `KOURS_LIVE_CHANNEL` si cette valeur est configurée. Les clients mobiles actualisent leurs offres via REST en premier plan. Le proxy HTTPS doit laisser passer le flux SSE sans mise en tampon. Les offres reçues lorsque l’application chauffeur est fermée nécessitent une intégration push séparée. [EventSource et SSE](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events)

## Préparation de l’hébergement

- **Serveur web.** Déployer le build `npm run tn:build` puis le lancer avec `npm run tn:start`. Renseigner `KOURS_SITE_ORIGIN` avec l’origine HTTPS du site. Le proxy doit laisser passer le flux SSE sans mise en tampon. Pour superviser le serveur web et PostgreSQL, utiliser `GET /api/v1/health`.
- **PostgreSQL.** Utiliser `DATABASE_URL` sur le web et le worker. Exécuter les migrations avant de lancer les deux services. Prévoir des sauvegardes régulières et vérifier leur restauration sur une base séparée.
- **Redis.** Utiliser une instance privée avec un volume persistant, AOF et la politique `noeviction`. Fournir `KOURS_REDIS_URL` au worker, sous forme `rediss://` si l’hébergeur utilise TLS. [Recommandations BullMQ](https://docs.bullmq.io/guide/going-to-production)
- **Worker.** Démarrer `npm run tn:worker` ou l’image définie dans `apps/worker/Dockerfile.tunisia`. La file BullMQ vérifie les offres expirées toutes les 15 secondes. Toutes les 15 minutes, elle nettoie les sessions et compteurs expirés et applique la règle chauffeur si elle est activée. Utiliser `npm run tn:worker:check` pour vérifier une exécution réussie au cours des 75 dernières secondes.
- **Cartographie.** Garder OSRM sur le réseau privé et configurer `KOURS_OSRM_URL` sur le web. Configurer le géocodeur Photon dédié pour une exploitation régulière.

## GPS et cartographie pour le Grand Tunis

Dans `/super-admin`, le réglage **Géolocalisation passager** affiche ou masque le bouton **Utiliser ma position** dans la réservation web et Capacitor. La recherche d’adresse et le repère manuel restent disponibles. Les offres du pilote sont accessibles avec la localisation du téléphone désactivée.

Le GPS civil est disponible en Tunisie via le téléphone. Le système d’exploitation fournit longitude, latitude, précision et heure via les API de localisation. Aucun abonnement GPS ou compte fournisseur de cartes n’est nécessaire pour obtenir un point. La connexion de données reste nécessaire pour transmettre ce point au serveur et charger des tuiles en ligne. [GPS civil](https://www.gps.gov/gps)

- **Passager.** Demander la localisation en premier plan quand il appuie sur **Utiliser ma position**. Le navigateur nécessite HTTPS hors localhost. Capacitor utilise le plugin Geolocation. Prévoir un point manuel sur la carte ou un lieu prédéfini en cas de refus ou de signal faible. [Géolocalisation navigateur](https://developer.mozilla.org/en-US/docs/Web/API/Geolocation_API/Using_the_Geolocation_API) · [Capacitor Geolocation](https://capacitorjs.com/docs/apis/geolocation)
- **Chauffeur.** Le réglage serveur `KOURS_DRIVER_LOCATION_ENABLED=1` rend le partage disponible. Le chauffeur le déclenche avec **Partager ma position**. Expo propose ensuite une autorisation distincte pour l’arrière-plan. [Expo Location](https://docs.expo.dev/versions/latest/sdk/location/)
- **Réception.** Quand le partage est disponible, `POST /api/v1/workspace` accepte les échantillons authentifiés avec `action: location`, latitude, longitude, précision en mètres et heure de capture Unix en millisecondes. Le serveur écarte les positions de plus de 60 secondes ou de précision supérieure à 250 m. Seule une position récente est affichée sur la carte d’une course attribuée. Fixer et automatiser la durée de conservation avant une collecte en conditions réelles.
- **Carte et itinéraire.** La version locale utilise MapLibre avec un style configurable et une ligne indicative entre les deux points. Choisir un hébergeur autorisé pour les tuiles, la recherche et le calcul d’itinéraires. L’option hébergée en Tunisie est MapLibre avec l’extrait OpenStreetMap de la Tunisie, OSRM pour les trajets et un géocodeur local pour les rues et lieux. Google répertorie la Tunisie pour les tuiles, le géocodage, le trafic et les itinéraires voiture. Si Google est retenu, utiliser les conditions de carte et d’attribution correspondantes, séparer les clés par plateforme, restreindre les services et tester la qualité en français et en arabe. [Extrait OpenStreetMap Tunisie](https://download.geofabrik.de/africa/tunisia/index.html) · [OSRM](https://project-osrm.org/) · [Couverture Google Maps](https://developers.google.com/maps/coverage) · [Sécurité des clés Google](https://developers.google.com/maps/api-security-best-practices)
- **Essais terrain.** Tester les adresses, entrées, sens uniques et zones de prise en charge avec des chauffeurs locaux. Sur iPhone et Android, tester le refus de permission, le GPS imprécis, l’écran verrouillé, le changement de réseau et la reprise après expiration d’une position. Valider la zone de transport et les autorisations des chauffeurs applicables avant d’ouvrir les réservations au public. Valider les formalités INPDP et l’autorisation préalable applicable aux transferts de données personnelles à l’étranger avant de transmettre des positions ou des dossiers à un prestataire étranger. [Réglementation du ministère du Transport](https://www.transport.tn/fr/terrestre/reglement) · [Annonce du ministère sur les plateformes](https://www.transport.tn/ar/article/483/lancement-de-la-mise-en-oeuvre-du-projet-relatif-a-lorganisation-de-lutilisation-et-de-lexploitation-des-systemes-et-plateformes) · [INPDP](https://www.inpdp.tn/Texte.html) · [Loi tunisienne 2004-63, articles 51 et 52](https://www.justice.gov.tn/fileadmin/medias/organisation_juridictionelle/Loi2004_63fr.pdf)

## Plan de paiement, à valider avant développement

1. **Choix du chauffeur.** Permettre au chauffeur d’accepter espèces, carte, les deux, ou de suspendre les demandes. La carte demande son accord et l’activation de son dossier chez le prestataire. Le passager choisit un moyen parmi les options proposées avant l’envoi. L’offre indique le choix au chauffeur, qui peut accepter ou refuser. Le serveur vérifie de nouveau la compatibilité lors de l’attribution et enregistre le moyen choisi. Une modification des préférences s’applique aux offres suivantes.
2. **Montant.** Décider avec le cadre tunisien si la course utilise un prix affiché ou un montant de compteur confirmé à la fin. Enregistrer le montant final en millimes entiers, la devise TND et la version du tarif. Prévoir des règles configurables pour taxes, commission, frais, remises et arrondis après validation. Traiter chaque course et son paiement comme deux états distincts. [Montants TND dans l’API Konnect](https://docs.konnect.network/docs/en/api-integration/endpoints/initiate-payment)
3. **Espèces.** Le chauffeur confirme le montant reçu à la fin et le passager peut consulter son reçu ou signaler un désaccord. Conserver la trace du montant dû, encaissé et contesté. Le chauffeur garde l’encaissement. Si une commission est approuvée, la gérer par un relevé et une facturation séparés.
4. **Carte.** Valider avec une banque acquéreuse ou un prestataire tunisien qui encaisse, qui peut recevoir un reversement, les remboursements, les litiges et la disponibilité d’une préautorisation. Évaluer en premier Konnect et une offre bancaire locale. Konnect documente le paiement hébergé en TND et la vérification serveur. Obtenir une confirmation contractuelle des reversements à des chauffeurs indépendants. La liste de disponibilité standard de Stripe n’inclut pas la Tunisie. Si le prestataire supporte la préautorisation et le tarif le permet, autoriser à l’attribution et capturer au montant final. Pour un prestataire à encaissement immédiat et un tarif au compteur, lancer le paiement hébergé après confirmation du montant final. [Initiation Konnect](https://docs.konnect.network/docs/en/api-integration/endpoints/initiate-payment) · [Disponibilité Stripe](https://stripe.com/global)
5. **Sécurité et rapprochement.** Ouvrir la page HTTPS du prestataire dans le navigateur système pour la saisie et le 3-D Secure applicable. Garder les secrets côté serveur et stocker uniquement les références et états de paiement utiles. Vérifier la notification serveur selon les capacités du fournisseur. Chez Konnect, traiter le GET avec référence comme un signal et consulter les détails auprès du fournisseur. Comparer référence interne, bénéficiaire, devise, montant et résultat avant de marquer payé. Prévenir doubles encaissements et doubles reversements par des clés uniques et des transitions idempotentes. Un basculement carte vers espèces exige un échec définitif ou une annulation vérifiée de la carte et l’accord des deux parties. Prévoir rapprochement quotidien, remboursements et litiges avec journal d’audit, et confirmer le périmètre PCI avec l’acquéreur. [Notifications Konnect](https://docs.konnect.network/docs/en/api-integration/endpoints/webhook) · [Vérification Konnect](https://docs.konnect.network/docs/en/api-integration/endpoints/get-payment-details) · [PCI SSC](https://www.pcisecuritystandards.org/faqs/is-a-merchant-website-still-in-scope-for-pci-dss-if-it-meets-all-the-criteria-for-saq-a/)

Tester chez le prestataire en environnement de test les doubles notifications, retards, cartes refusées, 3-D Secure, paiements d’un montant différent, remboursement partiel ou intégral, et règlement au chauffeur. Valider aussi le désaccord sur les espèces, le paiement annulé, la panne réseau avant et après confirmation et la récupération d’un encaissement déjà enregistré.

## Itinéraires OSRM en Tunisie

OSRM calcule la distance par la route, une durée estimée et le tracé à partir d’OpenStreetMap. Le service local utilise Docker et écoute sur `127.0.0.1:5500`. Seul le serveur Kours l’interroge. Le téléphone continue à fournir sa propre position après autorisation. [OSRM](https://github.com/Project-OSRM/osrm-backend) · [Extrait Tunisie](https://download.geofabrik.de/africa/tunisia/index.html)

Depuis la racine du projet, préparer le fichier et démarrer le moteur.

```sh
mkdir .osrm
curl -fL -o .osrm/tunisia.osm.pbf https://download.geofabrik.de/africa/tunisia/tunisia-latest.osm.pbf
docker compose -p kours-tunisia -f compose.tunisia.yml --profile routing run --rm --no-deps --entrypoint /bin/sh routing -ec 'osrm-extract --threads 4 -p /opt/car.lua /data/tunisia.osm.pbf && osrm-partition --threads 4 /data/tunisia.osrm && osrm-customize --threads 4 /data/tunisia.osrm'
docker compose -p kours-tunisia -f compose.tunisia.yml --profile routing up -d routing
```

Définir `KOURS_OSRM_URL=http://127.0.0.1:5500` dans `.env` et redémarrer Kours. L’API renvoie l’itinéraire aux clients web et Capacitor authentifiés. En cas d’indisponibilité, le formulaire indique une distance à vol d’oiseau et affiche une ligne indicative. Pour mettre le réseau à jour, préparer un nouvel extrait et redémarrer le service avec les fichiers préparés.

## Configuration Google Maps

La position téléphone vient de la permission de localisation du navigateur, de Capacitor ou d’Expo. Google Maps affiche la carte, recherche les lieux et calcule les trajets. L’autorisation du téléphone ne crée pas de clés Google Maps.

Les champs Départ et Destination interrogent Photon à partir de deux caractères via `POST /api/v1/maps` avec l’action `search`. Les suggestions sont limitées au Grand Tunis. Sélectionner une suggestion fixe ses coordonnées. Le serveur public de Photon permet des essais à faible trafic. Configurer `KOURS_PHOTON_URL` avec un endpoint dédié pour une exploitation régulière. [Documentation Photon](https://github.com/komoot/photon#demo-server)

1. Créer un projet Google Cloud avec facturation. Activer **Maps JavaScript API**, **Places API (New)** et **Routes API**.
2. Renseigner `KOURS_GOOGLE_MAPS_WEB_KEY` avec une clé limitée à Maps JavaScript API et aux référents HTTP autorisés. Ajouter les origines HTTPS de test et de production. Ajouter la variante loopback seulement pour une clé locale de test.
3. Renseigner `KOURS_GOOGLE_MAPS_SERVER_KEY` côté serveur, limitée à Places API (New) et Routes API. Appliquer une restriction d’IP de sortie lorsque l’hébergeur a une IP fixe. `KOURS_GOOGLE_MAP_ID` peut définir le style et les repères du projet. La carte de test utilise le Map ID de démonstration en son absence.
4. Redémarrer le serveur. Le navigateur se sert de la clé web. Les actions Google de `POST /api/v1/maps` utilisent la clé serveur, derrière les sessions, des limites de requêtes et des bornes Grand Tunis. Le tracé Google est calculé à la demande et reste en mémoire. La carte MapLibre est disponible dans les environnements sans clé web Google.
5. Pour une future intégration Google native, fournir les identifiants de package et bundle et l’empreinte de signature Android requise par la console. Créer des clés dédiées aux SDK Android et iOS. Le bundle Capacitor actuel conserve sa carte MapLibre et son accès à la position du téléphone.

Configurer les quotas et alertes de facturation. Faire valider les règles de traitement et de transfert de données avant un essai avec des positions réelles, selon l’hébergement et les contrats retenus. Les valeurs de clés et secrets vont dans un gestionnaire de secrets ou un fichier d’environnement local ignoré par Git. [Chargement de Google Maps](https://developers.google.com/maps/documentation/javascript/load-maps-js-api) · [Restrictions des clés](https://developers.google.com/maps/api-security-best-practices) · [INPDP](https://www.inpdp.tn/Texte.html)

## Paiement D17 et éléments à obtenir

Le pilote enregistre le choix **Espèces**, **Carte bancaire** ou **D17**. Le conducteur sélectionne ses moyens acceptés. Le passager choisit **Classique** ou **Van**. Le serveur filtre les offres par catégorie et moyen de paiement et les revérifie à l’acceptation. Chaque nouvelle demande enregistre le moyen choisi en TND, le statut `AWAITING_FARE` et la commission Kours de **6 % en Classique** ou **7 % en Van**. Les opérations peuvent corriger la catégorie d’un chauffeur pour les prochaines offres.

Dans **Super Admin → Rapport CA**, le montant final saisi pour une course terminée sert d’assiette au rapport pilote. Le serveur applique le taux conservé sur la course et enregistre la commission arrondie au millime. Le journal conserve les corrections et leur auteur. Le rapport présente les montants saisis, les commissions et la part chauffeur. Les règles de tarification, de taxes et d’encaissement sont traitées dans le plan de paiement.

| Service | Informations à fournir |
| --- | --- |
| Google Maps | Origines du site pilote et public, clé web restreinte, clé serveur restreinte, Map ID si disponible |
| Carte bancaire | Choix de l’acquéreur ou de la passerelle, compte marchand de test, clé de test, identifiant bénéficiaire, documentation des callbacks, remboursements et reversements |
| D17 | Onboarding marchand auprès de La Poste Tunisienne ou d’un partenaire autorisé, documentation du mode d’intégration proposé, accès marchand de test, identifiant de bénéficiaire et moyen serveur de vérifier le statut |
| Kours | E-mail public de contact si souhaité, règles tarifaires en TND, assiette de commission, arrondi et taxes |

La Poste décrit les paiements commerçants et le QR marchand dans ses publications publiques. La confirmation du canal partenaire est nécessaire pour connaître les clés, le mode de vérification, le rapprochement, les remboursements et le règlement. La prise en charge de l’e-DINAR par un prestataire carte ne suffit pas pour annoncer la prise en charge du portefeuille D17. Les codes D17 personnels, mots de passe de banque et données cartes restent chez leurs titulaires ou leur prestataire. [Conditions D17](https://d17.tn/pdf/conditions_gen_d17.pdf) · [Rapport La Poste sur le QR marchand](https://www.poste.tn/upload/telechargement/fr/Rapport_annuel_2020_FR_ANG.pdf)

Pour les espèces, protéger la commission par le rapprochement des courses et une facturation séparée une fois le modèle approuvé. Conserver le montant confirmé, le désaccord éventuel et le solde dû par chauffeur. L’absence du chauffeur ne constitue pas une preuve d’encaissement ni un recouvrement.

## Disponibilité après inactivité

La règle s’applique aux chauffeurs approuvés quand `KOURS_INACTIVITY_POLICY_ENABLED=1`. Une ouverture au premier plan ou une action authentifiée du chauffeur démarre le délai. Le sondage de l’API et le GPS en arrière-plan ne réinitialisent pas le compteur. Après sept jours complets sans utilisation, les nouvelles courses sont bloquées pendant deux mois calendaires. Une course attribuée peut aller à son terme. Le journal conserve la suspension, et les opérations peuvent la lever. À l’expiration, une nouvelle ouverture réarme le compteur.

Les requêtes appliquent la règle en cours d’utilisation et le worker contrôle l’inactivité toutes les 15 minutes. `npm run tn:policy` permet un contrôle ponctuel. Présenter ce délai dans les conditions chauffeur et valider son application aux chauffeurs contractuels en Tunisie avant l’activation publique. Cette règle concerne la disponibilité des chauffeurs. [Ministère tunisien du Transport](https://www.transport.tn/fr/terrestre/reglement)

## Page publique

La page d’accueil présente Kours, le fonctionnement, les questions et le formulaire de contact. L’espace de réservation se trouve sur `/app`. Les messages sont visibles par les opérations, qui ouvrent leur outil de messagerie pour répondre. Le visuel de Tunis montre deux citadines habillées aux couleurs de Kours. Il a été édité avec l’outil ImageGen intégré et enregistré dans `apps/web/public/brand/kours-city-cars.webp`.

<details>
<summary>Prompt du visuel</summary>

Use case: photorealistic editorial image edit for the Kours Tunisia landing-page hero. Image 1 is the existing hero to edit. Keep its recognizable Tunis street composition, palm trees, municipal theatre façade, flag, daylight, perspective, and landscape 3:2 framing. Replace the yellow taxi completely with an ordinary modern compact five-door city hatchback. The primary hatchback has a professional matte ink navy (#0F172A) Kours vinyl wrap, with one sweeping emerald (#10B981) color panel over the rear quarter and a thin emerald sill. Place a large, accurately copied Kours logo from image 2 on the visible side doors, neatly adhering to the panels in perspective. Image 2 is a brand reference only. Reproduce its white road upright, emerald arrow K, bold white wordmark “Kours” and small emerald dot. Keep that wordmark visually legible at thumbnail size. Include a second smaller, ordinary city hatchback further back on the same avenue with an emerald-and-navy Kours wrap. Both are everyday personal-style compact hatchbacks with ordinary clean roofs, proportional wheels, subtle sunlight reflections, and indistinct license plates. No yellow paint, no taxi signs, no fare markings, no taxi roof lights, no other logos, no extra lettering, no watermark, no graphics outside the wraps. Integrate the vehicles naturally into the existing street lighting and shadows. Put the foreground car and its visible side doors near the center, fully inside a mobile crop.

</details>
