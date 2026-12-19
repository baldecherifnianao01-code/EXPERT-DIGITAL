# Guide de configuration Supabase – EXPERT DIGITAL SaaS Management

Par défaut, l'application fonctionne immédiatement en **mode local persistant** (les données ajoutées sont conservées dans votre navigateur via `localStorage`).

Pour connecter votre propre base de données **Supabase (PostgreSQL + Auth + Storage)** :

## 1. Créer un projet Supabase
1. Rendez-vous sur https://supabase.com et créez un nouveau projet.
2. Notez l'**URL du projet** (`Project URL`) et la clé publique (`anon public key`).

## 2. Exécuter le script SQL
1. Ouvrez **SQL Editor** dans votre tableau de bord Supabase.
2. Copiez et exécutez l'intégralité du fichier `supabase/schema.sql`.
3. Ce script crée :
   - Les 8 tables : `profiles`, `employees`, `clients`, `packs`, `projects`, `payments`, `activity_logs`, `company_settings`
   - Les relations par clés étrangères et index
   - Les politiques de sécurité **RLS** (Row Level Security)
   - Les buckets Storage (`avatars`, `client-logos`, `documents`)
   - Les 4 packs pré-enregistrés d'EXPERT DIGITAL (sans tarif fixe inventé)

## 3. Configurer les variables d'environnement
Ajoutez ces deux variables dans votre fichier `.env` ou dans les réglages de votre hébergeur (ne jamais utiliser `service_role` côté frontend) :

```env
VITE_SUPABASE_URL=https://votre-projet.supabase.co
VITE_SUPABASE_ANON_KEY=votre-cle-publique-anon
```

## 4. Commandes locales
```bash
npm install
npm run dev
npm run build
```
