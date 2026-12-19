import React from 'react';
import { CheckCircle2, Clock, PauseCircle, XCircle, Circle } from 'lucide-react';

const STATUS_STYLE: Record<string, { text: string; icon: React.ReactNode }> = {
  Actif: {
    text: 'text-emerald-700 dark:text-emerald-400',
    icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />,
  },
  Payé: {
    text: 'text-emerald-700 dark:text-emerald-400',
    icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />,
  },
  Terminé: {
    text: 'text-emerald-700 dark:text-emerald-400',
    icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />,
  },
  Confirmé: {
    text: 'text-emerald-700 dark:text-emerald-400',
    icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />,
  },
  Accepté: {
    text: 'text-emerald-700 dark:text-emerald-400',
    icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />,
  },
  Envoyé: {
    text: 'text-[#9A7B16] dark:text-[#D4AF37]',
    icon: <Clock className="h-3.5 w-3.5 shrink-0" />,
  },
  Brouillon: {
    text: 'text-[#4B5563] dark:text-[#CBD5E1]',
    icon: <Circle className="h-3 w-3 shrink-0" />,
  },
  Refusé: {
    text: 'text-red-700 dark:text-red-400',
    icon: <XCircle className="h-3.5 w-3.5 shrink-0" />,
  },
  Expiré: {
    text: 'text-amber-700 dark:text-amber-400',
    icon: <PauseCircle className="h-3.5 w-3.5 shrink-0" />,
  },
  Planifié: {
    text: 'text-[#9A7B16] dark:text-[#D4AF37]',
    icon: <Clock className="h-3.5 w-3.5 shrink-0" />,
  },
  'En cours': {
    text: 'text-[#9A7B16] dark:text-[#D4AF37]',
    icon: <Clock className="h-3.5 w-3.5 shrink-0" />,
  },
  'En attente': {
    text: 'text-amber-700 dark:text-amber-400',
    icon: <Clock className="h-3.5 w-3.5 shrink-0" />,
  },
  'En congé': {
    text: 'text-amber-700 dark:text-amber-400',
    icon: <PauseCircle className="h-3.5 w-3.5 shrink-0" />,
  },
  Partiel: {
    text: 'text-amber-700 dark:text-amber-400',
    icon: <Clock className="h-3.5 w-3.5 shrink-0" />,
  },
  Prospect: {
    text: 'text-[#4B5563] dark:text-[#CBD5E1]',
    icon: <Circle className="h-3 w-3 shrink-0" />,
  },
  Inactif: {
    text: 'text-[#6B7280] dark:text-[#94A3B8]',
    icon: <PauseCircle className="h-3.5 w-3.5 shrink-0" />,
  },
  Suspendu: {
    text: 'text-red-700 dark:text-red-400',
    icon: <XCircle className="h-3.5 w-3.5 shrink-0" />,
  },
  Départ: {
    text: 'text-red-700 dark:text-red-400',
    icon: <XCircle className="h-3.5 w-3.5 shrink-0" />,
  },
  Impayé: {
    text: 'text-red-700 dark:text-red-400',
    icon: <XCircle className="h-3.5 w-3.5 shrink-0" />,
  },
  Annulé: {
    text: 'text-red-700 dark:text-red-400',
    icon: <XCircle className="h-3.5 w-3.5 shrink-0" />,
  },
  Payée: {
    text: 'text-emerald-700 dark:text-emerald-400',
    icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />,
  },
  Émise: {
    text: 'text-[#9A7B16] dark:text-[#D4AF37]',
    icon: <Clock className="h-3.5 w-3.5 shrink-0" />,
  },
  'Partiellement payée': {
    text: 'text-amber-700 dark:text-amber-400',
    icon: <Clock className="h-3.5 w-3.5 shrink-0" />,
  },
  'En retard': {
    text: 'text-red-700 dark:text-red-400',
    icon: <XCircle className="h-3.5 w-3.5 shrink-0" />,
  },
  Annulée: {
    text: 'text-red-700 dark:text-red-400',
    icon: <XCircle className="h-3.5 w-3.5 shrink-0" />,
  },
  'À payer': {
    text: 'text-amber-700 dark:text-amber-400',
    icon: <Clock className="h-3.5 w-3.5 shrink-0" />,
  },
  Encaissé: {
    text: 'text-emerald-700 dark:text-emerald-400',
    icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />,
  },
  Signé: {
    text: 'text-emerald-700 dark:text-emerald-400',
    icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />,
  },
  Archivé: {
    text: 'text-[#6B7280] dark:text-[#94A3B8]',
    icon: <PauseCircle className="h-3.5 w-3.5 shrink-0" />,
  },
  Invité: {
    text: 'text-[#9A7B16] dark:text-[#D4AF37]',
    icon: <Clock className="h-3.5 w-3.5 shrink-0" />,
  },
  Validé: {
    text: 'text-emerald-700 dark:text-emerald-400',
    icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />,
  },
  Programmé: {
    text: 'text-[#9A7B16] dark:text-[#D4AF37]',
    icon: <Clock className="h-3.5 w-3.5 shrink-0" />,
  },
  Publié: {
    text: 'text-emerald-700 dark:text-emerald-400',
    icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />,
  },
  Valide: {
    text: 'text-emerald-700 dark:text-emerald-400',
    icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />,
  },
  'Mise à jour': {
    text: 'text-[#9A7B16] dark:text-[#D4AF37]',
    icon: <Clock className="h-3.5 w-3.5 shrink-0" />,
  },
  Doublon: {
    text: 'text-amber-700 dark:text-amber-400',
    icon: <PauseCircle className="h-3.5 w-3.5 shrink-0" />,
  },
  Erreur: {
    text: 'text-red-700 dark:text-red-400',
    icon: <XCircle className="h-3.5 w-3.5 shrink-0" />,
  },
  'À faire': {
    text: 'text-amber-700 dark:text-amber-400',
    icon: <Clock className="h-3.5 w-3.5 shrink-0" />,
  },
  Terminée: {
    text: 'text-emerald-700 dark:text-emerald-400',
    icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />,
  },
  Critique: {
    text: 'text-red-700 dark:text-red-400',
    icon: <XCircle className="h-3.5 w-3.5 shrink-0" />,
  },
  Attention: {
    text: 'text-amber-700 dark:text-amber-400',
    icon: <Clock className="h-3.5 w-3.5 shrink-0" />,
  },
  Info: {
    text: 'text-[#9A7B16] dark:text-[#D4AF37]',
    icon: <Circle className="h-3 w-3 shrink-0" />,
  },
};

export const StatusLabel: React.FC<{ status: string }> = ({ status }) => {
  const style = STATUS_STYLE[status] || {
    text: 'text-[#4B5563] dark:text-[#CBD5E1]',
    icon: <Circle className="h-3 w-3 shrink-0" />,
  };

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${style.text}`}>
      {style.icon}
      <span>{status}</span>
    </span>
  );
};
