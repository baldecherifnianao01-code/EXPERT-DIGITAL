import type { Permission } from '../types/index.ts';

export const PERMISSION_LABELS: Record<Permission, string> = {
  manage_employees: 'Ajouter / modifier le personnel',
  delete_employees: 'Supprimer un collaborateur',
  manage_clients: 'Ajouter / modifier les clients',
  delete_clients: 'Supprimer un client',
  manage_packs: 'Gérer les packs et tarifs',
  manage_projects: 'Gérer les projets',
  manage_payments: 'Gérer les paiements',
  manage_events: 'Créer / modifier le calendrier',
  delete_events: 'Supprimer un événement',
  manage_quotes: 'Créer / modifier les devis',
  delete_quotes: 'Supprimer un devis',
  manage_invoices: 'Créer / modifier les factures',
  delete_invoices: 'Supprimer une facture',
  manage_finances: 'Gérer les revenus et dépenses',
  delete_finances: 'Supprimer une écriture financière',
  manage_documents: 'Importer / organiser les documents',
  delete_documents: 'Supprimer un document du stockage',
  export_reports: 'Exporter les rapports',
  manage_users: 'Gérer les utilisateurs et rôles',
  manage_settings: 'Modifier les paramètres globaux',
  view_salaries: 'Consulter les salaires',
  view_financials: 'Consulter les données financières',
};

export const ADMIN_ONLY_PERMISSIONS: Permission[] = ['manage_users', 'manage_settings'];

export const PERMISSION_GROUPS: { label: string; permissions: Permission[] }[] = [
  {
    label: 'Équipe & CRM',
    permissions: [
      'manage_employees',
      'delete_employees',
      'view_salaries',
      'manage_clients',
      'delete_clients',
      'manage_packs',
      'manage_projects',
    ],
  },
  {
    label: 'Opérations & Documents',
    permissions: ['manage_events', 'delete_events', 'manage_documents', 'delete_documents'],
  },
  {
    label: 'Commercial & Finance',
    permissions: [
      'manage_quotes',
      'delete_quotes',
      'manage_invoices',
      'delete_invoices',
      'manage_payments',
      'manage_finances',
      'delete_finances',
      'view_financials',
      'export_reports',
    ],
  },
  {
    label: 'Administration système',
    permissions: ['manage_users', 'manage_settings'],
  },
];
