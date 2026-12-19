import { z } from 'zod';

const emailSchema = z
  .string()
  .trim()
  .min(1, 'L’adresse e-mail est requise.')
  .email('Format d’adresse e-mail invalide.');

const phoneSchema = z
  .string()
  .trim()
  .min(6, 'Le numéro de téléphone doit contenir au moins 6 caractères.');

export const employeeSchema = z.object({
  firstName: z.string().trim().min(2, 'Le prénom est requis (2 caractères min.).'),
  lastName: z.string().trim().min(2, 'Le nom est requis (2 caractères min.).'),
  gender: z.enum(['Homme', 'Femme', 'Autre']),
  birthDate: z.string().optional().default(''),
  address: z.string().optional().default(''),
  phone: phoneSchema,
  email: emailSchema,
  position: z.string().trim().min(2, 'Le poste occupé est requis.'),
  department: z.string().trim().min(2, 'Le département est requis.'),
  hireDate: z.string().min(1, 'La date de recrutement est requise.'),
  contractType: z.enum(['CDI', 'CDD', 'Freelance', 'Stage', 'Temps partiel']),
  monthlySalary: z.coerce
    .number()
    .finite()
    .min(0, 'Le salaire mensuel doit être positif ou nul.'),
  status: z.enum(['Actif', 'En congé', 'Suspendu', 'Départ']),
  notes: z.string().optional().default(''),
  avatarUrl: z.string().optional().default(''),
});

export const clientSchema = z.object({
  firstName: z.string().trim().min(2, 'Le prénom est requis.'),
  lastName: z.string().trim().min(2, 'Le nom est requis.'),
  companyName: z.string().trim().min(2, 'Le nom de l’entreprise est requis.'),
  industry: z.string().trim().min(2, 'Le secteur d’activité est requis.'),
  phone: phoneSchema,
  email: emailSchema,
  address: z.string().optional().default(''),
  city: z.string().trim().min(2, 'La ville est requise.'),
  country: z.string().trim().min(2, 'Le pays est requis.'),
  packId: z.string().nullable().default(null),
  contractStartDate: z.string().min(1, 'La date de début est requise.'),
  contractEndDate: z.string().optional().default(''),
  contractAmount: z.coerce
    .number()
    .finite()
    .min(0, 'Le montant du contrat doit être positif ou nul.'),
  paymentMethod: z.enum([
    'Virement bancaire',
    'Chèque',
    'Espèces',
    'Carte bancaire',
    'Paiement en ligne',
  ]),
  paymentStatus: z.enum(['Payé', 'Partiel', 'En attente', 'Impayé']),
  status: z.enum(['Prospect', 'Actif', 'En attente', 'Inactif']),
  notes: z.string().optional().default(''),
  logoUrl: z.string().optional().default(''),
});

export const packSchema = z.object({
  code: z.string().trim().min(2, 'Le code est requis.'),
  category: z.enum(['SOCIAL', 'WEB', 'SEO', 'SEA', 'OTHER']),
  title: z.string().trim().min(2, 'Le titre du pack est requis.'),
  subtitle: z.string().trim().min(2, 'Le sous-titre est requis.'),
  description: z.string().trim().min(10, 'La description doit être plus détaillée.'),
  features: z.array(z.string().trim().min(1)).min(1, 'Ajoutez au moins une prestation.'),
  price: z
    .union([z.number().finite().min(0, 'Le tarif doit être positif.'), z.null()])
    .default(null),
  billingCycle: z.string().trim().min(2, 'La périodicité est requise.'),
  duration: z.string().trim().min(2, 'La durée est requise.'),
  imageUrl: z.string().optional().default(''),
  isActive: z.boolean().default(true),
});

export const projectSchema = z.object({
  title: z.string().trim().min(2, 'Le titre du projet est requis.'),
  clientId: z.string().min(1, 'Veuillez sélectionner un client.'),
  packId: z.string().nullable().default(null),
  assignedEmployeeId: z.string().nullable().default(null),
  status: z.enum(['En attente', 'En cours', 'Terminé', 'Annulé']),
  startDate: z.string().min(1, 'La date de début est requise.'),
  dueDate: z.string().optional().default(''),
  budget: z.coerce.number().finite().min(0, 'Le budget doit être positif ou nul.'),
  description: z.string().optional().default(''),
});

export const paymentSchema = z.object({
  clientId: z.string().min(1, 'Veuillez sélectionner un client.'),
  packId: z.string().nullable().default(null),
  invoiceId: z.string().nullable().optional().default(null),
  amount: z.coerce.number().finite().positive('Le montant doit être supérieur à 0.'),
  paymentDate: z.string().min(1, 'La date du paiement est requise.'),
  paymentMethod: z.enum([
    'Virement bancaire',
    'Chèque',
    'Espèces',
    'Carte bancaire',
    'Paiement en ligne',
  ]),
  status: z.enum(['Payé', 'Partiel', 'En attente', 'Impayé']),
  notes: z.string().optional().default(''),
});

export const calendarEventSchema = z
  .object({
    title: z.string().trim().min(2, 'Le titre de l’événement est requis (2 caractères min.).'),
    type: z.enum(['Rendez-vous', 'Réunion', 'Échéance']),
    status: z.enum(['Planifié', 'Confirmé', 'Terminé', 'Annulé']),
    date: z.string().min(1, 'La date est requise.'),
    startTime: z.string().optional().default('09:00'),
    endTime: z.string().optional().default('10:00'),
    allDay: z.boolean().default(false),
    location: z.string().trim().optional().default(''),
    clientId: z.string().nullable().default(null),
    employeeId: z.string().nullable().default(null),
    projectId: z.string().nullable().default(null),
    description: z.string().trim().optional().default(''),
  })
  .refine(
    (data) => data.allDay || !data.startTime || !data.endTime || data.endTime >= data.startTime,
    {
      message: 'L’heure de fin doit être postérieure à l’heure de début.',
      path: ['endTime'],
    },
  );

export const quoteLineItemSchema = z.object({
  id: z.string().min(1),
  description: z.string().trim().min(2, 'La désignation est requise.'),
  details: z.string().optional().default(''),
  quantity: z.coerce.number().finite().positive('La quantité doit être supérieure à 0.'),
  unitPrice: z.coerce.number().finite().min(0, 'Le prix unitaire doit être positif ou nul.'),
  discountPercent: z.coerce
    .number()
    .finite()
    .min(0, 'Remise min. 0 %.')
    .max(100, 'Remise max. 100 %.'),
});

export const quoteSchema = z
  .object({
    title: z.string().trim().min(2, 'L’objet du devis est requis.'),
    clientId: z.string().nullable().default(null),
    clientName: z.string().trim().min(2, 'Le nom du contact ou client est requis.'),
    clientCompany: z.string().trim().optional().default(''),
    clientEmail: z
      .string()
      .trim()
      .refine((v) => !v || z.string().email().safeParse(v).success, 'E-mail client invalide.')
      .default(''),
    clientPhone: z.string().trim().optional().default(''),
    clientAddress: z.string().trim().optional().default(''),
    issueDate: z.string().min(1, 'La date d’émission est requise.'),
    validUntil: z.string().min(1, 'La date de validité est requise.'),
    status: z.enum(['Brouillon', 'Envoyé', 'Accepté', 'Refusé', 'Expiré']),
    items: z.array(quoteLineItemSchema).min(1, 'Ajoutez au moins une ligne de prestation.'),
    globalDiscountPercent: z.coerce
      .number()
      .finite()
      .min(0, 'Remise globale min. 0 %.')
      .max(100, 'Remise globale max. 100 %.'),
    taxRate: z.coerce
      .number()
      .finite()
      .min(0, 'TVA min. 0 %.')
      .max(100, 'TVA max. 100 %.'),
    notes: z.string().optional().default(''),
    terms: z.string().optional().default(''),
  })
  .refine((d) => !d.issueDate || !d.validUntil || d.validUntil >= d.issueDate, {
    message: 'La date de validité doit être postérieure ou égale à la date d’émission.',
    path: ['validUntil'],
  });

export const invoiceSchema = z
  .object({
    title: z.string().trim().min(2, 'L’objet de la facture est requis.'),
    quoteId: z.string().nullable().default(null),
    clientId: z.string().nullable().default(null),
    clientName: z.string().trim().min(2, 'Le nom du client est requis.'),
    clientCompany: z.string().trim().optional().default(''),
    clientEmail: z
      .string()
      .trim()
      .refine((v) => !v || z.string().email().safeParse(v).success, 'E-mail client invalide.')
      .default(''),
    clientPhone: z.string().trim().optional().default(''),
    clientAddress: z.string().trim().optional().default(''),
    clientIce: z.string().trim().optional().default(''),
    issueDate: z.string().min(1, 'La date d’émission est requise.'),
    dueDate: z.string().min(1, 'La date d’échéance est requise.'),
    status: z.enum([
      'Brouillon',
      'Émise',
      'Partiellement payée',
      'Payée',
      'En retard',
      'Annulée',
    ]),
    items: z.array(quoteLineItemSchema).min(1, 'Ajoutez au moins une ligne de facturation.'),
    globalDiscountPercent: z.coerce
      .number()
      .finite()
      .min(0, 'Remise globale min. 0 %.')
      .max(100, 'Remise globale max. 100 %.'),
    taxRate: z.coerce
      .number()
      .finite()
      .min(0, 'TVA min. 0 %.')
      .max(100, 'TVA max. 100 %.'),
    amountPaid: z.coerce.number().finite().min(0, 'Le montant payé doit être positif ou nul.'),
    paymentMethod: z.enum([
      'Virement bancaire',
      'Chèque',
      'Espèces',
      'Carte bancaire',
      'Paiement en ligne',
    ]),
    notes: z.string().optional().default(''),
    terms: z.string().optional().default(''),
  })
  .refine((d) => !d.issueDate || !d.dueDate || d.dueDate >= d.issueDate, {
    message: 'La date d’échéance doit être postérieure ou égale à la date d’émission.',
    path: ['dueDate'],
  });

export const expenseSchema = z.object({
  title: z.string().trim().min(2, 'Le libellé de la dépense est requis.'),
  category: z.enum([
    'Salaires & Charges',
    'Logiciels & SaaS',
    'Publicité & Marketing',
    'Loyer & Bureaux',
    'Matériel & Équipement',
    'Sous-traitance & Freelance',
    'Impôts & Taxes',
    'Déplacements & Repas',
    'Banque & Frais',
    'Autre',
  ]),
  amount: z.coerce.number().finite().positive('Le montant doit être supérieur à 0.'),
  expenseDate: z.string().min(1, 'La date est requise.'),
  paymentMethod: z.enum([
    'Virement bancaire',
    'Chèque',
    'Espèces',
    'Carte bancaire',
    'Paiement en ligne',
  ]),
  status: z.enum(['Payée', 'À payer', 'Annulée']),
  recurrence: z.enum(['Ponctuelle', 'Mensuelle', 'Trimestrielle', 'Annuelle']),
  vendor: z.string().trim().optional().default(''),
  employeeId: z.string().nullable().optional().default(null),
  notes: z.string().optional().default(''),
});

export const revenueEntrySchema = z.object({
  title: z.string().trim().min(2, 'Le libellé du revenu est requis.'),
  category: z.enum([
    'Prestation ponctuelle',
    'Commission & Affiliation',
    'Formation & Coaching',
    'Subvention / Aide',
    'Autre revenu',
  ]),
  amount: z.coerce.number().finite().positive('Le montant doit être supérieur à 0.'),
  revenueDate: z.string().min(1, 'La date est requise.'),
  paymentMethod: z.enum([
    'Virement bancaire',
    'Chèque',
    'Espèces',
    'Carte bancaire',
    'Paiement en ligne',
  ]),
  status: z.enum(['Encaissé', 'En attente', 'Annulé']),
  source: z.string().trim().optional().default(''),
  notes: z.string().optional().default(''),
});

export const storedDocumentSchema = z.object({
  title: z.string().trim().min(2, 'Le titre du document est requis (2 caractères min.).'),
  category: z.enum([
    'Contrats',
    'Devis',
    'Factures',
    'Fichiers clients',
    'Livrables',
    'Administratif',
  ]),
  status: z.enum(['Actif', 'Brouillon', 'Signé', 'Archivé']),
  clientId: z.string().nullable().default(null),
  projectId: z.string().nullable().default(null),
  quoteId: z.string().nullable().default(null),
  invoiceId: z.string().nullable().default(null),
  externalUrl: z
    .string()
    .trim()
    .refine((v) => {
      if (!v) return true;
      try {
        const parsed = new URL(v);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        return false;
      }
    }, 'L’URL doit commencer par https:// ou http://.')
    .default(''),
  tags: z.array(z.string().trim().min(1)).default([]),
  notes: z.string().optional().default(''),
});

export const appUserSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Le nom complet est requis (2 caractères min.).'),
    email: emailSchema,
    phone: z.string().trim().optional().default(''),
    role: z.enum(['admin', 'manager', 'employee']),
    status: z.enum(['Actif', 'Invité', 'Suspendu']),
    department: z.string().trim().optional().default(''),
    jobTitle: z.string().trim().optional().default(''),
    employeeId: z.string().nullable().optional().default(null),
    avatarUrl: z.string().optional().default(''),
    password: z.string().optional().default(''),
    confirmPassword: z.string().optional().default(''),
  })
  .refine(
    (data) => !data.password || data.password.length >= 6,
    {
      message: 'Le code / mot de passe doit contenir au moins 6 caractères.',
      path: ['password'],
    },
  )
  .refine(
    (data) => !data.password || data.password === data.confirmPassword,
    {
      message: 'Les deux saisies du mot de passe ne correspondent pas.',
      path: ['confirmPassword'],
    },
  );

export function extractZodErrors(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.');
    if (key && !result[key]) {
      result[key] = issue.message;
    }
  }
  return result;
}
