import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  ArrowDownRight,
  ArrowUpRight,
  Briefcase,
  CheckCircle2,
  Database,
  FolderKanban,
  Package,
  Plus,
  RotateCcw,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';
import { useAppData } from '../../hooks/useAppData.tsx';
import type { DateFilterPreset, DateRangeFilter } from '../../types/index.ts';
import {
  computePercentDelta,
  formatCurrency,
  formatMonthLabel,
  getDateRangeBounds,
  getMonthKey,
  isDateInRange,
} from '../../utils/formatters.ts';
import { AnimatedCounter } from '../ui/AnimatedCounter.tsx';

const PRESET_OPTIONS: { id: DateFilterPreset; label: string }[] = [
  { id: '7d', label: '7 derniers jours' },
  { id: '30d', label: '30 derniers jours' },
  { id: '3m', label: '3 derniers mois' },
  { id: '6m', label: '6 derniers mois' },
  { id: '12m', label: '12 derniers mois' },
  { id: 'custom', label: 'Période personnalisée' },
];

const SERVICE_COLORS = ['#111827', '#D4AF37', '#059669', '#4B5563', '#94A3B8'];
const PROJECT_COLORS: Record<string, string> = {
  'En attente': '#D97706',
  'En cours': '#D4AF37',
  Terminé: '#059669',
  Annulé: '#DC2626',
};

function generateMonthSeries(filter: DateRangeFilter): string[] {
  const { start, end } = getDateRangeBounds(filter);
  const keys: string[] = [];
  const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
  const limit = new Date(end.getFullYear(), end.getMonth(), 1);
  while (cursor <= limit && keys.length < 24) {
    keys.push(`${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}`);
    cursor.setMonth(cursor.getMonth() + 1);
  }
  return keys.length > 0 ? keys : [getMonthKey(new Date().toISOString())];
}

export const DashboardPage: React.FC = () => {
  const { db, setActiveRoute, loadDemoData, resetAllData, can } = useAppData();
  const [dateFilter, setDateFilter] = useState<DateRangeFilter>({
    preset: '6m',
    startDate: new Date(new Date().setMonth(new Date().getMonth() - 5)).toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
  });

  const isDark = db.settings.theme === 'dark';
  const currency = db.settings.currency;
  const gridColor = isDark ? '#243044' : '#E5E7EB';
  const tickColor = isDark ? '#94A3B8' : '#6B7280';
  const tooltipStyle = {
    backgroundColor: isDark ? '#0F172A' : '#111827',
    border: '1px solid rgba(212,175,55,0.35)',
    borderRadius: '8px',
    color: '#FFFFFF',
    fontSize: '12px',
  };

  const now = new Date();
  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevMonthKey = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, '0')}`;

  const metrics = useMemo(() => {
    const totalClients = db.clients.length;
    const activeClients = db.clients.filter((c) => c.status === 'Actif').length;
    const totalEmployees = db.employees.length;
    const activePacks = db.packs.filter((p) => p.isActive).length;

    const paidPayments = db.payments.filter((p) => p.status === 'Payé');
    const totalRevenue = paidPayments.reduce((sum, p) => sum + p.amount, 0);

    const monthRevenue = paidPayments
      .filter((p) => getMonthKey(p.paymentDate) === currentMonthKey)
      .reduce((sum, p) => sum + p.amount, 0);
    const prevMonthRevenue = paidPayments
      .filter((p) => getMonthKey(p.paymentDate) === prevMonthKey)
      .reduce((sum, p) => sum + p.amount, 0);

    const clientsThisMonth = db.clients.filter(
      (c) => getMonthKey(c.contractStartDate || c.createdAt) === currentMonthKey,
    ).length;
    const clientsPrevMonth = db.clients.filter(
      (c) => getMonthKey(c.contractStartDate || c.createdAt) === prevMonthKey,
    ).length;

    const employeesThisMonth = db.employees.filter(
      (e) => getMonthKey(e.hireDate) === currentMonthKey,
    ).length;
    const employeesPrevMonth = db.employees.filter(
      (e) => getMonthKey(e.hireDate) === prevMonthKey,
    ).length;

    const projectsInProgress = db.projects.filter((p) => p.status === 'En cours').length;
    const projectsDone = db.projects.filter((p) => p.status === 'Terminé').length;

    return {
      totalClients,
      activeClients,
      totalEmployees,
      activePacks,
      totalRevenue,
      monthRevenue,
      revenueDelta: computePercentDelta(monthRevenue, prevMonthRevenue),
      clientsDelta: computePercentDelta(clientsThisMonth, clientsPrevMonth),
      employeesDelta: computePercentDelta(employeesThisMonth, employeesPrevMonth),
      projectsInProgress,
      projectsDone,
      hasAnyData:
        db.clients.length > 0 ||
        db.employees.length > 0 ||
        db.payments.length > 0 ||
        db.projects.length > 0,
    };
  }, [db.clients, db.employees, db.packs, db.payments, db.projects, currentMonthKey, prevMonthKey]);

  // A. Revenue evolution series
  const revenueSeries = useMemo(() => {
    const months = generateMonthSeries(dateFilter);
    return months.map((key) => {
      const paid = db.payments
        .filter((p) => p.status === 'Payé' && getMonthKey(p.paymentDate) === key)
        .reduce((s, p) => s + p.amount, 0);
      const contracted = db.clients
        .filter((c) => getMonthKey(c.contractStartDate || c.createdAt) === key)
        .reduce((s, c) => s + c.contractAmount, 0);
      return {
        month: formatMonthLabel(key),
        encaisse: paid,
        contracte: contracted,
      };
    });
  }, [dateFilter, db.payments, db.clients]);

  // B. New clients series
  const newClientsSeries = useMemo(() => {
    const months = generateMonthSeries(dateFilter);
    return months.map((key) => ({
      month: formatMonthLabel(key),
      clients: db.clients.filter(
        (c) => getMonthKey(c.contractStartDate || c.createdAt) === key,
      ).length,
    }));
  }, [dateFilter, db.clients]);

  // C. Service distribution (Pie)
  const serviceDistribution = useMemo(() => {
    const filteredClients = db.clients.filter((c) =>
      isDateInRange(c.contractStartDate || c.createdAt, dateFilter),
    );
    const source = filteredClients.length > 0 ? filteredClients : db.clients;
    const categoryNames: Record<string, string> = {
      SOCIAL: 'Réseaux sociaux',
      WEB: 'Création de sites web',
      SEO: 'SEO',
      SEA: 'SEA',
      OTHER: 'Autres prestations',
    };
    const counts: Record<string, number> = {
      'Réseaux sociaux': 0,
      'Création de sites web': 0,
      SEO: 0,
      SEA: 0,
    };
    source.forEach((client) => {
      const pack = db.packs.find((p) => p.id === client.packId);
      const label = pack ? categoryNames[pack.category] || 'Autres prestations' : 'Non attribué';
      counts[label] = (counts[label] || 0) + 1;
    });
    return Object.entries(counts)
      .filter(([, value]) => value > 0)
      .map(([name, value]) => ({ name, value }));
  }, [db.clients, db.packs, dateFilter]);

  // D. Pack performance (Clients & Revenue)
  const packPerformance = useMemo(() => {
    return db.packs.map((pack) => {
      const packClients = db.clients.filter((c) => c.packId === pack.id);
      const packPayments = db.payments
        .filter((p) => p.status === 'Payé' && p.packId === pack.id)
        .reduce((s, p) => s + p.amount, 0);
      const fallbackAmount = packClients.reduce((s, c) => s + c.contractAmount, 0);
      return {
        name: pack.code,
        fullTitle: pack.subtitle,
        clients: packClients.length,
        revenue: packPayments > 0 ? packPayments : fallbackAmount,
      };
    });
  }, [db.packs, db.clients, db.payments]);

  // E. Projects breakdown
  const projectsBreakdown = useMemo(() => {
    const statuses = ['En attente', 'En cours', 'Terminé', 'Annulé'] as const;
    return statuses.map((status) => ({
      status,
      total: db.projects.filter((p) => p.status === status).length,
    }));
  }, [db.projects]);

  const kpiCards = [
    {
      label: 'Total clients',
      value: metrics.totalClients,
      delta: metrics.clientsDelta,
      icon: Briefcase,
      isCurrency: false,
      sub: `${metrics.activeClients} actif(s)`,
    },
    {
      label: 'Total personnels',
      value: metrics.totalEmployees,
      delta: metrics.employeesDelta,
      icon: Users,
      isCurrency: false,
      sub: `${db.employees.filter((e) => e.status === 'Actif').length} en poste`,
    },
    {
      label: 'Clients actifs',
      value: metrics.activeClients,
      delta: null,
      icon: UserCheck,
      isCurrency: false,
      sub:
        metrics.totalClients > 0
          ? `${Math.round((metrics.activeClients / metrics.totalClients) * 100)} % du portefeuille`
          : 'Aucun client actif',
    },
    {
      label: 'Packs commercialisés',
      value: metrics.activePacks,
      delta: null,
      icon: Package,
      isCurrency: false,
      sub: `sur ${db.packs.length} pack(s) configurés`,
    },
    {
      label: 'Chiffre d’affaires total',
      value: metrics.totalRevenue,
      delta: null,
      icon: Wallet,
      isCurrency: true,
      sub: 'Paiements encaissés',
    },
    {
      label: 'CA du mois en cours',
      value: metrics.monthRevenue,
      delta: metrics.revenueDelta,
      icon: TrendingUp,
      isCurrency: true,
      sub: 'vs mois précédent',
    },
    {
      label: 'Projets en cours',
      value: metrics.projectsInProgress,
      delta: null,
      icon: FolderKanban,
      isCurrency: false,
      sub: `${db.projects.filter((p) => p.status === 'En attente').length} en attente`,
    },
    {
      label: 'Projets terminés',
      value: metrics.projectsDone,
      delta: null,
      icon: CheckCircle2,
      isCurrency: false,
      sub: `sur ${db.projects.length} projet(s)`,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Page Header & Period Filter */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#111827] dark:text-white tracking-tight">
            Tableau de bord
          </h1>
          <p className="mt-1 text-sm text-[#6B7280] dark:text-[#94A3B8]">
            Indicateurs calculés en temps réel à partir des données enregistrées dans {db.settings.companyName}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044]">
            {PRESET_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDateFilter((prev) => ({ ...prev, preset: opt.id }))}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  dateFilter.preset === opt.id
                    ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827]'
                    : 'text-[#4B5563] dark:text-[#CBD5E1] hover:text-[#111827] dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {dateFilter.preset === 'custom' && (
        <div className="flex flex-wrap items-end gap-4 p-4 rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044]">
          <div>
            <label className="block text-xs font-medium text-[#4B5563] dark:text-[#CBD5E1] mb-1">
              Date de début
            </label>
            <input
              type="date"
              value={dateFilter.startDate}
              onChange={(e) => setDateFilter((prev) => ({ ...prev, startDate: e.target.value }))}
              className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#4B5563] dark:text-[#CBD5E1] mb-1">
              Date de fin
            </label>
            <input
              type="date"
              value={dateFilter.endDate}
              onChange={(e) => setDateFilter((prev) => ({ ...prev, endDate: e.target.value }))}
              className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white"
            />
          </div>
        </div>
      )}

      {/* Demo mode clear disclosure */}
      {db.isDemoData && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#111827] text-white border border-[#D4AF37]/40">
          <div className="flex items-center gap-3 text-xs sm:text-sm">
            <Database className="h-4 w-4 text-[#D4AF37] shrink-0" />
            <span>
              <strong>Mode démonstration actif :</strong> les valeurs affichées proviennent du jeu de données d’exemple chargé localement.
            </span>
          </div>
          <button
            type="button"
            onClick={resetAllData}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Réinitialiser à zéro
          </button>
        </div>
      )}

      {/* Honest Empty State Encouragement */}
      {!metrics.hasAnyData && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        >
          <div>
            <h2 className="text-base font-semibold text-[#111827] dark:text-white">
              Votre espace est prêt — commencez à enregistrer vos données
            </h2>
            <p className="mt-1 text-sm text-[#6B7280] dark:text-[#94A3B8] max-w-2xl">
              Les 4 packs d’EXPERT DIGITAL sont déjà préenregistrés. Ajoutez votre premier client ou collaborateur pour voir les statistiques et graphiques s’animer automatiquement.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {can('manage_clients') && (
              <button
                type="button"
                onClick={() => setActiveRoute('clients')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#111827] text-white hover:bg-[#1F2937] dark:bg-[#D4AF37] dark:text-[#111827] text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                Ajouter un client
              </button>
            )}
            {can('manage_employees') && (
              <button
                type="button"
                onClick={() => setActiveRoute('employees')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-[#111827] dark:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] text-xs font-medium transition-colors whitespace-nowrap"
              >
                <Users className="h-3.5 w-3.5" />
                Ajouter un personnel
              </button>
            )}
            <button
              type="button"
              onClick={loadDemoData}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-[#D4AF37]/50 text-[#9A7B16] dark:text-[#D4AF37] hover:bg-[#D4AF37]/10 text-xs font-medium transition-colors whitespace-nowrap"
            >
              <Database className="h-3.5 w-3.5" />
              Charger des données d’exemple
            </button>
          </div>
        </motion.div>
      )}

      {/* 8 KPI Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpiCards.map((kpi, idx) => {
          const Icon = kpi.icon;
          const isPositive = kpi.delta !== null && kpi.delta >= 0;
          return (
            <motion.div
              key={kpi.label}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: idx * 0.03 }}
              className="group rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5 hover:border-[#D4AF37]/60 transition-colors"
            >
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8]">
                  {kpi.label}
                </p>
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#111827]/[0.05] dark:bg-white/[0.06] text-[#111827] dark:text-[#D4AF37] group-hover:bg-[#D4AF37]/15 group-hover:text-[#9A7B16] dark:group-hover:text-[#D4AF37] transition-colors shrink-0">
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 text-2xl font-bold text-[#111827] dark:text-white tracking-tight font-mono">
                <AnimatedCounter
                  value={kpi.value}
                  formatter={(v) =>
                    kpi.isCurrency ? formatCurrency(v, currency) : Math.round(v).toLocaleString('fr-FR')
                  }
                />
              </div>
              <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                <span className="text-[#6B7280] dark:text-[#94A3B8] truncate">{kpi.sub}</span>
                {kpi.delta !== null && (
                  <span
                    className={`inline-flex items-center gap-0.5 font-semibold tabular-nums whitespace-nowrap shrink-0 ${
                      isPositive
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {isPositive ? (
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    ) : (
                      <ArrowDownRight className="h-3.5 w-3.5" />
                    )}
                    {isPositive ? `+${kpi.delta}%` : `${kpi.delta}%`}
                  </span>
                )}
              </div>
            </motion.div>
          );
        })}
      </div>

      {/* Charts Row 1: Revenue Trend & New Clients */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2 rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-[#111827] dark:text-white">
                Évolution du chiffre d’affaires
              </h2>
              <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">
                Comparaison entre paiements encaissés et montants contractés ({currency})
              </p>
            </div>
          </div>
          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={revenueSeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="goldFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#D4AF37" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#D4AF37" stopOpacity={0.02} />
                  </linearGradient>
                  <linearGradient id="darkFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={isDark ? '#64748B' : '#111827'} stopOpacity={0.2} />
                    <stop offset="95%" stopColor={isDark ? '#64748B' : '#111827'} stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="month" stroke={tickColor} fontSize={11} tickLine={false} axisLine={false} />
                <YAxis
                  stroke={tickColor}
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`)}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value: unknown, name: unknown) => [
                    formatCurrency(Number(value || 0), currency),
                    name === 'encaisse' ? 'Encaissé' : 'Contracté',
                  ]}
                />
                <Legend
                  formatter={(val) => (val === 'encaisse' ? 'Paiements encaissés' : 'Contrats signés')}
                  wrapperStyle={{ fontSize: '12px' }}
                />
                <Area
                  type="monotone"
                  dataKey="contracte"
                  stroke={isDark ? '#94A3B8' : '#111827'}
                  strokeWidth={2}
                  fill="url(#darkFill)"
                  animationDuration={700}
                />
                <Area
                  type="monotone"
                  dataKey="encaisse"
                  stroke="#D4AF37"
                  strokeWidth={2.5}
                  fill="url(#goldFill)"
                  animationDuration={850}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
          <h2 className="text-base font-semibold text-[#111827] dark:text-white">
            Nouveaux clients
          </h2>
          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] mb-4">
            Volume mensuel d’inscriptions clients
          </p>
          <div className="h-[290px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={newClientsSeries} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="month" stroke={tickColor} fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke={tickColor} fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value: unknown) => [`${Number(value || 0)} client(s)`, 'Nouveaux']}
                />
                <Bar
                  dataKey="clients"
                  fill="#111827"
                  className="dark:fill-[#D4AF37]"
                  radius={[5, 5, 0, 0]}
                  maxBarSize={36}
                  animationDuration={700}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row 2: Services Pie, Pack Performance, Projects Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* C. Services distribution */}
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
          <h2 className="text-base font-semibold text-[#111827] dark:text-white">
            Répartition des prestations
          </h2>
          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] mb-3">
            Réseaux sociaux, web, SEO et SEA
          </p>
          <div className="h-[250px] w-full">
            {serviceDistribution.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#6B7280] dark:text-[#94A3B8] text-center px-4">
                Ajoutez des clients associés à un pack pour visualiser la répartition des prestations.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={serviceDistribution}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={84}
                    paddingAngle={3}
                    animationDuration={700}
                  >
                    {serviceDistribution.map((entry, idx) => (
                      <Cell key={entry.name} fill={SERVICE_COLORS[idx % SERVICE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={tooltipStyle}
                    formatter={(value: unknown) => [`${Number(value || 0)} client(s)`, 'Volume']}
                  />
                  <Legend wrapperStyle={{ fontSize: '11.5px' }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* D. Pack performance */}
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
          <h2 className="text-base font-semibold text-[#111827] dark:text-white">
            Performance des packs
          </h2>
          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] mb-3">
            Chiffre d’affaires généré par offre ({currency})
          </p>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={packPerformance} margin={{ top: 8, right: 8, left: -6, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis dataKey="name" stroke={tickColor} fontSize={11} tickLine={false} axisLine={false} />
                <YAxis
                  stroke={tickColor}
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`)}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value: unknown, _name: unknown, item: { payload?: { clients?: number; fullTitle?: string } }) => [
                    `${formatCurrency(Number(value || 0), currency)} (${item?.payload?.clients || 0} client(s))`,
                    item?.payload?.fullTitle || 'Pack',
                  ]}
                />
                <Bar dataKey="revenue" fill="#D4AF37" radius={[5, 5, 0, 0]} maxBarSize={42} animationDuration={750} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* E. Projects status */}
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
          <h2 className="text-base font-semibold text-[#111827] dark:text-white">
            Statut des projets
          </h2>
          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] mb-3">
            Suivi global du portefeuille opérationnel
          </p>
          <div className="h-[250px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={projectsBreakdown}
                layout="vertical"
                margin={{ top: 8, right: 20, left: 10, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
                <XAxis type="number" stroke={tickColor} fontSize={11} tickLine={false} axisLine={false} allowDecimals={false} />
                <YAxis
                  type="category"
                  dataKey="status"
                  stroke={tickColor}
                  fontSize={11.5}
                  tickLine={false}
                  axisLine={false}
                  width={76}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value: unknown) => [`${Number(value || 0)} projet(s)`, 'Total']}
                />
                <Bar dataKey="total" radius={[0, 5, 5, 0]} barSize={22} animationDuration={700}>
                  {projectsBreakdown.map((entry) => (
                    <Cell key={entry.status} fill={PROJECT_COLORS[entry.status] || '#6B7280'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
