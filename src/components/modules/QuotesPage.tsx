import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  Eye,
  FileDown,
  FileText,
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
  QUOTE_STATUSES,
  type Quote,
  type QuoteLineItem,
  type QuoteStatus,
} from '../../types/index.ts';
import {
  calculateQuoteLineTotal,
  calculateQuoteTotals,
  exportQuoteToPDF,
  exportToCSV,
  formatCurrency,
  formatDate,
} from '../../utils/formatters.ts';
import { extractZodErrors, quoteSchema } from '../../utils/validation.ts';
import { ConfirmModal, Modal } from '../ui/Modal.tsx';
import { StatusLabel } from '../ui/StatusLabel.tsx';

type QuoteFormState = {
  title: string;
  clientId: string;
  clientName: string;
  clientCompany: string;
  clientEmail: string;
  clientPhone: string;
  clientAddress: string;
  issueDate: string;
  validUntil: string;
  status: QuoteStatus;
  items: QuoteLineItem[];
  globalDiscountPercent: string;
  taxRate: string;
  notes: string;
  terms: string;
};

function makeDefaultValidity(issueIso: string, days = 30): string {
  const d = new Date(`${issueIso}T12:00:00`);
  if (Number.isNaN(d.getTime())) return issueIso;
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function makeEmptyQuoteForm(): QuoteFormState {
  const today = new Date().toISOString().slice(0, 10);
  return {
    title: '',
    clientId: '',
    clientName: '',
    clientCompany: '',
    clientEmail: '',
    clientPhone: '',
    clientAddress: '',
    issueDate: today,
    validUntil: makeDefaultValidity(today, 30),
    status: 'Brouillon',
    items: [
      {
        id: createId('qli'),
        description: '',
        details: '',
        quantity: 1,
        unitPrice: 0,
        discountPercent: 0,
      },
    ],
    globalDiscountPercent: '0',
    taxRate: '20',
    notes: '',
    terms: '50 % à la commande, solde à la livraison. Règlement par virement bancaire.',
  };
}

const TAX_PRESETS = ['0', '7', '10', '14', '20'];

/** Reusable Executive A4 Document Preview */
const QuoteDocumentPreview: React.FC<{ quote: Quote }> = ({ quote }) => {
  const { db } = useAppData();
  const currency = db.settings.currency;
  const totals = calculateQuoteTotals(quote.items, quote.globalDiscountPercent, quote.taxRate);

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
          <p className="text-lg font-bold text-[#D4AF37] tracking-[0.08em]">DEVIS</p>
          <p className="font-mono text-xs font-semibold text-white mt-0.5">{quote.quoteCode}</p>
          <p className="text-[11px] text-[#CBD5E1] mt-1 tabular-nums">
            Émis le : {formatDate(quote.issueDate, db.settings.timezone)}
          </p>
          <p className="text-[11px] text-[#CBD5E1] tabular-nums">
            Valable jusqu’au : {formatDate(quote.validUntil, db.settings.timezone)}
          </p>
        </div>
      </div>

      {/* Body */}
      <div className="p-6 space-y-5 text-xs">
        {/* Emitter & Recipient */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <div>
            <p className="text-[10px] font-bold tracking-wider text-[#6B7280] border-b border-[#E5E7EB] pb-1 mb-2">
              ÉMETTEUR
            </p>
            <p className="font-semibold text-[#111827]">{db.settings.companyName}</p>
            {db.settings.address && <p className="text-[#4B5563] mt-0.5">{db.settings.address}</p>}
            {db.settings.phone && <p className="text-[#4B5563] tabular-nums">{db.settings.phone}</p>}
            {db.settings.email && <p className="text-[#4B5563]">{db.settings.email}</p>}
          </div>
          <div>
            <p className="text-[10px] font-bold tracking-wider text-[#6B7280] border-b border-[#E5E7EB] pb-1 mb-2">
              CLIENT / DESTINATAIRE
            </p>
            <p className="font-semibold text-[#111827]">
              {quote.clientCompany || quote.clientName || 'Client à renseigner'}
            </p>
            {quote.clientCompany && quote.clientName && (
              <p className="text-[#4B5563] mt-0.5">À l’attention de : {quote.clientName}</p>
            )}
            {quote.clientAddress && <p className="text-[#4B5563]">{quote.clientAddress}</p>}
            {quote.clientPhone && <p className="text-[#4B5563] tabular-nums">{quote.clientPhone}</p>}
            {quote.clientEmail && <p className="text-[#4B5563]">{quote.clientEmail}</p>}
          </div>
        </div>

        {/* Subject */}
        <div className="px-3.5 py-2.5 rounded-md bg-[#F9FAFB] border border-[#E5E7EB] flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold text-[#111827]">
            Objet : {quote.title || 'Proposition commerciale'}
          </p>
          <span className="text-[11px] font-semibold text-[#9A7B16]">
            Statut : {quote.status}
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
              {quote.items.map((item) => (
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

        {/* Totals & Conditions */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
          <div className="space-y-3 text-[11px] text-[#4B5563]">
            {quote.terms && (
              <div>
                <p className="font-bold text-[#111827] mb-0.5">Conditions de règlement</p>
                <p className="whitespace-pre-line">{quote.terms}</p>
              </div>
            )}
            {quote.notes && (
              <div>
                <p className="font-bold text-[#111827] mb-0.5">Remarques</p>
                <p className="whitespace-pre-line">{quote.notes}</p>
              </div>
            )}
          </div>

          <div className="space-y-1.5 text-[11.5px]">
            <div className="flex justify-between text-[#4B5563]">
              <span>Total HT brut</span>
              <span className="font-mono tabular-nums">{formatCurrency(totals.grossHT, currency)}</span>
            </div>
            {quote.globalDiscountPercent > 0 && (
              <div className="flex justify-between text-amber-700">
                <span>Remise globale ({quote.globalDiscountPercent} %)</span>
                <span className="font-mono tabular-nums">
                  - {formatCurrency(totals.globalDiscountAmount, currency)}
                </span>
              </div>
            )}
            <div className="flex justify-between font-semibold text-[#111827]">
              <span>Net HT</span>
              <span className="font-mono tabular-nums">{formatCurrency(totals.netHT, currency)}</span>
            </div>
            <div className="flex justify-between text-[#4B5563]">
              <span>TVA ({quote.taxRate} %)</span>
              <span className="font-mono tabular-nums">{formatCurrency(totals.taxAmount, currency)}</span>
            </div>
            <div className="mt-2 px-3.5 py-2.5 bg-[#111827] text-white flex items-center justify-between border-l-0 rounded-md ring-1 ring-[#D4AF37]/40">
              <span className="font-bold text-[#D4AF37] text-xs">TOTAL TTC</span>
              <span className="font-mono font-bold text-sm tabular-nums">
                {formatCurrency(totals.totalTTC, currency)}
              </span>
            </div>
            <div className="mt-3 p-3 rounded border border-dashed border-[#D1D5DB] h-16">
              <p className="text-[9.5px] font-semibold text-[#6B7280]">
                BON POUR ACCORD (Date, cachet et signature)
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export const QuotesPage: React.FC = () => {
  const {
    db,
    can,
    addQuote,
    updateQuote,
    deleteQuote,
    duplicateQuote,
    convertQuoteToInvoice,
    setActiveRoute,
    setSelectedInvoiceIdFromSearch,
    selectedQuoteIdFromSearch,
    setSelectedQuoteIdFromSearch,
    logActivity,
    pushToast,
  } = useAppData();

  const [mode, setMode] = useState<'list' | 'builder'>('list');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<QuoteFormState>(makeEmptyQuoteForm);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [previewQuote, setPreviewQuote] = useState<Quote | null>(null);
  const [deletingQuote, setDeletingQuote] = useState<Quote | null>(null);

  const currency = db.settings.currency;

  useEffect(() => {
    if (selectedQuoteIdFromSearch) {
      const target = db.quotes.find((q) => q.id === selectedQuoteIdFromSearch);
      if (target) setPreviewQuote(target);
      setSelectedQuoteIdFromSearch(null);
    }
  }, [selectedQuoteIdFromSearch, db.quotes, setSelectedQuoteIdFromSearch]);

  const filteredQuotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.quotes.filter((quote) => {
      if (statusFilter !== 'ALL' && quote.status !== statusFilter) return false;
      if (q) {
        const hay = `${quote.quoteCode} ${quote.title} ${quote.clientName} ${quote.clientCompany} ${quote.clientEmail}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [db.quotes, search, statusFilter]);

  const kpis = useMemo(() => {
    let totalTTC = 0;
    let acceptedTTC = 0;
    let pendingCount = 0;
    let acceptedCount = 0;

    for (const q of db.quotes) {
      const t = calculateQuoteTotals(q.items, q.globalDiscountPercent, q.taxRate).totalTTC;
      totalTTC += t;
      if (q.status === 'Accepté') {
        acceptedTTC += t;
        acceptedCount += 1;
      }
      if (q.status === 'Brouillon' || q.status === 'Envoyé') pendingCount += 1;
    }
    return { total: db.quotes.length, totalTTC, acceptedTTC, acceptedCount, pendingCount };
  }, [db.quotes]);

  const liveTotals = useMemo(
    () =>
      calculateQuoteTotals(
        form.items,
        Number(form.globalDiscountPercent || 0),
        Number(form.taxRate || 0),
      ),
    [form.items, form.globalDiscountPercent, form.taxRate],
  );

  const draftPreviewQuote = useMemo<Quote>(() => {
    const existing = editingId ? db.quotes.find((q) => q.id === editingId) : null;
    const year = new Date().getFullYear();
    return {
      id: editingId || 'preview',
      quoteCode: existing?.quoteCode || `DEV-${year}-NOUVEAU`,
      title: form.title,
      clientId: form.clientId || null,
      clientName: form.clientName,
      clientCompany: form.clientCompany,
      clientEmail: form.clientEmail,
      clientPhone: form.clientPhone,
      clientAddress: form.clientAddress,
      issueDate: form.issueDate,
      validUntil: form.validUntil,
      status: form.status,
      items: form.items,
      globalDiscountPercent: Number(form.globalDiscountPercent || 0),
      taxRate: Number(form.taxRate || 0),
      notes: form.notes,
      terms: form.terms,
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }, [editingId, db.quotes, form]);

  const openCreate = () => {
    setEditingId(null);
    setForm(makeEmptyQuoteForm());
    setErrors({});
    setMode('builder');
  };

  const openEdit = (quote: Quote) => {
    setEditingId(quote.id);
    setForm({
      title: quote.title,
      clientId: quote.clientId || '',
      clientName: quote.clientName,
      clientCompany: quote.clientCompany,
      clientEmail: quote.clientEmail,
      clientPhone: quote.clientPhone,
      clientAddress: quote.clientAddress,
      issueDate: quote.issueDate,
      validUntil: quote.validUntil,
      status: quote.status,
      items: quote.items.map((it) => ({ ...it })),
      globalDiscountPercent: String(quote.globalDiscountPercent),
      taxRate: String(quote.taxRate),
      notes: quote.notes,
      terms: quote.terms,
    });
    setErrors({});
    setPreviewQuote(null);
    setMode('builder');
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
    }));
  };

  const handleInsertPack = (packId: string) => {
    const pack = db.packs.find((p) => p.id === packId);
    if (!pack) return;
    const newItem: QuoteLineItem = {
      id: createId('qli'),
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
        title: f.title || `Offre ${pack.subtitle}`,
        items: [...cleaned, newItem],
      };
    });
    pushToast('info', `${pack.code} ajouté au devis.`);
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
          id: createId('qli'),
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
    const parsed = quoteSchema.safeParse({
      title: form.title,
      clientId: form.clientId || null,
      clientName: form.clientName,
      clientCompany: form.clientCompany,
      clientEmail: form.clientEmail,
      clientPhone: form.clientPhone,
      clientAddress: form.clientAddress,
      issueDate: form.issueDate,
      validUntil: form.validUntil,
      status: form.status,
      items: form.items.map((it) => ({
        ...it,
        quantity: Number(it.quantity),
        unitPrice: Number(it.unitPrice),
        discountPercent: Number(it.discountPercent),
      })),
      globalDiscountPercent: Number(form.globalDiscountPercent || 0),
      taxRate: Number(form.taxRate || 0),
      notes: form.notes,
      terms: form.terms,
    });

    if (!parsed.success) {
      setErrors(extractZodErrors(parsed.error));
      pushToast('error', 'Veuillez vérifier les champs obligatoires du devis.');
      return null;
    }
    setErrors({});
    return parsed.data;
  };

  const handleSave = (e?: React.FormEvent, alsoExportPdf = false) => {
    if (e) e.preventDefault();
    const valid = validateAndBuild();
    if (!valid) return;

    const res = editingId ? updateQuote(editingId, valid) : addQuote(valid);
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Enregistrement impossible.');
      return;
    }

    if (alsoExportPdf) {
      exportQuoteToPDF(res.data, db.settings);
      logActivity('EXPORT', 'Devis', res.data.quoteCode, 'PDF du devis généré.');
      pushToast('success', `PDF ${res.data.quoteCode}.pdf téléchargé.`);
    }

    setMode('list');
    setEditingId(null);
  };

  const handleExportListCSV = () => {
    const headers = [
      'N° Devis',
      'Objet',
      'Entreprise',
      'Contact',
      'Date émission',
      'Validité',
      'Statut',
      `Total HT (${currency})`,
      `TVA (${currency})`,
      `Total TTC (${currency})`,
    ];
    const rows = filteredQuotes.map((q) => {
      const t = calculateQuoteTotals(q.items, q.globalDiscountPercent, q.taxRate);
      return [
        q.quoteCode,
        q.title,
        q.clientCompany,
        q.clientName,
        q.issueDate,
        q.validUntil,
        q.status,
        t.netHT.toFixed(2),
        t.taxAmount.toFixed(2),
        t.totalTTC.toFixed(2),
      ];
    });
    exportToCSV('expert-digital-devis.csv', headers, rows);
    logActivity('EXPORT', 'Devis', 'Export CSV', `${filteredQuotes.length} devis exporté(s).`);
    pushToast('success', 'Export CSV des devis téléchargé.');
  };

  const inputClass =
    'w-full h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white focus:border-[#D4AF37] focus:bg-white dark:focus:bg-[#111827] outline-none transition-colors';
  const labelClass = 'block text-[11.5px] font-medium text-[#374151] dark:text-[#CBD5E1] mb-1';

  // ==================== BUILDER MODE ====================
  if (mode === 'builder') {
    return (
      <div className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 no-print">
          <div>
            <h1 className="text-2xl font-bold text-[#111827] dark:text-white tracking-tight">
              {editingId ? `Modifier ${draftPreviewQuote.quoteCode}` : 'Nouveau devis professionnel'}
            </h1>
            <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] mt-0.5">
              Calculs automatiques HT / Remise / TVA / TTC · Aperçu fidèle au PDF exporté
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setMode('list')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs font-medium text-[#374151] dark:text-[#E5E7EB]"
            >
              <X className="h-3.5 w-3.5" />
              Retour à la liste
            </button>
            <button
              type="button"
              onClick={() => exportQuoteToPDF(draftPreviewQuote, db.settings)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D4AF37]/60 text-xs font-semibold text-[#9A7B16] dark:text-[#D4AF37] hover:bg-[#D4AF37]/10"
            >
              <FileDown className="h-3.5 w-3.5" />
              Aperçu PDF
            </button>
            <button
              type="button"
              onClick={() => handleSave(undefined, false)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#111827] text-white dark:bg-[#1F2937] text-xs font-semibold hover:opacity-90"
            >
              <Save className="h-3.5 w-3.5" />
              Enregistrer
            </button>
            <button
              type="button"
              onClick={() => handleSave(undefined, true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-xs font-semibold"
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
              <h2 className="text-sm font-semibold text-[#111827] dark:text-white">
                Informations générales & destinataire
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className={labelClass}>Objet du devis *</label>
                  <input
                    type="text"
                    value={form.title}
                    onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                    placeholder="Ex. Création site vitrine & référencement naturel"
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
                    <option value="">— Saisie libre / Prospect —</option>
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
                  <label className={labelClass}>Adresse</label>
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
                  <label className={labelClass}>Valable jusqu’au *</label>
                  <input
                    type="date"
                    value={form.validUntil}
                    onChange={(e) => setForm((f) => ({ ...f, validUntil: e.target.value }))}
                    className={inputClass}
                  />
                  {errors.validUntil && (
                    <p className="mt-1 text-[11px] text-red-600">{errors.validUntil}</p>
                  )}
                </div>

                <div>
                  <label className={labelClass}>Statut</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm((f) => ({ ...f, status: e.target.value as QuoteStatus }))}
                    className={inputClass}
                  >
                    {QUOTE_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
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
                  Prestations & tarification ({currency})
                </h2>
                <button
                  type="button"
                  onClick={addLineItem}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] text-xs font-semibold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Ajouter une ligne
                </button>
              </div>

              {/* Quick insert packs */}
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
                      placeholder="Détails / livrables (optionnel)"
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

            {/* Discount, Tax, Terms */}
            <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5 space-y-4">
              <h2 className="text-sm font-semibold text-[#111827] dark:text-white">
                Taxes, remise globale & conditions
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
                  <label className={labelClass}>Taux de TVA (%)</label>
                  <div className="flex items-center gap-2">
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
                  <label className={labelClass}>Conditions de règlement</label>
                  <textarea
                    rows={2}
                    value={form.terms}
                    onChange={(e) => setForm((f) => ({ ...f, terms: e.target.value }))}
                    className="w-full p-2.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs outline-none focus:border-[#D4AF37]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className={labelClass}>Remarques additionnelles</label>
                  <textarea
                    rows={2}
                    value={form.notes}
                    onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                    className="w-full p-2.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs outline-none focus:border-[#D4AF37]"
                    placeholder="Délais de livraison, exclusions ou informations utiles..."
                  />
                </div>
              </div>

              {/* Compact Summary Strip */}
              <div className="pt-3 border-t border-[#E5E7EB] dark:border-[#243044] flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="text-[#6B7280] dark:text-[#94A3B8]">
                  Net HT : <strong className="font-mono text-[#111827] dark:text-white">{formatCurrency(liveTotals.netHT, currency)}</strong> · TVA : <strong className="font-mono text-[#111827] dark:text-white">{formatCurrency(liveTotals.taxAmount, currency)}</strong>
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
              <span className="font-medium">Aperçu temps réel du document (format A4)</span>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
              >
                <Printer className="h-3.5 w-3.5" />
                Imprimer
              </button>
            </div>
            <QuoteDocumentPreview quote={draftPreviewQuote} />
          </div>
        </div>
      </div>
    );
  }

  // ==================== LIST MODE ====================
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#111827] dark:text-white tracking-tight">
            Devis
          </h1>
          <p className="mt-1 text-sm text-[#6B7280] dark:text-[#94A3B8]">
            Générez des devis professionnels avec calcul automatique HT/TVA/TTC et export PDF brandé.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportListCSV}
            disabled={filteredQuotes.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs font-medium text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          {can('manage_quotes') && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#111827] text-white hover:bg-[#1F2937] dark:bg-[#D4AF37] dark:text-[#111827] text-sm font-semibold whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              Nouveau devis
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total devis', value: String(kpis.total), icon: FileText, sub: 'enregistrés' },
          {
            label: 'Volume global TTC',
            value: formatCurrency(kpis.totalTTC, currency),
            icon: Wallet,
            sub: 'tous statuts confondus',
          },
          {
            label: 'Devis acceptés',
            value: formatCurrency(kpis.acceptedTTC, currency),
            icon: CheckCircle2,
            sub: `${kpis.acceptedCount} devis signé(s)`,
          },
          {
            label: 'En cours / En attente',
            value: String(kpis.pendingCount),
            icon: FileDown,
            sub: 'brouillons ou envoyés',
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
                <Icon className="h-4 w-4 text-[#D4AF37] shrink-0" />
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
              placeholder="Rechercher par numéro, objet ou client..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white outline-none focus:border-[#D4AF37]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs font-medium text-[#111827] dark:text-white outline-none"
          >
            <option value="ALL">Tous les statuts</option>
            {QUOTE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[880px]">
            <thead>
              <tr className="border-b border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/60 text-[11.5px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                <th className="py-3 px-4">Référence</th>
                <th className="py-3 px-4">Client / Objet</th>
                <th className="py-3 px-4">Émission / Validité</th>
                <th className="py-3 px-4 text-right">Net HT</th>
                <th className="py-3 px-4 text-right">Total TTC</th>
                <th className="py-3 px-4">Statut</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937] text-sm">
              {filteredQuotes.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 px-4 text-center">
                    <FileText className="h-8 w-8 mx-auto text-[#9CA3AF] mb-2" />
                    <p className="text-sm font-medium text-[#111827] dark:text-white">
                      Aucun devis enregistré
                    </p>
                    <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                      Créez votre premier devis professionnel en quelques clics à partir de vos packs et clients.
                    </p>
                    {can('manage_quotes') && (
                      <button
                        type="button"
                        onClick={openCreate}
                        className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] text-[#111827] text-xs font-semibold"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Créer un devis
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredQuotes.map((quote) => {
                  const totals = calculateQuoteTotals(
                    quote.items,
                    quote.globalDiscountPercent,
                    quote.taxRate,
                  );
                  return (
                    <tr
                      key={quote.id}
                      className="hover:bg-[#F9FAFB] dark:hover:bg-[#1A2232]/50 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-[#111827] dark:text-[#D4AF37] whitespace-nowrap">
                        {quote.quoteCode}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#111827] dark:text-white">
                          {quote.clientCompany || quote.clientName}
                        </p>
                        <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] truncate max-w-[260px]">
                          {quote.title}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#4B5563] dark:text-[#CBD5E1] tabular-nums whitespace-nowrap">
                        <p>{formatDate(quote.issueDate, db.settings.timezone)}</p>
                        <p className="text-[#6B7280] dark:text-[#94A3B8]">
                          → {formatDate(quote.validUntil, db.settings.timezone)}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-[#4B5563] dark:text-[#CBD5E1] tabular-nums whitespace-nowrap">
                        {formatCurrency(totals.netHT, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-[#111827] dark:text-white tabular-nums whitespace-nowrap">
                        {formatCurrency(totals.totalTTC, currency)}
                      </td>
                      <td className="py-3 px-4">
                        <StatusLabel status={quote.status} />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setPreviewQuote(quote)}
                            title="Aperçu"
                            className="p-2 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              exportQuoteToPDF(quote, db.settings);
                              logActivity('EXPORT', 'Devis', quote.quoteCode, 'PDF téléchargé.');
                              pushToast('success', `${quote.quoteCode}.pdf téléchargé.`);
                            }}
                            title="Télécharger PDF"
                            className="p-2 rounded-lg text-[#9A7B16] dark:text-[#D4AF37] hover:bg-[#D4AF37]/15"
                          >
                            <FileDown className="h-4 w-4" />
                          </button>
                          {can('manage_invoices') && (
                            <button
                              type="button"
                              onClick={() => {
                                const res = convertQuoteToInvoice(quote.id);
                                if (!res.ok || !res.data) {
                                  pushToast('error', res.error || 'Conversion impossible.');
                                  return;
                                }
                                setSelectedInvoiceIdFromSearch(res.data.id);
                                setActiveRoute('invoices');
                              }}
                              title="Convertir en facture"
                              className="p-2 rounded-lg text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/15"
                            >
                              <Receipt className="h-4 w-4" />
                            </button>
                          )}
                          {can('manage_quotes') && (
                            <>
                              <button
                                type="button"
                                onClick={() => duplicateQuote(quote.id)}
                                title="Dupliquer"
                                className="p-2 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                              >
                                <Copy className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEdit(quote)}
                                title="Modifier"
                                className="p-2 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#D4AF37]/15"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                            </>
                          )}
                          {can('delete_quotes') && (
                            <button
                              type="button"
                              onClick={() => setDeletingQuote(quote)}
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
        open={Boolean(previewQuote)}
        onClose={() => setPreviewQuote(null)}
        title={previewQuote ? `Devis ${previewQuote.quoteCode}` : 'Aperçu du devis'}
        subtitle={previewQuote?.title}
        size="xl"
      >
        {previewQuote && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 no-print">
              {can('manage_quotes') ? (
                <select
                  value={previewQuote.status}
                  onChange={(e) => {
                    const nextStatus = e.target.value as QuoteStatus;
                    const res = updateQuote(previewQuote.id, { status: nextStatus });
                    if (res.ok && res.data) setPreviewQuote(res.data);
                  }}
                  className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs font-medium"
                >
                  {QUOTE_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              ) : (
                <StatusLabel status={previewQuote.status} />
              )}
              <div className="flex flex-wrap items-center gap-2">
                {can('manage_invoices') && (
                  <button
                    type="button"
                    onClick={() => {
                      const res = convertQuoteToInvoice(previewQuote.id);
                      if (!res.ok || !res.data) {
                        pushToast('error', res.error || 'Conversion impossible.');
                        return;
                      }
                      setPreviewQuote(null);
                      setSelectedInvoiceIdFromSearch(res.data.id);
                      setActiveRoute('invoices');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <Receipt className="h-3.5 w-3.5" />
                    Convertir en facture
                  </button>
                )}
                {can('manage_quotes') && (
                  <button
                    type="button"
                    onClick={() => openEdit(previewQuote)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium whitespace-nowrap shrink-0"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    Modifier
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    exportQuoteToPDF(previewQuote, db.settings);
                    logActivity('EXPORT', 'Devis', previewQuote.quoteCode, 'PDF téléchargé.');
                    pushToast('success', `${previewQuote.quoteCode}.pdf téléchargé.`);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] text-[#111827] text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  Exporter en PDF
                </button>
              </div>
            </div>

            <QuoteDocumentPreview quote={previewQuote} />
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deletingQuote)}
        onClose={() => setDeletingQuote(null)}
        onConfirm={() => {
          if (deletingQuote) deleteQuote(deletingQuote.id);
        }}
        title="Supprimer ce devis ?"
        description={
          deletingQuote
            ? `Le devis ${deletingQuote.quoteCode} (${deletingQuote.clientCompany || deletingQuote.clientName}) sera définitivement supprimé.`
            : ''
        }
      />
    </div>
  );
};
