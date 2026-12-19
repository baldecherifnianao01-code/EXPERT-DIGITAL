import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Check,
  Code2,
  Eye,
  Megaphone,
  Package,
  Pencil,
  Plus,
  Power,
  Search,
  Share2,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { useAppData } from '../../hooks/useAppData.tsx';
import type { Pack, PackCategory } from '../../types/index.ts';
import { formatCurrency } from '../../utils/formatters.ts';
import { extractZodErrors, packSchema } from '../../utils/validation.ts';
import { ConfirmModal, Modal } from '../ui/Modal.tsx';
import { SafeImage } from '../ui/SafeImage.tsx';

type PackFormState = {
  code: string;
  category: PackCategory;
  title: string;
  subtitle: string;
  description: string;
  featuresText: string;
  price: string;
  billingCycle: string;
  duration: string;
  imageUrl: string;
  isActive: boolean;
};

const EMPTY_PACK_FORM: PackFormState = {
  code: '',
  category: 'OTHER',
  title: '',
  subtitle: '',
  description: '',
  featuresText: '',
  price: '',
  billingCycle: 'Mensuel',
  duration: '3 mois',
  imageUrl: '',
  isActive: true,
};

function getCategoryIcon(category: PackCategory) {
  switch (category) {
    case 'SOCIAL':
      return <Share2 className="h-5 w-5" />;
    case 'WEB':
      return <Code2 className="h-5 w-5" />;
    case 'SEO':
      return <Search className="h-5 w-5" />;
    case 'SEA':
      return <Megaphone className="h-5 w-5" />;
    default:
      return <Package className="h-5 w-5" />;
  }
}

export const PacksPage: React.FC = () => {
  const {
    db,
    can,
    addPack,
    updatePack,
    deletePack,
    setActiveRoute,
    setPendingPackForNewClient,
    pushToast,
  } = useAppData();

  const [viewingPack, setViewingPack] = useState<Pack | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingPackId, setEditingPackId] = useState<string | null>(null);
  const [form, setForm] = useState<PackFormState>(EMPTY_PACK_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [deletingPack, setDeletingPack] = useState<Pack | null>(null);

  const openCreate = () => {
    setEditingPackId(null);
    setForm({
      ...EMPTY_PACK_FORM,
      code: `PACK ${String(db.packs.length + 1).padStart(2, '0')}`,
    });
    setErrors({});
    setFormOpen(true);
  };

  const openEdit = (pack: Pack) => {
    setEditingPackId(pack.id);
    setForm({
      code: pack.code,
      category: pack.category,
      title: pack.title,
      subtitle: pack.subtitle,
      description: pack.description,
      featuresText: pack.features.join('\n'),
      price: pack.price !== null ? String(pack.price) : '',
      billingCycle: pack.billingCycle,
      duration: pack.duration,
      imageUrl: pack.imageUrl,
      isActive: pack.isActive,
    });
    setErrors({});
    setFormOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const features = form.featuresText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean);
    const priceValue = form.price.trim() === '' ? null : Number(form.price);

    const parsed = packSchema.safeParse({
      code: form.code,
      category: form.category,
      title: form.title,
      subtitle: form.subtitle,
      description: form.description,
      features,
      price: priceValue,
      billingCycle: form.billingCycle,
      duration: form.duration,
      imageUrl: form.imageUrl,
      isActive: form.isActive,
    });

    if (!parsed.success) {
      setErrors(extractZodErrors(parsed.error));
      pushToast('error', 'Veuillez corriger les informations du pack.');
      return;
    }

    const res = editingPackId ? updatePack(editingPackId, parsed.data) : addPack(parsed.data);
    if (res.ok) {
      setFormOpen(false);
      setEditingPackId(null);
    } else {
      pushToast('error', res.error || 'Action impossible.');
    }
  };

  const handleAddClientForPack = (packId: string) => {
    setPendingPackForNewClient(packId);
    setActiveRoute('clients');
  };

  const inputClass =
    'w-full h-10 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white focus:border-[#D4AF37] outline-none';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#111827] dark:text-white tracking-tight">
            Nos Packs
          </h1>
          <p className="mt-1 text-sm text-[#6B7280] dark:text-[#94A3B8]">
            Offres commerciales d’EXPERT DIGITAL · Tarifs personnalisables depuis l’administration
          </p>
        </div>
        {can('manage_packs') && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#111827] text-white hover:bg-[#1F2937] dark:bg-[#D4AF37] dark:text-[#111827] text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Nouveau pack
          </button>
        )}
      </div>

      {/* Pack Cards Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {db.packs.map((pack, idx) => {
          const clientCount = db.clients.filter((c) => c.packId === pack.id).length;
          return (
            <motion.article
              key={pack.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, delay: idx * 0.05 }}
              className={`flex flex-col rounded-xl bg-white dark:bg-[#111827] border overflow-hidden transition-colors ${
                pack.isActive
                  ? 'border-[#E5E7EB] dark:border-[#243044] hover:border-[#D4AF37]/70'
                  : 'border-[#E5E7EB]/70 dark:border-[#243044]/60 opacity-75'
              }`}
            >
              {/* Visual Header */}
              <div className="relative h-48 w-full overflow-hidden bg-[#111827]">
                <SafeImage
                  src={pack.imageUrl}
                  alt={`${pack.code} - ${pack.subtitle}`}
                  fallbackVariant="banner"
                  fallbackText={pack.code}
                  icon={getCategoryIcon(pack.category)}
                  className="h-full w-full object-cover transition-transform duration-500 hover:scale-[1.03]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#111827] via-[#111827]/45 to-transparent" />
                <div className="absolute top-3.5 left-4 right-4 flex items-center justify-between">
                  <span className="text-[11px] font-mono font-semibold tracking-[0.14em] text-[#D4AF37]">
                    {pack.code}
                  </span>
                  <span
                    className={`text-[11px] font-semibold ${
                      pack.isActive ? 'text-emerald-300' : 'text-red-300'
                    }`}
                  >
                    {pack.isActive ? 'Actif' : 'Désactivé'}
                  </span>
                </div>
                <div className="absolute bottom-4 left-4 right-4">
                  <h2 className="text-lg font-bold text-white leading-tight">{pack.title}</h2>
                  <p className="text-xs text-[#D4AF37] mt-0.5">{pack.subtitle}</p>
                </div>
              </div>

              {/* Body */}
              <div className="flex-1 flex flex-col p-6 space-y-5">
                <p className="text-sm text-[#4B5563] dark:text-[#CBD5E1] leading-relaxed">
                  {pack.description}
                </p>

                {/* Price & duration bar */}
                <div className="flex flex-wrap items-end justify-between gap-4 py-3.5 border-y border-[#E5E7EB] dark:border-[#243044]">
                  <div>
                    <p className="text-[11px] text-[#6B7280] dark:text-[#94A3B8]">
                      Tarif ({pack.billingCycle})
                    </p>
                    {pack.price !== null ? (
                      <p className="text-xl font-mono font-bold text-[#111827] dark:text-white tabular-nums">
                        {formatCurrency(pack.price, db.settings.currency)}
                      </p>
                    ) : (
                      <p className="text-sm font-semibold text-[#9A7B16] dark:text-[#D4AF37]">
                        Sur devis / À définir
                      </p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-[#6B7280] dark:text-[#94A3B8]">Durée</p>
                    <p className="text-sm font-medium text-[#111827] dark:text-white">
                      {pack.duration}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] text-[#6B7280] dark:text-[#94A3B8]">Clients liés</p>
                    <p className="text-sm font-mono font-semibold text-[#111827] dark:text-white tabular-nums">
                      {clientCount}
                    </p>
                  </div>
                </div>

                {/* Features preview */}
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-xs text-[#374151] dark:text-[#CBD5E1]">
                  {pack.features.slice(0, 6).map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="h-3.5 w-3.5 text-[#D4AF37] shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
                {pack.features.length > 6 && (
                  <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">
                    + {pack.features.length - 6} autre(s) prestation(s) incluse(s)
                  </p>
                )}

                {/* Actions */}
                <div className="mt-auto pt-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setViewingPack(pack)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors whitespace-nowrap"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Voir les détails
                    </button>
                    {can('manage_clients') && (
                      <button
                        type="button"
                        onClick={() => handleAddClientForPack(pack.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-xs font-semibold transition-colors whitespace-nowrap"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        Ajouter un client
                      </button>
                    )}
                  </div>

                  {can('manage_packs') && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updatePack(pack.id, { isActive: !pack.isActive })}
                        title={pack.isActive ? 'Désactiver ce pack' : 'Activer ce pack'}
                        className="p-2 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                      >
                        <Power className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(pack)}
                        title="Modifier le pack et le tarif"
                        className="p-2 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#D4AF37]/15 hover:text-[#9A7B16] dark:hover:text-[#D4AF37]"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletingPack(pack)}
                        title="Supprimer ce pack"
                        className="p-2 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-red-50 dark:hover:bg-red-500/15 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </motion.article>
          );
        })}
      </div>

      {/* Pack Details Modal */}
      <Modal
        open={Boolean(viewingPack)}
        onClose={() => setViewingPack(null)}
        title={viewingPack ? `${viewingPack.code} – ${viewingPack.title}` : 'Détails du pack'}
        subtitle={viewingPack?.subtitle}
        size="md"
      >
        {viewingPack && (
          <div className="space-y-5">
            <p className="text-sm text-[#4B5563] dark:text-[#CBD5E1] leading-relaxed">
              {viewingPack.description}
            </p>
            <div className="grid grid-cols-2 gap-4 py-3 border-y border-[#E5E7EB] dark:border-[#243044]">
              <div>
                <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Tarif personnalisé</p>
                <p className="text-base font-mono font-bold text-[#111827] dark:text-[#D4AF37] tabular-nums">
                  {viewingPack.price !== null
                    ? formatCurrency(viewingPack.price, db.settings.currency)
                    : 'Sur devis / À définir'}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Durée & facturation</p>
                <p className="text-sm font-medium text-[#111827] dark:text-white">
                  {viewingPack.duration} · {viewingPack.billingCycle}
                </p>
              </div>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-[#111827] dark:text-white mb-3">
                Liste complète des prestations incluses ({viewingPack.features.length})
              </h3>
              <ul className="space-y-2">
                {viewingPack.features.map((feat) => (
                  <li
                    key={feat}
                    className="flex items-start gap-2.5 text-sm text-[#374151] dark:text-[#CBD5E1]"
                  >
                    <Check className="h-4 w-4 text-[#D4AF37] shrink-0 mt-0.5" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="pt-3 flex items-center justify-end gap-2">
              {can('manage_packs') && (
                <button
                  type="button"
                  onClick={() => {
                    const p = viewingPack;
                    setViewingPack(null);
                    openEdit(p);
                  }}
                  className="px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white"
                >
                  Modifier le tarif / contenu
                </button>
              )}
              {can('manage_clients') && (
                <button
                  type="button"
                  onClick={() => {
                    const id = viewingPack.id;
                    setViewingPack(null);
                    handleAddClientForPack(id);
                  }}
                  className="px-4 py-2 rounded-lg bg-[#D4AF37] text-[#111827] text-xs font-semibold"
                >
                  Ajouter un client à ce pack
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Edit / Create Pack Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingPackId ? 'Modifier le pack' : 'Créer un nouveau pack'}
        subtitle="Personnalisez librement le tarif, la durée et la liste des prestations."
        size="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#CBD5E1] mb-1">
                Code *
              </label>
              <input
                type="text"
                value={form.code}
                onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                className={inputClass}
              />
              {errors.code && <p className="mt-1 text-xs text-red-600">{errors.code}</p>}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#CBD5E1] mb-1">
                Catégorie
              </label>
              <select
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value as PackCategory }))}
                className={inputClass}
              >
                <option value="SOCIAL">Réseaux sociaux</option>
                <option value="WEB">Création web</option>
                <option value="SEO">SEO</option>
                <option value="SEA">SEA</option>
                <option value="OTHER">Autre</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#CBD5E1] mb-1">
                Tarif ({db.settings.currency}) — vide = Sur devis
              </label>
              <input
                type="number"
                min="0"
                step="100"
                value={form.price}
                onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
                placeholder="À personnaliser"
                className={`${inputClass} font-mono`}
              />
              {errors.price && <p className="mt-1 text-xs text-red-600">{errors.price}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#CBD5E1] mb-1">
                Titre commercial *
              </label>
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                className={inputClass}
              />
              {errors.title && <p className="mt-1 text-xs text-red-600">{errors.title}</p>}
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#CBD5E1] mb-1">
                Sous-titre *
              </label>
              <input
                type="text"
                value={form.subtitle}
                onChange={(e) => setForm((f) => ({ ...f, subtitle: e.target.value }))}
                className={inputClass}
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#CBD5E1] mb-1">
                Facturation
              </label>
              <input
                type="text"
                value={form.billingCycle}
                onChange={(e) => setForm((f) => ({ ...f, billingCycle: e.target.value }))}
                className={inputClass}
                placeholder="Mensuel, Forfait, Trimestriel..."
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#374151] dark:text-[#CBD5E1] mb-1">
                Durée
              </label>
              <input
                type="text"
                value={form.duration}
                onChange={(e) => setForm((f) => ({ ...f, duration: e.target.value }))}
                className={inputClass}
                placeholder="Ex. 3 mois minimum"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#374151] dark:text-[#CBD5E1] mb-1">
              Description *
            </label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              className="w-full p-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm outline-none focus:border-[#D4AF37]"
            />
            {errors.description && <p className="mt-1 text-xs text-red-600">{errors.description}</p>}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#374151] dark:text-[#CBD5E1] mb-1">
              Prestations incluses (une par ligne) *
            </label>
            <textarea
              rows={6}
              value={form.featuresText}
              onChange={(e) => setForm((f) => ({ ...f, featuresText: e.target.value }))}
              className="w-full p-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm outline-none focus:border-[#D4AF37]"
            />
            {errors.features && <p className="mt-1 text-xs text-red-600">{errors.features}</p>}
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-[#374151] dark:text-[#CBD5E1] cursor-pointer">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
              className="rounded border-[#D1D5DB] text-[#D4AF37] focus:ring-[#D4AF37]"
            />
            Pack actif et commercialisable
          </label>

          <div className="pt-3 flex items-center justify-end gap-2 border-t border-[#E5E7EB] dark:border-[#243044]">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-sm font-medium text-[#374151] dark:text-[#E5E7EB]"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-sm font-semibold"
            >
              Enregistrer
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(deletingPack)}
        onClose={() => setDeletingPack(null)}
        onConfirm={() => {
          if (deletingPack) deletePack(deletingPack.id);
        }}
        title="Supprimer ce pack ?"
        description={
          deletingPack
            ? `Voulez-vous vraiment supprimer « ${deletingPack.title} » ? Les clients associés resteront conservés sans pack attribué.`
            : ''
        }
      />
    </div>
  );
};
