import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowLeftRight,
  FileSpreadsheet,
  FileText,
  Printer,
} from 'lucide-react';
import { useAppData } from '../../hooks/useAppData.tsx';
import {
  exportToExcel,
  exportToPDF,
  formatCurrency,
  formatDate,
  formatMonthLabel,
  getMonthKey,
} from '../../utils/formatters.ts';

type ReportType =
  | 'general'
  | 'clients'
  | 'employees'
  | 'financial'
  | 'packs'
  | 'payments'
  | 'monthly';

const REPORT_OPTIONS: { id: ReportType; label: string; description: string }[] = [
  {
    id: 'general',
    label: 'Rapport général',
    description: 'Vue consolidée des activités, équipes, clients et finances.',
  },
  {
    id: 'clients',
    label: 'Rapport des clients',
    description: 'Portefeuille clients, contrats souscrits et statuts.',
  },
  {
    id: 'employees',
    label: 'Rapport du personnel',
    description: 'Effectifs par département, types de contrats et masse salariale.',
  },
  {
    id: 'financial',
    label: 'Rapport financier',
    description: 'Synthèse contractée vs encaissée et soldes restants.',
  },
  {
    id: 'packs',
    label: 'Ventes par pack',
    description: 'Volume de clients et revenus générés par offre.',
  },
  {
    id: 'payments',
    label: 'Rapport des paiements',
    description: 'Journal détaillé des encaissements et modes de règlement.',
  },
  {
    id: 'monthly',
    label: 'Performances mensuelles',
    description: 'Évolution mensuelle des clients, contrats et paiements.',
  },
];

export const ReportsPage: React.FC = () => {
  const { db, can, setActiveRoute, logActivity, pushToast } = useAppData();
  const [reportType, setReportType] = useState<ReportType>('general');
  const [dateStart, setDateStart] = useState('');
  const [dateEnd, setDateEnd] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  const currency = db.settings.currency;
  const isDark = db.settings.theme === 'dark';

  const filteredClients = useMemo(() => {
    return db.clients.filter((c) => {
      if (dateStart && c.contractStartDate < dateStart) return false;
      if (dateEnd && c.contractStartDate > dateEnd) return false;
      if (categoryFilter !== 'ALL') {
        const pack = db.packs.find((p) => p.id === c.packId);
        if (!pack || pack.category !== categoryFilter) return false;
      }
      return true;
    });
  }, [db.clients, db.packs, dateStart, dateEnd, categoryFilter]);

  const filteredPayments = useMemo(() => {
    return db.payments.filter((p) => {
      if (dateStart && p.paymentDate < dateStart) return false;
      if (dateEnd && p.paymentDate > dateEnd) return false;
      if (categoryFilter !== 'ALL') {
        const pack = db.packs.find((pk) => pk.id === p.packId);
        if (!pack || pack.category !== categoryFilter) return false;
      }
      return true;
    });
  }, [db.payments, db.packs, dateStart, dateEnd, categoryFilter]);

  const filteredEmployees = useMemo(() => {
    return db.employees.filter((e) => {
      if (dateStart && e.hireDate < dateStart) return false;
      if (dateEnd && e.hireDate > dateEnd) return false;
      return true;
    });
  }, [db.employees, dateStart, dateEnd]);

  const reportPayload = useMemo(() => {
    const totalContracted = filteredClients.reduce((s, c) => s + c.contractAmount, 0);
    const totalPaid = filteredPayments
      .filter((p) => p.status === 'Payé')
      .reduce((s, p) => s + p.amount, 0);
    const totalPayroll = filteredEmployees
      .filter((e) => e.status !== 'Départ')
      .reduce((s, e) => s + e.monthlySalary, 0);

    switch (reportType) {
      case 'general':
        return {
          title: 'Rapport général de l’entreprise',
          summary: [
            { label: 'Clients filtrés', value: String(filteredClients.length) },
            { label: 'Collaborateurs', value: String(filteredEmployees.length) },
            { label: 'CA Encaissé', value: formatCurrency(totalPaid, currency) },
            { label: 'Projets actifs', value: String(db.projects.filter((p) => p.status === 'En cours').length) },
          ],
          headers: ['Indicateur', 'Valeur', 'Détail'],
          rows: [
            ['Clients totaux', filteredClients.length, `${filteredClients.filter((c) => c.status === 'Actif').length} actif(s)`],
            ['Collaborateurs', filteredEmployees.length, `${filteredEmployees.filter((e) => e.status === 'Actif').length} en poste`],
            ['Packs actifs', db.packs.filter((p) => p.isActive).length, `sur ${db.packs.length} pack(s)`],
            ['Montant total des contrats', formatCurrency(totalContracted, currency), 'Contrats enregistrés'],
            ['Paiements encaissés', formatCurrency(totalPaid, currency), `${filteredPayments.filter((p) => p.status === 'Payé').length} transaction(s)`],
            ['Reste à encaisser', formatCurrency(Math.max(0, totalContracted - totalPaid), currency), 'Différence contracté / encaissé'],
            ['Projets en cours', db.projects.filter((p) => p.status === 'En cours').length, `${db.projects.filter((p) => p.status === 'Terminé').length} terminé(s)`],
            ...(can('view_salaries')
              ? [['Masse salariale mensuelle', formatCurrency(totalPayroll, currency), 'Collaborateurs actifs']]
              : []),
          ] as (string | number)[][],
          chartData: [
            { name: 'Contracté', value: totalContracted },
            { name: 'Encaissé', value: totalPaid },
            { name: 'Solde', value: Math.max(0, totalContracted - totalPaid) },
          ],
          chartLabel: currency,
        };

      case 'clients':
        return {
          title: 'Rapport des clients',
          summary: [
            { label: 'Total clients', value: String(filteredClients.length) },
            { label: 'Clients actifs', value: String(filteredClients.filter((c) => c.status === 'Actif').length) },
            { label: 'Volume contracté', value: formatCurrency(totalContracted, currency) },
          ],
          headers: ['ID', 'Entreprise', 'Contact', 'Ville', 'Pack', `Contrat (${currency})`, 'Statut', 'Paiement'],
          rows: filteredClients.map((c) => {
            const pk = db.packs.find((p) => p.id === c.packId);
            return [
              c.clientCode,
              c.companyName,
              `${c.firstName} ${c.lastName}`,
              c.city,
              pk ? pk.code : '—',
              formatCurrency(c.contractAmount, currency),
              c.status,
              c.paymentStatus,
            ];
          }),
          chartData: ['Prospect', 'Actif', 'En attente', 'Inactif'].map((st) => ({
            name: st,
            value: filteredClients.filter((c) => c.status === st).length,
          })),
          chartLabel: 'Clients',
        };

      case 'employees':
        return {
          title: 'Rapport du personnel',
          summary: [
            { label: 'Effectif total', value: String(filteredEmployees.length) },
            { label: 'Actifs', value: String(filteredEmployees.filter((e) => e.status === 'Actif').length) },
            ...(can('view_salaries')
              ? [{ label: 'Masse salariale / mois', value: formatCurrency(totalPayroll, currency) }]
              : []),
          ],
          headers: can('view_salaries')
            ? ['ID', 'Nom complet', 'Poste', 'Département', 'Contrat', 'Recrutement', `Salaire (${currency})`, 'Statut']
            : ['ID', 'Nom complet', 'Poste', 'Département', 'Contrat', 'Recrutement', 'Statut'],
          rows: filteredEmployees.map((e) => {
            const base = [
              e.employeeCode,
              `${e.firstName} ${e.lastName}`,
              e.position,
              e.department,
              e.contractType,
              formatDate(e.hireDate, db.settings.timezone),
            ];
            return can('view_salaries')
              ? [...base, formatCurrency(e.monthlySalary, currency), e.status]
              : [...base, e.status];
          }),
          chartData: Array.from(new Set(filteredEmployees.map((e) => e.department))).map((dept) => ({
            name: dept,
            value: filteredEmployees.filter((e) => e.department === dept).length,
          })),
          chartLabel: 'Effectif',
        };

      case 'financial': {
        const rows = filteredClients.map((c) => {
          const paid = db.payments
            .filter((p) => p.clientId === c.id && p.status === 'Payé')
            .reduce((s, p) => s + p.amount, 0);
          return [
            c.companyName,
            formatCurrency(c.contractAmount, currency),
            formatCurrency(paid, currency),
            formatCurrency(Math.max(0, c.contractAmount - paid), currency),
            c.paymentMethod,
            c.paymentStatus,
          ];
        });
        return {
          title: 'Rapport financier',
          summary: [
            { label: 'Total contracté', value: formatCurrency(totalContracted, currency) },
            { label: 'Total encaissé', value: formatCurrency(totalPaid, currency) },
            { label: 'Reste à percevoir', value: formatCurrency(Math.max(0, totalContracted - totalPaid), currency) },
          ],
          headers: ['Client', 'Contracté', 'Encaissé', 'Reste dû', 'Mode', 'Statut'],
          rows,
          chartData: [
            { name: 'Contracté', value: totalContracted },
            { name: 'Encaissé', value: totalPaid },
            { name: 'Reste dû', value: Math.max(0, totalContracted - totalPaid) },
          ],
          chartLabel: currency,
        };
      }

      case 'packs': {
        const data = db.packs.map((pack) => {
          const cls = filteredClients.filter((c) => c.packId === pack.id);
          const rev = filteredPayments
            .filter((p) => p.packId === pack.id && p.status === 'Payé')
            .reduce((s, p) => s + p.amount, 0);
          const contracted = cls.reduce((s, c) => s + c.contractAmount, 0);
          return { pack, clients: cls.length, rev, contracted };
        });
        return {
          title: 'Rapport des ventes par pack',
          summary: [
            { label: 'Packs actifs', value: String(db.packs.filter((p) => p.isActive).length) },
            { label: 'Clients attribués', value: String(data.reduce((s, d) => s + d.clients, 0)) },
            { label: 'Encaissé total', value: formatCurrency(data.reduce((s, d) => s + d.rev, 0), currency) },
          ],
          headers: ['Code', 'Offre', 'Clients', 'Contrats signés', 'Paiements encaissés', 'Statut'],
          rows: data.map((d) => [
            d.pack.code,
            d.pack.subtitle,
            d.clients,
            formatCurrency(d.contracted, currency),
            formatCurrency(d.rev, currency),
            d.pack.isActive ? 'Actif' : 'Désactivé',
          ]),
          chartData: data.map((d) => ({
            name: d.pack.code,
            value: d.rev > 0 ? d.rev : d.contracted,
          })),
          chartLabel: currency,
        };
      }

      case 'payments':
        return {
          title: 'Rapport des paiements',
          summary: [
            { label: 'Transactions', value: String(filteredPayments.length) },
            { label: 'Montant encaissé', value: formatCurrency(totalPaid, currency) },
          ],
          headers: ['Référence', 'Date', 'Client', 'Mode de paiement', 'Montant', 'Statut', 'Notes'],
          rows: filteredPayments.map((p) => {
            const client = db.clients.find((c) => c.id === p.clientId);
            return [
              p.reference,
              formatDate(p.paymentDate, db.settings.timezone),
              client?.companyName || '—',
              p.paymentMethod,
              formatCurrency(p.amount, currency),
              p.status,
              p.notes || '—',
            ];
          }),
          chartData: Array.from(new Set(filteredPayments.map((p) => p.paymentMethod))).map((m) => ({
            name: m,
            value: filteredPayments
              .filter((p) => p.paymentMethod === m && p.status === 'Payé')
              .reduce((s, p) => s + p.amount, 0),
          })),
          chartLabel: currency,
        };

      case 'monthly': {
        const monthSet = new Set<string>();
        filteredClients.forEach((c) => monthSet.add(getMonthKey(c.contractStartDate)));
        filteredPayments.forEach((p) => monthSet.add(getMonthKey(p.paymentDate)));
        const sortedMonths = Array.from(monthSet).filter(Boolean).sort();
        const monthlyRows = sortedMonths.map((m) => {
          const newClt = filteredClients.filter((c) => getMonthKey(c.contractStartDate) === m).length;
          const contracted = filteredClients
            .filter((c) => getMonthKey(c.contractStartDate) === m)
            .reduce((s, c) => s + c.contractAmount, 0);
          const paid = filteredPayments
            .filter((p) => getMonthKey(p.paymentDate) === m && p.status === 'Payé')
            .reduce((s, p) => s + p.amount, 0);
          return {
            month: formatMonthLabel(m),
            newClt,
            contracted,
            paid,
          };
        });
        return {
          title: 'Rapport des performances mensuelles',
          summary: [
            { label: 'Mois couverts', value: String(monthlyRows.length) },
            { label: 'Total encaissé', value: formatCurrency(totalPaid, currency) },
          ],
          headers: ['Mois', 'Nouveaux clients', 'Contrats signés', 'Paiements encaissés'],
          rows: monthlyRows.map((r) => [
            r.month,
            r.newClt,
            formatCurrency(r.contracted, currency),
            formatCurrency(r.paid, currency),
          ]),
          chartData: monthlyRows.map((r) => ({ name: r.month, value: r.paid })),
          chartLabel: currency,
        };
      }
    }
  }, [reportType, filteredClients, filteredEmployees, filteredPayments, db.packs, db.projects, db.clients, db.settings.timezone, currency, can]);

  const handleExportPDF = () => {
    exportToPDF({
      filename: `expert-digital-rapport-${reportType}.pdf`,
      title: reportPayload.title,
      companyName: db.settings.companyName,
      summaryLines: reportPayload.summary,
      headers: reportPayload.headers,
      rows: reportPayload.rows,
    });
    logActivity('EXPORT', 'Rapport', reportPayload.title, 'Export PDF généré.');
    pushToast('success', 'Rapport PDF exporté avec succès.');
  };

  const handleExportExcel = () => {
    exportToExcel(
      `expert-digital-rapport-${reportType}.xlsx`,
      reportPayload.title.slice(0, 30),
      reportPayload.headers,
      reportPayload.rows,
    );
    logActivity('EXPORT', 'Rapport', reportPayload.title, 'Export Excel généré.');
    pushToast('success', 'Rapport Excel exporté avec succès.');
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 no-print">
        <div>
          <h1 className="text-2xl font-bold text-[#111827] dark:text-white tracking-tight">
            Rapports
          </h1>
          <p className="mt-1 text-sm text-[#6B7280] dark:text-[#94A3B8]">
            Générez, visualisez et exportez des rapports professionnels basés sur vos données réelles.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportPDF}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#111827] text-white hover:bg-[#1F2937] dark:bg-[#D4AF37] dark:text-[#111827] text-xs font-semibold transition-colors whitespace-nowrap"
          >
            <FileText className="h-3.5 w-3.5" />
            Export PDF
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs font-medium text-[#111827] dark:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() => setActiveRoute('dataExchange')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D4AF37]/50 bg-[#D4AF37]/10 text-xs font-semibold text-[#9A7B16] dark:text-[#D4AF37] hover:bg-[#D4AF37]/20 transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            Import / Export
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs font-medium text-[#111827] dark:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            Imprimer
          </button>
        </div>
      </div>

      {/* Report Selector Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] no-print">
        {REPORT_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setReportType(opt.id)}
            className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              reportType === opt.id
                ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] font-semibold'
                : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Date & Category Filters */}
      <div className="flex flex-wrap items-end gap-4 p-4 rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] no-print">
        <div>
          <label className="block text-xs font-medium text-[#4B5563] dark:text-[#CBD5E1] mb-1">
            Du
          </label>
          <input
            type="date"
            value={dateStart}
            onChange={(e) => setDateStart(e.target.value)}
            className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#4B5563] dark:text-[#CBD5E1] mb-1">
            Au
          </label>
          <input
            type="date"
            value={dateEnd}
            onChange={(e) => setDateEnd(e.target.value)}
            className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#4B5563] dark:text-[#CBD5E1] mb-1">
            Catégorie de prestation
          </label>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white"
          >
            <option value="ALL">Toutes les catégories</option>
            <option value="SOCIAL">Social Media</option>
            <option value="WEB">Création Web</option>
            <option value="SEO">SEO</option>
            <option value="SEA">SEA</option>
          </select>
        </div>
        {(dateStart || dateEnd || categoryFilter !== 'ALL') && (
          <button
            type="button"
            onClick={() => {
              setDateStart('');
              setDateEnd('');
              setCategoryFilter('ALL');
            }}
            className="h-9 px-3 text-xs font-medium text-[#9A7B16] dark:text-[#D4AF37] hover:underline"
          >
            Réinitialiser les filtres
          </button>
        )}
      </div>

      {/* Printable Report Surface */}
      <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-[#E5E7EB] dark:border-[#243044]">
          <div>
            <h2 className="text-lg font-bold text-[#111827] dark:text-white">
              {reportPayload.title}
            </h2>
            <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">
              {db.settings.companyName} · Généré le {formatDate(new Date().toISOString(), db.settings.timezone)}
            </p>
          </div>
          {db.isDemoData && (
            <span className="text-xs font-medium text-[#9A7B16] dark:text-[#D4AF37]">
              Inclut des données de démonstration
            </span>
          )}
        </div>

        {/* Summary Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {reportPayload.summary.map((s) => (
            <div key={s.label} className="p-4 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232]">
              <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">{s.label}</p>
              <p className="mt-1 text-lg font-mono font-bold text-[#111827] dark:text-white tabular-nums">
                {s.value}
              </p>
            </div>
          ))}
        </div>

        {/* Summary Chart */}
        {reportPayload.chartData.length > 0 && (
          <div className="h-[240px] w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={reportPayload.chartData} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#243044' : '#E5E7EB'} vertical={false} />
                <XAxis dataKey="name" stroke={isDark ? '#94A3B8' : '#6B7280'} fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke={isDark ? '#94A3B8' : '#6B7280'} fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#111827',
                    border: '1px solid rgba(212,175,55,0.4)',
                    borderRadius: '8px',
                    color: '#FFFFFF',
                    fontSize: '12px',
                  }}
                />
                <Bar
                  dataKey="value"
                  name={reportPayload.chartLabel}
                  fill="#D4AF37"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={48}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Data Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[640px]">
            <thead>
              <tr className="border-b border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/60 text-[11.5px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                {reportPayload.headers.map((h) => (
                  <th key={h} className="py-3 px-4">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937] text-xs sm:text-sm">
              {reportPayload.rows.length === 0 ? (
                <tr>
                  <td
                    colSpan={reportPayload.headers.length}
                    className="py-10 text-center text-xs text-[#6B7280] dark:text-[#94A3B8]"
                  >
                    Aucune donnée disponible pour ce rapport avec les filtres actuels.
                  </td>
                </tr>
              ) : (
                reportPayload.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-[#F9FAFB] dark:hover:bg-[#1A2232]/40">
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className={`py-2.5 px-4 text-[#374151] dark:text-[#E5E7EB] ${
                          cIdx === 0 ? 'font-medium text-[#111827] dark:text-white' : ''
                        } tabular-nums`}
                      >
                        {String(cell)}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
