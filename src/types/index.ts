export type UserRole = 'admin' | 'manager' | 'employee';

export type NavRoute =
  | 'dashboard'
  | 'assistant'
  | 'studio'
  | 'calendar'
  | 'notifications'
  | 'quotes'
  | 'invoices'
  | 'payments'
  | 'finance'
  | 'documents'
  | 'employees'
  | 'clients'
  | 'packs'
  | 'reports'
  | 'dataExchange'
  | 'users'
  | 'settings';

export type PackCategory = 'SOCIAL' | 'WEB' | 'SEO' | 'SEA' | 'OTHER';

export type EmployeeStatus = 'Actif' | 'En congé' | 'Suspendu' | 'Départ';
export type ContractType = 'CDI' | 'CDD' | 'Freelance' | 'Stage' | 'Temps partiel';
export type Gender = 'Homme' | 'Femme' | 'Autre';

export type ClientStatus = 'Prospect' | 'Actif' | 'En attente' | 'Inactif';
export type PaymentStatus = 'Payé' | 'Partiel' | 'En attente' | 'Impayé';
export type PaymentMethod =
  | 'Virement bancaire'
  | 'Chèque'
  | 'Espèces'
  | 'Carte bancaire'
  | 'Paiement en ligne';

export type ProjectStatus = 'En attente' | 'En cours' | 'Terminé' | 'Annulé';

export type CurrencyCode = 'MAD' | 'EUR' | 'USD' | 'XOF';

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  role: UserRole;
  avatarUrl: string;
  phone: string;
  updatedAt: string;
}

export type UserStatus = 'Actif' | 'Suspendu' | 'Invité';

export interface AppUser {
  id: string;
  userCode: string; // USR-001
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  status: UserStatus;
  department: string;
  jobTitle: string;
  employeeId: string | null;
  avatarUrl: string;
  hasPassword: boolean;
  passwordHash?: string;
  passwordSalt?: string;
  lastActiveAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface Pack {
  id: string;
  code: string;
  category: PackCategory;
  title: string;
  subtitle: string;
  description: string;
  features: string[];
  price: number | null; // Customizable - no invented fixed price
  billingCycle: string;
  duration: string;
  imageUrl: string;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface Employee {
  id: string;
  employeeCode: string;
  avatarUrl: string;
  firstName: string;
  lastName: string;
  gender: Gender;
  birthDate: string;
  address: string;
  phone: string;
  email: string;
  position: string;
  department: string;
  hireDate: string;
  contractType: ContractType;
  monthlySalary: number;
  status: EmployeeStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface Client {
  id: string;
  clientCode: string;
  logoUrl: string;
  firstName: string;
  lastName: string;
  companyName: string;
  industry: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  country: string;
  packId: string | null;
  contractStartDate: string;
  contractEndDate: string;
  contractAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  status: ClientStatus;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  projectCode: string;
  title: string;
  clientId: string;
  packId: string | null;
  assignedEmployeeId: string | null;
  status: ProjectStatus;
  startDate: string;
  dueDate: string;
  budget: number;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export interface Payment {
  id: string;
  reference: string;
  clientId: string;
  packId: string | null;
  invoiceId?: string | null;
  amount: number;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  status: PaymentStatus;
  notes: string;
  createdAt: string;
}

export type EventType = 'Rendez-vous' | 'Réunion' | 'Échéance';
export type EventStatus = 'Planifié' | 'Confirmé' | 'Terminé' | 'Annulé';

export interface CalendarEvent {
  id: string;
  eventCode: string;
  title: string;
  type: EventType;
  status: EventStatus;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  allDay: boolean;
  location: string; // Lieu ou lien visio
  clientId: string | null;
  employeeId: string | null;
  projectId: string | null;
  description: string;
  createdAt: string;
  updatedAt: string;
}

export type QuoteStatus = 'Brouillon' | 'Envoyé' | 'Accepté' | 'Refusé' | 'Expiré';

export interface QuoteLineItem {
  id: string;
  description: string;
  details: string;
  quantity: number;
  unitPrice: number;
  discountPercent: number;
}

export interface Quote {
  id: string;
  quoteCode: string;
  title: string;
  clientId: string | null;
  clientName: string;
  clientCompany: string;
  clientEmail: string;
  clientPhone: string;
  clientAddress: string;
  issueDate: string; // YYYY-MM-DD
  validUntil: string; // YYYY-MM-DD
  status: QuoteStatus;
  items: QuoteLineItem[];
  globalDiscountPercent: number;
  taxRate: number; // % TVA (ex: 20)
  notes: string;
  terms: string;
  createdAt: string;
  updatedAt: string;
}

export type InvoiceStatus =
  | 'Brouillon'
  | 'Émise'
  | 'Payée'
  | 'Partiellement payée'
  | 'En retard'
  | 'Annulée';

export interface Invoice {
  id: string;
  invoiceCode: string; // Numérotation automatique FAC-YYYY-NNN
  title: string;
  quoteId: string | null;
  clientId: string | null;
  clientName: string;
  clientCompany: string;
  clientEmail: string;
  clientPhone: string;
  clientAddress: string;
  clientIce: string; // ICE / Identifiant fiscal optionnel
  issueDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  status: InvoiceStatus;
  items: QuoteLineItem[];
  globalDiscountPercent: number;
  taxRate: number;
  amountPaid: number;
  paymentMethod: PaymentMethod;
  notes: string;
  terms: string;
  createdAt: string;
  updatedAt: string;
}

export type ExpenseCategory =
  | 'Salaires & Charges'
  | 'Logiciels & SaaS'
  | 'Publicité & Marketing'
  | 'Loyer & Bureaux'
  | 'Matériel & Équipement'
  | 'Sous-traitance & Freelance'
  | 'Impôts & Taxes'
  | 'Déplacements & Repas'
  | 'Banque & Frais'
  | 'Autre';

export type ExpenseStatus = 'Payée' | 'À payer' | 'Annulée';
export type ExpenseRecurrence = 'Ponctuelle' | 'Mensuelle' | 'Trimestrielle' | 'Annuelle';

export interface Expense {
  id: string;
  reference: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  expenseDate: string; // YYYY-MM-DD
  paymentMethod: PaymentMethod;
  status: ExpenseStatus;
  recurrence: ExpenseRecurrence;
  vendor: string;
  employeeId: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type RevenueCategory =
  | 'Prestation ponctuelle'
  | 'Commission & Affiliation'
  | 'Formation & Coaching'
  | 'Subvention / Aide'
  | 'Autre revenu';

export type RevenueStatus = 'Encaissé' | 'En attente' | 'Annulé';

export interface RevenueEntry {
  id: string;
  reference: string;
  title: string;
  category: RevenueCategory;
  amount: number;
  revenueDate: string; // YYYY-MM-DD
  paymentMethod: PaymentMethod;
  status: RevenueStatus;
  source: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type DocumentCategory =
  | 'Contrats'
  | 'Devis'
  | 'Factures'
  | 'Fichiers clients'
  | 'Livrables'
  | 'Administratif';

export type DocumentStatus = 'Actif' | 'Brouillon' | 'Signé' | 'Archivé';
export type DocumentStorageKind = 'indexeddb' | 'external' | 'none';

export interface StoredDocument {
  id: string;
  documentCode: string; // DOC-YYYY-NNN
  title: string;
  category: DocumentCategory;
  status: DocumentStatus;
  clientId: string | null;
  projectId: string | null;
  quoteId: string | null;
  invoiceId: string | null;
  fileName: string;
  mimeType: string;
  fileSize: number; // octets
  storageKind: DocumentStorageKind;
  externalUrl: string;
  version: number;
  tags: string[];
  notes: string;
  uploadedBy: string;
  createdAt: string;
  updatedAt: string;
}

export type ActivityAction = 'CREATE' | 'UPDATE' | 'DELETE' | 'EXPORT' | 'SETTINGS';

export type NotificationCategory = 'new_client' | 'deadline' | 'task' | 'unpaid_invoice';
export type NotificationSeverity = 'critical' | 'warning' | 'info';

export type TaskPriority = 'Basse' | 'Normale' | 'Haute' | 'Urgente';
export type TaskStatus = 'À faire' | 'En cours' | 'Terminée';

export interface TaskItem {
  id: string;
  taskCode: string; // TSK-YYYY-NNN
  title: string;
  description: string;
  dueDate: string; // YYYY-MM-DD ou ''
  priority: TaskPriority;
  status: TaskStatus;
  clientId: string | null;
  assignedEmployeeId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationPreferences {
  newClients: boolean;
  deadlines: boolean;
  tasks: boolean;
  unpaidInvoices: boolean;
  upcomingDays: number; // Jours d'anticipation pour les échéances (ex: 7)
  newClientDays: number; // Fenêtre de mise en avant des nouveaux clients (ex: 7)
  browserAlerts: boolean;
}

export interface AppNotification {
  id: string; // Clé déterministe liée à l'entité et à sa date/état
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  message: string;
  date: string; // ISO ou YYYY-MM-DD
  targetRoute: NavRoute;
  targetEntityId?: string;
  actionLabel: string;
  amountLabel?: string;
  isRead: boolean;
}

export interface AiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  periodLabel?: string;
}

export interface AiExecutiveReport {
  healthScore: number;
  healthLabel: 'Critique' | 'À surveiller' | 'Stable' | 'Performant' | 'Excellent';
  executiveSummary: string;
  strengths: { title: string; detail: string; metric: string }[];
  risks: {
    title: string;
    severity: 'Faible' | 'Modérée' | 'Élevée';
    detail: string;
    impact: string;
  }[];
  recommendations: {
    priority: 'Haute' | 'Moyenne' | 'Basse';
    title: string;
    action: string;
    expectedImpact: string;
    ownerRole: string;
  }[];
  focusQuestions: string[];
  generatedAt: string;
  periodLabel: string;
  scope: 'full' | 'operational';
}

export type MarketingContentType = 'social' | 'seo' | 'ads';
export type MarketingContentStatus = 'Brouillon' | 'Validé' | 'Programmé' | 'Publié';

export interface SocialGeneratedContent {
  title: string;
  platform: string;
  hook: string;
  caption: string;
  hashtags: string[];
  cta: string;
  visualIdea: string;
  bestTimeToPost: string;
  variations: { label: string; hook: string; caption: string; cta: string }[];
}

export interface SeoGeneratedContent {
  metaTitle: string;
  metaDescription: string;
  urlSlug: string;
  h1: string;
  primaryKeyword: string;
  secondaryKeywords: string[];
  outline: { heading: string; keyPoints: string[] }[];
  articleBody: string;
  faq: { question: string; answer: string }[];
  internalLinkIdeas: string[];
}

export interface AdsGeneratedContent {
  campaignName: string;
  platform: string;
  objective: string;
  targetAudience: string;
  budgetSplitSuggestion: string;
  headlines: string[];
  descriptions: string[];
  primaryText: string;
  cta: string;
  keywords: string[];
  adVariations: { angle: string; headline: string; body: string; cta: string }[];
  kpisToTrack: string[];
  abTestIdeas: string[];
}

export interface MarketingContentItem {
  id: string;
  code: string; // MKT-YYYY-NNN
  type: MarketingContentType;
  status: MarketingContentStatus;
  title: string;
  platformOrChannel: string;
  topic: string;
  tone: string;
  language: 'Français' | 'Arabe' | 'Anglais';
  targetAudience: string;
  objective: string;
  clientId: string | null;
  packId: string | null;
  scheduledDate: string; // YYYY-MM-DD ou ''
  payload: SocialGeneratedContent | SeoGeneratedContent | AdsGeneratedContent;
  notes: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface ActivityLog {
  id: string;
  actorName: string;
  actionType: ActivityAction;
  entityType:
    | 'Personnel'
    | 'Client'
    | 'Pack'
    | 'Projet'
    | 'Paiement'
    | 'Événement'
    | 'Devis'
    | 'Facture'
    | 'Dépense'
    | 'Revenu'
    | 'Document'
    | 'Utilisateur'
    | 'Assistant IA'
    | 'Studio IA'
    | 'Rapport'
    | 'Import / Export'
    | 'Tâche'
    | 'Paramètres';
  entityLabel: string;
  message: string;
  createdAt: string;
  read: boolean;
}

export interface CompanySettings {
  companyName: string;
  logoUrl: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  description: string;
  currency: CurrencyCode;
  language: 'fr' | 'en';
  timezone: string;
  notificationsEnabled: boolean;
  compactTables: boolean;
  theme: 'light' | 'dark';
  updatedAt: string;
}

export interface AppDatabase {
  version: number;
  isDemoData: boolean;
  profile: UserProfile;
  settings: CompanySettings;
  packs: Pack[];
  employees: Employee[];
  clients: Client[];
  projects: Project[];
  payments: Payment[];
  events: CalendarEvent[];
  quotes: Quote[];
  invoices: Invoice[];
  expenses: Expense[];
  revenues: RevenueEntry[];
  documents: StoredDocument[];
  users: AppUser[];
  rolePermissions: Record<UserRole, Permission[]>;
  aiHistory: AiMessage[];
  aiLastReport: AiExecutiveReport | null;
  marketingContents: MarketingContentItem[];
  tasks: TaskItem[];
  notificationPrefs: NotificationPreferences;
  notificationReadIds: string[];
  notificationDismissedIds: string[];
  activityLogs: ActivityLog[];
}

export type DateFilterPreset = '7d' | '30d' | '3m' | '6m' | '12m' | 'custom';

export interface DateRangeFilter {
  preset: DateFilterPreset;
  startDate: string;
  endDate: string;
}

export type Permission =
  | 'manage_employees'
  | 'delete_employees'
  | 'manage_clients'
  | 'delete_clients'
  | 'manage_packs'
  | 'manage_projects'
  | 'manage_payments'
  | 'manage_events'
  | 'delete_events'
  | 'manage_quotes'
  | 'delete_quotes'
  | 'manage_invoices'
  | 'delete_invoices'
  | 'manage_finances'
  | 'delete_finances'
  | 'manage_documents'
  | 'delete_documents'
  | 'export_reports'
  | 'manage_users'
  | 'manage_settings'
  | 'view_salaries'
  | 'view_financials';

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Administrateur',
  manager: 'Manager',
  employee: 'Employé',
};

export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  admin: [
    'manage_employees',
    'delete_employees',
    'manage_clients',
    'delete_clients',
    'manage_packs',
    'manage_projects',
    'manage_payments',
    'manage_events',
    'delete_events',
    'manage_quotes',
    'delete_quotes',
    'manage_invoices',
    'delete_invoices',
    'manage_finances',
    'delete_finances',
    'manage_documents',
    'delete_documents',
    'export_reports',
    'manage_users',
    'manage_settings',
    'view_salaries',
    'view_financials',
  ],
  manager: [
    'manage_employees',
    'manage_clients',
    'manage_projects',
    'manage_payments',
    'manage_events',
    'delete_events',
    'manage_quotes',
    'delete_quotes',
    'manage_invoices',
    'delete_invoices',
    'manage_finances',
    'delete_finances',
    'manage_documents',
    'delete_documents',
    'export_reports',
    'view_financials',
  ],
  employee: ['manage_projects', 'manage_events', 'manage_documents'],
};

export const DEPARTMENTS = [
  'Direction',
  'Social Media',
  'Développement Web',
  'SEO & Contenu',
  'SEA & Acquisition',
  'Design UI/UX',
  'Commercial & CRM',
  'Administration',
] as const;

export const INDUSTRIES = [
  'E-commerce & Retail',
  'Immobilier',
  'Santé & Bien-être',
  'Tourisme & Hôtellerie',
  'Restauration',
  'Finance & Assurance',
  'Éducation & Formation',
  'Industrie & B2B',
  'Beauté & Cosmétiques',
  'Technologie & SaaS',
  'Autre',
] as const;

export const PAYMENT_METHODS: PaymentMethod[] = [
  'Virement bancaire',
  'Chèque',
  'Espèces',
  'Carte bancaire',
  'Paiement en ligne',
];

export const CLIENT_STATUSES: ClientStatus[] = ['Prospect', 'Actif', 'En attente', 'Inactif'];
export const EMPLOYEE_STATUSES: EmployeeStatus[] = ['Actif', 'En congé', 'Suspendu', 'Départ'];
export const PAYMENT_STATUSES: PaymentStatus[] = ['Payé', 'Partiel', 'En attente', 'Impayé'];
export const PROJECT_STATUSES: ProjectStatus[] = ['En attente', 'En cours', 'Terminé', 'Annulé'];
export const CONTRACT_TYPES: ContractType[] = ['CDI', 'CDD', 'Freelance', 'Stage', 'Temps partiel'];
export const EVENT_TYPES: EventType[] = ['Rendez-vous', 'Réunion', 'Échéance'];
export const EVENT_STATUSES: EventStatus[] = ['Planifié', 'Confirmé', 'Terminé', 'Annulé'];
export const QUOTE_STATUSES: QuoteStatus[] = ['Brouillon', 'Envoyé', 'Accepté', 'Refusé', 'Expiré'];
export const INVOICE_STATUSES: InvoiceStatus[] = [
  'Brouillon',
  'Émise',
  'Partiellement payée',
  'Payée',
  'En retard',
  'Annulée',
];
export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Salaires & Charges',
  'Logiciels & SaaS',
  'Publicité & Marketing',
  'Loyer & Bureaux',
  'Matériel & Équipement',
  'Sous-traitance & Freelance',
  'Impôts & Taxes',
  'Déplacements & Repas',
  'Banque & Frais',
  'Autre',
];
export const EXPENSE_STATUSES: ExpenseStatus[] = ['Payée', 'À payer', 'Annulée'];
export const EXPENSE_RECURRENCES: ExpenseRecurrence[] = [
  'Ponctuelle',
  'Mensuelle',
  'Trimestrielle',
  'Annuelle',
];
export const REVENUE_CATEGORIES: RevenueCategory[] = [
  'Prestation ponctuelle',
  'Commission & Affiliation',
  'Formation & Coaching',
  'Subvention / Aide',
  'Autre revenu',
];
export const REVENUE_STATUSES: RevenueStatus[] = ['Encaissé', 'En attente', 'Annulé'];
export const DOCUMENT_CATEGORIES: DocumentCategory[] = [
  'Contrats',
  'Devis',
  'Factures',
  'Fichiers clients',
  'Livrables',
  'Administratif',
];
export const DOCUMENT_STATUSES: DocumentStatus[] = ['Actif', 'Brouillon', 'Signé', 'Archivé'];
export const USER_STATUSES: UserStatus[] = ['Actif', 'Invité', 'Suspendu'];
