import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  FileText,
  Pencil,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import {
  formatFileSize,
  getFileBlob,
  getFileExtension,
  getPreviewKind,
  triggerBlobDownload,
} from '../../services/fileStorage.ts';
import type { Client, Invoice, Project, Quote, StoredDocument } from '../../types/index.ts';
import { formatDate, formatDateTime, isSafeUrl } from '../../utils/formatters.ts';
import { Modal } from '../ui/Modal.tsx';
import { StatusLabel } from '../ui/StatusLabel.tsx';

interface DocumentPreviewModalProps {
  documentItem: StoredDocument | null;
  onClose: () => void;
  clients: Client[];
  projects: Project[];
  quotes: Quote[];
  invoices: Invoice[];
  timezone: string;
  canManage: boolean;
  canDelete: boolean;
  onEdit: (doc: StoredDocument) => void;
  onDelete: (doc: StoredDocument) => void;
  onReplaceFile: (doc: StoredDocument, file: File) => Promise<void>;
  onNavigateQuote?: (id: string) => void;
  onNavigateInvoice?: (id: string) => void;
  onError: (msg: string) => void;
}

export const DocumentPreviewModal: React.FC<DocumentPreviewModalProps> = ({
  documentItem,
  onClose,
  clients,
  projects,
  quotes,
  invoices,
  timezone,
  canManage,
  canDelete,
  onEdit,
  onDelete,
  onReplaceFile,
  onNavigateQuote,
  onNavigateInvoice,
  onError,
}) => {
  const [loading, setLoading] = useState(false);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [storedBlob, setStoredBlob] = useState<Blob | null>(null);
  const [missingBlob, setMissingBlob] = useState(false);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    setBlobUrl(null);
    setTextContent(null);
    setStoredBlob(null);
    setMissingBlob(false);

    if (!documentItem || documentItem.storageKind !== 'indexeddb') {
      setLoading(false);
      return;
    }

    const load = async () => {
      setLoading(true);
      try {
        const record = await getFileBlob(documentItem.id);
        if (!active) return;
        if (!record) {
          setMissingBlob(true);
          return;
        }
        setStoredBlob(record.blob);
        const kind = getPreviewKind(record.mimeType || documentItem.mimeType, documentItem.fileName);
        if (kind === 'image' || kind === 'pdf') {
          createdUrl = URL.createObjectURL(record.blob);
          setBlobUrl(createdUrl);
        } else if (kind === 'text') {
          const txt = await record.blob.slice(0, 120_000).text();
          if (active) setTextContent(txt);
        }
      } catch {
        if (active) onError('Impossible de charger l’aperçu du fichier.');
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [documentItem, onError]);

  if (!documentItem) return null;

  const client = documentItem.clientId
    ? clients.find((c) => c.id === documentItem.clientId)
    : undefined;
  const project = documentItem.projectId
    ? projects.find((p) => p.id === documentItem.projectId)
    : undefined;
  const quote = documentItem.quoteId
    ? quotes.find((q) => q.id === documentItem.quoteId)
    : undefined;
  const invoice = documentItem.invoiceId
    ? invoices.find((i) => i.id === documentItem.invoiceId)
    : undefined;

  const previewKind = getPreviewKind(documentItem.mimeType, documentItem.fileName);
  const safeExternalUrl =
    documentItem.externalUrl && isSafeUrl(documentItem.externalUrl)
      ? documentItem.externalUrl
      : '';
  const ext = getFileExtension(documentItem.fileName);

  const handleDownload = async () => {
    if (storedBlob) {
      triggerBlobDownload(storedBlob, documentItem.fileName || `${documentItem.documentCode}`);
      return;
    }
    if (documentItem.storageKind === 'indexeddb') {
      const record = await getFileBlob(documentItem.id);
      if (record) {
        triggerBlobDownload(record.blob, record.fileName || documentItem.fileName);
      } else {
        onError('Fichier binaire introuvable dans le stockage local.');
      }
    }
  };

  const handleReplaceChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await onReplaceFile(documentItem, file);
  };

  return (
    <Modal
      open={Boolean(documentItem)}
      onClose={onClose}
      title={documentItem.title}
      subtitle={`${documentItem.documentCode} · ${documentItem.category} · Version ${documentItem.version}`}
      size="xl"
    >
      <div className="space-y-5">
        {/* Top Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E5E7EB] dark:border-[#243044]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
            <StatusLabel status={documentItem.status} />
            <span aria-hidden="true">·</span>
            <span className="font-mono">{ext || 'FICHIER'}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{formatFileSize(documentItem.fileSize)}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              Mis à jour le {formatDateTime(documentItem.updatedAt, timezone)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {documentItem.storageKind === 'indexeddb' && !missingBlob && (
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                <Download className="h-3.5 w-3.5" />
                Télécharger
              </button>
            )}
            {documentItem.storageKind === 'external' && safeExternalUrl && (
              <a
                href={safeExternalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Ouvrir le lien
              </a>
            )}
            {canManage && (
              <>
                <button
                  type="button"
                  onClick={() => replaceInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] whitespace-nowrap shrink-0 transition-colors"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  {documentItem.storageKind === 'none'
                    ? 'Joindre un fichier'
                    : 'Nouvelle version'}
                </button>
                <input
                  ref={replaceInputRef}
                  type="file"
                  onChange={handleReplaceChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => onEdit(documentItem)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#374151] dark:text-[#E5E7EB] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] whitespace-nowrap shrink-0 transition-colors"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Modifier
                </button>
              </>
            )}
            {canDelete && (
              <button
                type="button"
                onClick={() => onDelete(documentItem)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-500/30 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 whitespace-nowrap shrink-0 transition-colors"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Supprimer
              </button>
            )}
          </div>
        </div>

        {/* Preview Area */}
        <div className="rounded-xl border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#0B0F17] overflow-hidden min-h-[260px] flex items-center justify-center">
          {loading ? (
            <p className="text-sm text-[#6B7280] dark:text-[#94A3B8] py-16">
              Chargement de l’aperçu…
            </p>
          ) : documentItem.storageKind === 'external' ? (
            <div className="text-center px-6 py-14 space-y-3 max-w-md">
              <ExternalLink className="h-10 w-10 mx-auto text-[#D4AF37]" />
              <p className="text-sm font-semibold text-[#111827] dark:text-white">
                Document hébergé sur un espace externe
              </p>
              <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] break-all">
                {safeExternalUrl || 'Aucun lien valide enregistré.'}
              </p>
              {safeExternalUrl && (
                <a
                  href={safeExternalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#111827] text-white dark:bg-[#D4AF37] dark:text-[#111827] text-xs font-semibold"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Ouvrir dans un nouvel onglet
                </a>
              )}
            </div>
          ) : documentItem.storageKind === 'none' || missingBlob ? (
            <div className="text-center px-6 py-14 space-y-3 max-w-md">
              <FileText className="h-10 w-10 mx-auto text-[#9CA3AF]" />
              <p className="text-sm font-semibold text-[#111827] dark:text-white">
                {missingBlob
                  ? 'Fichier binaire non présent sur cet appareil'
                  : 'Aucun fichier binaire joint à cette fiche'}
              </p>
              <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">
                {missingBlob
                  ? 'Les métadonnées ont été restaurées. Importez le fichier original pour activer l’aperçu et le téléchargement.'
                  : 'Importez le document réel (PDF, image, Word, Excel…) pour l’archiver et le télécharger à tout moment.'}
              </p>
              {canManage && (
                <button
                  type="button"
                  onClick={() => replaceInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-xs font-semibold"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Joindre le fichier
                </button>
              )}
            </div>
          ) : previewKind === 'image' && blobUrl ? (
            <img
              src={blobUrl}
              alt={documentItem.title}
              referrerPolicy="no-referrer"
              className="max-h-[58vh] w-auto object-contain mx-auto p-3"
            />
          ) : previewKind === 'pdf' && blobUrl ? (
            <iframe
              src={blobUrl}
              title={documentItem.title}
              className="w-full h-[60vh] border-0 bg-white"
            />
          ) : previewKind === 'text' && textContent !== null ? (
            <pre className="w-full max-h-[56vh] overflow-auto p-4 text-xs font-mono text-[#1F2937] dark:text-[#E5E7EB] whitespace-pre-wrap break-words self-start">
              {textContent}
            </pre>
          ) : (
            <div className="text-center px-6 py-14 space-y-3 max-w-md">
              <FileText className="h-10 w-10 mx-auto text-[#D4AF37]" />
              <p className="text-sm font-semibold text-[#111827] dark:text-white">
                Aperçu direct indisponible pour ce format ({ext || 'fichier'})
              </p>
              <p className="text-xs text-[#6B7280] dark:text-[#94A3B8]">
                {documentItem.fileName} · {formatFileSize(documentItem.fileSize)}
              </p>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#111827] text-white dark:bg-[#D4AF37] dark:text-[#111827] text-xs font-semibold"
              >
                <Download className="h-3.5 w-3.5" />
                Télécharger pour ouvrir
              </button>
            </div>
          )}
        </div>

        {/* Metadata Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 pt-1 text-xs">
          <div>
            <p className="text-[#6B7280] dark:text-[#94A3B8] mb-0.5">Fichier d’origine</p>
            <p className="font-medium text-[#111827] dark:text-white break-all">
              {documentItem.fileName || 'Lien externe'}
            </p>
          </div>
          <div>
            <p className="text-[#6B7280] dark:text-[#94A3B8] mb-0.5">Client associé</p>
            <p className="font-medium text-[#111827] dark:text-white">
              {client ? client.companyName : '—'}
            </p>
          </div>
          <div>
            <p className="text-[#6B7280] dark:text-[#94A3B8] mb-0.5">Projet associé</p>
            <p className="font-medium text-[#111827] dark:text-white">
              {project ? project.title : '—'}
            </p>
          </div>
          <div>
            <p className="text-[#6B7280] dark:text-[#94A3B8] mb-0.5">Ajouté par</p>
            <p className="font-medium text-[#111827] dark:text-white">
              {documentItem.uploadedBy || '—'} ·{' '}
              <span className="tabular-nums">
                {formatDate(documentItem.createdAt, timezone)}
              </span>
            </p>
          </div>
          {(quote || invoice) && (
            <div className="md:col-span-2 lg:col-span-4 flex flex-wrap items-center gap-4 pt-1">
              {quote && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigateQuote?.(quote.id);
                  }}
                  className="text-xs font-medium text-[#9A7B16] dark:text-[#D4AF37] hover:underline"
                >
                  Ouvrir le devis lié : {quote.quoteCode}
                </button>
              )}
              {invoice && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigateInvoice?.(invoice.id);
                  }}
                  className="text-xs font-medium text-[#9A7B16] dark:text-[#D4AF37] hover:underline"
                >
                  Ouvrir la facture liée : {invoice.invoiceCode}
                </button>
              )}
            </div>
          )}
          {documentItem.tags.length > 0 && (
            <div className="md:col-span-2 lg:col-span-4">
              <p className="text-[#6B7280] dark:text-[#94A3B8] mb-0.5">Mots-clés</p>
              <p className="font-medium text-[#111827] dark:text-white">
                {documentItem.tags.join(' · ')}
              </p>
            </div>
          )}
          {documentItem.notes && (
            <div className="md:col-span-2 lg:col-span-4">
              <p className="text-[#6B7280] dark:text-[#94A3B8] mb-0.5">Notes</p>
              <p className="text-[#374151] dark:text-[#CBD5E1] whitespace-pre-wrap">
                {documentItem.notes}
              </p>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
