import React from 'react';

/**
 * Rendu Markdown sécurisé 100 % React (sans dangerouslySetInnerHTML).
 * Prend en charge titres (###), paragraphes, listes à puces/numérotées,
 * tableaux Markdown simples, gras (**texte**) et code en ligne (`code`).
 */
function renderInline(text: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={key++} className="font-semibold text-[#111827] dark:text-white">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={key++}
          className="px-1.5 py-0.5 rounded bg-[#F3F4F6] dark:bg-[#1A2232] font-mono text-[12px] text-[#9A7B16] dark:text-[#D4AF37]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex));
  }
  return parts;
}

export const SafeMarkdown: React.FC<{ content: string }> = ({ content }) => {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Markdown table
    if (
      trimmed.startsWith('|') &&
      i + 1 < lines.length &&
      lines[i + 1].trim().startsWith('|') &&
      lines[i + 1].includes('-')
    ) {
      const parseRow = (row: string) =>
        row
          .trim()
          .replace(/^\||\|$/g, '')
          .split('|')
          .map((c) => c.trim());

      const headers = parseRow(trimmed);
      i += 2; // skip header + separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseRow(lines[i]));
        i += 1;
      }

      blocks.push(
        <div
          key={blockKey++}
          className="my-2 overflow-x-auto rounded-lg border border-[#E5E7EB] dark:border-[#243044]"
        >
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F9FAFB] dark:bg-[#1A2232] border-b border-[#E5E7EB] dark:border-[#243044]">
                {headers.map((h, idx) => (
                  <th
                    key={idx}
                    className="py-2 px-3 font-semibold text-[#374151] dark:text-[#CBD5E1] whitespace-nowrap"
                  >
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937]">
              {rows.map((r, rIdx) => (
                <tr key={rIdx}>
                  {r.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className="py-2 px-3 text-[#374151] dark:text-[#E5E7EB] tabular-nums"
                    >
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Headings
    if (trimmed.startsWith('### ')) {
      blocks.push(
        <h4
          key={blockKey++}
          className="mt-3 mb-1 text-sm font-semibold text-[#111827] dark:text-[#D4AF37]"
        >
          {renderInline(trimmed.slice(4))}
        </h4>,
      );
      i += 1;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      blocks.push(
        <h3
          key={blockKey++}
          className="mt-3.5 mb-1.5 text-[15px] font-bold text-[#111827] dark:text-white"
        >
          {renderInline(trimmed.slice(3))}
        </h3>,
      );
      i += 1;
      continue;
    }
    if (trimmed.startsWith('# ')) {
      blocks.push(
        <h3
          key={blockKey++}
          className="mt-3.5 mb-1.5 text-base font-bold text-[#111827] dark:text-white"
        >
          {renderInline(trimmed.slice(2))}
        </h3>,
      );
      i += 1;
      continue;
    }

    // Bullet list
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul
          key={blockKey++}
          className="my-1.5 space-y-1 pl-4 list-disc marker:text-[#D4AF37] text-sm leading-relaxed text-[#374151] dark:text-[#E5E7EB]"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    // Numbered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol
          key={blockKey++}
          className="my-1.5 space-y-1 pl-5 list-decimal marker:text-[#D4AF37] marker:font-semibold text-sm leading-relaxed text-[#374151] dark:text-[#E5E7EB]"
        >
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    // Paragraph
    blocks.push(
      <p
        key={blockKey++}
        className="text-sm leading-relaxed text-[#374151] dark:text-[#E5E7EB]"
      >
        {renderInline(trimmed)}
      </p>,
    );
    i += 1;
  }

  return <div className="space-y-1.5">{blocks}</div>;
};
