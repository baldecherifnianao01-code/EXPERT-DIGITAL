import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  Lock,
  RefreshCw,
  Table2,
  Upload,
  X,
} from 'lucide-react';
import { useAppData } from '../../hooks/useAppData.tsx';
import type { NavRoute } from '../../types/index.ts';
import {
  EXPORT_MODULE_SPECS,
  IMPORT_ENTITY_SPECS,
  MAX_IMPORT_ROWS,
  autoMapColumns,
  buildExportDataset,
  downloadImportTemplate,
  getImportEntitySpec,
  parseSpreadsheetFile,
  validateImportRows,
  type DuplicatePolicy,
  type ExportModuleKey,
  type ImportEntityKey,
  type ParsedSpreadsheet,
  type ValidatedRowStatus,
} from '../../utils/dataExchange.ts';
import {
  calculateQuoteTotals,
  exportMultiSectionPDF,
  exportToCSV,
  exportToExcel,
  exportToPDF,
  exportWorkbookToExcel,
  formatCurrency,
  formatDateTime,
  type ExcelSheetData,
} from '../../utils/formatters.ts';
import { StatusLabel } from '../ui/StatusLabel.tsx';

type TabMode = 'import' | 'export';

const ENTITY_TO_ROUTE: Record<ImportEntityKey, NavRoute> = {
  clients: 'clients',
  employees: 'employees',
  payments: 'payments',
  expenses: 'finance',
  revenues: 'finance',
  events: 'calendar',
  packs: 'packs',
  projects: 'dashboard',
};

const ROW_STATUS_LABELS: Record<ValidatedRowStatus, string> = {
  valid: 'Valide',
  update: 'Mise à jour',
  duplicate: 'Doublon',
  error: 'Erreur',
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

export const DataExchangePage: React.FC = () => {
  const { db, can, setActiveRoute, batchImportEntities, logActivity, pushToast } = useAppData();

  const [tab, setTab] = useState<TabMode>('import');

  // --- Import State ---
  const [selectedEntity, setSelectedEntity] = useState<ImportEntityKey>('clients');
  const [currentFile, setCurrentFile] = useState<File | null>(null);
  const [parsed, setParsed] = useState<ParsedSpreadsheet | null>(null);
  const [parseError, setParseError] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [duplicatePolicy, setDuplicatePolicy] = useState<DuplicatePolicy>('skip');
  const [previewFilter, setPreviewFilter] = useState<'all' | ValidatedRowStatus>('all');
  const [lastImportResult, setLastImportResult] = useState<{
    entity: ImportEntityKey;
    created: number;
    updated: number;
    skipped: number;
    fileName: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // --- Export State ---
  const accessibleExportModules = useMemo(
    () => EXPORT_MODULE_SPECS.filter((m) => !m.requiredPermission || can(m.requiredPermission)),
    [can],
  );
  const [selectedExports, setSelectedExports] = useState<Set<ExportModuleKey>>(
    () => new Set(['clients', 'employees', 'invoices', 'payments', 'quotes']),
  );

  const entitySpec = useMemo(() => getImportEntitySpec(selectedEntity), [selectedEntity]);
  const canImportEntity = can(entitySpec.permission);

  const totalDbRecords = useMemo(
    () => EXPORT_MODULE_SPECS.reduce((sum, spec) => sum + spec.count(db), 0),
    [db],
  );

  const exchangeLogs = useMemo(
    () =>
      db.activityLogs
        .filter((l) => l.entityType === 'Import / Export' || l.actionType === 'EXPORT')
        .slice(0, 6),
    [db.activityLogs],
  );

  const effectiveSelectedExports = useMemo(
    () => accessibleExportModules.filter((m) => selectedExports.has(m.key)),
    [accessibleExportModules, selectedExports],
  );

  const selectedExportRowsCount = useMemo(
    () => effectiveSelectedExports.reduce((sum, m) => sum + m.count(db), 0),
    [effectiveSelectedExports, db],
  );

  // --- Import Handlers ---
  const handleSelectEntity = (key: ImportEntityKey) => {
    setSelectedEntity(key);
    setLastImportResult(null);
    setPreviewFilter('all');
    if (parsed) {
      setMapping(autoMapColumns(parsed.headers, key));
    }
    const nextSpec = getImportEntitySpec(key);
    if (!nextSpec.supportsUpdate && duplicatePolicy === 'update') {
      setDuplicatePolicy('skip');
    }
  };

  const loadFile = async (file: File, sheetName?: string) => {
    setParseError('');
    setLastImportResult(null);
    setIsParsing(true);
    try {
      const result = await parseSpreadsheetFile(file, sheetName);
      setCurrentFile(file);
      setParsed(result);
      setMapping(autoMapColumns(result.headers, selectedEntity));
      setPreviewFilter('all');
    } catch (err) {
      setParsed(null);
      setCurrentFile(null);
      setParseError(
        err instanceof Error ? err.message : 'Impossible d’analyser ce fichier Excel/CSV.',
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void loadFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void loadFile(file);
    }
  };

  const handleSheetChange = (sheetName: string) => {
    if (currentFile) {
      void loadFile(currentFile, sheetName);
    }
  };

  const handleResetImport = () => {
    setParsed(null);
    setCurrentFile(null);
    setParseError('');
    setMapping({});
    setPreviewFilter('all');
  };

  const validatedRows = useMemo(() => {
    if (!parsed) return [];
    return validateImportRows(selectedEntity, parsed.rows, mapping, db, duplicatePolicy);
  }, [parsed, selectedEntity, mapping, db, duplicatePolicy]);

  const stats = useMemo(() => {
    let valid = 0;
    let update = 0;
    let duplicate = 0;
    let error = 0;
    for (const r of validatedRows) {
      if (r.status === 'valid') valid++;
      else if (r.status === 'update') update++;
      else if (r.status === 'duplicate') duplicate++;
      else error++;
    }
    return { total: validatedRows.length, valid, update, duplicate, error };
  }, [validatedRows]);

  const filteredPreview = useMemo(() => {
    if (previewFilter === 'all') return validatedRows;
    return validatedRows.filter((r) => r.status === previewFilter);
  }, [validatedRows, previewFilter]);

  const missingRequiredFields = useMemo(
    () => entitySpec.fields.filter((f) => f.required && !mapping[f.key]),
    [entitySpec.fields, mapping],
  );

  const handleExecuteImport = () => {
    if (!parsed || !canImportEntity) return;
    const res = batchImportEntities(selectedEntity, validatedRows, parsed.fileName);
    if (!res.ok || !res.data) {
      pushToast('error', res.error || 'Échec de l’importation.');
      return;
    }
    setLastImportResult({
      entity: selectedEntity,
      created: res.data.created,
      updated: res.data.updated,
      skipped: res.data.skipped,
      fileName: parsed.fileName,
    });
    setParsed(null);
    setCurrentFile(null);
    setMapping({});
  };

  const handleExportErrorRows = () => {
    const errorRows = validatedRows.filter((r) => r.status === 'error');
    if (!parsed || errorRows.length === 0) return;
    const headers = ['Ligne', 'Motifs d’erreur', ...parsed.headers];
    const rows = errorRows.map((r) => [
      r.rowIndex,
      r.errors.join(' | '),
      ...parsed.headers.map((h) => r.raw[h] ?? ''),
    ]);
    exportToCSV(`lignes-en-erreur-${selectedEntity}.csv`, headers, rows);
    pushToast('info', `${errorRows.length} ligne(s) en erreur exportée(s) en CSV.`);
  };

  // --- Export Handlers ---
  const toggleExportModule = (key: ExportModuleKey) => {
    setSelectedExports((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const applyPreset = (preset: 'all' | 'commercial' | 'operations' | 'none') => {
    if (preset === 'none') {
      setSelectedExports(new Set());
      return;
    }
    const allowedKeys = new Set(accessibleExportModules.map((m) => m.key));
    if (preset === 'all') {
      setSelectedExports(allowedKeys);
      return;
    }
    if (preset === 'commercial') {
      const target: ExportModuleKey[] = ['clients', 'quotes', 'invoices', 'payments', 'expenses', 'revenues'];
      setSelectedExports(new Set(target.filter((k) => allowedKeys.has(k))));
      return;
    }
    const target: ExportModuleKey[] = ['employees', 'packs', 'projects', 'events', 'documents', 'marketingContents'];
    setSelectedExports(new Set(target.filter((k) => allowedKeys.has(k))));
  };

  const buildSummaryCards = () => {
    const cur = db.settings.currency;
    const cards: { label: string; value: string }[] = [
      { label: 'Clients', value: String(db.clients.length) },
      { label: 'Collaborateurs', value: String(db.employees.length) },
      { label: 'Devis / Factures', value: `${db.quotes.length} / ${db.invoices.length}` },
    ];
    if (can('view_financials')) {
      const collected = db.payments
        .filter((p) => p.status === 'Payé' || p.status === 'Partiel')
        .reduce((s, p) => s + p.amount, 0);
      const invoiced = db.invoices
        .filter((i) => i.status !== 'Annulée')
        .reduce(
          (s, i) => s + calculateQuoteTotals(i.items, i.globalDiscountPercent, i.taxRate).totalTTC,
          0,
        );
      cards.push({ label: 'Total facturé TTC', value: formatCurrency(invoiced, cur) });
      cards.push({ label: 'Total encaissé', value: formatCurrency(collected, cur) });
    }
    return cards;
  };

  const handleExportWorkbook = () => {
    if (effectiveSelectedExports.length === 0) {
      pushToast('error', 'Sélectionnez au moins un module à exporter.');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const summarySheet: ExcelSheetData = {
      name: 'Synthèse',
      headers: ['Module', 'Enregistrements', 'Description'],
      rows: effectiveSelectedExports.map((spec) => [spec.label, spec.count(db), spec.description]),
    };
    const moduleSheets = effectiveSelectedExports.map((spec) => {
      const ds = buildExportDataset(spec.key, db, can);
      return { name: ds.name, headers: ds.headers, rows: ds.rows };
    });
    exportWorkbookToExcel(`expert-digital-export-${today}.xlsx`, [summarySheet, ...moduleSheets]);
    logActivity(
      'EXPORT',
      'Import / Export',
      `Classeur Excel (${effectiveSelectedExports.length} modules)`,
      `Export Excel multi-feuilles généré (${selectedExportRowsCount} lignes).`,
    );
    pushToast(
      'success',
      `Classeur Excel généré (${effectiveSelectedExports.length} module(s), ${selectedExportRowsCount} lignes).`,
    );
  };

  const handleExportDossierPDF = () => {
    if (effectiveSelectedExports.length === 0) {
      pushToast('error', 'Sélectionnez au moins un module à exporter.');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const sections = effectiveSelectedExports.map((spec) => {
      const ds = buildExportDataset(spec.key, db, can);
      return {
        title: `${spec.label} (${ds.rows.length})`,
        subtitle: spec.description,
        headers: ds.headers,
        rows: ds.pdfRows,
      };
    });
    exportMultiSectionPDF({
      filename: `expert-digital-dossier-${today}.pdf`,
      title: 'Dossier consolidé de données',
      subtitle: `Édité le ${formatDateTime(new Date().toISOString(), db.settings.timezone)} · ${effectiveSelectedExports.length} module(s)`,
      companyName: db.settings.companyName,
      companyMeta: `${db.settings.companyName} · ${db.settings.email || ''} · Export consolidé`.replace(/\s·\s$/, ''),
      summaryCards: buildSummaryCards(),
      sections,
    });
    logActivity(
      'EXPORT',
      'Import / Export',
      `Dossier PDF (${effectiveSelectedExports.length} modules)`,
      `Export PDF multi-sections généré (${selectedExportRowsCount} lignes).`,
    );
    pushToast('success', `Dossier PDF généré (${effectiveSelectedExports.length} module(s)).`);
  };

  const handleQuickSingleExport = (moduleKey: ExportModuleKey, format: 'xlsx' | 'csv' | 'pdf') => {
    const spec = EXPORT_MODULE_SPECS.find((m) => m.key === moduleKey);
    if (!spec) return;
    if (spec.requiredPermission && !can(spec.requiredPermission)) {
      pushToast('error', 'Autorisation insuffisante pour exporter ce module.');
      return;
    }
    const ds = buildExportDataset(moduleKey, db, can);
    const today = new Date().toISOString().slice(0, 10);
    const slug = moduleKey.toLowerCase();

    if (format === 'xlsx') {
      exportToExcel(`expert-digital-${slug}-${today}.xlsx`, ds.name, ds.headers, ds.rows);
    } else if (format === 'csv') {
      exportToCSV(`expert-digital-${slug}-${today}.csv`, ds.headers, ds.rows);
    } else {
      exportToPDF({
        filename: `expert-digital-${slug}-${today}.pdf`,
        title: `Export — ${spec.label}`,
        companyName: db.settings.companyName,
        summaryLines: [
          { label: 'Module', value: spec.label },
          { label: 'Enregistrements', value: String(ds.rows.length) },
          { label: 'Date', value: today },
        ],
        headers: ds.headers,
        rows: ds.pdfRows,
      });
    }
    logActivity(
      'EXPORT',
      'Import / Export',
      `${spec.label} (${format.toUpperCase()})`,
      `Export unitaire ${format.toUpperCase()} généré (${ds.rows.length} lignes).`,
    );
    pushToast('success', `${spec.label} exporté en ${format.toUpperCase()}.`);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#111827] dark:text-white tracking-tight">
            Import & Export de données
          </h1>
          <p className="mt-1 text-sm text-[#6B7280] dark:text-[#94A3B8]">
            Importez vos fichiers Excel ou CSV avec validation automatique et exportez vos données en Excel multi-feuilles ou PDF.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setTab('import')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              tab === 'import'
                ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827]'
                : 'border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-[#374151] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            Importer Excel / CSV
          </button>
          <button
            type="button"
            onClick={() => setTab('export')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              tab === 'export'
                ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827]'
                : 'border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-[#374151] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
            }`}
          >
            <Download className="h-3.5 w-3.5" />
            Exporter Excel / PDF
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-4">
          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Enregistrements en base</p>
          <p className="mt-1 text-2xl font-mono font-bold text-[#111827] dark:text-white tabular-nums">
            {totalDbRecords}
          </p>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-4">
          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Modules exportables</p>
          <p className="mt-1 text-2xl font-mono font-bold text-[#111827] dark:text-white tabular-nums">
            {accessibleExportModules.length}
          </p>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-4">
          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Formats supportés</p>
          <p className="mt-1 text-lg font-mono font-bold text-[#9A7B16] dark:text-[#D4AF37]">
            XLSX · CSV · PDF
          </p>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-4">
          <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Opérations récentes</p>
          <p className="mt-1 text-2xl font-mono font-bold text-[#111827] dark:text-white tabular-nums">
            {exchangeLogs.length}
          </p>
        </div>
      </div>

      {/* ===================== IMPORT TAB ===================== */}
      {tab === 'import' && (
        <div className="space-y-6">
          {/* Last import confirmation banner */}
          {lastImportResult && (
            <div className="rounded-xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-emerald-900 dark:text-emerald-300">
                    Importation réussie depuis {lastImportResult.fileName}
                  </p>
                  <p className="text-xs text-emerald-800 dark:text-emerald-400 tabular-nums mt-0.5">
                    {lastImportResult.created} créé(s) · {lastImportResult.updated} mis à jour · {lastImportResult.skipped} ignoré(s)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveRoute(ENTITY_TO_ROUTE[lastImportResult.entity])}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#111827] text-white dark:bg-[#D4AF37] dark:text-[#111827] text-xs font-semibold whitespace-nowrap shrink-0 self-start sm:self-center"
              >
                Voir le module
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Step 1: Select Entity */}
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#111827] dark:text-white flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] text-[11px] font-bold">
                    1
                  </span>
                  Choisir la table de destination
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] mt-1">
                  Téléchargez un modèle prêt à remplir pour éviter toute erreur de format.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => downloadImportTemplate(selectedEntity, 'xlsx')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  Modèle Excel
                </button>
                <button
                  type="button"
                  onClick={() => downloadImportTemplate(selectedEntity, 'csv')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] whitespace-nowrap shrink-0"
                >
                  <FileDown className="h-3.5 w-3.5 text-[#9A7B16] dark:text-[#D4AF37]" />
                  Modèle CSV
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {IMPORT_ENTITY_SPECS.map((spec) => {
                const active = spec.key === selectedEntity;
                const allowed = can(spec.permission);
                return (
                  <button
                    key={spec.key}
                    type="button"
                    onClick={() => handleSelectEntity(spec.key)}
                    className={`text-left p-3.5 rounded-xl border transition-colors ${
                      active
                        ? 'border-[#D4AF37] bg-[#D4AF37]/[0.07]'
                        : 'border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/50 hover:border-[#D4AF37]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#111827] dark:text-white truncate">
                        {spec.pluralLabel}
                      </span>
                      {!allowed && <Lock className="h-3.5 w-3.5 text-[#9CA3AF] shrink-0" />}
                    </div>
                    <p className="mt-1 text-[11px] text-[#6B7280] dark:text-[#94A3B8] line-clamp-2">
                      {spec.description}
                    </p>
                  </button>
                );
              })}
            </div>

            {!canImportEntity && (
              <div className="rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300 flex items-center gap-2">
                <Lock className="h-4 w-4 shrink-0" />
                Votre rôle actuel ne dispose pas des droits pour importer dans « {entitySpec.pluralLabel} ».
              </div>
            )}
          </div>

          {/* Step 2: Upload File */}
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#111827] dark:text-white flex items-center gap-2">
                <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] text-[11px] font-bold">
                  2
                </span>
                Charger un fichier Excel (.xlsx, .xls) ou CSV (.csv)
              </h2>
              {parsed && (
                <button
                  type="button"
                  onClick={handleResetImport}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#6B7280] dark:text-[#94A3B8] hover:text-red-600 dark:hover:text-red-400"
                >
                  <X className="h-3.5 w-3.5" />
                  Retirer le fichier
                </button>
              )}
            </div>

            {!parsed ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
                }}
                className={`border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition-colors ${
                  isDragging
                    ? 'border-[#D4AF37] bg-[#D4AF37]/10'
                    : 'border-[#D1D5DB] dark:border-[#334155] hover:border-[#D4AF37] bg-[#F9FAFB] dark:bg-[#1A2232]/40'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <div className="mx-auto w-11 h-11 rounded-xl bg-[#111827] text-[#D4AF37] flex items-center justify-center mb-3">
                  {isParsing ? (
                    <RefreshCw className="h-5 w-5 animate-spin" />
                  ) : (
                    <Upload className="h-5 w-5" />
                  )}
                </div>
                <p className="text-sm font-semibold text-[#111827] dark:text-white">
                  {isParsing
                    ? 'Analyse du fichier en cours...'
                    : 'Glissez-déposez votre fichier ici ou cliquez pour parcourir'}
                </p>
                <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                  Formats acceptés : .xlsx, .xls, .csv (UTF-8, séparateur « ; » ou « , ») · Max. 10 Mo · {MAX_IMPORT_ROWS} lignes max.
                </p>
              </div>
            ) : (
              <div className="rounded-xl bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <FileSpreadsheet className="h-8 w-8 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#111827] dark:text-white truncate">
                      {parsed.fileName}
                    </p>
                    <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
                      {formatFileSize(parsed.fileSize)} · {parsed.rows.length} ligne(s) détectée(s) · {parsed.headers.length} colonne(s)
                      {parsed.truncated ? ` (limité aux ${MAX_IMPORT_ROWS} premières)` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  {parsed.sheetNames.length > 1 && (
                    <div className="flex items-center gap-2">
                      <label className="text-xs text-[#6B7280] dark:text-[#94A3B8]">Feuille :</label>
                      <select
                        value={parsed.activeSheet}
                        onChange={(e) => handleSheetChange(e.target.value)}
                        className="h-8 px-2.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs text-[#111827] dark:text-white"
                      >
                        {parsed.sheetNames.map((sn) => (
                          <option key={sn} value={sn}>
                            {sn}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <label className="text-xs text-[#6B7280] dark:text-[#94A3B8] whitespace-nowrap">
                      Doublons ({entitySpec.duplicateKeyLabel}) :
                    </label>
                    <select
                      value={duplicatePolicy}
                      onChange={(e) => setDuplicatePolicy(e.target.value as DuplicatePolicy)}
                      className="h-8 px-2.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs text-[#111827] dark:text-white"
                    >
                      <option value="skip">Ignorer les doublons</option>
                      {entitySpec.supportsUpdate ? (
                        <option value="update">Mettre à jour les fiches</option>
                      ) : (
                        <option value="create">Créer quand même</option>
                      )}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {parseError && (
              <div className="rounded-lg bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-400 flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {parseError}
              </div>
            )}
          </div>

          {/* Step 3: Column Mapping */}
          {parsed && (
            <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[#111827] dark:text-white flex items-center gap-2">
                    <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] text-[11px] font-bold">
                      3
                    </span>
                    Associer les colonnes du fichier
                  </h2>
                  <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] mt-1">
                    La correspondance automatique a pré-associé vos colonnes. Ajustez si nécessaire.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMapping(autoMapColumns(parsed.headers, selectedEntity))}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9A7B16] dark:text-[#D4AF37] hover:underline whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Réassocier automatiquement
                </button>
              </div>

              {missingRequiredFields.length > 0 && (
                <div className="rounded-lg bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 px-3.5 py-2 text-xs text-amber-800 dark:text-amber-300">
                  Champs obligatoires non associés :{' '}
                  <span className="font-semibold">
                    {missingRequiredFields.map((f) => f.label).join(', ')}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {entitySpec.fields.map((field) => {
                  const chosenHeader = mapping[field.key] || '';
                  const sampleVal =
                    chosenHeader && parsed.rows[0] ? parsed.rows[0][chosenHeader] : '';
                  return (
                    <div
                      key={field.key}
                      className={`p-3 rounded-lg border ${
                        field.required && !chosenHeader
                          ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50/40 dark:bg-amber-500/[0.04]'
                          : 'border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <label className="text-xs font-medium text-[#111827] dark:text-white truncate">
                          {field.label}
                          {field.required && <span className="text-red-500 ml-0.5">*</span>}
                        </label>
                      </div>
                      <select
                        value={chosenHeader}
                        onChange={(e) =>
                          setMapping((prev) => ({ ...prev, [field.key]: e.target.value }))
                        }
                        className="w-full h-8 px-2 rounded-md border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs text-[#111827] dark:text-white outline-none focus:border-[#D4AF37]"
                      >
                        <option value="">— Ignorer ce champ —</option>
                        {parsed.headers.map((h) => (
                          <option key={h} value={h}>
                            {h}
                          </option>
                        ))}
                      </select>
                      {chosenHeader && (
                        <p className="mt-1 text-[11px] text-[#6B7280] dark:text-[#94A3B8] truncate">
                          Ex. : {sampleVal || '—'}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Step 4: Validation Preview & Confirm */}
          {parsed && (
            <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] overflow-hidden">
              <div className="p-5 border-b border-[#E5E7EB] dark:border-[#243044] flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div>
                  <h2 className="text-sm font-semibold text-[#111827] dark:text-white flex items-center gap-2">
                    <span className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] text-[11px] font-bold">
                      4
                    </span>
                    Vérification avant importation
                  </h2>
                  <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] mt-1 tabular-nums">
                    {stats.valid} prête(s) à créer · {stats.update} mise(s) à jour · {stats.duplicate} doublon(s) · {stats.error} erreur(s)
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {stats.error > 0 && (
                    <button
                      type="button"
                      onClick={handleExportErrorRows}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 dark:border-red-500/30 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 whitespace-nowrap shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Exporter les erreurs
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={!canImportEntity || stats.valid + stats.update === 0}
                    onClick={handleExecuteImport}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] disabled:opacity-40 text-[#111827] text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Importer {stats.valid + stats.update} ligne(s)
                  </button>
                </div>
              </div>

              {/* Filter tabs */}
              <div className="px-5 py-3 border-b border-[#E5E7EB] dark:border-[#243044] flex flex-wrap gap-1.5 bg-[#F9FAFB] dark:bg-[#1A2232]/40">
                {(
                  [
                    { id: 'all', label: `Toutes (${stats.total})` },
                    { id: 'valid', label: `Valides (${stats.valid})` },
                    { id: 'update', label: `Mises à jour (${stats.update})` },
                    { id: 'duplicate', label: `Doublons (${stats.duplicate})` },
                    { id: 'error', label: `Erreurs (${stats.error})` },
                  ] as { id: 'all' | ValidatedRowStatus; label: string }[]
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPreviewFilter(f.id)}
                    className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap tabular-nums ${
                      previewFilter === f.id
                        ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] font-semibold'
                        : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#E5E7EB]/60 dark:hover:bg-[#243044]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
                <table className="w-full text-left border-collapse min-w-[680px]">
                  <thead className="sticky top-0 bg-[#F9FAFB] dark:bg-[#1A2232] border-b border-[#E5E7EB] dark:border-[#243044] text-[11.5px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                    <tr>
                      <th className="py-2.5 px-4 w-20">Ligne</th>
                      <th className="py-2.5 px-4 w-32">Statut</th>
                      <th className="py-2.5 px-4">Aperçu des données</th>
                      <th className="py-2.5 px-4">Contrôle & remarques</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937] text-xs">
                    {filteredPreview.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-[#6B7280] dark:text-[#94A3B8]">
                          Aucune ligne dans cette catégorie.
                        </td>
                      </tr>
                    ) : (
                      filteredPreview.slice(0, 120).map((row) => (
                        <tr key={row.rowIndex} className="hover:bg-[#F9FAFB] dark:hover:bg-[#1A2232]/40">
                          <td className="py-2.5 px-4 font-mono text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
                            #{row.rowIndex}
                          </td>
                          <td className="py-2.5 px-4">
                            <StatusLabel status={ROW_STATUS_LABELS[row.status]} />
                          </td>
                          <td className="py-2.5 px-4 font-medium text-[#111827] dark:text-white">
                            {row.summary}
                          </td>
                          <td className="py-2.5 px-4">
                            {row.errors.length > 0 ? (
                              <span className="text-red-600 dark:text-red-400">
                                {row.errors.join(' ')}
                              </span>
                            ) : row.warnings.length > 0 ? (
                              <span className="text-amber-700 dark:text-amber-400">
                                {row.warnings.join(' ')}
                              </span>
                            ) : (
                              <span className="text-emerald-700 dark:text-emerald-400">
                                Prête à être enregistrée
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                {filteredPreview.length > 120 && (
                  <p className="px-4 py-2.5 text-[11px] text-[#6B7280] dark:text-[#94A3B8] border-t border-[#E5E7EB] dark:border-[#243044]">
                    Affichage des 120 premières lignes sur {filteredPreview.length}. Toutes les lignes valides seront importées.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================== EXPORT TAB ===================== */}
      {tab === 'export' && (
        <div className="space-y-6">
          {/* Action bar */}
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-[#111827] dark:text-white">
                  Sélection rapide :
                </span>
                <button
                  type="button"
                  onClick={() => applyPreset('all')}
                  className="px-2.5 py-1 rounded-md border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#374151] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                >
                  Tout sélectionner
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('commercial')}
                  className="px-2.5 py-1 rounded-md border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#374151] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                >
                  Commercial & Finance
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('operations')}
                  className="px-2.5 py-1 rounded-md border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#374151] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                >
                  Opérations
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('none')}
                  className="px-2.5 py-1 rounded-md text-xs font-medium text-[#6B7280] dark:text-[#94A3B8] hover:underline"
                >
                  Effacer
                </button>
              </div>
              <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
                {effectiveSelectedExports.length} module(s) sélectionné(s) · {selectedExportRowsCount} ligne(s) au total
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                disabled={effectiveSelectedExports.length === 0}
                onClick={handleExportWorkbook}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] disabled:opacity-40 text-[#111827] text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="h-4 w-4" />
                Exporter Excel (.xlsx)
              </button>
              <button
                type="button"
                disabled={effectiveSelectedExports.length === 0}
                onClick={handleExportDossierPDF}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#111827] hover:bg-[#1F2937] dark:bg-white dark:text-[#111827] dark:hover:bg-[#E5E7EB] disabled:opacity-40 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <FileText className="h-4 w-4" />
                Exporter Dossier PDF
              </button>
            </div>
          </div>

          {/* Modules Table / Checklist */}
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[680px]">
                <thead>
                  <tr className="border-b border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/60 text-[11.5px] font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                    <th className="py-3 px-4 w-12"></th>
                    <th className="py-3 px-4">Module</th>
                    <th className="py-3 px-4">Contenu exporté</th>
                    <th className="py-3 px-4 text-right w-28">Lignes</th>
                    <th className="py-3 px-4 text-right w-56">Export rapide</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937] text-xs sm:text-sm">
                  {EXPORT_MODULE_SPECS.map((spec) => {
                    const allowed = !spec.requiredPermission || can(spec.requiredPermission);
                    const checked = allowed && selectedExports.has(spec.key);
                    const count = spec.count(db);
                    return (
                      <tr
                        key={spec.key}
                        className={`transition-colors ${
                          !allowed
                            ? 'opacity-55'
                            : checked
                              ? 'bg-[#D4AF37]/[0.04]'
                              : 'hover:bg-[#F9FAFB] dark:hover:bg-[#1A2232]/40'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <input
                            type="checkbox"
                            disabled={!allowed}
                            checked={checked}
                            onChange={() => toggleExportModule(spec.key)}
                            aria-label={`Sélectionner ${spec.label}`}
                            className="h-4 w-4 rounded border-[#D1D5DB] text-[#D4AF37] accent-[#D4AF37] cursor-pointer disabled:cursor-not-allowed"
                          />
                        </td>
                        <td className="py-3 px-4 font-semibold text-[#111827] dark:text-white whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <Table2 className="h-4 w-4 text-[#D4AF37] shrink-0" />
                            <span>{spec.label}</span>
                            {!allowed && <Lock className="h-3.5 w-3.5 text-[#9CA3AF]" />}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                          {spec.description}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-[#111827] dark:text-white tabular-nums">
                          {count}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={!allowed}
                              onClick={() => handleQuickSingleExport(spec.key, 'xlsx')}
                              className="px-2.5 py-1 rounded-md border border-[#E5E7EB] dark:border-[#243044] text-[11px] font-medium text-[#111827] dark:text-white hover:border-[#D4AF37] disabled:opacity-40 whitespace-nowrap"
                            >
                              Excel
                            </button>
                            <button
                              type="button"
                              disabled={!allowed}
                              onClick={() => handleQuickSingleExport(spec.key, 'csv')}
                              className="px-2.5 py-1 rounded-md border border-[#E5E7EB] dark:border-[#243044] text-[11px] font-medium text-[#111827] dark:text-white hover:border-[#D4AF37] disabled:opacity-40 whitespace-nowrap"
                            >
                              CSV
                            </button>
                            <button
                              type="button"
                              disabled={!allowed}
                              onClick={() => handleQuickSingleExport(spec.key, 'pdf')}
                              className="px-2.5 py-1 rounded-md border border-[#E5E7EB] dark:border-[#243044] text-[11px] font-medium text-[#111827] dark:text-white hover:border-[#D4AF37] disabled:opacity-40 whitespace-nowrap"
                            >
                              PDF
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Recent Activity */}
      {exchangeLogs.length > 0 && (
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
          <div className="flex items-center gap-2 mb-3">
            <ArrowLeftRight className="h-4 w-4 text-[#D4AF37]" />
            <h2 className="text-sm font-semibold text-[#111827] dark:text-white">
              Historique récent des imports & exports
            </h2>
          </div>
          <div className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937]">
            {exchangeLogs.map((log) => (
              <div
                key={log.id}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-[#111827] dark:text-white">
                    {log.entityLabel}
                  </span>
                  <span className="mx-2 text-[#9CA3AF]">·</span>
                  <span className="text-[#4B5563] dark:text-[#CBD5E1]">{log.message}</span>
                </div>
                <span className="text-[11px] text-[#6B7280] dark:text-[#94A3B8] tabular-nums shrink-0">
                  {formatDateTime(log.createdAt, db.settings.timezone)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
