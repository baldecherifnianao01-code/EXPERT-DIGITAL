import * as XLSX from 'xlsx';
import {
  CLIENT_STATUSES,
  CONTRACT_TYPES,
  EMPLOYEE_STATUSES,
  EVENT_STATUSES,
  EVENT_TYPES,
  EXPENSE_CATEGORIES,
  EXPENSE_RECURRENCES,
  EXPENSE_STATUSES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PROJECT_STATUSES,
  REVENUE_CATEGORIES,
  REVENUE_STATUSES,
  ROLE_LABELS,
  type AppDatabase,
  type CalendarEvent,
  type Client,
  type Employee,
  type Expense,
  type Pack,
  type PackCategory,
  type Payment,
  type Permission,
  type Project,
  type RevenueEntry,
} from '../types/index.ts';
import {
  calculateQuoteTotals,
  exportToCSV,
  exportToExcel,
  formatDate,
  type ExcelSheetData,
} from './formatters.ts';

export type ImportEntityKey =
  | 'clients'
  | 'employees'
  | 'payments'
  | 'expenses'
  | 'revenues'
  | 'events'
  | 'packs'
  | 'projects';

export type ExportModuleKey =
  | 'clients'
  | 'employees'
  | 'packs'
  | 'projects'
  | 'quotes'
  | 'invoices'
  | 'payments'
  | 'expenses'
  | 'revenues'
  | 'events'
  | 'documents'
  | 'users'
  | 'marketingContents';

export type DuplicatePolicy = 'skip' | 'update' | 'create';

export interface ImportFieldSpec {
  key: string;
  label: string;
  required?: boolean;
  example: string;
  aliases: string[];
  hint?: string;
}

export interface ImportEntitySpec {
  key: ImportEntityKey;
  label: string;
  pluralLabel: string;
  description: string;
  permission: Permission;
  supportsUpdate: boolean;
  duplicateKeyLabel: string;
  fields: ImportFieldSpec[];
}

export interface ExportModuleSpec {
  key: ExportModuleKey;
  label: string;
  description: string;
  requiredPermission?: Permission;
  count: (db: AppDatabase) => number;
}

export interface ParsedSpreadsheet {
  fileName: string;
  fileSize: number;
  sheetNames: string[];
  activeSheet: string;
  headers: string[];
  rows: Record<string, string>[];
  totalRawRows: number;
  truncated: boolean;
}

export type ValidatedRowStatus = 'valid' | 'update' | 'duplicate' | 'error';

export interface ValidatedImportRow<T = Record<string, unknown>> {
  rowIndex: number; // 1-based Excel row number (excluding header = row 2 in file)
  status: ValidatedRowStatus;
  raw: Record<string, string>;
  data: T | null;
  existingId?: string;
  summary: string;
  errors: string[];
  warnings: string[];
}

export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024; // 10 Mo
export const MAX_IMPORT_ROWS = 5000;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export const IMPORT_ENTITY_SPECS: ImportEntitySpec[] = [
  {
    key: 'clients',
    label: 'Client',
    pluralLabel: 'Clients',
    description: 'Entreprises, contacts, montants de contrat, packs et statuts.',
    permission: 'manage_clients',
    supportsUpdate: true,
    duplicateKeyLabel: 'E-mail',
    fields: [
      { key: 'companyName', label: 'Entreprise', required: true, example: 'Atlas Digital SARL', aliases: ['entreprise', 'societe', 'company', 'companyname', 'raison sociale', 'client'] },
      { key: 'firstName', label: 'Prénom', required: true, example: 'Youssef', aliases: ['prenom', 'firstname', 'first name', 'contact prenom'] },
      { key: 'lastName', label: 'Nom', required: true, example: 'El Amrani', aliases: ['nom', 'lastname', 'last name', 'contact nom'] },
      { key: 'email', label: 'E-mail', required: true, example: 'contact@atlas-digital.ma', aliases: ['email', 'e-mail', 'mail', 'courriel'] },
      { key: 'phone', label: 'Téléphone', required: true, example: '+212 6 61 23 45 67', aliases: ['telephone', 'tel', 'phone', 'mobile', 'gsm'] },
      { key: 'industry', label: 'Secteur d’activité', example: 'E-commerce & Retail', aliases: ['secteur', 'industry', 'activite', 'domaine'] },
      { key: 'city', label: 'Ville', example: 'Casablanca', aliases: ['ville', 'city'] },
      { key: 'country', label: 'Pays', example: 'Maroc', aliases: ['pays', 'country'] },
      { key: 'address', label: 'Adresse', example: 'Bd d’Anfa, Casablanca', aliases: ['adresse', 'address'] },
      { key: 'packRef', label: 'Pack (code ou titre)', example: 'PACK-SM-01', aliases: ['pack', 'packid', 'code pack', 'offre'] },
      { key: 'contractStartDate', label: 'Début contrat (AAAA-MM-JJ)', example: '2025-01-15', aliases: ['debut', 'date debut', 'contractstartdate', 'date contrat'] },
      { key: 'contractEndDate', label: 'Fin contrat (AAAA-MM-JJ)', example: '2025-12-31', aliases: ['fin', 'date fin', 'contractenddate'] },
      { key: 'contractAmount', label: 'Montant contrat', example: '25000', aliases: ['montant', 'montant contrat', 'contractamount', 'budget', 'ca', 'tarif'] },
      { key: 'paymentMethod', label: 'Mode de paiement', example: 'Virement bancaire', aliases: ['mode', 'mode paiement', 'paymentmethod', 'reglement'] },
      { key: 'paymentStatus', label: 'Statut paiement', example: 'En attente', aliases: ['statut paiement', 'paymentstatus', 'etat paiement'] },
      { key: 'status', label: 'Statut client', example: 'Actif', aliases: ['statut', 'status', 'etat'] },
      { key: 'notes', label: 'Notes', example: 'Client prioritaire', aliases: ['notes', 'remarques', 'commentaire', 'observations'] },
    ],
  },
  {
    key: 'employees',
    label: 'Collaborateur',
    pluralLabel: 'Personnel',
    description: 'Équipe interne, postes, départements, contrats et salaires.',
    permission: 'manage_employees',
    supportsUpdate: true,
    duplicateKeyLabel: 'E-mail',
    fields: [
      { key: 'firstName', label: 'Prénom', required: true, example: 'Salma', aliases: ['prenom', 'firstname', 'first name'] },
      { key: 'lastName', label: 'Nom', required: true, example: 'Bennani', aliases: ['nom', 'lastname', 'last name'] },
      { key: 'email', label: 'E-mail', required: true, example: 'salma@expert-digital.ma', aliases: ['email', 'e-mail', 'mail', 'courriel'] },
      { key: 'phone', label: 'Téléphone', required: true, example: '+212 6 55 44 33 22', aliases: ['telephone', 'tel', 'phone', 'mobile'] },
      { key: 'position', label: 'Poste', required: true, example: 'Chef de projet SEO', aliases: ['poste', 'position', 'role', 'fonction', 'metier'] },
      { key: 'department', label: 'Département', example: 'SEO & Contenu', aliases: ['departement', 'department', 'service', 'equipe'] },
      { key: 'contractType', label: 'Type de contrat', example: 'CDI', aliases: ['contrat', 'type contrat', 'contracttype'] },
      { key: 'hireDate', label: 'Date recrutement (AAAA-MM-JJ)', example: '2024-09-01', aliases: ['recrutement', 'date embauche', 'embauche', 'hiredate', 'date entree'] },
      { key: 'monthlySalary', label: 'Salaire mensuel', example: '12000', aliases: ['salaire', 'salaire mensuel', 'monthlysalary', 'remuneration'] },
      { key: 'status', label: 'Statut', example: 'Actif', aliases: ['statut', 'status', 'etat'] },
      { key: 'gender', label: 'Genre', example: 'Femme', aliases: ['genre', 'sexe', 'gender'] },
      { key: 'address', label: 'Adresse', example: 'Rabat', aliases: ['adresse', 'address'] },
      { key: 'notes', label: 'Notes', example: '', aliases: ['notes', 'remarques'] },
    ],
  },
  {
    key: 'payments',
    label: 'Paiement',
    pluralLabel: 'Paiements clients',
    description: 'Encaissements rattachés aux clients existants (par entreprise, code ou e-mail).',
    permission: 'manage_payments',
    supportsUpdate: false,
    duplicateKeyLabel: 'Client + Date + Montant',
    fields: [
      { key: 'clientRef', label: 'Client (nom, code ou e-mail)', required: true, example: 'Atlas Digital SARL', aliases: ['client', 'entreprise', 'societe', 'clientid', 'email client', 'code client'] },
      { key: 'amount', label: 'Montant', required: true, example: '12500', aliases: ['montant', 'amount', 'somme', 'prix', 'versement'] },
      { key: 'paymentDate', label: 'Date paiement (AAAA-MM-JJ)', required: true, example: '2025-02-10', aliases: ['date', 'date paiement', 'paymentdate', 'date reglement'] },
      { key: 'paymentMethod', label: 'Mode de paiement', example: 'Virement bancaire', aliases: ['mode', 'mode paiement', 'paymentmethod', 'methode'] },
      { key: 'status', label: 'Statut', example: 'Payé', aliases: ['statut', 'status', 'etat'] },
      { key: 'invoiceRef', label: 'N° Facture (optionnel)', example: 'FAC-2025-001', aliases: ['facture', 'n facture', 'numero facture', 'invoicecode', 'invoice'] },
      { key: 'notes', label: 'Notes / Référence bancaire', example: 'Virement ref #4821', aliases: ['notes', 'reference', 'ref', 'commentaire', 'observations'] },
    ],
  },
  {
    key: 'expenses',
    label: 'Dépense',
    pluralLabel: 'Dépenses',
    description: 'Charges d’exploitation, abonnements SaaS, fournisseurs et salaires.',
    permission: 'manage_finances',
    supportsUpdate: false,
    duplicateKeyLabel: 'Libellé + Date + Montant',
    fields: [
      { key: 'title', label: 'Libellé', required: true, example: 'Abonnement Adobe Creative Cloud', aliases: ['libelle', 'titre', 'title', 'designation', 'depense'] },
      { key: 'category', label: 'Catégorie', example: 'Logiciels & SaaS', aliases: ['categorie', 'category', 'type'] },
      { key: 'amount', label: 'Montant', required: true, example: '1800', aliases: ['montant', 'amount', 'prix', 'cout', 'total'] },
      { key: 'expenseDate', label: 'Date (AAAA-MM-JJ)', required: true, example: '2025-02-01', aliases: ['date', 'date depense', 'expensedate'] },
      { key: 'paymentMethod', label: 'Mode de paiement', example: 'Carte bancaire', aliases: ['mode', 'mode paiement', 'paymentmethod'] },
      { key: 'status', label: 'Statut', example: 'Payée', aliases: ['statut', 'status', 'etat'] },
      { key: 'recurrence', label: 'Récurrence', example: 'Mensuelle', aliases: ['recurrence', 'frequence', 'periodicite'] },
      { key: 'vendor', label: 'Fournisseur', example: 'Adobe Systems', aliases: ['fournisseur', 'vendor', 'beneficiaire', 'prestataire'] },
      { key: 'notes', label: 'Notes', example: 'Facture mensuelle', aliases: ['notes', 'remarques', 'commentaire'] },
    ],
  },
  {
    key: 'revenues',
    label: 'Revenu',
    pluralLabel: 'Revenus divers',
    description: 'Prestations ponctuelles, commissions, formations et autres rentrées.',
    permission: 'manage_finances',
    supportsUpdate: false,
    duplicateKeyLabel: 'Libellé + Date + Montant',
    fields: [
      { key: 'title', label: 'Libellé', required: true, example: 'Atelier LinkedIn B2B', aliases: ['libelle', 'titre', 'title', 'designation', 'revenu'] },
      { key: 'category', label: 'Catégorie', example: 'Formation & Coaching', aliases: ['categorie', 'category', 'type'] },
      { key: 'amount', label: 'Montant', required: true, example: '6500', aliases: ['montant', 'amount', 'total', 'recette'] },
      { key: 'revenueDate', label: 'Date (AAAA-MM-JJ)', required: true, example: '2025-02-14', aliases: ['date', 'date revenu', 'revenuedate'] },
      { key: 'paymentMethod', label: 'Mode d’encaissement', example: 'Virement bancaire', aliases: ['mode', 'mode paiement', 'paymentmethod'] },
      { key: 'status', label: 'Statut', example: 'Encaissé', aliases: ['statut', 'status', 'etat'] },
      { key: 'source', label: 'Source / Client', example: 'Partenaire Médias', aliases: ['source', 'origine', 'client', 'partenaire'] },
      { key: 'notes', label: 'Notes', example: '', aliases: ['notes', 'remarques', 'commentaire'] },
    ],
  },
  {
    key: 'events',
    label: 'Événement',
    pluralLabel: 'Calendrier',
    description: 'Rendez-vous clients, réunions internes et échéances projets.',
    permission: 'manage_events',
    supportsUpdate: false,
    duplicateKeyLabel: 'Titre + Date',
    fields: [
      { key: 'title', label: 'Titre', required: true, example: 'Comité éditorial Q1', aliases: ['titre', 'title', 'evenement', 'objet', 'nom'] },
      { key: 'type', label: 'Type', example: 'Réunion', aliases: ['type', 'categorie'] },
      { key: 'status', label: 'Statut', example: 'Planifié', aliases: ['statut', 'status', 'etat'] },
      { key: 'date', label: 'Date (AAAA-MM-JJ)', required: true, example: '2025-03-04', aliases: ['date', 'jour'] },
      { key: 'startTime', label: 'Heure début (HH:MM)', example: '10:00', aliases: ['debut', 'heure debut', 'starttime'] },
      { key: 'endTime', label: 'Heure fin (HH:MM)', example: '11:30', aliases: ['fin', 'heure fin', 'endtime'] },
      { key: 'location', label: 'Lieu / Lien visio', example: 'Google Meet', aliases: ['lieu', 'location', 'salle', 'lien'] },
      { key: 'clientRef', label: 'Client (optionnel)', example: 'Atlas Digital SARL', aliases: ['client', 'entreprise'] },
      { key: 'description', label: 'Description', example: 'Validation du planning mensuel', aliases: ['description', 'notes', 'details'] },
    ],
  },
  {
    key: 'packs',
    label: 'Pack',
    pluralLabel: 'Nos Packs',
    description: 'Catalogue d’offres, codes, catégories et tarifs.',
    permission: 'manage_packs',
    supportsUpdate: true,
    duplicateKeyLabel: 'Code pack',
    fields: [
      { key: 'code', label: 'Code', required: true, example: 'PACK-PRO-05', aliases: ['code', 'reference', 'ref', 'id'] },
      { key: 'title', label: 'Titre', required: true, example: 'Pack Croissance 360°', aliases: ['titre', 'title', 'nom', 'offre'] },
      { key: 'subtitle', label: 'Sous-titre', example: 'Acquisition & contenu premium', aliases: ['sous-titre', 'subtitle', 'resume'] },
      { key: 'category', label: 'Catégorie (SOCIAL/WEB/SEO/SEA/OTHER)', example: 'SOCIAL', aliases: ['categorie', 'category', 'type'] },
      { key: 'description', label: 'Description', example: 'Accompagnement complet mensuel', aliases: ['description', 'details'] },
      { key: 'features', label: 'Prestations (séparées par |)', example: 'Audit|Stratégie|Reporting mensuel', aliases: ['prestations', 'features', 'inclus', 'options'] },
      { key: 'price', label: 'Tarif', example: '15000', aliases: ['prix', 'price', 'tarif', 'montant'] },
      { key: 'billingCycle', label: 'Périodicité', example: 'Mensuel', aliases: ['periodicite', 'cycle', 'billingcycle', 'frequence'] },
      { key: 'duration', label: 'Durée', example: '3 mois min.', aliases: ['duree', 'duration'] },
    ],
  },
  {
    key: 'projects',
    label: 'Projet',
    pluralLabel: 'Projets',
    description: 'Projets rattachés aux clients existants avec dates et budgets.',
    permission: 'manage_projects',
    supportsUpdate: false,
    duplicateKeyLabel: 'Titre + Client',
    fields: [
      { key: 'title', label: 'Titre du projet', required: true, example: 'Refonte site vitrine', aliases: ['titre', 'title', 'projet', 'nom'] },
      { key: 'clientRef', label: 'Client (nom, code ou e-mail)', required: true, example: 'Atlas Digital SARL', aliases: ['client', 'entreprise', 'societe', 'email client', 'code client'] },
      { key: 'packRef', label: 'Pack (optionnel)', example: 'PACK-WEB-01', aliases: ['pack', 'offre', 'code pack'] },
      { key: 'status', label: 'Statut', example: 'En cours', aliases: ['statut', 'status', 'etat'] },
      { key: 'startDate', label: 'Date début (AAAA-MM-JJ)', example: '2025-02-01', aliases: ['debut', 'date debut', 'startdate'] },
      { key: 'dueDate', label: 'Échéance (AAAA-MM-JJ)', example: '2025-04-30', aliases: ['echeance', 'fin', 'date fin', 'duedate'] },
      { key: 'budget', label: 'Budget', example: '35000', aliases: ['budget', 'montant', 'prix'] },
      { key: 'description', label: 'Description', example: 'Site responsive bilingue FR/AR', aliases: ['description', 'notes', 'details'] },
    ],
  },
];

export const EXPORT_MODULE_SPECS: ExportModuleSpec[] = [
  { key: 'clients', label: 'Clients', description: 'Portefeuille, contacts, packs et contrats', count: (db) => db.clients.length },
  { key: 'employees', label: 'Personnel', description: 'Équipe, départements et contrats (salaires selon droits)', count: (db) => db.employees.length },
  { key: 'packs', label: 'Nos Packs', description: 'Catalogue des offres et tarifs', count: (db) => db.packs.length },
  { key: 'projects', label: 'Projets', description: 'Suivi opérationnel et budgets', count: (db) => db.projects.length },
  { key: 'quotes', label: 'Devis', description: 'Devis commerciaux et totaux TTC', count: (db) => db.quotes.length },
  { key: 'invoices', label: 'Facturation', description: 'Factures émises, TVA, encaissés et soldes', requiredPermission: 'view_financials', count: (db) => db.invoices.length },
  { key: 'payments', label: 'Paiements clients', description: 'Historique des règlements reçus', requiredPermission: 'view_financials', count: (db) => db.payments.length },
  { key: 'expenses', label: 'Dépenses', description: 'Charges d’exploitation et récurrences', requiredPermission: 'view_financials', count: (db) => db.expenses.length },
  { key: 'revenues', label: 'Revenus divers', description: 'Autres rentrées hors facturation', requiredPermission: 'view_financials', count: (db) => db.revenues.length },
  { key: 'events', label: 'Calendrier', description: 'Rendez-vous, réunions et échéances', count: (db) => db.events.length },
  { key: 'documents', label: 'Stockage / Documents', description: 'Répertoire des contrats et fichiers', count: (db) => db.documents.length },
  { key: 'users', label: 'Utilisateurs', description: 'Comptes multi-utilisateurs et rôles', requiredPermission: 'manage_users', count: (db) => db.users.length },
  { key: 'marketingContents', label: 'Studio IA', description: 'Publications, SEO et campagnes générées', count: (db) => (db.marketingContents || []).length },
];

export function getImportEntitySpec(key: ImportEntityKey): ImportEntitySpec {
  return IMPORT_ENTITY_SPECS.find((s) => s.key === key) || IMPORT_ENTITY_SPECS[0];
}

function normalizeHeader(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function formatCellValue(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  return String(raw).trim();
}

function sanitizeRecordKey(key: string, idx: number): string {
  const cleaned = String(key ?? '').trim() || `Colonne_${idx + 1}`;
  if (FORBIDDEN_KEYS.has(cleaned.toLowerCase())) {
    return `col_${cleaned}_${idx + 1}`;
  }
  return cleaned;
}

export async function parseSpreadsheetFile(
  file: File,
  requestedSheet?: string,
): Promise<ParsedSpreadsheet> {
  const lowerName = file.name.toLowerCase();
  const isAllowedExt =
    lowerName.endsWith('.xlsx') || lowerName.endsWith('.xls') || lowerName.endsWith('.csv');
  if (!isAllowedExt) {
    throw new Error('Format non pris en charge. Importez un fichier Excel (.xlsx, .xls) ou CSV (.csv).');
  }
  if (file.size === 0) {
    throw new Error('Le fichier sélectionné est vide.');
  }
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    throw new Error('La taille du fichier dépasse la limite autorisée de 10 Mo.');
  }

  let workbook: XLSX.WorkBook;
  if (lowerName.endsWith('.csv')) {
    const rawText = await file.text();
    const text = rawText.replace(/^\uFEFF/, '');
    const firstLine = text.split(/\r?\n/, 1)[0] || '';
    const semiCount = (firstLine.match(/;/g) || []).length;
    const commaCount = (firstLine.match(/,/g) || []).length;
    const fs = semiCount >= commaCount ? ';' : ',';
    workbook = XLSX.read(text, {
      type: 'string',
      raw: false,
      FS: fs,
      cellDates: true,
    });
  } else {
    const buffer = await file.arrayBuffer();
    workbook = XLSX.read(buffer, {
      type: 'array',
      raw: false,
      cellDates: true,
    });
  }

  if (!workbook.SheetNames.length) {
    throw new Error('Aucune feuille lisible n’a été trouvée dans ce fichier.');
  }

  const activeSheet =
    requestedSheet && workbook.SheetNames.includes(requestedSheet)
      ? requestedSheet
      : workbook.SheetNames[0];
  const sheet = workbook.Sheets[activeSheet];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
  });

  if (matrix.length === 0) {
    throw new Error('La feuille sélectionnée ne contient aucune donnée.');
  }

  const headerRow = (matrix[0] || []) as unknown[];
  const seen = new Map<string, number>();
  const headers: string[] = [];
  for (let i = 0; i < headerRow.length; i++) {
    let base = sanitizeRecordKey(formatCellValue(headerRow[i]), i);
    const count = (seen.get(base) || 0) + 1;
    seen.set(base, count);
    if (count > 1) base = `${base}_${count}`;
    headers.push(base);
  }

  if (headers.every((h) => h.startsWith('Colonne_'))) {
    throw new Error('La première ligne doit contenir les en-têtes de colonnes.');
  }

  const dataSlice = matrix.slice(1);
  const truncated = dataSlice.length > MAX_IMPORT_ROWS;
  const boundedSlice = dataSlice.slice(0, MAX_IMPORT_ROWS);

  const rows: Record<string, string>[] = [];
  for (const rawRow of boundedSlice) {
    const arr = Array.isArray(rawRow) ? rawRow : [];
    const obj: Record<string, string> = {};
    let hasValue = false;
    for (let c = 0; c < headers.length; c++) {
      const val = formatCellValue(arr[c]);
      if (val !== '') hasValue = true;
      if (!FORBIDDEN_KEYS.has(headers[c].toLowerCase())) {
        obj[headers[c]] = val;
      }
    }
    if (hasValue) rows.push(obj);
  }

  return {
    fileName: file.name,
    fileSize: file.size,
    sheetNames: workbook.SheetNames,
    activeSheet,
    headers,
    rows,
    totalRawRows: dataSlice.length,
    truncated,
  };
}

export function autoMapColumns(headers: string[], entityKey: ImportEntityKey): Record<string, string> {
  const spec = getImportEntitySpec(entityKey);
  const mapping: Record<string, string> = {};
  const usedHeaders = new Set<string>();
  const normalizedHeaders = headers.map((h) => ({ raw: h, norm: normalizeHeader(h) }));

  for (const field of spec.fields) {
    const targets = [normalizeHeader(field.label), normalizeHeader(field.key), ...field.aliases.map(normalizeHeader)];
    // Exact match first
    let matched = normalizedHeaders.find(
      (h) => !usedHeaders.has(h.raw) && targets.includes(h.norm),
    );
    // Partial match fallback
    if (!matched) {
      matched = normalizedHeaders.find(
        (h) =>
          !usedHeaders.has(h.raw) &&
          h.norm.length >= 3 &&
          targets.some((t) => t.length >= 3 && (h.norm.includes(t) || t.includes(h.norm))),
      );
    }
    if (matched) {
      mapping[field.key] = matched.raw;
      usedHeaders.add(matched.raw);
    } else {
      mapping[field.key] = '';
    }
  }
  return mapping;
}

function parseNumberValue(input: string): number | null {
  if (!input) return null;
  const cleaned = input
    .replace(/\u00A0/g, '')
    .replace(/\s+/g, '')
    .replace(/MAD|EUR|USD|XOF|DH|€|\$/gi, '')
    .replace(/,/g, '.')
    .replace(/[^0-9.\-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.') return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function parseDateValue(input: string): string | null {
  if (!input) return null;
  const trimmed = input.trim();
  // Already ISO YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const iso = trimmed.slice(0, 10);
    const d = new Date(`${iso}T12:00:00`);
    return Number.isNaN(d.getTime()) ? null : iso;
  }
  // French format DD/MM/YYYY or DD-MM-YYYY
  const frMatch = trimmed.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (frMatch) {
    const [, dd, mm, yyyy] = frMatch;
    const iso = `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
    const d = new Date(`${iso}T12:00:00`);
    return Number.isNaN(d.getTime()) ? null : iso;
  }
  // Excel numeric serial date
  if (/^\d{4,6}(\.\d+)?$/.test(trimmed)) {
    const serial = Number(trimmed);
    if (serial > 20000 && serial < 90000) {
      const epoch = new Date(Date.UTC(1899, 11, 30));
      epoch.setUTCDate(epoch.getUTCDate() + Math.floor(serial));
      return epoch.toISOString().slice(0, 10);
    }
  }
  const fallback = new Date(trimmed);
  if (!Number.isNaN(fallback.getTime())) {
    return fallback.toISOString().slice(0, 10);
  }
  return null;
}

function matchEnumValue<T extends string>(raw: string, allowed: readonly T[], fallback: T): T {
  if (!raw) return fallback;
  const norm = normalizeHeader(raw);
  const found = allowed.find((val) => normalizeHeader(val) === norm);
  if (found) return found;
  const partial = allowed.find((val) => normalizeHeader(val).includes(norm) || norm.includes(normalizeHeader(val)));
  return partial || fallback;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

function pick(row: Record<string, string>, mapping: Record<string, string>, key: string): string {
  const header = mapping[key];
  if (!header || FORBIDDEN_KEYS.has(header.toLowerCase())) return '';
  return (row[header] ?? '').trim();
}

function findClient(db: AppDatabase, ref: string): Client | undefined {
  if (!ref) return undefined;
  const norm = ref.trim().toLowerCase();
  return db.clients.find(
    (c) =>
      c.id === ref ||
      c.clientCode.toLowerCase() === norm ||
      c.email.toLowerCase() === norm ||
      c.companyName.toLowerCase() === norm ||
      `${c.firstName} ${c.lastName}`.toLowerCase() === norm,
  );
}

function findPack(db: AppDatabase, ref: string): Pack | undefined {
  if (!ref) return undefined;
  const norm = ref.trim().toLowerCase();
  return db.packs.find(
    (p) =>
      p.id === ref ||
      p.code.toLowerCase() === norm ||
      p.title.toLowerCase() === norm ||
      p.subtitle.toLowerCase() === norm,
  );
}

export function validateImportRows(
  entity: ImportEntityKey,
  rows: Record<string, string>[],
  mapping: Record<string, string>,
  db: AppDatabase,
  duplicatePolicy: DuplicatePolicy,
): ValidatedImportRow[] {
  const todayIso = new Date().toISOString().slice(0, 10);
  const seenKeys = new Set<string>();

  return rows.map((raw, idx) => {
    const rowIndex = idx + 2;
    const errors: string[] = [];
    const warnings: string[] = [];

    if (entity === 'clients') {
      const companyName = pick(raw, mapping, 'companyName');
      const firstName = pick(raw, mapping, 'firstName');
      const lastName = pick(raw, mapping, 'lastName');
      const email = pick(raw, mapping, 'email');
      const phone = pick(raw, mapping, 'phone');

      if (!companyName) errors.push('Entreprise manquante.');
      if (!firstName) errors.push('Prénom manquant.');
      if (!lastName) errors.push('Nom manquant.');
      if (!email || !isValidEmail(email)) errors.push('E-mail invalide ou manquant.');
      if (!phone || phone.length < 6) errors.push('Téléphone invalide (6 car. min.).');

      const amountRaw = pick(raw, mapping, 'contractAmount');
      const parsedAmount = amountRaw ? parseNumberValue(amountRaw) : 0;
      if (amountRaw && (parsedAmount === null || parsedAmount < 0)) {
        errors.push('Montant de contrat invalide.');
      }

      const startRaw = pick(raw, mapping, 'contractStartDate');
      const startDate = startRaw ? parseDateValue(startRaw) : todayIso;
      if (startRaw && !startDate) {
        warnings.push('Date de début non reconnue, date du jour appliquée.');
      }
      const endRaw = pick(raw, mapping, 'contractEndDate');
      const endDate = endRaw ? parseDateValue(endRaw) || '' : '';

      const packRef = pick(raw, mapping, 'packRef');
      const pack = findPack(db, packRef);
      if (packRef && !pack) {
        warnings.push(`Pack « ${packRef} » non trouvé (ignoré).`);
      }

      const normalizedEmail = email.toLowerCase();
      const existing = normalizedEmail
        ? db.clients.find((c) => c.email.toLowerCase() === normalizedEmail)
        : undefined;
      const inFileDup = normalizedEmail ? seenKeys.has(normalizedEmail) : false;
      if (normalizedEmail) seenKeys.add(normalizedEmail);

      if (errors.length > 0) {
        return {
          rowIndex,
          status: 'error',
          raw,
          data: null,
          summary: companyName || email || `Ligne ${rowIndex}`,
          errors,
          warnings,
        };
      }

      const payload: Omit<Client, 'id' | 'clientCode' | 'createdAt' | 'updatedAt'> = {
        companyName: companyName.slice(0, 140),
        firstName: firstName.slice(0, 80),
        lastName: lastName.slice(0, 80),
        email: email.slice(0, 160),
        phone: phone.slice(0, 40),
        industry: (pick(raw, mapping, 'industry') || 'Autre').slice(0, 100),
        city: (pick(raw, mapping, 'city') || 'Casablanca').slice(0, 80),
        country: (pick(raw, mapping, 'country') || 'Maroc').slice(0, 80),
        address: pick(raw, mapping, 'address').slice(0, 220),
        logoUrl: '',
        packId: pack?.id ?? null,
        contractStartDate: startDate || todayIso,
        contractEndDate: endDate,
        contractAmount: parsedAmount ?? 0,
        paymentMethod: matchEnumValue(pick(raw, mapping, 'paymentMethod'), PAYMENT_METHODS, 'Virement bancaire'),
        paymentStatus: matchEnumValue(pick(raw, mapping, 'paymentStatus'), PAYMENT_STATUSES, 'En attente'),
        status: matchEnumValue(pick(raw, mapping, 'status'), CLIENT_STATUSES, 'Actif'),
        notes: pick(raw, mapping, 'notes').slice(0, 1000),
      };

      if (inFileDup) {
        return {
          rowIndex,
          status: 'duplicate',
          raw,
          data: payload,
          summary: `${companyName} (${email})`,
          errors: [],
          warnings: [...warnings, 'Doublon détecté dans le fichier importé.'],
        };
      }
      if (existing) {
        return {
          rowIndex,
          status: duplicatePolicy === 'update' ? 'update' : 'duplicate',
          raw,
          data: payload,
          existingId: existing.id,
          summary: `${companyName} (${email})`,
          errors: [],
          warnings: [
            ...warnings,
            duplicatePolicy === 'update'
              ? `Mettra à jour la fiche ${existing.clientCode}.`
              : `Déjà présent (${existing.clientCode}).`,
          ],
        };
      }

      return {
        rowIndex,
        status: 'valid',
        raw,
        data: payload,
        summary: `${companyName} — ${firstName} ${lastName}`,
        errors: [],
        warnings,
      };
    }

    if (entity === 'employees') {
      const firstName = pick(raw, mapping, 'firstName');
      const lastName = pick(raw, mapping, 'lastName');
      const email = pick(raw, mapping, 'email');
      const phone = pick(raw, mapping, 'phone');
      const position = pick(raw, mapping, 'position');

      if (!firstName) errors.push('Prénom manquant.');
      if (!lastName) errors.push('Nom manquant.');
      if (!email || !isValidEmail(email)) errors.push('E-mail invalide ou manquant.');
      if (!phone || phone.length < 6) errors.push('Téléphone invalide (6 car. min.).');
      if (!position) errors.push('Poste manquant.');

      const salaryRaw = pick(raw, mapping, 'monthlySalary');
      const salary = salaryRaw ? parseNumberValue(salaryRaw) : 0;
      if (salaryRaw && (salary === null || salary < 0)) {
        errors.push('Salaire invalide.');
      }

      const hireRaw = pick(raw, mapping, 'hireDate');
      const hireDate = hireRaw ? parseDateValue(hireRaw) : todayIso;
      if (hireRaw && !hireDate) {
        warnings.push('Date de recrutement non reconnue, date du jour appliquée.');
      }

      const normalizedEmail = email.toLowerCase();
      const existing = normalizedEmail
        ? db.employees.find((e) => e.email.toLowerCase() === normalizedEmail)
        : undefined;
      const inFileDup = normalizedEmail ? seenKeys.has(normalizedEmail) : false;
      if (normalizedEmail) seenKeys.add(normalizedEmail);

      if (errors.length > 0) {
        return {
          rowIndex,
          status: 'error',
          raw,
          data: null,
          summary: `${firstName} ${lastName}`.trim() || email || `Ligne ${rowIndex}`,
          errors,
          warnings,
        };
      }

      const payload: Omit<Employee, 'id' | 'employeeCode' | 'createdAt' | 'updatedAt'> = {
        firstName: firstName.slice(0, 80),
        lastName: lastName.slice(0, 80),
        email: email.slice(0, 160),
        phone: phone.slice(0, 40),
        position: position.slice(0, 100),
        department: (pick(raw, mapping, 'department') || 'Direction').slice(0, 80),
        contractType: matchEnumValue(pick(raw, mapping, 'contractType'), CONTRACT_TYPES, 'CDI'),
        hireDate: hireDate || todayIso,
        monthlySalary: salary ?? 0,
        status: matchEnumValue(pick(raw, mapping, 'status'), EMPLOYEE_STATUSES, 'Actif'),
        gender: matchEnumValue(pick(raw, mapping, 'gender'), ['Homme', 'Femme', 'Autre'] as const, 'Homme'),
        birthDate: '',
        address: pick(raw, mapping, 'address').slice(0, 200),
        notes: pick(raw, mapping, 'notes').slice(0, 1000),
        avatarUrl: '',
      };

      if (inFileDup) {
        return {
          rowIndex,
          status: 'duplicate',
          raw,
          data: payload,
          summary: `${firstName} ${lastName} (${email})`,
          errors: [],
          warnings: [...warnings, 'Doublon détecté dans le fichier importé.'],
        };
      }
      if (existing) {
        return {
          rowIndex,
          status: duplicatePolicy === 'update' ? 'update' : 'duplicate',
          raw,
          data: payload,
          existingId: existing.id,
          summary: `${firstName} ${lastName} (${email})`,
          errors: [],
          warnings: [
            ...warnings,
            duplicatePolicy === 'update'
              ? `Mettra à jour la fiche ${existing.employeeCode}.`
              : `Déjà présent (${existing.employeeCode}).`,
          ],
        };
      }

      return {
        rowIndex,
        status: 'valid',
        raw,
        data: payload,
        summary: `${firstName} ${lastName} — ${position}`,
        errors: [],
        warnings,
      };
    }

    if (entity === 'payments') {
      const clientRef = pick(raw, mapping, 'clientRef');
      const client = findClient(db, clientRef);
      if (!client) errors.push(`Client introuvable (« ${clientRef || 'vide'} »).`);

      const amountRaw = pick(raw, mapping, 'amount');
      const amount = parseNumberValue(amountRaw);
      if (amount === null || amount <= 0) errors.push('Montant positif requis.');

      const dateRaw = pick(raw, mapping, 'paymentDate');
      const paymentDate = parseDateValue(dateRaw);
      if (!paymentDate) errors.push('Date de paiement invalide ou manquante.');

      const invoiceRef = pick(raw, mapping, 'invoiceRef');
      const invoice = invoiceRef
        ? db.invoices.find((i) => i.invoiceCode.toLowerCase() === invoiceRef.toLowerCase())
        : undefined;
      if (invoiceRef && !invoice) {
        warnings.push(`Facture « ${invoiceRef} » introuvable (non liée).`);
      }

      if (errors.length > 0 || !client || amount === null || !paymentDate) {
        return {
          rowIndex,
          status: 'error',
          raw,
          data: null,
          summary: clientRef || `Ligne ${rowIndex}`,
          errors,
          warnings,
        };
      }

      const dupKey = `${client.id}|${paymentDate}|${amount}`;
      const existingDup = db.payments.some(
        (p) => p.clientId === client.id && p.paymentDate === paymentDate && Math.abs(p.amount - amount) < 0.01,
      );
      const inFileDup = seenKeys.has(dupKey);
      seenKeys.add(dupKey);

      const payload: Omit<Payment, 'id' | 'reference' | 'createdAt'> = {
        clientId: client.id,
        packId: client.packId,
        invoiceId: invoice?.id ?? null,
        amount,
        paymentDate,
        paymentMethod: matchEnumValue(pick(raw, mapping, 'paymentMethod'), PAYMENT_METHODS, 'Virement bancaire'),
        status: matchEnumValue(pick(raw, mapping, 'status'), PAYMENT_STATUSES, 'Payé'),
        notes: pick(raw, mapping, 'notes').slice(0, 600),
      };

      if (existingDup || inFileDup) {
        return {
          rowIndex,
          status: duplicatePolicy === 'create' ? 'valid' : 'duplicate',
          raw,
          data: payload,
          summary: `${client.companyName} — ${amount} (${paymentDate})`,
          errors: [],
          warnings: [
            ...warnings,
            inFileDup ? 'Doublon dans le fichier.' : 'Paiement identique déjà enregistré.',
          ],
        };
      }

      return {
        rowIndex,
        status: 'valid',
        raw,
        data: payload,
        summary: `${client.companyName} — ${amount} (${paymentDate})`,
        errors: [],
        warnings,
      };
    }

    if (entity === 'expenses') {
      const title = pick(raw, mapping, 'title');
      const amountRaw = pick(raw, mapping, 'amount');
      const amount = parseNumberValue(amountRaw);
      const dateRaw = pick(raw, mapping, 'expenseDate');
      const expenseDate = parseDateValue(dateRaw);

      if (!title) errors.push('Libellé manquant.');
      if (amount === null || amount <= 0) errors.push('Montant positif requis.');
      if (!expenseDate) errors.push('Date invalide ou manquante.');

      if (errors.length > 0 || amount === null || !expenseDate) {
        return {
          rowIndex,
          status: 'error',
          raw,
          data: null,
          summary: title || `Ligne ${rowIndex}`,
          errors,
          warnings,
        };
      }

      const dupKey = `${title.toLowerCase()}|${expenseDate}|${amount}`;
      const existingDup = db.expenses.some(
        (ex) =>
          ex.title.toLowerCase() === title.toLowerCase() &&
          ex.expenseDate === expenseDate &&
          Math.abs(ex.amount - amount) < 0.01,
      );
      const inFileDup = seenKeys.has(dupKey);
      seenKeys.add(dupKey);

      const payload: Omit<Expense, 'id' | 'reference' | 'createdAt' | 'updatedAt'> = {
        title: title.slice(0, 140),
        category: matchEnumValue(pick(raw, mapping, 'category'), EXPENSE_CATEGORIES, 'Autre'),
        amount,
        expenseDate,
        paymentMethod: matchEnumValue(pick(raw, mapping, 'paymentMethod'), PAYMENT_METHODS, 'Virement bancaire'),
        status: matchEnumValue(pick(raw, mapping, 'status'), EXPENSE_STATUSES, 'Payée'),
        recurrence: matchEnumValue(pick(raw, mapping, 'recurrence'), EXPENSE_RECURRENCES, 'Ponctuelle'),
        vendor: pick(raw, mapping, 'vendor').slice(0, 120),
        employeeId: null,
        notes: pick(raw, mapping, 'notes').slice(0, 600),
      };

      return {
        rowIndex,
        status: (existingDup || inFileDup) && duplicatePolicy !== 'create' ? 'duplicate' : 'valid',
        raw,
        data: payload,
        summary: `${title} — ${amount} (${expenseDate})`,
        errors: [],
        warnings:
          existingDup || inFileDup
            ? [...warnings, inFileDup ? 'Doublon dans le fichier.' : 'Dépense identique déjà présente.']
            : warnings,
      };
    }

    if (entity === 'revenues') {
      const title = pick(raw, mapping, 'title');
      const amountRaw = pick(raw, mapping, 'amount');
      const amount = parseNumberValue(amountRaw);
      const dateRaw = pick(raw, mapping, 'revenueDate');
      const revenueDate = parseDateValue(dateRaw);

      if (!title) errors.push('Libellé manquant.');
      if (amount === null || amount <= 0) errors.push('Montant positif requis.');
      if (!revenueDate) errors.push('Date invalide ou manquante.');

      if (errors.length > 0 || amount === null || !revenueDate) {
        return {
          rowIndex,
          status: 'error',
          raw,
          data: null,
          summary: title || `Ligne ${rowIndex}`,
          errors,
          warnings,
        };
      }

      const dupKey = `${title.toLowerCase()}|${revenueDate}|${amount}`;
      const existingDup = db.revenues.some(
        (r) =>
          r.title.toLowerCase() === title.toLowerCase() &&
          r.revenueDate === revenueDate &&
          Math.abs(r.amount - amount) < 0.01,
      );
      const inFileDup = seenKeys.has(dupKey);
      seenKeys.add(dupKey);

      const payload: Omit<RevenueEntry, 'id' | 'reference' | 'createdAt' | 'updatedAt'> = {
        title: title.slice(0, 140),
        category: matchEnumValue(pick(raw, mapping, 'category'), REVENUE_CATEGORIES, 'Autre revenu'),
        amount,
        revenueDate,
        paymentMethod: matchEnumValue(pick(raw, mapping, 'paymentMethod'), PAYMENT_METHODS, 'Virement bancaire'),
        status: matchEnumValue(pick(raw, mapping, 'status'), REVENUE_STATUSES, 'Encaissé'),
        source: pick(raw, mapping, 'source').slice(0, 120),
        notes: pick(raw, mapping, 'notes').slice(0, 600),
      };

      return {
        rowIndex,
        status: (existingDup || inFileDup) && duplicatePolicy !== 'create' ? 'duplicate' : 'valid',
        raw,
        data: payload,
        summary: `${title} — ${amount} (${revenueDate})`,
        errors: [],
        warnings:
          existingDup || inFileDup
            ? [...warnings, inFileDup ? 'Doublon dans le fichier.' : 'Revenu identique déjà présent.']
            : warnings,
      };
    }

    if (entity === 'events') {
      const title = pick(raw, mapping, 'title');
      const dateRaw = pick(raw, mapping, 'date');
      const date = parseDateValue(dateRaw);
      if (!title) errors.push('Titre manquant.');
      if (!date) errors.push('Date invalide ou manquante.');

      const clientRef = pick(raw, mapping, 'clientRef');
      const client = findClient(db, clientRef);
      if (clientRef && !client) {
        warnings.push(`Client « ${clientRef} » non trouvé (non lié).`);
      }

      if (errors.length > 0 || !date) {
        return {
          rowIndex,
          status: 'error',
          raw,
          data: null,
          summary: title || `Ligne ${rowIndex}`,
          errors,
          warnings,
        };
      }

      const startTime = /^\d{1,2}:\d{2}/.test(pick(raw, mapping, 'startTime'))
        ? pick(raw, mapping, 'startTime').slice(0, 5)
        : '09:00';
      const endTime = /^\d{1,2}:\d{2}/.test(pick(raw, mapping, 'endTime'))
        ? pick(raw, mapping, 'endTime').slice(0, 5)
        : '10:00';

      const dupKey = `${title.toLowerCase()}|${date}`;
      const existingDup = db.events.some(
        (ev) => ev.title.toLowerCase() === title.toLowerCase() && ev.date === date,
      );
      const inFileDup = seenKeys.has(dupKey);
      seenKeys.add(dupKey);

      const payload: Omit<CalendarEvent, 'id' | 'eventCode' | 'createdAt' | 'updatedAt'> = {
        title: title.slice(0, 140),
        type: matchEnumValue(pick(raw, mapping, 'type'), EVENT_TYPES, 'Réunion'),
        status: matchEnumValue(pick(raw, mapping, 'status'), EVENT_STATUSES, 'Planifié'),
        date,
        startTime,
        endTime: endTime >= startTime ? endTime : startTime,
        allDay: false,
        location: pick(raw, mapping, 'location').slice(0, 160),
        clientId: client?.id ?? null,
        employeeId: null,
        projectId: null,
        description: pick(raw, mapping, 'description').slice(0, 800),
      };

      return {
        rowIndex,
        status: (existingDup || inFileDup) && duplicatePolicy !== 'create' ? 'duplicate' : 'valid',
        raw,
        data: payload,
        summary: `${title} (${date})`,
        errors: [],
        warnings:
          existingDup || inFileDup
            ? [...warnings, inFileDup ? 'Doublon dans le fichier.' : 'Événement déjà planifié.']
            : warnings,
      };
    }

    if (entity === 'packs') {
      const code = pick(raw, mapping, 'code');
      const title = pick(raw, mapping, 'title');
      if (!code) errors.push('Code pack manquant.');
      if (!title) errors.push('Titre du pack manquant.');

      const priceRaw = pick(raw, mapping, 'price');
      const price = priceRaw ? parseNumberValue(priceRaw) : null;
      if (priceRaw && (price === null || price < 0)) errors.push('Tarif invalide.');

      if (errors.length > 0) {
        return {
          rowIndex,
          status: 'error',
          raw,
          data: null,
          summary: code || title || `Ligne ${rowIndex}`,
          errors,
          warnings,
        };
      }

      const existing = db.packs.find((p) => p.code.toLowerCase() === code.toLowerCase());
      const inFileDup = seenKeys.has(code.toLowerCase());
      seenKeys.add(code.toLowerCase());

      const featuresRaw = pick(raw, mapping, 'features');
      const features = featuresRaw
        ? featuresRaw.split(/[|;\n]/).map((f) => f.trim()).filter(Boolean)
        : ['Prestation personnalisée'];

      const catAllowed: readonly PackCategory[] = ['SOCIAL', 'WEB', 'SEO', 'SEA', 'OTHER'];
      const payload: Omit<Pack, 'id' | 'createdAt' | 'updatedAt' | 'sortOrder'> = {
        code: code.toUpperCase().slice(0, 32),
        title: title.slice(0, 120),
        subtitle: (pick(raw, mapping, 'subtitle') || title).slice(0, 160),
        category: matchEnumValue(pick(raw, mapping, 'category'), catAllowed, 'OTHER'),
        description: (pick(raw, mapping, 'description') || title).slice(0, 800),
        features,
        price,
        billingCycle: (pick(raw, mapping, 'billingCycle') || 'Mensuel').slice(0, 40),
        duration: (pick(raw, mapping, 'duration') || 'Sur devis').slice(0, 60),
        imageUrl: '',
        isActive: true,
      };

      if (inFileDup) {
        return {
          rowIndex,
          status: 'duplicate',
          raw,
          data: payload,
          summary: `${payload.code} — ${payload.title}`,
          errors: [],
          warnings: ['Code pack dupliqué dans le fichier.'],
        };
      }
      if (existing) {
        return {
          rowIndex,
          status: duplicatePolicy === 'update' ? 'update' : 'duplicate',
          raw,
          data: payload,
          existingId: existing.id,
          summary: `${payload.code} — ${payload.title}`,
          errors: [],
          warnings: [
            duplicatePolicy === 'update'
              ? `Mettra à jour le pack ${existing.code}.`
              : `Code ${existing.code} déjà existant.`,
          ],
        };
      }

      return {
        rowIndex,
        status: 'valid',
        raw,
        data: payload,
        summary: `${payload.code} — ${payload.title}`,
        errors: [],
        warnings,
      };
    }

    // projects
    const title = pick(raw, mapping, 'title');
    const clientRef = pick(raw, mapping, 'clientRef');
    const client = findClient(db, clientRef);
    if (!title) errors.push('Titre du projet manquant.');
    if (!client) errors.push(`Client introuvable (« ${clientRef || 'vide'} »).`);

    const budgetRaw = pick(raw, mapping, 'budget');
    const budget = budgetRaw ? parseNumberValue(budgetRaw) : 0;
    if (budgetRaw && (budget === null || budget < 0)) errors.push('Budget invalide.');

    const startRaw = pick(raw, mapping, 'startDate');
    const startDate = startRaw ? parseDateValue(startRaw) : todayIso;
    const dueRaw = pick(raw, mapping, 'dueDate');
    const dueDate = dueRaw ? parseDateValue(dueRaw) || '' : '';

    const packRef = pick(raw, mapping, 'packRef');
    const pack = findPack(db, packRef);
    if (packRef && !pack) warnings.push(`Pack « ${packRef} » non trouvé (ignoré).`);

    if (errors.length > 0 || !client) {
      return {
        rowIndex,
        status: 'error',
        raw,
        data: null,
        summary: title || clientRef || `Ligne ${rowIndex}`,
        errors,
        warnings,
      };
    }

    const dupKey = `${title.toLowerCase()}|${client.id}`;
    const existingDup = db.projects.some(
      (p) => p.title.toLowerCase() === title.toLowerCase() && p.clientId === client.id,
    );
    const inFileDup = seenKeys.has(dupKey);
    seenKeys.add(dupKey);

    const payload: Omit<Project, 'id' | 'projectCode' | 'createdAt' | 'updatedAt'> = {
      title: title.slice(0, 140),
      clientId: client.id,
      packId: pack?.id ?? client.packId,
      assignedEmployeeId: null,
      status: matchEnumValue(pick(raw, mapping, 'status'), PROJECT_STATUSES, 'En cours'),
      startDate: startDate || todayIso,
      dueDate,
      budget: budget ?? 0,
      description: pick(raw, mapping, 'description').slice(0, 800),
    };

    return {
      rowIndex,
      status: (existingDup || inFileDup) && duplicatePolicy !== 'create' ? 'duplicate' : 'valid',
      raw,
      data: payload,
      summary: `${title} — ${client.companyName}`,
      errors: [],
      warnings:
        existingDup || inFileDup
          ? [...warnings, inFileDup ? 'Doublon dans le fichier.' : 'Projet déjà existant.']
          : warnings,
    };
  });
}

export function downloadImportTemplate(entity: ImportEntityKey, format: 'xlsx' | 'csv'): void {
  const spec = getImportEntitySpec(entity);
  const headers = spec.fields.map((f) => f.label);
  const exampleRow = spec.fields.map((f) => f.example);
  const baseName = `modele-import-${entity}`;
  if (format === 'csv') {
    exportToCSV(`${baseName}.csv`, headers, [exampleRow]);
  } else {
    exportToExcel(`${baseName}.xlsx`, spec.pluralLabel, headers, [exampleRow]);
  }
}

export function buildExportDataset(
  moduleKey: ExportModuleKey,
  db: AppDatabase,
  can: (permission: Permission) => boolean,
): ExcelSheetData & { pdfRows: (string | number)[][] } {
  const tz = db.settings.timezone;
  const cur = db.settings.currency;
  const showSalaries = can('view_salaries');

  switch (moduleKey) {
    case 'clients': {
      const headers = ['Code', 'Entreprise', 'Contact', 'E-mail', 'Téléphone', 'Ville', 'Pack', `Contrat (${cur})`, 'Statut', 'Paiement', 'Début'];
      const rows = db.clients.map((c) => {
        const pk = db.packs.find((p) => p.id === c.packId);
        return [
          c.clientCode,
          c.companyName,
          `${c.firstName} ${c.lastName}`,
          c.email,
          c.phone,
          c.city,
          pk?.code || '—',
          c.contractAmount,
          c.status,
          c.paymentStatus,
          c.contractStartDate,
        ];
      });
      return {
        name: 'Clients',
        headers,
        rows,
        pdfRows: rows.map((r) => [...r.slice(0, 10), formatDate(String(r[10]), tz)]),
      };
    }

    case 'employees': {
      const headers = showSalaries
        ? ['Code', 'Nom complet', 'Poste', 'Département', 'E-mail', 'Téléphone', 'Contrat', `Salaire (${cur})`, 'Embauche', 'Statut']
        : ['Code', 'Nom complet', 'Poste', 'Département', 'E-mail', 'Téléphone', 'Contrat', 'Embauche', 'Statut'];
      const rows = db.employees.map((e) => {
        const base: (string | number)[] = [
          e.employeeCode,
          `${e.firstName} ${e.lastName}`,
          e.position,
          e.department,
          e.email,
          e.phone,
          e.contractType,
        ];
        return showSalaries
          ? [...base, e.monthlySalary, e.hireDate, e.status]
          : [...base, e.hireDate, e.status];
      });
      return {
        name: 'Personnel',
        headers,
        rows,
        pdfRows: rows.map((r) => r.map((c, i) => (i === (showSalaries ? 8 : 7) ? formatDate(String(c), tz) : c))),
      };
    }

    case 'packs': {
      const headers = ['Code', 'Catégorie', 'Titre', 'Sous-titre', `Tarif (${cur})`, 'Périodicité', 'Durée', 'Actif'];
      const rows = db.packs.map((p) => [
        p.code,
        p.category,
        p.title,
        p.subtitle,
        p.price ?? 0,
        p.billingCycle,
        p.duration,
        p.isActive ? 'Oui' : 'Non',
      ]);
      return { name: 'Packs', headers, rows, pdfRows: rows };
    }

    case 'projects': {
      const headers = ['Code', 'Projet', 'Client', 'Pack', 'Responsable', 'Début', 'Échéance', `Budget (${cur})`, 'Statut'];
      const rows = db.projects.map((p) => {
        const cli = db.clients.find((c) => c.id === p.clientId);
        const pk = db.packs.find((k) => k.id === p.packId);
        const emp = db.employees.find((e) => e.id === p.assignedEmployeeId);
        return [
          p.projectCode,
          p.title,
          cli?.companyName || '—',
          pk?.code || '—',
          emp ? `${emp.firstName} ${emp.lastName}` : '—',
          p.startDate,
          p.dueDate || '—',
          p.budget,
          p.status,
        ];
      });
      return { name: 'Projets', headers, rows, pdfRows: rows };
    }

    case 'quotes': {
      const headers = ['N° Devis', 'Objet', 'Client', 'Émission', 'Validité', `Total HT (${cur})`, 'TVA %', `Total TTC (${cur})`, 'Statut'];
      const rows = db.quotes.map((q) => {
        const t = calculateQuoteTotals(q.items, q.globalDiscountPercent, q.taxRate);
        return [
          q.quoteCode,
          q.title,
          q.clientCompany || q.clientName,
          q.issueDate,
          q.validUntil,
          Math.round(t.netHT),
          q.taxRate,
          Math.round(t.totalTTC),
          q.status,
        ];
      });
      return { name: 'Devis', headers, rows, pdfRows: rows };
    }

    case 'invoices': {
      const headers = ['N° Facture', 'Objet', 'Client', 'Émission', 'Échéance', `HT (${cur})`, `TTC (${cur})`, `Payé (${cur})`, `Reste (${cur})`, 'Statut'];
      const rows = db.invoices.map((inv) => {
        const t = calculateQuoteTotals(inv.items, inv.globalDiscountPercent, inv.taxRate);
        const paid = Math.min(t.totalTTC, Math.max(0, inv.amountPaid || 0));
        return [
          inv.invoiceCode,
          inv.title,
          inv.clientCompany || inv.clientName,
          inv.issueDate,
          inv.dueDate,
          Math.round(t.netHT),
          Math.round(t.totalTTC),
          Math.round(paid),
          Math.round(Math.max(0, t.totalTTC - paid)),
          inv.status,
        ];
      });
      return { name: 'Factures', headers, rows, pdfRows: rows };
    }

    case 'payments': {
      const headers = ['Référence', 'Date', 'Client', 'Facture', 'Mode', `Montant (${cur})`, 'Statut', 'Notes'];
      const rows = db.payments.map((p) => {
        const cli = db.clients.find((c) => c.id === p.clientId);
        const inv = db.invoices.find((i) => i.id === p.invoiceId);
        return [
          p.reference,
          p.paymentDate,
          cli?.companyName || '—',
          inv?.invoiceCode || '—',
          p.paymentMethod,
          p.amount,
          p.status,
          p.notes || '',
        ];
      });
      return { name: 'Paiements', headers, rows, pdfRows: rows };
    }

    case 'expenses': {
      const headers = ['Référence', 'Libellé', 'Catégorie', 'Fournisseur', 'Date', 'Récurrence', 'Mode', `Montant (${cur})`, 'Statut'];
      const rows = db.expenses.map((ex) => [
        ex.reference,
        ex.title,
        ex.category,
        ex.vendor || '—',
        ex.expenseDate,
        ex.recurrence,
        ex.paymentMethod,
        ex.amount,
        ex.status,
      ]);
      return { name: 'Dépenses', headers, rows, pdfRows: rows };
    }

    case 'revenues': {
      const headers = ['Référence', 'Libellé', 'Catégorie', 'Source', 'Date', 'Mode', `Montant (${cur})`, 'Statut'];
      const rows = db.revenues.map((r) => [
        r.reference,
        r.title,
        r.category,
        r.source || '—',
        r.revenueDate,
        r.paymentMethod,
        r.amount,
        r.status,
      ]);
      return { name: 'Revenus', headers, rows, pdfRows: rows };
    }

    case 'events': {
      const headers = ['Code', 'Titre', 'Type', 'Date', 'Début', 'Fin', 'Lieu', 'Client', 'Statut'];
      const rows = db.events.map((ev) => {
        const cli = db.clients.find((c) => c.id === ev.clientId);
        return [
          ev.eventCode,
          ev.title,
          ev.type,
          ev.date,
          ev.allDay ? 'Journée' : ev.startTime,
          ev.allDay ? '—' : ev.endTime,
          ev.location || '—',
          cli?.companyName || '—',
          ev.status,
        ];
      });
      return { name: 'Calendrier', headers, rows, pdfRows: rows };
    }

    case 'documents': {
      const headers = ['Code', 'Titre', 'Catégorie', 'Fichier', 'Taille (Ko)', 'Version', 'Client', 'Statut'];
      const rows = db.documents.map((d) => {
        const cli = db.clients.find((c) => c.id === d.clientId);
        return [
          d.documentCode,
          d.title,
          d.category,
          d.fileName || d.externalUrl || '—',
          Math.round((d.fileSize || 0) / 1024),
          `v${d.version}`,
          cli?.companyName || '—',
          d.status,
        ];
      });
      return { name: 'Stockage', headers, rows, pdfRows: rows };
    }

    case 'users': {
      const headers = ['Code', 'Nom complet', 'E-mail', 'Téléphone', 'Rôle', 'Département', 'Poste', 'Statut'];
      const rows = db.users.map((u) => [
        u.userCode,
        u.fullName,
        u.email,
        u.phone || '—',
        ROLE_LABELS[u.role],
        u.department || '—',
        u.jobTitle || '—',
        u.status,
      ]);
      return { name: 'Utilisateurs', headers, rows, pdfRows: rows };
    }

    case 'marketingContents': {
      const headers = ['Code', 'Type', 'Titre', 'Canal', 'Sujet', 'Langue', 'Client', 'Planifié', 'Statut'];
      const rows = (db.marketingContents || []).map((m) => {
        const cli = db.clients.find((c) => c.id === m.clientId);
        return [
          m.code,
          m.type === 'social' ? 'Social' : m.type === 'seo' ? 'SEO' : 'Ads',
          m.title,
          m.platformOrChannel,
          m.topic,
          m.language,
          cli?.companyName || '—',
          m.scheduledDate || '—',
          m.status,
        ];
      });
      return { name: 'Studio IA', headers, rows, pdfRows: rows };
    }
  }
}
