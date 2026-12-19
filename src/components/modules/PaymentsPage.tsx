import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Eye,
  FileDown,
  FileText,
  History,
  Pencil,
  Plus,
  Receipt,
  Search,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useAppData } from '../../hooks/useAppData.tsx';
import {
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  type Client,
  type Invoice,
  type Payment,
  type PaymentMethod,
  type PaymentStatus,
} from '../../types/index.ts';
import {
  calculateQuoteTotals,
  exportClientStatementToPDF,
  exportPaymentReceiptToPDF,
  exportToCSV,
  exportToPDF,
  formatCurrency,
  formatDate,
} from '../../utils/formatters.ts';
import { extractZodErrors, paymentSchema } from '../../utils/validation.ts';
import { ConfirmModal, Modal } from '../ui/Modal.tsx';
import { StatusLabel } from '../ui/StatusLabel.tsx';

type PaymentFormState = {
  clientId: string;
  packId: string;
  invoiceId: string;
  amount: string;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  status: PaymentStatus;
  notes: string;
};

type ClientLedgerRow = {
  client: Client;
  sourceLabel: 'Factures TTC' | 'Contrat';
  totalDue: number;
  totalPaid: number;
  pendingAmount: number;
  remainingBalance: number;
  progressPercent: number;
  payments: Payment[];
  invoices: Invoice[];
  openInvoicesCount: number;
  lastPayment: Payment | null;
  computedStatus: PaymentStatus;
};

function makeEmptyPaymentForm(defaultClientId = '', defaultPackId = ''): PaymentFormState {
  return {
    clientId: defaultClientId,
    packId: defaultPackId,
    invoiceId: '',
    amount: '',
    paymentDate: new Date().toISOString().slice(0, 10),
    paymentMethod: 'Virement bancaire',
    status: 'Payé',
    notes: '',
  };
}

export const PaymentsPage: React.FC = () => {
  const {
    db,
    can,
    addPayment,
    updatePayment,
    deletePayment,
    selectedPaymentIdFromSearch,
    setSelectedPaymentIdFromSearch,
    logActivity,
    pushToast,
  } = useAppData();

  const [tab, setTab] = useState<'balances' | 'history'>('balances');

  // Balance tab filters
  const [balanceSearch, setBalanceSearch] = useState('');
  const [balanceFilter, setBalanceFilter] = useState<'ALL' | 'DUE' | 'PAID' | 'ALERT'>('ALL');

  // History tab filters
  const [historySearch, setHistorySearch] = useState('');
  const [historyClientFilter, setHistoryClientFilter] = useState('ALL');
  const [historyStatusFilter, setHistoryStatusFilter] = useState('ALL');
  const [historyMethodFilter, setHistoryMethodFilter] = useState('ALL');
  const [historyStart, setHistoryStart] = useState('');
  const [historyEnd, setHistoryEnd] = useState('');

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);
  const [form, setForm] = useState<PaymentFormState>(() => makeEmptyPaymentForm());
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [viewingClientId, setViewingClientId] = useState<string | null>(null);
  const [viewingPayment, setViewingPayment] = useState<Payment | null>(null);
  const [deletingPayment, setDeletingPayment] = useState<Payment | null>(null);

  const currency = db.settings.currency;

  useEffect(() => {
    if (selectedPaymentIdFromSearch) {
      const target = db.payments.find((p) => p.id === selectedPaymentIdFromSearch);
      if (target) {
        setTab('history');
        setViewingPayment(target);
      }
      setSelectedPaymentIdFromSearch(null);
    }
  }, [selectedPaymentIdFromSearch, db.payments, setSelectedPaymentIdFromSearch]);

  // Build per-client financial ledger (no double counting between contract & invoices)
  const clientLedgers = useMemo<ClientLedgerRow[]>(() => {
    return db.clients
      .map((client) => {
        const clientInvoices = db.invoices.filter(
          (i) => i.clientId === client.id && i.status !== 'Annulée',
        );
        const invoicedTotal = clientInvoices.reduce(
          (sum, inv) =>
            sum + calculateQuoteTotals(inv.items, inv.globalDiscountPercent, inv.taxRate).totalTTC,
          0,
        );
        const hasInvoices = invoicedTotal > 0;
        const totalDue = hasInvoices ? invoicedTotal : Math.max(0, client.contractAmount || 0);

        const clientPayments = db.payments
          .filter((p) => p.clientId === client.id)
          .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));

        const totalPaid = clientPayments
          .filter((p) => p.status === 'Payé' || p.status === 'Partiel')
          .reduce((sum, p) => sum + (p.amount || 0), 0);

        const pendingAmount = clientPayments
          .filter((p) => p.status === 'En attente' || p.status === 'Impayé')
          .reduce((sum, p) => sum + (p.amount || 0), 0);

        const remainingBalance = Math.max(0, totalDue - totalPaid);
        const progressPercent =
          totalDue > 0 ? Math.min(100, Math.round((totalPaid / totalDue) * 100)) : totalPaid > 0 ? 100 : 0;

        const openInvoicesCount = clientInvoices.filter((inv) => {
          const t = calculateQuoteTotals(inv.items, inv.globalDiscountPercent, inv.taxRate).totalTTC;
          return Math.max(0, t - (inv.amountPaid || 0)) > 0.01;
        }).length;

        let computedStatus: PaymentStatus = 'En attente';
        if (totalDue > 0 && remainingBalance <= 0.01) {
          computedStatus = 'Payé';
        } else if (totalPaid > 0.01) {
          computedStatus = 'Partiel';
        } else if (clientPayments.some((p) => p.status === 'Impayé') || client.paymentStatus === 'Impayé') {
          computedStatus = 'Impayé';
        }

        return {
          client,
          sourceLabel: hasInvoices ? ('Factures TTC' as const) : ('Contrat' as const),
          totalDue,
          totalPaid,
          pendingAmount,
          remainingBalance,
          progressPercent,
          payments: clientPayments,
          invoices: clientInvoices,
          openInvoicesCount,
          lastPayment: clientPayments[0] || null,
          computedStatus,
        };
      })
      .sort((a, b) => b.remainingBalance - a.remainingBalance || b.totalDue - a.totalDue);
  }, [db.clients, db.invoices, db.payments]);

  // Global KPIs
  const kpis = useMemo(() => {
    const totalCollected = db.payments
      .filter((p) => p.status === 'Payé' || p.status === 'Partiel')
      .reduce((sum, p) => sum + (p.amount || 0), 0);

    const totalPendingOrUnpaid = db.payments
      .filter((p) => p.status === 'En attente' || p.status === 'Impayé')
      .reduce((sum, p) => sum + (p.amount || 0), 0);

    const totalDue = clientLedgers.reduce((sum, row) => sum + row.totalDue, 0);
    const totalRemaining = clientLedgers.reduce((sum, row) => sum + row.remainingBalance, 0);
    const clientsWithBalance = clientLedgers.filter((r) => r.remainingBalance > 0.01).length;
    const partialPaymentsCount = db.payments.filter((p) => p.status === 'Partiel').length;
    const recoveryRate =
      totalDue > 0 ? Math.min(100, Math.round((totalCollected / totalDue) * 100)) : 0;

    return {
      totalCollected,
      totalPendingOrUnpaid,
      totalDue,
      totalRemaining,
      clientsWithBalance,
      partialPaymentsCount,
      recoveryRate,
    };
  }, [clientLedgers, db.payments]);

  // Filtered Balances
  const filteredLedgers = useMemo(() => {
    const q = balanceSearch.trim().toLowerCase();
    return clientLedgers.filter((row) => {
      if (balanceFilter === 'DUE' && row.remainingBalance <= 0.01) return false;
      if (balanceFilter === 'PAID' && !(row.totalDue > 0 && row.remainingBalance <= 0.01)) return false;
      if (
        balanceFilter === 'ALERT' &&
        !(row.computedStatus === 'Impayé' || row.pendingAmount > 0 || row.computedStatus === 'Partiel')
      ) {
        return false;
      }
      if (q) {
        const hay =
          `${row.client.companyName} ${row.client.firstName} ${row.client.lastName} ${row.client.clientCode} ${row.client.email}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [clientLedgers, balanceSearch, balanceFilter]);

  // Filtered History
  const filteredPayments = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return db.payments
      .filter((p) => {
        if (historyClientFilter !== 'ALL' && p.clientId !== historyClientFilter) return false;
        if (historyStatusFilter !== 'ALL' && p.status !== historyStatusFilter) return false;
        if (historyMethodFilter !== 'ALL' && p.paymentMethod !== historyMethodFilter) return false;
        if (historyStart && p.paymentDate < historyStart) return false;
        if (historyEnd && p.paymentDate > historyEnd) return false;
        if (q) {
          const cli = db.clients.find((c) => c.id === p.clientId);
          const inv = db.invoices.find((i) => i.id === p.invoiceId);
          const hay =
            `${p.reference} ${p.notes} ${p.paymentMethod} ${cli?.companyName || ''} ${cli?.firstName || ''} ${cli?.lastName || ''} ${inv?.invoiceCode || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
  }, [
    db.payments,
    db.clients,
    db.invoices,
    historySearch,
    historyClientFilter,
    historyStatusFilter,
    historyMethodFilter,
    historyStart,
    historyEnd,
  ]);

  const viewingLedger = useMemo(
    () => (viewingClientId ? clientLedgers.find((r) => r.client.id === viewingClientId) || null : null),
    [clientLedgers, viewingClientId],
  );

  // Invoices available for currently selected client in modal
  const formClientLedger = useMemo(
    () => clientLedgers.find((r) => r.client.id === form.clientId) || null,
    [clientLedgers, form.clientId],
  );

  const formSelectedInvoice = useMemo(
    () => (form.invoiceId ? db.invoices.find((i) => i.id === form.invoiceId) || null : null),
    [db.invoices, form.invoiceId],
  );

  const formSelectedInvoiceBalance = useMemo(() => {
    if (!formSelectedInvoice) return 0;
    const t = calculateQuoteTotals(
      formSelectedInvoice.items,
      formSelectedInvoice.globalDiscountPercent,
      formSelectedInvoice.taxRate,
    ).totalTTC;
    const editingContribution =
      editingPayment &&
      editingPayment.invoiceId === formSelectedInvoice.id &&
      (editingPayment.status === 'Payé' || editingPayment.status === 'Partiel')
        ? editingPayment.amount
        : 0;
    return Math.max(0, t - (formSelectedInvoice.amountPaid || 0) + editingContribution);
  }, [formSelectedInvoice, editingPayment]);

  const openCreatePayment = (opts?: { clientId?: string; invoiceId?: string }) => {
    setEditingPayment(null);
    const client = opts?.clientId ? db.clients.find((c) => c.id === opts.clientId) : undefined;
    const ledger = opts?.clientId ? clientLedgers.find((r) => r.client.id === opts.clientId) : undefined;
    const inv = opts?.invoiceId ? db.invoices.find((i) => i.id === opts.invoiceId) : undefined;

    let defaultAmount = '';
    if (inv) {
      const t = calculateQuoteTotals(inv.items, inv.globalDiscountPercent, inv.taxRate).totalTTC;
      const bal = Math.max(0, t - (inv.amountPaid || 0));
      if (bal > 0) defaultAmount = bal.toFixed(2).replace(/\.00$/, '');
    } else if (ledger && ledger.remainingBalance > 0) {
      defaultAmount = ledger.remainingBalance.toFixed(2).replace(/\.00$/, '');
    }

    setForm({
      clientId: client?.id || '',
      packId: client?.packId || '',
      invoiceId: inv?.id || '',
      amount: defaultAmount,
      paymentDate: new Date().toISOString().slice(0, 10),
      paymentMethod: inv?.paymentMethod || client?.paymentMethod || 'Virement bancaire',
      status: 'Payé',
      notes: inv ? `Règlement facture ${inv.invoiceCode}` : '',
    });
    setErrors({});
    setFormOpen(true);
  };

  const openEditPayment = (payment: Payment) => {
    setEditingPayment(payment);
    setForm({
      clientId: payment.clientId,
      packId: payment.packId || '',
      invoiceId: payment.invoiceId || '',
      amount: String(payment.amount),
      paymentDate: payment.paymentDate,
      paymentMethod: payment.paymentMethod,
      status: payment.status,
      notes: payment.notes || '',
    });
    setErrors({});
    setViewingPayment(null);
    setFormOpen(true);
  };

  const handleFormClientChange = (clientId: string) => {
    const cli = db.clients.find((c) => c.id === clientId);
    setForm((f) => ({
      ...f,
      clientId,
      packId: cli?.packId || '',
      invoiceId: '',
      paymentMethod: cli?.paymentMethod || f.paymentMethod,
    }));
  };

  const handleFormInvoiceChange = (invoiceId: string) => {
    const inv = db.invoices.find((i) => i.id === invoiceId);
    if (!inv) {
      setForm((f) => ({ ...f, invoiceId: '' }));
      return;
    }
    const t = calculateQuoteTotals(inv.items, inv.globalDiscountPercent, inv.taxRate).totalTTC;
    const bal = Math.max(0, t - (inv.amountPaid || 0));
    setForm((f) => ({
      ...f,
      invoiceId,
      amount: f.amount || (bal > 0 ? bal.toFixed(2).replace(/\.00$/, '') : ''),
      paymentMethod: inv.paymentMethod,
      notes: f.notes || `Règlement facture ${inv.invoiceCode}`,
    }));
  };

  const handleSubmitPayment = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = paymentSchema.safeParse({
      clientId: form.clientId,
      packId: form.packId || null,
      invoiceId: form.invoiceId || null,
      amount: form.amount,
      paymentDate: form.paymentDate,
      paymentMethod: form.paymentMethod,
      status: form.status,
      notes: form.notes,
    });

    if (!parsed.success) {
      setErrors(extractZodErrors(parsed.error));
      return;
    }

    // Auto-suggest 'Partiel' when paying strictly less than the selected invoice balance
    let finalStatus = parsed.data.status;
    if (
      formSelectedInvoice &&
      finalStatus === 'Payé' &&
      parsed.data.amount < formSelectedInvoiceBalance - 0.01
    ) {
      finalStatus = 'Partiel';
    }

    const payload = {
      ...parsed.data,
      invoiceId: parsed.data.invoiceId || null,
      status: finalStatus,
    };

    const res = editingPayment
      ? updatePayment(editingPayment.id, payload)
      : addPayment(payload);

    if (!res.ok) {
      pushToast('error', res.error || 'Enregistrement impossible.');
      return;
    }

    setErrors({});
    setFormOpen(false);
    setEditingPayment(null);
  };

  const handleExportCSV = () => {
    if (tab === 'balances') {
      exportToCSV(
        'expert-digital-soldes-clients.csv',
        [
          'Code Client',
          'Entreprise',
          'Contact',
          'Source',
          `Total dû (${currency})`,
          `Total encaissé (${currency})`,
          `Reste à payer (${currency})`,
          'Progression (%)',
          'Factures ouvertes',
          'Statut',
        ],
        filteredLedgers.map((r) => [
          r.client.clientCode,
          r.client.companyName,
          `${r.client.firstName} ${r.client.lastName}`,
          r.sourceLabel,
          r.totalDue.toFixed(2),
          r.totalPaid.toFixed(2),
          r.remainingBalance.toFixed(2),
          r.progressPercent,
          r.openInvoicesCount,
          r.computedStatus,
        ]),
      );
      logActivity('EXPORT', 'Paiement', 'Export Soldes CSV', `${filteredLedgers.length} client(s) exporté(s).`);
      pushToast('success', 'Export CSV des soldes clients téléchargé.');
    } else {
      exportToCSV(
        'expert-digital-historique-paiements.csv',
        [
          'Référence',
          'Date',
          'Client',
          'Facture associée',
          'Mode',
          'Statut',
          `Montant (${currency})`,
          'Notes',
        ],
        filteredPayments.map((p) => {
          const cli = db.clients.find((c) => c.id === p.clientId);
          const inv = db.invoices.find((i) => i.id === p.invoiceId);
          return [
            p.reference,
            p.paymentDate,
            cli?.companyName || '—',
            inv?.invoiceCode || '—',
            p.paymentMethod,
            p.status,
            p.amount.toFixed(2),
            p.notes,
          ];
        }),
      );
      logActivity('EXPORT', 'Paiement', 'Export Historique CSV', `${filteredPayments.length} paiement(s) exporté(s).`);
      pushToast('success', 'Export CSV de l’historique téléchargé.');
    }
  };

  const handleExportSummaryPDF = () => {
    exportToPDF({
      filename: tab === 'balances' ? 'expert-digital-soldes-clients.pdf' : 'expert-digital-paiements.pdf',
      title: tab === 'balances' ? 'État des soldes clients' : 'Historique des paiements clients',
      companyName: db.settings.companyName,
      summaryLines: [
        { label: 'Total encaissé', value: formatCurrency(kpis.totalCollected, currency) },
        { label: 'Soldes restants', value: formatCurrency(kpis.totalRemaining, currency) },
        { label: 'En attente / Impayés', value: formatCurrency(kpis.totalPendingOrUnpaid, currency) },
        { label: 'Taux de recouvrement', value: `${kpis.recoveryRate} %` },
      ],
      headers:
        tab === 'balances'
          ? ['Client', 'Base', 'Total dû', 'Encaissé', 'Reste', 'Statut']
          : ['Référence', 'Date', 'Client', 'Facture', 'Mode', 'Statut', 'Montant'],
      rows:
        tab === 'balances'
          ? filteredLedgers.map((r) => [
              r.client.companyName,
              r.sourceLabel,
              formatCurrency(r.totalDue, currency),
              formatCurrency(r.totalPaid, currency),
              formatCurrency(r.remainingBalance, currency),
              r.computedStatus,
            ])
          : filteredPayments.map((p) => {
              const cli = db.clients.find((c) => c.id === p.clientId);
              const inv = db.invoices.find((i) => i.id === p.invoiceId);
              return [
                p.reference,
                formatDate(p.paymentDate, db.settings.timezone),
                cli?.companyName || '—',
                inv?.invoiceCode || '—',
                p.paymentMethod,
                p.status,
                formatCurrency(p.amount, currency),
              ];
            }),
    });
    logActivity('EXPORT', 'Paiement', 'Export PDF', 'Synthèse des paiements exportée en PDF.');
    pushToast('success', 'Synthèse PDF téléchargée.');
  };

  // Real-time balance preview inside Payment Modal
  const modalPreview = useMemo(() => {
    const entered = Number(form.amount) || 0;
    const isEffective = form.status === 'Payé' || form.status === 'Partiel';
    if (!formClientLedger) return null;

    const oldClientEffect =
      editingPayment &&
      editingPayment.clientId === formClientLedger.client.id &&
      (editingPayment.status === 'Payé' || editingPayment.status === 'Partiel')
        ? editingPayment.amount
        : 0;
    const nextPaid = Math.max(0, formClientLedger.totalPaid - oldClientEffect + (isEffective ? entered : 0));
    const nextRemaining = Math.max(0, formClientLedger.totalDue - nextPaid);
    return {
      currentRemaining: formClientLedger.remainingBalance,
      nextRemaining,
    };
  }, [form.amount, form.status, formClientLedger, editingPayment]);

  const inputClass =
    'w-full h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white focus:border-[#D4AF37] focus:bg-white dark:focus:bg-[#111827] outline-none transition-colors';
  const labelClass = 'block text-[11.5px] font-medium text-[#374151] dark:text-[#CBD5E1] mb-1';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#111827] dark:text-white tracking-tight">
            Suivi des paiements
          </h1>
          <p className="mt-1 text-sm text-[#6B7280] dark:text-[#94A3B8]">
            Historique complet des règlements, gestion des acomptes/paiements partiels et soldes restants par client.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={tab === 'balances' ? filteredLedgers.length === 0 : filteredPayments.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs font-medium text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={handleExportSummaryPDF}
            disabled={tab === 'balances' ? filteredLedgers.length === 0 : filteredPayments.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#D4AF37]/60 bg-white dark:bg-[#111827] text-xs font-semibold text-[#9A7B16] dark:text-[#D4AF37] hover:bg-[#D4AF37]/10 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <FileDown className="h-3.5 w-3.5" />
            PDF
          </button>
          {can('manage_payments') && (
            <button
              type="button"
              onClick={() => openCreatePayment()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#111827] text-white hover:bg-[#1F2937] dark:bg-[#D4AF37] dark:text-[#111827] text-sm font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Nouveau paiement
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Total encaissé',
            value: formatCurrency(kpis.totalCollected, currency),
            icon: CheckCircle2,
            sub: `${db.payments.filter((p) => p.status === 'Payé' || p.status === 'Partiel').length} règlement(s) · ${kpis.partialPaymentsCount} partiel(s)`,
            accent: 'text-emerald-600 dark:text-emerald-400',
          },
          {
            label: 'Soldes restants clients',
            value: formatCurrency(kpis.totalRemaining, currency),
            icon: Wallet,
            sub: `${kpis.clientsWithBalance} client(s) avec solde dû`,
            accent: 'text-[#D4AF37]',
          },
          {
            label: 'En attente / Impayés',
            value: formatCurrency(kpis.totalPendingOrUnpaid, currency),
            icon: kpis.totalPendingOrUnpaid > 0 ? AlertTriangle : Clock,
            sub: 'paiements non encaissés',
            accent:
              kpis.totalPendingOrUnpaid > 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-[#6B7280] dark:text-[#94A3B8]',
          },
          {
            label: 'Taux de recouvrement',
            value: `${kpis.recoveryRate} %`,
            icon: TrendingUp,
            sub: `sur ${formatCurrency(kpis.totalDue, currency)} engagé`,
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
                <p className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8] truncate">
                  {card.label}
                </p>
                <Icon className={`h-4 w-4 shrink-0 ${card.accent}`} />
              </div>
              <p className="mt-2 text-xl font-mono font-bold text-[#111827] dark:text-white tabular-nums truncate">
                {card.value}
              </p>
              <p className="mt-1 text-[11px] text-[#6B7280] dark:text-[#94A3B8] truncate">
                {card.sub}
              </p>
            </div>
          );
        })}
      </div>

      {/* Segmented View Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] w-fit">
        <button
          type="button"
          onClick={() => setTab('balances')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            tab === 'balances'
              ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827]'
              : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
          }`}
        >
          <Wallet className="h-3.5 w-3.5" />
          Soldes clients ({clientLedgers.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('history')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
            tab === 'history'
              ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827]'
              : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
          }`}
        >
          <History className="h-3.5 w-3.5" />
          Historique des paiements ({db.payments.length})
        </button>
      </div>

      {/* ==================== TAB 1: CLIENT BALANCES ==================== */}
      {tab === 'balances' && (
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] overflow-hidden">
          <div className="p-4 border-b border-[#E5E7EB] dark:border-[#243044] flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search className="h-4 w-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={balanceSearch}
                onChange={(e) => setBalanceSearch(e.target.value)}
                placeholder="Rechercher un client..."
                className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white outline-none focus:border-[#D4AF37]"
              />
            </div>
            <select
              value={balanceFilter}
              onChange={(e) => setBalanceFilter(e.target.value as typeof balanceFilter)}
              className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs font-medium text-[#111827] dark:text-white outline-none"
            >
              <option value="ALL">Tous les clients</option>
              <option value="DUE">Avec solde restant</option>
              <option value="ALERT">Partiels / Impayés / En attente</option>
              <option value="PAID">Comptes soldés</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[960px]">
              <thead>
                <tr className="border-b border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/60 text-[11.5px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                  <th className="py-3 px-4">Client</th>
                  <th className="py-3 px-4 text-right">Total dû</th>
                  <th className="py-3 px-4 text-right">Encaissé</th>
                  <th className="py-3 px-4 text-right">Reste à payer</th>
                  <th className="py-3 px-4 w-44">Progression</th>
                  <th className="py-3 px-4">Dernier règlement</th>
                  <th className="py-3 px-4">Statut</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937] text-sm">
                {filteredLedgers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-14 px-4 text-center">
                      <Wallet className="h-8 w-8 mx-auto text-[#9CA3AF] mb-2" />
                      <p className="text-sm font-medium text-[#111827] dark:text-white">
                        Aucun compte client à afficher
                      </p>
                      <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                        Ajoutez vos clients et enregistrez leurs acomptes ou règlements pour suivre les soldes restants.
                      </p>
                    </td>
                  </tr>
                ) : (
                  filteredLedgers.map((row) => (
                    <tr
                      key={row.client.id}
                      className="hover:bg-[#F9FAFB] dark:hover:bg-[#1A2232]/50 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#111827] dark:text-white">
                          {row.client.companyName}
                        </p>
                        <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">
                          {row.client.firstName} {row.client.lastName}
                          {row.openInvoicesCount > 0
                            ? ` · ${row.openInvoicesCount} facture(s) ouverte(s)`
                            : ''}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                        <p className="font-semibold text-[#111827] dark:text-white text-xs">
                          {formatCurrency(row.totalDue, currency)}
                        </p>
                        <p className="text-[10.5px] text-[#6B7280] dark:text-[#94A3B8]">
                          {row.sourceLabel}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                        {formatCurrency(row.totalPaid, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-bold tabular-nums whitespace-nowrap">
                        <span
                          className={
                            row.remainingBalance > 0.01
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }
                        >
                          {row.remainingBalance > 0.01
                            ? formatCurrency(row.remainingBalance, currency)
                            : 'Soldé'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-2 rounded-full bg-[#E5E7EB] dark:bg-[#243044] overflow-hidden">
                            <div
                              className={`h-full transition-all duration-300 ${
                                row.progressPercent >= 100 ? 'bg-emerald-500' : 'bg-[#D4AF37]'
                              }`}
                              style={{ width: `${row.progressPercent}%` }}
                            />
                          </div>
                          <span className="font-mono text-[11px] font-semibold text-[#4B5563] dark:text-[#CBD5E1] w-9 text-right tabular-nums">
                            {row.progressPercent}%
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#4B5563] dark:text-[#CBD5E1] whitespace-nowrap">
                        {row.lastPayment ? (
                          <>
                            <p className="tabular-nums">
                              {formatDate(row.lastPayment.paymentDate, db.settings.timezone)}
                            </p>
                            <p className="text-[11px] text-[#6B7280] dark:text-[#94A3B8]">
                              {formatCurrency(row.lastPayment.amount, currency)} · {row.lastPayment.paymentMethod}
                            </p>
                          </>
                        ) : (
                          <span className="text-[#9CA3AF]">Aucun</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <StatusLabel status={row.computedStatus} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewingClientId(row.client.id)}
                            title="Voir l'historique & relevé"
                            className="p-2 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                          >
                            <History className="h-4 w-4" />
                          </button>
                          {can('manage_payments') && (
                            <button
                              type="button"
                              onClick={() => openCreatePayment({ clientId: row.client.id })}
                              title="Enregistrer un paiement"
                              className="p-2 rounded-lg text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/15"
                            >
                              <CreditCard className="h-4 w-4" />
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

      {/* ==================== TAB 2: PAYMENT HISTORY ==================== */}
      {tab === 'history' && (
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] overflow-hidden">
          <div className="p-4 border-b border-[#E5E7EB] dark:border-[#243044] grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-2.5">
            <div className="relative xl:col-span-2">
              <Search className="h-4 w-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Référence, client, facture, notes..."
                className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white outline-none focus:border-[#D4AF37]"
              />
            </div>
            <select
              value={historyClientFilter}
              onChange={(e) => setHistoryClientFilter(e.target.value)}
              className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white outline-none"
            >
              <option value="ALL">Tous les clients</option>
              {db.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName}
                </option>
              ))}
            </select>
            <select
              value={historyStatusFilter}
              onChange={(e) => setHistoryStatusFilter(e.target.value)}
              className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white outline-none"
            >
              <option value="ALL">Tous statuts</option>
              {PAYMENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              value={historyMethodFilter}
              onChange={(e) => setHistoryMethodFilter(e.target.value)}
              className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white outline-none"
            >
              <option value="ALL">Tous modes</option>
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={historyStart}
                onChange={(e) => setHistoryStart(e.target.value)}
                aria-label="Date début"
                className="w-full h-9 px-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-[11px] text-[#111827] dark:text-white outline-none"
              />
              <input
                type="date"
                value={historyEnd}
                onChange={(e) => setHistoryEnd(e.target.value)}
                aria-label="Date fin"
                className="w-full h-9 px-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-[11px] text-[#111827] dark:text-white outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[920px]">
              <thead>
                <tr className="border-b border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/60 text-[11.5px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                  <th className="py-3 px-4">Référence</th>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-4">Client</th>
                  <th className="py-3 px-4">Facture / Notes</th>
                  <th className="py-3 px-4">Mode</th>
                  <th className="py-3 px-4">Statut</th>
                  <th className="py-3 px-4 text-right">Montant</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937] text-sm">
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-14 px-4 text-center">
                      <CreditCard className="h-8 w-8 mx-auto text-[#9CA3AF] mb-2" />
                      <p className="text-sm font-medium text-[#111827] dark:text-white">
                        Aucun paiement trouvé
                      </p>
                      <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                        Enregistrez un premier acompte ou règlement client pour alimenter l’historique.
                      </p>
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map((payment) => {
                    const cli = db.clients.find((c) => c.id === payment.clientId);
                    const inv = db.invoices.find((i) => i.id === payment.invoiceId);
                    const ledger = clientLedgers.find((r) => r.client.id === payment.clientId);

                    return (
                      <tr
                        key={payment.id}
                        className="hover:bg-[#F9FAFB] dark:hover:bg-[#1A2232]/50 transition-colors"
                      >
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-[#111827] dark:text-[#D4AF37] whitespace-nowrap">
                          {payment.reference}
                        </td>
                        <td className="py-3 px-4 text-xs text-[#4B5563] dark:text-[#CBD5E1] tabular-nums whitespace-nowrap">
                          {formatDate(payment.paymentDate, db.settings.timezone)}
                        </td>
                        <td className="py-3 px-4">
                          <p className="font-semibold text-[#111827] dark:text-white text-xs">
                            {cli?.companyName || 'Client supprimé'}
                          </p>
                          {cli && (
                            <p className="text-[11px] text-[#6B7280] dark:text-[#94A3B8]">
                              {cli.firstName} {cli.lastName}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-4 max-w-[240px]">
                          {inv && (
                            <p className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[#9A7B16] dark:text-[#D4AF37]">
                              <Receipt className="h-3 w-3" />
                              {inv.invoiceCode}
                            </p>
                          )}
                          <p className="text-xs text-[#4B5563] dark:text-[#CBD5E1] truncate">
                            {payment.notes || '—'}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#4B5563] dark:text-[#CBD5E1] whitespace-nowrap">
                          {payment.paymentMethod}
                        </td>
                        <td className="py-3 px-4">
                          <StatusLabel status={payment.status} />
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-xs text-[#111827] dark:text-white tabular-nums whitespace-nowrap">
                          {formatCurrency(payment.amount, currency)}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setViewingPayment(payment)}
                              title="Détails du règlement"
                              className="p-2 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                exportPaymentReceiptToPDF(
                                  payment,
                                  cli,
                                  inv,
                                  db.settings,
                                  ledger?.remainingBalance,
                                );
                                logActivity(
                                  'EXPORT',
                                  'Paiement',
                                  payment.reference,
                                  'Reçu PDF téléchargé.',
                                );
                                pushToast('success', `Reçu ${payment.reference} téléchargé.`);
                              }}
                              title="Reçu PDF"
                              className="p-2 rounded-lg text-[#9A7B16] dark:text-[#D4AF37] hover:bg-[#D4AF37]/15"
                            >
                              <FileDown className="h-4 w-4" />
                            </button>
                            {can('manage_payments') && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openEditPayment(payment)}
                                  title="Modifier"
                                  className="p-2 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#D4AF37]/15"
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setDeletingPayment(payment)}
                                  title="Supprimer"
                                  className="p-2 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-red-50 dark:hover:bg-red-500/15 hover:text-red-600"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ==================== MODAL: RECORD / EDIT PAYMENT ==================== */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingPayment ? `Modifier ${editingPayment.reference}` : 'Enregistrer un paiement client'}
        subtitle="Les factures liées et le solde restant du client sont mis à jour automatiquement."
        size="lg"
      >
        <form onSubmit={handleSubmitPayment} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className={labelClass}>Client *</label>
              <select
                value={form.clientId}
                onChange={(e) => handleFormClientChange(e.target.value)}
                className={inputClass}
              >
                <option value="">— Sélectionner un client —</option>
                {db.clients.map((c) => {
                  const led = clientLedgers.find((r) => r.client.id === c.id);
                  return (
                    <option key={c.id} value={c.id}>
                      {c.companyName} ({c.firstName} {c.lastName})
                      {led && led.remainingBalance > 0.01
                        ? ` — Reste : ${formatCurrency(led.remainingBalance, currency)}`
                        : ' — Soldé'}
                    </option>
                  );
                })}
              </select>
              {errors.clientId && <p className="mt-1 text-[11px] text-red-600">{errors.clientId}</p>}
            </div>

            {formClientLedger && formClientLedger.invoices.length > 0 && (
              <div className="sm:col-span-2">
                <label className={labelClass}>Associer à une facture (optionnel)</label>
                <select
                  value={form.invoiceId}
                  onChange={(e) => handleFormInvoiceChange(e.target.value)}
                  className={inputClass}
                >
                  <option value="">— Règlement général sur compte client —</option>
                  {formClientLedger.invoices.map((inv) => {
                    const t = calculateQuoteTotals(
                      inv.items,
                      inv.globalDiscountPercent,
                      inv.taxRate,
                    ).totalTTC;
                    const bal = Math.max(0, t - (inv.amountPaid || 0));
                    return (
                      <option key={inv.id} value={inv.id}>
                        {inv.invoiceCode} — {inv.title} (Reste : {formatCurrency(bal, currency)})
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11.5px] font-medium text-[#374151] dark:text-[#CBD5E1]">
                  Montant ({currency}) *
                </label>
                <div className="flex items-center gap-2">
                  {formSelectedInvoice && formSelectedInvoiceBalance > 0.01 && (
                    <button
                      type="button"
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          amount: formSelectedInvoiceBalance.toFixed(2).replace(/\.00$/, ''),
                          status: 'Payé',
                        }))
                      }
                      className="text-[10.5px] font-semibold text-[#9A7B16] dark:text-[#D4AF37] hover:underline"
                    >
                      Solder facture
                    </button>
                  )}
                  {!formSelectedInvoice && formClientLedger && formClientLedger.remainingBalance > 0.01 && (
                    <button
                      type="button"
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          amount: formClientLedger.remainingBalance.toFixed(2).replace(/\.00$/, ''),
                          status: 'Payé',
                        }))
                      }
                      className="text-[10.5px] font-semibold text-[#9A7B16] dark:text-[#D4AF37] hover:underline"
                    >
                      Solder client
                    </button>
                  )}
                </div>
              </div>
              <input
                type="number"
                min="0.01"
                step="any"
                value={form.amount}
                onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                placeholder="Ex. 10000"
                className={`${inputClass} font-mono tabular-nums`}
              />
              {errors.amount && <p className="mt-1 text-[11px] text-red-600">{errors.amount}</p>}
            </div>

            <div>
              <label className={labelClass}>Date du règlement *</label>
              <input
                type="date"
                value={form.paymentDate}
                onChange={(e) => setForm((f) => ({ ...f, paymentDate: e.target.value }))}
                className={inputClass}
              />
              {errors.paymentDate && (
                <p className="mt-1 text-[11px] text-red-600">{errors.paymentDate}</p>
              )}
            </div>

            <div>
              <label className={labelClass}>Mode de règlement</label>
              <select
                value={form.paymentMethod}
                onChange={(e) =>
                  setForm((f) => ({ ...f, paymentMethod: e.target.value as PaymentMethod }))
                }
                className={inputClass}
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Statut du paiement</label>
              <select
                value={form.status}
                onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as PaymentStatus }))}
                className={inputClass}
              >
                {PAYMENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className={labelClass}>Notes / référence bancaire</label>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="Ex. Acompte 50 %, chèque n°..., référence virement..."
                className="w-full p-2.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white outline-none focus:border-[#D4AF37]"
              />
            </div>
          </div>

          {/* Live balance impact preview */}
          {modalPreview && (
            <div className="p-3.5 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#6B7280] dark:text-[#94A3B8]">
                Solde client actuel :{' '}
                <strong className="font-mono text-[#111827] dark:text-white tabular-nums">
                  {formatCurrency(modalPreview.currentRemaining, currency)}
                </strong>
              </span>
              <span className="text-[#6B7280] dark:text-[#94A3B8]">
                Nouveau solde estimé :{' '}
                <strong
                  className={`font-mono tabular-nums ${
                    modalPreview.nextRemaining > 0.01
                      ? 'text-[#9A7B16] dark:text-[#D4AF37]'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {modalPreview.nextRemaining > 0.01
                    ? formatCurrency(modalPreview.nextRemaining, currency)
                    : 'Soldé'}
                </strong>
              </span>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-[#E5E7EB] dark:border-[#243044]">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#374151] dark:text-[#E5E7EB]"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-xs font-semibold"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {editingPayment ? 'Mettre à jour' : 'Enregistrer le paiement'}
            </button>
          </div>
        </form>
      </Modal>

      {/* ==================== MODAL: CLIENT STATEMENT / HISTORY ==================== */}
      <Modal
        open={Boolean(viewingLedger)}
        onClose={() => setViewingClientId(null)}
        title={viewingLedger ? `Relevé client — ${viewingLedger.client.companyName}` : 'Relevé client'}
        subtitle={
          viewingLedger
            ? `${viewingLedger.client.firstName} ${viewingLedger.client.lastName} · ${viewingLedger.client.clientCode}`
            : undefined
        }
        size="xl"
      >
        {viewingLedger && (
          <div className="space-y-5">
            {/* Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <StatusLabel status={viewingLedger.computedStatus} />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    exportClientStatementToPDF(
                      viewingLedger.client,
                      viewingLedger.payments,
                      viewingLedger.invoices,
                      viewingLedger.totalDue,
                      viewingLedger.totalPaid,
                      db.settings,
                    );
                    logActivity(
                      'EXPORT',
                      'Paiement',
                      viewingLedger.client.companyName,
                      'Relevé de compte PDF téléchargé.',
                    );
                    pushToast('success', 'Relevé de compte PDF téléchargé.');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D4AF37]/60 text-xs font-semibold text-[#9A7B16] dark:text-[#D4AF37] hover:bg-[#D4AF37]/10 whitespace-nowrap shrink-0"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  Exporter relevé PDF
                </button>
                {can('manage_payments') && (
                  <button
                    type="button"
                    onClick={() => openCreatePayment({ clientId: viewingLedger.client.id })}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Enregistrer un paiement
                  </button>
                )}
              </div>
            </div>

            {/* Balance Strip + Progress */}
            <div className="rounded-xl bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <p className="text-[11px] font-medium text-[#6B7280] dark:text-[#94A3B8]">
                    Total dû ({viewingLedger.sourceLabel})
                  </p>
                  <p className="mt-1 text-lg font-mono font-bold text-[#111827] dark:text-white tabular-nums">
                    {formatCurrency(viewingLedger.totalDue, currency)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-[#6B7280] dark:text-[#94A3B8]">
                    Total encaissé
                  </p>
                  <p className="mt-1 text-lg font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatCurrency(viewingLedger.totalPaid, currency)}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-medium text-[#6B7280] dark:text-[#94A3B8]">
                    Solde restant
                  </p>
                  <p
                    className={`mt-1 text-lg font-mono font-bold tabular-nums ${
                      viewingLedger.remainingBalance > 0.01
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {viewingLedger.remainingBalance > 0.01
                      ? formatCurrency(viewingLedger.remainingBalance, currency)
                      : 'Soldé'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex-1 h-2.5 rounded-full bg-[#E5E7EB] dark:bg-[#243044] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      viewingLedger.progressPercent >= 100 ? 'bg-emerald-500' : 'bg-[#D4AF37]'
                    }`}
                    style={{ width: `${viewingLedger.progressPercent}%` }}
                  />
                </div>
                <span className="font-mono text-xs font-semibold text-[#111827] dark:text-white tabular-nums">
                  {viewingLedger.progressPercent}%
                </span>
              </div>
            </div>

            {/* Payments History */}
            <div className="space-y-2.5">
              <h3 className="text-sm font-semibold text-[#111827] dark:text-white flex items-center gap-2">
                <History className="h-4 w-4 text-[#D4AF37]" />
                Historique des règlements ({viewingLedger.payments.length})
              </h3>
              {viewingLedger.payments.length === 0 ? (
                <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] py-4 text-center rounded-lg border border-dashed border-[#E5E7EB] dark:border-[#243044]">
                  Aucun paiement enregistré pour ce client.
                </p>
              ) : (
                <div className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937] rounded-lg border border-[#E5E7EB] dark:border-[#243044] overflow-hidden">
                  {viewingLedger.payments.map((p) => {
                    const inv = db.invoices.find((i) => i.id === p.invoiceId);
                    return (
                      <div
                        key={p.id}
                        className="p-3 bg-white dark:bg-[#111827] flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-semibold text-[#111827] dark:text-[#D4AF37]">
                              {p.reference}
                            </span>
                            <span className="text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
                              {formatDate(p.paymentDate, db.settings.timezone)}
                            </span>
                            <StatusLabel status={p.status} />
                          </div>
                          <p className="text-[#4B5563] dark:text-[#CBD5E1] mt-0.5">
                            {p.paymentMethod}
                            {inv ? ` · Facture ${inv.invoiceCode}` : ''}
                            {p.notes ? ` · ${p.notes}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-sm text-[#111827] dark:text-white tabular-nums">
                            {formatCurrency(p.amount, currency)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              exportPaymentReceiptToPDF(
                                p,
                                viewingLedger.client,
                                inv,
                                db.settings,
                                viewingLedger.remainingBalance,
                              )
                            }
                            title="Télécharger le reçu PDF"
                            className="p-1.5 rounded-lg text-[#9A7B16] dark:text-[#D4AF37] hover:bg-[#D4AF37]/15"
                          >
                            <FileDown className="h-3.5 w-3.5" />
                          </button>
                          {can('manage_payments') && (
                            <button
                              type="button"
                              onClick={() => openEditPayment(p)}
                              title="Modifier"
                              className="p-1.5 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Invoices Summary */}
            {viewingLedger.invoices.length > 0 && (
              <div className="space-y-2.5">
                <h3 className="text-sm font-semibold text-[#111827] dark:text-white flex items-center gap-2">
                  <FileText className="h-4 w-4 text-[#D4AF37]" />
                  Factures liées ({viewingLedger.invoices.length})
                </h3>
                <div className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937] rounded-lg border border-[#E5E7EB] dark:border-[#243044] overflow-hidden">
                  {viewingLedger.invoices.map((inv) => {
                    const t = calculateQuoteTotals(
                      inv.items,
                      inv.globalDiscountPercent,
                      inv.taxRate,
                    ).totalTTC;
                    const paid = Math.min(t, Math.max(0, inv.amountPaid || 0));
                    const bal = Math.max(0, t - paid);
                    return (
                      <div
                        key={inv.id}
                        className="p-3 bg-white dark:bg-[#111827] flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-semibold text-[#111827] dark:text-[#D4AF37]">
                              {inv.invoiceCode}
                            </span>
                            <span className="font-medium text-[#111827] dark:text-white">
                              {inv.title}
                            </span>
                            <StatusLabel status={inv.status} />
                          </div>
                          <p className="text-[#6B7280] dark:text-[#94A3B8] mt-0.5 tabular-nums">
                            Total {formatCurrency(t, currency)} · Payé {formatCurrency(paid, currency)} · Reste{' '}
                            <strong className={bal > 0.01 ? 'text-red-600 dark:text-red-400' : 'text-emerald-700 dark:text-emerald-400'}>
                              {bal > 0.01 ? formatCurrency(bal, currency) : '0'}
                            </strong>
                          </p>
                        </div>
                        {can('manage_payments') && bal > 0.01 && (
                          <button
                            type="button"
                            onClick={() =>
                              openCreatePayment({
                                clientId: viewingLedger.client.id,
                                invoiceId: inv.id,
                              })
                            }
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold whitespace-nowrap shrink-0"
                          >
                            <CreditCard className="h-3 w-3" />
                            Payer
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* ==================== MODAL: PAYMENT RECEIPT DETAILS ==================== */}
      <Modal
        open={Boolean(viewingPayment)}
        onClose={() => setViewingPayment(null)}
        title={viewingPayment ? `Paiement ${viewingPayment.reference}` : 'Détail du paiement'}
        subtitle={
          viewingPayment
            ? db.clients.find((c) => c.id === viewingPayment.clientId)?.companyName
            : undefined
        }
        size="md"
      >
        {viewingPayment && (() => {
          const cli = db.clients.find((c) => c.id === viewingPayment.clientId);
          const inv = db.invoices.find((i) => i.id === viewingPayment.invoiceId);
          const led = clientLedgers.find((r) => r.client.id === viewingPayment.clientId);
          return (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#111827] text-white border-b-2 border-[#D4AF37] flex items-center justify-between">
                <div>
                  <p className="text-[11px] text-[#D4AF37] font-semibold tracking-wider">
                    MONTANT ENREGISTRÉ
                  </p>
                  <p className="text-2xl font-mono font-bold tabular-nums mt-0.5">
                    {formatCurrency(viewingPayment.amount, currency)}
                  </p>
                </div>
                <StatusLabel status={viewingPayment.status} />
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-[#6B7280] dark:text-[#94A3B8]">Date</p>
                  <p className="font-semibold text-[#111827] dark:text-white mt-0.5 tabular-nums">
                    {formatDate(viewingPayment.paymentDate, db.settings.timezone)}
                  </p>
                </div>
                <div>
                  <p className="text-[#6B7280] dark:text-[#94A3B8]">Mode de règlement</p>
                  <p className="font-semibold text-[#111827] dark:text-white mt-0.5">
                    {viewingPayment.paymentMethod}
                  </p>
                </div>
                <div>
                  <p className="text-[#6B7280] dark:text-[#94A3B8]">Client</p>
                  <p className="font-semibold text-[#111827] dark:text-white mt-0.5">
                    {cli?.companyName || '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[#6B7280] dark:text-[#94A3B8]">Facture liée</p>
                  <p className="font-mono font-semibold text-[#111827] dark:text-[#D4AF37] mt-0.5">
                    {inv?.invoiceCode || '—'}
                  </p>
                </div>
                {viewingPayment.notes && (
                  <div className="col-span-2">
                    <p className="text-[#6B7280] dark:text-[#94A3B8]">Observations</p>
                    <p className="text-[#111827] dark:text-white mt-0.5 whitespace-pre-line">
                      {viewingPayment.notes}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-[#E5E7EB] dark:border-[#243044]">
                {can('manage_payments') && (
                  <button
                    type="button"
                    onClick={() => openEditPayment(viewingPayment)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Modifier
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    exportPaymentReceiptToPDF(
                      viewingPayment,
                      cli,
                      inv,
                      db.settings,
                      led?.remainingBalance,
                    );
                    logActivity('EXPORT', 'Paiement', viewingPayment.reference, 'Reçu PDF téléchargé.');
                    pushToast('success', `Reçu ${viewingPayment.reference} téléchargé.`);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-xs font-semibold"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  Télécharger reçu PDF
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      <ConfirmModal
        open={Boolean(deletingPayment)}
        onClose={() => setDeletingPayment(null)}
        onConfirm={() => {
          if (deletingPayment) deletePayment(deletingPayment.id);
        }}
        title="Supprimer ce paiement ?"
        description={
          deletingPayment
            ? `Le règlement ${deletingPayment.reference} (${formatCurrency(deletingPayment.amount, currency)}) sera retiré de l’historique et le solde client/facture sera recalculé automatiquement.`
            : ''
        }
      />
    </div>
  );
};
