import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Database,
  Download,
  FileBarChart2,
  Loader2,
  Lock,
  MessageSquareText,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useAppData } from '../../hooks/useAppData.tsx';
import { ROLE_LABELS, type AiExecutiveReport } from '../../types/index.ts';
import {
  AI_PERIOD_OPTIONS,
  buildCompanyAnalyticsSnapshot,
  type AiPeriodKey,
} from '../../utils/aiAnalytics.ts';
import { exportToPDF, formatCurrency, formatDateTime } from '../../utils/formatters.ts';
import { ConfirmModal } from '../ui/Modal.tsx';
import { SafeMarkdown } from '../ui/SafeMarkdown.tsx';

type AssistantTab = 'chat' | 'diagnostic';

const QUICK_PROMPTS_FINANCIAL = [
  'Analyse ma rentabilité et mes marges sur la période.',
  'Quelles factures en retard faut-il relancer en priorité ?',
  'Quel pack génère le plus de clients et de revenus ?',
  'Quels sont les 3 principaux risques financiers actuels ?',
  'Propose un plan d’action concret sur 30 jours.',
];

const QUICK_PROMPTS_OPERATIONAL = [
  'Fais le point sur l’avancement de mes projets actifs.',
  'Quelles échéances et réunions arrivent prochainement ?',
  'Quel pack est le plus adopté par nos clients ?',
  'Comment améliorer notre organisation et nos livrables ?',
];

function getScoreColor(score: number): { stroke: string; text: string } {
  if (score >= 80) {
    return {
      stroke: '#10B981',
      text: 'text-emerald-700 dark:text-emerald-400',
    };
  }
  if (score >= 60) {
    return {
      stroke: '#D4AF37',
      text: 'text-[#9A7B16] dark:text-[#D4AF37]',
    };
  }
  if (score >= 40) {
    return {
      stroke: '#F59E0B',
      text: 'text-amber-700 dark:text-amber-400',
    };
  }
  return {
    stroke: '#EF4444',
    text: 'text-red-700 dark:text-red-400',
  };
}

const HealthGauge: React.FC<{ score: number; label: string }> = ({ score, label }) => {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);
  const color = getScoreColor(clamped);

  return (
    <div className="relative flex flex-col items-center justify-center shrink-0">
      <svg className="h-32 w-32 -rotate-90" viewBox="0 0 120 120" aria-label={`Score ${clamped} sur 100`}>
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="10"
          className="text-[#E5E7EB] dark:text-[#243044]"
        />
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke={color.stroke}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          className="transition-[stroke-dashoffset] duration-700 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-3xl font-bold text-[#111827] dark:text-white tabular-nums leading-none">
          {clamped}
        </span>
        <span className="text-[10px] font-medium text-[#6B7280] dark:text-[#94A3B8] mt-1 tabular-nums">
          / 100
        </span>
      </div>
      <span className={`mt-2 text-xs font-semibold ${color.text}`}>{label}</span>
    </div>
  );
};

export const AssistantPage: React.FC = () => {
  const {
    db,
    can,
    setActiveRoute,
    appendAiMessage,
    saveAiReport,
    clearAiHistory,
    logActivity,
    pushToast,
  } = useAppData();

  const canViewFinancials = can('view_financials');
  const canViewSalaries = can('view_salaries');
  const currency = db.settings.currency;

  const [tab, setTab] = useState<AssistantTab>('chat');
  const [period, setPeriod] = useState<AiPeriodKey>('180d');
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [chatError, setChatError] = useState('');
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [serverReady, setServerReady] = useState<boolean | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const { payload: snapshotPayload, stats } = useMemo(
    () =>
      buildCompanyAnalyticsSnapshot(db, period, {
        canViewFinancials,
        canViewSalaries,
      }),
    [canViewFinancials, canViewSalaries, db, period],
  );

  useEffect(() => {
    let active = true;
    fetch('/api/ai/status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data && typeof data.configured === 'boolean') {
          setServerReady(data.configured);
        }
      })
      .catch(() => {
        if (active) setServerReady(null);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (tab === 'chat') {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [db.aiHistory.length, streamingText, tab]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const quickPrompts = canViewFinancials ? QUICK_PROMPTS_FINANCIAL : QUICK_PROMPTS_OPERATIONAL;
  const lastReport = db.aiLastReport;

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
    } catch {
      pushToast('error', 'Copie dans le presse-papiers impossible.');
    }
  };

  const sendQuestion = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (!question || isStreaming) return;

    setTab('chat');
    setInput('');
    setChatError('');
    setStreamingText('');
    setIsStreaming(true);

    const recentHistory = (db.aiHistory || []).slice(-8).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    appendAiMessage({
      role: 'user',
      content: question,
      periodLabel: stats.periodLabel,
    });

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    let accumulated = '';
    try {
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question,
          snapshot: snapshotPayload,
          history: recentHistory,
        }),
        signal: controller.signal,
      });

      const contentType = response.headers.get('content-type') || '';
      if (!response.ok) {
        let message = 'Erreur lors de la communication avec l’assistant IA.';
        if (contentType.includes('application/json')) {
          const errJson = await response.json().catch(() => null);
          if (errJson?.error) message = errJson.error;
        }
        setChatError(message);
        return;
      }

      if (!response.body) {
        setChatError('Flux de réponse indisponible.');
        return;
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const evt of events) {
          const line = evt.trim();
          if (!line.startsWith('data:')) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;
          try {
            const parsed = JSON.parse(jsonStr) as {
              type: 'delta' | 'done' | 'error';
              text?: string;
              error?: string;
            };
            if (parsed.type === 'delta' && parsed.text) {
              accumulated += parsed.text;
              setStreamingText(accumulated);
            } else if (parsed.type === 'error') {
              setChatError(parsed.error || 'Une erreur est survenue pendant la génération.');
            }
          } catch {
            // Ignorer un paquet SSE partiel
          }
        }
      }

      if (accumulated.trim()) {
        appendAiMessage({
          role: 'assistant',
          content: accumulated.trim(),
          periodLabel: stats.periodLabel,
        });
      }
    } catch (err) {
      if ((err as { name?: string }).name !== 'AbortError') {
        setChatError(
          'Connexion interrompue avec le serveur d’analyse IA. Vérifiez que l’application est bien démarrée.',
        );
      }
    } finally {
      setStreamingText('');
      setIsStreaming(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendQuestion(input);
  };

  const handleGenerateReport = async () => {
    if (reportLoading) return;
    setTab('diagnostic');
    setReportLoading(true);
    setReportError('');

    try {
      const response = await fetch('/api/ai/executive-report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ snapshot: snapshotPayload }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.report) {
        setReportError(
          data?.error || 'Impossible de générer le diagnostic exécutif pour le moment.',
        );
        return;
      }

      const raw = data.report;
      const report: AiExecutiveReport = {
        healthScore: typeof raw.healthScore === 'number' ? raw.healthScore : 50,
        healthLabel: raw.healthLabel || 'Stable',
        executiveSummary: String(raw.executiveSummary || ''),
        strengths: Array.isArray(raw.strengths) ? raw.strengths : [],
        risks: Array.isArray(raw.risks) ? raw.risks : [],
        recommendations: Array.isArray(raw.recommendations) ? raw.recommendations : [],
        focusQuestions: Array.isArray(raw.focusQuestions) ? raw.focusQuestions.slice(0, 3) : [],
        generatedAt: data.generatedAt || new Date().toISOString(),
        periodLabel: stats.periodLabel,
        scope: canViewFinancials ? 'full' : 'operational',
      };

      saveAiReport(report);
      pushToast('success', 'Diagnostic exécutif IA généré.');
    } catch {
      setReportError('Connexion impossible avec le service d’analyse IA.');
    } finally {
      setReportLoading(false);
    }
  };

  const handleExportReportPdf = () => {
    if (!lastReport) return;
    const rows: (string | number)[][] = [];

    for (const s of lastReport.strengths) {
      rows.push(['Point fort', s.metric, s.title, s.detail, '—']);
    }
    for (const r of lastReport.risks) {
      rows.push(['Risque', r.severity, r.title, `${r.detail} (Impact : ${r.impact})`, '—']);
    }
    for (const rec of lastReport.recommendations) {
      rows.push([
        'Recommandation',
        rec.priority,
        rec.title,
        `${rec.action} | Effet attendu : ${rec.expectedImpact}`,
        rec.ownerRole,
      ]);
    }

    exportToPDF({
      filename: `diagnostic-ia-${new Date().toISOString().slice(0, 10)}.pdf`,
      title: `Diagnostic Exécutif IA — ${lastReport.periodLabel}`,
      subtitle: `Généré le ${formatDateTime(lastReport.generatedAt, db.settings.timezone)}`,
      companyName: db.settings.companyName,
      summaryLines: [
        { label: 'Score de santé', value: `${Math.round(lastReport.healthScore)} / 100` },
        { label: 'Évaluation', value: lastReport.healthLabel },
        { label: 'Périmètre', value: lastReport.scope === 'full' ? 'Financier & Opérationnel' : 'Opérationnel' },
        { label: 'Recommandations', value: `${lastReport.recommendations.length} actions` },
      ],
      headers: ['Catégorie', 'Niveau / Métrique', 'Titre', 'Analyse & Action', 'Responsable'],
      rows,
    });
    logActivity('EXPORT', 'Assistant IA', 'Diagnostic PDF', 'Export PDF du diagnostic exécutif IA.');
    pushToast('success', 'Diagnostic exécutif exporté en PDF.');
  };

  const severityClass = (severity: 'Faible' | 'Modérée' | 'Élevée') => {
    if (severity === 'Élevée') return 'text-red-700 dark:text-red-400';
    if (severity === 'Modérée') return 'text-amber-700 dark:text-amber-400';
    return 'text-[#6B7280] dark:text-[#94A3B8]';
  };

  const priorityClass = (priority: 'Haute' | 'Moyenne' | 'Basse') => {
    if (priority === 'Haute') return 'text-red-700 dark:text-red-400';
    if (priority === 'Moyenne') return 'text-[#9A7B16] dark:text-[#D4AF37]';
    return 'text-[#6B7280] dark:text-[#94A3B8]';
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#111827] dark:text-white tracking-tight flex items-center gap-2.5">
            <Sparkles className="h-6 w-6 text-[#D4AF37] shrink-0" />
            Assistant IA & Analyses
          </h1>
          <p className="mt-1 text-sm text-[#6B7280] dark:text-[#94A3B8]">
            Analyse en direct des données d’{db.settings.companyName} ·{' '}
            <span className="font-medium text-[#111827] dark:text-[#E5E7EB]">
              {canViewFinancials ? 'Vue financière & opérationnelle' : 'Vue opérationnelle'}
            </span>{' '}
            ({ROLE_LABELS[db.profile.role]}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value as AiPeriodKey)}
            aria-label="Période analysée"
            className="h-9 px-3 rounded-lg bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white focus:border-[#D4AF37] outline-none"
          >
            {AI_PERIOD_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>

          {lastReport && (
            <button
              type="button"
              onClick={handleExportReportPdf}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs font-medium text-[#111827] dark:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Exporter PDF
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleGenerateReport()}
            disabled={reportLoading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] disabled:opacity-50 text-[#111827] text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            {reportLoading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileBarChart2 className="h-4 w-4" />
            )}
            {lastReport ? 'Actualiser le diagnostic' : 'Générer un diagnostic IA'}
          </button>
        </div>
      </div>

      {/* Live Context KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {canViewFinancials ? (
          <>
            <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
              <p className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8]">
                Revenus encaissés
              </p>
              <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
                {formatCurrency(stats.totalCollected, currency)}
              </p>
              <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                {stats.periodLabel}
              </p>
            </div>
            <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
              <p className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8]">
                Bénéfice net de trésorerie
              </p>
              <p
                className={`mt-2 text-2xl font-bold tabular-nums ${
                  stats.netCashProfit >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-700 dark:text-red-400'
                }`}
              >
                {formatCurrency(stats.netCashProfit, currency)}
              </p>
              <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
                Dépenses : {formatCurrency(stats.totalExpensesPaid, currency)}
              </p>
            </div>
            <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
              <p className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8]">
                Créances clients
              </p>
              <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
                {formatCurrency(stats.outstandingReceivables, currency)}
              </p>
              <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
                {stats.overdueInvoicesCount} facture{stats.overdueInvoicesCount > 1 ? 's' : ''} en retard
              </p>
            </div>
            <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
              <p className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8]">
                Conversion des devis
              </p>
              <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
                {stats.quoteConversionRate.toFixed(1)} %
              </p>
              <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
                {stats.quotesCount} devis sur la période
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
              <p className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8]">
                Clients actifs
              </p>
              <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
                {stats.activeClientsCount}
              </p>
              <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
                sur {stats.clientsCount} total
              </p>
            </div>
            <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
              <p className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8]">
                Projets en cours
              </p>
              <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
                {stats.projectsInProgressCount}
              </p>
              <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                Suivi opérationnel
              </p>
            </div>
            <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
              <p className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8]">
                Événements à venir
              </p>
              <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
                {stats.upcomingEventsCount}
              </p>
              <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                Réunions & échéances
              </p>
            </div>
            <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
              <p className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8]">
                Documents stockés
              </p>
              <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
                {stats.documentsCount}
              </p>
              <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                Base documentaire
              </p>
            </div>
          </>
        )}
      </div>

      {/* Notices */}
      {stats.isEmpty && (
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <Database className="h-4 w-4 text-[#D4AF37] shrink-0 mt-0.5" />
            <p className="text-xs leading-relaxed text-[#4B5563] dark:text-[#CBD5E1]">
              Votre base de données ne contient pas encore d’opérations. L’assistant IA peut répondre à vos questions stratégiques, mais ajoutez vos clients/factures (ou chargez des données d’exemple dans Paramètres) pour obtenir une analyse chiffrée précise.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveRoute('settings')}
            className="text-xs font-semibold text-[#9A7B16] dark:text-[#D4AF37] hover:underline whitespace-nowrap shrink-0"
          >
            Ouvrir les paramètres
          </button>
        </div>
      )}

      {db.isDemoData && !stats.isEmpty && (
        <div className="rounded-xl bg-[#D4AF37]/[0.07] border border-[#D4AF37]/30 px-4 py-2.5 flex items-center gap-2.5 text-xs text-[#7C6210] dark:text-[#E5C96B]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          Les analyses portent actuellement sur un jeu de données de démonstration.
        </div>
      )}

      {serverReady === false && (
        <div className="rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 px-4 py-3 flex items-start gap-2.5 text-xs text-red-700 dark:text-red-300">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            Le service d’analyse IA n’est pas encore activé sur le serveur. Vérifiez la clé dans le panneau <strong>Settings &gt; Secrets</strong>.
          </span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 p-1.5 rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] w-fit">
          <button
            type="button"
            onClick={() => setTab('chat')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'chat'
                ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] font-semibold'
                : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
            }`}
          >
            <MessageSquareText className="h-3.5 w-3.5" />
            Conversation & Analyses
          </button>
          <button
            type="button"
            onClick={() => setTab('diagnostic')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
              tab === 'diagnostic'
                ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] font-semibold'
                : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
            }`}
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Diagnostic exécutif
          </button>
        </div>

        {tab === 'chat' && db.aiHistory.length > 0 && (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-[#6B7280] dark:text-[#94A3B8] hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Effacer l’historique
          </button>
        )}
      </div>

      {/* TAB 1: Chat */}
      {tab === 'chat' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Chat Panel */}
          <div className="xl:col-span-8 flex flex-col rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] min-h-[540px] max-h-[72vh]">
            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {db.aiHistory.length === 0 && !isStreaming ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-8 px-4 max-w-xl mx-auto">
                  <div className="h-12 w-12 rounded-xl bg-[#111827] text-[#D4AF37] flex items-center justify-center mb-4">
                    <Sparkles className="h-6 w-6" />
                  </div>
                  <h2 className="text-lg font-semibold text-[#111827] dark:text-white">
                    Interrogez vos performances en langage naturel
                  </h2>
                  <p className="mt-1.5 text-sm text-[#6B7280] dark:text-[#94A3B8]">
                    Posez une question précise ou sélectionnez une analyse rapide ci-dessous. Chaque réponse s’appuie directement sur vos données enregistrées.
                  </p>
                  <div className="mt-6 flex flex-wrap justify-center gap-2">
                    {quickPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void sendQuestion(prompt)}
                        className="px-3.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs font-medium text-[#111827] dark:text-[#E5E7EB] hover:border-[#D4AF37] hover:text-[#9A7B16] dark:hover:text-[#D4AF37] transition-colors text-left"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  {db.aiHistory.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[90%] sm:max-w-[82%] rounded-xl px-4 py-3 ${
                          msg.role === 'user'
                            ? 'bg-[#111827] text-white dark:bg-[#D4AF37] dark:text-[#111827]'
                            : 'bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044]'
                        }`}
                      >
                        {msg.role === 'user' ? (
                          <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                        ) : (
                          <SafeMarkdown content={msg.content} />
                        )}
                        <div
                          className={`mt-2 flex items-center justify-between gap-4 text-[10px] ${
                            msg.role === 'user'
                              ? 'text-white/60 dark:text-[#111827]/70'
                              : 'text-[#6B7280] dark:text-[#94A3B8]'
                          }`}
                        >
                          <span className="tabular-nums">
                            {formatDateTime(msg.createdAt, db.settings.timezone)}
                            {msg.periodLabel ? ` · ${msg.periodLabel}` : ''}
                          </span>
                          {msg.role === 'assistant' && (
                            <button
                              type="button"
                              onClick={() => void handleCopy(msg.id, msg.content)}
                              className="inline-flex items-center gap-1 hover:text-[#111827] dark:hover:text-white transition-colors"
                              aria-label="Copier la réponse"
                            >
                              {copiedId === msg.id ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                                  Copié
                                </>
                              ) : (
                                <>
                                  <ClipboardCopy className="h-3 w-3" />
                                  Copier
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}

                  {isStreaming && (
                    <div className="flex justify-start">
                      <div className="max-w-[90%] sm:max-w-[82%] rounded-xl px-4 py-3 bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044]">
                        {streamingText ? (
                          <SafeMarkdown content={streamingText} />
                        ) : (
                          <div className="flex items-center gap-2 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4AF37]" />
                            Analyse des données en cours...
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}

              {chatError && (
                <div className="rounded-lg bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 px-4 py-3 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{chatError}</span>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Quick chips strip when history exists */}
            {db.aiHistory.length > 0 && !isStreaming && (
              <div className="px-4 py-2 border-t border-[#E5E7EB] dark:border-[#243044] flex gap-2 overflow-x-auto">
                {quickPrompts.slice(0, 3).map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendQuestion(prompt)}
                    className="px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-[11px] font-medium text-[#4B5563] dark:text-[#CBD5E1] hover:border-[#D4AF37] hover:text-[#111827] dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}

            {/* Input bar */}
            <form
              onSubmit={handleSubmit}
              className="p-4 border-t border-[#E5E7EB] dark:border-[#243044] flex items-end gap-2.5 shrink-0"
            >
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendQuestion(input);
                  }
                }}
                placeholder="Ex : Quels sont mes clients les plus rentables et où réduire mes coûts ?"
                className="flex-1 min-h-[42px] max-h-32 px-3.5 py-2.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white placeholder:text-[#6B7280] dark:placeholder:text-[#94A3B8] focus:border-[#D4AF37] outline-none resize-none"
              />
              <button
                type="submit"
                disabled={isStreaming || !input.trim()}
                className="h-[42px] px-4 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] disabled:opacity-40 text-[#111827] text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                {isStreaming ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Analyser
              </button>
            </form>
          </div>

          {/* Right Context Panel */}
          <div className="xl:col-span-4 space-y-4">
            <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5 space-y-3.5">
              <h3 className="text-sm font-semibold text-[#111827] dark:text-white flex items-center gap-2">
                <Database className="h-4 w-4 text-[#D4AF37]" />
                Périmètre analysé
              </h3>
              <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">
                Données agrégées en temps réel pour <span className="font-medium text-[#111827] dark:text-white">{stats.periodLabel}</span> :
              </p>
              <dl className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937] text-xs">
                {[
                  { label: 'Clients', value: stats.clientsCount },
                  { label: 'Projets', value: db.projects.length },
                  { label: 'Devis (période)', value: stats.quotesCount },
                  ...(canViewFinancials
                    ? [
                        { label: 'Factures (période)', value: stats.invoicesCount },
                        { label: 'Paiements (période)', value: stats.paymentsCount },
                        { label: 'Dépenses (période)', value: stats.expensesCount },
                      ]
                    : []),
                  { label: 'Collaborateurs', value: stats.employeesCount },
                  { label: 'Événements à venir', value: stats.upcomingEventsCount },
                  { label: 'Documents stockés', value: stats.documentsCount },
                ].map((row) => (
                  <div key={row.label} className="py-2 flex items-center justify-between gap-2">
                    <dt className="text-[#4B5563] dark:text-[#CBD5E1]">{row.label}</dt>
                    <dd className="font-semibold text-[#111827] dark:text-white tabular-nums">
                      {row.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5 space-y-2.5">
              <h3 className="text-sm font-semibold text-[#111827] dark:text-white flex items-center gap-2">
                {canViewFinancials ? (
                  <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <Lock className="h-4 w-4 text-[#D4AF37]" />
                )}
                Confidentialité & droits
              </h3>
              <p className="text-xs leading-relaxed text-[#4B5563] dark:text-[#CBD5E1]">
                Seuls les indicateurs agrégés nécessaires à l’analyse sont transmis au serveur. Les e-mails, numéros de téléphone et codes d’accès ne sont jamais envoyés.
              </p>
              {!canViewFinancials && (
                <p className="text-xs leading-relaxed text-[#9A7B16] dark:text-[#D4AF37]">
                  Votre rôle actuel masque les montants financiers et les salaires dans le contexte d’analyse.
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Executive Diagnostic */}
      {tab === 'diagnostic' && (
        <div className="space-y-5">
          {reportError && (
            <div className="rounded-xl bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 px-4 py-3 text-xs text-red-700 dark:text-red-300 flex items-start gap-2.5">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{reportError}</span>
            </div>
          )}

          {reportLoading && !lastReport && (
            <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-12 flex flex-col items-center justify-center text-center">
              <Loader2 className="h-8 w-8 animate-spin text-[#D4AF37] mb-3" />
              <p className="text-sm font-semibold text-[#111827] dark:text-white">
                Génération du diagnostic exécutif en cours...
              </p>
              <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                Analyse de vos clients, projets, devis{canViewFinancials ? ', factures, paiements et dépenses' : ''}.
              </p>
            </div>
          )}

          {!lastReport && !reportLoading && (
            <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-12 flex flex-col items-center justify-center text-center">
              <div className="h-12 w-12 rounded-xl bg-[#111827] text-[#D4AF37] flex items-center justify-center mb-4">
                <FileBarChart2 className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-semibold text-[#111827] dark:text-white">
                Aucun diagnostic exécutif enregistré
              </h2>
              <p className="mt-1.5 text-sm text-[#6B7280] dark:text-[#94A3B8] max-w-md">
                Lancez une analyse complète pour obtenir un score de santé, vos points forts, les risques prioritaires et un plan d’action structuré exportable en PDF.
              </p>
              <button
                type="button"
                onClick={() => void handleGenerateReport()}
                className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-sm font-semibold transition-colors"
              >
                <Sparkles className="h-4 w-4" />
                Lancer le diagnostic maintenant
              </button>
            </div>
          )}

          {lastReport && (
            <div className="space-y-5">
              {/* Summary Hero */}
              <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-6 flex flex-col md:flex-row items-center md:items-start gap-6">
                <HealthGauge score={lastReport.healthScore} label={lastReport.healthLabel} />
                <div className="flex-1 min-w-0 space-y-2.5 text-center md:text-left">
                  <div className="flex flex-wrap items-center justify-center md:justify-between gap-2">
                    <h2 className="text-lg font-bold text-[#111827] dark:text-white">
                      Synthèse exécutive
                    </h2>
                    <span className="text-xs text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
                      {lastReport.periodLabel} · {formatDateTime(lastReport.generatedAt, db.settings.timezone)}
                    </span>
                  </div>
                  <p className="text-sm leading-relaxed text-[#374151] dark:text-[#E5E7EB]">
                    {lastReport.executiveSummary}
                  </p>
                  <div className="pt-1 flex flex-wrap justify-center md:justify-start gap-4 text-xs">
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium tabular-nums">
                      {lastReport.strengths.length} point{lastReport.strengths.length > 1 ? 's' : ''} fort{lastReport.strengths.length > 1 ? 's' : ''}
                    </span>
                    <span className="text-amber-700 dark:text-amber-400 font-medium tabular-nums">
                      {lastReport.risks.length} risque{lastReport.risks.length > 1 ? 's' : ''} identifié{lastReport.risks.length > 1 ? 's' : ''}
                    </span>
                    <span className="text-[#9A7B16] dark:text-[#D4AF37] font-medium tabular-nums">
                      {lastReport.recommendations.length} recommandation{lastReport.recommendations.length > 1 ? 's' : ''}
                    </span>
                    {reportLoading && (
                      <span className="inline-flex items-center gap-1.5 text-[#6B7280] dark:text-[#94A3B8]">
                        <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        Actualisation...
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Strengths & Risks */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5 space-y-4">
                  <h3 className="text-sm font-semibold text-[#111827] dark:text-white flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    Points forts
                  </h3>
                  <div className="space-y-3">
                    {lastReport.strengths.map((s, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044]"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-sm font-semibold text-[#111827] dark:text-white">
                            {s.title}
                          </p>
                          <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums shrink-0">
                            {s.metric}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[#4B5563] dark:text-[#CBD5E1]">
                          {s.detail}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5 space-y-4">
                  <h3 className="text-sm font-semibold text-[#111827] dark:text-white flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                    Risques identifiés
                  </h3>
                  <div className="space-y-3">
                    {lastReport.risks.map((r, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044]"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <p className="text-sm font-semibold text-[#111827] dark:text-white">
                            {r.title}
                          </p>
                          <span
                            className={`text-xs font-semibold shrink-0 ${severityClass(r.severity)}`}
                          >
                            {r.severity}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-[#4B5563] dark:text-[#CBD5E1]">
                          {r.detail}
                        </p>
                        <p className="mt-1.5 text-[11px] font-medium text-[#6B7280] dark:text-[#94A3B8]">
                          Impact : {r.impact}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Action Plan */}
              <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] overflow-hidden">
                <div className="px-5 py-4 border-b border-[#E5E7EB] dark:border-[#243044] flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-[#D4AF37]" />
                  <h3 className="text-sm font-semibold text-[#111827] dark:text-white">
                    Plan d’action recommandé
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[700px]">
                    <thead>
                      <tr className="border-b border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/60 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280] dark:text-[#94A3B8]">
                        <th className="py-3 px-4 w-24">Priorité</th>
                        <th className="py-3 px-4">Recommandation</th>
                        <th className="py-3 px-4">Impact attendu</th>
                        <th className="py-3 px-4 w-36">Responsable</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937] text-sm">
                      {lastReport.recommendations.map((rec, idx) => (
                        <tr key={idx} className="hover:bg-[#F9FAFB]/60 dark:hover:bg-[#1A2232]/30">
                          <td className="py-3.5 px-4 align-top">
                            <span
                              className={`text-xs font-semibold whitespace-nowrap ${priorityClass(rec.priority)}`}
                            >
                              {rec.priority}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 align-top">
                            <p className="font-semibold text-[#111827] dark:text-white">
                              {rec.title}
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-[#4B5563] dark:text-[#CBD5E1]">
                              {rec.action}
                            </p>
                          </td>
                          <td className="py-3.5 px-4 align-top text-xs text-[#374151] dark:text-[#E5E7EB]">
                            {rec.expectedImpact}
                          </td>
                          <td className="py-3.5 px-4 align-top text-xs font-medium text-[#6B7280] dark:text-[#94A3B8] whitespace-nowrap">
                            {rec.ownerRole}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Follow-up questions */}
              {lastReport.focusQuestions.length > 0 && (
                <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-[#111827] dark:text-white">
                    Approfondir l’analyse
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {lastReport.focusQuestions.map((q, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => void sendQuestion(q)}
                        className="group p-3.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] hover:border-[#D4AF37] text-left transition-colors flex flex-col justify-between gap-2"
                      >
                        <span className="text-xs font-medium text-[#111827] dark:text-[#E5E7EB] leading-relaxed">
                          {q}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#9A7B16] dark:text-[#D4AF37]">
                          Poser la question
                          <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={confirmClear}
        onClose={() => setConfirmClear(false)}
        onConfirm={clearAiHistory}
        title="Effacer l’historique de conversation ?"
        description="Tous les échanges enregistrés avec l’assistant IA seront supprimés de la base locale. Le dernier diagnostic exécutif sera conservé."
        confirmLabel="Oui, effacer"
      />
    </div>
  );
};
