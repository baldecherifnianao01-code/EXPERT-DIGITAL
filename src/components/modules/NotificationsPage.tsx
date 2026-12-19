import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  BellOff,
  CalendarClock,
  Check,
  CheckCheck,
  CheckSquare,
  Edit3,
  Eye,
  EyeOff,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Settings2,
  Square,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useAppData } from '../../hooks/useAppData.tsx';
import type {
  AppNotification,
  NotificationCategory,
  NotificationSeverity,
  TaskItem,
  TaskPriority,
  TaskStatus,
} from '../../types/index.ts';
import { calculateQuoteTotals, formatCurrency, formatDate } from '../../utils/formatters.ts';
import {
  NOTIFICATION_CATEGORY_LABELS,
  NOTIFICATION_SEVERITY_LABELS,
  getBrowserNotificationPermission,
  sendBrowserNotification,
} from '../../utils/notifications.ts';
import { ConfirmModal, Modal } from '../ui/Modal.tsx';
import { StatusLabel } from '../ui/StatusLabel.tsx';

type PageTab = 'alerts' | 'tasks' | 'prefs';

const TASK_PRIORITIES: TaskPriority[] = ['Basse', 'Normale', 'Haute', 'Urgente'];
const TASK_STATUSES: TaskStatus[] = ['À faire', 'En cours', 'Terminée'];

interface TaskFormState {
  title: string;
  description: string;
  dueDate: string;
  priority: TaskPriority;
  status: TaskStatus;
  clientId: string;
  assignedEmployeeId: string;
}

const EMPTY_TASK_FORM: TaskFormState = {
  title: '',
  description: '',
  dueDate: new Date().toISOString().slice(0, 10),
  priority: 'Normale',
  status: 'À faire',
  clientId: '',
  assignedEmployeeId: '',
};

export const NotificationsPage: React.FC = () => {
  const {
    db,
    can,
    setActiveRoute,
    setSelectedClientIdFromSearch,
    setSelectedInvoiceIdFromSearch,
    setSelectedEventIdFromSearch,
    setSelectedQuoteIdFromSearch,
    liveNotifications,
    unreadNotificationsCount,
    markNotificationRead,
    markNotificationUnread,
    markAllNotificationsRead,
    dismissNotification,
    restoreDismissedNotifications,
    updateNotificationPrefs,
    updateSettings,
    addTask,
    updateTask,
    deleteTask,
    toggleTaskDone,
    pushToast,
  } = useAppData();

  const [tab, setTab] = useState<PageTab>('alerts');

  // Alert filters
  const [catFilter, setCatFilter] = useState<'all' | NotificationCategory>('all');
  const [sevFilter, setSevFilter] = useState<'all' | NotificationSeverity>('all');
  const [readFilter, setReadFilter] = useState<'all' | 'unread' | 'read'>('all');

  // Task filters & modal
  const [taskFilter, setTaskFilter] = useState<'all' | 'open' | 'overdue' | 'done'>('open');
  const [taskSearch, setTaskSearch] = useState('');
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [taskForm, setTaskForm] = useState<TaskFormState>(EMPTY_TASK_FORM);
  const [taskError, setTaskError] = useState('');
  const [taskToDelete, setTaskToDelete] = useState<TaskItem | null>(null);

  // Browser permission state
  const [browserPerm, setBrowserPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    getBrowserNotificationPermission(),
  );

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const currency = db.settings.currency;
  const prefs = db.notificationPrefs;

  // --- Computed KPIs ---
  const unpaidInvoicesSummary = useMemo(() => {
    if (!can('view_financials')) return { count: 0, total: 0 };
    const unpaid = db.invoices.filter(
      (i) => i.status !== 'Payée' && i.status !== 'Annulée' && i.status !== 'Brouillon',
    );
    const total = unpaid.reduce((sum, inv) => {
      const t = calculateQuoteTotals(inv.items, inv.globalDiscountPercent, inv.taxRate).totalTTC;
      return sum + Math.max(0, t - (inv.amountPaid || 0));
    }, 0);
    return { count: unpaid.filter((i) => {
      const t = calculateQuoteTotals(i.items, i.globalDiscountPercent, i.taxRate).totalTTC;
      return t - (i.amountPaid || 0) > 0.01;
    }).length, total };
  }, [can, db.invoices]);

  const deadlineAlertsCount = useMemo(
    () => liveNotifications.filter((n) => n.category === 'deadline').length,
    [liveNotifications],
  );

  const openTasksCount = useMemo(
    () => (db.tasks || []).filter((t) => t.status !== 'Terminée').length,
    [db.tasks],
  );

  const dismissedCount = (db.notificationDismissedIds || []).length;

  // --- Filtered Alerts ---
  const filteredAlerts = useMemo(() => {
    return liveNotifications.filter((n) => {
      if (catFilter !== 'all' && n.category !== catFilter) return false;
      if (sevFilter !== 'all' && n.severity !== sevFilter) return false;
      if (readFilter === 'unread' && n.isRead) return false;
      if (readFilter === 'read' && !n.isRead) return false;
      return true;
    });
  }, [liveNotifications, catFilter, sevFilter, readFilter]);

  // --- Filtered Tasks ---
  const filteredTasks = useMemo(() => {
    const q = taskSearch.trim().toLowerCase();
    return (db.tasks || [])
      .filter((t) => {
        const isOverdue = t.status !== 'Terminée' && Boolean(t.dueDate) && t.dueDate < todayIso;
        if (taskFilter === 'open' && t.status === 'Terminée') return false;
        if (taskFilter === 'overdue' && !isOverdue) return false;
        if (taskFilter === 'done' && t.status !== 'Terminée') return false;
        if (q) {
          const cli = db.clients.find((c) => c.id === t.clientId);
          const emp = db.employees.find((e) => e.id === t.assignedEmployeeId);
          const hay = `${t.taskCode} ${t.title} ${t.description} ${t.priority} ${cli?.companyName || ''} ${emp ? `${emp.firstName} ${emp.lastName}` : ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.status === 'Terminée' && b.status !== 'Terminée') return 1;
        if (a.status !== 'Terminée' && b.status === 'Terminée') return -1;
        return (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31');
      });
  }, [db.tasks, db.clients, db.employees, taskFilter, taskSearch, todayIso]);

  // --- Handlers ---
  const handleNavigateFromAlert = (notif: AppNotification) => {
    markNotificationRead(notif.id);
    if (notif.category === 'task') {
      setTab('tasks');
      return;
    }
    if (notif.targetEntityId) {
      if (notif.targetRoute === 'clients') setSelectedClientIdFromSearch(notif.targetEntityId);
      else if (notif.targetRoute === 'invoices') setSelectedInvoiceIdFromSearch(notif.targetEntityId);
      else if (notif.targetRoute === 'calendar') setSelectedEventIdFromSearch(notif.targetEntityId);
      else if (notif.targetRoute === 'quotes') setSelectedQuoteIdFromSearch(notif.targetEntityId);
    }
    setActiveRoute(notif.targetRoute);
  };

  const openCreateTask = () => {
    setEditingTask(null);
    setTaskForm(EMPTY_TASK_FORM);
    setTaskError('');
    setTaskModalOpen(true);
  };

  const openEditTask = (task: TaskItem) => {
    setEditingTask(task);
    setTaskForm({
      title: task.title,
      description: task.description,
      dueDate: task.dueDate,
      priority: task.priority,
      status: task.status,
      clientId: task.clientId || '',
      assignedEmployeeId: task.assignedEmployeeId || '',
    });
    setTaskError('');
    setTaskModalOpen(true);
  };

  const handleSaveTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (taskForm.title.trim().length < 2) {
      setTaskError('Veuillez saisir un titre (2 caractères min.).');
      return;
    }
    const payload = {
      title: taskForm.title.trim(),
      description: taskForm.description.trim(),
      dueDate: taskForm.dueDate,
      priority: taskForm.priority,
      status: taskForm.status,
      clientId: taskForm.clientId || null,
      assignedEmployeeId: taskForm.assignedEmployeeId || null,
    };
    const res = editingTask ? updateTask(editingTask.id, payload) : addTask(payload);
    if (!res.ok) {
      setTaskError(res.error || 'Enregistrement impossible.');
      return;
    }
    setTaskModalOpen(false);
    setEditingTask(null);
  };

  const handleToggleBrowserAlerts = async () => {
    if (prefs.browserAlerts) {
      updateNotificationPrefs({ browserAlerts: false });
      return;
    }
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setBrowserPerm('unsupported');
      pushToast('error', 'Ce navigateur ne prend pas en charge les notifications bureau.');
      return;
    }
    let perm = Notification.permission;
    if (perm === 'default') {
      perm = await Notification.requestPermission();
    }
    setBrowserPerm(perm);
    if (perm === 'granted') {
      updateNotificationPrefs({ browserAlerts: true });
      sendBrowserNotification(
        db.settings.companyName || 'EXPERT DIGITAL',
        'Les notifications bureau sont maintenant activées.',
      );
    } else {
      pushToast('error', 'Autorisation refusée par le navigateur. Activez-la dans les paramètres du site.');
    }
  };

  const handleTestBrowserNotif = () => {
    const ok = sendBrowserNotification(
      `${db.settings.companyName} — Test`,
      'Vous recevrez vos alertes urgentes et nouveaux clients ici.',
    );
    if (ok) pushToast('success', 'Notification de test envoyée.');
    else pushToast('error', 'Activez et autorisez d’abord les notifications bureau.');
  };

  const renderCategoryIcon = (cat: NotificationCategory, sev: NotificationSeverity) => {
    const color =
      sev === 'critical'
        ? 'text-red-600 dark:text-red-400'
        : sev === 'warning'
          ? 'text-amber-600 dark:text-amber-400'
          : 'text-[#9A7B16] dark:text-[#D4AF37]';
    if (cat === 'new_client') return <UserPlus className={`h-4 w-4 shrink-0 ${color}`} />;
    if (cat === 'unpaid_invoice') return <Receipt className={`h-4 w-4 shrink-0 ${color}`} />;
    if (cat === 'task') return <CheckSquare className={`h-4 w-4 shrink-0 ${color}`} />;
    return <CalendarClock className={`h-4 w-4 shrink-0 ${color}`} />;
  };

  const inputClass =
    'w-full h-10 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white focus:border-[#D4AF37] outline-none';
  const labelClass = 'block text-xs font-medium text-[#374151] dark:text-[#CBD5E1] mb-1.5';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#111827] dark:text-white tracking-tight">
            Notifications & Tâches
          </h1>
          <p className="mt-1 text-sm text-[#6B7280] dark:text-[#94A3B8]">
            Suivez en temps réel les nouveaux clients, échéances, tâches d’équipe et factures impayées.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {unreadNotificationsCount > 0 && (
            <button
              type="button"
              onClick={markAllNotificationsRead}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs font-medium text-[#111827] dark:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] whitespace-nowrap shrink-0"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              Tout marquer lu
            </button>
          )}
          <button
            type="button"
            onClick={openCreateTask}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Nouvelle tâche
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-4">
          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Alertes non lues</p>
          <p className="mt-1 text-2xl font-mono font-bold text-[#9A7B16] dark:text-[#D4AF37] tabular-nums">
            {unreadNotificationsCount}
          </p>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-4">
          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Factures impayées</p>
          <p className="mt-1 text-2xl font-mono font-bold text-red-600 dark:text-red-400 tabular-nums">
            {unpaidInvoicesSummary.count}
          </p>
          {can('view_financials') && unpaidInvoicesSummary.total > 0 && (
            <p className="mt-0.5 text-[11px] font-mono text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
              Reste : {formatCurrency(unpaidInvoicesSummary.total, currency)}
            </p>
          )}
        </div>
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-4">
          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Échéances actives</p>
          <p className="mt-1 text-2xl font-mono font-bold text-[#111827] dark:text-white tabular-nums">
            {deadlineAlertsCount}
          </p>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-4">
          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Tâches ouvertes</p>
          <p className="mt-1 text-2xl font-mono font-bold text-[#111827] dark:text-white tabular-nums">
            {openTasksCount}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] w-fit">
        <button
          type="button"
          onClick={() => setTab('alerts')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
            tab === 'alerts'
              ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] font-semibold'
              : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
          }`}
        >
          <Bell className="h-3.5 w-3.5" />
          Centre d’alertes ({liveNotifications.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('tasks')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
            tab === 'tasks'
              ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] font-semibold'
              : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
          }`}
        >
          <CheckSquare className="h-3.5 w-3.5" />
          Tâches & rappels ({openTasksCount})
        </button>
        <button
          type="button"
          onClick={() => setTab('prefs')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
            tab === 'prefs'
              ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] font-semibold'
              : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
          }`}
        >
          <Settings2 className="h-3.5 w-3.5" />
          Préférences & règles
        </button>
      </div>

      {/* ===================== ALERTS TAB ===================== */}
      {tab === 'alerts' && (
        <div className="space-y-4">
          {!db.settings.notificationsEnabled && (
            <div className="rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-amber-900 dark:text-amber-300">
                <BellOff className="h-4 w-4 shrink-0" />
                <span>Les notifications sont actuellement désactivées globalement.</span>
              </div>
              <button
                type="button"
                onClick={() => updateSettings({ notificationsEnabled: true })}
                className="px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#111827] text-xs font-semibold whitespace-nowrap self-start sm:self-center"
              >
                Réactiver
              </button>
            </div>
          )}

          {/* Filter Bar */}
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value as 'all' | NotificationCategory)}
                className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white"
              >
                <option value="all">Toutes catégories</option>
                {(Object.keys(NOTIFICATION_CATEGORY_LABELS) as NotificationCategory[]).map((k) => (
                  <option key={k} value={k}>
                    {NOTIFICATION_CATEGORY_LABELS[k]}
                  </option>
                ))}
              </select>

              <select
                value={sevFilter}
                onChange={(e) => setSevFilter(e.target.value as 'all' | NotificationSeverity)}
                className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white"
              >
                <option value="all">Toutes priorités</option>
                <option value="critical">Critique</option>
                <option value="warning">Attention</option>
                <option value="info">Info</option>
              </select>

              <select
                value={readFilter}
                onChange={(e) => setReadFilter(e.target.value as 'all' | 'unread' | 'read')}
                className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white"
              >
                <option value="all">Toutes (lues & non lues)</option>
                <option value="unread">Non lues uniquement</option>
                <option value="read">Lues uniquement</option>
              </select>
            </div>

            {dismissedCount > 0 && (
              <button
                type="button"
                onClick={restoreDismissedNotifications}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9A7B16] dark:text-[#D4AF37] hover:underline whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restaurer les masquées ({dismissedCount})
              </button>
            )}
          </div>

          {/* Alerts List */}
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] divide-y divide-[#F3F4F6] dark:divide-[#1F2937] overflow-hidden">
            {filteredAlerts.length === 0 ? (
              <div className="py-12 px-6 text-center">
                <Check className="h-8 w-8 text-emerald-500 mx-auto mb-2" />
                <p className="text-sm font-semibold text-[#111827] dark:text-white">
                  Aucune notification ne correspond à vos filtres
                </p>
                <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                  Les nouveaux clients, échéances, tâches urgentes et factures impayées apparaîtront automatiquement ici.
                </p>
              </div>
            ) : (
              filteredAlerts.map((notif) => (
                <div
                  key={notif.id}
                  className={`p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 transition-colors border-l-[3px] ${
                    notif.isRead
                      ? 'border-l-transparent opacity-75'
                      : notif.severity === 'critical'
                        ? 'border-l-red-500 bg-red-50/30 dark:bg-red-500/[0.04]'
                        : notif.severity === 'warning'
                          ? 'border-l-amber-500 bg-amber-50/25 dark:bg-amber-500/[0.04]'
                          : 'border-l-[#D4AF37] bg-[#D4AF37]/[0.04]'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="mt-0.5">{renderCategoryIcon(notif.category, notif.severity)}</div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <p className="text-sm font-semibold text-[#111827] dark:text-white">
                          {notif.title}
                        </p>
                        <StatusLabel status={NOTIFICATION_SEVERITY_LABELS[notif.severity]} />
                        <span className="text-[11px] text-[#6B7280] dark:text-[#94A3B8]">
                          {NOTIFICATION_CATEGORY_LABELS[notif.category]}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#4B5563] dark:text-[#CBD5E1]">
                        {notif.message}
                      </p>
                      <p className="mt-1 text-[11px] text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
                        Date clé : {formatDate(notif.date, db.settings.timezone)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 pl-7 md:pl-0">
                    {notif.amountLabel && (
                      <span className="text-sm font-mono font-bold text-[#111827] dark:text-[#D4AF37] tabular-nums mr-1">
                        {notif.amountLabel}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleNavigateFromAlert(notif)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#111827] text-white dark:bg-[#D4AF37] dark:text-[#111827] text-xs font-semibold whitespace-nowrap"
                    >
                      {notif.actionLabel}
                      <ArrowRight className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      title={notif.isRead ? 'Marquer non lue' : 'Marquer lue'}
                      onClick={() =>
                        notif.isRead
                          ? markNotificationUnread(notif.id)
                          : markNotificationRead(notif.id)
                      }
                      className="p-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                    >
                      {notif.isRead ? <Eye className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      type="button"
                      title="Masquer cette alerte"
                      onClick={() => dismissNotification(notif.id)}
                      className="p-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-[#6B7280] dark:text-[#94A3B8] hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10"
                    >
                      <EyeOff className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ===================== TASKS TAB ===================== */}
      {tab === 'tasks' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'open', label: 'Ouvertes' },
                  { id: 'overdue', label: 'En retard' },
                  { id: 'done', label: 'Terminées' },
                  { id: 'all', label: 'Toutes' },
                ] as { id: 'all' | 'open' | 'overdue' | 'done'; label: string }[]
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTaskFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    taskFilter === f.id
                      ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] font-semibold'
                      : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="h-3.5 w-3.5 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={taskSearch}
                onChange={(e) => setTaskSearch(e.target.value)}
                placeholder="Rechercher une tâche..."
                className="w-full h-9 pl-8 pr-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white outline-none focus:border-[#D4AF37]"
              />
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] divide-y divide-[#F3F4F6] dark:divide-[#1F2937] overflow-hidden">
            {filteredTasks.length === 0 ? (
              <div className="py-12 px-6 text-center">
                <CheckSquare className="h-8 w-8 text-[#9CA3AF] mx-auto mb-2" />
                <p className="text-sm font-semibold text-[#111827] dark:text-white">
                  Aucune tâche dans cette vue
                </p>
                <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                  Créez une tâche avec une échéance pour déclencher automatiquement un rappel.
                </p>
                <button
                  type="button"
                  onClick={openCreateTask}
                  className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-xs font-semibold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Ajouter une tâche
                </button>
              </div>
            ) : (
              filteredTasks.map((task) => {
                const cli = db.clients.find((c) => c.id === task.clientId);
                const emp = db.employees.find((e) => e.id === task.assignedEmployeeId);
                const isDone = task.status === 'Terminée';
                const isOverdue = !isDone && Boolean(task.dueDate) && task.dueDate < todayIso;
                return (
                  <div
                    key={task.id}
                    className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F9FAFB] dark:hover:bg-[#1A2232]/40 transition-colors ${
                      isDone ? 'opacity-65' : ''
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => toggleTaskDone(task.id)}
                        aria-label={isDone ? 'Rouvrir la tâche' : 'Marquer comme terminée'}
                        className="mt-0.5 text-[#9A7B16] dark:text-[#D4AF37] hover:scale-105 transition-transform shrink-0"
                      >
                        {isDone ? (
                          <CheckSquare className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Square className="h-5 w-5" />
                        )}
                      </button>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span className="font-mono text-[11px] text-[#6B7280] dark:text-[#94A3B8]">
                            {task.taskCode}
                          </span>
                          <p
                            className={`text-sm font-semibold text-[#111827] dark:text-white ${
                              isDone ? 'line-through' : ''
                            }`}
                          >
                            {task.title}
                          </p>
                          <StatusLabel status={task.status} />
                          <span
                            className={`text-[11px] font-semibold ${
                              task.priority === 'Urgente'
                                ? 'text-red-600 dark:text-red-400'
                                : task.priority === 'Haute'
                                  ? 'text-amber-700 dark:text-amber-400'
                                  : 'text-[#6B7280] dark:text-[#94A3B8]'
                            }`}
                          >
                            Priorité {task.priority}
                          </span>
                        </div>
                        {task.description && (
                          <p className="mt-1 text-xs text-[#4B5563] dark:text-[#CBD5E1]">
                            {task.description}
                          </p>
                        )}
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
                          {task.dueDate && (
                            <span className={isOverdue ? 'text-red-600 dark:text-red-400 font-semibold' : ''}>
                              Échéance : {formatDate(task.dueDate, db.settings.timezone)}
                              {isOverdue ? ' (en retard)' : ''}
                            </span>
                          )}
                          {cli && <span>Client : {cli.companyName}</span>}
                          {emp && <span>Assignée à : {emp.firstName} {emp.lastName}</span>}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 pl-8 sm:pl-0 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditTask(task)}
                        title="Modifier"
                        className="p-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setTaskToDelete(task)}
                        title="Supprimer"
                        className="p-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-[#6B7280] dark:text-[#94A3B8] hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ===================== PREFERENCES TAB ===================== */}
      {tab === 'prefs' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-6 space-y-5">
            <div>
              <h2 className="text-base font-semibold text-[#111827] dark:text-white">
                Catégories d’alertes surveillées
              </h2>
              <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                Activez ou désactivez chaque type de notification instantanément.
              </p>
            </div>

            <div className="space-y-3 divide-y divide-[#F3F4F6] dark:divide-[#1F2937]">
              <label className="flex items-center justify-between gap-4 pt-1 cursor-pointer">
                <div>
                  <p className="text-sm font-medium text-[#111827] dark:text-white">
                    Notifications globales
                  </p>
                  <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">
                    Afficher les compteurs et alertes dans l’en-tête.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={db.settings.notificationsEnabled}
                  onChange={(e) => updateSettings({ notificationsEnabled: e.target.checked })}
                  className="h-4 w-4 accent-[#D4AF37]"
                />
              </label>

              {(
                [
                  {
                    key: 'newClients',
                    title: 'Nouveaux clients',
                    desc: 'Alerter lors de l’ajout ou de l’import de nouveaux clients.',
                  },
                  {
                    key: 'deadlines',
                    title: 'Échéances & rendez-vous',
                    desc: 'Calendrier, livraisons projets, devis expirants et dépenses à payer.',
                  },
                  {
                    key: 'tasks',
                    title: 'Tâches & rappels',
                    desc: 'Tâches urgentes, à échéance proche ou en retard.',
                  },
                  {
                    key: 'unpaidInvoices',
                    title: 'Factures impayées',
                    desc: 'Factures en retard, partielles ou arrivant à échéance.',
                  },
                ] as { key: 'newClients' | 'deadlines' | 'tasks' | 'unpaidInvoices'; title: string; desc: string }[]
              ).map((item) => (
                <label key={item.key} className="flex items-center justify-between gap-4 pt-3 cursor-pointer">
                  <div>
                    <p className="text-sm font-medium text-[#111827] dark:text-white">{item.title}</p>
                    <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">{item.desc}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(prefs?.[item.key])}
                    onChange={(e) => updateNotificationPrefs({ [item.key]: e.target.checked })}
                    className="h-4 w-4 accent-[#D4AF37]"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-5">
            <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-6 space-y-4">
              <h2 className="text-base font-semibold text-[#111827] dark:text-white">
                Délais d’anticipation
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Échéances & factures à venir</label>
                  <select
                    value={prefs?.upcomingDays ?? 7}
                    onChange={(e) =>
                      updateNotificationPrefs({ upcomingDays: Number(e.target.value) })
                    }
                    className={inputClass}
                  >
                    <option value={3}>3 jours avant</option>
                    <option value={7}>7 jours avant</option>
                    <option value={14}>14 jours avant</option>
                    <option value={30}>30 jours avant</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Mise en avant nouveaux clients</label>
                  <select
                    value={prefs?.newClientDays ?? 7}
                    onChange={(e) =>
                      updateNotificationPrefs({ newClientDays: Number(e.target.value) })
                    }
                    className={inputClass}
                  >
                    <option value={1}>Aujourd’hui uniquement (24h)</option>
                    <option value={3}>3 derniers jours</option>
                    <option value={7}>7 derniers jours</option>
                    <option value={14}>14 derniers jours</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold text-[#111827] dark:text-white">
                    Notifications bureau (navigateur)
                  </h2>
                  <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                    Statut navigateur :{' '}
                    <span className="font-semibold text-[#111827] dark:text-white">
                      {browserPerm === 'granted'
                        ? 'Autorisées'
                        : browserPerm === 'denied'
                          ? 'Bloquées'
                          : browserPerm === 'unsupported'
                            ? 'Non prises en charge'
                            : 'Non demandées'}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleToggleBrowserAlerts}
                  className={`px-3.5 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    prefs?.browserAlerts
                      ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827]'
                      : 'border border-[#E5E7EB] dark:border-[#243044] text-[#111827] dark:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
                  }`}
                >
                  {prefs?.browserAlerts ? 'Désactiver' : 'Activer'}
                </button>
              </div>
              <p className="text-xs text-[#4B5563] dark:text-[#CBD5E1]">
                Affiche une notification système une fois par session pour vos nouveaux clients et alertes critiques (factures ou échéances en retard).
              </p>
              <button
                type="button"
                disabled={!prefs?.browserAlerts || browserPerm !== 'granted'}
                onClick={handleTestBrowserNotif}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] disabled:opacity-40"
              >
                <Bell className="h-3.5 w-3.5" />
                Envoyer une notification de test
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Task Modal */}
      <Modal
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        title={editingTask ? `Modifier la tâche ${editingTask.taskCode}` : 'Nouvelle tâche / rappel'}
        subtitle="Les tâches urgentes, proches ou en retard génèrent automatiquement une notification."
        size="md"
      >
        <form onSubmit={handleSaveTask} className="space-y-4">
          <div>
            <label className={labelClass}>Titre de la tâche *</label>
            <input
              type="text"
              autoFocus
              value={taskForm.title}
              onChange={(e) => {
                setTaskForm((f) => ({ ...f, title: e.target.value }));
                setTaskError('');
              }}
              placeholder="Ex. : Relancer le client pour validation devis"
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Échéance</label>
              <input
                type="date"
                value={taskForm.dueDate}
                onChange={(e) => setTaskForm((f) => ({ ...f, dueDate: e.target.value }))}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Priorité</label>
              <select
                value={taskForm.priority}
                onChange={(e) =>
                  setTaskForm((f) => ({ ...f, priority: e.target.value as TaskPriority }))
                }
                className={inputClass}
              >
                {TASK_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Statut</label>
              <select
                value={taskForm.status}
                onChange={(e) =>
                  setTaskForm((f) => ({ ...f, status: e.target.value as TaskStatus }))
                }
                className={inputClass}
              >
                {TASK_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Client associé (optionnel)</label>
              <select
                value={taskForm.clientId}
                onChange={(e) => setTaskForm((f) => ({ ...f, clientId: e.target.value }))}
                className={inputClass}
              >
                <option value="">— Aucun —</option>
                {db.clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Assignée à (optionnel)</label>
              <select
                value={taskForm.assignedEmployeeId}
                onChange={(e) =>
                  setTaskForm((f) => ({ ...f, assignedEmployeeId: e.target.value }))
                }
                className={inputClass}
              >
                <option value="">— Non assignée —</option>
                {db.employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.firstName} {emp.lastName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className={labelClass}>Détails / notes</label>
            <textarea
              rows={3}
              value={taskForm.description}
              onChange={(e) => setTaskForm((f) => ({ ...f, description: e.target.value }))}
              placeholder="Informations utiles, lien ou action attendue..."
              className="w-full p-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white outline-none focus:border-[#D4AF37]"
            />
          </div>

          {taskError && <p className="text-xs text-red-600 dark:text-red-400">{taskError}</p>}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#E5E7EB] dark:border-[#243044]">
            <button
              type="button"
              onClick={() => setTaskModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-xs font-semibold"
            >
              {editingTask ? 'Enregistrer' : 'Créer la tâche'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(taskToDelete)}
        onClose={() => setTaskToDelete(null)}
        onConfirm={() => {
          if (taskToDelete) deleteTask(taskToDelete.id);
          setTaskToDelete(null);
        }}
        title="Supprimer cette tâche ?"
        description={
          taskToDelete
            ? `La tâche « ${taskToDelete.title} » (${taskToDelete.taskCode}) sera supprimée définitivement.`
            : ''
        }
        confirmLabel="Supprimer"
      />
    </div>
  );
};
