import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  Eye,
  FileDown,
  Package,
  Pencil,
  Plus,
  Printer,
  Receipt,
  Save,
  Search,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { useAppData } from '../../hooks/useAppData.tsx';
import { createId } from '../../services/dataStore.ts';
import {
  INVOICE_STATUSES,
  PAYMENT_METHODS,
  type Invoice,
  type InvoiceStatus,
  type PaymentMethod,
  type QuoteLineItem,
} from '../../types/index.ts';
import {
  calculateQuoteLineTotal,
  calculateQuoteTotals,
  exportInvoiceToPDF,
  exportToCSV,
  formatCurrency,
  formatDate,
  generateNextInvoiceCode,
} from '../../utils/formatters.ts';
import { extractZodErrors, invoiceSchema } from '../../utils/validation.ts';
import { ConfirmModal, Modal } from '../ui/Modal.tsx';
import { StatusLabel } from '../ui/StatusLabel.tsx';

type InvoiceFormState = {
  title: string;
  quoteId: string;
  clientId: string;
  clientName: string;
  clientCompany: string;
  clientEmail: string;
  clientPhone: string;
  clientAddress: string;
  clientIce: string;
  issueDate: string;
  dueDate: string;
  status: InvoiceStatus;
  items: QuoteLineItem[];
  globalDiscountPercent: string;
  taxRate: string;
  amountPaid: string;
  paymentMethod: PaymentMethod;
  notes: string;
  terms: string;
};

function makeDefaultDueDate(issueIso: string, days = 30): string {
  const d = new Date(`${issueIso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return issueIso;
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function makeEmptyInvoiceForm(): InvoiceFormState {
  const today = new Date().toISOString().slice(0, 10);
  return {
    title: '',
    quoteId: '',
    clientId: '',
    clientName: '',
    clientCompany: '',
    clientEmail: '',
    clientPhone: '',
    clientAddress: '',
    clientIce: '',
    issueDate: today,
    dueDate: makeDefaultDueDate(today, 30),
    status: 'Émise',
    items: [
      {
        id: createId('ili'),
        description: '',
        details: '',
        quantity: 1,
        unitPrice: 0,
        discountPercent: 0,
      },
    ],
    globalDiscountPercent: '0',
    taxRate: '20',
    amountPaid: '0',
    paymentMethod: 'Virement bancaire',
    notes: '',
    terms: 'Paiement à réception ou sous 30 jours par virement bancaire.',
  };
}

function getInvoiceEffectiveOverdue(invoice: Invoice, todayIso: string): boolean {
  if (invoice.status === 'En retard') return true;
  if (
    invoice.status === 'Payée' ||
    invoice.status === 'Annulée' ||
    invoice.status === 'Brouillon'
  ) {
    return false;
  }
  const totals = calculateQuoteTotals(
    invoice.items,
    invoice.globalDiscountPercent,
    invoice.taxRate,
  );
  const balance = Math.max(0, totals.totalTTC - (invoice.amountPaid || 0));
  return Boolean(invoice.dueDate && invoice.dueDate < todayIso && balance > 0.01);
}

const TAX_PRESETS = ['0', '7', '10', '14', '20'];

/** Executive A4 Live Preview matching exportInvoiceToPDF */
const InvoiceDocumentPreview: React.FC<{ invoice: Invoice }> = ({ invoice }) => {
  const { db } = useAppData();
  const currency = db.settings.currency;
  const totals = calculateQuoteTotals(
    invoice.items,
    invoice.globalDiscountPercent,
    invoice.taxRate,
  );
  const balanceDue = Math.max(0, totals.totalTTC - (invoice.amountPaid || 0));

  const statusTone =
    invoice.status === 'Payée'
      ? 'text-emerald-700'
      : invoice.status === 'En retard' || invoice.status === 'Annulée'
        ? 'text-red-700'
        : 'text-[#9A7B16]';

  return (
    <div className="bg-white text-[#111827] rounded-lg border border-[#E5E7EB] shadow-sm overflow-hidden">
      {/* Obsidian Top Band */}
      <div className="bg-[#111827] text-white px-6 py-5 border-b-[3px] border-[#D4AF37] flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="font-display text-lg font-bold tracking-[0.06em]">
            {db.settings.companyName || 'EXPERT DIGITAL'}
          </p>
          <p className="text-[10px] tracking-[0.16em] text-[#D4AF37] mt-0.5">
            SAAS MANAGEMENT · AGENCE DIGITALE
          </p>
          {db.settings.website && (
            <p className="text-[11px] text-[#CBD5E1] mt-1.5">{db.settings.website}</p>
          )}
        </div>
        <div className="text-right">
          <p className="text-lg font-bold text-[#D4AF37] tracking-[0.08em]">FACTURE</p>
          <p className="font-mono text-xs font-semibold text-white mt-0.5">{invoice.invoiceCode}</p>
          <p className="text-[11px] text-[#CBD5E1] mt-1 tabular-nums">
            Date d’émission : {formatDate(invoice.issueDate, db.settings.timezone)}
          </p>
          <p className="text-[11px] text-[#CBD5E1] tabular-nums">
            Échéance : {formatDate(invoice.dueDate, db.settings.timezone)}
          </p>
        </div>
      </div>

      {/* Body */}
      <div className="p-6 space-y-5 text-xs">
        {/* Emitter & Billed To */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>
            <p className="text-[10px] font-bold tracking-wider text-[#6B7280] border-b border-[#E5E7EB] pb-1 mb-2">
              ÉMETTEUR
            </p>
            <p className="font-semibold text-[#111827]">{db.settings.companyName}</p>
            {db.settings.address && <p className="text-[#4B5563] mt-0.5">{db.settings.address}</p>}
            {db.settings.phone && (
              <p className="text-[#4B5563] tabular-nums">{db.settings.phone}</p>
            )}
            {db.settings.email && <p className="text-[#4B5563]">{db.settings.email}</p>}
          </div>
          <div>
            <p className="text-[10px] font-bold tracking-wider text-[#6B7280] border-b border-[#E5E7EB] pb-1 mb-2">
              FACTURÉ À
            </p>
            <p className="font-semibold text-[#111827]">
              {invoice.clientCompany || invoice.clientName || 'Client à renseigner'}
            </p>
            {invoice.clientCompany && invoice.clientName && (
              <p className="text-[#4B5563] mt-0.5">À l’attention de : {invoice.clientName}</p>
            )}
            {invoice.clientAddress && <p className="text-[#4B5563]">{invoice.clientAddress}</p>}
            {invoice.clientPhone && (
              <p className="text-[#4B5563] tabular-nums">{invoice.clientPhone}</p>
            )}
            {invoice.clientEmail && <p className="text-[#4B5563]">{invoice.clientEmail}</p>}
            {invoice.clientIce && (
              <p className="text-[#111827] font-semibold font-mono mt-1">
                ICE / ID Fiscal : {invoice.clientIce}
              </p>
            )}
          </div>
        </div>

        {/* Subject */}
        <div className="px-3.5 py-2.5 rounded-md bg-[#F9FAFB] border border-[#E5E7EB] flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold text-[#111827]">
            Objet : {invoice.title || 'Prestation digitale'}
          </p>
          <span className={`text-[11px] font-semibold ${statusTone}`}>
            Statut : {invoice.status}
          </span>
        </div>

        {/* Items Table */}
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-[#111827] text-white text-[10.5px]">
                <th className="py-2 px-3 text-left font-semibold">Désignation</th>
                <th className="py-2 px-2 text-center font-semibold w-12">Qté</th>
                <th className="py-2 px-2 text-right font-semibold w-24">PU HT</th>
                <th className="py-2 px-2 text-center font-semibold w-14">Rem.</th>
                <th className="py-2 px-3 text-right font-semibold w-28">Total HT</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] text-[11px]">
              {invoice.items.map((item) => (
                <tr key={item.id} className="even:bg-[#F9FAFB]">
                  <td className="py-2.5 px-3 align-top">
                    <p className="font-medium text-[#111827]">
                      {item.description || 'Prestation sans titre'}
                    </p>
                    {item.details && (
                      <p className="text-[10px] text-[#6B7280] mt-0.5 whitespace-pre-line">
                        {item.details}
                      </p>
                    )}
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono tabular-nums align-top">
                    {item.quantity}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono tabular-nums align-top">
                    {formatCurrency(item.unitPrice, currency)}
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono tabular-nums align-top">
                    {item.discountPercent > 0 ? `${item.discountPercent}%` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono font-semibold tabular-nums align-top">
                    {formatCurrency(calculateQuoteLineTotal(item), currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals & Payment Method */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
          <div className="space-y-3 text-[11px] text-[#4B5563]">
            <div>
              <p className="font-bold text-[#111827] mb-0.5">Mode de règlement</p>
              <p>{invoice.paymentMethod}</p>
            </div>
            {invoice.terms && (
              <div>
                <p className="font-bold text-[#111827] mb-0.5">Conditions de paiement</p>
                <p className="whitespace-pre-line">{invoice.terms}</p>
              </div>
            )}
            {invoice.notes && (
              <div>
                <p className="font-bold text-[#111827] mb-0.5">Mentions & remarques</p>
                <p className="whitespace-pre-line">{invoice.notes}</p>
              </div>
            )}
          </div>

          <div className="space-y-1.5 text-[11.5px]">
            <div className="flex justify-between text-[#4B5563]">
              <span>Total HT brut</span>
              <span className="font-mono tabular-nums">
                {formatCurrency(totals.grossHT, currency)}
              </span>
            </div>
            {invoice.globalDiscountPercent > 0 && (
              <div className="flex justify-between text-amber-700">
                <span>Remise globale ({invoice.globalDiscountPercent} %)</span>
                <span className="font-mono tabular-nums">
                  - {formatCurrency(totals.globalDiscountAmount, currency)}
                </span>
              </div>
            )}
            <div className="flex justify-between font-semibold text-[#111827]">
              <span>Net HT</span>
              <span className="font-mono tabular-nums">
                {formatCurrency(totals.netHT, currency)}
              </span>
            </div>
            <div className="flex justify-between text-[#4B5563]">
              <span>TVA ({invoice.taxRate} %)</span>
              <span className="font-mono tabular-nums">
                {formatCurrency(totals.taxAmount, currency)}
              </span>
            </div>
            <div className="mt-2 px-3.5 py-2.5 bg-[#111827] text-white flex items-center justify-between rounded-md ring-1 ring-[#D4AF37]/40">
              <span className="font-bold text-[#D4AF37] text-xs">TOTAL TTC</span>
              <span className="font-mono font-bold text-sm tabular-nums">
                {formatCurrency(totals.totalTTC, currency)}
              </span>
            </div>
            <div className="flex justify-between pt-2 text-emerald-700">
              <span>Montant déjà réglé</span>
              <span className="font-mono tabular-nums">
                {formatCurrency(invoice.amountPaid || 0, currency)}
              </span>
            </div>
            <div
              className={`flex justify-between font-bold ${
                balanceDue > 0.01 ? 'text-[#111827]' : 'text-emerald-700'
              }`}
            >
              <span>Reste à payer</span>
              <span className="font-mono tabular-nums">{formatCurrency(balanceDue, currency)}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const InvoicesPage: React.FC = () => {
  const {
    db,
    can,
    addInvoice,
    updateInvoice,
    deleteInvoice,
    duplicateInvoice,
    recordInvoicePayment,
    selectedInvoiceIdFromSearch,
    setSelectedInvoiceIdFromSearch,
    setActiveRoute,
    logActivity,
    pushToast,
  } = useAppData();

  const [mode, setMode] = useState<'list' | 'builder'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<InvoiceFormState>(makeEmptyInvoiceForm);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [previewInvoice, setPreviewInvoice] = useState<Invoice | null>(null);
  const [deletingInvoice, setDeletingInvoice] = useState<Invoice | null>(null);

  // Payment recording modal state
  const [payingInvoice, setPayingInvoice] = useState<Invoice | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Virement bancaire');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [paymentError, setPaymentError] = useState('');

  const currency = db.settings.currency;
  const todayIso = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    if (selectedInvoiceIdFromSearch) {
      const target = db.invoices.find((inv) => inv.id === selectedInvoiceIdFromSearch);
      if (target) setPreviewInvoice(target);
      setSelectedInvoiceIdFromSearch(null);
    }
  }, [selectedInvoiceIdFromSearch, db.invoices, setSelectedInvoiceIdFromSearch]);

  const filteredInvoices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.invoices.filter((inv) => {
      if (statusFilter !== 'ALL') {
        if (statusFilter === 'En retard') {
          if (!getInvoiceEffectiveOverdue(inv, todayIso)) return false;
        } else if (inv.status !== statusFilter) {
          return false;
        }
      }
      if (q) {
        const hay =
          `${inv.invoiceCode} ${inv.title} ${inv.clientName} ${inv.clientCompany} ${inv.clientEmail} ${inv.clientIce}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [db.invoices, search, statusFilter, todayIso]);

  const kpis = useMemo(() => {
    let totalTTC = 0;
    let totalPaid = 0;
    let totalBalance = 0;
    let overdueCount = 0;

    for (const inv of db.invoices) {
      if (inv.status === 'Annulée') continue;
      const t = calculateQuoteTotals(inv.items, inv.globalDiscountPercent, inv.taxRate).totalTTC;
      const paid = Math.min(t, Math.max(0, inv.amountPaid || 0));
      const balance = Math.max(0, t - paid);
      totalTTC += t;
      totalPaid += paid;
      totalBalance += balance;
      if (getInvoiceEffectiveOverdue(inv, todayIso)) overdueCount += 1;
    }

    return {
      totalCount: db.invoices.length,
      totalTTC,
      totalPaid,
      totalBalance,
      overdueCount,
    };
  }, [db.invoices, todayIso]);

  const liveTotals = useMemo(
    () =>
      calculateQuoteTotals(
        form.items,
        Number(form.globalDiscountPercent || 0),
        Number(form.taxRate || 0),
      ),
    [form.items, form.globalDiscountPercent, form.taxRate],
  );

  const nextAutoCode = useMemo(() => {
    const year = Number(form.issueDate?.slice(0, 4)) || new Date().getFullYear();
    return generateNextInvoiceCode(db.invoices, year);
  }, [db.invoices, form.issueDate]);

  const draftPreviewInvoice = useMemo<Invoice>(() => {
    const existing = editingId ? db.invoices.find((inv) => inv.id === editingId) : null;
    return {
      id: editingId || 'preview',
      invoiceCode: existing?.invoiceCode || nextAutoCode,
      title: form.title,
      quoteId: form.quoteId || null,
      clientId: form.clientId || null,
      clientName: form.clientName,
      clientCompany: form.clientCompany,
      clientEmail: form.clientEmail,
      clientPhone: form.clientPhone,
      clientAddress: form.clientAddress,
      clientIce: form.clientIce,
      issueDate: form.issueDate,
      dueDate: form.dueDate,
      status: form.status,
      items: form.items,
      globalDiscountPercent: Number(form.globalDiscountPercent || 0),
      taxRate: Number(form.taxRate || 0),
      amountPaid: Math.max(0, Number(form.amountPaid || 0)),
      paymentMethod: form.paymentMethod,
      notes: form.notes,
      terms: form.terms,
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }, [editingId, db.invoices, form, nextAutoCode]);

  const openCreate = () => {
    setEditingId(null);
    setForm(makeEmptyInvoiceForm());
    setErrors({});
    setMode('builder');
  };

  const openEdit = (invoice: Invoice) => {
    setEditingId(invoice.id);
    setForm({
      title: invoice.title,
      quoteId: invoice.quoteId || '',
      clientId: invoice.clientId || '',
      clientName: invoice.clientName,
      clientCompany: invoice.clientCompany,
      clientEmail: invoice.clientEmail,
      clientPhone: invoice.clientPhone,
      clientAddress: invoice.clientAddress,
      clientIce: invoice.clientIce || '',
      issueDate: invoice.issueDate,
      dueDate: invoice.dueDate,
      status: invoice.status,
      items: invoice.items.map((it) => ({ ...it })),
      globalDiscountPercent: String(invoice.globalDiscountPercent),
      taxRate: String(invoice.taxRate),
      amountPaid: String(invoice.amountPaid || 0),
      paymentMethod: invoice.paymentMethod,
      notes: invoice.notes,
      terms: invoice.terms,
    });
    setErrors({});
    setPreviewInvoice(null);
    setMode('builder');
  };

  const openPaymentModal = (invoice: Invoice) => {
    const t = calculateQuoteTotals(
      invoice.items,
      invoice.globalDiscountPercent,
      invoice.taxRate,
    ).totalTTC;
    const balance = Math.max(0, t - (invoice.amountPaid || 0));
    setPayingInvoice(invoice);
    setPaymentAmount(balance.toFixed(2).replace(/\.00$/, ''));
    setPaymentDate(new Date().toISOString().slice(0, 10));
    setPaymentMethod(invoice.paymentMethod);
    setPaymentNotes('');
    setPaymentError('');
  };

  const handleConfirmPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingInvoice) return;
    const totals = calculateQuoteTotals(
      payingInvoice.items,
      payingInvoice.globalDiscountPercent,
      payingInvoice.taxRate,
    );
    const balance = Math.max(0, totals.totalTTC - (payingInvoice.amountPaid || 0));
    const parsedAmount = Number(paymentAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setPaymentError('Veuillez saisir un montant strictement supérieur à 0.');
      return;
    }
    if (parsedAmount > balance + 0.01) {
      setPaymentError(
        `Le montant ne peut pas dépasser le solde restant (${formatCurrency(balance, currency)}).`,
      );
      return;
    }
    if (!paymentDate) {
      setPaymentError('La date du règlement est requise.');
      return;
    }

    const res = recordInvoicePayment(
      payingInvoice.id,
      parsedAmount,
      paymentMethod,
      paymentDate,
      paymentNotes.trim(),
    );
    if (!res.ok || !res.data) {
      setPaymentError(res.error || 'Enregistrement impossible.');
      return;
    }

    if (previewInvoice?.id === res.data.id) {
      setPreviewInvoice(res.data);
    }
    setPayingInvoice(null);
  };

  const handleSelectClient = (clientId: string) => {
    const client = db.clients.find((c) => c.id === clientId);
    if (!client) {
      setForm((f) => ({ ...f, clientId: '' }));
      return;
    }
    setForm((f) => ({
      ...f,
      clientId: client.id,
      clientName: `${client.firstName} ${client.lastName}`,
      clientCompany: client.companyName,
      clientEmail: client.email,
      clientPhone: client.phone,
      clientAddress: [client.address, client.city, client.country].filter(Boolean).join(', '),
      paymentMethod: client.paymentMethod,
    }));
  };

  const handleInsertPack = (packId: string) => {
    const pack = db.packs.find((p) => p.id === packId);
    if (!pack) return;
    const newItem: QuoteLineItem = {
      id: createId('ili'),
      description: `${pack.code} – ${pack.subtitle}`,
      details: pack.features.slice(0, 4).join(' · '),
      quantity: 1,
      unitPrice: pack.price ?? 0,
      discountPercent: 0,
    };
    setForm((f) => {
      const cleaned =
        f.items.length === 1 && !f.items[0].description.trim() && f.items[0].unitPrice === 0
          ? []
          : f.items;
      return {
        ...f,
        title: f.title || `Facturation ${pack.subtitle}`,
        items: [...cleaned, newItem],
      };
    });
    pushToast('info', `${pack.code} ajouté à la facture.`);
  };

  const updateLineItem = (id: string, patch: Partial<QuoteLineItem>) => {
    setForm((f) => ({
      ...f,
      items: f.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  };

  const addLineItem = () => {
    setForm((f) => ({
      ...f,
      items: [
        ...f.items,
        {
          id: createId('ili'),
          description: '',
          details: '',
          quantity: 1,
          unitPrice: 0,
          discountPercent: 0,
        },
      ],
    }));
  };

  const removeLineItem = (id: string) => {
    setForm((f) => ({
      ...f,
      items: f.items.length > 1 ? f.items.filter((it) => it.id !== id) : f.items,
    }));
  };

  const validateAndBuild = () => {
    const parsed = invoiceSchema.safeParse({
      title: form.title,
      quoteId: form.quoteId || null,
      clientId: form.clientId || null,
      clientName: form.clientName,
      clientCompany: form.clientCompany,
      clientEmail: form.clientEmail,
      clientPhone: form.clientPhone,
      clientAddress: form.clientAddress,
      clientIce: form.clientIce,
      issueDate: form.issueDate,
      dueDate: form.dueDate,
      status: form.status,
      items: form.items.map((it) => ({
        ...it,
        quantity: Number(it.quantity),
        unitPrice: Number(it.unitPrice),
        discountPercent: Number(it.discountPercent),
      })),
      globalDiscountPercent: Number(form.globalDiscountPercent || 0),
      taxRate: Number(form.taxRate || 0),
      amountPaid: Number(form.amountPaid || 0),
      paymentMethod: form.paymentMethod,
      notes: form.notes,
      terms: form.terms,
    });

    if (!parsed.success) {
      setErrors(extractZodErrors(parsed.error));
      pushToast('error', 'Veuillez vérifier les champs obligatoires de la facture.');
      return null;
    }

    const totals = calculateQuoteTotals(
      parsed.data.items,
      parsed.data.globalDiscountPercent,
      parsed.data.taxRate,
    );
    const clampedPaid = Math.min(totals.totalTTC, parsed.data.amountPaid);

    setErrors({});
    return {
      ...parsed.data,
      amountPaid: clampedPaid,
    };
  };

  const handleSave = (e?: React.FormEvent, alsoExportPdf = false) => {
    if (e) e.preventDefault();
    const valid = validateAndBuild();
    if (!valid) return;

    const res = editingId ? updateInvoice(editingId, valid) : addInvoice(valid);
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Enregistrement impossible.');
      return;
    }

    if (alsoExportPdf) {
      exportInvoiceToPDF(res.data, db.settings);
      logActivity('EXPORT', 'Facture', res.data.invoiceCode, 'PDF de la facture généré.');
      pushToast('success', `PDF ${res.data.invoiceCode}.pdf téléchargé.`);
    }

    setMode('list');
    setEditingId(null);
  };

  const handleExportListCSV = () => {
    const headers = [
      'N° Facture',
      'Objet',
      'Entreprise',
      'Contact',
      'ICE / ID Fiscal',
      'Date émission',
      'Échéance',
      'Statut',
      'Mode de règlement',
      `Net HT (${currency})`,
      `TVA (${currency})`,
      `Total TTC (${currency})`,
      `Déjà réglé (${currency})`,
      `Reste à payer (${currency})`,
    ];
    const rows = filteredInvoices.map((inv) => {
      const t = calculateQuoteTotals(inv.items, inv.globalDiscountPercent, inv.taxRate);
      const balance = Math.max(0, t.totalTTC - (inv.amountPaid || 0));
      return [
        inv.invoiceCode,
        inv.title,
        inv.clientCompany,
        inv.clientName,
        inv.clientIce,
        inv.issueDate,
        inv.dueDate,
        inv.status,
        inv.paymentMethod,
        t.netHT.toFixed(2),
        t.taxAmount.toFixed(2),
        t.totalTTC.toFixed(2),
        (inv.amountPaid || 0).toFixed(2),
        balance.toFixed(2),
      ];
    });
    exportToCSV('expert-digital-factures.csv', headers, rows);
    logActivity(
      'EXPORT',
      'Facture',
      'Export CSV',
      `${filteredInvoices.length} facture(s) exportée(s).`,
    );
    pushToast('success', 'Export CSV des factures téléchargé.');
  };

  const inputClass =
    'w-full h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white focus:border-[#D4AF37] focus:bg-white dark:focus:bg-[#111827] outline-none transition-colors';
  const labelClass = 'block text-[11.5px] font-medium text-[#374151] dark:text-[#CBD5E1] mb-1';

  // ==================== BUILDER MODE ====================
  if (mode === 'builder') {
    const liveBalance = Math.max(0, liveTotals.totalTTC - Math.max(0, Number(form.amountPaid || 0)));

    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
          <div>
            <h1 className="text-2xl font-bold text-[#111827] dark:text-white tracking-tight">
              {editingId
                ? `Modifier ${draftPreviewInvoice.invoiceCode}`
                : 'Nouvelle facture professionnelle'}
            </h1>
            <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] mt-0.5">
              Numérotation automatique{' '}
              <span className="font-mono font-semibold text-[#9A7B16] dark:text-[#D4AF37]">
                {draftPreviewInvoice.invoiceCode}
              </span>{' '}
              · Calculs TVA & solde en temps réel · Export PDF A4 brandé
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('list')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs font-medium text-[#374151] dark:text-[#E5E7EB] whitespace-nowrap shrink-0"
            >
              <X className="h-3.5 w-3.5" />
              Retour à la liste
            </button>
            <button
              type="button"
              onClick={() => exportInvoiceToPDF(draftPreviewInvoice, db.settings)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D4AF37]/60 text-xs font-semibold text-[#9A7B16] dark:text-[#D4AF37] hover:bg-[#D4AF37]/10 whitespace-nowrap shrink-0"
            >
              <FileDown className="h-3.5 w-3.5" />
              Aperçu PDF
            </button>
            <button
              type="button"
              onClick={() => handleSave(undefined, false)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#111827] text-white dark:bg-[#1F2937] text-xs font-semibold hover:opacity-90 whitespace-nowrap shrink-0"
            >
              <Save className="h-3.5 w-3.5" />
              Enregistrer
            </button>
            <button
              type="button"
              onClick={() => handleSave(undefined, true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Enregistrer & Exporter PDF
            </button>
          </div>
        </div>

        {/* Split Editor + Live A4 Preview */}
        <div className="grid grid-cols-1 2xl:grid-cols-12 gap-5 items-start">
          {/* Form Column */}
          <form onSubmit={(e) => handleSave(e, false)} className="2xl:col-span-6 space-y-5 no-print">
            {/* Client & Meta */}
            <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#111827] dark:text-white">
                  Informations générales & client facturé
                </h2>
                <span className="font-mono text-xs font-semibold text-[#9A7B16] dark:text-[#D4AF37]">
                  N° {draftPreviewInvoice.invoiceCode}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className={labelClass}>Objet de la facture *</label>
                  <input
                    type="text"
                    value={form.title}
                    onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                    placeholder="Ex. Gestion réseaux sociaux & SEO — Janvier"
                    className={inputClass}
                  />
                  {errors.title && <p className="mt-1 text-[11px] text-red-600">{errors.title}</p>}
                </div>

                <div className="sm:col-span-2">
                  <label className={labelClass}>Pré-remplir depuis un client enregistré</label>
                  <select
                    value={form.clientId}
                    onChange={(e) => handleSelectClient(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">— Saisie libre —</option>
                    {db.clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.companyName} ({c.firstName} {c.lastName})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelClass}>Nom du contact *</label>
                  <input
                    type="text"
                    value={form.clientName}
                    onChange={(e) => setForm((f) => ({ ...f, clientName: e.target.value }))}
                    className={inputClass}
                  />
                  {errors.clientName && (
                    <p className="mt-1 text-[11px] text-red-600">{errors.clientName}</p>
                  )}
                </div>

                <div>
                  <label className={labelClass}>Entreprise</label>
                  <input
                    type="text"
                    value={form.clientCompany}
                    onChange={(e) => setForm((f) => ({ ...f, clientCompany: e.target.value }))}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>ICE / Identifiant fiscal</label>
                  <input
                    type="text"
                    value={form.clientIce}
                    onChange={(e) => setForm((f) => ({ ...f, clientIce: e.target.value }))}
                    placeholder="Ex. 001928374000084"
                    className={`${inputClass} font-mono`}
                  />
                </div>

                <div>
                  <label className={labelClass}>Téléphone</label>
                  <input
                    type="tel"
                    value={form.clientPhone}
                    onChange={(e) => setForm((f) => ({ ...f, clientPhone: e.target.value }))}
                    className={inputClass}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className={labelClass}>E-mail</label>
                  <input
                    type="email"
                    value={form.clientEmail}
                    onChange={(e) => setForm((f) => ({ ...f, clientEmail: e.target.value }))}
                    className={inputClass}
                  />
                  {errors.clientEmail && (
                    <p className="mt-1 text-[11px] text-red-600">{errors.clientEmail}</p>
                  )}
                </div>

                <div className="sm:col-span-2">
                  <label className={labelClass}>Adresse de facturation</label>
                  <input
                    type="text"
                    value={form.clientAddress}
                    onChange={(e) => setForm((f) => ({ ...f, clientAddress: e.target.value }))}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>Date d’émission *</label>
                  <input
                    type="date"
                    value={form.issueDate}
                    onChange={(e) => setForm((f) => ({ ...f, issueDate: e.target.value }))}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className={labelClass}>Date d’échéance *</label>
                  <input
                    type="date"
                    value={form.dueDate}
                    onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
                    className={inputClass}
                  />
                  {errors.dueDate && (
                    <p className="mt-1 text-[11px] text-red-600">{errors.dueDate}</p>
                  )}
                </div>

                <div>
                  <label className={labelClass}>Statut de facturation</label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, status: e.target.value as InvoiceStatus }))
                    }
                    className={inputClass}
                  >
                    {INVOICE_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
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
              </div>
            </div>

            {/* Line Items */}
            <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#111827] dark:text-white">
                  Lignes de facturation ({currency})
                </h2>
                <button
                  type="button"
                  onClick={addLineItem}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Ajouter une ligne
                </button>
              </div>

              {db.packs.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pb-2 border-b border-[#F3F4F6] dark:border-[#1F2937]">
                  <span className="text-[11px] text-[#6B7280] dark:text-[#94A3B8] mr-1 inline-flex items-center gap-1">
                    <Package className="h-3.5 w-3.5" />
                    Insérer un pack :
                  </span>
                  {db.packs.map((pack) => (
                    <button
                      key={pack.id}
                      type="button"
                      onClick={() => handleInsertPack(pack.id)}
                      className="px-2.5 py-1 rounded-md border border-[#E5E7EB] dark:border-[#243044] text-[11px] font-medium text-[#374151] dark:text-[#CBD5E1] hover:border-[#D4AF37] hover:text-[#111827] dark:hover:text-white transition-colors"
                    >
                      + {pack.code}
                    </button>
                  ))}
                </div>
              )}

              <div className="space-y-3">
                {form.items.map((item, idx) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                        Ligne {idx + 1}
                      </span>
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-xs font-semibold text-[#111827] dark:text-[#D4AF37] tabular-nums">
                          {formatCurrency(calculateQuoteLineTotal(item), currency)} HT
                        </span>
                        {form.items.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeLineItem(item.id)}
                            className="p-1 text-[#6B7280] hover:text-red-600"
                            title="Retirer cette ligne"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <input
                      type="text"
                      value={item.description}
                      onChange={(e) => updateLineItem(item.id, { description: e.target.value })}
                      placeholder="Désignation de la prestation *"
                      className={inputClass}
                    />
                    <input
                      type="text"
                      value={item.details}
                      onChange={(e) => updateLineItem(item.id, { details: e.target.value })}
                      placeholder="Détails / période facturée (optionnel)"
                      className={inputClass}
                    />

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10.5px] text-[#6B7280] mb-0.5">Quantité</label>
                        <input
                          type="number"
                          min="0.1"
                          step="any"
                          value={item.quantity}
                          onChange={(e) =>
                            updateLineItem(item.id, { quantity: Number(e.target.value) })
                          }
                          className={`${inputClass} font-mono tabular-nums`}
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] text-[#6B7280] mb-0.5">
                          PU HT ({currency})
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={item.unitPrice}
                          onChange={(e) =>
                            updateLineItem(item.id, { unitPrice: Number(e.target.value) })
                          }
                          className={`${inputClass} font-mono tabular-nums`}
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] text-[#6B7280] mb-0.5">
                          Remise (%)
                        </label>
                        <input
                          type="number"
                          min="0"
                          max="100"
                          step="0.5"
                          value={item.discountPercent}
                          onChange={(e) =>
                            updateLineItem(item.id, { discountPercent: Number(e.target.value) })
                          }
                          className={`${inputClass} font-mono tabular-nums`}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              {errors.items && <p className="text-xs text-red-600">{errors.items}</p>}
            </div>

            {/* Discount, Tax, Payments, Terms */}
            <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[#111827] dark:text-white">
                TVA, remise, acompte & conditions
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Remise globale (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={form.globalDiscountPercent}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, globalDiscountPercent: e.target.value }))
                    }
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Montant déjà réglé ({currency})</label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={form.amountPaid}
                    onChange={(e) => setForm((f) => ({ ...f, amountPaid: e.target.value }))}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                  {errors.amountPaid && (
                    <p className="mt-1 text-[11px] text-red-600">{errors.amountPaid}</p>
                  )}
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>Taux de TVA (%)</label>
                  <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={form.taxRate}
                      onChange={(e) => setForm((f) => ({ ...f, taxRate: e.target.value }))}
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                    <div className="flex items-center gap-1 shrink-0">
                      {TAX_PRESETS.map((rate) => (
                        <button
                          key={rate}
                          type="button"
                          onClick={() => setForm((f) => ({ ...f, taxRate: rate }))}
                          className={`px-2 py-1.5 rounded text-[11px] font-mono ${
                            form.taxRate === rate
                              ? 'bg-[#111827] text-[#D4AF37] font-semibold'
                              : 'bg-[#F3F4F6] dark:bg-[#1A2232] text-[#4B5563] dark:text-[#CBD5E1]'
                          }`}
                        >
                          {rate}%
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>Conditions de paiement</label>
                  <textarea
                    rows={2}
                    value={form.terms}
                    onChange={(e) => setForm((f) => ({ ...f, terms: e.target.value }))}
                    className="w-full p-2.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>Mentions légales & remarques</label>
                  <textarea
                    rows={2}
                    value={form.notes}
                    onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                    className="w-full p-2.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white outline-none focus:border-[#D4AF37]"
                    placeholder="Référence bon de commande, coordonnées bancaires (RIB) ou mentions légales..."
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-[#E5E7EB] dark:border-[#243044] flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="text-[#6B7280] dark:text-[#94A3B8]">
                  Net HT :{' '}
                  <strong className="font-mono text-[#111827] dark:text-white tabular-nums">
                    {formatCurrency(liveTotals.netHT, currency)}
                  </strong>{' '}
                  · TVA :{' '}
                  <strong className="font-mono text-[#111827] dark:text-white tabular-nums">
                    {formatCurrency(liveTotals.taxAmount, currency)}
                  </strong>{' '}
                  · Reste :{' '}
                  <strong className="font-mono text-[#111827] dark:text-white tabular-nums">
                    {formatCurrency(liveBalance, currency)}
                  </strong>
                </span>
                <span className="text-sm font-mono font-bold text-[#9A7B16] dark:text-[#D4AF37] tabular-nums">
                  Total TTC : {formatCurrency(liveTotals.totalTTC, currency)}
                </span>
              </div>
            </div>
          </form>

          {/* Live A4 Preview Column */}
          <div className="2xl:col-span-6 2xl:sticky 2xl:top-20 space-y-2">
            <div className="flex items-center justify-between text-xs text-[#6B7280] dark:text-[#94A3B8] no-print">
              <span className="font-medium">Aperçu temps réel de la facture (format A4)</span>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
              >
                <Printer className="h-3.5 w-3.5" />
                Imprimer
              </button>
            </div>
            <InvoiceDocumentPreview invoice={draftPreviewInvoice} />
          </div>
        </div>
      </div>
    );
  }

  // ==================== LIST MODE ====================
  const payingTotals = payingInvoice
    ? calculateQuoteTotals(
        payingInvoice.items,
        payingInvoice.globalDiscountPercent,
        payingInvoice.taxRate,
      )
    : null;
  const payingBalance =
    payingInvoice && payingTotals
      ? Math.max(0, payingTotals.totalTTC - (payingInvoice.amountPaid || 0))
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#111827] dark:text-white tracking-tight">
            Facturation
          </h1>
          <p className="mt-1 text-sm text-[#6B7280] dark:text-[#94A3B8]">
            Numérotation automatique (FAC-AAAA-NNN), gestion de la TVA, suivi des règlements et export PDF brandé.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportListCSV}
            disabled={filteredInvoices.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs font-medium text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          {can('manage_invoices') && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#111827] text-white hover:bg-[#1F2937] dark:bg-[#D4AF37] dark:text-[#111827] text-sm font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Nouvelle facture
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: 'Total facturé TTC',
            value: formatCurrency(kpis.totalTTC, currency),
            icon: Receipt,
            sub: `${kpis.totalCount} facture(s) enregistrée(s)`,
            accent: 'text-[#D4AF37]',
          },
          {
            label: 'Montant encaissé',
            value: formatCurrency(kpis.totalPaid, currency),
            icon: CheckCircle2,
            sub: 'règlements confirmés',
            accent: 'text-emerald-600 dark:text-emerald-400',
          },
          {
            label: 'Reste à encaisser',
            value: formatCurrency(kpis.totalBalance, currency),
            icon: Wallet,
            sub: 'hors factures annulées',
            accent: 'text-[#D4AF37]',
          },
          {
            label: 'Factures en retard',
            value: String(kpis.overdueCount),
            icon: AlertTriangle,
            sub: kpis.overdueCount > 0 ? 'échéance dépassée' : 'aucun retard',
            accent:
              kpis.overdueCount > 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-emerald-600 dark:text-emerald-400',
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
              <p className="mt-1 text-[11px] text-[#6B7280] dark:text-[#94A3B8]">{card.sub}</p>
            </div>
          );
        })}
      </div>

      {/* Table */}
      <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] overflow-hidden">
        <div className="p-4 border-b border-[#E5E7EB] dark:border-[#243044] flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search className="h-4 w-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher par numéro, client, objet ou ICE..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white outline-none focus:border-[#D4AF37]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs font-medium text-[#111827] dark:text-white outline-none"
          >
            <option value="ALL">Tous les statuts</option>
            {INVOICE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[960px]">
            <thead>
              <tr className="border-b border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/60 text-[11.5px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                <th className="py-3 px-4">N° Facture</th>
                <th className="py-3 px-4">Client / Objet</th>
                <th className="py-3 px-4">Émission / Échéance</th>
                <th className="py-3 px-4 text-right">Net HT</th>
                <th className="py-3 px-4 text-right">Total TTC</th>
                <th className="py-3 px-4 text-right">Payé / Reste</th>
                <th className="py-3 px-4">Statut</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937] text-sm">
              {filteredInvoices.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-14 px-4 text-center">
                    <Receipt className="h-8 w-8 mx-auto text-[#9CA3AF] mb-2" />
                    <p className="text-sm font-medium text-[#111827] dark:text-white">
                      Aucune facture enregistrée
                    </p>
                    <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                      Créez votre première facture numérotée automatiquement ou convertissez un devis accepté.
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                      {can('manage_invoices') && (
                        <button
                          type="button"
                          onClick={openCreate}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] text-[#111827] text-xs font-semibold"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Créer une facture
                        </button>
                      )}
                      {db.quotes.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setActiveRoute('quotes')}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#374151] dark:text-[#E5E7EB]"
                        >
                          Aller aux devis
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredInvoices.map((invoice) => {
                  const totals = calculateQuoteTotals(
                    invoice.items,
                    invoice.globalDiscountPercent,
                    invoice.taxRate,
                  );
                  const paid = Math.min(totals.totalTTC, Math.max(0, invoice.amountPaid || 0));
                  const balance = Math.max(0, totals.totalTTC - paid);
                  const isOverdue = getInvoiceEffectiveOverdue(invoice, todayIso);
                  const displayStatus =
                    isOverdue && invoice.status !== 'En retard' ? 'En retard' : invoice.status;

                  return (
                    <tr
                      key={invoice.id}
                      className="hover:bg-[#F9FAFB] dark:hover:bg-[#1A2232]/50 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-[#111827] dark:text-[#D4AF37] whitespace-nowrap">
                        {invoice.invoiceCode}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#111827] dark:text-white">
                          {invoice.clientCompany || invoice.clientName}
                        </p>
                        <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] truncate max-w-[240px]">
                          {invoice.title}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#4B5563] dark:text-[#CBD5E1] tabular-nums whitespace-nowrap">
                        <p>{formatDate(invoice.issueDate, db.settings.timezone)}</p>
                        <p
                          className={
                            isOverdue
                              ? 'text-red-600 dark:text-red-400 font-medium'
                              : 'text-[#6B7280] dark:text-[#94A3B8]'
                          }
                        >
                          Éch. {formatDate(invoice.dueDate, db.settings.timezone)}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-[#4B5563] dark:text-[#CBD5E1] tabular-nums whitespace-nowrap">
                        {formatCurrency(totals.netHT, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-[#111827] dark:text-white tabular-nums whitespace-nowrap">
                        {formatCurrency(totals.totalTTC, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <p className="text-emerald-700 dark:text-emerald-400 font-medium">
                          {formatCurrency(paid, currency)}
                        </p>
                        <p
                          className={
                            balance > 0.01
                              ? 'text-[#6B7280] dark:text-[#94A3B8]'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }
                        >
                          {balance > 0.01
                            ? `Reste ${formatCurrency(balance, currency)}`
                            : 'Soldée'}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <StatusLabel status={displayStatus} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setPreviewInvoice(invoice)}
                            title="Aperçu"
                            className="p-2 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              exportInvoiceToPDF(invoice, db.settings);
                              logActivity(
                                'EXPORT',
                                'Facture',
                                invoice.invoiceCode,
                                'PDF téléchargé.',
                              );
                              pushToast('success', `${invoice.invoiceCode}.pdf téléchargé.`);
                            }}
                            title="Télécharger PDF"
                            className="p-2 rounded-lg text-[#9A7B16] dark:text-[#D4AF37] hover:bg-[#D4AF37]/15"
                          >
                            <FileDown className="h-4 w-4" />
                          </button>
                          {can('manage_invoices') &&
                            balance > 0.01 &&
                            invoice.status !== 'Annulée' && (
                              <button
                                type="button"
                                onClick={() => openPaymentModal(invoice)}
                                title="Enregistrer un paiement"
                                className="p-2 rounded-lg text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/15"
                              >
                                <CreditCard className="h-4 w-4" />
                              </button>
                            )}
                          {can('manage_invoices') && (
                            <>
                              <button
                                type="button"
                                onClick={() => duplicateInvoice(invoice.id)}
                                title="Dupliquer"
                                className="p-2 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                              >
                                <Copy className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEdit(invoice)}
                                title="Modifier"
                                className="p-2 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#D4AF37]/15"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                            </>
                          )}
                          {can('delete_invoices') && (
                            <button
                              type="button"
                              onClick={() => setDeletingInvoice(invoice)}
                              title="Supprimer"
                              className="p-2 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-red-50 dark:hover:bg-red-500/15 hover:text-red-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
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

      {/* Preview Modal */}
      <Modal
        open={Boolean(previewInvoice)}
        onClose={() => setPreviewInvoice(null)}
        title={previewInvoice ? `Facture ${previewInvoice.invoiceCode}` : 'Aperçu de la facture'}
        subtitle={previewInvoice?.title}
        size="xl"
      >
        {previewInvoice && (() => {
          const prevTotals = calculateQuoteTotals(
            previewInvoice.items,
            previewInvoice.globalDiscountPercent,
            previewInvoice.taxRate,
          );
          const prevBalance = Math.max(0, prevTotals.totalTTC - (previewInvoice.amountPaid || 0));

          return (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 no-print">
                {can('manage_invoices') ? (
                  <select
                    value={previewInvoice.status}
                    onChange={(e) => {
                      const nextStatus = e.target.value as InvoiceStatus;
                      const res = updateInvoice(previewInvoice.id, { status: nextStatus });
                      if (res.ok && res.data) setPreviewInvoice(res.data);
                    }}
                    className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs font-medium text-[#111827] dark:text-white"
                  >
                    {INVOICE_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                ) : (
                  <StatusLabel status={previewInvoice.status} />
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {can('manage_invoices') &&
                    prevBalance > 0.01 &&
                    previewInvoice.status !== 'Annulée' && (
                      <button
                        type="button"
                        onClick={() => openPaymentModal(previewInvoice)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        Enregistrer un paiement
                      </button>
                    )}
                  {can('manage_invoices') && (
                    <button
                      type="button"
                      onClick={() => openEdit(previewInvoice)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium whitespace-nowrap shrink-0"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Modifier
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      exportInvoiceToPDF(previewInvoice, db.settings);
                      logActivity(
                        'EXPORT',
                        'Facture',
                        previewInvoice.invoiceCode,
                        'PDF téléchargé.',
                      );
                      pushToast('success', `${previewInvoice.invoiceCode}.pdf téléchargé.`);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <FileDown className="h-3.5 w-3.5" />
                    Exporter en PDF
                  </button>
                </div>
              </div>

              <InvoiceDocumentPreview invoice={previewInvoice} />
            </div>
          );
        })()}
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(payingInvoice)}
        onClose={() => setPayingInvoice(null)}
        title={payingInvoice ? `Paiement — ${payingInvoice.invoiceCode}` : 'Enregistrer un paiement'}
        subtitle={
          payingInvoice
            ? `${payingInvoice.clientCompany || payingInvoice.clientName} · Reste à payer : ${formatCurrency(payingBalance, currency)}`
            : undefined
        }
        size="md"
      >
        {payingInvoice && (
          <form onSubmit={handleConfirmPayment} className="space-y-4">
            <div className="p-3.5 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] flex items-center justify-between text-xs">
              <span className="text-[#6B7280] dark:text-[#94A3B8]">Solde restant TTC</span>
              <span className="font-mono font-bold text-sm text-[#111827] dark:text-[#D4AF37] tabular-nums">
                {formatCurrency(payingBalance, currency)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Montant reçu ({currency}) *</label>
                <input
                  type="number"
                  min="0.01"
                  max={payingBalance}
                  step="any"
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  className={`${inputClass} font-mono tabular-nums`}
                  required
                />
              </div>
              <div>
                <label className={labelClass}>Date du règlement *</label>
                <input
                  type="date"
                  value={paymentDate}
                  onChange={(e) => setPaymentDate(e.target.value)}
                  className={inputClass}
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>Mode de règlement</label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                  className={inputClass}
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>Notes / référence virement</label>
                <textarea
                  rows={2}
                  value={paymentNotes}
                  onChange={(e) => setPaymentNotes(e.target.value)}
                  placeholder="Ex. Virement #2025-884 reçu sur le compte agence"
                  className="w-full p-2.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>

            {paymentError && <p className="text-xs text-red-600">{paymentError}</p>}

            {!payingInvoice.clientId && (
              <p className="text-[11px] text-[#6B7280] dark:text-[#94A3B8]">
                Note : cette facture n’est liée à aucun client enregistré ; le règlement mettra à jour le solde de la facture uniquement.
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-[#E5E7EB] dark:border-[#243044]">
              <button
                type="button"
                onClick={() => setPayingInvoice(null)}
                className="px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#374151] dark:text-[#E5E7EB]"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-xs font-semibold"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Valider le règlement
              </button>
            </div>
          </form>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deletingInvoice)}
        onClose={() => setDeletingInvoice(null)}
        onConfirm={() => {
          if (deletingInvoice) deleteInvoice(deletingInvoice.id);
        }}
        title="Supprimer cette facture ?"
        description={
          deletingInvoice
            ? `La facture ${deletingInvoice.invoiceCode} (${deletingInvoice.clientCompany || deletingInvoice.clientName}) sera définitivement supprimée.`
            : ''
        }
      />
    </div>
  );
};
