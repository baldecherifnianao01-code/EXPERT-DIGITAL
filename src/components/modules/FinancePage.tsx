import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Clock,
  Download,
  FileDown,
  Lock,
  Pencil,
  Percent,
  Plus,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { useAppData } from '../../hooks/useAppData.tsx';
import {
  EXPENSE_CATEGORIES,
  EXPENSE_RECURRENCES,
  EXPENSE_STATUSES,
  PAYMENT_METHODS,
  REVENUE_CATEGORIES,
  REVENUE_STATUSES,
  type DateFilterPreset,
  type DateRangeFilter,
  type Expense,
  type ExpenseCategory,
  type ExpenseRecurrence,
  type ExpenseStatus,
  type PaymentMethod,
  type RevenueCategory,
  type RevenueEntry,
  type RevenueStatus,
} from '../../types/index.ts';
import {
  exportToCSV,
  exportToPDF,
  formatCurrency,
  formatDate,
  formatMonthLabel,
  getDateRangeBounds,
  getMonthKey,
  isDateInRange,
} from '../../utils/formatters.ts';
import { expenseSchema, extractZodErrors, revenueEntrySchema } from '../../utils/validation.ts';
import { ConfirmModal, Modal } from '../ui/Modal.tsx';
import { StatusLabel } from '../ui/StatusLabel.tsx';

const PRESET_OPTIONS: { id: DateFilterPreset; label: string }[] = [
  { id: '30d', label: '30 jours' },
  { id: '3m', label: '3 mois' },
  { id: '6m', label: '6 mois' },
  { id: '12m', label: '12 mois' },
  { id: 'custom', label: 'Personnalisé' },
];

const CHART_PALETTE = [
  '#111827',
  '#D4AF37',
  '#059669',
  '#4B5563',
  '#B45309',
  '#64748B',
  '#DC2626',
  '#0EA5E9',
  '#94A3B8',
  '#374151',
];

function generateMonthSeries(filter: DateRangeFilter): string[] {
  const { start, end } = getDateRangeBounds(filter);
  const keys: string[] = [];
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  const limit = new Date(end.getFullYear(), end.getMonth(), 1);
  while (cursor <= limit && keys.length < 24) {
    keys.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`);
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return keys.length > 0 ? keys : [getMonthKey(new Date().toISOString())];
}

type ExpenseFormState = {
  title: string;
  category: ExpenseCategory;
  amount: string;
  expenseDate: string;
  paymentMethod: PaymentMethod;
  status: ExpenseStatus;
  recurrence: ExpenseRecurrence;
  vendor: string;
  employeeId: string;
  notes: string;
};

type RevenueFormState = {
  title: string;
  category: RevenueCategory;
  amount: string;
  revenueDate: string;
  paymentMethod: PaymentMethod;
  status: RevenueStatus;
  source: string;
  notes: string;
};

function makeEmptyExpenseForm(): ExpenseFormState {
  return {
    title: '',
    category: 'Logiciels & SaaS',
    amount: '',
    expenseDate: new Date().toISOString().slice(0, 10),
    paymentMethod: 'Virement bancaire',
    status: 'Payée',
    recurrence: 'Ponctuelle',
    vendor: '',
    employeeId: '',
    notes: '',
  };
}

function makeEmptyRevenueForm(): RevenueFormState {
  return {
    title: '',
    category: 'Prestation ponctuelle',
    amount: '',
    revenueDate: new Date().toISOString().slice(0, 10),
    paymentMethod: 'Virement bancaire',
    status: 'Encaissé',
    source: '',
    notes: '',
  };
}

export const FinancePage: React.FC = () => {
  const {
    db,
    can,
    addExpense,
    updateExpense,
    deleteExpense,
    generateMonthlyPayrollExpense,
    addRevenue,
    updateRevenue,
    deleteRevenue,
    setActiveRoute,
    logActivity,
    pushToast,
  } = useAppData();

  const [tab, setTab] = useState<'overview' | 'revenues' | 'expenses' | 'pnl'>('overview');
  const [dateFilter, setDateFilter] = useState<DateRangeFilter>({
    preset: '6m',
    startDate: new Date(new Date().setMonth(new Date().getMonth() - 5)).toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
  });

  // Filters for tables
  const [expenseSearch, setExpenseSearch] = useState('');
  const [expenseCategoryFilter, setExpenseCategoryFilter] = useState('ALL');
  const [expenseStatusFilter, setExpenseStatusFilter] = useState('ALL');
  const [expenseRecurrenceFilter, setExpenseRecurrenceFilter] = useState('ALL');

  const [revenueSearch, setRevenueSearch] = useState('');
  const [revenueOriginFilter, setRevenueOriginFilter] = useState<'ALL' | 'CLIENT' | 'OTHER'>('ALL');

  // Modals
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [expenseForm, setExpenseForm] = useState<ExpenseFormState>(makeEmptyExpenseForm);
  const [expenseErrors, setExpenseErrors] = useState<Record<string, string>>({});
  const [deletingExpense, setDeletingExpense] = useState<Expense | null>(null);

  const [revenueModalOpen, setRevenueModalOpen] = useState(false);
  const [editingRevenue, setEditingRevenue] = useState<RevenueEntry | null>(null);
  const [revenueForm, setRevenueForm] = useState<RevenueFormState>(makeEmptyRevenueForm);
  const [revenueErrors, setRevenueErrors] = useState<Record<string, string>>({});
  const [deletingRevenue, setDeletingRevenue] = useState<RevenueEntry | null>(null);

  const isDark = db.settings.theme === 'dark';
  const currency = db.settings.currency;
  const gridColor = isDark ? '#243044' : '#E5E7EB';
  const tickColor = isDark ? '#94A3B8' : '#6B7280';
  const tooltipStyle = {
    backgroundColor: isDark ? '#0F172A' : '#111827',
    border: '1px solid rgba(212,175,55,0.35)',
    borderRadius: '8px',
    color: '#FFFFFF',
    fontSize: '12px',
  };

  // RBAC Guard
  const hasFinancialAccess = can('view_financials');

  // Period-filtered datasets
  const periodPayments = useMemo(
    () => db.payments.filter((p) => isDateInRange(p.paymentDate, dateFilter)),
    [db.payments, dateFilter],
  );
  const periodOtherRevenues = useMemo(
    () => db.revenues.filter((r) => isDateInRange(r.revenueDate, dateFilter)),
    [db.revenues, dateFilter],
  );
  const periodExpenses = useMemo(
    () => db.expenses.filter((e) => isDateInRange(e.expenseDate, dateFilter)),
    [db.expenses, dateFilter],
  );

  // KPIs
  const kpis = useMemo(() => {
    const clientCollected = periodPayments
      .filter((p) => p.status === 'Payé' || p.status === 'Partiel')
      .reduce((sum, p) => sum + p.amount, 0);
    const otherCollected = periodOtherRevenues
      .filter((r) => r.status === 'Encaissé')
      .reduce((sum, r) => sum + r.amount, 0);
    const totalRevenue = clientCollected + otherCollected;

    const totalExpensesPaid = periodExpenses
      .filter((e) => e.status === 'Payée')
      .reduce((sum, e) => sum + e.amount, 0);
    const totalExpensesPending = periodExpenses
      .filter((e) => e.status === 'À payer')
      .reduce((sum, e) => sum + e.amount, 0);

    const pendingRevenue =
      periodPayments
        .filter((p) => p.status === 'En attente' || p.status === 'Impayé')
        .reduce((sum, p) => sum + p.amount, 0) +
      periodOtherRevenues
        .filter((r) => r.status === 'En attente')
        .reduce((sum, r) => sum + r.amount, 0);

    const netProfit = totalRevenue - totalExpensesPaid;
    const profitMargin = totalRevenue > 0 ? Math.round((netProfit / totalRevenue) * 1000) / 10 : 0;
    const expenseRatio =
      totalRevenue > 0 ? Math.round((totalExpensesPaid / totalRevenue) * 100) : 0;

    return {
      clientCollected,
      otherCollected,
      totalRevenue,
      totalExpensesPaid,
      totalExpensesPending,
      pendingRevenue,
      netProfit,
      profitMargin,
      expenseRatio,
    };
  }, [periodPayments, periodOtherRevenues, periodExpenses]);

  // Monthly P&L and Chart Series
  const monthlySeries = useMemo(() => {
    const keys = generateMonthSeries(dateFilter);
    return keys.map((key) => {
      const clientRev = db.payments
        .filter(
          (p) =>
            getMonthKey(p.paymentDate) === key && (p.status === 'Payé' || p.status === 'Partiel'),
        )
        .reduce((s, p) => s + p.amount, 0);
      const otherRev = db.revenues
        .filter((r) => getMonthKey(r.revenueDate) === key && r.status === 'Encaissé')
        .reduce((s, r) => s + r.amount, 0);
      const totalRev = clientRev + otherRev;
      const exp = db.expenses
        .filter((e) => getMonthKey(e.expenseDate) === key && e.status === 'Payée')
        .reduce((s, e) => s + e.amount, 0);
      const profit = totalRev - exp;
      const margin = totalRev > 0 ? Math.round((profit / totalRev) * 1000) / 10 : 0;

      return {
        monthKey: key,
        label: formatMonthLabel(key),
        clientRev,
        otherRev,
        revenus: totalRev,
        depenses: exp,
        benefice: profit,
        marge: margin,
      };
    });
  }, [db.payments, db.revenues, db.expenses, dateFilter]);

  // Expense breakdown by category
  const expenseByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const ex of periodExpenses) {
      if (ex.status === 'Annulée') continue;
      map.set(ex.category, (map.get(ex.category) || 0) + ex.amount);
    }
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [periodExpenses]);

  // Revenue sources breakdown
  const revenueBySource = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of periodPayments) {
      if (p.status !== 'Payé' && p.status !== 'Partiel') continue;
      const pack = db.packs.find((pk) => pk.id === p.packId);
      const key = pack ? pack.code : 'Clients (hors pack)';
      map.set(key, (map.get(key) || 0) + p.amount);
    }
    for (const r of periodOtherRevenues) {
      if (r.status !== 'Encaissé') continue;
      map.set(r.category, (map.get(r.category) || 0) + r.amount);
    }
    return Array.from(map.entries())
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value);
  }, [periodPayments, periodOtherRevenues, db.packs]);

  // Unified revenues list
  const unifiedRevenues = useMemo(() => {
    type UnifiedRev = {
      id: string;
      origin: 'CLIENT' | 'OTHER';
      reference: string;
      date: string;
      title: string;
      category: string;
      party: string;
      method: PaymentMethod;
      status: string;
      amount: number;
      rawOther?: RevenueEntry;
    };

    const items: UnifiedRev[] = [];

    for (const p of periodPayments) {
      const cli = db.clients.find((c) => c.id === p.clientId);
      const pk = db.packs.find((pack) => pack.id === p.packId);
      items.push({
        id: `pay_${p.id}`,
        origin: 'CLIENT',
        reference: p.reference,
        date: p.paymentDate,
        title: p.notes || `Règlement client${pk ? ` (${pk.code})` : ''}`,
        category: pk ? pk.code : 'Paiement client',
        party: cli?.companyName || 'Client',
        method: p.paymentMethod,
        status: p.status,
        amount: p.amount,
      });
    }

    for (const r of periodOtherRevenues) {
      items.push({
        id: `rev_${r.id}`,
        origin: 'OTHER',
        reference: r.reference,
        date: r.revenueDate,
        title: r.title,
        category: r.category,
        party: r.source || '—',
        method: r.paymentMethod,
        status: r.status,
        amount: r.amount,
        rawOther: r,
      });
    }

    const q = revenueSearch.trim().toLowerCase();
    return items
      .filter((it) => {
        if (revenueOriginFilter !== 'ALL' && it.origin !== revenueOriginFilter) return false;
        if (q) {
          const hay = `${it.reference} ${it.title} ${it.category} ${it.party} ${it.method}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [periodPayments, periodOtherRevenues, db.clients, db.packs, revenueSearch, revenueOriginFilter]);

  // Filtered Expenses list
  const filteredExpenses = useMemo(() => {
    const q = expenseSearch.trim().toLowerCase();
    return periodExpenses
      .filter((ex) => {
        if (expenseCategoryFilter !== 'ALL' && ex.category !== expenseCategoryFilter) return false;
        if (expenseStatusFilter !== 'ALL' && ex.status !== expenseStatusFilter) return false;
        if (expenseRecurrenceFilter !== 'ALL' && ex.recurrence !== expenseRecurrenceFilter) return false;
        if (q) {
          const hay = `${ex.reference} ${ex.title} ${ex.category} ${ex.vendor} ${ex.notes}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));
  }, [periodExpenses, expenseSearch, expenseCategoryFilter, expenseStatusFilter, expenseRecurrenceFilter]);

  const activePayrollEstimate = useMemo(() => {
    return db.employees
      .filter((e) => e.status === 'Actif' || e.status === 'En congé')
      .reduce((s, e) => s + (e.monthlySalary || 0), 0);
  }, [db.employees]);

  // Handlers
  const openCreateExpense = () => {
    setEditingExpense(null);
    setExpenseForm(makeEmptyExpenseForm());
    setExpenseErrors({});
    setExpenseModalOpen(true);
  };

  const openEditExpense = (ex: Expense) => {
    setEditingExpense(ex);
    setExpenseForm({
      title: ex.title,
      category: ex.category,
      amount: String(ex.amount),
      expenseDate: ex.expenseDate,
      paymentMethod: ex.paymentMethod,
      status: ex.status,
      recurrence: ex.recurrence,
      vendor: ex.vendor,
      employeeId: ex.employeeId || '',
      notes: ex.notes,
    });
    setExpenseErrors({});
    setExpenseModalOpen(true);
  };

  const handleSaveExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = expenseSchema.safeParse({
      ...expenseForm,
      employeeId: expenseForm.employeeId || null,
    });
    if (!parsed.success) {
      setExpenseErrors(extractZodErrors(parsed.error));
      return;
    }
    const payload = {
      ...parsed.data,
      employeeId: parsed.data.employeeId || null,
    };
    const res = editingExpense
      ? updateExpense(editingExpense.id, payload)
      : addExpense(payload);
    if (!res.ok) {
      pushToast('error', res.error || 'Enregistrement impossible.');
      return;
    }
    setExpenseModalOpen(false);
    setEditingExpense(null);
  };

  const openCreateRevenue = () => {
    setEditingRevenue(null);
    setRevenueForm(makeEmptyRevenueForm());
    setRevenueErrors({});
    setRevenueModalOpen(true);
  };

  const openEditRevenue = (rev: RevenueEntry) => {
    setEditingRevenue(rev);
    setRevenueForm({
      title: rev.title,
      category: rev.category,
      amount: String(rev.amount),
      revenueDate: rev.revenueDate,
      paymentMethod: rev.paymentMethod,
      status: rev.status,
      source: rev.source,
      notes: rev.notes,
    });
    setRevenueErrors({});
    setRevenueModalOpen(true);
  };

  const handleSaveRevenue = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = revenueEntrySchema.safeParse(revenueForm);
    if (!parsed.success) {
      setRevenueErrors(extractZodErrors(parsed.error));
      return;
    }
    const res = editingRevenue
      ? updateRevenue(editingRevenue.id, parsed.data)
      : addRevenue(parsed.data);
    if (!res.ok) {
      pushToast('error', res.error || 'Enregistrement impossible.');
      return;
    }
    setRevenueModalOpen(false);
    setEditingRevenue(null);
  };

  const handleGeneratePayroll = () => {
    const res = generateMonthlyPayrollExpense();
    if (!res.ok) {
      pushToast('info', res.error || 'Action impossible.');
    }
  };

  const handleExportCSV = () => {
    if (tab === 'expenses') {
      exportToCSV(
        'expert-digital-depenses.csv',
        ['Référence', 'Date', 'Libellé', 'Catégorie', 'Fournisseur', 'Récurrence', 'Mode', 'Statut', `Montant (${currency})`],
        filteredExpenses.map((ex) => [
          ex.reference,
          ex.expenseDate,
          ex.title,
          ex.category,
          ex.vendor,
          ex.recurrence,
          ex.paymentMethod,
          ex.status,
          ex.amount.toFixed(2),
        ]),
      );
      pushToast('success', 'Export CSV des dépenses téléchargé.');
    } else if (tab === 'revenues') {
      exportToCSV(
        'expert-digital-revenus.csv',
        ['Référence', 'Date', 'Origine', 'Libellé', 'Catégorie', 'Client / Source', 'Mode', 'Statut', `Montant (${currency})`],
        unifiedRevenues.map((r) => [
          r.reference,
          r.date,
          r.origin === 'CLIENT' ? 'Paiement client' : 'Autre revenu',
          r.title,
          r.category,
          r.party,
          r.method,
          r.status,
          r.amount.toFixed(2),
        ]),
      );
      pushToast('success', 'Export CSV des revenus téléchargé.');
    } else {
      exportToCSV(
        'expert-digital-compte-resultat.csv',
        ['Mois', `Revenus clients (${currency})`, `Autres revenus (${currency})`, `Total revenus (${currency})`, `Dépenses (${currency})`, `Bénéfice net (${currency})`, 'Marge (%)'],
        monthlySeries.map((m) => [
          m.label,
          m.clientRev.toFixed(2),
          m.otherRev.toFixed(2),
          m.revenus.toFixed(2),
          m.depenses.toFixed(2),
          m.benefice.toFixed(2),
          m.marge,
        ]),
      );
      pushToast('success', 'Export CSV du compte de résultat téléchargé.');
    }
    logActivity('EXPORT', 'Rapport', 'Export Finances CSV', `Onglet ${tab} exporté en CSV.`);
  };

  const handleExportPDF = () => {
    exportToPDF({
      filename: 'expert-digital-finances-resultats.pdf',
      title: 'Rapport financier — Revenus, Dépenses & Bénéfices',
      companyName: db.settings.companyName,
      summaryLines: [
        { label: 'Revenus encaissés', value: formatCurrency(kpis.totalRevenue, currency) },
        { label: 'Dépenses payées', value: formatCurrency(kpis.totalExpensesPaid, currency) },
        { label: 'Bénéfice net', value: formatCurrency(kpis.netProfit, currency) },
        { label: 'Marge nette', value: `${kpis.profitMargin} %` },
      ],
      headers: ['Mois', 'Rev. clients', 'Autres rev.', 'Total revenus', 'Dépenses', 'Bénéfice net', 'Marge'],
      rows: monthlySeries.map((m) => [
        m.label,
        formatCurrency(m.clientRev, currency),
        formatCurrency(m.otherRev, currency),
        formatCurrency(m.revenus, currency),
        formatCurrency(m.depenses, currency),
        formatCurrency(m.benefice, currency),
        `${m.marge} %`,
      ]),
    });
    logActivity('EXPORT', 'Rapport', 'Rapport Finances PDF', 'Compte de résultat exporté en PDF.');
    pushToast('success', 'Rapport financier PDF téléchargé.');
  };

  if (!hasFinancialAccess) {
    return (
      <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-12 text-center">
        <Lock className="h-9 w-9 mx-auto text-[#D4AF37] mb-3" />
        <h1 className="text-xl font-bold text-[#111827] dark:text-white">Accès restreint</h1>
        <p className="mt-1.5 text-sm text-[#6B7280] dark:text-[#94A3B8]">
          Le module Finances & Résultats est réservé aux rôles Administrateur et Manager.
        </p>
      </div>
    );
  }

  const inputClass =
    'w-full h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white focus:border-[#D4AF37] focus:bg-white dark:focus:bg-[#111827] outline-none transition-colors';
  const labelClass = 'block text-[11.5px] font-medium text-[#374151] dark:text-[#CBD5E1] mb-1';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#111827] dark:text-white tracking-tight">
            Finances & Résultats
          </h1>
          <p className="mt-1 text-sm text-[#6B7280] dark:text-[#94A3B8]">
            Suivi en temps réel des revenus (paiements clients + annexes), dépenses, bénéfice net et marges.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs font-medium text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={handleExportPDF}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#D4AF37]/60 bg-white dark:bg-[#111827] text-xs font-semibold text-[#9A7B16] dark:text-[#D4AF37] hover:bg-[#D4AF37]/10 whitespace-nowrap shrink-0"
          >
            <FileDown className="h-3.5 w-3.5" />
            PDF
          </button>
          {can('manage_finances') && (
            <>
              {can('view_salaries') && activePayrollEstimate > 0 && (
                <button
                  type="button"
                  onClick={handleGeneratePayroll}
                  title={`Ajouter la masse salariale du mois (${formatCurrency(activePayrollEstimate, currency)})`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs font-medium text-[#111827] dark:text-white hover:border-[#D4AF37] whitespace-nowrap shrink-0"
                >
                  <Users className="h-3.5 w-3.5 text-[#D4AF37]" />
                  Masse salariale
                </button>
              )}
              <button
                type="button"
                onClick={openCreateRevenue}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Revenu
              </button>
              <button
                type="button"
                onClick={openCreateExpense}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#111827] hover:bg-[#1F2937] text-white dark:bg-[#D4AF37] dark:text-[#111827] text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                Dépense
              </button>
            </>
          )}
        </div>
      </div>

      {/* Period Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 p-1 rounded-lg bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044]">
          {PRESET_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setDateFilter((f) => ({ ...f, preset: opt.id }))}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                dateFilter.preset === opt.id
                  ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] font-semibold'
                  : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {dateFilter.preset === 'custom' && (
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={dateFilter.startDate}
              onChange={(e) => setDateFilter((f) => ({ ...f, startDate: e.target.value }))}
              className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs"
            />
            <span className="text-xs text-[#6B7280]">au</span>
            <input
              type="date"
              value={dateFilter.endDate}
              onChange={(e) => setDateFilter((f) => ({ ...f, endDate: e.target.value }))}
              className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs"
            />
          </div>
        )}
      </div>

      {/* 6 KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        {[
          {
            label: 'Revenus encaissés',
            value: formatCurrency(kpis.totalRevenue, currency),
            icon: ArrowUpRight,
            sub: `${formatCurrency(kpis.clientCollected, currency)} clients`,
            accent: 'text-emerald-600 dark:text-emerald-400',
          },
          {
            label: 'Dépenses payées',
            value: formatCurrency(kpis.totalExpensesPaid, currency),
            icon: ArrowDownRight,
            sub: `Ratio : ${kpis.expenseRatio}% des revenus`,
            accent: 'text-red-600 dark:text-red-400',
          },
          {
            label: 'Bénéfice net',
            value: formatCurrency(kpis.netProfit, currency),
            icon: kpis.netProfit >= 0 ? TrendingUp : TrendingDown,
            sub: kpis.netProfit >= 0 ? 'résultat positif' : 'résultat déficitaire',
            accent:
              kpis.netProfit >= 0
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-red-600 dark:text-red-400',
          },
          {
            label: 'Marge nette',
            value: `${kpis.profitMargin} %`,
            icon: Percent,
            sub: 'rentabilité période',
            accent: 'text-[#D4AF37]',
          },
          {
            label: 'Charges à payer',
            value: formatCurrency(kpis.totalExpensesPending, currency),
            icon: Clock,
            sub: `${periodExpenses.filter((e) => e.status === 'À payer').length} dépense(s) prévue(s)`,
            accent: 'text-amber-600 dark:text-amber-400',
          },
          {
            label: 'Revenus en attente',
            value: formatCurrency(kpis.pendingRevenue, currency),
            icon: Wallet,
            sub: 'à encaisser',
            accent: 'text-[#D4AF37]',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11.5px] font-medium text-[#6B7280] dark:text-[#94A3B8] truncate">
                  {card.label}
                </p>
                <Icon className={`h-4 w-4 shrink-0 ${card.accent}`} />
              </div>
              <p className="mt-2 text-lg font-mono font-bold text-[#111827] dark:text-white tabular-nums truncate">
                {card.value}
              </p>
              <p className="mt-1 text-[11px] text-[#6B7280] dark:text-[#94A3B8] truncate">
                {card.sub}
              </p>
            </div>
          );
        })}
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] w-fit">
        {[
          { id: 'overview', label: 'Aperçu & Statistiques', icon: BarChart3 },
          { id: 'revenues', label: `Revenus (${unifiedRevenues.length})`, icon: ArrowUpRight },
          { id: 'expenses', label: `Dépenses (${filteredExpenses.length})`, icon: ArrowDownRight },
          { id: 'pnl', label: 'Compte de résultat', icon: TrendingUp },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827]'
                  : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* ==================== TAB 1: OVERVIEW & CHARTS ==================== */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Monthly Revenue vs Expense vs Profit */}
          <div className="xl:col-span-8 rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
            <h2 className="text-sm font-semibold text-[#111827] dark:text-white">
              Revenus, dépenses & bénéfice net par mois
            </h2>
            <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] mt-0.5 mb-4">
              Comparaison mensuelle basée sur les encaissements et charges réellement enregistrés.
            </p>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(val) => formatCurrency(Number(val), currency)}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="revenus" name="Revenus" fill="#059669" radius={[4, 4, 0, 0]} maxBarSize={28} />
                  <Bar dataKey="depenses" name="Dépenses" fill={isDark ? '#64748B' : '#111827'} radius={[4, 4, 0, 0]} maxBarSize={28} />
                  <Line type="monotone" dataKey="benefice" name="Bénéfice net" stroke="#D4AF37" strokeWidth={2.5} dot={{ r: 3.5, fill: '#D4AF37' }} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Expenses by Category Donut */}
          <div className="xl:col-span-4 rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5 flex flex-col">
            <h2 className="text-sm font-semibold text-[#111827] dark:text-white">
              Répartition des dépenses
            </h2>
            <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] mt-0.5 mb-3">
              Hors dépenses annulées.
            </p>
            {expenseByCategory.length === 0 ? (
              <div className="flex-1 flex items-center justify-center text-xs text-[#6B7280] dark:text-[#94A3B8] py-12 text-center">
                Aucune dépense enregistrée sur cette période.
              </div>
            ) : (
              <>
                <div className="h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={expenseByCategory}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={45}
                        outerRadius={72}
                        paddingAngle={2}
                      >
                        {expenseByCategory.map((_, i) => (
                          <Cell key={i} fill={CHART_PALETTE[i % CHART_PALETTE.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(val) => formatCurrency(Number(val), currency)}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-3 space-y-1.5 max-h-36 overflow-y-auto pr-1">
                  {expenseByCategory.map((item, i) => {
                    const totalExp = expenseByCategory.reduce((s, x) => s + x.value, 0);
                    const pct = totalExp > 0 ? Math.round((item.value / totalExp) * 100) : 0;
                    return (
                      <div key={item.name} className="flex items-center justify-between text-xs gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="h-2.5 w-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: CHART_PALETTE[i % CHART_PALETTE.length] }}
                          />
                          <span className="truncate text-[#374151] dark:text-[#CBD5E1]">
                            {item.name}
                          </span>
                        </div>
                        <span className="font-mono text-[11px] font-semibold text-[#111827] dark:text-white shrink-0 tabular-nums">
                          {formatCurrency(item.value, currency)} ({pct}%)
                        </span>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Revenue Sources */}
          <div className="xl:col-span-6 rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
            <h2 className="text-sm font-semibold text-[#111827] dark:text-white">
              Sources de revenus
            </h2>
            <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] mt-0.5 mb-4">
              Ventilation entre packs clients et revenus annexes encaissés.
            </p>
            {revenueBySource.length === 0 ? (
              <div className="h-60 flex items-center justify-center text-xs text-[#6B7280] dark:text-[#94A3B8]">
                Aucun revenu encaissé sur cette période.
              </div>
            ) : (
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={revenueBySource} layout="vertical" margin={{ left: 10, right: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                    <XAxis type="number" tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={120}
                      tick={{ fill: tickColor, fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(val) => formatCurrency(Number(val), currency)}
                    />
                    <Bar dataKey="value" name="Revenus" fill="#D4AF37" radius={[0, 4, 4, 0]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>

          {/* Profit Margin Trend */}
          <div className="xl:col-span-6 rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
            <h2 className="text-sm font-semibold text-[#111827] dark:text-white">
              Évolution de la marge bénéficiaire (%)
            </h2>
            <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] mt-0.5 mb-4">
              Taux de rentabilité mensuel net (bénéfice / revenus totaux).
            </p>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={monthlySeries}>
                  <defs>
                    <linearGradient id="marginGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#D4AF37" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#D4AF37" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                  <XAxis dataKey="label" tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: tickColor, fontSize: 11 }} axisLine={false} tickLine={false} unit="%" />
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(val) => `${Number(val)} %`}
                  />
                  <Area type="monotone" dataKey="marge" name="Marge nette" stroke="#D4AF37" strokeWidth={2.5} fill="url(#marginGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TAB 2: REVENUES ==================== */}
      {tab === 'revenues' && (
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] overflow-hidden">
          <div className="p-4 border-b border-[#E5E7EB] dark:border-[#243044] flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search className="h-4 w-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={revenueSearch}
                onChange={(e) => setRevenueSearch(e.target.value)}
                placeholder="Rechercher un revenu, client ou référence..."
                className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs outline-none focus:border-[#D4AF37]"
              />
            </div>
            <div className="flex items-center gap-2">
              <select
                value={revenueOriginFilter}
                onChange={(e) => setRevenueOriginFilter(e.target.value as typeof revenueOriginFilter)}
                className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs outline-none"
              >
                <option value="ALL">Toutes les sources</option>
                <option value="CLIENT">Paiements clients (auto)</option>
                <option value="OTHER">Autres revenus (manuels)</option>
              </select>
              <button
                type="button"
                onClick={() => setActiveRoute('payments')}
                className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] whitespace-nowrap shrink-0"
              >
                Gérer paiements clients
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[880px]">
              <thead>
                <tr className="border-b border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/60 text-[11.5px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                  <th className="py-3 px-4">Référence</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Libellé / Source</th>
                  <th className="py-3 px-4">Catégorie</th>
                  <th className="py-3 px-4">Mode</th>
                  <th className="py-3 px-4">Statut</th>
                  <th className="py-3 px-4 text-right">Montant</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937] text-xs">
                {unifiedRevenues.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 px-4 text-center text-[#6B7280] dark:text-[#94A3B8]">
                      Aucun revenu enregistré sur cette période.
                    </td>
                  </tr>
                ) : (
                  unifiedRevenues.map((r) => (
                    <tr key={r.id} className="hover:bg-[#F9FAFB] dark:hover:bg-[#1A2232]/50">
                      <td className="py-3 px-4 font-mono font-semibold text-[#111827] dark:text-[#D4AF37] whitespace-nowrap">
                        {r.reference}
                      </td>
                      <td className="py-3 px-4 text-[#4B5563] dark:text-[#CBD5E1] tabular-nums whitespace-nowrap">
                        {formatDate(r.date, db.settings.timezone)}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#111827] dark:text-white">{r.title}</p>
                        <p className="text-[11px] text-[#6B7280] dark:text-[#94A3B8]">{r.party}</p>
                      </td>
                      <td className="py-3 px-4 text-[#4B5563] dark:text-[#CBD5E1]">{r.category}</td>
                      <td className="py-3 px-4 text-[#4B5563] dark:text-[#CBD5E1] whitespace-nowrap">{r.method}</td>
                      <td className="py-3 px-4"><StatusLabel status={r.status} /></td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                        + {formatCurrency(r.amount, currency)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {r.origin === 'OTHER' && r.rawOther ? (
                          <div className="inline-flex items-center gap-1">
                            {can('manage_finances') && (
                              <button
                                type="button"
                                onClick={() => openEditRevenue(r.rawOther!)}
                                title="Modifier"
                                className="p-1.5 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#D4AF37]/15"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {can('delete_finances') && (
                              <button
                                type="button"
                                onClick={() => setDeletingRevenue(r.rawOther!)}
                                title="Supprimer"
                                className="p-1.5 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-red-50 dark:hover:bg-red-500/15 hover:text-red-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setActiveRoute('payments')}
                            className="text-[11px] font-medium text-[#9A7B16] dark:text-[#D4AF37] hover:underline whitespace-nowrap"
                          >
                            Module Paiements
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== TAB 3: EXPENSES ==================== */}
      {tab === 'expenses' && (
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] overflow-hidden">
          <div className="p-4 border-b border-[#E5E7EB] dark:border-[#243044] grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-2.5">
            <div className="relative xl:col-span-2">
              <Search className="h-4 w-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={expenseSearch}
                onChange={(e) => setExpenseSearch(e.target.value)}
                placeholder="Rechercher une dépense, fournisseur..."
                className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs outline-none focus:border-[#D4AF37]"
              />
            </div>
            <select
              value={expenseCategoryFilter}
              onChange={(e) => setExpenseCategoryFilter(e.target.value)}
              className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs outline-none"
            >
              <option value="ALL">Toutes catégories</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              value={expenseStatusFilter}
              onChange={(e) => setExpenseStatusFilter(e.target.value)}
              className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs outline-none"
            >
              <option value="ALL">Tous statuts</option>
              {EXPENSE_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <select
              value={expenseRecurrenceFilter}
              onChange={(e) => setExpenseRecurrenceFilter(e.target.value)}
              className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs outline-none"
            >
              <option value="ALL">Toutes récurrences</option>
              {EXPENSE_RECURRENCES.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[920px]">
              <thead>
                <tr className="border-b border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/60 text-[11.5px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                  <th className="py-3 px-4">Référence</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Libellé / Fournisseur</th>
                  <th className="py-3 px-4">Catégorie</th>
                  <th className="py-3 px-4">Récurrence</th>
                  <th className="py-3 px-4">Statut</th>
                  <th className="py-3 px-4 text-right">Montant</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937] text-xs">
                {filteredExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 px-4 text-center text-[#6B7280] dark:text-[#94A3B8]">
                      Aucune dépense enregistrée sur cette période.
                    </td>
                  </tr>
                ) : (
                  filteredExpenses.map((ex) => (
                    <tr key={ex.id} className="hover:bg-[#F9FAFB] dark:hover:bg-[#1A2232]/50">
                      <td className="py-3 px-4 font-mono font-semibold text-[#111827] dark:text-[#D4AF37] whitespace-nowrap">
                        {ex.reference}
                      </td>
                      <td className="py-3 px-4 text-[#4B5563] dark:text-[#CBD5E1] tabular-nums whitespace-nowrap">
                        {formatDate(ex.expenseDate, db.settings.timezone)}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#111827] dark:text-white">{ex.title}</p>
                        <p className="text-[11px] text-[#6B7280] dark:text-[#94A3B8]">
                          {ex.vendor || '—'} · {ex.paymentMethod}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-[#4B5563] dark:text-[#CBD5E1]">{ex.category}</td>
                      <td className="py-3 px-4 text-[#6B7280] dark:text-[#94A3B8]">{ex.recurrence}</td>
                      <td className="py-3 px-4"><StatusLabel status={ex.status} /></td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-[#111827] dark:text-white tabular-nums whitespace-nowrap">
                        - {formatCurrency(ex.amount, currency)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          {can('manage_finances') && ex.status === 'À payer' && (
                            <button
                              type="button"
                              onClick={() => updateExpense(ex.id, { status: 'Payée' })}
                              title="Marquer comme payée"
                              className="p-1.5 rounded-lg text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/15"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {can('manage_finances') && (
                            <button
                              type="button"
                              onClick={() => openEditExpense(ex)}
                              title="Modifier"
                              className="p-1.5 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#D4AF37]/15"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {can('delete_finances') && (
                            <button
                              type="button"
                              onClick={() => setDeletingExpense(ex)}
                              title="Supprimer"
                              className="p-1.5 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-red-50 dark:hover:bg-red-500/15 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== TAB 4: P&L TABLE ==================== */}
      {tab === 'pnl' && (
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] overflow-hidden">
          <div className="p-4 border-b border-[#E5E7EB] dark:border-[#243044] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[#111827] dark:text-white">
                Compte de résultat mensuel simplifié
              </h2>
              <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">
                Synthèse des revenus encaissés, dépenses payées, résultat net et marge bénéficiaire.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="border-b border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/60 text-[11.5px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                  <th className="py-3 px-4">Mois</th>
                  <th className="py-3 px-4 text-right">Revenus clients</th>
                  <th className="py-3 px-4 text-right">Autres revenus</th>
                  <th className="py-3 px-4 text-right">Total revenus</th>
                  <th className="py-3 px-4 text-right">Dépenses payées</th>
                  <th className="py-3 px-4 text-right">Bénéfice net</th>
                  <th className="py-3 px-4 text-right">Marge (%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937] text-xs font-mono tabular-nums">
                {monthlySeries.map((m) => (
                  <tr key={m.monthKey} className="hover:bg-[#F9FAFB] dark:hover:bg-[#1A2232]/50">
                    <td className="py-3 px-4 font-sans font-semibold text-[#111827] dark:text-white capitalize">
                      {m.label}
                    </td>
                    <td className="py-3 px-4 text-right text-[#4B5563] dark:text-[#CBD5E1]">
                      {formatCurrency(m.clientRev, currency)}
                    </td>
                    <td className="py-3 px-4 text-right text-[#4B5563] dark:text-[#CBD5E1]">
                      {formatCurrency(m.otherRev, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(m.revenus, currency)}
                    </td>
                    <td className="py-3 px-4 text-right text-red-600 dark:text-red-400">
                      {formatCurrency(m.depenses, currency)}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-bold ${
                        m.benefice >= 0
                          ? 'text-[#111827] dark:text-[#D4AF37]'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {formatCurrency(m.benefice, currency)}
                    </td>
                    <td className="py-3 px-4 text-right text-[#4B5563] dark:text-[#CBD5E1]">
                      {m.revenus > 0 ? `${m.marge} %` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-[#D4AF37]/50 bg-[#111827] text-white text-xs font-mono font-bold tabular-nums">
                  <td className="py-3.5 px-4 font-sans text-[#D4AF37]">TOTAL PÉRIODE</td>
                  <td className="py-3.5 px-4 text-right">
                    {formatCurrency(monthlySeries.reduce((s, m) => s + m.clientRev, 0), currency)}
                  </td>
                  <td className="py-3.5 px-4 text-right">
                    {formatCurrency(monthlySeries.reduce((s, m) => s + m.otherRev, 0), currency)}
                  </td>
                  <td className="py-3.5 px-4 text-right text-emerald-400">
                    {formatCurrency(monthlySeries.reduce((s, m) => s + m.revenus, 0), currency)}
                  </td>
                  <td className="py-3.5 px-4 text-right text-red-300">
                    {formatCurrency(monthlySeries.reduce((s, m) => s + m.depenses, 0), currency)}
                  </td>
                  <td className="py-3.5 px-4 text-right text-[#D4AF37]">
                    {formatCurrency(monthlySeries.reduce((s, m) => s + m.benefice, 0), currency)}
                  </td>
                  <td className="py-3.5 px-4 text-right text-[#D4AF37]">
                    {(() => {
                      const tr = monthlySeries.reduce((s, m) => s + m.revenus, 0);
                      const tb = monthlySeries.reduce((s, m) => s + m.benefice, 0);
                      return tr > 0 ? `${(Math.round((tb / tr) * 1000) / 10)} %` : '—';
                    })()}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* ==================== MODAL: EXPENSE ==================== */}
      <Modal
        open={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        title={editingExpense ? `Modifier ${editingExpense.reference}` : 'Nouvelle dépense'}
        subtitle="Les dépenses payées sont immédiatement déduites du bénéfice net et de la marge."
        size="lg"
      >
        <form onSubmit={handleSaveExpense} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className={labelClass}>Libellé de la dépense *</label>
              <input
                type="text"
                value={expenseForm.title}
                onChange={(e) => setExpenseForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Ex. Abonnement Figma Pro, Loyer Casablanca..."
                className={inputClass}
              />
              {expenseErrors.title && (
                <p className="mt-1 text-[11px] text-red-600">{expenseErrors.title}</p>
              )}
            </div>
            <div>
              <label className={labelClass}>Catégorie</label>
              <select
                value={expenseForm.category}
                onChange={(e) =>
                  setExpenseForm((f) => ({ ...f, category: e.target.value as ExpenseCategory }))
                }
                className={inputClass}
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Montant ({currency}) *</label>
              <input
                type="number"
                min="0.01"
                step="any"
                value={expenseForm.amount}
                onChange={(e) => setExpenseForm((f) => ({ ...f, amount: e.target.value }))}
                className={`${inputClass} font-mono tabular-nums`}
              />
              {expenseErrors.amount && (
                <p className="mt-1 text-[11px] text-red-600">{expenseErrors.amount}</p>
              )}
            </div>
            <div>
              <label className={labelClass}>Date *</label>
              <input
                type="date"
                value={expenseForm.expenseDate}
                onChange={(e) => setExpenseForm((f) => ({ ...f, expenseDate: e.target.value }))}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Fournisseur / Bénéficiaire</label>
              <input
                type="text"
                value={expenseForm.vendor}
                onChange={(e) => setExpenseForm((f) => ({ ...f, vendor: e.target.value }))}
                placeholder="Ex. AWS, Bailleur, Prestataire..."
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Mode de paiement</label>
              <select
                value={expenseForm.paymentMethod}
                onChange={(e) =>
                  setExpenseForm((f) => ({ ...f, paymentMethod: e.target.value as PaymentMethod }))
                }
                className={inputClass}
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Statut</label>
              <select
                value={expenseForm.status}
                onChange={(e) =>
                  setExpenseForm((f) => ({ ...f, status: e.target.value as ExpenseStatus }))
                }
                className={inputClass}
              >
                {EXPENSE_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Récurrence</label>
              <select
                value={expenseForm.recurrence}
                onChange={(e) =>
                  setExpenseForm((f) => ({ ...f, recurrence: e.target.value as ExpenseRecurrence }))
                }
                className={inputClass}
              >
                {EXPENSE_RECURRENCES.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Collaborateur lié (optionnel)</label>
              <select
                value={expenseForm.employeeId}
                onChange={(e) => setExpenseForm((f) => ({ ...f, employeeId: e.target.value }))}
                className={inputClass}
              >
                <option value="">— Aucun —</option>
                {db.employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.firstName} {emp.lastName}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Notes</label>
              <textarea
                rows={2}
                value={expenseForm.notes}
                onChange={(e) => setExpenseForm((f) => ({ ...f, notes: e.target.value }))}
                className="w-full p-2.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs outline-none focus:border-[#D4AF37]"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E5E7EB] dark:border-[#243044]">
            <button
              type="button"
              onClick={() => setExpenseModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-xs font-semibold"
            >
              {editingExpense ? 'Mettre à jour' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </Modal>

      {/* ==================== MODAL: OTHER REVENUE ==================== */}
      <Modal
        open={revenueModalOpen}
        onClose={() => setRevenueModalOpen(false)}
        title={editingRevenue ? `Modifier ${editingRevenue.reference}` : 'Nouveau revenu annexe'}
        subtitle="Les paiements clients sont automatiquement inclus depuis le module Paiements."
        size="lg"
      >
        <form onSubmit={handleSaveRevenue} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className={labelClass}>Libellé du revenu *</label>
              <input
                type="text"
                value={revenueForm.title}
                onChange={(e) => setRevenueForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Ex. Atelier formation, commission partenariat..."
                className={inputClass}
              />
              {revenueErrors.title && (
                <p className="mt-1 text-[11px] text-red-600">{revenueErrors.title}</p>
              )}
            </div>
            <div>
              <label className={labelClass}>Catégorie</label>
              <select
                value={revenueForm.category}
                onChange={(e) =>
                  setRevenueForm((f) => ({ ...f, category: e.target.value as RevenueCategory }))
                }
                className={inputClass}
              >
                {REVENUE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Montant ({currency}) *</label>
              <input
                type="number"
                min="0.01"
                step="any"
                value={revenueForm.amount}
                onChange={(e) => setRevenueForm((f) => ({ ...f, amount: e.target.value }))}
                className={`${inputClass} font-mono tabular-nums`}
              />
              {revenueErrors.amount && (
                <p className="mt-1 text-[11px] text-red-600">{revenueErrors.amount}</p>
              )}
            </div>
            <div>
              <label className={labelClass}>Date *</label>
              <input
                type="date"
                value={revenueForm.revenueDate}
                onChange={(e) => setRevenueForm((f) => ({ ...f, revenueDate: e.target.value }))}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Source / Partenaire</label>
              <input
                type="text"
                value={revenueForm.source}
                onChange={(e) => setRevenueForm((f) => ({ ...f, source: e.target.value }))}
                placeholder="Ex. Programme partenaire..."
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Mode d’encaissement</label>
              <select
                value={revenueForm.paymentMethod}
                onChange={(e) =>
                  setRevenueForm((f) => ({ ...f, paymentMethod: e.target.value as PaymentMethod }))
                }
                className={inputClass}
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Statut</label>
              <select
                value={revenueForm.status}
                onChange={(e) =>
                  setRevenueForm((f) => ({ ...f, status: e.target.value as RevenueStatus }))
                }
                className={inputClass}
              >
                {REVENUE_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Notes</label>
              <textarea
                rows={2}
                value={revenueForm.notes}
                onChange={(e) => setRevenueForm((f) => ({ ...f, notes: e.target.value }))}
                className="w-full p-2.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs outline-none focus:border-[#D4AF37]"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#E5E7EB] dark:border-[#243044]">
            <button
              type="button"
              onClick={() => setRevenueModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-xs font-semibold"
            >
              {editingRevenue ? 'Mettre à jour' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deletingExpense)}
        onClose={() => setDeletingExpense(null)}
        onConfirm={() => {
          if (deletingExpense) deleteExpense(deletingExpense.id);
        }}
        title="Supprimer cette dépense ?"
        description={
          deletingExpense
            ? `${deletingExpense.reference} — ${deletingExpense.title} (${formatCurrency(deletingExpense.amount, currency)}) sera définitivement supprimée.`
            : ''
        }
      />

      <ConfirmModal
        open={Boolean(deletingRevenue)}
        onClose={() => setDeletingRevenue(null)}
        onConfirm={() => {
          if (deletingRevenue) deleteRevenue(deletingRevenue.id);
        }}
        title="Supprimer ce revenu ?"
        description={
          deletingRevenue
            ? `${deletingRevenue.reference} — ${deletingRevenue.title} (${formatCurrency(deletingRevenue.amount, currency)}) sera définitivement supprimé.`
            : ''
        }
      />
    </div>
  );
};
