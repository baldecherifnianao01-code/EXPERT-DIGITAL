import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  History,
  KeyRound,
  Lock,
  LogIn,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload,
  UserCheck,
  UserCog,
  UserMinus,
  Users,
} from 'lucide-react';
import {
  ADMIN_ONLY_PERMISSIONS,
  PERMISSION_GROUPS,
  PERMISSION_LABELS,
} from '../../constants/permissions.ts';
import { useAppData } from '../../hooks/useAppData.tsx';
import {
  DEPARTMENTS,
  ROLE_LABELS,
  ROLE_PERMISSIONS,
  USER_STATUSES,
  type ActivityLog,
  type AppUser,
  type Permission,
  type UserRole,
  type UserStatus,
} from '../../types/index.ts';
import {
  exportToCSV,
  formatDateTime,
  readImageFileAsDataUrl,
} from '../../utils/formatters.ts';
import { hashPasscode, verifyPasscode } from '../../utils/security.ts';
import { appUserSchema, extractZodErrors } from '../../utils/validation.ts';
import { ConfirmModal, Modal } from '../ui/Modal.tsx';
import { SafeImage } from '../ui/SafeImage.tsx';
import { StatusLabel } from '../ui/StatusLabel.tsx';

type UsersTab = 'accounts' | 'permissions' | 'audit';

const ROLE_ORDER: UserRole[] = ['admin', 'manager', 'employee'];

interface UserFormState {
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  status: UserStatus;
  department: string;
  jobTitle: string;
  employeeId: string;
  avatarUrl: string;
  password: string;
  confirmPassword: string;
  removePassword: boolean;
}

const emptyForm = (): UserFormState => ({
  fullName: '',
  email: '',
  phone: '',
  role: 'employee',
  status: 'Actif',
  department: '',
  jobTitle: '',
  employeeId: '',
  avatarUrl: '',
  password: '',
  confirmPassword: '',
  removePassword: false,
});

const ROLE_TEXT_CLASS: Record<UserRole, string> = {
  admin: 'text-[#9A7B16] dark:text-[#D4AF37]',
  manager: 'text-[#111827] dark:text-[#E5E7EB]',
  employee: 'text-[#4B5563] dark:text-[#94A3B8]',
};

const ACTION_LABELS: Record<ActivityLog['actionType'], string> = {
  CREATE: 'Création',
  UPDATE: 'Modification',
  DELETE: 'Suppression',
  EXPORT: 'Export',
  SETTINGS: 'Accès / Paramètre',
};

export const UsersPage: React.FC = () => {
  const {
    db,
    can,
    isSupabaseReady,
    addUser,
    updateUser,
    deleteUser,
    switchActiveUser,
    toggleRolePermission,
    resetRolePermissions,
    pushToast,
  } = useAppData();

  const canManageUsers = can('manage_users');

  const [tab, setTab] = useState<UsersTab>('accounts');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<UserRole | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<UserStatus | 'all'>('all');

  // Audit filters
  const [auditActor, setAuditActor] = useState('all');
  const [auditEntity, setAuditEntity] = useState('all');
  const [auditSearch, setAuditSearch] = useState('');

  // Create / Edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AppUser | null>(null);
  const [form, setForm] = useState<UserFormState>(emptyForm());
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  // Delete confirmation modal
  const [pendingDelete, setPendingDelete] = useState<AppUser | null>(null);

  // Switch session passcode modal
  const [pendingSwitchUser, setPendingSwitchUser] = useState<AppUser | null>(null);
  const [switchPasscode, setSwitchPasscode] = useState('');
  const [switchError, setSwitchError] = useState('');
  const [verifyingSwitch, setVerifyingSwitch] = useState(false);

  const activeAdminsCount = useMemo(
    () => db.users.filter((u) => u.role === 'admin' && u.status === 'Actif').length,
    [db.users],
  );

  const stats = useMemo(() => {
    const total = db.users.length;
    const activeTotal = db.users.filter((u) => u.status === 'Actif').length;
    const admins = db.users.filter((u) => u.role === 'admin').length;
    const adminsActive = db.users.filter((u) => u.role === 'admin' && u.status === 'Actif').length;
    const managers = db.users.filter((u) => u.role === 'manager').length;
    const managersActive = db.users.filter(
      (u) => u.role === 'manager' && u.status === 'Actif',
    ).length;
    const employees = db.users.filter((u) => u.role === 'employee').length;
    const employeesActive = db.users.filter(
      (u) => u.role === 'employee' && u.status === 'Actif',
    ).length;
    return {
      total,
      activeTotal,
      admins,
      adminsActive,
      managers,
      managersActive,
      employees,
      employeesActive,
    };
  }, [db.users]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return db.users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter !== 'all' && u.status !== statusFilter) return false;
      if (!q) return true;
      return `${u.userCode} ${u.fullName} ${u.email} ${u.phone} ${u.department} ${u.jobTitle} ${ROLE_LABELS[u.role]}`
        .toLowerCase()
        .includes(q);
    });
  }, [db.users, roleFilter, search, statusFilter]);

  const employeeMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of db.employees) {
      map.set(e.id, `${e.firstName} ${e.lastName}`);
    }
    return map;
  }, [db.employees]);

  const auditActors = useMemo(
    () => Array.from(new Set(db.activityLogs.map((l) => l.actorName))).sort(),
    [db.activityLogs],
  );

  const auditEntities = useMemo(
    () => Array.from(new Set(db.activityLogs.map((l) => l.entityType))).sort(),
    [db.activityLogs],
  );

  const filteredLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return db.activityLogs.filter((l) => {
      if (auditActor !== 'all' && l.actorName !== auditActor) return false;
      if (auditEntity !== 'all' && l.entityType !== auditEntity) return false;
      if (!q) return true;
      return `${l.actorName} ${l.entityType} ${l.entityLabel} ${l.message}`
        .toLowerCase()
        .includes(q);
    });
  }, [auditActor, auditEntity, auditSearch, db.activityLogs]);

  const openCreateModal = () => {
    setEditingUser(null);
    setForm(emptyForm());
    setFormErrors({});
    setFormOpen(true);
  };

  const openEditModal = (u: AppUser) => {
    setEditingUser(u);
    setForm({
      fullName: u.fullName,
      email: u.email,
      phone: u.phone || '',
      role: u.role,
      status: u.status,
      department: u.department || '',
      jobTitle: u.jobTitle || '',
      employeeId: u.employeeId || '',
      avatarUrl: u.avatarUrl || '',
      password: '',
      confirmPassword: '',
      removePassword: false,
    });
    setFormErrors({});
    setFormOpen(true);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      setForm((prev) => ({ ...prev, avatarUrl: dataUrl }));
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Erreur d’import d’image.');
    }
    e.target.value = '';
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErrors({});

    const parsed = appUserSchema.safeParse({
      fullName: form.fullName,
      email: form.email,
      phone: form.phone,
      role: form.role,
      status: form.status,
      department: form.department,
      jobTitle: form.jobTitle,
      employeeId: form.employeeId || null,
      avatarUrl: form.avatarUrl,
      password: form.password,
      confirmPassword: form.confirmPassword,
    });

    if (!parsed.success) {
      setFormErrors(extractZodErrors(parsed.error));
      return;
    }

    setSubmitting(true);
    try {
      const data = parsed.data;
      let hasPassword = editingUser?.hasPassword ?? false;
      let passwordHash = editingUser?.passwordHash;
      let passwordSalt = editingUser?.passwordSalt;

      if (data.password) {
        const hashed = await hashPasscode(data.password);
        hasPassword = true;
        passwordHash = hashed.hash;
        passwordSalt = hashed.salt;
      } else if (editingUser && form.removePassword) {
        hasPassword = false;
        passwordHash = undefined;
        passwordSalt = undefined;
      }

      if (editingUser) {
        const res = updateUser(editingUser.id, {
          fullName: data.fullName,
          email: data.email,
          phone: data.phone,
          role: data.role,
          status: data.status,
          department: data.department,
          jobTitle: data.jobTitle,
          employeeId: data.employeeId || null,
          avatarUrl: data.avatarUrl,
          hasPassword,
          passwordHash,
          passwordSalt,
        });
        if (!res.ok) {
          pushToast('error', res.error || 'Impossible de mettre à jour ce compte.');
          return;
        }
      } else {
        const res = addUser({
          fullName: data.fullName,
          email: data.email,
          phone: data.phone,
          role: data.role,
          status: data.status,
          department: data.department,
          jobTitle: data.jobTitle,
          employeeId: data.employeeId || null,
          avatarUrl: data.avatarUrl,
          hasPassword,
          passwordHash,
          passwordSalt,
        });
        if (!res.ok) {
          pushToast('error', res.error || 'Impossible de créer ce compte.');
          return;
        }
      }
      setFormOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestSwitch = (u: AppUser) => {
    if (u.id === db.profile.id) return;
    if (u.status === 'Suspendu') {
      pushToast('error', 'Ce compte est suspendu. Réactivez-le avant d’ouvrir sa session.');
      return;
    }
    if (u.hasPassword && u.passwordHash && u.passwordSalt) {
      setPendingSwitchUser(u);
      setSwitchPasscode('');
      setSwitchError('');
    } else {
      const res = switchActiveUser(u.id);
      if (!res.ok) pushToast('error', res.error || 'Bascule impossible.');
    }
  };

  const handleConfirmSwitch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingSwitchUser || !pendingSwitchUser.passwordHash || !pendingSwitchUser.passwordSalt) {
      return;
    }
    if (!switchPasscode) {
      setSwitchError('Veuillez saisir le code d’accès.');
      return;
    }
    setVerifyingSwitch(true);
    setSwitchError('');
    try {
      const valid = await verifyPasscode(
        switchPasscode,
        pendingSwitchUser.passwordHash,
        pendingSwitchUser.passwordSalt,
      );
      if (!valid) {
        setSwitchError('Code d’accès incorrect.');
        return;
      }
      const res = switchActiveUser(pendingSwitchUser.id);
      if (!res.ok) {
        setSwitchError(res.error || 'Impossible d’ouvrir la session.');
        return;
      }
      setPendingSwitchUser(null);
      setSwitchPasscode('');
    } finally {
      setVerifyingSwitch(false);
    }
  };

  const handleInlineRoleChange = (u: AppUser, nextRole: UserRole) => {
    if (u.role === nextRole) return;
    const res = updateUser(u.id, { role: nextRole });
    if (!res.ok) pushToast('error', res.error || 'Changement de rôle refusé.');
  };

  const handleToggleSuspend = (u: AppUser) => {
    const nextStatus: UserStatus = u.status === 'Suspendu' ? 'Actif' : 'Suspendu';
    const res = updateUser(u.id, { status: nextStatus });
    if (!res.ok) pushToast('error', res.error || 'Impossible de modifier le statut.');
  };

  const handleExportUsersCsv = () => {
    if (!canManageUsers) {
      pushToast('error', 'Autorisation insuffisante pour exporter les comptes.');
      return;
    }
    // Exclut strictement tout condensat/sel de code d'accès de l'export.
    const headers = [
      'Code',
      'Nom',
      'E-mail',
      'Téléphone',
      'Rôle',
      'Statut',
      'Département',
      'Poste',
      'Collaborateur lié',
      'Code d’accès défini',
      'Dernière activité',
    ];
    const rows = filteredUsers.map((u) => [
      u.userCode,
      u.fullName,
      u.email,
      u.phone || '',
      ROLE_LABELS[u.role],
      u.status,
      u.department || '',
      u.jobTitle || '',
      u.employeeId ? employeeMap.get(u.employeeId) || '' : '',
      u.hasPassword ? 'Oui' : 'Non',
      u.lastActiveAt ? formatDateTime(u.lastActiveAt, db.settings.timezone) : 'Jamais',
    ]);
    exportToCSV(`utilisateurs-expert-digital-${new Date().toISOString().slice(0, 10)}`, headers, rows);
    pushToast('success', `${rows.length} compte(s) exporté(s) en CSV.`);
  };

  const handleTogglePermission = (role: UserRole, perm: Permission) => {
    const res = toggleRolePermission(role, perm);
    if (!res.ok) pushToast('error', res.error || 'Modification refusée.');
  };

  const handleResetPermissions = () => {
    const res = resetRolePermissions();
    if (!res.ok) pushToast('error', res.error || 'Réinitialisation refusée.');
  };

  const isLastActiveAdmin = (u: AppUser) =>
    u.role === 'admin' && u.status === 'Actif' && activeAdminsCount <= 1;

  const inputClass =
    'w-full h-10 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white placeholder:text-[#6B7280] dark:placeholder:text-[#94A3B8] focus:border-[#D4AF37] outline-none transition-colors';
  const labelClass = 'block text-xs font-medium text-[#374151] dark:text-[#CBD5E1] mb-1.5';

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#111827] dark:text-white tracking-tight">
            Utilisateurs & Rôles
          </h1>
          <p className="mt-1 text-sm text-[#6B7280] dark:text-[#94A3B8]">
            Gérez les comptes Administrateurs, Managers et Employés, les sessions et la matrice d’autorisations.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {tab === 'accounts' && canManageUsers && (
            <button
              type="button"
              onClick={handleExportUsersCsv}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs font-medium text-[#111827] dark:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Exporter CSV
            </button>
          )}
          {canManageUsers && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4" />
              Nouvel utilisateur
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8]">
              Utilisateurs totaux
            </span>
            <Users className="h-4 w-4 text-[#D4AF37]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
            {stats.total}
          </p>
          <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
            {stats.activeTotal} actif{stats.activeTotal > 1 ? 's' : ''}
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8]">
              Administrateurs
            </span>
            <ShieldCheck className="h-4 w-4 text-[#D4AF37]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
            {stats.admins}
          </p>
          <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
            {stats.adminsActive} actif{stats.adminsActive > 1 ? 's' : ''} · accès complet
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8]">
              Managers
            </span>
            <Shield className="h-4 w-4 text-[#D4AF37]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
            {stats.managers}
          </p>
          <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
            {stats.managersActive} actif{stats.managersActive > 1 ? 's' : ''}
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8]">
              Employés
            </span>
            <UserCog className="h-4 w-4 text-[#D4AF37]" />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
            {stats.employees}
          </p>
          <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
            {stats.employeesActive} actif{stats.employeesActive > 1 ? 's' : ''}
          </p>
        </div>
      </div>

      {/* Security disclosure banner */}
      <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] px-4 py-3.5 flex items-start gap-3">
        <ShieldAlert className="h-4 w-4 text-[#D4AF37] shrink-0 mt-0.5" />
        <p className="text-xs leading-relaxed text-[#4B5563] dark:text-[#CBD5E1]">
          {isSupabaseReady
            ? 'Variables Supabase détectées : utilisez Supabase Auth pour la connexion multi-appareils en production.'
            : 'Mode local sécurisé : les comptes et la matrice de rôles sont stockés dans ce navigateur. Les codes d’accès optionnels sont hachés avec un sel aléatoire (SHA-256) et ne sont jamais enregistrés en clair ni exportés en CSV. Pour une authentification cloud multi-appareils, le schéma Supabase est prêt dans supabase/schema.sql.'}
        </p>
      </div>

      {/* Read-only notice for non-admins */}
      {!canManageUsers && (
        <div className="rounded-xl bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] px-4 py-3 flex items-center gap-3">
          <Lock className="h-4 w-4 text-[#6B7280] dark:text-[#94A3B8] shrink-0" />
          <p className="text-xs text-[#4B5563] dark:text-[#CBD5E1]">
            Session actuelle : <span className="font-semibold text-[#111827] dark:text-white">{db.profile.fullName}</span> ({ROLE_LABELS[db.profile.role]}). Seuls les Administrateurs peuvent créer, modifier ou supprimer des comptes et ajuster les permissions. Vous pouvez toutefois basculer de session ci-dessous.
          </p>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] w-fit">
        <button
          type="button"
          onClick={() => setTab('accounts')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
            tab === 'accounts'
              ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] font-semibold'
              : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
          }`}
        >
          <Users className="h-3.5 w-3.5" />
          Comptes utilisateurs
        </button>
        <button
          type="button"
          onClick={() => setTab('permissions')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
            tab === 'permissions'
              ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] font-semibold'
              : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
          }`}
        >
          <Shield className="h-3.5 w-3.5" />
          Matrice des rôles & permissions
        </button>
        <button
          type="button"
          onClick={() => setTab('audit')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
            tab === 'audit'
              ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] font-semibold'
              : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
          }`}
        >
          <History className="h-3.5 w-3.5" />
          Journal d’activité
        </button>
      </div>

      {/* TAB 1: Accounts */}
      {tab === 'accounts' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-4 flex flex-col md:flex-row gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="h-4 w-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher par nom, e-mail, code USR ou département..."
                className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] text-sm text-[#111827] dark:text-white placeholder:text-[#6B7280] dark:placeholder:text-[#94A3B8] focus:border-[#D4AF37] outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-2.5 shrink-0">
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value as UserRole | 'all')}
                aria-label="Filtrer par rôle"
                className="h-9 px-3 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white focus:border-[#D4AF37] outline-none"
              >
                <option value="all">Tous les rôles</option>
                {ROLE_ORDER.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as UserStatus | 'all')}
                aria-label="Filtrer par statut"
                className="h-9 px-3 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white focus:border-[#D4AF37] outline-none"
              >
                <option value="all">Tous les statuts</option>
                {USER_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[920px]">
                <thead>
                  <tr className="border-b border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/60 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280] dark:text-[#94A3B8]">
                    <th className="py-3 px-4">Utilisateur</th>
                    <th className="py-3 px-4">Rôle</th>
                    <th className="py-3 px-4">Statut</th>
                    <th className="py-3 px-4">Sécurité</th>
                    <th className="py-3 px-4">Collaborateur lié</th>
                    <th className="py-3 px-4">Dernière activité</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937] text-sm">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td
                        colSpan={7}
                        className="py-10 px-4 text-center text-sm text-[#6B7280] dark:text-[#94A3B8]"
                      >
                        Aucun compte utilisateur ne correspond à vos filtres.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => {
                      const isCurrent = u.id === db.profile.id;
                      const protectedLastAdmin = isLastActiveAdmin(u);
                      const cellPad = db.settings.compactTables ? 'py-2 px-4' : 'py-3.5 px-4';

                      return (
                        <tr
                          key={u.id}
                          className={`hover:bg-[#F9FAFB] dark:hover:bg-[#1A2232]/40 transition-colors ${
                            isCurrent ? 'bg-[#D4AF37]/[0.04]' : ''
                          }`}
                        >
                          <td className={cellPad}>
                            <div className="flex items-center gap-3 min-w-0">
                              <SafeImage
                                src={u.avatarUrl}
                                alt={u.fullName}
                                fallbackText={u.fullName}
                                className="h-9 w-9 rounded-lg shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-[#111827] dark:text-white truncate">
                                    {u.fullName}
                                  </span>
                                  {isCurrent && (
                                    <span className="text-[11px] font-semibold text-[#9A7B16] dark:text-[#D4AF37] whitespace-nowrap">
                                      · Session active
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] truncate">
                                  <span className="font-mono text-[11px] mr-1.5">{u.userCode}</span>
                                  {u.email}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className={cellPad}>
                            {canManageUsers ? (
                              <select
                                value={u.role}
                                disabled={protectedLastAdmin}
                                onChange={(e) =>
                                  handleInlineRoleChange(u, e.target.value as UserRole)
                                }
                                title={
                                  protectedLastAdmin
                                    ? 'Dernier administrateur actif : rôle verrouillé.'
                                    : 'Modifier le rôle'
                                }
                                className="h-8 px-2.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs font-medium text-[#111827] dark:text-white disabled:opacity-60 focus:border-[#D4AF37] outline-none"
                              >
                                {ROLE_ORDER.map((r) => (
                                  <option key={r} value={r}>
                                    {ROLE_LABELS[r]}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span
                                className={`text-xs font-semibold whitespace-nowrap ${ROLE_TEXT_CLASS[u.role]}`}
                              >
                                {ROLE_LABELS[u.role]}
                              </span>
                            )}
                          </td>

                          <td className={cellPad}>
                            <StatusLabel status={u.status} />
                          </td>

                          <td className={cellPad}>
                            {u.hasPassword ? (
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                                <Lock className="h-3.5 w-3.5 shrink-0" />
                                Protégé par code
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 text-xs text-[#6B7280] dark:text-[#94A3B8] whitespace-nowrap">
                                <Unlock className="h-3.5 w-3.5 shrink-0" />
                                Accès libre
                              </span>
                            )}
                          </td>

                          <td className={cellPad}>
                            {u.employeeId && employeeMap.has(u.employeeId) ? (
                              <span className="text-xs text-[#374151] dark:text-[#CBD5E1]">
                                {employeeMap.get(u.employeeId)}
                              </span>
                            ) : (
                              <span className="text-xs text-[#9CA3AF]">
                                {u.department || '—'}
                              </span>
                            )}
                          </td>

                          <td className={cellPad}>
                            <span className="text-xs text-[#6B7280] dark:text-[#94A3B8] tabular-nums whitespace-nowrap">
                              {u.lastActiveAt
                                ? formatDateTime(u.lastActiveAt, db.settings.timezone)
                                : 'Jamais connecté'}
                            </span>
                          </td>

                          <td className={`${cellPad} text-right`}>
                            <div className="inline-flex items-center justify-end gap-1">
                              {!isCurrent && u.status !== 'Suspendu' && (
                                <button
                                  type="button"
                                  onClick={() => handleRequestSwitch(u)}
                                  title="Ouvrir la session de cet utilisateur"
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white hover:border-[#D4AF37] hover:text-[#9A7B16] dark:hover:text-[#D4AF37] transition-colors whitespace-nowrap"
                                >
                                  <LogIn className="h-3.5 w-3.5" />
                                  Ouvrir
                                </button>
                              )}

                              {canManageUsers && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(u)}
                                    title="Modifier le compte"
                                    className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#111827] dark:hover:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleToggleSuspend(u)}
                                    disabled={protectedLastAdmin}
                                    title={
                                      protectedLastAdmin
                                        ? 'Dernier administrateur actif : suspension impossible.'
                                        : u.status === 'Suspendu'
                                          ? 'Réactiver le compte'
                                          : 'Suspendre le compte'
                                    }
                                    className="p-1.5 rounded-lg text-[#6B7280] hover:text-amber-600 dark:hover:text-amber-400 hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] disabled:opacity-30 transition-colors"
                                  >
                                    {u.status === 'Suspendu' ? (
                                      <UserCheck className="h-3.5 w-3.5" />
                                    ) : (
                                      <UserMinus className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setPendingDelete(u)}
                                    disabled={protectedLastAdmin}
                                    title={
                                      protectedLastAdmin
                                        ? 'Dernier administrateur actif : suppression impossible.'
                                        : 'Supprimer le compte'
                                    }
                                    className="p-1.5 rounded-lg text-[#6B7280] hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 disabled:opacity-30 transition-colors"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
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
        </div>
      )}

      {/* TAB 2: RBAC Matrix */}
      {tab === 'permissions' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#111827] dark:text-white">
                Matrice des autorisations par rôle
              </h2>
              <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                Les modifications s’appliquent immédiatement à l’ensemble des modules. Les droits critiques (utilisateurs et paramètres globaux) restent réservés aux Administrateurs.
              </p>
            </div>
            {canManageUsers && (
              <button
                type="button"
                onClick={handleResetPermissions}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#374151] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Réinitialiser par défaut
              </button>
            )}
          </div>

          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[600px]">
                <thead>
                  <tr className="border-b border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/60 text-xs font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                    <th className="py-3 px-4">Autorisation</th>
                    <th className="py-3 px-4 text-center w-36">Administrateur</th>
                    <th className="py-3 px-4 text-center w-36">Manager</th>
                    <th className="py-3 px-4 text-center w-36">Employé</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937] text-sm">
                  {PERMISSION_GROUPS.map((group) => (
                    <React.Fragment key={group.label}>
                      <tr className="bg-[#F9FAFB]/70 dark:bg-[#1A2232]/30">
                        <td
                          colSpan={4}
                          className="py-2 px-4 text-[11px] font-semibold uppercase tracking-wider text-[#6B7280] dark:text-[#94A3B8]"
                        >
                          {group.label}
                        </td>
                      </tr>
                      {group.permissions.map((perm) => {
                        const adminOnly = ADMIN_ONLY_PERMISSIONS.includes(perm);
                        return (
                          <tr key={perm} className="hover:bg-[#F9FAFB]/60 dark:hover:bg-[#1A2232]/30">
                            <td className="py-2.5 px-4 text-[#111827] dark:text-white">
                              <div className="flex items-center gap-2">
                                <span>{PERMISSION_LABELS[perm]}</span>
                                {adminOnly && (
                                  <Lock
                                    className="h-3 w-3 text-[#9A7B16] dark:text-[#D4AF37] shrink-0"
                                    aria-label="Réservé aux Administrateurs"
                                  />
                                )}
                              </div>
                            </td>
                            {ROLE_ORDER.map((role) => {
                              const roleList =
                                db.rolePermissions?.[role] ?? ROLE_PERMISSIONS[role];
                              const checked = roleList.includes(perm);
                              const locked = role === 'admin' || adminOnly || !canManageUsers;

                              return (
                                <td key={role} className="py-2.5 px-4 text-center">
                                  {role === 'admin' ? (
                                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 mx-auto" />
                                  ) : adminOnly ? (
                                    <span className="text-[#9CA3AF] text-xs">—</span>
                                  ) : (
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      disabled={locked}
                                      onChange={() => handleTogglePermission(role, perm)}
                                      aria-label={`${PERMISSION_LABELS[perm]} pour ${ROLE_LABELS[role]}`}
                                      className="h-4 w-4 rounded border-[#D1D5DB] dark:border-[#334155] accent-[#D4AF37] cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                                    />
                                  )}
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Activity Audit */}
      {tab === 'audit' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-4 flex flex-col md:flex-row gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="h-4 w-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Filtrer les actions ou messages..."
                className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] text-sm text-[#111827] dark:text-white placeholder:text-[#6B7280] dark:placeholder:text-[#94A3B8] focus:border-[#D4AF37] outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-2.5 shrink-0">
              <select
                value={auditActor}
                onChange={(e) => setAuditActor(e.target.value)}
                aria-label="Filtrer par utilisateur"
                className="h-9 px-3 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white focus:border-[#D4AF37] outline-none"
              >
                <option value="all">Tous les acteurs</option>
                {auditActors.map((actor) => (
                  <option key={actor} value={actor}>
                    {actor}
                  </option>
                ))}
              </select>
              <select
                value={auditEntity}
                onChange={(e) => setAuditEntity(e.target.value)}
                aria-label="Filtrer par module"
                className="h-9 px-3 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white focus:border-[#D4AF37] outline-none"
              >
                <option value="all">Tous les modules</option>
                {auditEntities.map((ent) => (
                  <option key={ent} value={ent}>
                    {ent}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[700px]">
                <thead>
                  <tr className="border-b border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/60 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280] dark:text-[#94A3B8]">
                    <th className="py-3 px-4">Date & heure</th>
                    <th className="py-3 px-4">Acteur</th>
                    <th className="py-3 px-4">Action</th>
                    <th className="py-3 px-4">Module</th>
                    <th className="py-3 px-4">Détail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937] text-xs">
                  {filteredLogs.length === 0 ? (
                    <tr>
                      <td
                        colSpan={5}
                        className="py-10 px-4 text-center text-sm text-[#6B7280] dark:text-[#94A3B8]"
                      >
                        Aucune activité enregistrée pour ces critères.
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((log) => (
                      <tr
                        key={log.id}
                        className="hover:bg-[#F9FAFB]/60 dark:hover:bg-[#1A2232]/30"
                      >
                        <td className="py-3 px-4 text-[#6B7280] dark:text-[#94A3B8] tabular-nums whitespace-nowrap">
                          {formatDateTime(log.createdAt, db.settings.timezone)}
                        </td>
                        <td className="py-3 px-4 font-semibold text-[#111827] dark:text-white whitespace-nowrap">
                          {log.actorName}
                        </td>
                        <td className="py-3 px-4 text-[#4B5563] dark:text-[#CBD5E1] whitespace-nowrap">
                          {ACTION_LABELS[log.actionType]}
                        </td>
                        <td className="py-3 px-4 text-[#9A7B16] dark:text-[#D4AF37] font-medium whitespace-nowrap">
                          {log.entityType}
                        </td>
                        <td className="py-3 px-4 text-[#374151] dark:text-[#E5E7EB]">
                          <span className="font-medium">{log.entityLabel}</span> — {log.message}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit User Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingUser ? `Modifier ${editingUser.fullName}` : 'Nouvel utilisateur'}
        subtitle={
          editingUser
            ? `${editingUser.userCode} · Dernière activité : ${editingUser.lastActiveAt ? formatDateTime(editingUser.lastActiveAt, db.settings.timezone) : 'Jamais'}`
            : 'Créez un compte et attribuez-lui un rôle d’accès.'
        }
        size="md"
      >
        <form onSubmit={handleSaveUser} className="space-y-4">
          <div className="flex flex-wrap items-center gap-4">
            <SafeImage
              src={form.avatarUrl}
              alt={form.fullName || 'Avatar'}
              fallbackText={form.fullName || 'U'}
              className="h-14 w-14 rounded-xl shrink-0"
            />
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                Importer photo
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleAvatarUpload}
                  className="hidden"
                />
              </label>
              {form.avatarUrl && (
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, avatarUrl: '' }))}
                  className="text-xs text-red-600 dark:text-red-400 hover:underline"
                >
                  Retirer
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Nom complet *</label>
              <input
                type="text"
                value={form.fullName}
                onChange={(e) => setForm((p) => ({ ...p, fullName: e.target.value }))}
                className={inputClass}
                placeholder="Ex : Salma Benjelloun"
              />
              {formErrors.fullName && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">{formErrors.fullName}</p>
              )}
            </div>
            <div>
              <label className={labelClass}>Adresse e-mail *</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                className={inputClass}
                placeholder="nom@expertdigital.ma"
              />
              {formErrors.email && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">{formErrors.email}</p>
              )}
            </div>
            <div>
              <label className={labelClass}>Téléphone</label>
              <input
                type="tel"
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                className={inputClass}
                placeholder="+212 6 00 00 00 00"
              />
            </div>
            <div>
              <label className={labelClass}>Rôle d’accès *</label>
              <select
                value={form.role}
                disabled={Boolean(editingUser && isLastActiveAdmin(editingUser))}
                onChange={(e) => setForm((p) => ({ ...p, role: e.target.value as UserRole }))}
                className={inputClass}
              >
                {ROLE_ORDER.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Statut *</label>
              <select
                value={form.status}
                disabled={Boolean(editingUser && isLastActiveAdmin(editingUser))}
                onChange={(e) => setForm((p) => ({ ...p, status: e.target.value as UserStatus }))}
                className={inputClass}
              >
                {USER_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Département</label>
              <select
                value={form.department}
                onChange={(e) => setForm((p) => ({ ...p, department: e.target.value }))}
                className={inputClass}
              >
                <option value="">— Non renseigné —</option>
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Intitulé du poste</label>
              <input
                type="text"
                value={form.jobTitle}
                onChange={(e) => setForm((p) => ({ ...p, jobTitle: e.target.value }))}
                className={inputClass}
                placeholder="Ex : Chef de projet digital"
              />
            </div>
            <div>
              <label className={labelClass}>Collaborateur lié (optionnel)</label>
              <select
                value={form.employeeId}
                onChange={(e) => setForm((p) => ({ ...p, employeeId: e.target.value }))}
                className={inputClass}
              >
                <option value="">— Aucun lien —</option>
                {db.employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.firstName} {emp.lastName} ({emp.position})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="pt-3 border-t border-[#E5E7EB] dark:border-[#243044] space-y-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-semibold text-[#111827] dark:text-white flex items-center gap-1.5">
                <KeyRound className="h-3.5 w-3.5 text-[#D4AF37]" />
                {editingUser?.hasPassword
                  ? 'Modifier le code d’accès (haché SHA-256)'
                  : 'Code d’accès local optionnel (haché SHA-256)'}
              </p>
              {editingUser?.hasPassword && (
                <label className="inline-flex items-center gap-2 text-xs text-[#6B7280] dark:text-[#94A3B8] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.removePassword}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        removePassword: e.target.checked,
                        password: '',
                        confirmPassword: '',
                      }))
                    }
                    className="rounded accent-red-600"
                  />
                  Retirer le code
                </label>
              )}
            </div>

            {!form.removePassword && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>
                    {editingUser?.hasPassword ? 'Nouveau code (min. 6 car.)' : 'Code d’accès (min. 6 car.)'}
                  </label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={form.password}
                    onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                    className={inputClass}
                    placeholder={
                      editingUser?.hasPassword
                        ? 'Laisser vide pour conserver'
                        : 'Optionnel'
                    }
                  />
                  {formErrors.password && (
                    <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                      {formErrors.password}
                    </p>
                  )}
                </div>
                <div>
                  <label className={labelClass}>Confirmation du code</label>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={form.confirmPassword}
                    onChange={(e) => setForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                    className={inputClass}
                    placeholder="Confirmer le code"
                  />
                  {formErrors.confirmPassword && (
                    <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                      {formErrors.confirmPassword}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#E5E7EB] dark:border-[#243044]">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-sm font-medium text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] disabled:opacity-50 text-[#111827] text-sm font-semibold"
            >
              {submitting
                ? 'Enregistrement...'
                : editingUser
                  ? 'Mettre à jour'
                  : 'Créer le compte'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Switch Session Passcode Verification Modal */}
      <Modal
        open={Boolean(pendingSwitchUser)}
        onClose={() => setPendingSwitchUser(null)}
        title="Vérification du code d’accès"
        subtitle={
          pendingSwitchUser
            ? `${pendingSwitchUser.fullName} · ${ROLE_LABELS[pendingSwitchUser.role]}`
            : ''
        }
        size="sm"
      >
        <form onSubmit={handleConfirmSwitch} className="space-y-4">
          <p className="text-xs leading-relaxed text-[#4B5563] dark:text-[#CBD5E1]">
            Ce compte est protégé par un code d’accès local. Saisissez-le pour ouvrir la session.
          </p>
          <div>
            <label className={labelClass}>Code d’accès</label>
            <input
              type="password"
              autoFocus
              value={switchPasscode}
              onChange={(e) => {
                setSwitchPasscode(e.target.value);
                setSwitchError('');
              }}
              className={inputClass}
              placeholder="••••••••"
            />
            {switchError && (
              <p className="mt-1.5 text-xs text-red-600 dark:text-red-400">{switchError}</p>
            )}
          </div>
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setPendingSwitchUser(null)}
              className="px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-sm font-medium text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={verifyingSwitch}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] disabled:opacity-50 text-[#111827] text-sm font-semibold"
            >
              <LogIn className="h-4 w-4" />
              {verifyingSwitch ? 'Vérification...' : 'Ouvrir la session'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete confirmation */}
      <ConfirmModal
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) {
            const res = deleteUser(pendingDelete.id);
            if (!res.ok) pushToast('error', res.error || 'Suppression refusée.');
          }
        }}
        title="Supprimer ce compte utilisateur ?"
        description={
          pendingDelete
            ? `Le compte ${pendingDelete.fullName} (${pendingDelete.userCode}) sera définitivement supprimé. Son éventuelle fiche collaborateur RH sera conservée.`
            : ''
        }
        confirmLabel="Supprimer le compte"
      />
    </div>
  );
};
