import type {
  AppDatabase,
  AppNotification,
  NotificationCategory,
  NotificationPreferences,
  NotificationSeverity,
  Permission,
} from '../types/index.ts';
import { calculateQuoteTotals, formatCurrency } from './formatters.ts';

export const NOTIFICATION_CATEGORY_LABELS: Record<NotificationCategory, string> = {
  new_client: 'Nouveaux clients',
  deadline: 'Échéances',
  task: 'Tâches',
  unpaid_invoice: 'Factures impayées',
};

export const NOTIFICATION_SEVERITY_LABELS: Record<NotificationSeverity, string> = {
  critical: 'Critique',
  warning: 'Attention',
  info: 'Info',
};

function startOfToday(): Date {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function diffDaysFromToday(dateStr: string): number | null {
  if (!dateStr) return null;
  const iso = dateStr.length >= 10 ? dateStr.slice(0, 10) : dateStr;
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  if (Number.isNaN(target.getTime())) return null;
  const today = startOfToday();
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function formatRelativeDay(daysDiff: number): string {
  if (daysDiff === 0) return 'aujourd’hui';
  if (daysDiff === 1) return 'demain';
  if (daysDiff === -1) return 'hier';
  if (daysDiff < -1) return `en retard de ${Math.abs(daysDiff)} jours`;
  return `dans ${daysDiff} jours`;
}

export function buildLiveNotifications(
  db: AppDatabase,
  can: (permission: Permission) => boolean,
  options?: { includeDismissed?: boolean },
): AppNotification[] {
  if (!db.settings.notificationsEnabled) return [];

  const prefs: NotificationPreferences = db.notificationPrefs || {
    newClients: true,
    deadlines: true,
    tasks: true,
    unpaidInvoices: true,
    upcomingDays: 7,
    newClientDays: 7,
    browserAlerts: false,
  };

  const readSet = new Set(db.notificationReadIds || []);
  const dismissedSet = new Set(db.notificationDismissedIds || []);
  const includeDismissed = Boolean(options?.includeDismissed);
  const currency = db.settings.currency;
  const canViewFinancials = can('view_financials');
  const upcomingWindow = Math.max(1, prefs.upcomingDays || 7);
  const newClientWindow = Math.max(1, prefs.newClientDays || 7);

  const notifications: AppNotification[] = [];

  const push = (item: Omit<AppNotification, 'isRead'>) => {
    if (!includeDismissed && dismissedSet.has(item.id)) return;
    notifications.push({ ...item, isRead: readSet.has(item.id) });
  };

  // 1) Nouveaux clients
  if (prefs.newClients) {
    for (const cli of db.clients) {
      const daysAgo = diffDaysFromToday(cli.createdAt);
      if (daysAgo !== null && daysAgo <= 0 && Math.abs(daysAgo) <= newClientWindow) {
        const pack = db.packs.find((p) => p.id === cli.packId);
        push({
          id: `new_client:${cli.id}:${cli.createdAt.slice(0, 10)}`,
          category: 'new_client',
          severity: 'info',
          title: `Nouveau client : ${cli.companyName}`,
          message: `${cli.firstName} ${cli.lastName} · ${cli.city}${pack ? ` · ${pack.code}` : ''} (${daysAgo === 0 ? 'ajouté aujourd’hui' : `il y a ${Math.abs(daysAgo)} j`}).`,
          date: cli.createdAt,
          targetRoute: 'clients',
          targetEntityId: cli.id,
          actionLabel: 'Voir le client',
          amountLabel:
            cli.contractAmount > 0 && canViewFinancials
              ? formatCurrency(cli.contractAmount, currency)
              : undefined,
        });
      }
    }
  }

  // 2) Factures impayées / en retard / échéances proches
  if (prefs.unpaidInvoices && canViewFinancials) {
    for (const inv of db.invoices) {
      if (inv.status === 'Payée' || inv.status === 'Annulée' || inv.status === 'Brouillon') {
        continue;
      }
      const totals = calculateQuoteTotals(inv.items, inv.globalDiscountPercent, inv.taxRate);
      const remaining = Math.max(0, totals.totalTTC - (inv.amountPaid || 0));
      if (remaining < 0.01) continue;

      const diff = diffDaysFromToday(inv.dueDate);
      const isOverdue = inv.status === 'En retard' || (diff !== null && diff < 0);
      const isDueSoon = diff !== null && diff >= 0 && diff <= upcomingWindow;
      const isPartial = inv.status === 'Partiellement payée' || (inv.amountPaid || 0) > 0;

      if (isOverdue || isDueSoon || isPartial) {
        const severity: NotificationSeverity = isOverdue ? 'critical' : 'warning';
        const clientLabel = inv.clientCompany || inv.clientName || 'Client';
        const dueText = diff !== null ? formatRelativeDay(diff) : 'échéance à vérifier';
        push({
          id: `unpaid_invoice:${inv.id}:${inv.dueDate}:${Math.round(remaining)}`,
          category: 'unpaid_invoice',
          severity,
          title: isOverdue
            ? `Facture impayée : ${inv.invoiceCode}`
            : `Facture à encaisser : ${inv.invoiceCode}`,
          message: `${clientLabel} · ${isPartial ? 'Paiement partiel — ' : ''}${dueText}.`,
          date: inv.dueDate || inv.issueDate,
          targetRoute: 'invoices',
          targetEntityId: inv.id,
          actionLabel: 'Voir la facture',
          amountLabel: formatCurrency(remaining, currency),
        });
      }
    }
  }

  // 3) Échéances (Calendrier, Projets, Devis expirants, Fins de contrat, Dépenses à payer)
  if (prefs.deadlines) {
    for (const ev of db.events) {
      if (ev.status === 'Terminé' || ev.status === 'Annulé') continue;
      const diff = diffDaysFromToday(ev.date);
      if (diff === null) continue;
      const isDeadline = ev.type === 'Échéance';
      if (diff < 0 && isDeadline) {
        push({
          id: `deadline:evt:${ev.id}:${ev.date}`,
          category: 'deadline',
          severity: 'critical',
          title: `Échéance dépassée : ${ev.title}`,
          message: `${ev.type} prévue ${formatRelativeDay(diff)}.`,
          date: ev.date,
          targetRoute: 'calendar',
          targetEntityId: ev.id,
          actionLabel: 'Ouvrir l’agenda',
        });
      } else if (diff >= 0 && diff <= upcomingWindow) {
        push({
          id: `deadline:evt:${ev.id}:${ev.date}`,
          category: 'deadline',
          severity: isDeadline && diff <= 2 ? 'warning' : 'info',
          title: `${ev.type} : ${ev.title}`,
          message: `${formatRelativeDay(diff)}${ev.allDay ? ' (journée)' : ` à ${ev.startTime}`}${ev.location ? ` · ${ev.location}` : ''}.`,
          date: ev.date,
          targetRoute: 'calendar',
          targetEntityId: ev.id,
          actionLabel: 'Ouvrir l’agenda',
        });
      }
    }

    for (const prj of db.projects) {
      if (prj.status === 'Terminé' || prj.status === 'Annulé' || !prj.dueDate) continue;
      const diff = diffDaysFromToday(prj.dueDate);
      if (diff === null) continue;
      if (diff <= upcomingWindow) {
        const cli = db.clients.find((c) => c.id === prj.clientId);
        push({
          id: `deadline:prj:${prj.id}:${prj.dueDate}`,
          category: 'deadline',
          severity: diff < 0 ? 'critical' : diff <= 3 ? 'warning' : 'info',
          title: `Projet ${diff < 0 ? 'en retard' : 'à livrer'} : ${prj.title}`,
          message: `${cli?.companyName ? `${cli.companyName} · ` : ''}Échéance ${formatRelativeDay(diff)}.`,
          date: prj.dueDate,
          targetRoute: 'dashboard',
          actionLabel: 'Voir le suivi',
        });
      }
    }

    for (const q of db.quotes) {
      if (q.status !== 'Envoyé' || !q.validUntil) continue;
      const diff = diffDaysFromToday(q.validUntil);
      if (diff !== null && diff <= upcomingWindow) {
        const totals = calculateQuoteTotals(q.items, q.globalDiscountPercent, q.taxRate);
        push({
          id: `deadline:quo:${q.id}:${q.validUntil}`,
          category: 'deadline',
          severity: diff < 0 ? 'warning' : 'info',
          title: diff < 0 ? `Devis expiré : ${q.quoteCode}` : `Devis bientôt expiré : ${q.quoteCode}`,
          message: `${q.clientCompany || q.clientName} · Validité ${formatRelativeDay(diff)}.`,
          date: q.validUntil,
          targetRoute: 'quotes',
          targetEntityId: q.id,
          actionLabel: 'Voir le devis',
          amountLabel: canViewFinancials ? formatCurrency(totals.totalTTC, currency) : undefined,
        });
      }
    }

    if (canViewFinancials) {
      for (const exp of db.expenses) {
        if (exp.status !== 'À payer' || !exp.expenseDate) continue;
        const diff = diffDaysFromToday(exp.expenseDate);
        if (diff !== null && diff <= upcomingWindow) {
          push({
            id: `deadline:exp:${exp.id}:${exp.expenseDate}`,
            category: 'deadline',
            severity: diff < 0 ? 'critical' : 'warning',
            title: diff < 0 ? `Dépense en retard : ${exp.title}` : `Dépense à régler : ${exp.title}`,
            message: `${exp.vendor || exp.category} · Échéance ${formatRelativeDay(diff)}.`,
            date: exp.expenseDate,
            targetRoute: 'finance',
            actionLabel: 'Ouvrir Finances',
            amountLabel: formatCurrency(exp.amount, currency),
          });
        }
      }
    }
  }

  // 4) Tâches à faire / en cours / en retard
  if (prefs.tasks) {
    for (const t of db.tasks || []) {
      if (t.status === 'Terminée') continue;
      const diff = t.dueDate ? diffDaysFromToday(t.dueDate) : null;
      const isOverdue = diff !== null && diff < 0;
      const isUrgent = t.priority === 'Urgente' || t.priority === 'Haute';
      const isDueSoon = diff !== null && diff >= 0 && diff <= upcomingWindow;

      if (isOverdue || isDueSoon || isUrgent) {
        const assignee = db.employees.find((e) => e.id === t.assignedEmployeeId);
        const cli = db.clients.find((c) => c.id === t.clientId);
        const severity: NotificationSeverity = isOverdue
          ? 'critical'
          : t.priority === 'Urgente' || (diff !== null && diff <= 1)
            ? 'warning'
            : 'info';
        push({
          id: `task:${t.id}:${t.dueDate || 'nodate'}:${t.status}`,
          category: 'task',
          severity,
          title: `Tâche ${isOverdue ? 'en retard' : `(${t.priority})`} : ${t.title}`,
          message: [
            diff !== null ? `Échéance ${formatRelativeDay(diff)}` : 'Sans échéance',
            cli?.companyName,
            assignee ? `${assignee.firstName} ${assignee.lastName}` : null,
          ]
            .filter(Boolean)
            .join(' · '),
          date: t.dueDate || t.createdAt,
          targetRoute: 'notifications',
          targetEntityId: t.id,
          actionLabel: 'Gérer la tâche',
        });
      }
    }
  }

  // Tri : non lues d'abord, puis gravité (critique > attention > info), puis date la plus proche/récente
  const severityRank: Record<NotificationSeverity, number> = {
    critical: 0,
    warning: 1,
    info: 2,
  };

  return notifications.sort((a, b) => {
    if (a.isRead !== b.isRead) return a.isRead ? 1 : -1;
    if (severityRank[a.severity] !== severityRank[b.severity]) {
      return severityRank[a.severity] - severityRank[b.severity];
    }
    return a.date.localeCompare(b.date);
  });
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export function sendBrowserNotification(title: string, body: string): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  try {
    new Notification(title, { body });
    return true;
  } catch {
    return false;
  }
}
