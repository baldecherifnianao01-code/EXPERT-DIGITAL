import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  buildSampleDatabase,
  createDefaultNotificationPrefs,
  createDefaultRolePermissions,
  createEmptyDatabase,
  createId,
  createPrimaryAdminUser,
  loadDatabase,
  saveDatabase,
} from '../services/dataStore.ts';
import { clearAllFileBlobs, deleteFileBlob } from '../services/fileStorage.ts';
import { isSupabaseConfigured } from '../services/supabaseClient.ts';
import { calculateQuoteTotals, generateNextInvoiceCode } from '../utils/formatters.ts';
import { buildLiveNotifications, sendBrowserNotification } from '../utils/notifications.ts';
import {
  ROLE_PERMISSIONS,
  type ActivityAction,
  type ActivityLog,
  type AiExecutiveReport,
  type AiMessage,
  type AppDatabase,
  type AppNotification,
  type AppUser,
  type CalendarEvent,
  type Client,
  type CompanySettings,
  type Employee,
  type Expense,
  type Invoice,
  type MarketingContentItem,
  type NavRoute,
  type NotificationPreferences,
  type Pack,
  type Payment,
  type PaymentMethod,
  type Permission,
  type Project,
  type Quote,
  type RevenueEntry,
  type StoredDocument,
  type TaskItem,
  type UserProfile,
  type UserRole,
} from '../types/index.ts';
import type { ImportEntityKey, ValidatedImportRow } from '../utils/dataExchange.ts';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface ActionResult<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
}

interface AppDataContextValue {
  db: AppDatabase;
  activeRoute: NavRoute;
  setActiveRoute: (route: NavRoute) => void;
  pendingPackForNewClient: string | null;
  setPendingPackForNewClient: (packId: string | null) => void;
  selectedClientIdFromSearch: string | null;
  setSelectedClientIdFromSearch: (id: string | null) => void;
  selectedEmployeeIdFromSearch: string | null;
  setSelectedEmployeeIdFromSearch: (id: string | null) => void;
  selectedEventIdFromSearch: string | null;
  setSelectedEventIdFromSearch: (id: string | null) => void;
  selectedQuoteIdFromSearch: string | null;
  setSelectedQuoteIdFromSearch: (id: string | null) => void;
  selectedInvoiceIdFromSearch: string | null;
  setSelectedInvoiceIdFromSearch: (id: string | null) => void;
  selectedPaymentIdFromSearch: string | null;
  setSelectedPaymentIdFromSearch: (id: string | null) => void;
  selectedDocumentIdFromSearch: string | null;
  setSelectedDocumentIdFromSearch: (id: string | null) => void;
  isSupabaseReady: boolean;

  can: (permission: Permission) => boolean;
  toasts: ToastItem[];
  pushToast: (type: ToastItem['type'], message: string) => void;
  dismissToast: (id: string) => void;

  // Employees CRUD
  addEmployee: (input: Omit<Employee, 'id' | 'employeeCode' | 'createdAt' | 'updatedAt'>) => ActionResult<Employee>;
  updateEmployee: (id: string, input: Partial<Employee>) => ActionResult<Employee>;
  deleteEmployee: (id: string) => ActionResult;

  // Clients CRUD
  addClient: (input: Omit<Client, 'id' | 'clientCode' | 'createdAt' | 'updatedAt'>) => ActionResult<Client>;
  updateClient: (id: string, input: Partial<Client>) => ActionResult<Client>;
  deleteClient: (id: string) => ActionResult;

  // Packs CRUD
  addPack: (input: Omit<Pack, 'id' | 'createdAt' | 'updatedAt' | 'sortOrder'>) => ActionResult<Pack>;
  updatePack: (id: string, input: Partial<Pack>) => ActionResult<Pack>;
  deletePack: (id: string) => ActionResult;

  // Projects CRUD
  addProject: (input: Omit<Project, 'id' | 'projectCode' | 'createdAt' | 'updatedAt'>) => ActionResult<Project>;
  updateProject: (id: string, input: Partial<Project>) => ActionResult<Project>;
  deleteProject: (id: string) => ActionResult;

  // Payments CRUD
  addPayment: (input: Omit<Payment, 'id' | 'reference' | 'createdAt'>) => ActionResult<Payment>;
  updatePayment: (id: string, input: Partial<Payment>) => ActionResult<Payment>;
  deletePayment: (id: string) => ActionResult;

  // Calendar Events CRUD
  addEvent: (input: Omit<CalendarEvent, 'id' | 'eventCode' | 'createdAt' | 'updatedAt'>) => ActionResult<CalendarEvent>;
  updateEvent: (id: string, input: Partial<CalendarEvent>) => ActionResult<CalendarEvent>;
  deleteEvent: (id: string) => ActionResult;

  // Quotes CRUD
  addQuote: (input: Omit<Quote, 'id' | 'quoteCode' | 'createdAt' | 'updatedAt'>) => ActionResult<Quote>;
  updateQuote: (id: string, input: Partial<Quote>) => ActionResult<Quote>;
  deleteQuote: (id: string) => ActionResult;
  duplicateQuote: (id: string) => ActionResult<Quote>;

  // Invoices CRUD & Operations
  addInvoice: (input: Omit<Invoice, 'id' | 'invoiceCode' | 'createdAt' | 'updatedAt'>) => ActionResult<Invoice>;
  updateInvoice: (id: string, input: Partial<Invoice>) => ActionResult<Invoice>;
  deleteInvoice: (id: string) => ActionResult;
  duplicateInvoice: (id: string) => ActionResult<Invoice>;
  convertQuoteToInvoice: (quoteId: string) => ActionResult<Invoice>;
  recordInvoicePayment: (
    invoiceId: string,
    amount: number,
    method: PaymentMethod,
    date: string,
    notes?: string,
  ) => ActionResult<Invoice>;

  // Finance CRUD (Expenses & Other Revenues)
  addExpense: (input: Omit<Expense, 'id' | 'reference' | 'createdAt' | 'updatedAt'>) => ActionResult<Expense>;
  updateExpense: (id: string, input: Partial<Expense>) => ActionResult<Expense>;
  deleteExpense: (id: string) => ActionResult;
  generateMonthlyPayrollExpense: (monthKey?: string) => ActionResult<Expense>;
  addRevenue: (input: Omit<RevenueEntry, 'id' | 'reference' | 'createdAt' | 'updatedAt'>) => ActionResult<RevenueEntry>;
  updateRevenue: (id: string, input: Partial<RevenueEntry>) => ActionResult<RevenueEntry>;
  deleteRevenue: (id: string) => ActionResult;

  // Documents / Storage CRUD
  addDocument: (
    input: Omit<StoredDocument, 'id' | 'documentCode' | 'createdAt' | 'updatedAt' | 'uploadedBy'>,
  ) => ActionResult<StoredDocument>;
  updateDocument: (id: string, input: Partial<StoredDocument>) => ActionResult<StoredDocument>;
  deleteDocument: (id: string) => ActionResult;

  // Multi-users & RBAC
  addUser: (
    input: Omit<AppUser, 'id' | 'userCode' | 'createdAt' | 'updatedAt' | 'lastActiveAt'>,
  ) => ActionResult<AppUser>;
  updateUser: (id: string, input: Partial<AppUser>) => ActionResult<AppUser>;
  deleteUser: (id: string) => ActionResult;
  switchActiveUser: (userId: string) => ActionResult<AppUser>;
  toggleRolePermission: (role: UserRole, permission: Permission) => ActionResult;
  resetRolePermissions: () => ActionResult;

  // AI Assistant state
  appendAiMessage: (message: Omit<AiMessage, 'id' | 'createdAt'>) => AiMessage;
  saveAiReport: (report: AiExecutiveReport) => void;
  clearAiHistory: () => void;

  // Marketing Content Studio CRUD
  addMarketingContent: (
    input: Omit<MarketingContentItem, 'id' | 'code' | 'createdAt' | 'updatedAt' | 'createdBy'>,
  ) => ActionResult<MarketingContentItem>;
  updateMarketingContent: (
    id: string,
    input: Partial<MarketingContentItem>,
  ) => ActionResult<MarketingContentItem>;
  deleteMarketingContent: (id: string) => ActionResult;

  // Settings & Profile
  updateSettings: (input: Partial<CompanySettings>) => ActionResult;
  updateProfile: (input: Partial<UserProfile>) => ActionResult;
  switchRole: (role: UserRole) => void;
  markAllNotificationsRead: () => void;
  logActivity: (
    actionType: ActivityAction,
    entityType: ActivityLog['entityType'],
    entityLabel: string,
    message: string,
  ) => void;

  // Demo / Backup
  loadDemoData: () => void;
  resetAllData: () => void;
  importDatabaseJson: (jsonString: string) => ActionResult;
  exportDatabaseJson: () => string;

  // Bulk Excel/CSV Import
  batchImportEntities: (
    entity: ImportEntityKey,
    rows: ValidatedImportRow[],
    sourceFileName: string,
  ) => ActionResult<{ created: number; updated: number; skipped: number }>;

  // Live Notifications & Tasks
  liveNotifications: AppNotification[];
  unreadNotificationsCount: number;
  markNotificationRead: (id: string) => void;
  markNotificationUnread: (id: string) => void;
  dismissNotification: (id: string) => void;
  restoreDismissedNotifications: () => void;
  updateNotificationPrefs: (patch: Partial<NotificationPreferences>) => void;
  addTask: (
    input: Omit<TaskItem, 'id' | 'taskCode' | 'createdAt' | 'updatedAt'>,
  ) => ActionResult<TaskItem>;
  updateTask: (id: string, input: Partial<TaskItem>) => ActionResult<TaskItem>;
  deleteTask: (id: string) => ActionResult;
  toggleTaskDone: (id: string) => ActionResult<TaskItem>;
}

const AppDataContext = createContext<AppDataContextValue | null>(null);

export const AppDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<AppDatabase>(() => loadDatabase());
  const [activeRoute, setActiveRoute] = useState<NavRoute>('dashboard');
  const [pendingPackForNewClient, setPendingPackForNewClient] = useState<string | null>(null);
  const [selectedClientIdFromSearch, setSelectedClientIdFromSearch] = useState<string | null>(null);
  const [selectedEmployeeIdFromSearch, setSelectedEmployeeIdFromSearch] = useState<string | null>(null);
  const [selectedEventIdFromSearch, setSelectedEventIdFromSearch] = useState<string | null>(null);
  const [selectedQuoteIdFromSearch, setSelectedQuoteIdFromSearch] = useState<string | null>(null);
  const [selectedInvoiceIdFromSearch, setSelectedInvoiceIdFromSearch] = useState<string | null>(null);
  const [selectedPaymentIdFromSearch, setSelectedPaymentIdFromSearch] = useState<string | null>(null);
  const [selectedDocumentIdFromSearch, setSelectedDocumentIdFromSearch] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    saveDatabase(db);
  }, [db]);

  useEffect(() => {
    const root = document.documentElement;
    if (db.settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [db.settings.theme]);

  const pushToast = useCallback((type: ToastItem['type'], message: string) => {
    const id = createId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const can = useCallback(
    (permission: Permission) => {
      const rolePerms = db.rolePermissions?.[db.profile.role] ?? ROLE_PERMISSIONS[db.profile.role];
      return rolePerms.includes(permission);
    },
    [db.profile.role, db.rolePermissions],
  );

  const appendLog = useCallback(
    (
      current: AppDatabase,
      actionType: ActivityAction,
      entityType: ActivityLog['entityType'],
      entityLabel: string,
      message: string,
    ): ActivityLog[] => {
      const entry: ActivityLog = {
        id: createId('log'),
        actorName: current.profile.fullName,
        actionType,
        entityType,
        entityLabel,
        message,
        createdAt: new Date().toISOString(),
        read: false,
      };
      return [entry, ...current.activityLogs].slice(0, 80);
    },
    [],
  );

  const logActivity = useCallback(
    (
      actionType: ActivityAction,
      entityType: ActivityLog['entityType'],
      entityLabel: string,
      message: string,
    ) => {
      setDb((prev) => ({
        ...prev,
        activityLogs: appendLog(prev, actionType, entityType, entityLabel, message),
      }));
    },
    [appendLog],
  );

  // ---------------- EMPLOYEES ----------------
  const addEmployee = useCallback(
    (input: Omit<Employee, 'id' | 'employeeCode' | 'createdAt' | 'updatedAt'>): ActionResult<Employee> => {
      if (!can('manage_employees')) {
        return { ok: false, error: 'Autorisation insuffisante pour ajouter un collaborateur.' };
      }
      const normalizedEmail = input.email.trim().toLowerCase();
      if (db.employees.some((e) => e.email.toLowerCase() === normalizedEmail)) {
        return { ok: false, error: 'Un collaborateur avec cette adresse e-mail existe déjà.' };
      }
      const now = new Date().toISOString();
      const nextNum = db.employees.length + 1;
      const newEmployee: Employee = {
        ...input,
        email: input.email.trim(),
        id: createId('emp'),
        employeeCode: `ED-EMP-${String(nextNum).padStart(3, '0')}`,
        createdAt: now,
        updatedAt: now,
      };
      setDb((prev) => ({
        ...prev,
        employees: [newEmployee, ...prev.employees],
        activityLogs: appendLog(
          prev,
          'CREATE',
          'Personnel',
          `${newEmployee.firstName} ${newEmployee.lastName}`,
          `Collaborateur ajouté (${newEmployee.position}).`,
        ),
      }));
      pushToast('success', `${newEmployee.firstName} ${newEmployee.lastName} ajouté(e) au personnel.`);
      return { ok: true, data: newEmployee };
    },
    [appendLog, can, db.employees, pushToast],
  );

  const updateEmployee = useCallback(
    (id: string, input: Partial<Employee>): ActionResult<Employee> => {
      if (!can('manage_employees')) {
        return { ok: false, error: 'Autorisation insuffisante pour modifier ce collaborateur.' };
      }
      const target = db.employees.find((e) => e.id === id);
      if (!target) return { ok: false, error: 'Collaborateur introuvable.' };

      if (input.email) {
        const normalized = input.email.trim().toLowerCase();
        if (db.employees.some((e) => e.id !== id && e.email.toLowerCase() === normalized)) {
          return { ok: false, error: 'Cette adresse e-mail est déjà utilisée par un autre collaborateur.' };
        }
      }

      const updated: Employee = {
        ...target,
        ...input,
        id: target.id,
        updatedAt: new Date().toISOString(),
      };

      setDb((prev) => ({
        ...prev,
        employees: prev.employees.map((e) => (e.id === id ? updated : e)),
        activityLogs: appendLog(
          prev,
          'UPDATE',
          'Personnel',
          `${updated.firstName} ${updated.lastName}`,
          'Profil collaborateur mis à jour.',
        ),
      }));
      pushToast('success', 'Profil du collaborateur mis à jour.');
      return { ok: true, data: updated };
    },
    [appendLog, can, db.employees, pushToast],
  );

  const deleteEmployee = useCallback(
    (id: string): ActionResult => {
      if (!can('delete_employees')) {
        return { ok: false, error: 'Seul un administrateur peut supprimer un collaborateur.' };
      }
      const target = db.employees.find((e) => e.id === id);
      if (!target) return { ok: false, error: 'Collaborateur introuvable.' };

      setDb((prev) => ({
        ...prev,
        employees: prev.employees.filter((e) => e.id !== id),
        projects: prev.projects.map((p) =>
          p.assignedEmployeeId === id ? { ...p, assignedEmployeeId: null } : p,
        ),
        events: prev.events.map((ev) =>
          ev.employeeId === id ? { ...ev, employeeId: null } : ev,
        ),
        expenses: prev.expenses.map((ex) =>
          ex.employeeId === id ? { ...ex, employeeId: null } : ex,
        ),
        users: prev.users.map((u) =>
          u.employeeId === id ? { ...u, employeeId: null } : u,
        ),
        tasks: (prev.tasks || []).map((t) =>
          t.assignedEmployeeId === id ? { ...t, assignedEmployeeId: null } : t,
        ),
        activityLogs: appendLog(
          prev,
          'DELETE',
          'Personnel',
          `${target.firstName} ${target.lastName}`,
          'Collaborateur supprimé du répertoire.',
        ),
      }));
      pushToast('info', `${target.firstName} ${target.lastName} supprimé(e).`);
      return { ok: true };
    },
    [appendLog, can, db.employees, pushToast],
  );

  // ---------------- CLIENTS ----------------
  const addClient = useCallback(
    (input: Omit<Client, 'id' | 'clientCode' | 'createdAt' | 'updatedAt'>): ActionResult<Client> => {
      if (!can('manage_clients')) {
        return { ok: false, error: 'Autorisation insuffisante pour ajouter un client.' };
      }
      const normalizedEmail = input.email.trim().toLowerCase();
      if (db.clients.some((c) => c.email.toLowerCase() === normalizedEmail)) {
        return { ok: false, error: 'Un client avec cette adresse e-mail existe déjà.' };
      }
      const now = new Date().toISOString();
      const nextNum = db.clients.length + 1;
      const newClient: Client = {
        ...input,
        email: input.email.trim(),
        id: createId('cli'),
        clientCode: `ED-CLT-${String(nextNum).padStart(3, '0')}`,
        createdAt: now,
        updatedAt: now,
      };
      setDb((prev) => ({
        ...prev,
        clients: [newClient, ...prev.clients],
        activityLogs: appendLog(
          prev,
          'CREATE',
          'Client',
          newClient.companyName,
          `Nouveau client enregistré (${newClient.firstName} ${newClient.lastName}).`,
        ),
      }));
      pushToast('success', `Client « ${newClient.companyName} » ajouté.`);
      return { ok: true, data: newClient };
    },
    [appendLog, can, db.clients, pushToast],
  );

  const updateClient = useCallback(
    (id: string, input: Partial<Client>): ActionResult<Client> => {
      if (!can('manage_clients')) {
        return { ok: false, error: 'Autorisation insuffisante pour modifier ce client.' };
      }
      const target = db.clients.find((c) => c.id === id);
      if (!target) return { ok: false, error: 'Client introuvable.' };

      if (input.email) {
        const normalized = input.email.trim().toLowerCase();
        if (db.clients.some((c) => c.id !== id && c.email.toLowerCase() === normalized)) {
          return { ok: false, error: 'Cette adresse e-mail est déjà utilisée par un autre client.' };
        }
      }

      const updated: Client = {
        ...target,
        ...input,
        id: target.id,
        updatedAt: new Date().toISOString(),
      };

      setDb((prev) => ({
        ...prev,
        clients: prev.clients.map((c) => (c.id === id ? updated : c)),
        activityLogs: appendLog(
          prev,
          'UPDATE',
          'Client',
          updated.companyName,
          'Fiche client mise à jour.',
        ),
      }));
      pushToast('success', `Fiche « ${updated.companyName} » mise à jour.`);
      return { ok: true, data: updated };
    },
    [appendLog, can, db.clients, pushToast],
  );

  const deleteClient = useCallback(
    (id: string): ActionResult => {
      if (!can('delete_clients')) {
        return { ok: false, error: 'Seul un administrateur peut supprimer un client.' };
      }
      const target = db.clients.find((c) => c.id === id);
      if (!target) return { ok: false, error: 'Client introuvable.' };

      setDb((prev) => ({
        ...prev,
        clients: prev.clients.filter((c) => c.id !== id),
        projects: prev.projects.filter((p) => p.clientId !== id),
        payments: prev.payments.filter((p) => p.clientId !== id),
        events: prev.events.map((ev) =>
          ev.clientId === id ? { ...ev, clientId: null } : ev,
        ),
        quotes: prev.quotes.map((q) => (q.clientId === id ? { ...q, clientId: null } : q)),
        invoices: prev.invoices.map((inv) => (inv.clientId === id ? { ...inv, clientId: null } : inv)),
        documents: prev.documents.map((doc) => (doc.clientId === id ? { ...doc, clientId: null } : doc)),
        marketingContents: (prev.marketingContents || []).map((mc) =>
          mc.clientId === id ? { ...mc, clientId: null } : mc,
        ),
        tasks: (prev.tasks || []).map((t) =>
          t.clientId === id ? { ...t, clientId: null } : t,
        ),
        activityLogs: appendLog(
          prev,
          'DELETE',
          'Client',
          target.companyName,
          'Client et historique associé supprimés.',
        ),
      }));
      pushToast('info', `Client « ${target.companyName} » supprimé.`);
      return { ok: true };
    },
    [appendLog, can, db.clients, pushToast],
  );

  // ---------------- PACKS ----------------
  const addPack = useCallback(
    (input: Omit<Pack, 'id' | 'createdAt' | 'updatedAt' | 'sortOrder'>): ActionResult<Pack> => {
      if (!can('manage_packs')) {
        return { ok: false, error: 'Seul un administrateur peut créer un pack.' };
      }
      const now = new Date().toISOString();
      const newPack: Pack = {
        ...input,
        id: createId('pack'),
        sortOrder: db.packs.length + 1,
        createdAt: now,
        updatedAt: now,
      };
      setDb((prev) => ({
        ...prev,
        packs: [...prev.packs, newPack],
        activityLogs: appendLog(prev, 'CREATE', 'Pack', newPack.title, `Pack ${newPack.code} créé.`),
      }));
      pushToast('success', `Pack « ${newPack.title} » créé.`);
      return { ok: true, data: newPack };
    },
    [appendLog, can, db.packs.length, pushToast],
  );

  const updatePack = useCallback(
    (id: string, input: Partial<Pack>): ActionResult<Pack> => {
      if (!can('manage_packs')) {
        return { ok: false, error: 'Seul un administrateur peut modifier les packs.' };
      }
      const target = db.packs.find((p) => p.id === id);
      if (!target) return { ok: false, error: 'Pack introuvable.' };

      const updated: Pack = {
        ...target,
        ...input,
        id: target.id,
        updatedAt: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        packs: prev.packs.map((p) => (p.id === id ? updated : p)),
        activityLogs: appendLog(prev, 'UPDATE', 'Pack', updated.title, 'Offre pack mise à jour.'),
      }));
      pushToast('success', `Pack « ${updated.title} » mis à jour.`);
      return { ok: true, data: updated };
    },
    [appendLog, can, db.packs, pushToast],
  );

  const deletePack = useCallback(
    (id: string): ActionResult => {
      if (!can('manage_packs')) {
        return { ok: false, error: 'Seul un administrateur peut supprimer un pack.' };
      }
      const target = db.packs.find((p) => p.id === id);
      if (!target) return { ok: false, error: 'Pack introuvable.' };

      setDb((prev) => ({
        ...prev,
        packs: prev.packs.filter((p) => p.id !== id),
        clients: prev.clients.map((c) => (c.packId === id ? { ...c, packId: null } : c)),
        projects: prev.projects.map((p) => (p.packId === id ? { ...p, packId: null } : p)),
        marketingContents: (prev.marketingContents || []).map((mc) =>
          mc.packId === id ? { ...mc, packId: null } : mc,
        ),
        activityLogs: appendLog(prev, 'DELETE', 'Pack', target.title, 'Pack supprimé.'),
      }));
      pushToast('info', `Pack « ${target.title} » supprimé.`);
      return { ok: true };
    },
    [appendLog, can, db.packs, pushToast],
  );

  // ---------------- PROJECTS ----------------
  const addProject = useCallback(
    (input: Omit<Project, 'id' | 'projectCode' | 'createdAt' | 'updatedAt'>): ActionResult<Project> => {
      if (!can('manage_projects')) {
        return { ok: false, error: 'Autorisation insuffisante pour créer un projet.' };
      }
      const now = new Date().toISOString();
      const newProject: Project = {
        ...input,
        id: createId('prj'),
        projectCode: `ED-PRJ-${String(db.projects.length + 1).padStart(3, '0')}`,
        createdAt: now,
        updatedAt: now,
      };
      setDb((prev) => ({
        ...prev,
        projects: [newProject, ...prev.projects],
        activityLogs: appendLog(prev, 'CREATE', 'Projet', newProject.title, 'Nouveau projet créé.'),
      }));
      pushToast('success', `Projet « ${newProject.title} » ajouté.`);
      return { ok: true, data: newProject };
    },
    [appendLog, can, db.projects.length, pushToast],
  );

  const updateProject = useCallback(
    (id: string, input: Partial<Project>): ActionResult<Project> => {
      if (!can('manage_projects')) {
        return { ok: false, error: 'Autorisation insuffisante pour modifier ce projet.' };
      }
      const target = db.projects.find((p) => p.id === id);
      if (!target) return { ok: false, error: 'Projet introuvable.' };

      const updated: Project = {
        ...target,
        ...input,
        id: target.id,
        updatedAt: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        projects: prev.projects.map((p) => (p.id === id ? updated : p)),
        activityLogs: appendLog(prev, 'UPDATE', 'Projet', updated.title, `Statut : ${updated.status}.`),
      }));
      pushToast('success', 'Projet mis à jour.');
      return { ok: true, data: updated };
    },
    [appendLog, can, db.projects, pushToast],
  );

  const deleteProject = useCallback(
    (id: string): ActionResult => {
      if (!can('manage_projects')) {
        return { ok: false, error: 'Autorisation insuffisante pour supprimer un projet.' };
      }
      const target = db.projects.find((p) => p.id === id);
      if (!target) return { ok: false, error: 'Projet introuvable.' };
      setDb((prev) => ({
        ...prev,
        projects: prev.projects.filter((p) => p.id !== id),
        events: prev.events.map((ev) =>
          ev.projectId === id ? { ...ev, projectId: null } : ev,
        ),
        documents: prev.documents.map((doc) =>
          doc.projectId === id ? { ...doc, projectId: null } : doc,
        ),
        activityLogs: appendLog(prev, 'DELETE', 'Projet', target.title, 'Projet supprimé.'),
      }));
      pushToast('info', 'Projet supprimé.');
      return { ok: true };
    },
    [appendLog, can, db.projects, pushToast],
  );

  // ---------------- PAYMENTS ----------------
  const applyInvoicePaymentDelta = useCallback(
    (invoices: Invoice[], invoiceId: string | null | undefined, delta: number): Invoice[] => {
      if (!invoiceId || Math.abs(delta) < 0.001) return invoices;
      const todayIso = new Date().toISOString().slice(0, 10);
      return invoices.map((inv) => {
        if (inv.id !== invoiceId) return inv;
        const totals = calculateQuoteTotals(inv.items, inv.globalDiscountPercent, inv.taxRate);
        const nextPaid = Math.min(totals.totalTTC, Math.max(0, (inv.amountPaid || 0) + delta));
        let nextStatus: Invoice['status'] = inv.status;
        if (inv.status !== 'Annulée') {
          if (nextPaid >= totals.totalTTC - 0.01 && totals.totalTTC > 0) {
            nextStatus = 'Payée';
          } else if (nextPaid > 0.01) {
            nextStatus = 'Partiellement payée';
          } else if (inv.dueDate && inv.dueDate < todayIso && inv.status !== 'Brouillon') {
            nextStatus = 'En retard';
          } else if (inv.status !== 'Brouillon') {
            nextStatus = 'Émise';
          }
        }
        return {
          ...inv,
          amountPaid: nextPaid,
          status: nextStatus,
          updatedAt: new Date().toISOString(),
        };
      });
    },
    [],
  );

  const syncClientPaymentStatus = useCallback(
    (clients: Client[], clientId: string, payments: Payment[], invoices: Invoice[]): Client[] => {
      return clients.map((c) => {
        if (c.id !== clientId) return c;
        const clientInvoices = invoices.filter((i) => i.clientId === clientId && i.status !== 'Annulée');
        const invoicedTotal = clientInvoices.reduce(
          (sum, i) =>
            sum + calculateQuoteTotals(i.items, i.globalDiscountPercent, i.taxRate).totalTTC,
          0,
        );
        const totalDue = invoicedTotal > 0 ? invoicedTotal : c.contractAmount || 0;
        const clientPayments = payments.filter((p) => p.clientId === clientId);
        const paidTotal = clientPayments
          .filter((p) => p.status === 'Payé' || p.status === 'Partiel')
          .reduce((sum, p) => sum + (p.amount || 0), 0);

        let nextStatus: Client['paymentStatus'] = c.paymentStatus;
        if (totalDue > 0 && paidTotal >= totalDue - 0.01) {
          nextStatus = 'Payé';
        } else if (paidTotal > 0.01) {
          nextStatus = 'Partiel';
        } else if (clientPayments.some((p) => p.status === 'Impayé')) {
          nextStatus = 'Impayé';
        } else {
          nextStatus = 'En attente';
        }
        if (nextStatus === c.paymentStatus) return c;
        return { ...c, paymentStatus: nextStatus, updatedAt: new Date().toISOString() };
      });
    },
    [],
  );

  const addPayment = useCallback(
    (input: Omit<Payment, 'id' | 'reference' | 'createdAt'>): ActionResult<Payment> => {
      if (!can('manage_payments')) {
        return { ok: false, error: 'Autorisation insuffisante pour enregistrer un paiement.' };
      }
      const now = new Date().toISOString();
      const year = new Date().getFullYear();
      const maxNum = db.payments.reduce((max, p) => {
        const match = p.reference.match(/(\d+)$/);
        return Math.max(max, match ? Number(match[1]) : 0);
      }, 0);
      const newPayment: Payment = {
        ...input,
        invoiceId: input.invoiceId || null,
        id: createId('pay'),
        reference: `PAY-${year}-${String(maxNum + 1).padStart(3, '0')}`,
        createdAt: now,
      };
      const client = db.clients.find((c) => c.id === input.clientId);
      const isEffective = newPayment.status === 'Payé' || newPayment.status === 'Partiel';

      setDb((prev) => {
        const nextPayments = [newPayment, ...prev.payments];
        const nextInvoices = isEffective
          ? applyInvoicePaymentDelta(prev.invoices, newPayment.invoiceId, newPayment.amount)
          : prev.invoices;
        const nextClients = syncClientPaymentStatus(
          prev.clients,
          newPayment.clientId,
          nextPayments,
          nextInvoices,
        );
        return {
          ...prev,
          payments: nextPayments,
          invoices: nextInvoices,
          clients: nextClients,
          activityLogs: appendLog(
            prev,
            'CREATE',
            'Paiement',
            newPayment.reference,
            `Paiement enregistré pour ${client?.companyName || 'client'} (${newPayment.amount} ${prev.settings.currency}).`,
          ),
        };
      });
      pushToast('success', `Paiement ${newPayment.reference} enregistré.`);
      return { ok: true, data: newPayment };
    },
    [
      appendLog,
      applyInvoicePaymentDelta,
      can,
      db.clients,
      db.payments,
      pushToast,
      syncClientPaymentStatus,
    ],
  );

  const updatePayment = useCallback(
    (id: string, input: Partial<Payment>): ActionResult<Payment> => {
      if (!can('manage_payments')) {
        return { ok: false, error: 'Autorisation insuffisante pour modifier un paiement.' };
      }
      const target = db.payments.find((p) => p.id === id);
      if (!target) return { ok: false, error: 'Paiement introuvable.' };

      const updated: Payment = {
        ...target,
        ...input,
        id: target.id,
        invoiceId: input.invoiceId !== undefined ? input.invoiceId : target.invoiceId ?? null,
      };
      const oldEff = target.status === 'Payé' || target.status === 'Partiel' ? target.amount : 0;
      const newEff = updated.status === 'Payé' || updated.status === 'Partiel' ? updated.amount : 0;

      setDb((prev) => {
        const nextPayments = prev.payments.map((p) => (p.id === id ? updated : p));
        let nextInvoices = prev.invoices;
        if (target.invoiceId === updated.invoiceId) {
          nextInvoices = applyInvoicePaymentDelta(
            nextInvoices,
            updated.invoiceId,
            newEff - oldEff,
          );
        } else {
          nextInvoices = applyInvoicePaymentDelta(nextInvoices, target.invoiceId, -oldEff);
          nextInvoices = applyInvoicePaymentDelta(nextInvoices, updated.invoiceId, newEff);
        }
        let nextClients = syncClientPaymentStatus(
          prev.clients,
          target.clientId,
          nextPayments,
          nextInvoices,
        );
        if (updated.clientId !== target.clientId) {
          nextClients = syncClientPaymentStatus(
            nextClients,
            updated.clientId,
            nextPayments,
            nextInvoices,
          );
        }
        return {
          ...prev,
          payments: nextPayments,
          invoices: nextInvoices,
          clients: nextClients,
          activityLogs: appendLog(
            prev,
            'UPDATE',
            'Paiement',
            updated.reference,
            `Paiement mis à jour (${updated.status}).`,
          ),
        };
      });
      pushToast('success', 'Paiement mis à jour.');
      return { ok: true, data: updated };
    },
    [
      appendLog,
      applyInvoicePaymentDelta,
      can,
      db.payments,
      pushToast,
      syncClientPaymentStatus,
    ],
  );

  const deletePayment = useCallback(
    (id: string): ActionResult => {
      if (!can('manage_payments')) {
        return { ok: false, error: 'Autorisation insuffisante pour supprimer un paiement.' };
      }
      const target = db.payments.find((p) => p.id === id);
      if (!target) return { ok: false, error: 'Paiement introuvable.' };
      const oldEff = target.status === 'Payé' || target.status === 'Partiel' ? target.amount : 0;

      setDb((prev) => {
        const nextPayments = prev.payments.filter((p) => p.id !== id);
        const nextInvoices = applyInvoicePaymentDelta(prev.invoices, target.invoiceId, -oldEff);
        const nextClients = syncClientPaymentStatus(
          prev.clients,
          target.clientId,
          nextPayments,
          nextInvoices,
        );
        return {
          ...prev,
          payments: nextPayments,
          invoices: nextInvoices,
          clients: nextClients,
          activityLogs: appendLog(prev, 'DELETE', 'Paiement', target.reference, 'Paiement supprimé.'),
        };
      });
      pushToast('info', 'Paiement supprimé.');
      return { ok: true };
    },
    [appendLog, applyInvoicePaymentDelta, can, db.payments, pushToast, syncClientPaymentStatus],
  );

  // ---------------- CALENDAR EVENTS ----------------
  const addEvent = useCallback(
    (
      input: Omit<CalendarEvent, 'id' | 'eventCode' | 'createdAt' | 'updatedAt'>,
    ): ActionResult<CalendarEvent> => {
      if (!can('manage_events')) {
        return { ok: false, error: 'Autorisation insuffisante pour planifier un événement.' };
      }
      const now = new Date().toISOString();
      const newEvent: CalendarEvent = {
        ...input,
        id: createId('evt'),
        eventCode: `ED-EVT-${String(db.events.length + 1).padStart(3, '0')}`,
        createdAt: now,
        updatedAt: now,
      };
      setDb((prev) => ({
        ...prev,
        events: [newEvent, ...prev.events],
        activityLogs: appendLog(
          prev,
          'CREATE',
          'Événement',
          newEvent.title,
          `${newEvent.type} planifié pour le ${newEvent.date}.`,
        ),
      }));
      pushToast('success', `${newEvent.type} « ${newEvent.title} » ajouté au calendrier.`);
      return { ok: true, data: newEvent };
    },
    [appendLog, can, db.events.length, pushToast],
  );

  const updateEvent = useCallback(
    (id: string, input: Partial<CalendarEvent>): ActionResult<CalendarEvent> => {
      if (!can('manage_events')) {
        return { ok: false, error: 'Autorisation insuffisante pour modifier cet événement.' };
      }
      const target = db.events.find((e) => e.id === id);
      if (!target) return { ok: false, error: 'Événement introuvable.' };

      const updated: CalendarEvent = {
        ...target,
        ...input,
        id: target.id,
        updatedAt: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        events: prev.events.map((e) => (e.id === id ? updated : e)),
        activityLogs: appendLog(
          prev,
          'UPDATE',
          'Événement',
          updated.title,
          `${updated.type} mis à jour (${updated.status}).`,
        ),
      }));
      pushToast('success', `Événement « ${updated.title} » mis à jour.`);
      return { ok: true, data: updated };
    },
    [appendLog, can, db.events, pushToast],
  );

  const deleteEvent = useCallback(
    (id: string): ActionResult => {
      if (!can('delete_events')) {
        return {
          ok: false,
          error: 'Seul un administrateur ou manager peut supprimer un événement.',
        };
      }
      const target = db.events.find((e) => e.id === id);
      if (!target) return { ok: false, error: 'Événement introuvable.' };
      setDb((prev) => ({
        ...prev,
        events: prev.events.filter((e) => e.id !== id),
        activityLogs: appendLog(
          prev,
          'DELETE',
          'Événement',
          target.title,
          `${target.type} supprimé du calendrier.`,
        ),
      }));
      pushToast('info', `Événement « ${target.title} » supprimé.`);
      return { ok: true };
    },
    [appendLog, can, db.events, pushToast],
  );

  // ---------------- QUOTES ----------------
  const addQuote = useCallback(
    (input: Omit<Quote, 'id' | 'quoteCode' | 'createdAt' | 'updatedAt'>): ActionResult<Quote> => {
      if (!can('manage_quotes')) {
        return { ok: false, error: 'Autorisation insuffisante pour créer un devis.' };
      }
      const now = new Date().toISOString();
      const year = new Date().getFullYear();
      const nextNum =
        db.quotes.reduce((max, q) => {
          const match = q.quoteCode.match(/(\d+)$/);
          return Math.max(max, match ? Number(match[1]) : 0);
        }, 0) + 1;
      const newQuote: Quote = {
        ...input,
        id: createId('quo'),
        quoteCode: `DEV-${year}-${String(nextNum).padStart(3, '0')}`,
        createdAt: now,
        updatedAt: now,
      };
      setDb((prev) => ({
        ...prev,
        quotes: [newQuote, ...prev.quotes],
        activityLogs: appendLog(
          prev,
          'CREATE',
          'Devis',
          newQuote.quoteCode,
          `Devis créé pour ${newQuote.clientCompany || newQuote.clientName}.`,
        ),
      }));
      pushToast('success', `Devis ${newQuote.quoteCode} enregistré.`);
      return { ok: true, data: newQuote };
    },
    [appendLog, can, db.quotes, pushToast],
  );

  const updateQuote = useCallback(
    (id: string, input: Partial<Quote>): ActionResult<Quote> => {
      if (!can('manage_quotes')) {
        return { ok: false, error: 'Autorisation insuffisante pour modifier ce devis.' };
      }
      const target = db.quotes.find((q) => q.id === id);
      if (!target) return { ok: false, error: 'Devis introuvable.' };

      const updated: Quote = {
        ...target,
        ...input,
        id: target.id,
        updatedAt: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        quotes: prev.quotes.map((q) => (q.id === id ? updated : q)),
        activityLogs: appendLog(
          prev,
          'UPDATE',
          'Devis',
          updated.quoteCode,
          `Devis mis à jour (${updated.status}).`,
        ),
      }));
      pushToast('success', `Devis ${updated.quoteCode} mis à jour.`);
      return { ok: true, data: updated };
    },
    [appendLog, can, db.quotes, pushToast],
  );

  const deleteQuote = useCallback(
    (id: string): ActionResult => {
      if (!can('delete_quotes')) {
        return { ok: false, error: 'Autorisation insuffisante pour supprimer un devis.' };
      }
      const target = db.quotes.find((q) => q.id === id);
      if (!target) return { ok: false, error: 'Devis introuvable.' };
      setDb((prev) => ({
        ...prev,
        quotes: prev.quotes.filter((q) => q.id !== id),
        invoices: prev.invoices.map((inv) => (inv.quoteId === id ? { ...inv, quoteId: null } : inv)),
        documents: prev.documents.map((doc) => (doc.quoteId === id ? { ...doc, quoteId: null } : doc)),
        activityLogs: appendLog(prev, 'DELETE', 'Devis', target.quoteCode, 'Devis supprimé.'),
      }));
      pushToast('info', `Devis ${target.quoteCode} supprimé.`);
      return { ok: true };
    },
    [appendLog, can, db.quotes, pushToast],
  );

  const duplicateQuote = useCallback(
    (id: string): ActionResult<Quote> => {
      const target = db.quotes.find((q) => q.id === id);
      if (!target) return { ok: false, error: 'Devis introuvable.' };
      const today = new Date();
      const valid = new Date(today);
      valid.setDate(valid.getDate() + 30);
      return addQuote({
        title: `${target.title} (Copie)`,
        clientId: target.clientId,
        clientName: target.clientName,
        clientCompany: target.clientCompany,
        clientEmail: target.clientEmail,
        clientPhone: target.clientPhone,
        clientAddress: target.clientAddress,
        issueDate: today.toISOString().slice(0, 10),
        validUntil: valid.toISOString().slice(0, 10),
        status: 'Brouillon',
        items: target.items.map((it) => ({ ...it, id: createId('qli') })),
        globalDiscountPercent: target.globalDiscountPercent,
        taxRate: target.taxRate,
        notes: target.notes,
        terms: target.terms,
      });
    },
    [addQuote, db.quotes],
  );

  // ---------------- INVOICES ----------------
  const addInvoice = useCallback(
    (
      input: Omit<Invoice, 'id' | 'invoiceCode' | 'createdAt' | 'updatedAt'>,
    ): ActionResult<Invoice> => {
      if (!can('manage_invoices')) {
        return { ok: false, error: 'Autorisation insuffisante pour créer une facture.' };
      }
      const now = new Date().toISOString();
      const issueYear = Number(input.issueDate?.slice(0, 4)) || new Date().getFullYear();
      const invoiceCode = generateNextInvoiceCode(db.invoices, issueYear);
      const newInvoice: Invoice = {
        ...input,
        id: createId('inv'),
        invoiceCode,
        createdAt: now,
        updatedAt: now,
      };
      setDb((prev) => ({
        ...prev,
        invoices: [newInvoice, ...prev.invoices],
        activityLogs: appendLog(
          prev,
          'CREATE',
          'Facture',
          newInvoice.invoiceCode,
          `Facture créée pour ${newInvoice.clientCompany || newInvoice.clientName}.`,
        ),
      }));
      pushToast('success', `Facture ${newInvoice.invoiceCode} générée.`);
      return { ok: true, data: newInvoice };
    },
    [appendLog, can, db.invoices, pushToast],
  );

  const updateInvoice = useCallback(
    (id: string, input: Partial<Invoice>): ActionResult<Invoice> => {
      if (!can('manage_invoices')) {
        return { ok: false, error: 'Autorisation insuffisante pour modifier cette facture.' };
      }
      const target = db.invoices.find((inv) => inv.id === id);
      if (!target) return { ok: false, error: 'Facture introuvable.' };

      const updated: Invoice = {
        ...target,
        ...input,
        id: target.id,
        updatedAt: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        invoices: prev.invoices.map((inv) => (inv.id === id ? updated : inv)),
        activityLogs: appendLog(
          prev,
          'UPDATE',
          'Facture',
          updated.invoiceCode,
          `Facture mise à jour (${updated.status}).`,
        ),
      }));
      pushToast('success', `Facture ${updated.invoiceCode} mise à jour.`);
      return { ok: true, data: updated };
    },
    [appendLog, can, db.invoices, pushToast],
  );

  const deleteInvoice = useCallback(
    (id: string): ActionResult => {
      if (!can('delete_invoices')) {
        return { ok: false, error: 'Autorisation insuffisante pour supprimer une facture.' };
      }
      const target = db.invoices.find((inv) => inv.id === id);
      if (!target) return { ok: false, error: 'Facture introuvable.' };
      setDb((prev) => ({
        ...prev,
        invoices: prev.invoices.filter((inv) => inv.id !== id),
        payments: prev.payments.map((p) => (p.invoiceId === id ? { ...p, invoiceId: null } : p)),
        documents: prev.documents.map((doc) => (doc.invoiceId === id ? { ...doc, invoiceId: null } : doc)),
        activityLogs: appendLog(prev, 'DELETE', 'Facture', target.invoiceCode, 'Facture supprimée.'),
      }));
      pushToast('info', `Facture ${target.invoiceCode} supprimée.`);
      return { ok: true };
    },
    [appendLog, can, db.invoices, pushToast],
  );

  const duplicateInvoice = useCallback(
    (id: string): ActionResult<Invoice> => {
      const target = db.invoices.find((inv) => inv.id === id);
      if (!target) return { ok: false, error: 'Facture introuvable.' };
      const today = new Date();
      const due = new Date(today);
      due.setDate(due.getDate() + 30);
      return addInvoice({
        title: `${target.title} (Copie)`,
        quoteId: null,
        clientId: target.clientId,
        clientName: target.clientName,
        clientCompany: target.clientCompany,
        clientEmail: target.clientEmail,
        clientPhone: target.clientPhone,
        clientAddress: target.clientAddress,
        clientIce: target.clientIce,
        issueDate: today.toISOString().slice(0, 10),
        dueDate: due.toISOString().slice(0, 10),
        status: 'Brouillon',
        items: target.items.map((it) => ({ ...it, id: createId('ili') })),
        globalDiscountPercent: target.globalDiscountPercent,
        taxRate: target.taxRate,
        amountPaid: 0,
        paymentMethod: target.paymentMethod,
        notes: target.notes,
        terms: target.terms,
      });
    },
    [addInvoice, db.invoices],
  );

  const convertQuoteToInvoice = useCallback(
    (quoteId: string): ActionResult<Invoice> => {
      const quote = db.quotes.find((q) => q.id === quoteId);
      if (!quote) return { ok: false, error: 'Devis introuvable.' };
      const today = new Date();
      const due = new Date(today);
      due.setDate(due.getDate() + 30);
      const res = addInvoice({
        title: quote.title,
        quoteId: quote.id,
        clientId: quote.clientId,
        clientName: quote.clientName,
        clientCompany: quote.clientCompany,
        clientEmail: quote.clientEmail,
        clientPhone: quote.clientPhone,
        clientAddress: quote.clientAddress,
        clientIce: '',
        issueDate: today.toISOString().slice(0, 10),
        dueDate: due.toISOString().slice(0, 10),
        status: 'Émise',
        items: quote.items.map((it) => ({ ...it, id: createId('ili') })),
        globalDiscountPercent: quote.globalDiscountPercent,
        taxRate: quote.taxRate,
        amountPaid: 0,
        paymentMethod: 'Virement bancaire',
        notes: `Facture issue du devis ${quote.quoteCode}. ${quote.notes}`.trim(),
        terms: quote.terms,
      });
      if (res.ok && quote.status !== 'Accepté') {
        updateQuote(quote.id, { status: 'Accepté' });
      }
      return res;
    },
    [addInvoice, db.quotes, updateQuote],
  );

  const recordInvoicePayment = useCallback(
    (
      invoiceId: string,
      amount: number,
      method: PaymentMethod,
      date: string,
      notes = '',
    ): ActionResult<Invoice> => {
      if (!can('manage_invoices')) {
        return { ok: false, error: 'Autorisation insuffisante pour enregistrer un règlement.' };
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        return { ok: false, error: 'Le montant du paiement doit être supérieur à 0.' };
      }
      const target = db.invoices.find((inv) => inv.id === invoiceId);
      if (!target) return { ok: false, error: 'Facture introuvable.' };

      const totals = calculateQuoteTotals(
        target.items,
        target.globalDiscountPercent,
        target.taxRate,
      );
      const newAmountPaid = Math.min(totals.totalTTC, (target.amountPaid || 0) + amount);
      const nextStatus: Invoice['status'] =
        newAmountPaid >= totals.totalTTC - 0.01 ? 'Payée' : 'Partiellement payée';

      const updated: Invoice = {
        ...target,
        amountPaid: newAmountPaid,
        paymentMethod: method,
        status: nextStatus,
        updatedAt: new Date().toISOString(),
      };

      const linkedClient = target.clientId
        ? db.clients.find((c) => c.id === target.clientId)
        : null;

      setDb((prev) => {
        const nextInvoices = prev.invoices.map((inv) => (inv.id === invoiceId ? updated : inv));
        const nextPayments = linkedClient
          ? [
              {
                id: createId('pay'),
                reference: `PAY-${target.invoiceCode}-${prev.payments.length + 1}`,
                clientId: linkedClient.id,
                packId: linkedClient.packId,
                invoiceId: target.id,
                amount,
                paymentDate: date,
                paymentMethod: method,
                status: nextStatus === 'Payée' ? ('Payé' as const) : ('Partiel' as const),
                notes: notes || `Règlement facture ${target.invoiceCode}`,
                createdAt: new Date().toISOString(),
              },
              ...prev.payments,
            ]
          : prev.payments;

        const nextClients = linkedClient
          ? syncClientPaymentStatus(prev.clients, linkedClient.id, nextPayments, nextInvoices)
          : prev.clients;

        return {
          ...prev,
          invoices: nextInvoices,
          payments: nextPayments,
          clients: nextClients,
          activityLogs: appendLog(
            prev,
            'UPDATE',
            'Facture',
            updated.invoiceCode,
            `Paiement enregistré (${amount} ${prev.settings.currency}) — Statut : ${nextStatus}.`,
          ),
        };
      });

      pushToast('success', `Paiement enregistré sur ${updated.invoiceCode} (${nextStatus}).`);
      return { ok: true, data: updated };
    },
    [appendLog, can, db.clients, db.invoices, pushToast, syncClientPaymentStatus],
  );

  // ---------------- SETTINGS & PROFILE ----------------
  const updateSettings = useCallback(
    (input: Partial<CompanySettings>): ActionResult => {
      if (!can('manage_settings') && !('theme' in input && Object.keys(input).length === 1)) {
        return { ok: false, error: 'Seul un administrateur peut modifier les paramètres globaux.' };
      }
      setDb((prev) => ({
        ...prev,
        settings: { ...prev.settings, ...input, updatedAt: new Date().toISOString() },
        activityLogs:
          'theme' in input && Object.keys(input).length === 1
            ? prev.activityLogs
            : appendLog(prev, 'SETTINGS', 'Paramètres', 'Configuration', 'Paramètres de l’entreprise mis à jour.'),
      }));
      if (!('theme' in input && Object.keys(input).length === 1)) {
        pushToast('success', 'Paramètres enregistrés avec succès.');
      }
      return { ok: true };
    },
    [appendLog, can, pushToast],
  );

  const updateProfile = useCallback(
    (input: Partial<UserProfile>): ActionResult => {
      const now = new Date().toISOString();
      setDb((prev) => {
        const nextProfile: UserProfile = { ...prev.profile, ...input, updatedAt: now };
        const nextUsers = prev.users.map((u) =>
          u.id === prev.profile.id
            ? {
                ...u,
                fullName: nextProfile.fullName,
                email: nextProfile.email,
                phone: nextProfile.phone,
                avatarUrl: nextProfile.avatarUrl,
                updatedAt: now,
              }
            : u,
        );
        return {
          ...prev,
          profile: nextProfile,
          users: nextUsers,
          activityLogs: appendLog(prev, 'SETTINGS', 'Paramètres', 'Profil', 'Profil utilisateur mis à jour.'),
        };
      });
      pushToast('success', 'Profil du compte mis à jour.');
      return { ok: true };
    },
    [appendLog, pushToast],
  );

  const switchRole = useCallback(
    (role: UserRole) => {
      setDb((prev) => ({
        ...prev,
        profile: { ...prev.profile, role, updatedAt: new Date().toISOString() },
      }));
      pushToast(
        'info',
        `Rôle actif : ${role === 'admin' ? 'Administrateur' : role === 'manager' ? 'Manager' : 'Employé'}.`,
      );
    },
    [pushToast],
  );

  // ---------------- FINANCE: EXPENSES & OTHER REVENUES ----------------
  const addExpense = useCallback(
    (input: Omit<Expense, 'id' | 'reference' | 'createdAt' | 'updatedAt'>): ActionResult<Expense> => {
      if (!can('manage_finances')) {
        return { ok: false, error: 'Autorisation insuffisante pour enregistrer une dépense.' };
      }
      const now = new Date().toISOString();
      const year = Number(input.expenseDate?.slice(0, 4)) || new Date().getFullYear();
      const prefix = `DEP-${year}-`;
      const maxNum = db.expenses.reduce((max, ex) => {
        if (!ex.reference.startsWith(prefix)) return max;
        const m = ex.reference.match(/(\d+)$/);
        return Math.max(max, m ? Number(m[1]) : 0);
      }, 0);
      const created: Expense = {
        ...input,
        id: createId('exp'),
        reference: `${prefix}${String(maxNum + 1).padStart(3, '0')}`,
        createdAt: now,
        updatedAt: now,
      };
      setDb((prev) => ({
        ...prev,
        expenses: [created, ...prev.expenses],
        activityLogs: appendLog(
          prev,
          'CREATE',
          'Dépense',
          created.reference,
          `${created.title} (${created.amount} ${prev.settings.currency}).`,
        ),
      }));
      pushToast('success', `Dépense ${created.reference} enregistrée.`);
      return { ok: true, data: created };
    },
    [appendLog, can, db.expenses, pushToast],
  );

  const updateExpense = useCallback(
    (id: string, input: Partial<Expense>): ActionResult<Expense> => {
      if (!can('manage_finances')) {
        return { ok: false, error: 'Autorisation insuffisante pour modifier cette dépense.' };
      }
      const target = db.expenses.find((ex) => ex.id === id);
      if (!target) return { ok: false, error: 'Dépense introuvable.' };
      const updated: Expense = {
        ...target,
        ...input,
        id: target.id,
        updatedAt: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        expenses: prev.expenses.map((ex) => (ex.id === id ? updated : ex)),
        activityLogs: appendLog(
          prev,
          'UPDATE',
          'Dépense',
          updated.reference,
          `Dépense mise à jour (${updated.status}).`,
        ),
      }));
      pushToast('success', `Dépense ${updated.reference} mise à jour.`);
      return { ok: true, data: updated };
    },
    [appendLog, can, db.expenses, pushToast],
  );

  const deleteExpense = useCallback(
    (id: string): ActionResult => {
      if (!can('delete_finances')) {
        return { ok: false, error: 'Autorisation insuffisante pour supprimer une dépense.' };
      }
      const target = db.expenses.find((ex) => ex.id === id);
      if (!target) return { ok: false, error: 'Dépense introuvable.' };
      setDb((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((ex) => ex.id !== id),
        activityLogs: appendLog(prev, 'DELETE', 'Dépense', target.reference, `${target.title} supprimée.`),
      }));
      pushToast('info', `Dépense ${target.reference} supprimée.`);
      return { ok: true };
    },
    [appendLog, can, db.expenses, pushToast],
  );

  const generateMonthlyPayrollExpense = useCallback(
    (monthKey?: string): ActionResult<Expense> => {
      if (!can('manage_finances') || !can('view_salaries')) {
        return { ok: false, error: 'Autorisation insuffisante pour générer la masse salariale.' };
      }
      const key = monthKey || new Date().toISOString().slice(0, 7);
      const activeStaff = db.employees.filter(
        (e) => e.status === 'Actif' || e.status === 'En congé',
      );
      const totalPayroll = activeStaff.reduce((sum, e) => sum + (e.monthlySalary || 0), 0);
      if (totalPayroll <= 0) {
        return { ok: false, error: 'Aucun collaborateur actif avec salaire renseigné.' };
      }
      const title = `Masse salariale — ${key}`;
      if (db.expenses.some((ex) => ex.title === title && ex.status !== 'Annulée')) {
        return { ok: false, error: `La masse salariale de ${key} est déjà enregistrée.` };
      }
      return addExpense({
        title,
        category: 'Salaires & Charges',
        amount: totalPayroll,
        expenseDate: `${key}-28`,
        paymentMethod: 'Virement bancaire',
        status: 'À payer',
        recurrence: 'Mensuelle',
        vendor: `Équipe (${activeStaff.length} collaborateurs)`,
        employeeId: null,
        notes: `Calcul automatique depuis le module Personnels (${activeStaff.length} salarié(s) actif(s)/en congé).`,
      });
    },
    [addExpense, can, db.employees, db.expenses],
  );

  const addRevenue = useCallback(
    (input: Omit<RevenueEntry, 'id' | 'reference' | 'createdAt' | 'updatedAt'>): ActionResult<RevenueEntry> => {
      if (!can('manage_finances')) {
        return { ok: false, error: 'Autorisation insuffisante pour enregistrer un revenu.' };
      }
      const now = new Date().toISOString();
      const year = Number(input.revenueDate?.slice(0, 4)) || new Date().getFullYear();
      const prefix = `REV-${year}-`;
      const maxNum = db.revenues.reduce((max, r) => {
        if (!r.reference.startsWith(prefix)) return max;
        const m = r.reference.match(/(\d+)$/);
        return Math.max(max, m ? Number(m[1]) : 0);
      }, 0);
      const created: RevenueEntry = {
        ...input,
        id: createId('rev'),
        reference: `${prefix}${String(maxNum + 1).padStart(3, '0')}`,
        createdAt: now,
        updatedAt: now,
      };
      setDb((prev) => ({
        ...prev,
        revenues: [created, ...prev.revenues],
        activityLogs: appendLog(
          prev,
          'CREATE',
          'Revenu',
          created.reference,
          `${created.title} (${created.amount} ${prev.settings.currency}).`,
        ),
      }));
      pushToast('success', `Revenu ${created.reference} enregistré.`);
      return { ok: true, data: created };
    },
    [appendLog, can, db.revenues, pushToast],
  );

  const updateRevenue = useCallback(
    (id: string, input: Partial<RevenueEntry>): ActionResult<RevenueEntry> => {
      if (!can('manage_finances')) {
        return { ok: false, error: 'Autorisation insuffisante pour modifier ce revenu.' };
      }
      const target = db.revenues.find((r) => r.id === id);
      if (!target) return { ok: false, error: 'Revenu introuvable.' };
      const updated: RevenueEntry = {
        ...target,
        ...input,
        id: target.id,
        updatedAt: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        revenues: prev.revenues.map((r) => (r.id === id ? updated : r)),
        activityLogs: appendLog(
          prev,
          'UPDATE',
          'Revenu',
          updated.reference,
          `Revenu mis à jour (${updated.status}).`,
        ),
      }));
      pushToast('success', `Revenu ${updated.reference} mis à jour.`);
      return { ok: true, data: updated };
    },
    [appendLog, can, db.revenues, pushToast],
  );

  const deleteRevenue = useCallback(
    (id: string): ActionResult => {
      if (!can('delete_finances')) {
        return { ok: false, error: 'Autorisation insuffisante pour supprimer un revenu.' };
      }
      const target = db.revenues.find((r) => r.id === id);
      if (!target) return { ok: false, error: 'Revenu introuvable.' };
      setDb((prev) => ({
        ...prev,
        revenues: prev.revenues.filter((r) => r.id !== id),
        activityLogs: appendLog(prev, 'DELETE', 'Revenu', target.reference, `${target.title} supprimé.`),
      }));
      pushToast('info', `Revenu ${target.reference} supprimé.`);
      return { ok: true };
    },
    [appendLog, can, db.revenues, pushToast],
  );

  // ---------------- DOCUMENTS / STORAGE ----------------
  const addDocument = useCallback(
    (
      input: Omit<StoredDocument, 'id' | 'documentCode' | 'createdAt' | 'updatedAt' | 'uploadedBy'>,
    ): ActionResult<StoredDocument> => {
      if (!can('manage_documents')) {
        return { ok: false, error: 'Autorisation insuffisante pour ajouter un document.' };
      }
      const now = new Date().toISOString();
      const year = new Date().getFullYear();
      const prefix = `DOC-${year}-`;
      const maxNum = db.documents.reduce((max, doc) => {
        if (!doc.documentCode.startsWith(prefix)) return max;
        const m = doc.documentCode.match(/(\d+)$/);
        return Math.max(max, m ? Number(m[1]) : 0);
      }, 0);
      const created: StoredDocument = {
        ...input,
        id: createId('doc'),
        documentCode: `${prefix}${String(maxNum + 1).padStart(3, '0')}`,
        uploadedBy: db.profile.fullName,
        createdAt: now,
        updatedAt: now,
      };
      setDb((prev) => ({
        ...prev,
        documents: [created, ...prev.documents],
        activityLogs: appendLog(
          prev,
          'CREATE',
          'Document',
          created.documentCode,
          `${created.title} ajouté dans ${created.category}.`,
        ),
      }));
      pushToast('success', `Document « ${created.title} » enregistré.`);
      return { ok: true, data: created };
    },
    [appendLog, can, db.documents, db.profile.fullName, pushToast],
  );

  const updateDocument = useCallback(
    (id: string, input: Partial<StoredDocument>): ActionResult<StoredDocument> => {
      if (!can('manage_documents')) {
        return { ok: false, error: 'Autorisation insuffisante pour modifier ce document.' };
      }
      const target = db.documents.find((d) => d.id === id);
      if (!target) return { ok: false, error: 'Document introuvable.' };
      const updated: StoredDocument = {
        ...target,
        ...input,
        id: target.id,
        updatedAt: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        documents: prev.documents.map((d) => (d.id === id ? updated : d)),
        activityLogs: appendLog(
          prev,
          'UPDATE',
          'Document',
          updated.documentCode,
          `Document mis à jour (${updated.category} · ${updated.status}).`,
        ),
      }));
      pushToast('success', `Document « ${updated.title} » mis à jour.`);
      return { ok: true, data: updated };
    },
    [appendLog, can, db.documents, pushToast],
  );

  const deleteDocument = useCallback(
    (id: string): ActionResult => {
      if (!can('delete_documents')) {
        return { ok: false, error: 'Autorisation insuffisante pour supprimer un document.' };
      }
      const target = db.documents.find((d) => d.id === id);
      if (!target) return { ok: false, error: 'Document introuvable.' };
      if (target.storageKind === 'indexeddb') {
        void deleteFileBlob(id);
      }
      setDb((prev) => ({
        ...prev,
        documents: prev.documents.filter((d) => d.id !== id),
        activityLogs: appendLog(
          prev,
          'DELETE',
          'Document',
          target.documentCode,
          `${target.title} supprimé du stockage.`,
        ),
      }));
      pushToast('info', `Document « ${target.title} » supprimé.`);
      return { ok: true };
    },
    [appendLog, can, db.documents, pushToast],
  );

  // ---------------- MULTI-USERS & RBAC ----------------
  const addUser = useCallback(
    (
      input: Omit<AppUser, 'id' | 'userCode' | 'createdAt' | 'updatedAt' | 'lastActiveAt'>,
    ): ActionResult<AppUser> => {
      if (!can('manage_users')) {
        return { ok: false, error: 'Seul un administrateur peut créer un compte utilisateur.' };
      }
      const normalizedEmail = input.email.trim().toLowerCase();
      if (db.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
        return { ok: false, error: 'Un compte utilisateur avec cette adresse e-mail existe déjà.' };
      }
      const now = new Date().toISOString();
      const maxNum = db.users.reduce((max, u) => {
        const m = u.userCode.match(/(\d+)$/);
        return Math.max(max, m ? Number(m[1]) : 0);
      }, 0);
      const created: AppUser = {
        ...input,
        email: input.email.trim(),
        id: createId('usr'),
        userCode: `USR-${String(maxNum + 1).padStart(3, '0')}`,
        lastActiveAt: '',
        createdAt: now,
        updatedAt: now,
      };
      setDb((prev) => ({
        ...prev,
        users: [...prev.users, created],
        activityLogs: appendLog(
          prev,
          'CREATE',
          'Utilisateur',
          created.fullName,
          `Compte créé (${created.role === 'admin' ? 'Administrateur' : created.role === 'manager' ? 'Manager' : 'Employé'}).`,
        ),
      }));
      pushToast('success', `Compte utilisateur « ${created.fullName} » créé.`);
      return { ok: true, data: created };
    },
    [appendLog, can, db.users, pushToast],
  );

  const updateUser = useCallback(
    (id: string, input: Partial<AppUser>): ActionResult<AppUser> => {
      if (!can('manage_users')) {
        return { ok: false, error: 'Seul un administrateur peut modifier un compte utilisateur.' };
      }
      const target = db.users.find((u) => u.id === id);
      if (!target) return { ok: false, error: 'Utilisateur introuvable.' };

      if (input.email) {
        const normalized = input.email.trim().toLowerCase();
        if (db.users.some((u) => u.id !== id && u.email.toLowerCase() === normalized)) {
          return { ok: false, error: 'Cette adresse e-mail est déjà utilisée par un autre compte.' };
        }
      }

      const nextRole = input.role ?? target.role;
      const nextStatus = input.status ?? target.status;
      const activeAdminsCount = db.users.filter(
        (u) => u.role === 'admin' && u.status === 'Actif',
      ).length;
      if (
        target.role === 'admin' &&
        target.status === 'Actif' &&
        (nextRole !== 'admin' || nextStatus !== 'Actif') &&
        activeAdminsCount <= 1
      ) {
        return {
          ok: false,
          error: 'Impossible de modifier le rôle ou le statut du dernier administrateur actif.',
        };
      }

      const now = new Date().toISOString();
      const updated: AppUser = {
        ...target,
        ...input,
        id: target.id,
        updatedAt: now,
      };
      setDb((prev) => {
        const nextProfile =
          prev.profile.id === id
            ? {
                ...prev.profile,
                fullName: updated.fullName,
                email: updated.email,
                phone: updated.phone,
                role: updated.role,
                avatarUrl: updated.avatarUrl,
                updatedAt: now,
              }
            : prev.profile;
        return {
          ...prev,
          profile: nextProfile,
          users: prev.users.map((u) => (u.id === id ? updated : u)),
          activityLogs: appendLog(
            prev,
            'UPDATE',
            'Utilisateur',
            updated.fullName,
            `Compte mis à jour (${updated.role === 'admin' ? 'Administrateur' : updated.role === 'manager' ? 'Manager' : 'Employé'} · ${updated.status}).`,
          ),
        };
      });
      pushToast('success', `Compte « ${updated.fullName} » mis à jour.`);
      return { ok: true, data: updated };
    },
    [appendLog, can, db.users, pushToast],
  );

  const deleteUser = useCallback(
    (id: string): ActionResult => {
      if (!can('manage_users')) {
        return { ok: false, error: 'Seul un administrateur peut supprimer un compte utilisateur.' };
      }
      const target = db.users.find((u) => u.id === id);
      if (!target) return { ok: false, error: 'Utilisateur introuvable.' };

      const activeAdmins = db.users.filter((u) => u.role === 'admin' && u.status === 'Actif');
      if (target.role === 'admin' && target.status === 'Actif' && activeAdmins.length <= 1) {
        return {
          ok: false,
          error: 'Impossible de supprimer le dernier administrateur actif.',
        };
      }

      const now = new Date().toISOString();
      setDb((prev) => {
        const remaining = prev.users.filter((u) => u.id !== id);
        let nextProfile = prev.profile;
        if (prev.profile.id === id) {
          const fallback =
            remaining.find((u) => u.role === 'admin' && u.status === 'Actif') || remaining[0];
          if (fallback) {
            nextProfile = {
              id: fallback.id,
              fullName: fallback.fullName,
              email: fallback.email,
              role: fallback.role,
              avatarUrl: fallback.avatarUrl,
              phone: fallback.phone,
              updatedAt: now,
            };
          }
        }
        return {
          ...prev,
          profile: nextProfile,
          users: remaining,
          activityLogs: appendLog(
            prev,
            'DELETE',
            'Utilisateur',
            target.fullName,
            `Compte ${target.userCode} supprimé.`,
          ),
        };
      });
      pushToast('info', `Compte « ${target.fullName} » supprimé.`);
      return { ok: true };
    },
    [appendLog, can, db.users, pushToast],
  );

  const switchActiveUser = useCallback(
    (userId: string): ActionResult<AppUser> => {
      const target = db.users.find((u) => u.id === userId);
      if (!target) return { ok: false, error: 'Compte utilisateur introuvable.' };
      if (target.status === 'Suspendu') {
        return { ok: false, error: 'Ce compte est suspendu. Réactivez-le avant de vous y connecter.' };
      }
      const now = new Date().toISOString();
      const activated: AppUser = {
        ...target,
        status: 'Actif',
        lastActiveAt: now,
        updatedAt: now,
      };
      setDb((prev) => ({
        ...prev,
        profile: {
          id: activated.id,
          fullName: activated.fullName,
          email: activated.email,
          role: activated.role,
          avatarUrl: activated.avatarUrl,
          phone: activated.phone,
          updatedAt: now,
        },
        users: prev.users.map((u) => (u.id === userId ? activated : u)),
        activityLogs: appendLog(
          prev,
          'SETTINGS',
          'Utilisateur',
          activated.fullName,
          `Session ouverte en tant que ${activated.role === 'admin' ? 'Administrateur' : activated.role === 'manager' ? 'Manager' : 'Employé'}.`,
        ),
      }));
      pushToast(
        'success',
        `Session active : ${activated.fullName} (${activated.role === 'admin' ? 'Administrateur' : activated.role === 'manager' ? 'Manager' : 'Employé'}).`,
      );
      return { ok: true, data: activated };
    },
    [appendLog, db.users, pushToast],
  );

  const toggleRolePermission = useCallback(
    (role: UserRole, permission: Permission): ActionResult => {
      if (!can('manage_users')) {
        return { ok: false, error: 'Seul un administrateur peut modifier les permissions.' };
      }
      if (role === 'admin') {
        return { ok: false, error: 'Le rôle Administrateur conserve toujours l’accès complet.' };
      }
      if (permission === 'manage_users' || permission === 'manage_settings') {
        return {
          ok: false,
          error: 'Cette autorisation critique est strictement réservée aux Administrateurs.',
        };
      }
      setDb((prev) => {
        const currentList = prev.rolePermissions?.[role] ?? ROLE_PERMISSIONS[role];
        const has = currentList.includes(permission);
        const updatedList = has
          ? currentList.filter((p) => p !== permission)
          : [...currentList, permission];
        return {
          ...prev,
          rolePermissions: {
            ...prev.rolePermissions,
            [role]: updatedList,
          },
          activityLogs: appendLog(
            prev,
            'SETTINGS',
            'Utilisateur',
            role === 'manager' ? 'Rôle Manager' : 'Rôle Employé',
            `Permission « ${permission} » ${has ? 'retirée' : 'accordée'}.`,
          ),
        };
      });
      return { ok: true };
    },
    [appendLog, can],
  );

  const resetRolePermissions = useCallback((): ActionResult => {
    if (!can('manage_users')) {
      return { ok: false, error: 'Seul un administrateur peut réinitialiser la matrice.' };
    }
    setDb((prev) => ({
      ...prev,
      rolePermissions: createDefaultRolePermissions(),
      activityLogs: appendLog(
        prev,
        'SETTINGS',
        'Utilisateur',
        'Permissions',
        'Matrice des rôles réinitialisée aux valeurs par défaut.',
      ),
    }));
    pushToast('info', 'Permissions des rôles réinitialisées par défaut.');
    return { ok: true };
  }, [appendLog, can, pushToast]);

  // ---------------- AI ASSISTANT ----------------
  const appendAiMessage = useCallback(
    (message: Omit<AiMessage, 'id' | 'createdAt'>): AiMessage => {
      const created: AiMessage = {
        ...message,
        id: createId('aim'),
        createdAt: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        aiHistory: [...(prev.aiHistory || []), created].slice(-40),
      }));
      return created;
    },
    [],
  );

  const saveAiReport = useCallback(
    (report: AiExecutiveReport) => {
      setDb((prev) => ({
        ...prev,
        aiLastReport: report,
        activityLogs: appendLog(
          prev,
          'EXPORT',
          'Assistant IA',
          `Diagnostic (${report.periodLabel})`,
          `Score de santé global : ${Math.round(report.healthScore)}/100 (${report.healthLabel}).`,
        ),
      }));
    },
    [appendLog],
  );

  const clearAiHistory = useCallback(() => {
    setDb((prev) => ({
      ...prev,
      aiHistory: [],
    }));
    pushToast('info', 'Historique de conversation IA effacé.');
  }, [pushToast]);

  // ---------------- MARKETING CONTENT STUDIO ----------------
  const addMarketingContent = useCallback(
    (
      input: Omit<MarketingContentItem, 'id' | 'code' | 'createdAt' | 'updatedAt' | 'createdBy'>,
    ): ActionResult<MarketingContentItem> => {
      const now = new Date().toISOString();
      const year = new Date().getFullYear();
      const existing = db.marketingContents || [];
      const maxNum = existing.reduce((max, item) => {
        const m = item.code.match(/(\d+)$/);
        return Math.max(max, m ? Number(m[1]) : 0);
      }, 0);
      const created: MarketingContentItem = {
        ...input,
        id: createId('mkt'),
        code: `MKT-${year}-${String(maxNum + 1).padStart(3, '0')}`,
        createdBy: db.profile.fullName,
        createdAt: now,
        updatedAt: now,
      };
      setDb((prev) => ({
        ...prev,
        marketingContents: [created, ...(prev.marketingContents || [])],
        activityLogs: appendLog(
          prev,
          'CREATE',
          'Studio IA',
          created.code,
          `${created.type === 'social' ? 'Publication sociale' : created.type === 'seo' ? 'Contenu SEO' : 'Campagne publicitaire'} enregistrée : ${created.title}.`,
        ),
      }));
      pushToast('success', `Contenu ${created.code} sauvegardé dans la bibliothèque.`);
      return { ok: true, data: created };
    },
    [appendLog, db.marketingContents, db.profile.fullName, pushToast],
  );

  const updateMarketingContent = useCallback(
    (id: string, input: Partial<MarketingContentItem>): ActionResult<MarketingContentItem> => {
      const existing = db.marketingContents || [];
      const target = existing.find((item) => item.id === id);
      if (!target) return { ok: false, error: 'Contenu introuvable.' };
      const updated: MarketingContentItem = {
        ...target,
        ...input,
        id: target.id,
        updatedAt: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        marketingContents: (prev.marketingContents || []).map((item) =>
          item.id === id ? updated : item,
        ),
        activityLogs: appendLog(
          prev,
          'UPDATE',
          'Studio IA',
          updated.code,
          `Contenu mis à jour (${updated.status}).`,
        ),
      }));
      pushToast('success', `Contenu ${updated.code} mis à jour.`);
      return { ok: true, data: updated };
    },
    [appendLog, db.marketingContents, pushToast],
  );

  const deleteMarketingContent = useCallback(
    (id: string): ActionResult => {
      const existing = db.marketingContents || [];
      const target = existing.find((item) => item.id === id);
      if (!target) return { ok: false, error: 'Contenu introuvable.' };
      setDb((prev) => ({
        ...prev,
        marketingContents: (prev.marketingContents || []).filter((item) => item.id !== id),
        activityLogs: appendLog(
          prev,
          'DELETE',
          'Studio IA',
          target.code,
          `Contenu « ${target.title} » supprimé.`,
        ),
      }));
      pushToast('info', `Contenu ${target.code} supprimé.`);
      return { ok: true };
    },
    [appendLog, db.marketingContents, pushToast],
  );

  const liveNotifications = useMemo(
    () => buildLiveNotifications(db, can),
    [db, can],
  );

  const unreadNotificationsCount = useMemo(
    () => liveNotifications.filter((n) => !n.isRead).length,
    [liveNotifications],
  );

  // Trigger browser notifications once per session when explicitly enabled
  useEffect(() => {
    if (!db.settings.notificationsEnabled || !db.notificationPrefs?.browserAlerts) return;
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (Notification.permission !== 'granted') return;

    const storageKey = 'expert_digital_pushed_alerts_v1';
    let pushed: Set<string>;
    try {
      const raw = sessionStorage.getItem(storageKey);
      pushed = new Set(raw ? (JSON.parse(raw) as string[]) : []);
    } catch {
      pushed = new Set();
    }

    const candidates = liveNotifications.filter(
      (n) => !n.isRead && (n.severity === 'critical' || n.category === 'new_client'),
    );
    let added = false;
    for (const alert of candidates.slice(0, 3)) {
      if (pushed.has(alert.id)) continue;
      if (sendBrowserNotification(alert.title, alert.message)) {
        pushed.add(alert.id);
        added = true;
      }
    }
    if (added) {
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(Array.from(pushed).slice(-100)));
      } catch {
        // ignore quota errors
      }
    }
  }, [db.notificationPrefs?.browserAlerts, db.settings.notificationsEnabled, liveNotifications]);

  const markNotificationRead = useCallback((id: string) => {
    setDb((prev) => {
      const current = prev.notificationReadIds || [];
      if (current.includes(id)) return prev;
      return {
        ...prev,
        notificationReadIds: [...current, id].slice(-500),
      };
    });
  }, []);

  const markNotificationUnread = useCallback((id: string) => {
    setDb((prev) => ({
      ...prev,
      notificationReadIds: (prev.notificationReadIds || []).filter((x) => x !== id),
    }));
  }, []);

  const dismissNotification = useCallback(
    (id: string) => {
      setDb((prev) => {
        const dismissed = prev.notificationDismissedIds || [];
        if (dismissed.includes(id)) return prev;
        return {
          ...prev,
          notificationDismissedIds: [...dismissed, id].slice(-500),
        };
      });
      pushToast('info', 'Notification masquée.');
    },
    [pushToast],
  );

  const restoreDismissedNotifications = useCallback(() => {
    setDb((prev) => ({
      ...prev,
      notificationDismissedIds: [],
    }));
    pushToast('success', 'Notifications masquées restaurées.');
  }, [pushToast]);

  const updateNotificationPrefs = useCallback(
    (patch: Partial<NotificationPreferences>) => {
      setDb((prev) => ({
        ...prev,
        notificationPrefs: {
          ...(prev.notificationPrefs || createDefaultNotificationPrefs()),
          ...patch,
        },
      }));
      pushToast('success', 'Préférences de notifications mises à jour.');
    },
    [pushToast],
  );

  const addTask = useCallback(
    (
      input: Omit<TaskItem, 'id' | 'taskCode' | 'createdAt' | 'updatedAt'>,
    ): ActionResult<TaskItem> => {
      const title = input.title.trim();
      if (title.length < 2) {
        return { ok: false, error: 'Le titre de la tâche est requis (2 caractères min.).' };
      }
      const now = new Date().toISOString();
      const year = new Date().getFullYear();
      const existing = db.tasks || [];
      const maxNum = existing.reduce((max, t) => {
        const m = t.taskCode.match(/(\d+)$/);
        return Math.max(max, m ? Number(m[1]) : 0);
      }, 0);
      const created: TaskItem = {
        ...input,
        title,
        id: createId('tsk'),
        taskCode: `TSK-${year}-${String(maxNum + 1).padStart(3, '0')}`,
        createdAt: now,
        updatedAt: now,
      };
      setDb((prev) => ({
        ...prev,
        tasks: [created, ...(prev.tasks || [])],
        activityLogs: appendLog(
          prev,
          'CREATE',
          'Tâche',
          created.taskCode,
          `Tâche ajoutée : ${created.title}${created.dueDate ? ` (échéance ${created.dueDate})` : ''}.`,
        ),
      }));
      pushToast('success', `Tâche ${created.taskCode} créée.`);
      return { ok: true, data: created };
    },
    [appendLog, db.tasks, pushToast],
  );

  const updateTask = useCallback(
    (id: string, input: Partial<TaskItem>): ActionResult<TaskItem> => {
      const existing = db.tasks || [];
      const target = existing.find((t) => t.id === id);
      if (!target) return { ok: false, error: 'Tâche introuvable.' };
      const updated: TaskItem = {
        ...target,
        ...input,
        id: target.id,
        updatedAt: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        tasks: (prev.tasks || []).map((t) => (t.id === id ? updated : t)),
        activityLogs: appendLog(
          prev,
          'UPDATE',
          'Tâche',
          updated.taskCode,
          `Tâche mise à jour (${updated.status}).`,
        ),
      }));
      pushToast('success', `Tâche ${updated.taskCode} mise à jour.`);
      return { ok: true, data: updated };
    },
    [appendLog, db.tasks, pushToast],
  );

  const deleteTask = useCallback(
    (id: string): ActionResult => {
      const existing = db.tasks || [];
      const target = existing.find((t) => t.id === id);
      if (!target) return { ok: false, error: 'Tâche introuvable.' };
      setDb((prev) => ({
        ...prev,
        tasks: (prev.tasks || []).filter((t) => t.id !== id),
        activityLogs: appendLog(prev, 'DELETE', 'Tâche', target.taskCode, `Tâche supprimée : ${target.title}.`),
      }));
      pushToast('info', `Tâche ${target.taskCode} supprimée.`);
      return { ok: true };
    },
    [appendLog, db.tasks, pushToast],
  );

  const toggleTaskDone = useCallback(
    (id: string): ActionResult<TaskItem> => {
      const target = (db.tasks || []).find((t) => t.id === id);
      if (!target) return { ok: false, error: 'Tâche introuvable.' };
      const nextStatus: TaskItem['status'] = target.status === 'Terminée' ? 'À faire' : 'Terminée';
      return updateTask(id, { status: nextStatus });
    },
    [db.tasks, updateTask],
  );

  const markAllNotificationsRead = useCallback(() => {
    setDb((prev) => {
      const allLiveIds = liveNotifications.map((n) => n.id);
      const merged = Array.from(new Set([...(prev.notificationReadIds || []), ...allLiveIds])).slice(-500);
      return {
        ...prev,
        notificationReadIds: merged,
        activityLogs: prev.activityLogs.map((l) => ({ ...l, read: true })),
      };
    });
    pushToast('info', 'Toutes les notifications sont marquées comme lues.');
  }, [liveNotifications, pushToast]);

  const loadDemoData = useCallback(() => {
    setDb((prev) => buildSampleDatabase(prev));
    pushToast('info', 'Données d’exemple chargées (clairement marquées comme démonstration).');
  }, [pushToast]);

  const resetAllData = useCallback(() => {
    void clearAllFileBlobs();
    setDb(createEmptyDatabase());
    pushToast('info', 'Base locale et fichiers stockés réinitialisés à zéro.');
  }, [pushToast]);

  const exportDatabaseJson = useCallback(() => JSON.stringify(db, null, 2), [db]);

  const importDatabaseJson = useCallback(
    (jsonString: string): ActionResult => {
      if (!can('manage_settings')) {
        return { ok: false, error: 'Autorisation insuffisante pour importer une sauvegarde.' };
      }
      try {
        const parsed = JSON.parse(jsonString) as Partial<AppDatabase>;
        if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.packs)) {
          return { ok: false, error: 'Structure de fichier JSON invalide.' };
        }
        const empty = createEmptyDatabase();
        const nextProfile = { ...empty.profile, ...(parsed.profile || {}) };
        setDb({
          ...empty,
          ...parsed,
          profile: nextProfile,
          settings: { ...empty.settings, ...(parsed.settings || {}) },
          packs: parsed.packs,
          employees: Array.isArray(parsed.employees) ? parsed.employees : [],
          clients: Array.isArray(parsed.clients) ? parsed.clients : [],
          projects: Array.isArray(parsed.projects) ? parsed.projects : [],
          payments: Array.isArray(parsed.payments) ? parsed.payments : [],
          events: Array.isArray(parsed.events) ? parsed.events : [],
          quotes: Array.isArray(parsed.quotes) ? parsed.quotes : [],
          invoices: Array.isArray(parsed.invoices) ? parsed.invoices : [],
          expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
          revenues: Array.isArray(parsed.revenues) ? parsed.revenues : [],
          documents: Array.isArray(parsed.documents) ? parsed.documents : [],
          users:
            Array.isArray(parsed.users) && parsed.users.length > 0
              ? parsed.users
              : [createPrimaryAdminUser(nextProfile)],
          rolePermissions: parsed.rolePermissions
            ? {
                admin: [...ROLE_PERMISSIONS.admin],
                manager: Array.isArray(parsed.rolePermissions.manager)
                  ? parsed.rolePermissions.manager.filter(
                      (p) => p !== 'manage_users' && p !== 'manage_settings',
                    )
                  : [...ROLE_PERMISSIONS.manager],
                employee: Array.isArray(parsed.rolePermissions.employee)
                  ? parsed.rolePermissions.employee.filter(
                      (p) => p !== 'manage_users' && p !== 'manage_settings',
                    )
                  : [...ROLE_PERMISSIONS.employee],
              }
            : createDefaultRolePermissions(),
          aiHistory: Array.isArray(parsed.aiHistory) ? parsed.aiHistory : [],
          aiLastReport:
            parsed.aiLastReport && typeof parsed.aiLastReport === 'object'
              ? parsed.aiLastReport
              : null,
          marketingContents: Array.isArray(parsed.marketingContents)
            ? parsed.marketingContents
            : [],
          tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
          notificationPrefs: {
            ...createDefaultNotificationPrefs(),
            ...(parsed.notificationPrefs || {}),
          },
          notificationReadIds: Array.isArray(parsed.notificationReadIds)
            ? parsed.notificationReadIds
            : [],
          notificationDismissedIds: Array.isArray(parsed.notificationDismissedIds)
            ? parsed.notificationDismissedIds
            : [],
          activityLogs: Array.isArray(parsed.activityLogs) ? parsed.activityLogs : [],
        });
        pushToast('success', 'Sauvegarde restaurée avec succès.');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Le fichier JSON n’a pas pu être analysé.' };
      }
    },
    [can, pushToast],
  );

  const batchImportEntities = useCallback(
    (
      entity: ImportEntityKey,
      rows: ValidatedImportRow[],
      sourceFileName: string,
    ): ActionResult<{ created: number; updated: number; skipped: number }> => {
      const permMap: Record<ImportEntityKey, Permission> = {
        clients: 'manage_clients',
        employees: 'manage_employees',
        payments: 'manage_payments',
        expenses: 'manage_finances',
        revenues: 'manage_finances',
        events: 'manage_events',
        packs: 'manage_packs',
        projects: 'manage_projects',
      };
      if (!can(permMap[entity])) {
        return {
          ok: false,
          error: 'Autorisation insuffisante pour importer des données dans ce module.',
        };
      }

      const actionable = rows.filter(
        (r) => (r.status === 'valid' || r.status === 'update') && r.data !== null,
      );
      if (actionable.length === 0) {
        return {
          ok: false,
          error: 'Aucune ligne valide ou à mettre à jour n’a été trouvée.',
        };
      }

      let createdCount = 0;
      let updatedCount = 0;
      const skippedCount = rows.length - actionable.length;
      const now = new Date().toISOString();
      const year = new Date().getFullYear();

      const extractMaxNum = (codes: string[]) =>
        codes.reduce((max, code) => {
          const m = code.match(/(\d+)$/);
          return Math.max(max, m ? Number(m[1]) : 0);
        }, 0);

      setDb((prev) => {
        let nextClients = prev.clients;
        let nextEmployees = prev.employees;
        let nextPayments = prev.payments;
        let nextInvoices = prev.invoices;
        let nextExpenses = prev.expenses;
        let nextRevenues = prev.revenues;
        let nextEvents = prev.events;
        let nextPacks = prev.packs;
        let nextProjects = prev.projects;

        if (entity === 'clients') {
          let seq = extractMaxNum(prev.clients.map((c) => c.clientCode));
          const additions: Client[] = [];
          const updates = new Map<string, Partial<Client>>();
          for (const r of actionable) {
            const payload = r.data as Omit<Client, 'id' | 'clientCode' | 'createdAt' | 'updatedAt'>;
            if (r.status === 'update' && r.existingId) {
              updates.set(r.existingId, payload);
              updatedCount++;
            } else {
              seq++;
              additions.push({
                ...payload,
                id: createId('cli'),
                clientCode: `ED-CLT-${String(seq).padStart(3, '0')}`,
                createdAt: now,
                updatedAt: now,
              });
              createdCount++;
            }
          }
          nextClients = [
            ...additions.reverse(),
            ...prev.clients.map((c) =>
              updates.has(c.id)
                ? { ...c, ...updates.get(c.id)!, id: c.id, updatedAt: now }
                : c,
            ),
          ];
        } else if (entity === 'employees') {
          let seq = extractMaxNum(prev.employees.map((e) => e.employeeCode));
          const additions: Employee[] = [];
          const updates = new Map<string, Partial<Employee>>();
          for (const r of actionable) {
            const payload = r.data as Omit<
              Employee,
              'id' | 'employeeCode' | 'createdAt' | 'updatedAt'
            >;
            if (r.status === 'update' && r.existingId) {
              updates.set(r.existingId, payload);
              updatedCount++;
            } else {
              seq++;
              additions.push({
                ...payload,
                id: createId('emp'),
                employeeCode: `ED-EMP-${String(seq).padStart(3, '0')}`,
                createdAt: now,
                updatedAt: now,
              });
              createdCount++;
            }
          }
          nextEmployees = [
            ...additions.reverse(),
            ...prev.employees.map((e) =>
              updates.has(e.id)
                ? { ...e, ...updates.get(e.id)!, id: e.id, updatedAt: now }
                : e,
            ),
          ];
        } else if (entity === 'payments') {
          let seq = extractMaxNum(prev.payments.map((p) => p.reference));
          const additions: Payment[] = [];
          const touchedClients = new Set<string>();
          for (const r of actionable) {
            const payload = r.data as Omit<Payment, 'id' | 'reference' | 'createdAt'>;
            seq++;
            const newPay: Payment = {
              ...payload,
              id: createId('pay'),
              reference: `PAY-${year}-${String(seq).padStart(3, '0')}`,
              createdAt: now,
            };
            additions.push(newPay);
            touchedClients.add(newPay.clientId);
            if (newPay.status === 'Payé' || newPay.status === 'Partiel') {
              nextInvoices = applyInvoicePaymentDelta(nextInvoices, newPay.invoiceId, newPay.amount);
            }
            createdCount++;
          }
          nextPayments = [...additions.reverse(), ...prev.payments];
          for (const cid of touchedClients) {
            nextClients = syncClientPaymentStatus(nextClients, cid, nextPayments, nextInvoices);
          }
        } else if (entity === 'expenses') {
          let seq = extractMaxNum(prev.expenses.map((ex) => ex.reference));
          const additions: Expense[] = [];
          for (const r of actionable) {
            const payload = r.data as Omit<
              Expense,
              'id' | 'reference' | 'createdAt' | 'updatedAt'
            >;
            seq++;
            additions.push({
              ...payload,
              id: createId('exp'),
              reference: `DEP-${year}-${String(seq).padStart(3, '0')}`,
              createdAt: now,
              updatedAt: now,
            });
            createdCount++;
          }
          nextExpenses = [...additions.reverse(), ...prev.expenses];
        } else if (entity === 'revenues') {
          let seq = extractMaxNum(prev.revenues.map((rv) => rv.reference));
          const additions: RevenueEntry[] = [];
          for (const r of actionable) {
            const payload = r.data as Omit<
              RevenueEntry,
              'id' | 'reference' | 'createdAt' | 'updatedAt'
            >;
            seq++;
            additions.push({
              ...payload,
              id: createId('rev'),
              reference: `REV-${year}-${String(seq).padStart(3, '0')}`,
              createdAt: now,
              updatedAt: now,
            });
            createdCount++;
          }
          nextRevenues = [...additions.reverse(), ...prev.revenues];
        } else if (entity === 'events') {
          let seq = extractMaxNum(prev.events.map((ev) => ev.eventCode));
          const additions: CalendarEvent[] = [];
          for (const r of actionable) {
            const payload = r.data as Omit<
              CalendarEvent,
              'id' | 'eventCode' | 'createdAt' | 'updatedAt'
            >;
            seq++;
            additions.push({
              ...payload,
              id: createId('evt'),
              eventCode: `ED-EVT-${String(seq).padStart(3, '0')}`,
              createdAt: now,
              updatedAt: now,
            });
            createdCount++;
          }
          nextEvents = [...additions.reverse(), ...prev.events];
        } else if (entity === 'packs') {
          const additions: Pack[] = [];
          const updates = new Map<string, Partial<Pack>>();
          let order = prev.packs.length;
          for (const r of actionable) {
            const payload = r.data as Omit<Pack, 'id' | 'createdAt' | 'updatedAt' | 'sortOrder'>;
            if (r.status === 'update' && r.existingId) {
              updates.set(r.existingId, payload);
              updatedCount++;
            } else {
              order++;
              additions.push({
                ...payload,
                id: createId('pack'),
                sortOrder: order,
                createdAt: now,
                updatedAt: now,
              });
              createdCount++;
            }
          }
          nextPacks = [
            ...prev.packs.map((p) =>
              updates.has(p.id)
                ? { ...p, ...updates.get(p.id)!, id: p.id, updatedAt: now }
                : p,
            ),
            ...additions,
          ];
        } else if (entity === 'projects') {
          let seq = extractMaxNum(prev.projects.map((pr) => pr.projectCode));
          const additions: Project[] = [];
          for (const r of actionable) {
            const payload = r.data as Omit<
              Project,
              'id' | 'projectCode' | 'createdAt' | 'updatedAt'
            >;
            seq++;
            additions.push({
              ...payload,
              id: createId('prj'),
              projectCode: `ED-PRJ-${String(seq).padStart(3, '0')}`,
              createdAt: now,
              updatedAt: now,
            });
            createdCount++;
          }
          nextProjects = [...additions.reverse(), ...prev.projects];
        }

        const labelMap: Record<ImportEntityKey, string> = {
          clients: 'Clients',
          employees: 'Personnel',
          payments: 'Paiements',
          expenses: 'Dépenses',
          revenues: 'Revenus',
          events: 'Calendrier',
          packs: 'Packs',
          projects: 'Projets',
        };

        return {
          ...prev,
          isDemoData: false,
          clients: nextClients,
          employees: nextEmployees,
          payments: nextPayments,
          invoices: nextInvoices,
          expenses: nextExpenses,
          revenues: nextRevenues,
          events: nextEvents,
          packs: nextPacks,
          projects: nextProjects,
          activityLogs: appendLog(
            prev,
            'CREATE',
            'Import / Export',
            `${labelMap[entity]} (${sourceFileName})`,
            `Import Excel/CSV terminé : ${createdCount} créé(s), ${updatedCount} mis à jour, ${skippedCount} ignoré(s).`,
          ),
        };
      });

      const summary = `${createdCount} ajouté(s)${updatedCount > 0 ? `, ${updatedCount} mis à jour` : ''}${skippedCount > 0 ? `, ${skippedCount} ignoré(s)` : ''}.`;
      pushToast('success', `Import terminé : ${summary}`);
      return { ok: true, data: { created: createdCount, updated: updatedCount, skipped: skippedCount } };
    },
    [appendLog, applyInvoicePaymentDelta, can, pushToast, syncClientPaymentStatus],
  );

  const value = useMemo<AppDataContextValue>(
    () => ({
      db,
      activeRoute,
      setActiveRoute,
      pendingPackForNewClient,
      setPendingPackForNewClient,
      selectedClientIdFromSearch,
      setSelectedClientIdFromSearch,
      selectedEmployeeIdFromSearch,
      setSelectedEmployeeIdFromSearch,
      selectedEventIdFromSearch,
      setSelectedEventIdFromSearch,
      selectedQuoteIdFromSearch,
      setSelectedQuoteIdFromSearch,
      selectedInvoiceIdFromSearch,
      setSelectedInvoiceIdFromSearch,
      selectedPaymentIdFromSearch,
      setSelectedPaymentIdFromSearch,
      selectedDocumentIdFromSearch,
      setSelectedDocumentIdFromSearch,
      isSupabaseReady: isSupabaseConfigured,
      can,
      toasts,
      pushToast,
      dismissToast,
      addEmployee,
      updateEmployee,
      deleteEmployee,
      addClient,
      updateClient,
      deleteClient,
      addPack,
      updatePack,
      deletePack,
      addProject,
      updateProject,
      deleteProject,
      addPayment,
      updatePayment,
      deletePayment,
      addEvent,
      updateEvent,
      deleteEvent,
      addQuote,
      updateQuote,
      deleteQuote,
      duplicateQuote,
      addInvoice,
      updateInvoice,
      deleteInvoice,
      duplicateInvoice,
      convertQuoteToInvoice,
      recordInvoicePayment,
      addExpense,
      updateExpense,
      deleteExpense,
      generateMonthlyPayrollExpense,
      addRevenue,
      updateRevenue,
      deleteRevenue,
      addDocument,
      updateDocument,
      deleteDocument,
      addUser,
      updateUser,
      deleteUser,
      switchActiveUser,
      toggleRolePermission,
      resetRolePermissions,
      appendAiMessage,
      saveAiReport,
      clearAiHistory,
      addMarketingContent,
      updateMarketingContent,
      deleteMarketingContent,
      updateSettings,
      updateProfile,
      switchRole,
      markAllNotificationsRead,
      logActivity,
      loadDemoData,
      resetAllData,
      importDatabaseJson,
      exportDatabaseJson,
      batchImportEntities,
      liveNotifications,
      unreadNotificationsCount,
      markNotificationRead,
      markNotificationUnread,
      dismissNotification,
      restoreDismissedNotifications,
      updateNotificationPrefs,
      addTask,
      updateTask,
      deleteTask,
      toggleTaskDone,
    }),
    [
      db,
      activeRoute,
      pendingPackForNewClient,
      selectedClientIdFromSearch,
      selectedEmployeeIdFromSearch,
      selectedEventIdFromSearch,
      selectedQuoteIdFromSearch,
      selectedInvoiceIdFromSearch,
      selectedPaymentIdFromSearch,
      selectedDocumentIdFromSearch,
      can,
      toasts,
      pushToast,
      dismissToast,
      addEmployee,
      updateEmployee,
      deleteEmployee,
      addClient,
      updateClient,
      deleteClient,
      addPack,
      updatePack,
      deletePack,
      addProject,
      updateProject,
      deleteProject,
      addPayment,
      updatePayment,
      deletePayment,
      addEvent,
      updateEvent,
      deleteEvent,
      addQuote,
      updateQuote,
      deleteQuote,
      duplicateQuote,
      addInvoice,
      updateInvoice,
      deleteInvoice,
      duplicateInvoice,
      convertQuoteToInvoice,
      recordInvoicePayment,
      addExpense,
      updateExpense,
      deleteExpense,
      generateMonthlyPayrollExpense,
      addRevenue,
      updateRevenue,
      deleteRevenue,
      addDocument,
      updateDocument,
      deleteDocument,
      addUser,
      updateUser,
      deleteUser,
      switchActiveUser,
      toggleRolePermission,
      resetRolePermissions,
      appendAiMessage,
      saveAiReport,
      clearAiHistory,
      addMarketingContent,
      updateMarketingContent,
      deleteMarketingContent,
      updateSettings,
      updateProfile,
      switchRole,
      markAllNotificationsRead,
      logActivity,
      loadDemoData,
      resetAllData,
      importDatabaseJson,
      exportDatabaseJson,
      batchImportEntities,
      liveNotifications,
      unreadNotificationsCount,
      markNotificationRead,
      markNotificationUnread,
      dismissNotification,
      restoreDismissedNotifications,
      updateNotificationPrefs,
      addTask,
      updateTask,
      deleteTask,
      toggleTaskDone,
    ],
  );

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
};

export function useAppData(): AppDataContextValue {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData must be used inside AppDataProvider');
  return ctx;
}
