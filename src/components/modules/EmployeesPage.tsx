import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import { useAppData } from '../../hooks/useAppData.tsx';
import {
  CONTRACT_TYPES,
  DEPARTMENTS,
  EMPLOYEE_STATUSES,
  type ContractType,
  type Employee,
  type EmployeeStatus,
  type Gender,
} from '../../types/index.ts';
import {
  formatCurrency,
  formatDate,
  readImageFileAsDataUrl,
} from '../../utils/formatters.ts';
import { employeeSchema, extractZodErrors } from '../../utils/validation.ts';
import { ConfirmModal, Modal } from '../ui/Modal.tsx';
import { SafeImage } from '../ui/SafeImage.tsx';
import { StatusLabel } from '../ui/StatusLabel.tsx';

type EmployeeFormState = {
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
  monthlySalary: string;
  status: EmployeeStatus;
  notes: string;
};

const EMPTY_FORM: EmployeeFormState = {
  avatarUrl: '',
  firstName: '',
  lastName: '',
  gender: 'Homme',
  birthDate: '',
  address: '',
  phone: '',
  email: '',
  position: '',
  department: DEPARTMENTS[0],
  hireDate: new Date().toISOString().slice(0, 10),
  contractType: 'CDI',
  monthlySalary: '0',
  status: 'Actif',
  notes: '',
};

type SortKey = 'fullName' | 'position' | 'department' | 'hireDate' | 'status';

export const EmployeesPage: React.FC = () => {
  const {
    db,
    can,
    addEmployee,
    updateEmployee,
    deleteEmployee,
    selectedEmployeeIdFromSearch,
    setSelectedEmployeeIdFromSearch,
    pushToast,
  } = useAppData();

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<EmployeeFormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('hireDate');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const [viewingEmployee, setViewingEmployee] = useState<Employee | null>(null);
  const [deletingEmployee, setDeletingEmployee] = useState<Employee | null>(null);

  useEffect(() => {
    if (selectedEmployeeIdFromSearch) {
      const found = db.employees.find((e) => e.id === selectedEmployeeIdFromSearch);
      if (found) setViewingEmployee(found);
      setSelectedEmployeeIdFromSearch(null);
    }
  }, [selectedEmployeeIdFromSearch, db.employees, setSelectedEmployeeIdFromSearch]);

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = db.employees.filter((e) => {
      if (deptFilter !== 'ALL' && e.department !== deptFilter) return false;
      if (statusFilter !== 'ALL' && e.status !== statusFilter) return false;
      if (q) {
        const hay = `${e.firstName} ${e.lastName} ${e.email} ${e.phone} ${e.position} ${e.department} ${e.employeeCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const valA = sortKey === 'fullName' ? `${a.firstName} ${a.lastName}` : a[sortKey];
      const valB = sortKey === 'fullName' ? `${b.firstName} ${b.lastName}` : b[sortKey];
      const cmp = String(valA).localeCompare(String(valB), 'fr', { sensitivity: 'base' });
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [db.employees, deptFilter, statusFilter, search, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredEmployees.length / pageSize));
  const paginatedEmployees = filteredEmployees.slice((page - 1) * pageSize, page * pageSize);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setErrors({});
  };

  const openEdit = (emp: Employee) => {
    setEditingId(emp.id);
    setForm({
      avatarUrl: emp.avatarUrl,
      firstName: emp.firstName,
      lastName: emp.lastName,
      gender: emp.gender,
      birthDate: emp.birthDate,
      address: emp.address,
      phone: emp.phone,
      email: emp.email,
      position: emp.position,
      department: emp.department,
      hireDate: emp.hireDate,
      contractType: emp.contractType,
      monthlySalary: String(emp.monthlySalary ?? 0),
      status: emp.status,
      notes: emp.notes,
    });
    setErrors({});
    setFormOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      setForm((prev) => ({ ...prev, avatarUrl: dataUrl }));
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Erreur d’import d’image.');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = employeeSchema.safeParse({
      ...form,
      monthlySalary: Number(form.monthlySalary || 0),
    });
    if (!parsed.success) {
      setErrors(extractZodErrors(parsed.error));
      pushToast('error', 'Veuillez corriger les champs signalés dans le formulaire.');
      return;
    }

    const res = editingId
      ? updateEmployee(editingId, parsed.data)
      : addEmployee(parsed.data);

    if (!res.ok) {
      setErrors({ email: res.error || 'Erreur de validation.' });
      pushToast('error', res.error || 'Action impossible.');
      return;
    }

    resetForm();
    setFormOpen(false);
  };

  const inputClass =
    'w-full h-10 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white focus:border-[#D4AF37] focus:bg-white dark:focus:bg-[#111827] outline-none transition-colors';
  const labelClass = 'block text-xs font-medium text-[#374151] dark:text-[#CBD5E1] mb-1.5';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#111827] dark:text-white tracking-tight">
            Personnels Expert Digital
          </h1>
          <p className="mt-1 text-sm text-[#6B7280] dark:text-[#94A3B8]">
            {db.employees.length} collaborateur(s) enregistré(s) · {db.employees.filter((e) => e.status === 'Actif').length} actif(s)
          </p>
        </div>
        {can('manage_employees') && (
          <button
            type="button"
            onClick={() => {
              if (formOpen && !editingId) {
                setFormOpen(false);
              } else {
                resetForm();
                setFormOpen(true);
              }
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#111827] text-white hover:bg-[#1F2937] dark:bg-[#D4AF37] dark:text-[#111827] text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Ajouter un personnel
          </button>
        )}
      </div>

      {/* Collapsible Add / Edit Form */}
      {formOpen && can('manage_employees') && (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-[#E5E7EB] dark:border-[#243044] pb-3">
            <h2 className="text-base font-semibold text-[#111827] dark:text-white">
              {editingId ? 'Modifier le profil du collaborateur' : 'Nouveau collaborateur'}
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

          {/* Photo upload row */}
          <div className="flex flex-wrap items-center gap-4">
            <SafeImage
              src={form.avatarUrl}
              alt={`${form.firstName} ${form.lastName}`.trim() || 'Photo de profil'}
              fallbackText={`${form.firstName} ${form.lastName}`.trim() || 'ED'}
              className="h-16 w-16 rounded-xl shrink-0"
            />
            <div className="space-y-1">
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] cursor-pointer transition-colors">
                <Upload className="h-3.5 w-3.5" />
                Importer une photo
                <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
              </label>
              <p className="text-[11px] text-[#6B7280] dark:text-[#94A3B8]">
                JPG, PNG ou WebP · max 1,5 Mo
              </p>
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
                placeholder="Ex. Salma"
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
                placeholder="Ex. Bennani"
              />
              {errors.lastName && <p className="mt-1 text-xs text-red-600">{errors.lastName}</p>}
            </div>

            <div>
              <label className={labelClass}>Sexe</label>
              <select
                value={form.gender}
                onChange={(e) => setForm((f) => ({ ...f, gender: e.target.value as Gender }))}
                className={inputClass}
              >
                <option value="Homme">Homme</option>
                <option value="Femme">Femme</option>
                <option value="Autre">Autre</option>
              </select>
            </div>

            <div>
              <label className={labelClass}>Date de naissance</label>
              <input
                type="date"
                value={form.birthDate}
                onChange={(e) => setForm((f) => ({ ...f, birthDate: e.target.value }))}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Téléphone *</label>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                className={inputClass}
                placeholder="+212 6 00 00 00 00"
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
                placeholder="collaborateur@expertdigital.ma"
              />
              {errors.email && <p className="mt-1 text-xs text-red-600">{errors.email}</p>}
            </div>

            <div className="md:col-span-2 lg:col-span-1">
              <label className={labelClass}>Adresse</label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                className={inputClass}
                placeholder="Quartier, ville"
              />
            </div>

            <div>
              <label className={labelClass}>Poste occupé *</label>
              <input
                type="text"
                value={form.position}
                onChange={(e) => setForm((f) => ({ ...f, position: e.target.value }))}
                className={inputClass}
                placeholder="Ex. Consultant SEO"
              />
              {errors.position && <p className="mt-1 text-xs text-red-600">{errors.position}</p>}
            </div>

            <div>
              <label className={labelClass}>Département *</label>
              <select
                value={form.department}
                onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}
                className={inputClass}
              >
                {DEPARTMENTS.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Date de recrutement *</label>
              <input
                type="date"
                value={form.hireDate}
                onChange={(e) => setForm((f) => ({ ...f, hireDate: e.target.value }))}
                className={inputClass}
              />
              {errors.hireDate && <p className="mt-1 text-xs text-red-600">{errors.hireDate}</p>}
            </div>

            <div>
              <label className={labelClass}>Type de contrat</label>
              <select
                value={form.contractType}
                onChange={(e) =>
                  setForm((f) => ({ ...f, contractType: e.target.value as ContractType }))
                }
                className={inputClass}
              >
                {CONTRACT_TYPES.map((ct) => (
                  <option key={ct} value={ct}>
                    {ct}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Salaire mensuel ({db.settings.currency})</label>
              <input
                type="number"
                min="0"
                step="100"
                value={form.monthlySalary}
                onChange={(e) => setForm((f) => ({ ...f, monthlySalary: e.target.value }))}
                className={`${inputClass} font-mono tabular-nums`}
              />
              {errors.monthlySalary && (
                <p className="mt-1 text-xs text-red-600">{errors.monthlySalary}</p>
              )}
            </div>

            <div>
              <label className={labelClass}>Statut</label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm((f) => ({ ...f, status: e.target.value as EmployeeStatus }))
                }
                className={inputClass}
              >
                {EMPLOYEE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-2 lg:col-span-3">
              <label className={labelClass}>Description ou observations</label>
              <textarea
                rows={3}
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                className="w-full p-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white focus:border-[#D4AF37] focus:bg-white dark:focus:bg-[#111827] outline-none transition-colors"
                placeholder="Compétences clés, missions ou notes internes..."
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-[#E5E7EB] dark:border-[#243044]">
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-sm font-medium text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors"
            >
              <RotateCcw className="h-4 w-4" />
              Réinitialiser
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-sm font-semibold transition-colors"
            >
              <Save className="h-4 w-4" />
              {editingId ? 'Mettre à jour' : 'Enregistrer'}
            </button>
          </div>
        </form>
      )}

      {/* Filters Toolbar */}
      <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] overflow-hidden">
        <div className="p-4 border-b border-[#E5E7EB] dark:border-[#243044] flex flex-col md:flex-row gap-3 md:items-center justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search className="h-4 w-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Rechercher par nom, poste ou e-mail..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white outline-none focus:border-[#D4AF37]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={deptFilter}
              onChange={(e) => {
                setDeptFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs font-medium text-[#111827] dark:text-white outline-none focus:border-[#D4AF37]"
            >
              <option value="ALL">Tous les départements</option>
              {DEPARTMENTS.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs font-medium text-[#111827] dark:text-white outline-none focus:border-[#D4AF37]"
            >
              <option value="ALL">Tous les statuts</option>
              {EMPLOYEE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="border-b border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/60 text-[11.5px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                <th className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('fullName')}
                    className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                  >
                    Collaborateur <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('position')}
                    className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                  >
                    Poste <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('department')}
                    className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                  >
                    Département <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="py-3 px-4">Contact</th>
                <th className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => toggleSort('hireDate')}
                    className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white"
                  >
                    Recrutement <ArrowUpDown className="h-3 w-3" />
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
              {paginatedEmployees.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 px-4 text-center">
                    <Users className="h-8 w-8 mx-auto text-[#9CA3AF] mb-2" />
                    <p className="text-sm font-medium text-[#111827] dark:text-white">
                      Aucun collaborateur trouvé
                    </p>
                    <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                      Ajoutez votre premier collaborateur ou ajustez vos filtres de recherche.
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedEmployees.map((emp) => (
                  <tr
                    key={emp.id}
                    className="hover:bg-[#F9FAFB] dark:hover:bg-[#1A2232]/50 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <SafeImage
                          src={emp.avatarUrl}
                          alt={`${emp.firstName} ${emp.lastName}`}
                          fallbackText={`${emp.firstName} ${emp.lastName}`}
                          className="h-9 w-9 rounded-lg shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-medium text-[#111827] dark:text-white truncate">
                            {emp.firstName} {emp.lastName}
                          </p>
                          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] font-mono tabular-nums">
                            {emp.employeeCode} · {emp.contractType}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-[#374151] dark:text-[#CBD5E1]">{emp.position}</td>
                    <td className="py-3 px-4 text-[#4B5563] dark:text-[#94A3B8]">{emp.department}</td>
                    <td className="py-3 px-4">
                      <p className="text-xs text-[#111827] dark:text-white tabular-nums">{emp.phone}</p>
                      <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] truncate max-w-[180px]">
                        {emp.email}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#4B5563] dark:text-[#CBD5E1] tabular-nums whitespace-nowrap">
                      {formatDate(emp.hireDate, db.settings.timezone)}
                    </td>
                    <td className="py-3 px-4">
                      <StatusLabel status={emp.status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingEmployee(emp)}
                          title="Consulter le profil"
                          className="p-2 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] hover:text-[#111827] dark:hover:text-white transition-colors"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        {can('manage_employees') && (
                          <button
                            type="button"
                            onClick={() => openEdit(emp)}
                            title="Modifier"
                            className="p-2 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#D4AF37]/15 hover:text-[#9A7B16] dark:hover:text-[#D4AF37] transition-colors"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        )}
                        {can('delete_employees') && (
                          <button
                            type="button"
                            onClick={() => setDeletingEmployee(emp)}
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

        {/* Pagination */}
        {filteredEmployees.length > 0 && (
          <div className="px-4 py-3 border-t border-[#E5E7EB] dark:border-[#243044] flex items-center justify-between text-xs text-[#6B7280] dark:text-[#94A3B8]">
            <span className="tabular-nums">
              {filteredEmployees.length} résultat(s) · Page {page} / {totalPages}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] disabled:opacity-40 hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="p-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] disabled:opacity-40 hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* View Profile Modal */}
      <Modal
        open={Boolean(viewingEmployee)}
        onClose={() => setViewingEmployee(null)}
        title={
          viewingEmployee
            ? `${viewingEmployee.firstName} ${viewingEmployee.lastName}`
            : 'Profil collaborateur'
        }
        subtitle={
          viewingEmployee
            ? `${viewingEmployee.position} · ${viewingEmployee.department}`
            : undefined
        }
        size="md"
      >
        {viewingEmployee && (
          <div className="space-y-5">
            <div className="flex items-center gap-4">
              <SafeImage
                src={viewingEmployee.avatarUrl}
                alt={`${viewingEmployee.firstName} ${viewingEmployee.lastName}`}
                fallbackText={`${viewingEmployee.firstName} ${viewingEmployee.lastName}`}
                className="h-20 w-20 rounded-xl shrink-0"
              />
              <div>
                <p className="font-mono text-xs text-[#6B7280] dark:text-[#94A3B8]">
                  {viewingEmployee.employeeCode}
                </p>
                <h3 className="text-lg font-semibold text-[#111827] dark:text-white">
                  {viewingEmployee.firstName} {viewingEmployee.lastName}
                </h3>
                <div className="mt-1 flex items-center gap-3 text-xs">
                  <StatusLabel status={viewingEmployee.status} />
                  <span className="text-[#6B7280]">·</span>
                  <span className="text-[#4B5563] dark:text-[#CBD5E1]">
                    {viewingEmployee.contractType}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#E5E7EB] dark:border-[#243044] text-sm">
              <div>
                <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">E-mail</p>
                <p className="font-medium text-[#111827] dark:text-white">{viewingEmployee.email}</p>
              </div>
              <div>
                <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Téléphone</p>
                <p className="font-medium text-[#111827] dark:text-white tabular-nums">
                  {viewingEmployee.phone}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Date de recrutement</p>
                <p className="font-medium text-[#111827] dark:text-white tabular-nums">
                  {formatDate(viewingEmployee.hireDate, db.settings.timezone)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Date de naissance</p>
                <p className="font-medium text-[#111827] dark:text-white tabular-nums">
                  {formatDate(viewingEmployee.birthDate, db.settings.timezone)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Adresse</p>
                <p className="font-medium text-[#111827] dark:text-white">
                  {viewingEmployee.address || '—'}
                </p>
              </div>
              {can('view_salaries') && (
                <div>
                  <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Salaire mensuel</p>
                  <p className="font-mono font-semibold text-[#111827] dark:text-[#D4AF37] tabular-nums">
                    {formatCurrency(viewingEmployee.monthlySalary, db.settings.currency)}
                  </p>
                </div>
              )}
            </div>

            {viewingEmployee.notes && (
              <div className="pt-4 border-t border-[#E5E7EB] dark:border-[#243044]">
                <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] mb-1">Observations</p>
                <p className="text-sm text-[#374151] dark:text-[#CBD5E1] leading-relaxed">
                  {viewingEmployee.notes}
                </p>
              </div>
            )}

            <div className="pt-3 flex items-center justify-end gap-2">
              {can('manage_employees') && (
                <button
                  type="button"
                  onClick={() => {
                    const emp = viewingEmployee;
                    setViewingEmployee(null);
                    openEdit(emp);
                  }}
                  className="px-4 py-2 rounded-lg bg-[#111827] text-white dark:bg-[#D4AF37] dark:text-[#111827] text-xs font-semibold"
                >
                  Modifier le profil
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Delete confirmation */}
      <ConfirmModal
        open={Boolean(deletingEmployee)}
        onClose={() => setDeletingEmployee(null)}
        onConfirm={() => {
          if (deletingEmployee) deleteEmployee(deletingEmployee.id);
        }}
        title="Supprimer ce collaborateur ?"
        description={
          deletingEmployee
            ? `Êtes-vous sûr de vouloir supprimer ${deletingEmployee.firstName} ${deletingEmployee.lastName} ? Les projets qui lui étaient assignés resteront conservés sans responsable.`
            : ''
        }
      />
    </div>
  );
};
