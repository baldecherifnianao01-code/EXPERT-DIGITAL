import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  Briefcase,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileSpreadsheet,
  FolderKanban,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react';
import { useAppData } from '../../hooks/useAppData.tsx';
import {
  CLIENT_STATUSES,
  INDUSTRIES,
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PROJECT_STATUSES,
  type Client,
  type ClientStatus,
  type PaymentMethod,
  type PaymentStatus,
  type ProjectStatus,
} from '../../types/index.ts';
import {
  exportToCSV,
  exportToExcel,
  formatCurrency,
  formatDate,
  readImageFileAsDataUrl,
} from '../../utils/formatters.ts';
import { clientSchema, extractZodErrors, paymentSchema, projectSchema } from '../../utils/validation.ts';
import { ConfirmModal, Modal } from '../ui/Modal.tsx';
import { SafeImage } from '../ui/SafeImage.tsx';
import { StatusLabel } from '../ui/StatusLabel.tsx';

type ClientFormState = {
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
  packId: string;
  contractStartDate: string;
  contractEndDate: string;
  contractAmount: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  status: ClientStatus;
  notes: string;
};

const EMPTY_CLIENT_FORM: ClientFormState = {
  logoUrl: '',
  firstName: '',
  lastName: '',
  companyName: '',
  industry: INDUSTRIES[0],
  phone: '',
  email: '',
  address: '',
  city: 'Casablanca',
  country: 'Maroc',
  packId: '',
  contractStartDate: new Date().toISOString().slice(0, 10),
  contractEndDate: '',
  contractAmount: '0',
  paymentMethod: 'Virement bancaire',
  paymentStatus: 'En attente',
  status: 'Prospect',
  notes: '',
};

type SortKey = 'companyName' | 'contractAmount' | 'contractStartDate' | 'status';

export const ClientsPage: React.FC = () => {
  const {
    db,
    can,
    addClient,
    updateClient,
    deleteClient,
    addProject,
    updateProject,
    deleteProject,
    addPayment,
    deletePayment,
    pendingPackForNewClient,
    setPendingPackForNewClient,
    selectedClientIdFromSearch,
    setSelectedClientIdFromSearch,
    logActivity,
    pushToast,
  } = useAppData();

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ClientFormState>(EMPTY_CLIENT_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [search, setSearch] = useState('');
  const [packFilter, setPackFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('contractStartDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [viewingClientId, setViewingClientId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'overview' | 'projects' | 'payments'>('overview');
  const [deletingClient, setDeletingClient] = useState<Client | null>(null);

  // Nested Project form inside Client detail modal
  const [newProjectTitle, setNewProjectTitle] = useState('');
  const [newProjectAssignee, setNewProjectAssignee] = useState('');
  const [newProjectDue, setNewProjectDue] = useState('');
  const [newProjectBudget, setNewProjectBudget] = useState('');
  const [newProjectStatus, setNewProjectStatus] = useState<ProjectStatus>('En attente');

  // Nested Payment form inside Client detail modal
  const [newPaymentAmount, setNewPaymentAmount] = useState('');
  const [newPaymentDate, setNewPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [newPaymentMethod, setNewPaymentMethod] = useState<PaymentMethod>('Virement bancaire');
  const [newPaymentStatus, setNewPaymentStatus] = useState<PaymentStatus>('Payé');
  const [newPaymentNotes, setNewPaymentNotes] = useState('');

  useEffect(() => {
    if (pendingPackForNewClient) {
      const selectedPack = db.packs.find((p) => p.id === pendingPackForNewClient);
      setEditingId(null);
      setForm({
        ...EMPTY_CLIENT_FORM,
        packId: pendingPackForNewClient,
        contractAmount: selectedPack?.price ? String(selectedPack.price) : '0',
      });
      setFormOpen(true);
      setPendingPackForNewClient(null);
    }
  }, [pendingPackForNewClient, db.packs, setPendingPackForNewClient]);

  useEffect(() => {
    if (selectedClientIdFromSearch) {
      setViewingClientId(selectedClientIdFromSearch);
      setDetailTab('overview');
      setSelectedClientIdFromSearch(null);
    }
  }, [selectedClientIdFromSearch, setSelectedClientIdFromSearch]);

  const viewingClient = useMemo(
    () => db.clients.find((c) => c.id === viewingClientId) || null,
    [db.clients, viewingClientId],
  );

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = db.clients.filter((c) => {
      if (packFilter !== 'ALL' && (c.packId || 'NONE') !== packFilter) return false;
      if (statusFilter !== 'ALL' && c.status !== statusFilter) return false;
      if (periodStart && c.contractStartDate < periodStart) return false;
      if (periodEnd && c.contractStartDate > periodEnd) return false;
      if (q) {
        const hay = `${c.firstName} ${c.lastName} ${c.companyName} ${c.phone} ${c.email} ${c.clientCode} ${c.city}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortKey === 'contractAmount') {
        return sortDir === 'asc'
          ? a.contractAmount - b.contractAmount
          : b.contractAmount - a.contractAmount;
      }
      const cmp = String(a[sortKey]).localeCompare(String(b[sortKey]), 'fr', {
        sensitivity: 'base',
      });
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [db.clients, search, packFilter, statusFilter, periodStart, periodEnd, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredClients.length / pageSize));
  const paginatedClients = filteredClients.slice((page - 1) * pageSize, page * pageSize);

  const getPackLabel = (packId: string | null) => {
    if (!packId) return 'Non attribué';
    const p = db.packs.find((pk) => pk.id === packId);
    return p ? `${p.code} · ${p.subtitle}` : 'Non attribué';
  };

  const resetForm = () => {
    setForm(EMPTY_CLIENT_FORM);
    setEditingId(null);
    setErrors({});
  };

  const openEdit = (client: Client) => {
    setEditingId(client.id);
    setForm({
      logoUrl: client.logoUrl,
      firstName: client.firstName,
      lastName: client.lastName,
      companyName: client.companyName,
      industry: client.industry,
      phone: client.phone,
      email: client.email,
      address: client.address,
      city: client.city,
      country: client.country,
      packId: client.packId || '',
      contractStartDate: client.contractStartDate,
      contractEndDate: client.contractEndDate,
      contractAmount: String(client.contractAmount ?? 0),
      paymentMethod: client.paymentMethod,
      paymentStatus: client.paymentStatus,
      status: client.status,
      notes: client.notes,
    });
    setErrors({});
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      setForm((prev) => ({ ...prev, logoUrl: dataUrl }));
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Erreur d’import du logo.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = clientSchema.safeParse({
      ...form,
      packId: form.packId || null,
      contractAmount: Number(form.contractAmount || 0),
    });
    if (!parsed.success) {
      setErrors(extractZodErrors(parsed.error));
      pushToast('error', 'Veuillez vérifier les champs obligatoires du formulaire client.');
      return;
    }

    const res = editingId ? updateClient(editingId, parsed.data) : addClient(parsed.data);
    if (!res.ok) {
      setErrors({ email: res.error || 'Erreur de validation.' });
      pushToast('error', res.error || 'Action impossible.');
      return;
    }
    resetForm();
    setFormOpen(false);
  };

  const handleExportCSV = () => {
    const headers = [
      'ID Client',
      'Nom complet',
      'Entreprise',
      'Secteur',
      'Téléphone',
      'E-mail',
      'Ville',
      'Pack',
      `Montant (${db.settings.currency})`,
      'Paiement',
      'Statut',
      'Début contrat',
    ];
    const rows = filteredClients.map((c) => [
      c.clientCode,
      `${c.firstName} ${c.lastName}`,
      c.companyName,
      c.industry,
      c.phone,
      c.email,
      c.city,
      getPackLabel(c.packId),
      c.contractAmount,
      c.paymentStatus,
      c.status,
      c.contractStartDate,
    ]);
    exportToCSV('expert-digital-clients.csv', headers, rows);
    logActivity('EXPORT', 'Client', 'Export CSV', `${filteredClients.length} client(s) exporté(s).`);
    pushToast('success', 'Export CSV téléchargé.');
  };

  const handleExportExcel = () => {
    const headers = [
      'ID Client',
      'Nom complet',
      'Entreprise',
      'Secteur',
      'Téléphone',
      'E-mail',
      'Ville',
      'Pack',
      `Montant (${db.settings.currency})`,
      'Paiement',
      'Statut',
      'Début contrat',
    ];
    const rows = filteredClients.map((c) => [
      c.clientCode,
      `${c.firstName} ${c.lastName}`,
      c.companyName,
      c.industry,
      c.phone,
      c.email,
      c.city,
      getPackLabel(c.packId),
      c.contractAmount,
      c.paymentStatus,
      c.status,
      c.contractStartDate,
    ]);
    exportToExcel('expert-digital-clients.xlsx', 'Clients', headers, rows);
    logActivity('EXPORT', 'Client', 'Export Excel', `${filteredClients.length} client(s) exporté(s).`);
    pushToast('success', 'Export Excel téléchargé.');
  };

  const handleAddLinkedProject = (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewingClient) return;
    const parsed = projectSchema.safeParse({
      title: newProjectTitle,
      clientId: viewingClient.id,
      packId: viewingClient.packId,
      assignedEmployeeId: newProjectAssignee || null,
      status: newProjectStatus,
      startDate: new Date().toISOString().slice(0, 10),
      dueDate: newProjectDue,
      budget: Number(newProjectBudget || viewingClient.contractAmount || 0),
      description: '',
    });
    if (!parsed.success) {
      pushToast('error', Object.values(extractZodErrors(parsed.error))[0] || 'Projet invalide.');
      return;
    }
    const res = addProject(parsed.data);
    if (res.ok) {
      setNewProjectTitle('');
      setNewProjectDue('');
      setNewProjectBudget('');
      setNewProjectAssignee('');
    }
  };

  const handleAddLinkedPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewingClient) return;
    const parsed = paymentSchema.safeParse({
      clientId: viewingClient.id,
      packId: viewingClient.packId,
      amount: Number(newPaymentAmount || 0),
      paymentDate: newPaymentDate,
      paymentMethod: newPaymentMethod,
      status: newPaymentStatus,
      notes: newPaymentNotes,
    });
    if (!parsed.success) {
      pushToast('error', Object.values(extractZodErrors(parsed.error))[0] || 'Paiement invalide.');
      return;
    }
    const res = addPayment(parsed.data);
    if (res.ok) {
      setNewPaymentAmount('');
      setNewPaymentNotes('');
    }
  };

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const clientProjects = viewingClient
    ? db.projects.filter((p) => p.clientId === viewingClient.id)
    : [];
  const clientPayments = viewingClient
    ? db.payments.filter((p) => p.clientId === viewingClient.id)
    : [];
  const clientPaidTotal = clientPayments
    .filter((p) => p.status === 'Payé')
    .reduce((sum, p) => sum + p.amount, 0);

  const inputClass =
    'w-full h-10 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white focus:border-[#D4AF37] focus:bg-white dark:focus:bg-[#111827] outline-none transition-colors';
  const labelClass = 'block text-xs font-medium text-[#374151] dark:text-[#CBD5E1] mb-1.5';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#111827] dark:text-white tracking-tight">
            Clients
          </h1>
          <p className="mt-1 text-sm text-[#6B7280] dark:text-[#94A3B8]">
            CRM commercial · {db.clients.length} client(s) · {db.clients.filter((c) => c.status === 'Actif').length} actif(s)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={filteredClients.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs font-medium text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={filteredClients.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs font-medium text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Excel
          </button>
          {can('manage_clients') && (
            <button
              type="button"
              onClick={() => {
                if (formOpen && !editingId) setFormOpen(false);
                else {
                  resetForm();
                  setFormOpen(true);
                }
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#111827] text-white hover:bg-[#1F2937] dark:bg-[#D4AF37] dark:text-[#111827] text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              Ajouter un client
            </button>
          )}
        </div>
      </div>

      {/* Add / Edit Client Form */}
      {formOpen && can('manage_clients') && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-[#E5E7EB] dark:border-[#243044] pb-3">
            <h2 className="text-base font-semibold text-[#111827] dark:text-white">
              {editingId ? 'Modifier la fiche client' : 'Nouveau client'}
            </h2>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setFormOpen(false);
              }}
              className="text-xs font-medium text-[#6B7280] hover:text-[#111827] dark:hover:text-white"
            >
              Fermer le formulaire
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <SafeImage
              src={form.logoUrl}
              alt={form.companyName || 'Logo client'}
              fallbackText={form.companyName || `${form.firstName} ${form.lastName}` || 'CL'}
              className="h-16 w-16 rounded-xl shrink-0"
            />
            <div className="space-y-1">
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] cursor-pointer transition-colors">
                <Upload className="h-3.5 w-3.5" />
                Importer logo ou photo
                <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
              </label>
              <p className="text-[11px] text-[#6B7280] dark:text-[#94A3B8]">JPG, PNG ou WebP · max 1,5 Mo</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className={labelClass}>Prénom *</label>
              <input
                type="text"
                value={form.firstName}
                onChange={(e) => setForm((f) => ({ ...f, firstName: e.target.value }))}
                className={inputClass}
              />
              {errors.firstName && <p className="mt-1 text-xs text-red-600">{errors.firstName}</p>}
            </div>

            <div>
              <label className={labelClass}>Nom *</label>
              <input
                type="text"
                value={form.lastName}
                onChange={(e) => setForm((f) => ({ ...f, lastName: e.target.value }))}
                className={inputClass}
              />
              {errors.lastName && <p className="mt-1 text-xs text-red-600">{errors.lastName}</p>}
            </div>

            <div>
              <label className={labelClass}>Nom de l’entreprise *</label>
              <input
                type="text"
                value={form.companyName}
                onChange={(e) => setForm((f) => ({ ...f, companyName: e.target.value }))}
                className={inputClass}
              />
              {errors.companyName && <p className="mt-1 text-xs text-red-600">{errors.companyName}</p>}
            </div>

            <div>
              <label className={labelClass}>Secteur d’activité</label>
              <select
                value={form.industry}
                onChange={(e) => setForm((f) => ({ ...f, industry: e.target.value }))}
                className={inputClass}
              >
                {INDUSTRIES.map((ind) => (
                  <option key={ind} value={ind}>
                    {ind}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Téléphone *</label>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                className={inputClass}
              />
              {errors.phone && <p className="mt-1 text-xs text-red-600">{errors.phone}</p>}
            </div>

            <div>
              <label className={labelClass}>Adresse e-mail *</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                className={inputClass}
              />
              {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email}</p>}
            </div>

            <div>
              <label className={labelClass}>Adresse</label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Ville *</label>
              <input
                type="text"
                value={form.city}
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Pays *</label>
              <input
                type="text"
                value={form.country}
                onChange={(e) => setForm((f) => ({ ...f, country: e.target.value }))}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Pack souscrit</label>
              <select
                value={form.packId}
                onChange={(e) => {
                  const id = e.target.value;
                  const pk = db.packs.find((p) => p.id === id);
                  setForm((f) => ({
                    ...f,
                    packId: id,
                    contractAmount:
                      f.contractAmount === '0' && pk?.price
                        ? String(pk.price)
                        : f.contractAmount,
                  }));
                }}
                className={inputClass}
              >
                <option value="">— Sélectionner un pack —</option>
                {db.packs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} · {p.subtitle}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Début de collaboration *</label>
              <input
                type="date"
                value={form.contractStartDate}
                onChange={(e) => setForm((f) => ({ ...f, contractStartDate: e.target.value }))}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Fin du contrat</label>
              <input
                type="date"
                value={form.contractEndDate}
                onChange={(e) => setForm((f) => ({ ...f, contractEndDate: e.target.value }))}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Montant du contrat ({db.settings.currency})</label>
              <input
                type="number"
                min="0"
                step="100"
                value={form.contractAmount}
                onChange={(e) => setForm((f) => ({ ...f, contractAmount: e.target.value }))}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label className={labelClass}>Mode de paiement</label>
              <select
                value={form.paymentMethod}
                onChange={(e) =>
                  setForm((f) => ({ ...f, paymentMethod: e.target.value as PaymentMethod }))
                }
                className={inputClass}
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Statut du paiement</label>
              <select
                value={form.paymentStatus}
                onChange={(e) =>
                  setForm((f) => ({ ...f, paymentStatus: e.target.value as PaymentStatus }))
                }
                className={inputClass}
              >
                {PAYMENT_STATUSES.map((ps) => (
                  <option key={ps} value={ps}>
                    {ps}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Statut du client</label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm((f) => ({ ...f, status: e.target.value as ClientStatus }))
                }
                className={inputClass}
              >
                {CLIENT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2 lg:col-span-2">
              <label className={labelClass}>Description ou notes</label>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                className="w-full p-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white focus:border-[#D4AF37] outline-none"
                placeholder="Objectifs du client, périmètre validé, interlocuteurs..."
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-[#E5E7EB] dark:border-[#243044]">
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-sm font-medium text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
            >
              <RotateCcw className="h-4 w-4" />
              Réinitialiser
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-sm font-semibold"
            >
              <Save className="h-4 w-4" />
              {editingId ? 'Mettre à jour' : 'Enregistrer'}
            </button>
          </div>
        </form>
      )}

      {/* Table Container */}
      <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] overflow-hidden">
        <div className="p-4 border-b border-[#E5E7EB] dark:border-[#243044] flex flex-col xl:flex-row gap-3 xl:items-center justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search className="h-4 w-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Rechercher par nom, téléphone ou entreprise..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white outline-none focus:border-[#D4AF37]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={packFilter}
              onChange={(e) => {
                setPackFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs font-medium text-[#111827] dark:text-white outline-none"
            >
              <option value="ALL">Tous les packs</option>
              {db.packs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code} · {p.subtitle}
                </option>
              ))}
              <option value="NONE">Sans pack</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs font-medium text-[#111827] dark:text-white outline-none"
            >
              <option value="ALL">Tous les statuts</option>
              {CLIENT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={periodStart}
              onChange={(e) => setPeriodStart(e.target.value)}
              title="Date de début minimum"
              className="h-9 px-2.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white outline-none"
            />
            <input
              type="date"
              value={periodEnd}
              onChange={(e) => setPeriodEnd(e.target.value)}
              title="Date de début maximum"
              className="h-9 px-2.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white outline-none"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[960px]">
            <thead>
              <tr className="border-b border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/60 text-[11.5px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                <th className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('companyName')}
                    className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                  >
                    Client / Entreprise <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-4">Contact</th>
                <th className="py-3 px-4">Pack souscrit</th>
                <th className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => toggleSort('contractAmount')}
                    className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                  >
                    Contrat <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('contractStartDate')}
                    className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                  >
                    Inscription <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('status')}
                    className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                  >
                    Statut <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937] text-sm">
              {paginatedClients.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 px-4 text-center">
                    <Briefcase className="h-8 w-8 mx-auto text-[#9CA3AF] mb-2" />
                    <p className="text-sm font-medium text-[#111827] dark:text-white">
                      Aucun client enregistré
                    </p>
                    <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                      Ajoutez votre premier client ou modifiez vos filtres pour afficher les résultats.
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedClients.map((client) => (
                  <tr
                    key={client.id}
                    className="hover:bg-[#F9FAFB] dark:hover:bg-[#1A2232]/50 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <SafeImage
                          src={client.logoUrl}
                          alt={client.companyName}
                          fallbackText={client.companyName}
                          className="h-9 w-9 rounded-lg shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-semibold text-[#111827] dark:text-white truncate">
                            {client.companyName}
                          </p>
                          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] truncate">
                            <span className="font-mono">{client.clientCode}</span> · {client.firstName}{' '}
                            {client.lastName}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <p className="text-xs text-[#111827] dark:text-white tabular-nums">
                        {client.phone}
                      </p>
                      <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] truncate max-w-[180px]">
                        {client.email}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#374151] dark:text-[#CBD5E1] max-w-[200px] truncate">
                      {getPackLabel(client.packId)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <p className="font-mono font-semibold text-[#111827] dark:text-white tabular-nums">
                        {formatCurrency(client.contractAmount, db.settings.currency)}
                      </p>
                      <p className="text-[11px] text-[#6B7280] dark:text-[#94A3B8]">
                        {client.paymentStatus}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#4B5563] dark:text-[#CBD5E1] tabular-nums whitespace-nowrap">
                      {formatDate(client.contractStartDate, db.settings.timezone)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusLabel status={client.status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setViewingClientId(client.id);
                            setDetailTab('overview');
                          }}
                          title="Consulter la fiche détaillée"
                          className="p-2 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] hover:text-[#111827] dark:hover:text-white transition-colors"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        {can('manage_clients') && (
                          <button
                            type="button"
                            onClick={() => openEdit(client)}
                            title="Modifier"
                            className="p-2 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#D4AF37]/15 hover:text-[#9A7B16] dark:hover:text-[#D4AF37] transition-colors"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        )}
                        {can('delete_clients') && (
                          <button
                            type="button"
                            onClick={() => setDeletingClient(client)}
                            title="Supprimer"
                            className="p-2 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-red-50 dark:hover:bg-red-500/15 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                          >
                            <Trash2 className="h-4 w-4" />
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

        {filteredClients.length > 0 && (
          <div className="px-4 py-3 border-t border-[#E5E7EB] dark:border-[#243044] flex items-center justify-between text-xs text-[#6B7280] dark:text-[#94A3B8]">
            <span className="tabular-nums">
              {filteredClients.length} client(s) · Page {page} / {totalPages}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Rich Client Detail Modal (Overview + Projects CRUD + Payments CRUD) */}
      <Modal
        open={Boolean(viewingClient)}
        onClose={() => setViewingClientId(null)}
        title={viewingClient?.companyName || 'Fiche client'}
        subtitle={
          viewingClient
            ? `${viewingClient.clientCode} · ${viewingClient.firstName} ${viewingClient.lastName} · ${viewingClient.city}`
            : undefined
        }
        size="xl"
      >
        {viewingClient && (
          <div className="space-y-5">
            {/* Tabs */}
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F3F4F6] dark:bg-[#1A2232] w-fit">
              {(
                [
                  { id: 'overview', label: 'Fiche & Contrat', icon: Briefcase },
                  { id: 'projects', label: `Projets (${clientProjects.length})`, icon: FolderKanban },
                  { id: 'payments', label: `Paiements (${clientPayments.length})`, icon: Wallet },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDetailTab(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      detailTab === tab.id
                        ? 'bg-white dark:bg-[#111827] text-[#111827] dark:text-[#D4AF37] shadow-sm'
                        : 'text-[#4B5563] dark:text-[#CBD5E1] hover:text-[#111827] dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {detailTab === 'overview' && (
              <div className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232]">
                    <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Montant contrat</p>
                    <p className="mt-1 text-lg font-mono font-bold text-[#111827] dark:text-white tabular-nums">
                      {formatCurrency(viewingClient.contractAmount, db.settings.currency)}
                    </p>
                  </div>
                  <div className="p-4 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232]">
                    <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Total encaissé</p>
                    <p className="mt-1 text-lg font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {formatCurrency(clientPaidTotal, db.settings.currency)}
                    </p>
                  </div>
                  <div className="p-4 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232]">
                    <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Reste à percevoir</p>
                    <p className="mt-1 text-lg font-mono font-bold text-[#9A7B16] dark:text-[#D4AF37] tabular-nums">
                      {formatCurrency(
                        Math.max(0, viewingClient.contractAmount - clientPaidTotal),
                        db.settings.currency,
                      )}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-sm pt-2">
                  <div>
                    <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Pack souscrit</p>
                    <p className="font-medium text-[#111827] dark:text-white">
                      {getPackLabel(viewingClient.packId)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Secteur</p>
                    <p className="font-medium text-[#111827] dark:text-white">{viewingClient.industry}</p>
                  </div>
                  <div>
                    <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Statut client</p>
                    <div className="mt-0.5">
                      <StatusLabel status={viewingClient.status} />
                    </div>
                  </div>
                  <div>
                    <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">E-mail</p>
                    <p className="font-medium text-[#111827] dark:text-white">{viewingClient.email}</p>
                  </div>
                  <div>
                    <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Téléphone</p>
                    <p className="font-medium text-[#111827] dark:text-white tabular-nums">
                      {viewingClient.phone}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Période contrat</p>
                    <p className="font-medium text-[#111827] dark:text-white tabular-nums">
                      {formatDate(viewingClient.contractStartDate, db.settings.timezone)} →{' '}
                      {formatDate(viewingClient.contractEndDate, db.settings.timezone)}
                    </p>
                  </div>
                </div>

                {viewingClient.notes && (
                  <div className="pt-4 border-t border-[#E5E7EB] dark:border-[#243044]">
                    <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] mb-1">Notes</p>
                    <p className="text-sm text-[#374151] dark:text-[#CBD5E1]">{viewingClient.notes}</p>
                  </div>
                )}
              </div>
            )}

            {detailTab === 'projects' && (
              <div className="space-y-4">
                {can('manage_projects') && (
                  <form
                    onSubmit={handleAddLinkedProject}
                    className="grid grid-cols-1 md:grid-cols-5 gap-2.5 p-4 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232]"
                  >
                    <input
                      type="text"
                      value={newProjectTitle}
                      onChange={(e) => setNewProjectTitle(e.target.value)}
                      placeholder="Nom du projet..."
                      className="md:col-span-2 h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs outline-none focus:border-[#D4AF37]"
                      required
                    />
                    <select
                      value={newProjectAssignee}
                      onChange={(e) => setNewProjectAssignee(e.target.value)}
                      className="h-9 px-2.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs"
                    >
                      <option value="">Responsable...</option>
                      {db.employees.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.firstName} {e.lastName}
                        </option>
                      ))}
                    </select>
                    <select
                      value={newProjectStatus}
                      onChange={(e) => setNewProjectStatus(e.target.value as ProjectStatus)}
                      className="h-9 px-2.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs"
                    >
                      {PROJECT_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="h-9 px-3 rounded-lg bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] text-xs font-semibold hover:opacity-90"
                    >
                      + Ajouter projet
                    </button>
                  </form>
                )}

                <div className="divide-y divide-[#E5E7EB] dark:divide-[#243044] border border-[#E5E7EB] dark:border-[#243044] rounded-lg">
                  {clientProjects.length === 0 ? (
                    <p className="p-6 text-center text-xs text-[#6B7280] dark:text-[#94A3B8]">
                      Aucun projet lié à ce client pour le moment.
                    </p>
                  ) : (
                    clientProjects.map((prj) => {
                      const assignee = db.employees.find((e) => e.id === prj.assignedEmployeeId);
                      return (
                        <div
                          key={prj.id}
                          className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div>
                            <p className="text-sm font-medium text-[#111827] dark:text-white">
                              {prj.title}
                            </p>
                            <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] mt-0.5">
                              {prj.projectCode} ·{' '}
                              {assignee ? `${assignee.firstName} ${assignee.lastName}` : 'Non assigné'}{' '}
                              · {formatCurrency(prj.budget, db.settings.currency)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <select
                              value={prj.status}
                              disabled={!can('manage_projects')}
                              onChange={(e) =>
                                updateProject(prj.id, { status: e.target.value as ProjectStatus })
                              }
                              className="h-8 px-2 rounded-md border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs font-medium"
                            >
                              {PROJECT_STATUSES.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>
                            {can('manage_projects') && (
                              <button
                                type="button"
                                onClick={() => deleteProject(prj.id)}
                                className="p-1.5 text-[#6B7280] hover:text-red-600"
                                title="Supprimer le projet"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {detailTab === 'payments' && (
              <div className="space-y-4">
                {can('manage_payments') && (
                  <form
                    onSubmit={handleAddLinkedPayment}
                    className="grid grid-cols-1 md:grid-cols-5 gap-2.5 p-4 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232]"
                  >
                    <input
                      type="number"
                      min="1"
                      step="10"
                      value={newPaymentAmount}
                      onChange={(e) => setNewPaymentAmount(e.target.value)}
                      placeholder={`Montant (${db.settings.currency})`}
                      className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs font-mono"
                      required
                    />
                    <input
                      type="date"
                      value={newPaymentDate}
                      onChange={(e) => setNewPaymentDate(e.target.value)}
                      className="h-9 px-2.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs"
                    />
                    <select
                      value={newPaymentMethod}
                      onChange={(e) => setNewPaymentMethod(e.target.value as PaymentMethod)}
                      className="h-9 px-2.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs"
                    >
                      {PAYMENT_METHODS.map((pm) => (
                        <option key={pm} value={pm}>
                          {pm}
                        </option>
                      ))}
                    </select>
                    <select
                      value={newPaymentStatus}
                      onChange={(e) => setNewPaymentStatus(e.target.value as PaymentStatus)}
                      className="h-9 px-2.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs"
                    >
                      {PAYMENT_STATUSES.map((ps) => (
                        <option key={ps} value={ps}>
                          {ps}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="h-9 px-3 rounded-lg bg-[#D4AF37] text-[#111827] text-xs font-semibold hover:bg-[#B89422]"
                    >
                      + Enregistrer
                    </button>
                  </form>
                )}

                <div className="divide-y divide-[#E5E7EB] dark:divide-[#243044] border border-[#E5E7EB] dark:border-[#243044] rounded-lg">
                  {clientPayments.length === 0 ? (
                    <p className="p-6 text-center text-xs text-[#6B7280] dark:text-[#94A3B8]">
                      Aucun paiement enregistré pour ce client.
                    </p>
                  ) : (
                    clientPayments.map((pay) => (
                      <div
                        key={pay.id}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div>
                          <p className="text-sm font-mono font-semibold text-[#111827] dark:text-white tabular-nums">
                            {formatCurrency(pay.amount, db.settings.currency)}{' '}
                            <span className="font-sans text-xs font-normal text-[#6B7280] dark:text-[#94A3B8]">
                              · {pay.reference} · {pay.paymentMethod}
                            </span>
                          </p>
                          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] mt-0.5 tabular-nums">
                            {formatDate(pay.paymentDate, db.settings.timezone)}
                            {pay.notes ? ` · ${pay.notes}` : ''}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <StatusLabel status={pay.status} />
                          {can('manage_payments') && (
                            <button
                              type="button"
                              onClick={() => deletePayment(pay.id)}
                              className="p-1.5 text-[#6B7280] hover:text-red-600"
                              title="Supprimer le paiement"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmModal
        open={Boolean(deletingClient)}
        onClose={() => setDeletingClient(null)}
        onConfirm={() => {
          if (deletingClient) deleteClient(deletingClient.id);
        }}
        title="Supprimer ce client ?"
        description={
          deletingClient
            ? `La fiche « ${deletingClient.companyName} » ainsi que ses projets et paiements associés seront définitivement supprimés.`
            : ''
        }
      />
    </div>
  );
};
