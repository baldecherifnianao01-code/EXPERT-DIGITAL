-- ============================================================================
-- EXPERT DIGITAL – SAAS MANAGEMENT
-- Schéma PostgreSQL complet pour Supabase (Tables, Relations, Index, RLS)
-- ============================================================================

create extension if not exists "pgcrypto";

-- 1. PROFILES (liés à auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  user_code text unique,
  full_name text not null,
  email text unique not null,
  role text not null check (role in ('admin', 'manager', 'employee')) default 'employee',
  status text not null check (status in ('Actif', 'Invité', 'Suspendu')) default 'Actif',
  department text default '',
  job_title text default '',
  employee_id uuid,
  avatar_url text,
  phone text,
  last_active_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 1b. ROLE PERMISSIONS (Matrice RBAC personnalisable)
create table if not exists public.role_permissions (
  role text primary key check (role in ('admin', 'manager', 'employee')),
  permissions jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- 2. PACKS DE SERVICES
create table if not exists public.packs (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  category text not null check (category in ('SOCIAL', 'WEB', 'SEO', 'SEA', 'OTHER')),
  title text not null,
  subtitle text not null,
  description text not null,
  features jsonb not null default '[]'::jsonb,
  price numeric(12, 2), -- Null ou personnalisable (aucun tarif inventé par défaut)
  billing_cycle text not null default 'Mensuel',
  duration text not null default '3 mois',
  image_url text,
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. EMPLOYEES (Personnels Expert Digital)
create table if not exists public.employees (
  id uuid primary key default gen_random_uuid(),
  employee_code text unique not null,
  avatar_url text,
  first_name text not null,
  last_name text not null,
  gender text check (gender in ('Homme', 'Femme', 'Autre')) default 'Homme',
  birth_date date,
  address text,
  phone text not null,
  email text unique not null,
  position text not null,
  department text not null,
  hire_date date not null default current_date,
  contract_type text not null check (contract_type in ('CDI', 'CDD', 'Freelance', 'Stage', 'Temps partiel')) default 'CDI',
  monthly_salary numeric(12, 2) not null default 0,
  status text not null check (status in ('Actif', 'En congé', 'Suspendu', 'Départ')) default 'Actif',
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. CLIENTS (CRM)
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  client_code text unique not null,
  logo_url text,
  first_name text not null,
  last_name text not null,
  company_name text not null,
  industry text not null default 'Autre',
  phone text not null,
  email text unique not null,
  address text,
  city text not null default 'Casablanca',
  country text not null default 'Maroc',
  pack_id uuid references public.packs(id) on delete set null,
  contract_start_date date not null default current_date,
  contract_end_date date,
  contract_amount numeric(12, 2) not null default 0,
  payment_method text not null default 'Virement bancaire',
  payment_status text not null check (payment_status in ('Payé', 'Partiel', 'En attente', 'Impayé')) default 'En attente',
  status text not null check (status in ('Prospect', 'Actif', 'En attente', 'Inactif')) default 'Prospect',
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 5. PROJECTS
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  project_code text unique not null,
  title text not null,
  client_id uuid not null references public.clients(id) on delete cascade,
  pack_id uuid references public.packs(id) on delete set null,
  assigned_employee_id uuid references public.employees(id) on delete set null,
  status text not null check (status in ('En attente', 'En cours', 'Terminé', 'Annulé')) default 'En attente',
  start_date date not null default current_date,
  due_date date,
  budget numeric(12, 2) not null default 0,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. PAYMENTS
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  reference text unique not null,
  client_id uuid not null references public.clients(id) on delete cascade,
  pack_id uuid references public.packs(id) on delete set null,
  invoice_id uuid,
  amount numeric(12, 2) not null check (amount >= 0),
  payment_date date not null default current_date,
  payment_method text not null default 'Virement bancaire',
  status text not null check (status in ('Payé', 'Partiel', 'En attente', 'Impayé')) default 'Payé',
  notes text,
  created_at timestamptz not null default now()
);

-- 7. ACTIVITY LOGS
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_name text not null,
  action_type text not null check (action_type in ('CREATE', 'UPDATE', 'DELETE', 'EXPORT', 'SETTINGS')),
  entity_type text not null,
  entity_label text not null,
  message text not null,
  created_at timestamptz not null default now()
);

-- 8. COMPANY SETTINGS
create table if not exists public.company_settings (
  id int primary key default 1 check (id = 1),
  company_name text not null default 'EXPERT DIGITAL',
  logo_url text,
  address text default 'Casablanca, Maroc',
  phone text default '',
  email text default '',
  website text default '',
  description text default 'Agence digitale spécialisée en gestion des réseaux sociaux, création de sites web, SEO et SEA.',
  currency text not null default 'MAD',
  language text not null default 'fr',
  timezone text not null default 'Africa/Casablanca',
  notifications_enabled boolean not null default true,
  compact_tables boolean not null default false,
  updated_at timestamptz not null default now()
);

-- Index de performance
create index if not exists idx_clients_pack on public.clients(pack_id);
create index if not exists idx_clients_status on public.clients(status);
create index if not exists idx_projects_client on public.projects(client_id);
create index if not exists idx_projects_status on public.projects(status);
create index if not exists idx_payments_client on public.payments(client_id);
create index if not exists idx_payments_date on public.payments(payment_date);
create index if not exists idx_activity_created on public.activity_logs(created_at desc);

-- Helper fonction de rôle (éviter la récursion RLS)
create or replace function public.current_user_role()
returns text language sql security definer stable as $$
  select role from public.profiles where id = auth.uid();
$$;

-- Activation RLS sur toutes les tables
alter table public.profiles enable row level security;
alter table public.role_permissions enable row level security;
alter table public.packs enable row level security;
alter table public.employees enable row level security;
alter table public.clients enable row level security;
alter table public.projects enable row level security;
alter table public.payments enable row level security;
alter table public.activity_logs enable row level security;
alter table public.company_settings enable row level security;

-- Politiques RLS
create policy "Profiles read own or admin" on public.profiles
  for select using (auth.uid() = id or public.current_user_role() in ('admin', 'manager'));
create policy "Profiles update own" on public.profiles
  for update using (auth.uid() = id);
create policy "Role permissions readable by authenticated" on public.role_permissions
  for select using (auth.role() = 'authenticated');
create policy "Role permissions manageable by admin" on public.role_permissions
  for all using (public.current_user_role() = 'admin');

create policy "Packs readable by authenticated" on public.packs
  for select using (auth.role() = 'authenticated');
create policy "Packs manageable by admin" on public.packs
  for all using (public.current_user_role() = 'admin');

create policy "Employees readable by authenticated" on public.employees
  for select using (auth.role() = 'authenticated');
create policy "Employees manageable by admin/manager" on public.employees
  for all using (public.current_user_role() in ('admin', 'manager'));

create policy "Clients readable by authenticated" on public.clients
  for select using (auth.role() = 'authenticated');
create policy "Clients manageable by admin/manager" on public.clients
  for all using (public.current_user_role() in ('admin', 'manager'));

create policy "Projects readable by authenticated" on public.projects
  for select using (auth.role() = 'authenticated');
create policy "Projects manageable by authenticated" on public.projects
  for all using (public.current_user_role() in ('admin', 'manager', 'employee'));

create policy "Payments readable by admin/manager" on public.payments
  for select using (public.current_user_role() in ('admin', 'manager'));
create policy "Payments manageable by admin/manager" on public.payments
  for all using (public.current_user_role() in ('admin', 'manager'));

create policy "Logs readable by authenticated" on public.activity_logs
  for select using (auth.role() = 'authenticated');
create policy "Logs insertable by authenticated" on public.activity_logs
  for insert with check (auth.role() = 'authenticated');

create policy "Settings readable by authenticated" on public.company_settings
  for select using (auth.role() = 'authenticated');
create policy "Settings updatable by admin" on public.company_settings
  for update using (public.current_user_role() = 'admin');

-- 9. CALENDAR EVENTS (Rendez-vous, Réunions, Échéances)
create table if not exists public.calendar_events (
  id uuid primary key default gen_random_uuid(),
  event_code text unique not null,
  title text not null,
  type text not null check (type in ('Rendez-vous', 'Réunion', 'Échéance')) default 'Rendez-vous',
  status text not null check (status in ('Planifié', 'Confirmé', 'Terminé', 'Annulé')) default 'Planifié',
  event_date date not null,
  start_time time default '09:00',
  end_time time default '10:00',
  all_day boolean not null default false,
  location text default '',
  client_id uuid references public.clients(id) on delete set null,
  employee_id uuid references public.employees(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  description text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_calendar_events_date on public.calendar_events(event_date);
alter table public.calendar_events enable row level security;

create policy "Events readable by authenticated" on public.calendar_events
  for select using (auth.role() = 'authenticated');
create policy "Events insert/update by authenticated" on public.calendar_events
  for insert with check (public.current_user_role() in ('admin', 'manager', 'employee'));
create policy "Events update by authenticated" on public.calendar_events
  for update using (public.current_user_role() in ('admin', 'manager', 'employee'));
create policy "Events delete by admin/manager" on public.calendar_events
  for delete using (public.current_user_role() in ('admin', 'manager'));

-- 10. QUOTES (Devis professionnels)
create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  quote_code text unique not null,
  title text not null,
  client_id uuid references public.clients(id) on delete set null,
  client_name text not null,
  client_company text default '',
  client_email text default '',
  client_phone text default '',
  client_address text default '',
  issue_date date not null default current_date,
  valid_until date not null,
  status text not null check (status in ('Brouillon', 'Envoyé', 'Accepté', 'Refusé', 'Expiré')) default 'Brouillon',
  items jsonb not null default '[]'::jsonb,
  global_discount_percent numeric(5, 2) not null default 0,
  tax_rate numeric(5, 2) not null default 20,
  notes text default '',
  terms text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_quotes_client on public.quotes(client_id);
create index if not exists idx_quotes_status on public.quotes(status);
alter table public.quotes enable row level security;

create policy "Quotes readable by authenticated" on public.quotes
  for select using (auth.role() = 'authenticated');
create policy "Quotes manageable by admin/manager" on public.quotes
  for all using (public.current_user_role() in ('admin', 'manager'));

-- 11. INVOICES (Facturation avec numérotation automatique)
create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_code text unique not null,
  title text not null,
  quote_id uuid references public.quotes(id) on delete set null,
  client_id uuid references public.clients(id) on delete set null,
  client_name text not null,
  client_company text default '',
  client_email text default '',
  client_phone text default '',
  client_address text default '',
  client_ice text default '',
  issue_date date not null default current_date,
  due_date date not null,
  status text not null check (status in ('Brouillon', 'Émise', 'Partiellement payée', 'Payée', 'En retard', 'Annulée')) default 'Brouillon',
  items jsonb not null default '[]'::jsonb,
  global_discount_percent numeric(5, 2) not null default 0,
  tax_rate numeric(5, 2) not null default 20,
  amount_paid numeric(12, 2) not null default 0,
  payment_method text not null default 'Virement bancaire',
  notes text default '',
  terms text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_invoices_client on public.invoices(client_id);
create index if not exists idx_invoices_status on public.invoices(status);
create index if not exists idx_invoices_due_date on public.invoices(due_date);
create index if not exists idx_payments_invoice on public.payments(invoice_id);
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'fk_payments_invoice'
  ) then
    alter table public.payments
      add constraint fk_payments_invoice
      foreign key (invoice_id) references public.invoices(id) on delete set null;
  end if;
end $$;
alter table public.invoices enable row level security;

create policy "Invoices readable by authenticated" on public.invoices
  for select using (auth.role() = 'authenticated');
create policy "Invoices manageable by admin/manager" on public.invoices
  for all using (public.current_user_role() in ('admin', 'manager'));

-- 12. EXPENSES (Dépenses & Charges)
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  reference text unique not null,
  title text not null,
  category text not null default 'Autre',
  amount numeric(12, 2) not null check (amount >= 0),
  expense_date date not null default current_date,
  payment_method text not null default 'Virement bancaire',
  status text not null check (status in ('Payée', 'À payer', 'Annulée')) default 'Payée',
  recurrence text not null check (recurrence in ('Ponctuelle', 'Mensuelle', 'Trimestrielle', 'Annuelle')) default 'Ponctuelle',
  vendor text default '',
  employee_id uuid references public.employees(id) on delete set null,
  notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_expenses_date on public.expenses(expense_date);
create index if not exists idx_expenses_category on public.expenses(category);
alter table public.expenses enable row level security;

create policy "Expenses readable by admin/manager" on public.expenses
  for select using (public.current_user_role() in ('admin', 'manager'));
create policy "Expenses manageable by admin/manager" on public.expenses
  for all using (public.current_user_role() in ('admin', 'manager'));

-- 13. OTHER REVENUES (Revenus annexes hors paiements clients)
create table if not exists public.other_revenues (
  id uuid primary key default gen_random_uuid(),
  reference text unique not null,
  title text not null,
  category text not null default 'Autre revenu',
  amount numeric(12, 2) not null check (amount >= 0),
  revenue_date date not null default current_date,
  payment_method text not null default 'Virement bancaire',
  status text not null check (status in ('Encaissé', 'En attente', 'Annulé')) default 'Encaissé',
  source text default '',
  notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_other_revenues_date on public.other_revenues(revenue_date);
alter table public.other_revenues enable row level security;

create policy "Other revenues readable by admin/manager" on public.other_revenues
  for select using (public.current_user_role() in ('admin', 'manager'));
create policy "Other revenues manageable by admin/manager" on public.other_revenues
  for all using (public.current_user_role() in ('admin', 'manager'));

-- 14. DOCUMENTS (Espace de stockage : contrats, devis, factures, fichiers clients)
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  document_code text unique not null,
  title text not null,
  category text not null check (category in ('Contrats', 'Devis', 'Factures', 'Fichiers clients', 'Livrables', 'Administratif')) default 'Fichiers clients',
  status text not null check (status in ('Actif', 'Brouillon', 'Signé', 'Archivé')) default 'Actif',
  client_id uuid references public.clients(id) on delete set null,
  project_id uuid references public.projects(id) on delete set null,
  quote_id uuid references public.quotes(id) on delete set null,
  invoice_id uuid references public.invoices(id) on delete set null,
  file_name text not null default '',
  mime_type text not null default 'application/octet-stream',
  file_size bigint not null default 0,
  storage_kind text not null default 'external',
  storage_path text default '',
  external_url text default '',
  version int not null default 1,
  tags jsonb not null default '[]'::jsonb,
  notes text default '',
  uploaded_by text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_documents_category on public.documents(category);
create index if not exists idx_documents_client on public.documents(client_id);
create index if not exists idx_documents_status on public.documents(status);
alter table public.documents enable row level security;

create policy "Documents readable by authenticated" on public.documents
  for select using (auth.role() = 'authenticated');
create policy "Documents insert/update by authenticated" on public.documents
  for insert with check (public.current_user_role() in ('admin', 'manager', 'employee'));
create policy "Documents update by authenticated" on public.documents
  for update using (public.current_user_role() in ('admin', 'manager', 'employee'));
create policy "Documents delete by admin/manager" on public.documents
  for delete using (public.current_user_role() in ('admin', 'manager'));

-- Buckets Supabase Storage (à exécuter dans Storage ou SQL Editor)
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true), ('client-logos', 'client-logos', true), ('documents', 'documents', false)
on conflict (id) do nothing;

-- Pré-enregistrement des 4 packs principaux (sans prix inventé)
insert into public.packs (code, category, title, subtitle, description, features, price, billing_cycle, duration, sort_order)
values
  (
    'PACK 01',
    'SOCIAL',
    'SOCIAL MEDIA MANAGEMENT',
    'Gestion des réseaux sociaux',
    'Accompagnement complet des entreprises dans la gestion et le développement de leur présence sur les réseaux sociaux.',
    '["Gestion des comptes Facebook","Gestion Instagram","Gestion TikTok","Gestion LinkedIn","Création de contenus visuels","Création de publications","Rédaction des descriptions","Planification des publications","Animation de communauté","Suivi des performances","Rapports mensuels"]'::jsonb,
    null,
    'Mensuel',
    '3 mois minimum',
    1
  ),
  (
    'PACK 02',
    'WEB',
    'WEB DEVELOPMENT',
    'Création de sites vitrines et e-commerce',
    'Conception de sites web modernes, performants, responsives et adaptés aux besoins des entreprises.',
    '["Création de sites vitrines","Création de boutiques e-commerce","Design UI/UX","Développement frontend","Développement backend","Intégration de formulaires","Configuration du nom de domaine","Optimisation mobile","Sécurisation du site","Maintenance et accompagnement"]'::jsonb,
    null,
    'Forfait',
    '4 à 8 semaines',
    2
  ),
  (
    'PACK 03',
    'SEO',
    'SEO',
    'Référencement naturel',
    'Optimisation de la visibilité des sites web sur les moteurs de recherche sans dépendre directement de la publicité payante.',
    '["Audit SEO","Recherche de mots-clés","Optimisation technique","Optimisation des contenus","SEO On-page","SEO Off-page","Optimisation des performances","Stratégie de backlinks","Suivi des positions Google","Rapports de référencement"]'::jsonb,
    null,
    'Mensuel',
    '6 mois recommandés',
    3
  ),
  (
    'PACK 04',
    'SEA',
    'SEA',
    'Référencement payant',
    'Mise en place de campagnes publicitaires digitales afin d''attirer des prospects qualifiés et développer les ventes.',
    '["Création de campagnes Google Ads","Recherche de mots-clés publicitaires","Création des annonces","Configuration des audiences","Gestion du budget publicitaire","Optimisation des campagnes","Suivi des conversions","Analyse du coût par acquisition","Rapports de performance"]'::jsonb,
    null,
    'Mensuel',
    '1 à 3 mois',
    4
  )
on conflict (code) do nothing;

insert into public.company_settings (id) values (1) on conflict (id) do nothing;
