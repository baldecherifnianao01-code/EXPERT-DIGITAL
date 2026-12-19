import { ROLE_LABELS, type AppDatabase } from '../types/index.ts';
import { calculateQuoteTotals, formatMonthLabel, getMonthKey } from './formatters.ts';

export type AiPeriodKey = '30d' | '90d' | '180d' | '365d' | 'all';

export const AI_PERIOD_OPTIONS: { id: AiPeriodKey; label: string; days: number | null }[] = [
  { id: '30d', label: '30 derniers jours', days: 30 },
  { id: '90d', label: '3 derniers mois', days: 90 },
  { id: '180d', label: '6 derniers mois', days: 180 },
  { id: '365d', label: '12 derniers mois', days: 365 },
  { id: 'all', label: 'Tout l’historique', days: null },
];

export interface AiSnapshotStats {
  periodLabel: string;
  isEmpty: boolean;
  canViewFinancials: boolean;
  canViewSalaries: boolean;
  clientsCount: number;
  activeClientsCount: number;
  projectsInProgressCount: number;
  upcomingEventsCount: number;
  documentsCount: number;
  invoicesCount: number;
  quotesCount: number;
  paymentsCount: number;
  expensesCount: number;
  employeesCount: number;
  totalCollected: number;
  totalExpensesPaid: number;
  netCashProfit: number;
  outstandingReceivables: number;
  overdueInvoicesCount: number;
  quoteConversionRate: number;
}

export interface BuiltAiSnapshot {
  payload: Record<string, unknown>;
  stats: AiSnapshotStats;
}

function getCutoffIso(days: number | null): string | null {
  if (days === null) return null;
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Construit un snapshot structuré, agrégé et respectant les droits RBAC du rôle actif.
 * Exclut strictement les e-mails, téléphones et identifiants/condensats d'accès.
 */
export function buildCompanyAnalyticsSnapshot(
  db: AppDatabase,
  period: AiPeriodKey,
  options: { canViewFinancials: boolean; canViewSalaries: boolean },
): BuiltAiSnapshot {
  const periodOption = AI_PERIOD_OPTIONS.find((p) => p.id === period) || AI_PERIOD_OPTIONS[2];
  const cutoffIso = getCutoffIso(periodOption.days);
  const todayIso = new Date().toISOString().slice(0, 10);

  const inPeriod = (dateStr?: string) => {
    if (!cutoffIso) return true;
    if (!dateStr) return false;
    return dateStr.slice(0, 10) >= cutoffIso;
  };

  // --- Clients ---
  const clientsInPeriod = db.clients.filter((c) => inPeriod(c.contractStartDate || c.createdAt));
  const activeClients = db.clients.filter((c) => c.status === 'Actif');
  const clientStatusCounts: Record<string, number> = {};
  const clientIndustryCounts: Record<string, number> = {};
  for (const c of db.clients) {
    clientStatusCounts[c.status] = (clientStatusCounts[c.status] || 0) + 1;
    const ind = c.industry || 'Non précisé';
    clientIndustryCounts[ind] = (clientIndustryCounts[ind] || 0) + 1;
  }

  // --- Packs ---
  const packUsage = db.packs.map((p) => {
    const linkedClients = db.clients.filter((c) => c.packId === p.id);
    const linkedRevenue = options.canViewFinancials
      ? round2(
          db.payments
            .filter(
              (pay) =>
                pay.packId === p.id &&
                (pay.status === 'Payé' || pay.status === 'Partiel') &&
                inPeriod(pay.paymentDate),
            )
            .reduce((s, pay) => s + (pay.amount || 0), 0),
        )
      : undefined;
    return {
      code: p.code,
      title: p.title,
      category: p.category,
      isActive: p.isActive,
      clientsCount: linkedClients.length,
      ...(options.canViewFinancials ? { collectedRevenue: linkedRevenue } : {}),
    };
  });

  // --- Projets ---
  const projectStatusCounts: Record<string, number> = {};
  let overdueProjectsCount = 0;
  for (const pr of db.projects) {
    projectStatusCounts[pr.status] = (projectStatusCounts[pr.status] || 0) + 1;
    if (pr.status !== 'Terminé' && pr.status !== 'Annulé' && pr.dueDate && pr.dueDate < todayIso) {
      overdueProjectsCount += 1;
    }
  }

  // --- Événements ---
  const upcomingEvents = db.events
    .filter((ev) => ev.date >= todayIso && ev.status !== 'Annulé')
    .sort((a, b) => a.date.localeCompare(b.date));

  // --- Documents ---
  const docByCategory: Record<string, number> = {};
  for (const doc of db.documents) {
    docByCategory[doc.category] = (docByCategory[doc.category] || 0) + 1;
  }

  // --- Personnel (sans salaires si !canViewSalaries) ---
  const activeEmployees = db.employees.filter((e) => e.status === 'Actif');
  const empByDept: Record<string, number> = {};
  const empByContract: Record<string, number> = {};
  for (const e of db.employees) {
    const dept = e.department || 'Non précisé';
    empByDept[dept] = (empByDept[dept] || 0) + 1;
    empByContract[e.contractType] = (empByContract[e.contractType] || 0) + 1;
  }
  const monthlyPayroll = options.canViewSalaries
    ? round2(activeEmployees.reduce((s, e) => s + (e.monthlySalary || 0), 0))
    : 0;

  // --- Devis (statuts opérationnels toujours inclus ; montants selon droit financier) ---
  const periodQuotes = db.quotes.filter((q) => inPeriod(q.issueDate));
  const quoteStatusCounts: Record<string, number> = {};
  for (const q of periodQuotes) {
    quoteStatusCounts[q.status] = (quoteStatusCounts[q.status] || 0) + 1;
  }
  const decidedQuotes = periodQuotes.filter(
    (q) => q.status === 'Accepté' || q.status === 'Refusé' || q.status === 'Expiré',
  );
  const acceptedQuotes = periodQuotes.filter((q) => q.status === 'Accepté');
  const quoteConversionRate =
    decidedQuotes.length > 0
      ? round2((acceptedQuotes.length / decidedQuotes.length) * 100)
      : periodQuotes.length > 0
        ? round2((acceptedQuotes.length / periodQuotes.length) * 100)
        : 0;

  // --- Données financières (uniquement si canViewFinancials) ---
  const periodInvoices = db.invoices.filter((inv) => inPeriod(inv.issueDate) && inv.status !== 'Annulée');
  const periodPayments = db.payments.filter((pay) => inPeriod(pay.paymentDate));
  const periodExpenses = db.expenses.filter((ex) => inPeriod(ex.expenseDate) && ex.status !== 'Annulée');
  const periodOtherRevenues = db.revenues.filter(
    (rev) => inPeriod(rev.revenueDate) && rev.status !== 'Annulé',
  );

  let totalInvoicedTTC = 0;
  let outstandingReceivables = 0;
  let overdueInvoicesCount = 0;
  let overdueInvoicesAmount = 0;
  const overdueInvoiceItems: { code: string; company: string; dueDate: string; remaining: number }[] = [];

  for (const inv of periodInvoices) {
    const totals = calculateQuoteTotals(inv.items, inv.globalDiscountPercent, inv.taxRate);
    const remaining = Math.max(0, totals.totalTTC - (inv.amountPaid || 0));
    totalInvoicedTTC += totals.totalTTC;
    if (inv.status !== 'Brouillon') {
      outstandingReceivables += remaining;
    }
    const isOverdue =
      inv.status === 'En retard' ||
      (inv.dueDate &&
        inv.dueDate < todayIso &&
        inv.status !== 'Payée' &&
        inv.status !== 'Brouillon' &&
        remaining > 0.01);
    if (isOverdue) {
      overdueInvoicesCount += 1;
      overdueInvoicesAmount += remaining;
      overdueInvoiceItems.push({
        code: inv.invoiceCode,
        company: inv.clientCompany || inv.clientName || 'Client',
        dueDate: inv.dueDate,
        remaining: round2(remaining),
      });
    }
  }

  const collectedFromPayments = periodPayments
    .filter((p) => p.status === 'Payé' || p.status === 'Partiel')
    .reduce((s, p) => s + (p.amount || 0), 0);
  const collectedOtherRevenues = periodOtherRevenues
    .filter((r) => r.status === 'Encaissé')
    .reduce((s, r) => s + (r.amount || 0), 0);
  const totalCollected = round2(collectedFromPayments + collectedOtherRevenues);

  const totalExpensesPaid = round2(
    periodExpenses
      .filter((ex) => ex.status === 'Payée')
      .reduce((s, ex) => s + (ex.amount || 0), 0),
  );
  const totalExpensesPending = round2(
    periodExpenses
      .filter((ex) => ex.status === 'À payer')
      .reduce((s, ex) => s + (ex.amount || 0), 0),
  );

  const netCashProfit = round2(totalCollected - totalExpensesPaid);
  const profitMarginPercent =
    totalCollected > 0 ? round2((netCashProfit / totalCollected) * 100) : 0;

  const expensesByCategory: Record<string, number> = {};
  for (const ex of periodExpenses) {
    expensesByCategory[ex.category] = round2((expensesByCategory[ex.category] || 0) + ex.amount);
  }

  const clientRevenueMap = new Map<string, number>();
  for (const pay of periodPayments) {
    if (pay.status !== 'Payé' && pay.status !== 'Partiel') continue;
    const cli = db.clients.find((c) => c.id === pay.clientId);
    const label = cli?.companyName || 'Client supprimé';
    clientRevenueMap.set(label, round2((clientRevenueMap.get(label) || 0) + pay.amount));
  }
  const topClients = Array.from(clientRevenueMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([company, revenue]) => ({ company, revenue }));

  // Série mensuelle (6 derniers mois)
  const monthlyMap = new Map<string, { revenues: number; expenses: number; newClients: number }>();
  const now = new Date();
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    monthlyMap.set(key, { revenues: 0, expenses: 0, newClients: 0 });
  }
  for (const pay of db.payments) {
    if (pay.status !== 'Payé' && pay.status !== 'Partiel') continue;
    const key = getMonthKey(pay.paymentDate);
    const slot = monthlyMap.get(key);
    if (slot) slot.revenues = round2(slot.revenues + pay.amount);
  }
  for (const rev of db.revenues) {
    if (rev.status !== 'Encaissé') continue;
    const key = getMonthKey(rev.revenueDate);
    const slot = monthlyMap.get(key);
    if (slot) slot.revenues = round2(slot.revenues + rev.amount);
  }
  for (const ex of db.expenses) {
    if (ex.status !== 'Payée') continue;
    const key = getMonthKey(ex.expenseDate);
    const slot = monthlyMap.get(key);
    if (slot) slot.expenses = round2(slot.expenses + ex.amount);
  }
  for (const cli of db.clients) {
    const key = getMonthKey(cli.contractStartDate || cli.createdAt);
    const slot = monthlyMap.get(key);
    if (slot) slot.newClients += 1;
  }

  const monthlySeries = Array.from(monthlyMap.entries()).map(([key, v]) => ({
    month: formatMonthLabel(key),
    newClients: v.newClients,
    ...(options.canViewFinancials
      ? {
          revenues: v.revenues,
          expenses: v.expenses,
          netProfit: round2(v.revenues - v.expenses),
        }
      : {}),
  }));

  const isEmpty =
    db.clients.length === 0 &&
    db.employees.length === 0 &&
    db.projects.length === 0 &&
    db.quotes.length === 0 &&
    db.invoices.length === 0 &&
    db.payments.length === 0 &&
    db.expenses.length === 0;

  const payload: Record<string, unknown> = {
    companyName: db.settings.companyName,
    currency: db.settings.currency,
    timezone: db.settings.timezone,
    snapshotDate: todayIso,
    periodLabel: periodOption.label,
    isDemoData: db.isDemoData,
    isEmpty,
    viewerRoleLabel: ROLE_LABELS[db.profile.role],
    permissions: {
      canViewFinancials: options.canViewFinancials,
      canViewSalaries: options.canViewSalaries,
    },
    clients: {
      total: db.clients.length,
      active: activeClients.length,
      addedInPeriod: clientsInPeriod.length,
      byStatus: clientStatusCounts,
      byIndustry: clientIndustryCounts,
    },
    packs: packUsage,
    projects: {
      total: db.projects.length,
      byStatus: projectStatusCounts,
      overdueCount: overdueProjectsCount,
    },
    quotes: {
      totalInPeriod: periodQuotes.length,
      byStatus: quoteStatusCounts,
      conversionRatePercent: quoteConversionRate,
      ...(options.canViewFinancials
        ? {
            totalQuotedTTC: round2(
              periodQuotes.reduce(
                (s, q) =>
                  s + calculateQuoteTotals(q.items, q.globalDiscountPercent, q.taxRate).totalTTC,
                0,
              ),
            ),
            acceptedQuotedTTC: round2(
              acceptedQuotes.reduce(
                (s, q) =>
                  s + calculateQuoteTotals(q.items, q.globalDiscountPercent, q.taxRate).totalTTC,
                0,
              ),
            ),
          }
        : {}),
    },
    employees: {
      total: db.employees.length,
      active: activeEmployees.length,
      byDepartment: empByDept,
      byContractType: empByContract,
      ...(options.canViewSalaries ? { monthlyPayrollTotal: monthlyPayroll } : {}),
    },
    calendar: {
      upcomingEventsCount: upcomingEvents.length,
      nextEvents: upcomingEvents.slice(0, 6).map((ev) => ({
        title: ev.title,
        type: ev.type,
        date: ev.date,
        status: ev.status,
      })),
    },
    documents: {
      total: db.documents.length,
      byCategory: docByCategory,
    },
    monthlySeries,
  };

  if (options.canViewFinancials) {
    payload.financials = {
      totalInvoicedTTC: round2(totalInvoicedTTC),
      collectedFromPayments: round2(collectedFromPayments),
      collectedOtherRevenues: round2(collectedOtherRevenues),
      totalCollected,
      outstandingReceivables: round2(outstandingReceivables),
      overdueInvoicesCount,
      overdueInvoicesAmount: round2(overdueInvoicesAmount),
      overdueInvoiceSample: overdueInvoiceItems
        .sort((a, b) => b.remaining - a.remaining)
        .slice(0, 6),
      totalExpensesPaid,
      totalExpensesPending,
      netCashProfit,
      profitMarginPercent,
      expensesByCategory,
      topClientsByCollectedRevenue: topClients,
    };
  }

  return {
    payload,
    stats: {
      periodLabel: periodOption.label,
      isEmpty,
      canViewFinancials: options.canViewFinancials,
      canViewSalaries: options.canViewSalaries,
      clientsCount: db.clients.length,
      activeClientsCount: activeClients.length,
      projectsInProgressCount: projectStatusCounts['En cours'] || 0,
      upcomingEventsCount: upcomingEvents.length,
      documentsCount: db.documents.length,
      invoicesCount: periodInvoices.length,
      quotesCount: periodQuotes.length,
      paymentsCount: periodPayments.length,
      expensesCount: periodExpenses.length,
      employeesCount: db.employees.length,
      totalCollected,
      totalExpensesPaid,
      netCashProfit,
      outstandingReceivables: round2(outstandingReceivables),
      overdueInvoicesCount,
      quoteConversionRate,
    },
  };
}
