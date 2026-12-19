import React, { useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  Check,
  Database,
  Download,
  Globe,
  RotateCcw,
  Save,
  Shield,
  Upload,
  User,
  UserCog,
} from 'lucide-react';
import { PERMISSION_LABELS } from '../../constants/permissions.ts';
import { useAppData } from '../../hooks/useAppData.tsx';
import {
  ROLE_LABELS,
  ROLE_PERMISSIONS,
  type CurrencyCode,
  type Permission,
  type UserRole,
} from '../../types/index.ts';
import { readImageFileAsDataUrl } from '../../utils/formatters.ts';
import { ConfirmModal } from '../ui/Modal.tsx';
import { SafeImage } from '../ui/SafeImage.tsx';

type SettingsTab = 'company' | 'account' | 'general' | 'access' | 'data';

export const SettingsPage: React.FC = () => {
  const {
    db,
    can,
    setActiveRoute,
    isSupabaseReady,
    updateSettings,
    updateProfile,
    switchRole,
    loadDemoData,
    resetAllData,
    exportDatabaseJson,
    importDatabaseJson,
    pushToast,
  } = useAppData();

  const [tab, setTab] = useState<SettingsTab>('company');
  const [confirmReset, setConfirmReset] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [companyForm, setCompanyForm] = useState({
    companyName: db.settings.companyName,
    logoUrl: db.settings.logoUrl,
    address: db.settings.address,
    phone: db.settings.phone,
    email: db.settings.email,
    website: db.settings.website,
    description: db.settings.description,
  });

  const [profileForm, setProfileForm] = useState({
    fullName: db.profile.fullName,
    email: db.profile.email,
    phone: db.profile.phone,
    avatarUrl: db.profile.avatarUrl,
  });

  const [generalForm, setGeneralForm] = useState({
    currency: db.settings.currency,
    language: db.settings.language,
    timezone: db.settings.timezone,
    notificationsEnabled: db.settings.notificationsEnabled,
    compactTables: db.settings.compactTables,
    theme: db.settings.theme,
  });

  const handleSaveCompany = (e: React.FormEvent) => {
    e.preventDefault();
    const res = updateSettings(companyForm);
    if (!res.ok) pushToast('error', res.error || 'Modification non autorisée.');
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    updateProfile(profileForm);
  };

  const handleSaveGeneral = (e: React.FormEvent) => {
    e.preventDefault();
    const res = updateSettings(generalForm);
    if (!res.ok) pushToast('error', res.error || 'Modification non autorisée.');
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>, target: 'company' | 'profile') => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      if (target === 'company') setCompanyForm((f) => ({ ...f, logoUrl: dataUrl }));
      else setProfileForm((f) => ({ ...f, avatarUrl: dataUrl }));
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Erreur d’import d’image.');
    }
  };

  const handleDownloadBackup = () => {
    const json = exportDatabaseJson();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `expert-digital-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast('success', 'Sauvegarde JSON téléchargée.');
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const res = importDatabaseJson(text);
      if (!res.ok) pushToast('error', res.error || 'Import impossible.');
    } catch {
      pushToast('error', 'Impossible de lire le fichier sélectionné.');
    }
    e.target.value = '';
  };

  const inputClass =
    'w-full h-10 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white focus:border-[#D4AF37] outline-none';
  const labelClass = 'block text-xs font-medium text-[#374151] dark:text-[#CBD5E1] mb-1.5';

  const TABS: { id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'company', label: 'Entreprise', icon: Building2 },
    { id: 'account', label: 'Compte', icon: User },
    { id: 'general', label: 'Général', icon: Globe },
    { id: 'access', label: 'Gestion des accès', icon: Shield },
    { id: 'data', label: 'Données & Supabase', icon: Database },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#111827] dark:text-white tracking-tight">
          Paramètres
        </h1>
        <p className="mt-1 text-sm text-[#6B7280] dark:text-[#94A3B8]">
          Configuration d’{db.settings.companyName}, de votre compte et des autorisations par rôle.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] w-fit">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                tab === t.id
                  ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] font-semibold'
                  : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Company Settings */}
      {tab === 'company' && (
        <form
          onSubmit={handleSaveCompany}
          className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-6 space-y-5 max-w-4xl"
        >
          <div className="flex flex-wrap items-center gap-4">
            <SafeImage
              src={companyForm.logoUrl}
              alt={companyForm.companyName}
              fallbackText={companyForm.companyName}
              className="h-16 w-16 rounded-xl shrink-0"
            />
            <div className="space-y-1">
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] cursor-pointer">
                <Upload className="h-3.5 w-3.5" />
                Changer le logo
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleLogoUpload(e, 'company')}
                  className="hidden"
                />
              </label>
              <p className="text-[11px] text-[#6B7280] dark:text-[#94A3B8]">
                Affiché dans la barre latérale et les documents.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Nom de l’entreprise</label>
              <input
                type="text"
                value={companyForm.companyName}
                onChange={(e) => setCompanyForm((f) => ({ ...f, companyName: e.target.value }))}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>E-mail professionnel</label>
              <input
                type="email"
                value={companyForm.email}
                onChange={(e) => setCompanyForm((f) => ({ ...f, email: e.target.value }))}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Téléphone</label>
              <input
                type="tel"
                value={companyForm.phone}
                onChange={(e) => setCompanyForm((f) => ({ ...f, phone: e.target.value }))}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Site web</label>
              <input
                type="url"
                value={companyForm.website}
                onChange={(e) => setCompanyForm((f) => ({ ...f, website: e.target.value }))}
                className={inputClass}
              />
            </div>
            <div className="md:col-span-2">
              <label className={labelClass}>Adresse</label>
              <input
                type="text"
                value={companyForm.address}
                onChange={(e) => setCompanyForm((f) => ({ ...f, address: e.target.value }))}
                className={inputClass}
              />
            </div>
            <div className="md:col-span-2">
              <label className={labelClass}>Description de l’entreprise</label>
              <textarea
                rows={3}
                value={companyForm.description}
                onChange={(e) => setCompanyForm((f) => ({ ...f, description: e.target.value }))}
                className="w-full p-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white outline-none focus:border-[#D4AF37]"
              />
            </div>
          </div>

          <div className="flex justify-end pt-2 border-t border-[#E5E7EB] dark:border-[#243044]">
            <button
              type="submit"
              disabled={!can('manage_settings')}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] disabled:opacity-40 text-[#111827] text-sm font-semibold"
            >
              <Save className="h-4 w-4" />
              Enregistrer
            </button>
          </div>
        </form>
      )}

      {/* Account Settings */}
      {tab === 'account' && (
        <form
          onSubmit={handleSaveProfile}
          className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-6 space-y-5 max-w-3xl"
        >
          <div className="flex flex-wrap items-center gap-4">
            <SafeImage
              src={profileForm.avatarUrl}
              alt={profileForm.fullName}
              fallbackText={profileForm.fullName}
              className="h-16 w-16 rounded-xl shrink-0"
            />
            <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              Photo de profil
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handleLogoUpload(e, 'profile')}
                className="hidden"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Nom de l’administrateur</label>
              <input
                type="text"
                value={profileForm.fullName}
                onChange={(e) => setProfileForm((f) => ({ ...f, fullName: e.target.value }))}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>E-mail</label>
              <input
                type="email"
                value={profileForm.email}
                onChange={(e) => setProfileForm((f) => ({ ...f, email: e.target.value }))}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Téléphone</label>
              <input
                type="tel"
                value={profileForm.phone}
                onChange={(e) => setProfileForm((f) => ({ ...f, phone: e.target.value }))}
                className={inputClass}
              />
            </div>
          </div>

          <div className="p-4 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#4B5563] dark:text-[#CBD5E1]">
            <p className="font-semibold text-[#111827] dark:text-white mb-1">
              Modification du mot de passe
            </p>
            <p>
              {isSupabaseReady
                ? 'Connectez-vous via Supabase Auth pour réinitialiser votre mot de passe en toute sécurité.'
                : 'En mode local, aucun mot de passe n’est stocké dans le navigateur. Configurez Supabase (onglet Données & Supabase) pour activer l’authentification complète et la gestion des mots de passe.'}
            </p>
          </div>

          <div className="flex justify-end pt-2 border-t border-[#E5E7EB] dark:border-[#243044]">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-sm font-semibold"
            >
              <Save className="h-4 w-4" />
              Mettre à jour le profil
            </button>
          </div>
        </form>
      )}

      {/* General Settings */}
      {tab === 'general' && (
        <form
          onSubmit={handleSaveGeneral}
          className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-6 space-y-5 max-w-3xl"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Devise principale</label>
              <select
                value={generalForm.currency}
                onChange={(e) =>
                  setGeneralForm((f) => ({ ...f, currency: e.target.value as CurrencyCode }))
                }
                className={inputClass}
              >
                <option value="MAD">MAD — Dirham marocain</option>
                <option value="EUR">EUR — Euro</option>
                <option value="USD">USD — Dollar US</option>
                <option value="XOF">XOF — Franc CFA</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Langue de l’interface</label>
              <select
                value={generalForm.language}
                onChange={(e) =>
                  setGeneralForm((f) => ({ ...f, language: e.target.value as 'fr' | 'en' }))
                }
                className={inputClass}
              >
                <option value="fr">Français</option>
                <option value="en">English (partiel)</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Fuseau horaire</label>
              <select
                value={generalForm.timezone}
                onChange={(e) => setGeneralForm((f) => ({ ...f, timezone: e.target.value }))}
                className={inputClass}
              >
                <option value="Africa/Casablanca">Africa/Casablanca</option>
                <option value="Europe/Paris">Europe/Paris</option>
                <option value="Africa/Dakar">Africa/Dakar</option>
                <option value="UTC">UTC</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Thème visuel</label>
              <select
                value={generalForm.theme}
                onChange={(e) =>
                  setGeneralForm((f) => ({ ...f, theme: e.target.value as 'light' | 'dark' }))
                }
                className={inputClass}
              >
                <option value="light">Clair (Blanc & Doré)</option>
                <option value="dark">Sombre (Obsidienne & Doré)</option>
              </select>
            </div>
          </div>

          <div className="space-y-3 pt-2">
            <label className="flex items-center gap-3 text-sm text-[#374151] dark:text-[#CBD5E1] cursor-pointer">
              <input
                type="checkbox"
                checked={generalForm.notificationsEnabled}
                onChange={(e) =>
                  setGeneralForm((f) => ({ ...f, notificationsEnabled: e.target.checked }))
                }
                className="rounded border-[#D1D5DB]"
              />
              Activer les notifications d’activité dans l’en-tête
            </label>
            <label className="flex items-center gap-3 text-sm text-[#374151] dark:text-[#CBD5E1] cursor-pointer">
              <input
                type="checkbox"
                checked={generalForm.compactTables}
                onChange={(e) => setGeneralForm((f) => ({ ...f, compactTables: e.target.checked }))}
                className="rounded border-[#D1D5DB]"
              />
              Mode d’affichage compact pour les tableaux
            </label>
          </div>

          <div className="flex justify-end pt-2 border-t border-[#E5E7EB] dark:border-[#243044]">
            <button
              type="submit"
              disabled={!can('manage_settings')}
              className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] disabled:opacity-40 text-[#111827] text-sm font-semibold"
            >
              <Save className="h-4 w-4" />
              Enregistrer les préférences
            </button>
          </div>
        </form>
      )}

      {/* Access & Roles */}
      {tab === 'access' && (
        <div className="space-y-5">
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#111827] dark:text-white mb-1">
                Tester un rôle d’accès
              </h2>
              <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">
                Basculez entre les rôles pour vérifier instantanément les autorisations appliquées à chaque module.
              </p>
              <div className="flex flex-wrap gap-2 mt-4">
                {(['admin', 'manager', 'employee'] as UserRole[]).map((role) => (
                  <button
                    key={role}
                    type="button"
                    onClick={() => switchRole(role)}
                    className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                      db.profile.role === role
                        ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827]'
                        : 'border border-[#E5E7EB] dark:border-[#243044] text-[#374151] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
                    }`}
                  >
                    {ROLE_LABELS[role]}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveRoute('users')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-xs font-semibold whitespace-nowrap shrink-0 self-start sm:self-center"
            >
              <UserCog className="h-3.5 w-3.5" />
              Gérer utilisateurs & permissions
            </button>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[560px]">
                <thead>
                  <tr className="border-b border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/60 text-xs font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                    <th className="py-3 px-4">Autorisation</th>
                    <th className="py-3 px-4 text-center">Administrateur</th>
                    <th className="py-3 px-4 text-center">Manager</th>
                    <th className="py-3 px-4 text-center">Employé</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937] text-sm">
                  {(Object.keys(PERMISSION_LABELS) as Permission[]).map((perm) => (
                    <tr key={perm}>
                      <td className="py-2.5 px-4 text-[#111827] dark:text-white">
                        {PERMISSION_LABELS[perm]}
                      </td>
                      {(['admin', 'manager', 'employee'] as UserRole[]).map((role) => {
                        const roleList = db.rolePermissions?.[role] ?? ROLE_PERMISSIONS[role];
                        return (
                          <td key={role} className="py-2.5 px-4 text-center">
                            {roleList.includes(perm) ? (
                              <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400 mx-auto" />
                            ) : (
                              <span className="text-[#9CA3AF]">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Data & Supabase */}
      {tab === 'data' && (
        <div className="space-y-5 max-w-4xl">
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#111827] dark:text-white">
              Sauvegarde & Gestion des données locales
            </h2>
            <p className="text-sm text-[#4B5563] dark:text-[#CBD5E1]">
              Toutes les modifications effectuées dans l’application sont persistées localement dans votre navigateur. Vous pouvez exporter une sauvegarde JSON complète ou la restaurer à tout moment.
            </p>
            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleDownloadBackup}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#111827] text-white dark:bg-[#D4AF37] dark:text-[#111827] text-xs font-semibold"
              >
                <Download className="h-3.5 w-3.5" />
                Exporter sauvegarde JSON
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
              >
                <Upload className="h-3.5 w-3.5" />
                Importer sauvegarde JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                onChange={handleImportBackup}
                className="hidden"
              />
              <button
                type="button"
                onClick={loadDemoData}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#D4AF37]/50 text-xs font-medium text-[#9A7B16] dark:text-[#D4AF37] hover:bg-[#D4AF37]/10"
              >
                <Database className="h-3.5 w-3.5" />
                Charger données d’exemple
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-red-200 dark:border-red-500/30 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Réinitialiser à zéro
              </button>
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#111827] dark:text-white">
                Import Excel / CSV & Exports PDF / Excel
              </h2>
              <p className="mt-1 text-sm text-[#4B5563] dark:text-[#CBD5E1]">
                Importez vos clients, collaborateurs, paiements, dépenses ou événements depuis Excel/CSV avec vérification automatique, et exportez vos données en classeur Excel multi-feuilles ou dossier PDF.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveRoute('dataExchange')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-xs font-semibold whitespace-nowrap shrink-0 self-start sm:self-center"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              Ouvrir Import / Export
            </button>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-6 space-y-3">
            <h2 className="text-base font-semibold text-[#111827] dark:text-white">
              Connexion PostgreSQL / Supabase
            </h2>
            <p className="text-sm text-[#4B5563] dark:text-[#CBD5E1]">
              {isSupabaseReady
                ? 'Variables d’environnement Supabase détectées. Votre client Supabase est prêt.'
                : 'Le schéma PostgreSQL complet (8 tables, clés étrangères, index, politiques RLS et buckets Storage) est prêt dans supabase/schema.sql. Consultez README_SUPABASE.md pour activer le cloud.'}
            </p>
            <div className="p-4 rounded-lg bg-[#111827] text-[#E5E7EB] font-mono text-xs overflow-x-auto leading-relaxed">
              <div>VITE_SUPABASE_URL=https://votre-projet.supabase.co</div>
              <div>VITE_SUPABASE_ANON_KEY=votre-cle-publique-anon</div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        onConfirm={resetAllData}
        title="Réinitialiser toutes les données ?"
        description="Cette action efface tous les clients, collaborateurs, projets et paiements enregistrés localement. Les 4 packs par défaut seront conservés. Pensez à exporter une sauvegarde JSON avant de continuer."
        confirmLabel="Oui, tout réinitialiser"
      />
    </div>
  );
};
