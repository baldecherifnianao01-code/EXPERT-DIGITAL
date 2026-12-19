import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  File,
  FileArchive,
  FileCheck2,
  FileImage,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  LayoutGrid,
  Link2,
  List,
  Pencil,
  Receipt,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAppData } from '../../hooks/useAppData.tsx';
import {
  formatFileSize,
  getFileBlob,
  getFileExtension,
  MAX_UPLOAD_SIZE_BYTES,
  saveFileBlob,
  SOFT_STORAGE_QUOTA_BYTES,
  triggerBlobDownload,
} from '../../services/fileStorage.ts';
import {
  DOCUMENT_CATEGORIES,
  DOCUMENT_STATUSES,
  type DocumentCategory,
  type DocumentStatus,
  type Invoice,
  type Quote,
  type StoredDocument,
} from '../../types/index.ts';
import {
  calculateQuoteTotals,
  exportInvoiceToPDF,
  exportQuoteToPDF,
  exportToCSV,
  formatCurrency,
  formatDate,
  isSafeUrl,
} from '../../utils/formatters.ts';
import { extractZodErrors, storedDocumentSchema } from '../../utils/validation.ts';
import { ConfirmModal, Modal } from '../ui/Modal.tsx';
import { StatusLabel } from '../ui/StatusLabel.tsx';
import { DocumentPreviewModal } from './DocumentPreviewModal.tsx';

type FolderFilter = 'all' | DocumentCategory | 'clients';
type SourceFilter = 'all' | 'uploaded' | 'generated';
type ViewMode = 'list' | 'grid';
type SortMode = 'recent' | 'name' | 'size';

interface UnifiedEntry {
  kind: 'document' | 'quote' | 'invoice';
  id: string;
  code: string;
  title: string;
  category: DocumentCategory;
  status: string;
  clientId: string | null;
  clientLabel: string;
  date: string;
  size: number;
  doc?: StoredDocument;
  quote?: Quote;
  invoice?: Invoice;
}

function getFileIcon(mimeType: string, fileName: string) {
  const mime = (mimeType || '').toLowerCase();
  const ext = getFileExtension(fileName).toLowerCase();
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)) {
    return FileImage;
  }
  if (
    mime.includes('spreadsheet') ||
    mime.includes('excel') ||
    ['xls', 'xlsx', 'csv'].includes(ext)
  ) {
    return FileSpreadsheet;
  }
  if (mime.includes('zip') || mime.includes('archive') || ['zip', 'rar', '7z', 'tar'].includes(ext)) {
    return FileArchive;
  }
  if (mime === 'application/pdf' || ['pdf', 'doc', 'docx', 'txt', 'md'].includes(ext)) {
    return FileText;
  }
  return File;
}

export const DocumentsPage: React.FC = () => {
  const {
    db,
    can,
    setActiveRoute,
    setSelectedQuoteIdFromSearch,
    setSelectedInvoiceIdFromSearch,
    selectedDocumentIdFromSearch,
    setSelectedDocumentIdFromSearch,
    addDocument,
    updateDocument,
    deleteDocument,
    pushToast,
    logActivity,
  } = useAppData();

  const canManage = can('manage_documents');
  const canDelete = can('delete_documents');

  const [folder, setFolder] = useState<FolderFilter>('all');
  const [selectedClientFolderId, setSelectedClientFolderId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | DocumentStatus>('all');
  const [clientFilter, setClientFilter] = useState<string>('all');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [sortMode, setSortMode] = useState<SortMode>('recent');
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  // Modals state
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadMode, setUploadMode] = useState<'file' | 'external'>('file');
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [editingDoc, setEditingDoc] = useState<StoredDocument | null>(null);
  const [previewDoc, setPreviewDoc] = useState<StoredDocument | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<StoredDocument | null>(null);
  const [saving, setSaving] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dropFileInputRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState({
    title: '',
    category: 'Fichiers clients' as DocumentCategory,
    status: 'Actif' as DocumentStatus,
    clientId: '',
    projectId: '',
    quoteId: '',
    invoiceId: '',
    externalUrl: '',
    tagsText: '',
    notes: '',
  });

  // Handle global search jump
  useEffect(() => {
    if (!selectedDocumentIdFromSearch) return;
    const found = db.documents.find((d) => d.id === selectedDocumentIdFromSearch);
    if (found) {
      setFolder('all');
      setSelectedClientFolderId(null);
      setPreviewDoc(found);
    }
    setSelectedDocumentIdFromSearch(null);
  }, [db.documents, selectedDocumentIdFromSearch, setSelectedDocumentIdFromSearch]);

  // Keep preview item synced after updates/version replacement
  useEffect(() => {
    if (!previewDoc) return;
    const fresh = db.documents.find((d) => d.id === previewDoc.id);
    if (!fresh) setPreviewDoc(null);
    else if (fresh.updatedAt !== previewDoc.updatedAt) setPreviewDoc(fresh);
  }, [db.documents, previewDoc]);

  const clientsById = useMemo(
    () => new Map(db.clients.map((c) => [c.id, c])),
    [db.clients],
  );

  const storageStats = useMemo(() => {
    const uploadedCount = db.documents.length;
    const totalBytes = db.documents.reduce((sum, d) => sum + (d.fileSize || 0), 0);
    const contracts = db.documents.filter((d) => d.category === 'Contrats');
    const signedContracts = contracts.filter((d) => d.status === 'Signé').length;
    const linkedGenerated = db.quotes.length + db.invoices.length;
    const quotaPct = Math.min(100, Math.round((totalBytes / SOFT_STORAGE_QUOTA_BYTES) * 100));
    return {
      uploadedCount,
      totalBytes,
      contractsCount: contracts.length,
      signedContracts,
      linkedGenerated,
      quotaPct,
    };
  }, [db.documents, db.invoices.length, db.quotes.length]);

  // Unified items combining stored files + auto-synced quotes & invoices
  const unifiedEntries = useMemo<UnifiedEntry[]>(() => {
    const list: UnifiedEntry[] = [];

    for (const doc of db.documents) {
      const cli = doc.clientId ? clientsById.get(doc.clientId) : undefined;
      list.push({
        kind: 'document',
        id: doc.id,
        code: doc.documentCode,
        title: doc.title,
        category: doc.category,
        status: doc.status,
        clientId: doc.clientId,
        clientLabel: cli?.companyName || 'Interne / non assigné',
        date: doc.updatedAt || doc.createdAt,
        size: doc.fileSize || 0,
        doc,
      });
    }

    for (const q of db.quotes) {
      list.push({
        kind: 'quote',
        id: `q_${q.id}`,
        code: q.quoteCode,
        title: q.title,
        category: 'Devis',
        status: q.status,
        clientId: q.clientId,
        clientLabel: q.clientCompany || q.clientName || 'Client',
        date: q.updatedAt || q.issueDate,
        size: 0,
        quote: q,
      });
    }

    for (const inv of db.invoices) {
      list.push({
        kind: 'invoice',
        id: `i_${inv.id}`,
        code: inv.invoiceCode,
        title: inv.title,
        category: 'Factures',
        status: inv.status,
        clientId: inv.clientId,
        clientLabel: inv.clientCompany || inv.clientName || 'Client',
        date: inv.updatedAt || inv.issueDate,
        size: 0,
        invoice: inv,
      });
    }

    return list;
  }, [clientsById, db.documents, db.invoices, db.quotes]);

  const folderCounts = useMemo(() => {
    const counts: Record<string, number> = { all: unifiedEntries.length };
    for (const cat of DOCUMENT_CATEGORIES) {
      counts[cat] = unifiedEntries.filter((e) => e.category === cat).length;
    }
    return counts;
  }, [unifiedEntries]);

  const clientFolders = useMemo(() => {
    return db.clients
      .map((c) => {
        const docs = db.documents.filter((d) => d.clientId === c.id);
        const quotes = db.quotes.filter((q) => q.clientId === c.id);
        const invoices = db.invoices.filter((inv) => inv.clientId === c.id);
        const totalSize = docs.reduce((sum, d) => sum + (d.fileSize || 0), 0);
        return {
          client: c,
          docsCount: docs.length,
          quotesCount: quotes.length,
          invoicesCount: invoices.length,
          totalCount: docs.length + quotes.length + invoices.length,
          totalSize,
        };
      })
      .sort((a, b) => b.totalCount - a.totalCount || a.client.companyName.localeCompare(b.client.companyName));
  }, [db.clients, db.documents, db.invoices, db.quotes]);

  const filteredEntries = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = unifiedEntries.filter((item) => {
      if (folder === 'clients') {
        if (!selectedClientFolderId) return false;
        if (item.clientId !== selectedClientFolderId) return false;
      } else if (folder !== 'all' && item.category !== folder) {
        return false;
      }

      if (sourceFilter === 'uploaded' && item.kind !== 'document') return false;
      if (sourceFilter === 'generated' && item.kind === 'document') return false;
      if (statusFilter !== 'all') {
        if (item.kind !== 'document' || item.status !== statusFilter) return false;
      }
      if (clientFilter !== 'all') {
        if (clientFilter === 'unassigned') {
          if (item.clientId) return false;
        } else if (item.clientId !== clientFilter) {
          return false;
        }
      }

      if (q) {
        const extra = item.doc
          ? `${item.doc.fileName} ${item.doc.tags.join(' ')} ${item.doc.notes}`
          : '';
        const haystack = `${item.code} ${item.title} ${item.category} ${item.clientLabel} ${item.status} ${extra}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortMode === 'name') return a.title.localeCompare(b.title, 'fr');
      if (sortMode === 'size') return b.size - a.size;
      return b.date.localeCompare(a.date);
    });
    return list;
  }, [clientFilter, folder, search, selectedClientFolderId, sortMode, sourceFilter, statusFilter, unifiedEntries]);

  const filteredProjects = useMemo(() => {
    if (!form.clientId) return db.projects;
    return db.projects.filter((p) => p.clientId === form.clientId);
  }, [db.projects, form.clientId]);

  const resetForm = (overrides?: Partial<typeof form>) => {
    setFormErrors({});
    setForm({
      title: '',
      category:
        folder !== 'all' && folder !== 'clients'
          ? folder
          : 'Fichiers clients',
      status: 'Actif',
      clientId: selectedClientFolderId || (clientFilter !== 'all' && clientFilter !== 'unassigned' ? clientFilter : ''),
      projectId: '',
      quoteId: '',
      invoiceId: '',
      externalUrl: '',
      tagsText: '',
      notes: '',
      ...overrides,
    });
  };

  const openUploadModal = (mode: 'file' | 'external', files: File[] = []) => {
    setEditingDoc(null);
    setUploadMode(mode);
    setPendingFiles(files);
    const defaultTitle =
      files.length === 1
        ? files[0].name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ')
        : '';
    resetForm({ title: defaultTitle });
    setUploadModalOpen(true);
  };

  const openEditModal = (doc: StoredDocument) => {
    setEditingDoc(doc);
    setUploadMode(doc.storageKind === 'external' ? 'external' : 'file');
    setPendingFiles([]);
    setFormErrors({});
    setForm({
      title: doc.title,
      category: doc.category,
      status: doc.status,
      clientId: doc.clientId || '',
      projectId: doc.projectId || '',
      quoteId: doc.quoteId || '',
      invoiceId: doc.invoiceId || '',
      externalUrl: doc.externalUrl || '',
      tagsText: doc.tags.join(', '),
      notes: doc.notes || '',
    });
    setUploadModalOpen(true);
  };

  const validateSelectedFiles = (files: FileList | File[]): File[] => {
    const valid: File[] = [];
    for (const file of Array.from(files)) {
      if (file.size > MAX_UPLOAD_SIZE_BYTES) {
        pushToast(
          'error',
          `« ${file.name} » dépasse la limite locale de ${formatFileSize(MAX_UPLOAD_SIZE_BYTES)}.`,
        );
      } else {
        valid.push(file);
      }
    }
    return valid;
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingOver(false);
    if (!canManage) return;
    const valid = validateSelectedFiles(e.dataTransfer.files);
    if (valid.length > 0) {
      openUploadModal('file', valid);
    }
  };

  const handleSubmitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErrors({});

    const parsedTags = form.tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    // Multi-file upload uses each filename if title is empty
    const isMultiUpload = !editingDoc && uploadMode === 'file' && pendingFiles.length > 1;
    const effectiveTitle = isMultiUpload
      ? form.title.trim() || pendingFiles[0].name
      : form.title.trim() ||
        (pendingFiles[0]
          ? pendingFiles[0].name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ')
          : '');

    const parsed = storedDocumentSchema.safeParse({
      title: effectiveTitle,
      category: form.category,
      status: form.status,
      clientId: form.clientId || null,
      projectId: form.projectId || null,
      quoteId: form.quoteId || null,
      invoiceId: form.invoiceId || null,
      externalUrl: uploadMode === 'external' ? form.externalUrl : '',
      tags: parsedTags,
      notes: form.notes,
    });

    if (!parsed.success) {
      setFormErrors(extractZodErrors(parsed.error));
      return;
    }

    if (!editingDoc && uploadMode === 'file' && pendingFiles.length === 0) {
      setFormErrors({ file: 'Veuillez sélectionner au moins un fichier à importer.' });
      return;
    }

    if (uploadMode === 'external' && !parsed.data.externalUrl) {
      setFormErrors({ externalUrl: 'Veuillez saisir un lien URL valide (https://...).' });
      return;
    }

    setSaving(true);
    try {
      if (editingDoc) {
        let nextStorageKind = editingDoc.storageKind;
        let nextFileName = editingDoc.fileName;
        let nextMimeType = editingDoc.mimeType;
        let nextFileSize = editingDoc.fileSize;
        let nextVersion = editingDoc.version;

        if (uploadMode === 'external') {
          nextStorageKind = 'external';
        } else if (pendingFiles.length > 0) {
          const f = pendingFiles[0];
          await saveFileBlob(editingDoc.id, f, f.name, f.type);
          nextStorageKind = 'indexeddb';
          nextFileName = f.name;
          nextMimeType = f.type || 'application/octet-stream';
          nextFileSize = f.size;
          nextVersion = editingDoc.storageKind === 'none' ? editingDoc.version : editingDoc.version + 1;
        }

        const res = updateDocument(editingDoc.id, {
          ...parsed.data,
          storageKind: nextStorageKind,
          fileName: nextFileName,
          mimeType: nextMimeType,
          fileSize: nextFileSize,
          version: nextVersion,
        });
        if (!res.ok) {
          pushToast('error', res.error || 'Modification impossible.');
          return;
        }
        setUploadModalOpen(false);
        return;
      }

      // Create external link document
      if (uploadMode === 'external') {
        const res = addDocument({
          ...parsed.data,
          fileName: '',
          mimeType: 'text/uri-list',
          fileSize: 0,
          storageKind: 'external',
          version: 1,
        });
        if (!res.ok) {
          pushToast('error', res.error || 'Enregistrement impossible.');
          return;
        }
        setUploadModalOpen(false);
        return;
      }

      // Create 1 or multiple uploaded files with real IndexedDB persistence
      for (const file of pendingFiles) {
        const docTitle =
          pendingFiles.length === 1
            ? parsed.data.title
            : `${form.title.trim() ? `${form.title.trim()} — ` : ''}${file.name
                .replace(/\.[^/.]+$/, '')
                .replace(/[_-]+/g, ' ')}`;

        const created = addDocument({
          ...parsed.data,
          title: docTitle,
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          fileSize: file.size,
          storageKind: 'indexeddb',
          externalUrl: '',
          version: 1,
        });
        if (!created.ok || !created.data) {
          pushToast('error', created.error || 'Erreur lors de la création de la fiche.');
          return;
        }
        try {
          await saveFileBlob(created.data.id, file, file.name, file.type);
        } catch (err) {
          deleteDocument(created.data.id);
          pushToast(
            'error',
            err instanceof Error ? err.message : 'Erreur lors de l’enregistrement du fichier.',
          );
          return;
        }
      }
      setUploadModalOpen(false);
      setPendingFiles([]);
    } finally {
      setSaving(false);
    }
  };

  const handleReplaceFile = async (doc: StoredDocument, file: File) => {
    const valid = validateSelectedFiles([file]);
    if (valid.length === 0) return;
    const f = valid[0];
    try {
      await saveFileBlob(doc.id, f, f.name, f.type);
      updateDocument(doc.id, {
        fileName: f.name,
        mimeType: f.type || 'application/octet-stream',
        fileSize: f.size,
        storageKind: 'indexeddb',
        externalUrl: '',
        version: doc.storageKind === 'none' ? doc.version : doc.version + 1,
      });
    } catch (err) {
      pushToast(
        'error',
        err instanceof Error ? err.message : 'Impossible de remplacer le fichier.',
      );
    }
  };

  const handleDownloadDocument = async (doc: StoredDocument) => {
    if (doc.storageKind === 'external') {
      if (doc.externalUrl && isSafeUrl(doc.externalUrl)) {
        setPreviewDoc(doc);
      }
      return;
    }
    if (doc.storageKind !== 'indexeddb') {
      pushToast('info', 'Aucun fichier binaire joint. Utilisez « Joindre un fichier ».');
      setPreviewDoc(doc);
      return;
    }
    try {
      const record = await getFileBlob(doc.id);
      if (!record) {
        pushToast('error', 'Fichier binaire introuvable dans le stockage local.');
        return;
      }
      triggerBlobDownload(record.blob, record.fileName || doc.fileName);
      logActivity('EXPORT', 'Document', doc.documentCode, `Téléchargement de ${doc.fileName}.`);
    } catch {
      pushToast('error', 'Erreur lors du téléchargement du fichier.');
    }
  };

  const handleExportIndexCSV = () => {
    exportToCSV(
      `stockage-documents-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Code', 'Source', 'Catégorie', 'Titre', 'Client', 'Statut', 'Fichier', 'Taille (o)', 'Version', 'Mis à jour'],
      filteredEntries.map((item) => [
        item.code,
        item.kind === 'document' ? 'Importé' : item.kind === 'quote' ? 'Devis généré' : 'Facture générée',
        item.category,
        item.title,
        item.clientLabel,
        item.status,
        item.doc?.fileName || item.doc?.externalUrl || 'PDF générable',
        item.size,
        item.doc?.version || 1,
        item.date.slice(0, 10),
      ]),
    );
    logActivity('EXPORT', 'Document', 'Index CSV', `${filteredEntries.length} document(s) exporté(s).`);
    pushToast('success', 'Index des documents exporté en CSV.');
  };

  const navFolders: {
    id: FolderFilter;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count: number;
  }[] = [
    { id: 'all', label: 'Tous les documents', icon: FolderOpen, count: folderCounts.all },
    { id: 'Contrats', label: 'Contrats', icon: FileCheck2, count: folderCounts.Contrats || 0 },
    { id: 'Devis', label: 'Devis', icon: FileText, count: folderCounts.Devis || 0 },
    { id: 'Factures', label: 'Factures', icon: Receipt, count: folderCounts.Factures || 0 },
    {
      id: 'Fichiers clients',
      label: 'Fichiers clients',
      icon: Briefcase,
      count: folderCounts['Fichiers clients'] || 0,
    },
    { id: 'Livrables', label: 'Livrables', icon: Folder, count: folderCounts.Livrables || 0 },
    {
      id: 'Administratif',
      label: 'Administratif',
      icon: FileArchive,
      count: folderCounts.Administratif || 0,
    },
    { id: 'clients', label: 'Dossiers clients', icon: Briefcase, count: db.clients.length },
  ];

  const selectedClientObj = selectedClientFolderId
    ? clientsById.get(selectedClientFolderId)
    : undefined;

  const inputClass =
    'w-full h-10 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white focus:border-[#D4AF37] outline-none';
  const labelClass = 'block text-xs font-medium text-[#374151] dark:text-[#CBD5E1] mb-1.5';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#111827] dark:text-white tracking-tight">
            Espace de stockage
          </h1>
          <p className="mt-1 text-sm text-[#6B7280] dark:text-[#94A3B8]">
            Centralisez vos contrats, devis, factures, livrables et fichiers clients au même endroit.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportIndexCSV}
            disabled={filteredEntries.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs font-medium text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] disabled:opacity-40 whitespace-nowrap shrink-0 transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            Exporter CSV
          </button>
          {canManage && (
            <>
              <button
                type="button"
                onClick={() => openUploadModal('external')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs font-medium text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] whitespace-nowrap shrink-0 transition-colors"
              >
                <Link2 className="h-3.5 w-3.5" />
                Lien externe
              </button>
              <button
                type="button"
                onClick={() => openUploadModal('file')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                <Upload className="h-3.5 w-3.5" />
                Importer un fichier
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
          <p className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8]">
            Fichiers enregistrés
          </p>
          <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
            {storageStats.uploadedCount}
          </p>
          <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
            {formatFileSize(storageStats.totalBytes)} stockés localement
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
          <p className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8]">
            Devis & Factures liés
          </p>
          <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
            {storageStats.linkedGenerated}
          </p>
          <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
            {db.quotes.length} devis · {db.invoices.length} factures
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
          <p className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8]">
            Contrats archivés
          </p>
          <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
            {storageStats.contractsCount}
          </p>
          <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400 tabular-nums">
            {storageStats.signedContracts} signé(s)
          </p>
        </div>

        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8]">
              Espace utilisé
            </p>
            <span className="text-xs font-semibold text-[#111827] dark:text-white tabular-nums">
              {storageStats.quotaPct} %
            </span>
          </div>
          <p className="mt-2 text-lg font-bold text-[#111827] dark:text-white tabular-nums">
            {formatFileSize(storageStats.totalBytes)}{' '}
            <span className="text-xs font-normal text-[#6B7280] dark:text-[#94A3B8]">
              / {formatFileSize(SOFT_STORAGE_QUOTA_BYTES)}
            </span>
          </p>
          <div className="mt-2.5 h-1.5 w-full rounded-full bg-[#F3F4F6] dark:bg-[#1F2937] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#D4AF37] transition-all duration-300"
              style={{ width: `${Math.max(storageStats.totalBytes > 0 ? 2 : 0, storageStats.quotaPct)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)] gap-5 items-start">
        {/* Left Folder Tree */}
        <aside className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-3 space-y-1">
          <p className="px-3 py-1.5 text-xs font-semibold text-[#6B7280] dark:text-[#94A3B8]">
            Dossiers
          </p>
          {navFolders.map((item) => {
            const Icon = item.icon;
            const active = folder === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setFolder(item.id);
                  if (item.id !== 'clients') setSelectedClientFolderId(null);
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs transition-colors ${
                  active
                    ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] font-semibold'
                    : 'text-[#374151] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] font-medium'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate whitespace-nowrap">{item.label}</span>
                </span>
                <span
                  className={`tabular-nums text-[11px] shrink-0 ${
                    active ? 'opacity-90' : 'text-[#6B7280] dark:text-[#94A3B8]'
                  }`}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </aside>

        {/* Right Content Area */}
        <div className="space-y-4 min-w-0">
          {/* Drag & Drop Quick Zone */}
          {canManage && !(folder === 'clients' && !selectedClientFolderId) && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingOver(true);
              }}
              onDragLeave={() => setIsDraggingOver(false)}
              onDrop={handleDrop}
              onClick={() => dropFileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') dropFileInputRef.current?.click();
              }}
              className={`rounded-xl border border-dashed px-5 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 cursor-pointer transition-colors ${
                isDraggingOver
                  ? 'border-[#D4AF37] bg-[#D4AF37]/10'
                  : 'border-[#D1D5DB] dark:border-[#334155] bg-white dark:bg-[#111827] hover:border-[#D4AF37]'
              }`}
            >
              <div className="flex items-center gap-3 text-center sm:text-left">
                <Upload className="h-5 w-5 text-[#D4AF37] shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-[#111827] dark:text-white">
                    Glissez-déposez vos fichiers ici ou cliquez pour parcourir
                  </p>
                  <p className="text-[11px] text-[#6B7280] dark:text-[#94A3B8]">
                    PDF, Word, Excel, images, archives ZIP — jusqu’à {formatFileSize(MAX_UPLOAD_SIZE_BYTES)} par fichier
                  </p>
                </div>
              </div>
              <span className="text-xs font-semibold text-[#9A7B16] dark:text-[#D4AF37] whitespace-nowrap shrink-0">
                Choisir des fichiers
              </span>
              <input
                ref={dropFileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(e) => {
                  const valid = validateSelectedFiles(e.target.files || []);
                  e.target.value = '';
                  if (valid.length > 0) openUploadModal('file', valid);
                }}
              />
            </div>
          )}

          {/* Client Folder Browser */}
          {folder === 'clients' && !selectedClientFolderId ? (
            <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-sm font-semibold text-[#111827] dark:text-white">
                  Dossiers par client ({clientFolders.length})
                </h2>
              </div>
              {clientFolders.length === 0 ? (
                <div className="text-center py-12">
                  <Briefcase className="h-9 w-9 mx-auto text-[#9CA3AF] mb-2" />
                  <p className="text-sm font-medium text-[#111827] dark:text-white">
                    Aucun client enregistré
                  </p>
                  <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                    Ajoutez un client dans le module Clients pour organiser ses dossiers dédiés.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                  {clientFolders.map((cf) => (
                    <button
                      key={cf.client.id}
                      type="button"
                      onClick={() => setSelectedClientFolderId(cf.client.id)}
                      className="text-left rounded-xl border border-[#E5E7EB] dark:border-[#243044] p-4 hover:border-[#D4AF37] hover:bg-[#F9FAFB] dark:hover:bg-[#1A2232] transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <Folder className="h-6 w-6 text-[#D4AF37] shrink-0" />
                        <ChevronRight className="h-4 w-4 text-[#9CA3AF] shrink-0" />
                      </div>
                      <p className="mt-2.5 text-sm font-semibold text-[#111827] dark:text-white truncate">
                        {cf.client.companyName}
                      </p>
                      <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
                        {cf.totalCount} élément(s) · {cf.docsCount} fichier(s)
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
                        {cf.quotesCount} devis · {cf.invoicesCount} factures
                        {cf.totalSize > 0 ? ` · ${formatFileSize(cf.totalSize)}` : ''}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Breadcrumb when inside a client folder */}
              {folder === 'clients' && selectedClientObj && (
                <div className="flex items-center gap-2 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                  <button
                    type="button"
                    onClick={() => setSelectedClientFolderId(null)}
                    className="hover:text-[#111827] dark:hover:text-white font-medium"
                  >
                    Dossiers clients
                  </button>
                  <ChevronRight className="h-3.5 w-3.5" />
                  <span className="font-semibold text-[#111827] dark:text-white">
                    {selectedClientObj.companyName}
                  </span>
                </div>
              )}

              {/* Filters & Controls Bar */}
              <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-4 flex flex-col xl:flex-row xl:items-center gap-3">
                <div className="relative flex-1 min-w-0">
                  <Search className="h-4 w-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Rechercher par titre, fichier, code, client ou mot-clé..."
                    className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#F3F4F6] dark:bg-[#1A2232] border border-transparent focus:border-[#D4AF37] text-sm text-[#111827] dark:text-white outline-none"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={sourceFilter}
                    onChange={(e) => setSourceFilter(e.target.value as SourceFilter)}
                    aria-label="Filtrer par source"
                    className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white outline-none focus:border-[#D4AF37]"
                  >
                    <option value="all">Toutes sources</option>
                    <option value="uploaded">Fichiers importés</option>
                    <option value="generated">Devis & factures générés</option>
                  </select>

                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as 'all' | DocumentStatus)}
                    aria-label="Filtrer par statut"
                    className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white outline-none focus:border-[#D4AF37]"
                  >
                    <option value="all">Tous statuts</option>
                    {DOCUMENT_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>

                  {folder !== 'clients' && (
                    <select
                      value={clientFilter}
                      onChange={(e) => setClientFilter(e.target.value)}
                      aria-label="Filtrer par client"
                      className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white outline-none focus:border-[#D4AF37] max-w-[180px]"
                    >
                      <option value="all">Tous les clients</option>
                      <option value="unassigned">Non assigné / interne</option>
                      {db.clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.companyName}
                        </option>
                      ))}
                    </select>
                  )}

                  <select
                    value={sortMode}
                    onChange={(e) => setSortMode(e.target.value as SortMode)}
                    aria-label="Trier les documents"
                    className="h-9 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs text-[#111827] dark:text-white outline-none focus:border-[#D4AF37]"
                  >
                    <option value="recent">Plus récents</option>
                    <option value="name">Nom (A → Z)</option>
                    <option value="size">Taille</option>
                  </select>

                  <div className="flex items-center p-0.5 rounded-lg bg-[#F3F4F6] dark:bg-[#1A2232]">
                    <button
                      type="button"
                      onClick={() => setViewMode('list')}
                      aria-label="Vue liste"
                      className={`p-1.5 rounded-md transition-colors ${
                        viewMode === 'list'
                          ? 'bg-white dark:bg-[#111827] text-[#111827] dark:text-white shadow-sm'
                          : 'text-[#6B7280] dark:text-[#94A3B8]'
                      }`}
                    >
                      <List className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('grid')}
                      aria-label="Vue grille"
                      className={`p-1.5 rounded-md transition-colors ${
                        viewMode === 'grid'
                          ? 'bg-white dark:bg-[#111827] text-[#111827] dark:text-white shadow-sm'
                          : 'text-[#6B7280] dark:text-[#94A3B8]'
                      }`}
                    >
                      <LayoutGrid className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Empty state */}
              {filteredEntries.length === 0 ? (
                <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] px-6 py-16 text-center">
                  <FolderOpen className="h-10 w-10 mx-auto text-[#9CA3AF] mb-3" />
                  <p className="text-sm font-semibold text-[#111827] dark:text-white">
                    Aucun document dans cette vue
                  </p>
                  <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8] max-w-md mx-auto">
                    Importez un contrat, un brief client ou un livrable, ou ajustez vos filtres de recherche.
                  </p>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => openUploadModal('file')}
                      className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-xs font-semibold"
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Importer un premier fichier
                    </button>
                  )}
                </div>
              ) : viewMode === 'list' ? (
                /* List Table View */
                <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[780px]">
                      <thead>
                        <tr className="border-b border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/60 text-xs font-semibold text-[#6B7280] dark:text-[#94A3B8]">
                          <th className="py-3 px-4">Document</th>
                          <th className="py-3 px-4">Catégorie</th>
                          <th className="py-3 px-4">Client</th>
                          <th className="py-3 px-4">Statut</th>
                          <th className="py-3 px-4 text-right">Taille / Montant</th>
                          <th className="py-3 px-4">Mise à jour</th>
                          <th className="py-3 px-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937] text-sm">
                        {filteredEntries.map((item) => {
                          const Icon =
                            item.kind === 'quote'
                              ? FileText
                              : item.kind === 'invoice'
                                ? Receipt
                                : item.doc?.storageKind === 'external'
                                  ? ExternalLink
                                  : getFileIcon(item.doc?.mimeType || '', item.doc?.fileName || '');
                          const amountTTC = item.quote
                            ? calculateQuoteTotals(
                                item.quote.items,
                                item.quote.globalDiscountPercent,
                                item.quote.taxRate,
                              ).totalTTC
                            : item.invoice
                              ? calculateQuoteTotals(
                                  item.invoice.items,
                                  item.invoice.globalDiscountPercent,
                                  item.invoice.taxRate,
                                ).totalTTC
                              : null;

                          return (
                            <tr
                              key={item.id}
                              className="hover:bg-[#F9FAFB] dark:hover:bg-[#1A2232]/50 transition-colors"
                            >
                              <td className="py-3 px-4 max-w-[300px]">
                                <div className="flex items-start gap-2.5">
                                  <Icon className="h-4 w-4 text-[#D4AF37] shrink-0 mt-0.5" />
                                  <div className="min-w-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (item.doc) setPreviewDoc(item.doc);
                                        else if (item.quote) {
                                          setSelectedQuoteIdFromSearch(item.quote.id);
                                          setActiveRoute('quotes');
                                        } else if (item.invoice) {
                                          setSelectedInvoiceIdFromSearch(item.invoice.id);
                                          setActiveRoute('invoices');
                                        }
                                      }}
                                      className="text-left font-medium text-[#111827] dark:text-white hover:text-[#9A7B16] dark:hover:text-[#D4AF37] truncate block max-w-full"
                                    >
                                      {item.title}
                                    </button>
                                    <p className="text-[11px] text-[#6B7280] dark:text-[#94A3B8] truncate tabular-nums">
                                      {item.code}
                                      {item.doc && ` · v${item.doc.version}`}
                                      {item.doc?.storageKind === 'external' && ' · Lien externe'}
                                      {item.doc?.storageKind === 'none' && ' · Sans fichier joint'}
                                      {item.kind === 'quote' && ' · Devis généré'}
                                      {item.kind === 'invoice' && ' · Facture générée'}
                                    </p>
                                  </div>
                                </div>
                              </td>
                              <td className="py-3 px-4 text-xs text-[#374151] dark:text-[#CBD5E1] whitespace-nowrap">
                                {item.category}
                              </td>
                              <td className="py-3 px-4 text-xs text-[#374151] dark:text-[#CBD5E1] max-w-[160px] truncate">
                                {item.clientLabel}
                              </td>
                              <td className="py-3 px-4">
                                <StatusLabel status={item.status} />
                              </td>
                              <td className="py-3 px-4 text-right text-xs font-mono tabular-nums text-[#111827] dark:text-white whitespace-nowrap">
                                {amountTTC !== null
                                  ? formatCurrency(amountTTC, db.settings.currency)
                                  : formatFileSize(item.size)}
                              </td>
                              <td className="py-3 px-4 text-xs text-[#6B7280] dark:text-[#94A3B8] tabular-nums whitespace-nowrap">
                                {formatDate(item.date, db.settings.timezone)}
                              </td>
                              <td className="py-3 px-4">
                                <div className="flex items-center justify-end gap-1">
                                  {item.doc && (
                                    <>
                                      <button
                                        type="button"
                                        title="Aperçu"
                                        onClick={() => setPreviewDoc(item.doc!)}
                                        className="p-1.5 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                                      >
                                        <Eye className="h-3.5 w-3.5" />
                                      </button>
                                      {item.doc.storageKind === 'indexeddb' && (
                                        <button
                                          type="button"
                                          title="Télécharger"
                                          onClick={() => void handleDownloadDocument(item.doc!)}
                                          className="p-1.5 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                                        >
                                          <Download className="h-3.5 w-3.5" />
                                        </button>
                                      )}
                                      {canManage && (
                                        <button
                                          type="button"
                                          title="Modifier"
                                          onClick={() => openEditModal(item.doc!)}
                                          className="p-1.5 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                                        >
                                          <Pencil className="h-3.5 w-3.5" />
                                        </button>
                                      )}
                                      {canDelete && (
                                        <button
                                          type="button"
                                          title="Supprimer"
                                          onClick={() => setDeleteTarget(item.doc!)}
                                          className="p-1.5 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10"
                                        >
                                          <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                      )}
                                    </>
                                  )}
                                  {item.quote && (
                                    <>
                                      <button
                                        type="button"
                                        title="Exporter PDF"
                                        onClick={() => {
                                          exportQuoteToPDF(item.quote!, db.settings);
                                          pushToast('success', `PDF ${item.quote!.quoteCode} téléchargé.`);
                                        }}
                                        className="p-1.5 rounded-lg text-[#9A7B16] dark:text-[#D4AF37] hover:bg-[#D4AF37]/10"
                                      >
                                        <Download className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        title="Ouvrir dans Devis"
                                        onClick={() => {
                                          setSelectedQuoteIdFromSearch(item.quote!.id);
                                          setActiveRoute('quotes');
                                        }}
                                        className="p-1.5 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                                      >
                                        <ExternalLink className="h-3.5 w-3.5" />
                                      </button>
                                    </>
                                  )}
                                  {item.invoice && (
                                    <>
                                      <button
                                        type="button"
                                        title="Exporter PDF"
                                        onClick={() => {
                                          exportInvoiceToPDF(item.invoice!, db.settings);
                                          pushToast('success', `PDF ${item.invoice!.invoiceCode} téléchargé.`);
                                        }}
                                        className="p-1.5 rounded-lg text-[#9A7B16] dark:text-[#D4AF37] hover:bg-[#D4AF37]/10"
                                      >
                                        <Download className="h-3.5 w-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        title="Ouvrir dans Facturation"
                                        onClick={() => {
                                          setSelectedInvoiceIdFromSearch(item.invoice!.id);
                                          setActiveRoute('invoices');
                                        }}
                                        className="p-1.5 rounded-lg text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                                      >
                                        <ExternalLink className="h-3.5 w-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                /* Grid View */
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredEntries.map((item) => {
                    const Icon =
                      item.kind === 'quote'
                        ? FileText
                        : item.kind === 'invoice'
                          ? Receipt
                          : item.doc?.storageKind === 'external'
                            ? ExternalLink
                            : getFileIcon(item.doc?.mimeType || '', item.doc?.fileName || '');
                    const ext = item.doc?.fileName
                      ? getFileExtension(item.doc.fileName)
                      : item.kind === 'quote'
                        ? 'DEVIS'
                        : item.kind === 'invoice'
                          ? 'FACTURE'
                          : 'LIEN';

                    return (
                      <div
                        key={item.id}
                        className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-4 flex flex-col justify-between gap-4 hover:border-[#D4AF37] transition-colors"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="h-10 w-10 rounded-lg bg-[#F3F4F6] dark:bg-[#1A2232] flex items-center justify-center shrink-0">
                              <Icon className="h-5 w-5 text-[#D4AF37]" />
                            </div>
                            <span className="text-[11px] font-mono text-[#6B7280] dark:text-[#94A3B8]">
                              {ext || 'DOC'}
                            </span>
                          </div>

                          <p className="mt-3 text-sm font-semibold text-[#111827] dark:text-white line-clamp-2">
                            {item.title}
                          </p>
                          <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8] truncate">
                            {item.category} · {item.clientLabel}
                          </p>
                        </div>

                        <div className="space-y-3 pt-2 border-t border-[#F3F4F6] dark:border-[#1F2937]">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <StatusLabel status={item.status} />
                            <span className="text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
                              {item.kind === 'document'
                                ? item.doc?.storageKind === 'indexeddb'
                                  ? formatFileSize(item.size)
                                  : item.doc?.storageKind === 'external'
                                    ? 'Lien'
                                    : 'À joindre'
                                : formatDate(item.date, db.settings.timezone)}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            {item.doc ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setPreviewDoc(item.doc!)}
                                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111827] text-white dark:bg-[#D4AF37] dark:text-[#111827] text-xs font-semibold whitespace-nowrap"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  Ouvrir
                                </button>
                                {item.doc.storageKind === 'indexeddb' && (
                                  <button
                                    type="button"
                                    title="Télécharger"
                                    onClick={() => void handleDownloadDocument(item.doc!)}
                                    className="p-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                                  >
                                    <Download className="h-3.5 w-3.5" />
                                  </button>
                                )}
                                {canManage && (
                                  <button
                                    type="button"
                                    title="Modifier"
                                    onClick={() => openEditModal(item.doc!)}
                                    className="p-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </>
                            ) : item.quote ? (
                              <button
                                type="button"
                                onClick={() => exportQuoteToPDF(item.quote!, db.settings)}
                                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111827] text-white dark:bg-[#D4AF37] dark:text-[#111827] text-xs font-semibold whitespace-nowrap"
                              >
                                <Download className="h-3.5 w-3.5" />
                                Exporter PDF
                              </button>
                            ) : item.invoice ? (
                              <button
                                type="button"
                                onClick={() => exportInvoiceToPDF(item.invoice!, db.settings)}
                                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111827] text-white dark:bg-[#D4AF37] dark:text-[#111827] text-xs font-semibold whitespace-nowrap"
                              >
                                <Download className="h-3.5 w-3.5" />
                                Exporter PDF
                              </button>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Upload / Edit Modal */}
      <Modal
        open={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        title={
          editingDoc
            ? `Modifier ${editingDoc.documentCode}`
            : uploadMode === 'external'
              ? 'Ajouter un lien externe'
              : 'Importer un ou plusieurs fichiers'
        }
        subtitle={
          editingDoc
            ? 'Mettez à jour les informations ou importez une nouvelle version du fichier.'
            : 'Les fichiers sont enregistrés de façon sécurisée dans le stockage local de votre navigateur.'
        }
        size="lg"
      >
        <form onSubmit={handleSubmitModal} className="space-y-4">
          {/* Source Switcher */}
          {!editingDoc && (
            <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F3F4F6] dark:bg-[#1A2232] w-fit">
              <button
                type="button"
                onClick={() => setUploadMode('file')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  uploadMode === 'file'
                    ? 'bg-white dark:bg-[#111827] text-[#111827] dark:text-white shadow-sm'
                    : 'text-[#6B7280] dark:text-[#94A3B8]'
                }`}
              >
                Importer des fichiers
              </button>
              <button
                type="button"
                onClick={() => setUploadMode('external')}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  uploadMode === 'external'
                    ? 'bg-white dark:bg-[#111827] text-[#111827] dark:text-white shadow-sm'
                    : 'text-[#6B7280] dark:text-[#94A3B8]'
                }`}
              >
                Lien cloud externe
              </button>
            </div>
          )}

          {/* File Picker */}
          {uploadMode === 'file' && (
            <div>
              <label className={labelClass}>
                {editingDoc
                  ? 'Remplacer le fichier (optionnel — crée une nouvelle version)'
                  : 'Fichier(s) à importer'}
              </label>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full rounded-xl border border-dashed border-[#D1D5DB] dark:border-[#334155] hover:border-[#D4AF37] bg-[#F9FAFB] dark:bg-[#1A2232] px-4 py-4 text-center transition-colors"
              >
                <div className="flex flex-col items-center gap-1">
                  {editingDoc ? (
                    <RefreshCw className="h-5 w-5 text-[#D4AF37]" />
                  ) : (
                    <Upload className="h-5 w-5 text-[#D4AF37]" />
                  )}
                  <span className="text-xs font-semibold text-[#111827] dark:text-white">
                    {pendingFiles.length > 0
                      ? `${pendingFiles.length} fichier(s) sélectionné(s)`
                      : editingDoc
                        ? `Fichier actuel : ${editingDoc.fileName || 'aucun'}`
                        : 'Cliquez pour sélectionner un ou plusieurs fichiers'}
                  </span>
                  {pendingFiles.length > 0 && (
                    <span className="text-[11px] text-[#6B7280] dark:text-[#94A3B8]">
                      {pendingFiles
                        .map((f) => `${f.name} (${formatFileSize(f.size)})`)
                        .join(' · ')}
                    </span>
                  )}
                </div>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple={!editingDoc}
                className="hidden"
                onChange={(e) => {
                  const valid = validateSelectedFiles(e.target.files || []);
                  e.target.value = '';
                  if (valid.length > 0) {
                    setPendingFiles(valid);
                    if (!editingDoc && valid.length === 1 && !form.title.trim()) {
                      setForm((prev) => ({
                        ...prev,
                        title: valid[0].name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' '),
                      }));
                    }
                  }
                }}
              />
              {formErrors.file && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">{formErrors.file}</p>
              )}
            </div>
          )}

          {/* External URL */}
          {uploadMode === 'external' && (
            <div>
              <label className={labelClass}>URL du document (Google Drive, Dropbox, OneDrive…)</label>
              <input
                type="url"
                value={form.externalUrl}
                onChange={(e) => setForm((f) => ({ ...f, externalUrl: e.target.value }))}
                placeholder="https://drive.google.com/..."
                className={inputClass}
              />
              {formErrors.externalUrl && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {formErrors.externalUrl}
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className={labelClass}>
                {!editingDoc && pendingFiles.length > 1
                  ? 'Préfixe de titre (optionnel — sinon nom de chaque fichier)'
                  : 'Titre du document'}
              </label>
              <input
                type="text"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                placeholder="Ex. Contrat annuel signé — Client ABC"
                className={inputClass}
              />
              {formErrors.title && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">{formErrors.title}</p>
              )}
            </div>

            <div>
              <label className={labelClass}>Dossier / Catégorie</label>
              <select
                value={form.category}
                onChange={(e) =>
                  setForm((f) => ({ ...f, category: e.target.value as DocumentCategory }))
                }
                className={inputClass}
              >
                {DOCUMENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Statut</label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm((f) => ({ ...f, status: e.target.value as DocumentStatus }))
                }
                className={inputClass}
              >
                {DOCUMENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Client associé</label>
              <select
                value={form.clientId}
                onChange={(e) => setForm((f) => ({ ...f, clientId: e.target.value, projectId: '' }))}
                className={inputClass}
              >
                <option value="">Interne / non assigné</option>
                {db.clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Projet associé</label>
              <select
                value={form.projectId}
                onChange={(e) => setForm((f) => ({ ...f, projectId: e.target.value }))}
                className={inputClass}
              >
                <option value="">Aucun projet</option>
                {filteredProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Devis lié (optionnel)</label>
              <select
                value={form.quoteId}
                onChange={(e) => setForm((f) => ({ ...f, quoteId: e.target.value }))}
                className={inputClass}
              >
                <option value="">Aucun devis</option>
                {db.quotes.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.quoteCode} — {q.clientCompany || q.clientName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelClass}>Facture liée (optionnel)</label>
              <select
                value={form.invoiceId}
                onChange={(e) => setForm((f) => ({ ...f, invoiceId: e.target.value }))}
                className={inputClass}
              >
                <option value="">Aucune facture</option>
                {db.invoices.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoiceCode} — {inv.clientCompany || inv.clientName}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className={labelClass}>Mots-clés (séparés par des virgules)</label>
              <input
                type="text"
                value={form.tagsText}
                onChange={(e) => setForm((f) => ({ ...f, tagsText: e.target.value }))}
                placeholder="Ex. contrat, 2026, signé, seo"
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2">
              <label className={labelClass}>Notes & description</label>
              <textarea
                rows={3}
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                placeholder="Informations utiles, échéance de renouvellement, remarques..."
                className="w-full p-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white outline-none focus:border-[#D4AF37]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-3 border-t border-[#E5E7EB] dark:border-[#243044]">
            <button
              type="button"
              onClick={() => setUploadModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] disabled:opacity-50 text-[#111827] text-xs font-semibold"
            >
              {saving
                ? 'Enregistrement…'
                : editingDoc
                  ? 'Mettre à jour'
                  : uploadMode === 'external'
                    ? 'Enregistrer le lien'
                    : pendingFiles.length > 1
                      ? `Importer ${pendingFiles.length} fichiers`
                      : 'Importer et enregistrer'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Preview Modal */}
      <DocumentPreviewModal
        documentItem={previewDoc}
        onClose={() => setPreviewDoc(null)}
        clients={db.clients}
        projects={db.projects}
        quotes={db.quotes}
        invoices={db.invoices}
        timezone={db.settings.timezone}
        canManage={canManage}
        canDelete={canDelete}
        onEdit={(doc) => {
          setPreviewDoc(null);
          openEditModal(doc);
        }}
        onDelete={(doc) => setDeleteTarget(doc)}
        onReplaceFile={handleReplaceFile}
        onNavigateQuote={(id) => {
          setSelectedQuoteIdFromSearch(id);
          setActiveRoute('quotes');
        }}
        onNavigateInvoice={(id) => {
          setSelectedInvoiceIdFromSearch(id);
          setActiveRoute('invoices');
        }}
        onError={(msg) => pushToast('error', msg)}
      />

      {/* Confirm Delete Modal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          const res = deleteDocument(deleteTarget.id);
          if (!res.ok) pushToast('error', res.error || 'Suppression non autorisée.');
          if (previewDoc?.id === deleteTarget.id) setPreviewDoc(null);
        }}
        title="Supprimer ce document ?"
        description={
          deleteTarget
            ? `Le document « ${deleteTarget.title} » (${deleteTarget.documentCode}) et son fichier local associé seront définitivement supprimés.`
            : ''
        }
        confirmLabel="Oui, supprimer"
      />
    </div>
  );
};
