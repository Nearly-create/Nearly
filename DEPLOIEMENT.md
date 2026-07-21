# Nearly V1 — Guide de déploiement complet
## De zéro à un vrai site en ligne en 45 minutes

---

## ÉTAPE 1 — Supabase (base de données) · 10 min · GRATUIT

1. Va sur **https://supabase.com** → "Start your project" → crée un compte
2. Clique "New project" → nom : `nearly` → choisis un mot de passe fort → région : West EU (Ireland)
3. Attends 2 minutes que le projet se crée
4. Dans le menu gauche → **SQL Editor** → "New query"
5. Copie-colle tout le contenu du fichier `supabase-schema.sql` → clique **Run**
6. Va dans **Settings** → **API** → copie :
   - `Project URL` → c'est ta `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` key → c'est ta `NEXT_PUBLIC_SUPABASE_ANON_KEY`

---

## ÉTAPE 2 — GitHub (héberger le code) · 5 min · GRATUIT

1. Va sur **https://github.com** → crée un compte si tu n'en as pas
2. Clique "New repository" → nom : `nearly` → Public → Create
3. Sur ton ordinateur, ouvre le terminal dans le dossier `nearly/` :

```bash
git init
git add .
git commit -m "Nearly V1 initial"
git remote add origin https://github.com/TON_USERNAME/nearly.git
git push -u origin main
```

---

## ÉTAPE 3 — Vercel (mettre en ligne) · 5 min · GRATUIT

1. Va sur **https://vercel.com** → "Sign up with GitHub"
2. Clique "Add New Project" → importe ton repo `nearly`
3. Dans "Environment Variables", ajoute :
   ```
   NEXT_PUBLIC_SUPABASE_URL     = (colle ton URL Supabase)
   NEXT_PUBLIC_SUPABASE_ANON_KEY = (colle ta clé anon)
   ```
4. Clique **Deploy** → attends 2 minutes
5. Ton site est en ligne sur `https://nearly.vercel.app` 🎉

---

## ÉTAPE 4 — Configurer l'auth Supabase · 2 min

1. Dans Supabase → **Authentication** → **URL Configuration**
2. Site URL : `https://nearly.vercel.app`
3. Redirect URLs : ajoute `https://nearly.vercel.app/**`
4. Save

---

## ÉTAPE 5 — Créer tes premiers comptes · 5 min

1. Va sur `https://nearly.vercel.app`
2. Clique "Créer un compte"
3. Crée un compte **Commerçant** avec l'email du commerçant partenaire
4. Crée un compte **Livreur** avec l'email du livreur
5. Crée un compte **Client** pour tester

**Important** : après la création, va dans Supabase → Table Editor → `profiles` pour vérifier que les profils sont bien créés avec le bon rôle.

---

## ÉTAPE 6 — Tester le flux complet · 10 min

1. **Commerçant** se connecte → ajoute 2-3 produits
2. **Client** se connecte → commande un produit
3. **Commerçant** accepte → marque "Prête"
4. **Livreur** se connecte → passe "En ligne" → voit la mission → accepte
5. **Livreur** confirme la livraison
6. **Client** voit le statut "Livré" en temps réel

---

## Commandes disponibles (pour développer en local)

```bash
# Installer les dépendances
npm install

# Créer le fichier d'environnement
cp .env.local.example .env.local
# Puis remplis .env.local avec tes clés Supabase

# Lancer en local
npm run dev
# → http://localhost:3000

# Vérifier que ça build sans erreur avant de deploy
npm run build
```

---

## Structure du projet

```
nearly/
├── pages/
│   ├── index.js          ← Login / Register
│   ├── _app.js           ← Session auth globale
│   ├── client/
│   │   └── index.js      ← App client complète
│   ├── merchant/
│   │   └── index.js      ← Dashboard commerçant
│   └── driver/
│       └── index.js      ← App livreur
├── lib/
│   └── supabase.js       ← Client Supabase
├── styles/
│   └── globals.css       ← Design system complet
├── supabase-schema.sql   ← Schema BDD à coller dans Supabase
└── .env.local.example    ← Template variables d'env
```

---

## Ce qui est inclus dans la V1

### Authentification
- ✅ Inscription avec 3 rôles (client / commerçant / livreur)
- ✅ Connexion / déconnexion
- ✅ Redirection automatique selon le rôle
- ✅ Protection des routes

### Client
- ✅ Accueil avec liste des commerces et produits
- ✅ Recherche par nom / catégorie
- ✅ Fiche produit détaillée
- ✅ Panier avec calcul du total
- ✅ Passage de commande
- ✅ Historique des commandes
- ✅ Suivi en temps réel (Supabase Realtime)

### Commerçant
- ✅ Dashboard avec statistiques du jour
- ✅ Réception des commandes en temps réel
- ✅ Accepter / refuser / préparer / marquer prête
- ✅ Gestion du catalogue (ajouter, toggle disponible, stock +/-)
- ✅ Suppression de produits
- ✅ Notification automatique aux livreurs quand commande prête

### Livreur
- ✅ Toggle en ligne / hors ligne
- ✅ Voir les missions disponibles en temps réel
- ✅ Accepter une mission (verrouillage pour éviter les doublons)
- ✅ Vue livraison avec infos client et commerçant
- ✅ Confirmation de livraison
- ✅ Historique des gains (commission 20%)

### Notifications
- ✅ Commerçant notifié à chaque nouvelle commande
- ✅ Livreurs notifiés quand commande prête
- ✅ Client notifié quand livreur en route et livraison confirmée

---

## Prochaines étapes V1.1 (quand tu auras tes premiers clients)

- [ ] Paiement Stripe (15 min d'intégration)
- [ ] Notifications push (Firebase FCM — gratuit)
- [ ] Vrai GPS avec Google Maps API (2.83€ / 1000 requêtes)
- [ ] Page admin pour gérer tous les utilisateurs
- [ ] Système d'évaluation (étoiles)

---

## Support

Problème ? → support.nearly@gmail.com
