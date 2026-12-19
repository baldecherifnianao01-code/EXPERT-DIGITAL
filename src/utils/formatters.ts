import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  type Client,
  type CompanySettings,
  type CurrencyCode,
  type DateRangeFilter,
  type Invoice,
  type Payment,
  type Quote,
  type QuoteLineItem,
} from '../types/index.ts';

export function formatCurrency(amount: number, currency: CurrencyCode = 'MAD'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  try {
    return new Intl.NumberFormat('fr-MA', {
      style: 'currency',
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(safe);
  } catch {
    return `${Math.round(safe).toLocaleString('fr-FR')} ${currency}`;
  }
}

export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat('fr-FR').format(Math.round(value));
}

export function formatDate(
  isoDate: string | null | undefined,
  timezone = 'Africa/Casablanca',
): string {
  if (!isoDate) return '—';
  const date = new Date(isoDate.length === 10 ? `${isoDate}T12:00:00` : isoDate);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: timezone,
  }).format(date);
}

export function formatDateTime(
  isoDate: string,
  timezone = 'Africa/Casablanca',
): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: timezone,
  }).format(date);
}

export function formatTodayHeader(timezone = 'Africa/Casablanca'): string {
  const now = new Date();
  const formatted = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: timezone,
  }).format(now);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function getMonthKey(isoDate: string): string {
  if (!isoDate) return '';
  return isoDate.slice(0, 7); // YYYY-MM
}

export function formatMonthLabel(monthKey: string): string {
  if (!monthKey || monthKey.length < 7) return monthKey;
  const [y, m] = monthKey.split('-').map(Number);
  const date = new Date(y, (m || 1) - 1, 1);
  return new Intl.DateTimeFormat('fr-FR', { month: 'short', year: '2-digit' }).format(date);
}

export function getDateRangeBounds(filter: DateRangeFilter): { start: Date; end: Date } {
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  const start = new Date(end);

  switch (filter.preset) {
    case '7d':
      start.setDate(start.getDate() - 6);
      break;
    case '30d':
      start.setDate(start.getDate() - 29);
      break;
    case '3m':
      start.setMonth(start.getMonth() - 3);
      break;
    case '6m':
      start.setMonth(start.getMonth() - 6);
      break;
    case '12m':
      start.setMonth(start.getMonth() - 12);
      break;
    case 'custom': {
      const s = filter.startDate ? new Date(`${filter.startDate}T00:00:00`) : new Date(end);
      const e = filter.endDate ? new Date(`${filter.endDate}T23:59:59`) : end;
      return {
        start: Number.isNaN(s.getTime()) ? new Date(end.getFullYear(), 0, 1) : s,
        end: Number.isNaN(e.getTime()) ? end : e,
      };
    }
  }
  start.setHours(0, 0, 0, 0);
  return { start, end };
}

export function isDateInRange(isoDate: string, filter: DateRangeFilter): boolean {
  if (!isoDate) return false;
  const d = new Date(isoDate.length === 10 ? `${isoDate}T12:00:00` : isoDate);
  if (Number.isNaN(d.getTime())) return false;
  const { start, end } = getDateRangeBounds(filter);
  return d >= start && d <= end;
}

export function isSafeUrl(url: string): boolean {
  if (!url) return true;
  if (url.startsWith('/') || url.startsWith('data:image/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmed = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${trimmed.replace(/"/g, '""')}"`;
}

export function exportToCSV(
  filename: string,
  headers: string[],
  rows: (string | number | null | undefined)[][],
): void {
  const csvLines = [
    headers.map(sanitizeCsvCell).join(';'),
    ...rows.map((row) => row.map(sanitizeCsvCell).join(';')),
  ];
  const bom = '\uFEFF';
  const blob = new Blob([bom + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function sanitizeSpreadsheetValue(
  cell: string | number | null | undefined,
): string | number {
  if (typeof cell === 'number') return Number.isFinite(cell) ? cell : 0;
  const str = String(cell ?? '');
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
}

export interface ExcelSheetData {
  name: string;
  headers: string[];
  rows: (string | number | null | undefined)[][];
}

function buildSafeSheet(headers: string[], rows: (string | number | null | undefined)[][]): XLSX.WorkSheet {
  const safeHeaders = headers.map((h) => String(sanitizeSpreadsheetValue(h)));
  const safeRows = rows.map((row) => row.map(sanitizeSpreadsheetValue));
  const ws = XLSX.utils.aoa_to_sheet([safeHeaders, ...safeRows]);
  ws['!cols'] = safeHeaders.map((header, colIdx) => {
    let maxLen = header.length;
    for (let r = 0; r < Math.min(safeRows.length, 200); r++) {
      const val = String(safeRows[r]?.[colIdx] ?? '');
      if (val.length > maxLen) maxLen = val.length;
    }
    return { wch: Math.min(48, Math.max(12, maxLen + 3)) };
  });
  return ws;
}

export function exportToExcel(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: (string | number | null | undefined)[][],
): void {
  const worksheet = buildSafeSheet(headers, rows);
  const workbook = XLSX.utils.book_new();
  const safeName = sheetName.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Feuille';
  XLSX.utils.book_append_sheet(workbook, worksheet, safeName);
  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportWorkbookToExcel(filename: string, sheets: ExcelSheetData[]): void {
  const workbook = XLSX.utils.book_new();
  const usedNames = new Set<string>();
  for (const sheet of sheets) {
    let baseName = sheet.name.replace(/[\\/?*[\]:]/g, ' ').trim().slice(0, 31) || 'Feuille';
    let candidate = baseName;
    let suffix = 2;
    while (usedNames.has(candidate)) {
      const tag = ` (${suffix++})`;
      candidate = `${baseName.slice(0, 31 - tag.length)}${tag}`;
    }
    usedNames.add(candidate);
    XLSX.utils.book_append_sheet(workbook, buildSafeSheet(sheet.headers, sheet.rows), candidate);
  }
  XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportMultiSectionPDF(options: {
  filename: string;
  title: string;
  subtitle?: string;
  companyName?: string;
  companyMeta?: string;
  summaryCards?: { label: string; value: string }[];
  sections: {
    title: string;
    subtitle?: string;
    headers: string[];
    rows: (string | number)[][];
  }[];
}): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 32;

  const drawHeader = (isFirstPage: boolean) => {
    doc.setFillColor(17, 24, 39);
    doc.rect(0, 0, pageWidth, isFirstPage ? 70 : 42, 'F');
    doc.setFillColor(212, 175, 55);
    doc.rect(0, isFirstPage ? 70 : 42, pageWidth, 3, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isFirstPage ? 16 : 11);
    doc.text(options.companyName || 'EXPERT DIGITAL', margin, isFirstPage ? 30 : 25);

    doc.setTextColor(212, 175, 55);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(isFirstPage ? 10 : 8.5);
    doc.text(options.title, isFirstPage ? margin : margin + 170, isFirstPage ? 49 : 25);

    doc.setTextColor(209, 213, 219);
    doc.setFontSize(8.5);
    doc.text(
      options.subtitle || `Édité le ${formatDateTime(new Date().toISOString())}`,
      pageWidth - margin,
      isFirstPage ? 39 : 25,
      { align: 'right' },
    );
  };

  drawHeader(true);
  let cursorY = 92;

  if (options.summaryCards && options.summaryCards.length > 0) {
    const count = Math.min(options.summaryCards.length, 5);
    const gap = 10;
    const cardW = (pageWidth - margin * 2 - gap * (count - 1)) / count;
    options.summaryCards.slice(0, count).forEach((card, idx) => {
      const cx = margin + idx * (cardW + gap);
      doc.setFillColor(249, 250, 251);
      doc.setDrawColor(229, 231, 235);
      doc.rect(cx, cursorY, cardW, 46, 'FD');
      doc.setTextColor(107, 114, 128);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.text(card.label, cx + 10, cursorY + 17);
      doc.setTextColor(17, 24, 39);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.text(card.value, cx + 10, cursorY + 35);
    });
    cursorY += 64;
  }

  options.sections.forEach((section, sIdx) => {
    if (sIdx > 0 && cursorY > pageHeight - 170) {
      doc.addPage();
      drawHeader(false);
      cursorY = 66;
    }

    doc.setTextColor(17, 24, 39);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.text(section.title, margin, cursorY);
    if (section.subtitle) {
      doc.setTextColor(107, 114, 128);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.text(section.subtitle, pageWidth - margin, cursorY, { align: 'right' });
    }
    cursorY += 8;

    autoTable(doc, {
      startY: cursorY,
      head: [section.headers],
      body:
        section.rows.length > 0
          ? section.rows.map((r) => r.map((c) => String(c ?? '')))
          : [['Aucune donnée disponible', ...Array(Math.max(0, section.headers.length - 1)).fill('')]],
      styles: {
        fontSize: section.headers.length > 8 ? 7 : 8,
        cellPadding: 5,
        textColor: [31, 41, 55],
        lineColor: [229, 231, 235],
        lineWidth: 0.4,
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [17, 24, 39],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: [249, 250, 251],
      },
      margin: { left: margin, right: margin, top: 60, bottom: 38 },
      didDrawPage: (data) => {
        if (data.pageNumber > 1) {
          drawHeader(false);
        }
      },
    });

    const lastY =
      (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? cursorY + 40;
    cursorY = lastY + 26;
  });

  // Footer with pagination on all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(229, 231, 235);
    doc.line(margin, pageHeight - 28, pageWidth - margin, pageHeight - 28);
    doc.setTextColor(107, 114, 128);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.text(
      options.companyMeta || `${options.companyName || 'EXPERT DIGITAL'} · Export consolidé`,
      margin,
      pageHeight - 16,
    );
    doc.text(`Page ${p} / ${totalPages}`, pageWidth - margin, pageHeight - 16, { align: 'right' });
  }

  doc.save(options.filename.endsWith('.pdf') ? options.filename : `${options.filename}.pdf`);
}

export function exportToPDF(options: {
  filename: string;
  title: string;
  subtitle?: string;
  companyName?: string;
  summaryLines?: { label: string; value: string }[];
  headers: string[];
  rows: (string | number)[][];
}): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header bar (Obsidian + Gold accent line)
  doc.setFillColor(17, 24, 39);
  doc.rect(0, 0, pageWidth, 64, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 64, pageWidth, 3, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text(options.companyName || 'EXPERT DIGITAL', 32, 30);

  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(options.title, 32, 48);

  doc.setTextColor(209, 213, 219);
  doc.setFontSize(9);
  doc.text(
    options.subtitle || `Édité le ${formatDateTime(new Date().toISOString())}`,
    pageWidth - 32,
    40,
    { align: 'right' },
  );

  let startY = 88;
  if (options.summaryLines && options.summaryLines.length > 0) {
    doc.setFontSize(9);
    let x = 32;
    const colWidth = Math.min(180, (pageWidth - 64) / options.summaryLines.length);
    for (const item of options.summaryLines) {
      doc.setTextColor(107, 114, 128);
      doc.setFont('helvetica', 'normal');
      doc.text(item.label, x, startY);
      doc.setTextColor(17, 24, 39);
      doc.setFont('helvetica', 'bold');
      doc.text(item.value, x, startY + 14);
      x += colWidth;
    }
    startY += 34;
  }

  autoTable(doc, {
    startY,
    head: [options.headers],
    body: options.rows.map((r) => r.map((c) => String(c ?? ''))),
    styles: {
      fontSize: 8.5,
      cellPadding: 6,
      textColor: [31, 41, 55],
      lineColor: [229, 231, 235],
      lineWidth: 0.5,
    },
    headStyles: {
      fillColor: [17, 24, 39],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [249, 250, 251],
    },
    margin: { left: 32, right: 32 },
  });

  doc.save(options.filename.endsWith('.pdf') ? options.filename : `${options.filename}.pdf`);
}

export function getInitials(firstName: string, lastName?: string): string {
  const a = (firstName || '').trim().charAt(0).toUpperCase();
  const b = (lastName || '').trim().charAt(0).toUpperCase();
  return `${a}${b}` || 'ED';
}

export function computePercentDelta(current: number, previous: number): number | null {
  if (previous <= 0) return current > 0 ? null : null;
  return Math.round(((current - previous) / previous) * 100);
}

export function readImageFileAsDataUrl(file: File, maxSizeBytes = 1_500_000): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Veuillez sélectionner un fichier image valide (PNG, JPG, WebP).'));
      return;
    }
    if (file.size > maxSizeBytes) {
      reject(new Error('La taille de l’image ne doit pas dépasser 1,5 Mo.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Impossible de lire le fichier image.'));
    };
    reader.onerror = () => reject(new Error('Erreur lors de la lecture du fichier.'));
    reader.readAsDataURL(file);
  });
}

function escapeIcsText(text: string): string {
  return (text || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function toIcsDate(dateIso: string): string {
  return dateIso.replace(/-/g, '').slice(0, 8);
}

function toIcsDateTime(dateIso: string, timeHm: string): string {
  const cleanDate = toIcsDate(dateIso);
  const [hh = '09', mm = '00'] = (timeHm || '09:00').split(':');
  return `${cleanDate}T${hh.padStart(2, '0')}${mm.padStart(2, '0')}00`;
}

export function exportEventsToICS(
  filename: string,
  events: {
    id: string;
    title: string;
    date: string;
    startTime: string;
    endTime: string;
    allDay: boolean;
    location?: string;
    description?: string;
  }[],
  companyName = 'EXPERT DIGITAL',
): void {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${escapeIcsText(companyName)}//SaaS Management//FR`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  for (const ev of events) {
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id}@expert-digital.local`);
    lines.push(`DTSTAMP:${stamp}`);
    if (ev.allDay) {
      lines.push(`DTSTART;VALUE=DATE:${toIcsDate(ev.date)}`);
      const nextDay = new Date(`${ev.date}T12:00:00`);
      nextDay.setDate(nextDay.getDate() + 1);
      lines.push(`DTEND;VALUE=DATE:${toIcsDate(nextDay.toISOString().slice(0, 10))}`);
    } else {
      lines.push(`DTSTART:${toIcsDateTime(ev.date, ev.startTime)}`);
      lines.push(`DTEND:${toIcsDateTime(ev.date, ev.endTime || ev.startTime)}`);
    }
    lines.push(`SUMMARY:${escapeIcsText(ev.title)}`);
    if (ev.location) lines.push(`LOCATION:${escapeIcsText(ev.location)}`);
    if (ev.description) lines.push(`DESCRIPTION:${escapeIcsText(ev.description)}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.ics') ? filename : `${filename}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface QuoteTotals {
  grossHT: number;
  globalDiscountAmount: number;
  netHT: number;
  taxAmount: number;
  totalTTC: number;
}

export function calculateQuoteLineTotal(item: Pick<QuoteLineItem, 'quantity' | 'unitPrice' | 'discountPercent'>): number {
  const qty = Number.isFinite(item.quantity) ? Math.max(0, item.quantity) : 0;
  const price = Number.isFinite(item.unitPrice) ? Math.max(0, item.unitPrice) : 0;
  const disc = Number.isFinite(item.discountPercent)
    ? Math.min(100, Math.max(0, item.discountPercent))
    : 0;
  return qty * price * (1 - disc / 100);
}

export function calculateQuoteTotals(
  items: Pick<QuoteLineItem, 'quantity' | 'unitPrice' | 'discountPercent'>[],
  globalDiscountPercent = 0,
  taxRate = 20,
): QuoteTotals {
  const grossHT = items.reduce((sum, item) => sum + calculateQuoteLineTotal(item), 0);
  const safeDisc = Number.isFinite(globalDiscountPercent)
    ? Math.min(100, Math.max(0, globalDiscountPercent))
    : 0;
  const safeTax = Number.isFinite(taxRate) ? Math.min(100, Math.max(0, taxRate)) : 0;

  const globalDiscountAmount = grossHT * (safeDisc / 100);
  const netHT = Math.max(0, grossHT - globalDiscountAmount);
  const taxAmount = netHT * (safeTax / 100);
  const totalTTC = netHT + taxAmount;

  return {
    grossHT,
    globalDiscountAmount,
    netHT,
    taxAmount,
    totalTTC,
  };
}

function pdfCurrency(amount: number, currency: CurrencyCode): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const formatted = safe.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${formatted} ${currency}`;
}

export function exportQuoteToPDF(quote: Quote, company: CompanySettings): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;
  const currency = company.currency;
  const totals = calculateQuoteTotals(quote.items, quote.globalDiscountPercent, quote.taxRate);

  // Obsidian Header Band + Gold Bar
  doc.setFillColor(17, 24, 39);
  doc.rect(0, 0, pageWidth, 98, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 98, pageWidth, 3.5, 'F');

  // Company wordmark
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(company.companyName || 'EXPERT DIGITAL', margin, 42);

  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('SAAS MANAGEMENT · AGENCE DIGITALE', margin, 58);

  if (company.website) {
    doc.setTextColor(203, 213, 225);
    doc.setFontSize(8.5);
    doc.text(company.website, margin, 74);
  }

  // Right Quote Metadata
  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('DEVIS', pageWidth - margin, 40, { align: 'right' });

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(quote.quoteCode, pageWidth - margin, 57, { align: 'right' });

  doc.setTextColor(203, 213, 225);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Émis le : ${formatDate(quote.issueDate, company.timezone)}`, pageWidth - margin, 72, {
    align: 'right',
  });
  doc.text(`Valable jusqu’au : ${formatDate(quote.validUntil, company.timezone)}`, pageWidth - margin, 85, {
    align: 'right',
  });

  // Issuer & Client columns
  let y = 128;
  const colW = (pageWidth - margin * 2 - 24) / 2;

  doc.setTextColor(107, 114, 128);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('ÉMETTEUR', margin, y);
  doc.text('CLIENT / DESTINATAIRE', margin + colW + 24, y);

  doc.setDrawColor(229, 231, 235);
  doc.line(margin, y + 6, margin + colW, y + 6);
  doc.line(margin + colW + 24, y + 6, pageWidth - margin, y + 6);

  y += 20;
  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(company.companyName || 'EXPERT DIGITAL', margin, y);
  doc.text(quote.clientCompany || quote.clientName || 'Client', margin + colW + 24, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(75, 85, 99);

  let leftY = y + 14;
  if (company.address) {
    doc.text(company.address, margin, leftY);
    leftY += 13;
  }
  if (company.phone) {
    doc.text(`Tél : ${company.phone}`, margin, leftY);
    leftY += 13;
  }
  if (company.email) {
    doc.text(`E-mail : ${company.email}`, margin, leftY);
    leftY += 13;
  }

  let rightY = y + 14;
  if (quote.clientCompany && quote.clientName) {
    doc.text(`À l’attention de : ${quote.clientName}`, margin + colW + 24, rightY);
    rightY += 13;
  }
  if (quote.clientAddress) {
    const addrLines = doc.splitTextToSize(quote.clientAddress, colW);
    doc.text(addrLines, margin + colW + 24, rightY);
    rightY += addrLines.length * 12;
  }
  if (quote.clientPhone) {
    doc.text(`Tél : ${quote.clientPhone}`, margin + colW + 24, rightY);
    rightY += 13;
  }
  if (quote.clientEmail) {
    doc.text(`E-mail : ${quote.clientEmail}`, margin + colW + 24, rightY);
    rightY += 13;
  }

  // Quote Title / Subject bar
  y = Math.max(leftY, rightY) + 18;
  doc.setFillColor(249, 250, 251);
  doc.rect(margin, y, pageWidth - margin * 2, 30, 'F');
  doc.setDrawColor(229, 231, 235);
  doc.rect(margin, y, pageWidth - margin * 2, 30, 'S');
  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`Objet : ${quote.title}`, margin + 12, y + 18.5);
  doc.setTextColor(154, 123, 22);
  doc.setFontSize(8.5);
  doc.text(`Statut : ${quote.status}`, pageWidth - margin - 12, y + 18.5, { align: 'right' });

  // Line items table
  y += 46;
  autoTable(doc, {
    startY: y,
    head: [['Désignation & détails', 'Qté', 'Prix unit. HT', 'Remise', 'Total HT']],
    body: quote.items.map((item) => {
      const desc = item.details ? `${item.description}\n${item.details}` : item.description;
      return [
        desc,
        String(item.quantity),
        pdfCurrency(item.unitPrice, currency),
        item.discountPercent > 0 ? `${item.discountPercent} %` : '—',
        pdfCurrency(calculateQuoteLineTotal(item), currency),
      ];
    }),
    styles: {
      fontSize: 8.8,
      cellPadding: 8,
      textColor: [31, 41, 55],
      lineColor: [229, 231, 235],
      lineWidth: 0.5,
      valign: 'top',
    },
    headStyles: {
      fillColor: [17, 24, 39],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    columnStyles: {
      0: { cellWidth: 'auto' },
      1: { halign: 'center', cellWidth: 44 },
      2: { halign: 'right', cellWidth: 96 },
      3: { halign: 'center', cellWidth: 52 },
      4: { halign: 'right', cellWidth: 100, fontStyle: 'bold' },
    },
    alternateRowStyles: {
      fillColor: [249, 250, 251],
    },
    margin: { left: margin, right: margin },
  });

  const finalTableY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 120;
  let afterY = finalTableY + 20;

  if (afterY > pageHeight - 210) {
    doc.addPage();
    afterY = 50;
  }

  // Totals box (right)
  const boxW = 225;
  const boxX = pageWidth - margin - boxW;
  let ty = afterY;

  doc.setFontSize(9);
  doc.setTextColor(75, 85, 99);
  doc.setFont('helvetica', 'normal');
  doc.text('Total HT brut', boxX, ty);
  doc.setTextColor(17, 24, 39);
  doc.text(pdfCurrency(totals.grossHT, currency), pageWidth - margin, ty, { align: 'right' });

  if (quote.globalDiscountPercent > 0) {
    ty += 16;
    doc.setTextColor(75, 85, 99);
    doc.text(`Remise globale (${quote.globalDiscountPercent} %)`, boxX, ty);
    doc.setTextColor(180, 83, 9);
    doc.text(`- ${pdfCurrency(totals.globalDiscountAmount, currency)}`, pageWidth - margin, ty, {
      align: 'right',
    });
  }

  ty += 16;
  doc.setTextColor(75, 85, 99);
  doc.text('Net HT', boxX, ty);
  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.text(pdfCurrency(totals.netHT, currency), pageWidth - margin, ty, { align: 'right' });

  ty += 16;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(75, 85, 99);
  doc.text(`TVA (${quote.taxRate} %)`, boxX, ty);
  doc.setTextColor(17, 24, 39);
  doc.text(pdfCurrency(totals.taxAmount, currency), pageWidth - margin, ty, { align: 'right' });

  ty += 12;
  doc.setFillColor(17, 24, 39);
  doc.rect(boxX - 10, ty, boxW + 10, 30, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(boxX - 10, ty, 3, 30, 'F');
  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('TOTAL TTC', boxX, ty + 19);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(11);
  doc.text(pdfCurrency(totals.totalTTC, currency), pageWidth - margin - 6, ty + 19, {
    align: 'right',
  });

  // Terms & Notes on left
  const noteMaxW = pageWidth - margin * 2 - boxW - 28;
  let ny = afterY;
  if (quote.terms) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(17, 24, 39);
    doc.text('Conditions de règlement', margin, ny);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(75, 85, 99);
    doc.setFontSize(8);
    const termLines = doc.splitTextToSize(quote.terms, noteMaxW);
    doc.text(termLines, margin, ny + 12);
    ny += 12 + termLines.length * 10 + 10;
  }
  if (quote.notes) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(17, 24, 39);
    doc.text('Remarques', margin, ny);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(75, 85, 99);
    doc.setFontSize(8);
    const noteLines = doc.splitTextToSize(quote.notes, noteMaxW);
    doc.text(noteLines, margin, ny + 12);
  }

  // Signature block
  const sigY = Math.max(ty + 56, ny + 68);
  if (sigY < pageHeight - 95) {
    doc.setDrawColor(209, 213, 219);
    doc.rect(pageWidth - margin - boxW, sigY, boxW, 66, 'S');
    doc.setTextColor(17, 24, 39);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('BON POUR ACCORD (Date, cachet et signature)', pageWidth - margin - boxW + 10, sigY + 14);
  }

  // Footer
  doc.setDrawColor(229, 231, 235);
  doc.line(margin, pageHeight - 40, pageWidth - margin, pageHeight - 40);
  doc.setTextColor(107, 114, 128);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(
    `${company.companyName || 'EXPERT DIGITAL'} · ${company.email || ''} · ${company.phone || ''}`.replace(/\s·\s$/, ''),
    pageWidth / 2,
    pageHeight - 26,
    { align: 'center' },
  );

  doc.save(`${quote.quoteCode.toLowerCase().replace(/[^a-z0-9-_]/g, '-')}.pdf`);
}

export function generateNextInvoiceCode(existingInvoices: Pick<Invoice, 'invoiceCode'>[], year = new Date().getFullYear()): string {
  const prefix = `FAC-${year}-`;
  const maxNum = existingInvoices.reduce((max, inv) => {
    if (!inv.invoiceCode.startsWith(prefix)) return max;
    const match = inv.invoiceCode.match(/(\d+)$/);
    return Math.max(max, match ? Number(match[1]) : 0);
  }, 0);
  return `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
}

export function exportInvoiceToPDF(invoice: Invoice, company: CompanySettings): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;
  const currency = company.currency;
  const totals = calculateQuoteTotals(invoice.items, invoice.globalDiscountPercent, invoice.taxRate);
  const balanceDue = Math.max(0, totals.totalTTC - (invoice.amountPaid || 0));

  // Header band (Obsidian + Gold)
  doc.setFillColor(17, 24, 39);
  doc.rect(0, 0, pageWidth, 102, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 102, pageWidth, 3.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(company.companyName || 'EXPERT DIGITAL', margin, 42);

  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('SAAS MANAGEMENT · AGENCE DIGITALE', margin, 58);

  if (company.website) {
    doc.setTextColor(203, 213, 225);
    doc.setFontSize(8.5);
    doc.text(company.website, margin, 74);
  }

  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('FACTURE', pageWidth - margin, 40, { align: 'right' });

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(invoice.invoiceCode, pageWidth - margin, 57, { align: 'right' });

  doc.setTextColor(203, 213, 225);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Date d’émission : ${formatDate(invoice.issueDate, company.timezone)}`, pageWidth - margin, 72, {
    align: 'right',
  });
  doc.text(`Échéance : ${formatDate(invoice.dueDate, company.timezone)}`, pageWidth - margin, 85, {
    align: 'right',
  });

  // Emitter & Client
  let y = 132;
  const colW = (pageWidth - margin * 2 - 24) / 2;

  doc.setTextColor(107, 114, 128);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('ÉMETTEUR', margin, y);
  doc.text('FACTURÉ À', margin + colW + 24, y);

  doc.setDrawColor(229, 231, 235);
  doc.line(margin, y + 6, margin + colW, y + 6);
  doc.line(margin + colW + 24, y + 6, pageWidth - margin, y + 6);

  y += 20;
  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(company.companyName || 'EXPERT DIGITAL', margin, y);
  doc.text(invoice.clientCompany || invoice.clientName || 'Client', margin + colW + 24, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(75, 85, 99);

  let leftY = y + 14;
  if (company.address) {
    doc.text(company.address, margin, leftY);
    leftY += 13;
  }
  if (company.phone) {
    doc.text(`Tél : ${company.phone}`, margin, leftY);
    leftY += 13;
  }
  if (company.email) {
    doc.text(`E-mail : ${company.email}`, margin, leftY);
    leftY += 13;
  }

  let rightY = y + 14;
  if (invoice.clientCompany && invoice.clientName) {
    doc.text(`À l’attention de : ${invoice.clientName}`, margin + colW + 24, rightY);
    rightY += 13;
  }
  if (invoice.clientAddress) {
    const addrLines = doc.splitTextToSize(invoice.clientAddress, colW);
    doc.text(addrLines, margin + colW + 24, rightY);
    rightY += addrLines.length * 12;
  }
  if (invoice.clientPhone) {
    doc.text(`Tél : ${invoice.clientPhone}`, margin + colW + 24, rightY);
    rightY += 13;
  }
  if (invoice.clientEmail) {
    doc.text(`E-mail : ${invoice.clientEmail}`, margin + colW + 24, rightY);
    rightY += 13;
  }
  if (invoice.clientIce) {
    doc.setFont('helvetica', 'bold');
    doc.text(`ICE / ID Fiscal : ${invoice.clientIce}`, margin + colW + 24, rightY);
    doc.setFont('helvetica', 'normal');
    rightY += 13;
  }

  // Subject & Status strip
  y = Math.max(leftY, rightY) + 18;
  doc.setFillColor(249, 250, 251);
  doc.rect(margin, y, pageWidth - margin * 2, 30, 'F');
  doc.setDrawColor(229, 231, 235);
  doc.rect(margin, y, pageWidth - margin * 2, 30, 'S');
  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(`Objet : ${invoice.title}`, margin + 12, y + 18.5);
  doc.setTextColor(
    invoice.status === 'Payée' ? 5 : invoice.status === 'En retard' || invoice.status === 'Annulée' ? 185 : 154,
    invoice.status === 'Payée' ? 150 : invoice.status === 'En retard' || invoice.status === 'Annulée' ? 28 : 123,
    invoice.status === 'Payée' ? 105 : invoice.status === 'En retard' || invoice.status === 'Annulée' ? 28 : 22,
  );
  doc.setFontSize(8.5);
  doc.text(`Statut : ${invoice.status}`, pageWidth - margin - 12, y + 18.5, { align: 'right' });

  // Line items table
  y += 46;
  autoTable(doc, {
    startY: y,
    head: [['Désignation & détails', 'Qté', 'Prix unit. HT', 'Remise', 'Total HT']],
    body: invoice.items.map((item) => {
      const desc = item.details ? `${item.description}\n${item.details}` : item.description;
      return [
        desc,
        String(item.quantity),
        pdfCurrency(item.unitPrice, currency),
        item.discountPercent > 0 ? `${item.discountPercent} %` : '—',
        pdfCurrency(calculateQuoteLineTotal(item), currency),
      ];
    }),
    styles: {
      fontSize: 8.8,
      cellPadding: 8,
      textColor: [31, 41, 55],
      lineColor: [229, 231, 235],
      lineWidth: 0.5,
      valign: 'top',
    },
    headStyles: {
      fillColor: [17, 24, 39],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8.5,
    },
    columnStyles: {
      0: { cellWidth: 'auto' },
      1: { halign: 'center', cellWidth: 44 },
      2: { halign: 'right', cellWidth: 96 },
      3: { halign: 'center', cellWidth: 52 },
      4: { halign: 'right', cellWidth: 100, fontStyle: 'bold' },
    },
    alternateRowStyles: {
      fillColor: [249, 250, 251],
    },
    margin: { left: margin, right: margin },
  });

  const finalTableY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 120;
  let afterY = finalTableY + 20;

  if (afterY > pageHeight - 230) {
    doc.addPage();
    afterY = 50;
  }

  // Totals box (right)
  const boxW = 230;
  const boxX = pageWidth - margin - boxW;
  let ty = afterY;

  doc.setFontSize(9);
  doc.setTextColor(75, 85, 99);
  doc.setFont('helvetica', 'normal');
  doc.text('Total HT brut', boxX, ty);
  doc.setTextColor(17, 24, 39);
  doc.text(pdfCurrency(totals.grossHT, currency), pageWidth - margin, ty, { align: 'right' });

  if (invoice.globalDiscountPercent > 0) {
    ty += 16;
    doc.setTextColor(75, 85, 99);
    doc.text(`Remise globale (${invoice.globalDiscountPercent} %)`, boxX, ty);
    doc.setTextColor(180, 83, 9);
    doc.text(`- ${pdfCurrency(totals.globalDiscountAmount, currency)}`, pageWidth - margin, ty, {
      align: 'right',
    });
  }

  ty += 16;
  doc.setTextColor(75, 85, 99);
  doc.text('Net HT', boxX, ty);
  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.text(pdfCurrency(totals.netHT, currency), pageWidth - margin, ty, { align: 'right' });

  ty += 16;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(75, 85, 99);
  doc.text(`TVA (${invoice.taxRate} %)`, boxX, ty);
  doc.setTextColor(17, 24, 39);
  doc.text(pdfCurrency(totals.taxAmount, currency), pageWidth - margin, ty, { align: 'right' });

  ty += 12;
  doc.setFillColor(17, 24, 39);
  doc.rect(boxX - 10, ty, boxW + 10, 30, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(boxX - 10, ty, 3, 30, 'F');
  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('TOTAL TTC', boxX, ty + 19);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(11);
  doc.text(pdfCurrency(totals.totalTTC, currency), pageWidth - margin - 6, ty + 19, {
    align: 'right',
  });

  // Paid & Balance due rows
  ty += 46;
  doc.setFontSize(8.8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(5, 150, 105);
  doc.text('Montant déjà réglé', boxX, ty);
  doc.text(pdfCurrency(invoice.amountPaid || 0, currency), pageWidth - margin, ty, { align: 'right' });

  ty += 15;
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(balanceDue > 0.01 ? 17 : 5, balanceDue > 0.01 ? 24 : 150, balanceDue > 0.01 ? 39 : 105);
  doc.text('Reste à payer', boxX, ty);
  doc.text(pdfCurrency(balanceDue, currency), pageWidth - margin, ty, { align: 'right' });

  // Payment method, Terms & Notes (left)
  const noteMaxW = pageWidth - margin * 2 - boxW - 28;
  let ny = afterY;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(17, 24, 39);
  doc.text('Mode de règlement', margin, ny);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(75, 85, 99);
  doc.setFontSize(8.5);
  doc.text(invoice.paymentMethod, margin, ny + 12);
  ny += 30;

  if (invoice.terms) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(17, 24, 39);
    doc.text('Conditions de paiement', margin, ny);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(75, 85, 99);
    doc.setFontSize(8);
    const termLines = doc.splitTextToSize(invoice.terms, noteMaxW);
    doc.text(termLines, margin, ny + 12);
    ny += 12 + termLines.length * 10 + 10;
  }
  if (invoice.notes) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(17, 24, 39);
    doc.text('Mentions & remarques', margin, ny);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(75, 85, 99);
    doc.setFontSize(8);
    const noteLines = doc.splitTextToSize(invoice.notes, noteMaxW);
    doc.text(noteLines, margin, ny + 12);
  }

  // Footer
  doc.setDrawColor(229, 231, 235);
  doc.line(margin, pageHeight - 40, pageWidth - margin, pageHeight - 40);
  doc.setTextColor(107, 114, 128);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(
    `${company.companyName || 'EXPERT DIGITAL'} · ${company.email || ''} · ${company.phone || ''}`.replace(/\s·\s$/, ''),
    pageWidth / 2,
    pageHeight - 26,
    { align: 'center' },
  );

  doc.save(`${invoice.invoiceCode.toLowerCase().replace(/[^a-z0-9-_]/g, '-')}.pdf`);
}

export function exportPaymentReceiptToPDF(
  payment: Payment,
  client: Client | undefined,
  invoice: Invoice | undefined,
  company: CompanySettings,
  clientRemainingBalance?: number,
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;
  const currency = company.currency;

  // Obsidian Header Band + Gold Bar
  doc.setFillColor(17, 24, 39);
  doc.rect(0, 0, pageWidth, 96, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 96, pageWidth, 3.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.text(company.companyName || 'EXPERT DIGITAL', margin, 42);

  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('SAAS MANAGEMENT · AGENCE DIGITALE', margin, 58);

  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('REÇU DE PAIEMENT', pageWidth - margin, 42, { align: 'right' });

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(payment.reference, pageWidth - margin, 59, { align: 'right' });

  doc.setTextColor(203, 213, 225);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `Date du règlement : ${formatDate(payment.paymentDate, company.timezone)}`,
    pageWidth - margin,
    74,
    { align: 'right' },
  );

  // Emitter & Client
  let y = 132;
  const colW = (pageWidth - margin * 2 - 24) / 2;

  doc.setTextColor(107, 114, 128);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('REÇU PAR', margin, y);
  doc.text('REÇU DE', margin + colW + 24, y);
  doc.setDrawColor(229, 231, 235);
  doc.line(margin, y + 6, margin + colW, y + 6);
  doc.line(margin + colW + 24, y + 6, pageWidth - margin, y + 6);

  y += 20;
  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(company.companyName || 'EXPERT DIGITAL', margin, y);
  doc.text(client?.companyName || 'Client', margin + colW + 24, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(75, 85, 99);
  if (company.address) doc.text(company.address, margin, y + 14);
  if (company.email) doc.text(company.email, margin, y + 27);
  if (company.phone) doc.text(company.phone, margin, y + 40);

  let ry = y + 14;
  if (client) {
    doc.text(`${client.firstName} ${client.lastName}`, margin + colW + 24, ry);
    ry += 13;
    if (client.address || client.city) {
      doc.text([client.address, client.city].filter(Boolean).join(', '), margin + colW + 24, ry);
      ry += 13;
    }
    if (client.email) {
      doc.text(client.email, margin + colW + 24, ry);
      ry += 13;
    }
  }

  // Highlighted amount block
  y = Math.max(y + 62, ry + 20);
  doc.setFillColor(17, 24, 39);
  doc.rect(margin, y, pageWidth - margin * 2, 62, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(margin, y, 4, 62, 'F');

  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('MONTANT ENCAISSÉ', margin + 18, y + 24);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(22);
  doc.text(pdfCurrency(payment.amount, currency), margin + 18, y + 48);

  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225);
  doc.setFont('helvetica', 'normal');
  doc.text(`Statut : ${payment.status}`, pageWidth - margin - 18, y + 26, { align: 'right' });
  doc.text(`Mode : ${payment.paymentMethod}`, pageWidth - margin - 18, y + 44, { align: 'right' });

  // Details table
  y += 88;
  const rows: string[][] = [
    ['Référence du paiement', payment.reference],
    ['Date de règlement', formatDate(payment.paymentDate, company.timezone)],
    ['Mode de règlement', payment.paymentMethod],
    ['Statut', payment.status],
  ];
  if (invoice) {
    rows.push(['Facture associée', `${invoice.invoiceCode} — ${invoice.title}`]);
  }
  if (typeof clientRemainingBalance === 'number') {
    rows.push(['Solde restant estimé client', pdfCurrency(Math.max(0, clientRemainingBalance), currency)]);
  }
  if (payment.notes) {
    rows.push(['Observations / référence bancaire', payment.notes]);
  }

  autoTable(doc, {
    startY: y,
    head: [['Élément', 'Détail']],
    body: rows,
    styles: {
      fontSize: 9.5,
      cellPadding: 9,
      textColor: [31, 41, 55],
      lineColor: [229, 231, 235],
      lineWidth: 0.5,
    },
    headStyles: {
      fillColor: [17, 24, 39],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    columnStyles: {
      0: { cellWidth: 200, fontStyle: 'bold' },
      1: { cellWidth: 'auto' },
    },
    alternateRowStyles: { fillColor: [249, 250, 251] },
    margin: { left: margin, right: margin },
  });

  // Footer
  doc.setDrawColor(229, 231, 235);
  doc.line(margin, pageHeight - 40, pageWidth - margin, pageHeight - 40);
  doc.setTextColor(107, 114, 128);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(
    `${company.companyName || 'EXPERT DIGITAL'} · Reçu généré le ${formatDateTime(new Date().toISOString(), company.timezone)}`,
    pageWidth / 2,
    pageHeight - 26,
    { align: 'center' },
  );

  doc.save(`recu-${payment.reference.toLowerCase().replace(/[^a-z0-9-_]/g, '-')}.pdf`);
}

export function exportClientStatementToPDF(
  client: Client,
  payments: Payment[],
  invoices: Invoice[],
  totalDue: number,
  totalPaid: number,
  company: CompanySettings,
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 40;
  const currency = company.currency;
  const remaining = Math.max(0, totalDue - totalPaid);

  doc.setFillColor(17, 24, 39);
  doc.rect(0, 0, pageWidth, 92, 'F');
  doc.setFillColor(212, 175, 55);
  doc.rect(0, 92, pageWidth, 3.5, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(company.companyName || 'EXPERT DIGITAL', margin, 40);
  doc.setTextColor(212, 175, 55);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('RELEVÉ DE COMPTE & HISTORIQUE DES PAIEMENTS', margin, 56);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(client.companyName, pageWidth - margin, 40, { align: 'right' });
  doc.setTextColor(203, 213, 225);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`${client.firstName} ${client.lastName} · ${client.clientCode}`, pageWidth - margin, 55, {
    align: 'right',
  });
  doc.text(
    `Édité le ${formatDate(new Date().toISOString().slice(0, 10), company.timezone)}`,
    pageWidth - margin,
    69,
    { align: 'right' },
  );

  // Summary KPIs row
  let y = 118;
  const cardW = (pageWidth - margin * 2 - 20) / 3;
  const cards = [
    { label: 'TOTAL ENGAGÉ / FACTURÉ', value: pdfCurrency(totalDue, currency), color: [17, 24, 39] },
    { label: 'TOTAL ENCAISSÉ', value: pdfCurrency(totalPaid, currency), color: [5, 150, 105] },
    {
      label: 'SOLDE RESTANT DÛ',
      value: pdfCurrency(remaining, currency),
      color: remaining > 0.01 ? [185, 28, 28] : [5, 150, 105],
    },
  ];
  cards.forEach((c, idx) => {
    const cx = margin + idx * (cardW + 10);
    doc.setFillColor(249, 250, 251);
    doc.setDrawColor(229, 231, 235);
    doc.rect(cx, y, cardW, 50, 'FD');
    doc.setTextColor(107, 114, 128);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.text(c.label, cx + 10, y + 18);
    doc.setTextColor(c.color[0], c.color[1], c.color[2]);
    doc.setFontSize(12);
    doc.text(c.value, cx + 10, y + 38);
  });

  // Payments table
  y += 74;
  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`Historique des règlements (${payments.length})`, margin, y);

  autoTable(doc, {
    startY: y + 10,
    head: [['Référence', 'Date', 'Mode', 'Statut', 'Facture', 'Notes', 'Montant']],
    body:
      payments.length > 0
        ? payments.map((p) => {
            const inv = invoices.find((i) => i.id === p.invoiceId);
            return [
              p.reference,
              formatDate(p.paymentDate, company.timezone),
              p.paymentMethod,
              p.status,
              inv?.invoiceCode || '—',
              p.notes || '—',
              pdfCurrency(p.amount, currency),
            ];
          })
        : [['Aucun paiement enregistré', '', '', '', '', '', '']],
    styles: {
      fontSize: 8.2,
      cellPadding: 6,
      textColor: [31, 41, 55],
      lineColor: [229, 231, 235],
      lineWidth: 0.5,
    },
    headStyles: { fillColor: [17, 24, 39], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [249, 250, 251] },
    margin: { left: margin, right: margin },
  });

  const afterPayY =
    (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY || y + 80;

  if (invoices.length > 0 && afterPayY < pageHeight - 160) {
    doc.setTextColor(17, 24, 39);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(`Factures associées (${invoices.length})`, margin, afterPayY + 24);

    autoTable(doc, {
      startY: afterPayY + 34,
      head: [['N° Facture', 'Objet', 'Échéance', 'Statut', 'Total TTC', 'Payé', 'Reste']],
      body: invoices.map((inv) => {
        const t = calculateQuoteTotals(inv.items, inv.globalDiscountPercent, inv.taxRate).totalTTC;
        const paid = Math.min(t, Math.max(0, inv.amountPaid || 0));
        return [
          inv.invoiceCode,
          inv.title,
          formatDate(inv.dueDate, company.timezone),
          inv.status,
          pdfCurrency(t, currency),
          pdfCurrency(paid, currency),
          pdfCurrency(Math.max(0, t - paid), currency),
        ];
      }),
      styles: {
        fontSize: 8,
        cellPadding: 6,
        textColor: [31, 41, 55],
        lineColor: [229, 231, 235],
        lineWidth: 0.5,
      },
      headStyles: { fillColor: [17, 24, 39], textColor: [255, 255, 255], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [249, 250, 251] },
      margin: { left: margin, right: margin },
    });
  }

  doc.setDrawColor(229, 231, 235);
  doc.line(margin, pageHeight - 40, pageWidth - margin, pageHeight - 40);
  doc.setTextColor(107, 114, 128);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(
    `${company.companyName || 'EXPERT DIGITAL'} · ${company.email || ''} · ${company.phone || ''}`.replace(
      /\s·\s$/,
      '',
    ),
    pageWidth / 2,
    pageHeight - 26,
    { align: 'center' },
  );

  doc.save(`releve-${client.clientCode.toLowerCase().replace(/[^a-z0-9-_]/g, '-')}.pdf`);
}
