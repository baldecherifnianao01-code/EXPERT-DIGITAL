import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  Check,
  ClipboardCopy,
  Download,
  Eye,
  FileSearch,
  Globe,
  Hash,
  Lightbulb,
  Loader2,
  Megaphone,
  Save,
  Search,
  Share2,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import { useAppData } from '../../hooks/useAppData.tsx';
import type {
  AdsGeneratedContent,
  MarketingContentItem,
  MarketingContentStatus,
  MarketingContentType,
  SeoGeneratedContent,
  SocialGeneratedContent,
} from '../../types/index.ts';
import {
  exportToCSV,
  exportToPDF,
  formatDate,
  formatDateTime,
} from '../../utils/formatters.ts';
import { ConfirmModal, Modal } from '../ui/Modal.tsx';
import { SafeMarkdown } from '../ui/SafeMarkdown.tsx';
import { StatusLabel } from '../ui/StatusLabel.tsx';

type StudioTab = 'generator' | 'library';

const CHANNELS_BY_TYPE: Record<MarketingContentType, string[]> = {
  social: ['LinkedIn', 'Instagram', 'Facebook', 'TikTok'],
  seo: ['Article de blog', 'Page de service', 'Guide complet', 'Fiche produit'],
  ads: ['Meta Ads (FB / IG)', 'Google Ads Search', 'LinkedIn Ads', 'TikTok Ads'],
};

const TONES = ['Professionnel', 'Persuasif', 'Inspirant', 'Pédagogique', 'Dynamique'] as const;
const LANGUAGES: ('Français' | 'Arabe' | 'Anglais')[] = ['Français', 'Arabe', 'Anglais'];
const STATUSES: MarketingContentStatus[] = ['Brouillon', 'Validé', 'Programmé', 'Publié'];

const TYPE_META: Record<
  MarketingContentType,
  { label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }
> = {
  social: { label: 'Publication sociale', shortLabel: 'Social', icon: Share2 },
  seo: { label: 'Contenu SEO', shortLabel: 'SEO', icon: FileSearch },
  ads: { label: 'Campagne publicitaire', shortLabel: 'Ads', icon: Megaphone },
};

function formatContentAsText(
  type: MarketingContentType,
  payload: SocialGeneratedContent | SeoGeneratedContent | AdsGeneratedContent,
): string {
  if (type === 'social') {
    const p = payload as SocialGeneratedContent;
    return [
      `${p.title} (${p.platform})`,
      '',
      `Accroche : ${p.hook}`,
      '',
      p.caption,
      '',
      `CTA : ${p.cta}`,
      '',
      p.hashtags.map((h) => (h.startsWith('#') ? h : `#${h}`)).join(' '),
      '',
      `Idée visuelle : ${p.visualIdea}`,
      `Meilleur créneau : ${p.bestTimeToPost}`,
      '',
      ...p.variations.flatMap((v, idx) => [
        `--- Variante ${idx + 1} (${v.label}) ---`,
        v.hook,
        v.caption,
        `CTA : ${v.cta}`,
        '',
      ]),
    ].join('\n');
  }

  if (type === 'seo') {
    const p = payload as SeoGeneratedContent;
    return [
      `Meta Title : ${p.metaTitle}`,
      `Meta Description : ${p.metaDescription}`,
      `URL Slug : /${p.urlSlug.replace(/^\//, '')}`,
      `Mot-clé principal : ${p.primaryKeyword}`,
      `Mots-clés secondaires : ${p.secondaryKeywords.join(', ')}`,
      '',
      `# ${p.h1}`,
      '',
      p.articleBody,
      '',
      '## FAQ',
      ...p.faq.flatMap((f) => [`Q : ${f.question}`, `R : ${f.answer}`, '']),
      '## Idées de maillage interne',
      ...p.internalLinkIdeas.map((l) => `- ${l}`),
    ].join('\n');
  }

  const p = payload as AdsGeneratedContent;
  return [
    `Campagne : ${p.campaignName} (${p.platform})`,
    `Objectif : ${p.objective}`,
    `Audience : ${p.targetAudience}`,
    `Répartition budgétaire : ${p.budgetSplitSuggestion}`,
    '',
    'Titres :',
    ...p.headlines.map((h) => `- ${h}`),
    '',
    'Descriptions :',
    ...p.descriptions.map((d) => `- ${d}`),
    '',
    `Texte principal :\n${p.primaryText}`,
    `CTA : ${p.cta}`,
    '',
    `Mots-clés / Ciblage : ${p.keywords.join(', ')}`,
    '',
    ...p.adVariations.flatMap((v, idx) => [
      `--- Variante ${idx + 1} (${v.angle}) ---`,
      `Titre : ${v.headline}`,
      v.body,
      `CTA : ${v.cta}`,
      '',
    ]),
    'KPIs à suivre :',
    ...p.kpisToTrack.map((k) => `- ${k}`),
    '',
    'Tests A/B recommandés :',
    ...p.abTestIdeas.map((t) => `- ${t}`),
  ].join('\n');
}

function extractTitle(
  type: MarketingContentType,
  payload: SocialGeneratedContent | SeoGeneratedContent | AdsGeneratedContent,
): string {
  if (type === 'social') return (payload as SocialGeneratedContent).title;
  if (type === 'seo') return (payload as SeoGeneratedContent).h1;
  return (payload as AdsGeneratedContent).campaignName;
}

const ContentPreview: React.FC<{
  type: MarketingContentType;
  payload: SocialGeneratedContent | SeoGeneratedContent | AdsGeneratedContent;
  onCopySnippet: (id: string, text: string) => void;
  copiedId: string | null;
}> = ({ type, payload, onCopySnippet, copiedId }) => {
  if (type === 'social') {
    const p = payload as SocialGeneratedContent;
    return (
      <div className="space-y-4">
        <div className="rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#9A7B16] dark:text-[#D4AF37]">
              {p.platform} · Publication principale
            </span>
            <span className="text-[11px] text-[#6B7280] dark:text-[#94A3B8]">
              Créneau conseillé : {p.bestTimeToPost}
            </span>
          </div>
          <p className="text-sm font-bold text-[#111827] dark:text-white">{p.hook}</p>
          <p className="text-sm leading-relaxed text-[#374151] dark:text-[#E5E7EB] whitespace-pre-wrap">
            {p.caption}
          </p>
          <p className="text-xs font-semibold text-[#111827] dark:text-[#D4AF37] pt-1">
            CTA : {p.cta}
          </p>
          <div className="flex flex-wrap gap-1.5 pt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
            {p.hashtags.map((h, i) => (
              <span key={i} className="font-mono text-[11px] text-[#9A7B16] dark:text-[#D4AF37]">
                {h.startsWith('#') ? h : `#${h}`}
              </span>
            ))}
          </div>
        </div>

        <div className="rounded-lg bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-4">
          <p className="text-xs font-semibold text-[#111827] dark:text-white flex items-center gap-1.5 mb-1">
            <Lightbulb className="h-3.5 w-3.5 text-[#D4AF37]" />
            Direction visuelle recommandée
          </p>
          <p className="text-xs leading-relaxed text-[#4B5563] dark:text-[#CBD5E1]">
            {p.visualIdea}
          </p>
        </div>

        {p.variations.length > 0 && (
          <div className="space-y-2.5">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-[#6B7280] dark:text-[#94A3B8]">
              Variantes alternatives
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {p.variations.map((v, idx) => {
                const vid = `soc-var-${idx}`;
                return (
                  <div
                    key={idx}
                    className="rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#9A7B16] dark:text-[#D4AF37]">
                        {v.label}
                      </span>
                      <button
                        type="button"
                        onClick={() => onCopySnippet(vid, `${v.hook}\n\n${v.caption}\n\n${v.cta}`)}
                        className="text-[11px] text-[#6B7280] hover:text-[#111827] dark:hover:text-white inline-flex items-center gap-1"
                      >
                        {copiedId === vid ? (
                          <Check className="h-3 w-3 text-emerald-500" />
                        ) : (
                          <ClipboardCopy className="h-3 w-3" />
                        )}
                        Copier
                      </button>
                    </div>
                    <p className="text-xs font-semibold text-[#111827] dark:text-white">{v.hook}</p>
                    <p className="text-xs leading-relaxed text-[#4B5563] dark:text-[#CBD5E1] whitespace-pre-wrap">
                      {v.caption}
                    </p>
                    <p className="text-[11px] font-medium text-[#111827] dark:text-[#D4AF37]">
                      {v.cta}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (type === 'seo') {
    const p = payload as SeoGeneratedContent;
    return (
      <div className="space-y-4">
        {/* SERP Preview */}
        <div className="rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] p-4 space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280] dark:text-[#94A3B8] mb-2 flex items-center gap-1.5">
            <Globe className="h-3.5 w-3.5 text-[#D4AF37]" />
            Aperçu résultat de recherche (SERP)
          </p>
          <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-mono truncate">
            https://votre-site.ma/{p.urlSlug.replace(/^\//, '')}
          </p>
          <p className="text-base font-semibold text-[#1D4ED8] dark:text-[#60A5FA] leading-snug">
            {p.metaTitle}
          </p>
          <p className="text-xs leading-relaxed text-[#4B5563] dark:text-[#CBD5E1]">
            {p.metaDescription}
          </p>
        </div>

        {/* Keywords */}
        <div className="rounded-lg bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-4 space-y-2">
          <p className="text-xs font-semibold text-[#111827] dark:text-white flex items-center gap-1.5">
            <Hash className="h-3.5 w-3.5 text-[#D4AF37]" />
            Stratégie de mots-clés
          </p>
          <p className="text-xs text-[#374151] dark:text-[#E5E7EB]">
            <span className="font-semibold text-[#9A7B16] dark:text-[#D4AF37]">Principal :</span>{' '}
            {p.primaryKeyword}
          </p>
          <p className="text-xs text-[#4B5563] dark:text-[#CBD5E1]">
            <span className="font-semibold text-[#111827] dark:text-white">Secondaires :</span>{' '}
            {p.secondaryKeywords.join(' · ')}
          </p>
        </div>

        {/* Full article */}
        <div className="rounded-lg bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5 space-y-3">
          <h3 className="text-lg font-bold text-[#111827] dark:text-white">{p.h1}</h3>
          <SafeMarkdown content={p.articleBody} />
        </div>

        {/* FAQ & Internal links */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] p-4 space-y-2.5">
            <h4 className="text-xs font-semibold text-[#111827] dark:text-white">FAQ SEO</h4>
            {p.faq.map((f, idx) => (
              <div key={idx} className="space-y-0.5">
                <p className="text-xs font-semibold text-[#111827] dark:text-white">
                  {f.question}
                </p>
                <p className="text-xs text-[#4B5563] dark:text-[#CBD5E1]">{f.answer}</p>
              </div>
            ))}
          </div>
          <div className="rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] p-4 space-y-2">
            <h4 className="text-xs font-semibold text-[#111827] dark:text-white">
              Maillage interne suggéré
            </h4>
            <ul className="space-y-1.5 list-disc pl-4 text-xs text-[#4B5563] dark:text-[#CBD5E1] marker:text-[#D4AF37]">
              {p.internalLinkIdeas.map((idea, idx) => (
                <li key={idx}>{idea}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    );
  }

  const p = payload as AdsGeneratedContent;
  return (
    <div className="space-y-4">
      <div className="rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#9A7B16] dark:text-[#D4AF37]">
            {p.platform} · {p.objective}
          </span>
        </div>
        <h3 className="text-base font-bold text-[#111827] dark:text-white">{p.campaignName}</h3>
        <p className="text-xs text-[#4B5563] dark:text-[#CBD5E1]">
          <span className="font-semibold text-[#111827] dark:text-white">Audience :</span>{' '}
          {p.targetAudience}
        </p>
        <p className="text-xs text-[#4B5563] dark:text-[#CBD5E1]">
          <span className="font-semibold text-[#111827] dark:text-white">Budget suggéré :</span>{' '}
          {p.budgetSplitSuggestion}
        </p>
      </div>

      <div className="rounded-lg bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-4 space-y-3">
        <p className="text-xs font-semibold text-[#111827] dark:text-white">Annonce principale</p>
        <p className="text-sm leading-relaxed text-[#374151] dark:text-[#E5E7EB] whitespace-pre-wrap">
          {p.primaryText}
        </p>
        <p className="text-xs font-semibold text-[#9A7B16] dark:text-[#D4AF37]">CTA : {p.cta}</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[#F3F4F6] dark:border-[#1F2937]">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280] dark:text-[#94A3B8] mb-1.5">
              Titres ({p.headlines.length})
            </p>
            <ul className="space-y-1 list-disc pl-4 text-xs text-[#374151] dark:text-[#E5E7EB] marker:text-[#D4AF37]">
              {p.headlines.map((h, i) => (
                <li key={i}>{h}</li>
              ))}
            </ul>
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280] dark:text-[#94A3B8] mb-1.5">
              Descriptions ({p.descriptions.length})
            </p>
            <ul className="space-y-1 list-disc pl-4 text-xs text-[#374151] dark:text-[#E5E7EB] marker:text-[#D4AF37]">
              {p.descriptions.map((d, i) => (
                <li key={i}>{d}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {p.adVariations.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {p.adVariations.map((v, idx) => (
            <div
              key={idx}
              className="rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] p-3.5 space-y-1.5"
            >
              <span className="text-[11px] font-semibold text-[#9A7B16] dark:text-[#D4AF37]">
                {v.angle}
              </span>
              <p className="text-xs font-bold text-[#111827] dark:text-white">{v.headline}</p>
              <p className="text-xs leading-relaxed text-[#4B5563] dark:text-[#CBD5E1]">{v.body}</p>
              <p className="text-[11px] font-semibold text-[#111827] dark:text-[#D4AF37]">
                {v.cta}
              </p>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-lg bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-3.5 space-y-1.5">
          <p className="text-xs font-semibold text-[#111827] dark:text-white flex items-center gap-1.5">
            <Target className="h-3.5 w-3.5 text-[#D4AF37]" />
            Mots-clés / Ciblage
          </p>
          <p className="text-xs text-[#4B5563] dark:text-[#CBD5E1]">{p.keywords.join(' · ')}</p>
        </div>
        <div className="rounded-lg bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-3.5 space-y-1.5">
          <p className="text-xs font-semibold text-[#111827] dark:text-white">KPIs à suivre</p>
          <ul className="space-y-1 list-disc pl-4 text-xs text-[#4B5563] dark:text-[#CBD5E1] marker:text-[#D4AF37]">
            {p.kpisToTrack.map((k, i) => (
              <li key={i}>{k}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-3.5 space-y-1.5">
          <p className="text-xs font-semibold text-[#111827] dark:text-white">Tests A/B</p>
          <ul className="space-y-1 list-disc pl-4 text-xs text-[#4B5563] dark:text-[#CBD5E1] marker:text-[#D4AF37]">
            {p.abTestIdeas.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
};

export const MarketingStudioPage: React.FC = () => {
  const {
    db,
    can,
    addMarketingContent,
    updateMarketingContent,
    deleteMarketingContent,
    addEvent,
    pushToast,
  } = useAppData();

  const items = db.marketingContents || [];
  const [tab, setTab] = useState<StudioTab>('generator');

  // Brief state
  const [contentType, setContentType] = useState<MarketingContentType>('social');
  const [platformOrChannel, setPlatformOrChannel] = useState<string>(CHANNELS_BY_TYPE.social[0]);
  const [clientId, setClientId] = useState('');
  const [packId, setPackId] = useState('');
  const [topic, setTopic] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [objective, setObjective] = useState('Générer des prospects qualifiés');
  const [tone, setTone] = useState<string>('Professionnel');
  const [language, setLanguage] = useState<'Français' | 'Arabe' | 'Anglais'>('Français');
  const [keywords, setKeywords] = useState('');
  const [budget, setBudget] = useState('');
  const [extraInstructions, setExtraInstructions] = useState('');

  // Generation state
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState('');
  const [generated, setGenerated] = useState<{
    type: MarketingContentType;
    platformOrChannel: string;
    payload: SocialGeneratedContent | SeoGeneratedContent | AdsGeneratedContent;
    savedId: string | null;
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Library filters & modals
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<MarketingContentType | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<MarketingContentStatus | 'all'>('all');
  const [clientFilter, setClientFilter] = useState('all');

  const [viewingItem, setViewingItem] = useState<MarketingContentItem | null>(null);
  const [pendingDelete, setPendingDelete] = useState<MarketingContentItem | null>(null);
  const [scheduleTarget, setScheduleTarget] = useState<{
    itemId: string | null;
    title: string;
    type: MarketingContentType;
    channel: string;
    clientId: string | null;
    payload: SocialGeneratedContent | SeoGeneratedContent | AdsGeneratedContent;
  } | null>(null);
  const [scheduleDate, setScheduleDate] = useState(
    new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
  );
  const [scheduleTime, setScheduleTime] = useState('10:00');

  const clientMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of db.clients) map.set(c.id, c.companyName);
    return map;
  }, [db.clients]);

  const stats = useMemo(() => {
    return {
      total: items.length,
      social: items.filter((i) => i.type === 'social').length,
      seo: items.filter((i) => i.type === 'seo').length,
      ads: items.filter((i) => i.type === 'ads').length,
      scheduled: items.filter((i) => i.status === 'Programmé').length,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (typeFilter !== 'all' && it.type !== typeFilter) return false;
      if (statusFilter !== 'all' && it.status !== statusFilter) return false;
      if (clientFilter !== 'all' && (it.clientId || '') !== clientFilter) return false;
      if (!q) return true;
      const clientName = it.clientId ? clientMap.get(it.clientId) || '' : '';
      return `${it.code} ${it.title} ${it.platformOrChannel} ${it.topic} ${clientName}`
        .toLowerCase()
        .includes(q);
    });
  }, [clientFilter, clientMap, items, search, statusFilter, typeFilter]);

  const handleSelectType = (next: MarketingContentType) => {
    setContentType(next);
    setPlatformOrChannel(CHANNELS_BY_TYPE[next][0]);
  };

  const handleSelectClient = (id: string) => {
    setClientId(id);
    const cli = db.clients.find((c) => c.id === id);
    if (cli && !targetAudience) {
      setTargetAudience(`Clients potentiels dans le secteur ${cli.industry}${cli.city ? ` à ${cli.city}` : ''}`);
    }
  };

  const handleSelectPack = (id: string) => {
    setPackId(id);
    const pack = db.packs.find((p) => p.id === id);
    if (pack && !topic) {
      setTopic(`Promotion du ${pack.code} : ${pack.title} (${pack.subtitle})`);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1800);
      pushToast('success', 'Contenu copié dans le presse-papiers.');
    } catch {
      pushToast('error', 'Impossible de copier dans le presse-papiers.');
    }
  };

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (topic.trim().length < 3) {
      setGenError('Veuillez indiquer le sujet ou l’offre à promouvoir (3 caractères min.).');
      return;
    }

    setGenerating(true);
    setGenError('');

    const selectedClient = db.clients.find((c) => c.id === clientId);
    const selectedPack = db.packs.find((p) => p.id === packId);

    try {
      const response = await fetch('/api/ai/marketing-generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contentType,
          companyName: db.settings.companyName,
          currency: db.settings.currency,
          platformOrChannel,
          topic: topic.trim(),
          targetAudience: targetAudience.trim(),
          objective: objective.trim(),
          tone,
          language,
          keywords: keywords.trim(),
          budget: budget.trim(),
          extraInstructions: extraInstructions.trim(),
          clientContext: selectedClient
            ? {
                companyName: selectedClient.companyName,
                industry: selectedClient.industry,
                city: selectedClient.city,
              }
            : null,
          packContext: selectedPack
            ? {
                title: selectedPack.title,
                subtitle: selectedPack.subtitle,
                description: selectedPack.description,
                features: selectedPack.features,
              }
            : null,
        }),
      });

      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.content) {
        setGenError(data?.error || 'Impossible de générer le contenu pour le moment.');
        return;
      }

      setGenerated({
        type: contentType,
        platformOrChannel,
        payload: data.content,
        savedId: null,
      });
      pushToast('success', `${TYPE_META[contentType].label} généré(e).`);
    } catch {
      setGenError('Connexion impossible avec le serveur de génération IA.');
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveGenerated = (
    initialStatus: MarketingContentStatus = 'Brouillon',
    initialScheduledDate = '',
  ): MarketingContentItem | null => {
    if (!generated) return null;
    if (generated.savedId) {
      pushToast('info', 'Ce contenu est déjà enregistré dans la bibliothèque.');
      return items.find((i) => i.id === generated.savedId) || null;
    }
    const res = addMarketingContent({
      type: generated.type,
      status: initialStatus,
      title: extractTitle(generated.type, generated.payload),
      platformOrChannel: generated.platformOrChannel,
      topic: topic.trim(),
      tone,
      language,
      targetAudience: targetAudience.trim(),
      objective: objective.trim(),
      clientId: clientId || null,
      packId: packId || null,
      scheduledDate: initialScheduledDate,
      payload: generated.payload,
      notes: extraInstructions.trim(),
    });
    if (res.ok && res.data) {
      setGenerated((prev) => (prev ? { ...prev, savedId: res.data!.id } : null));
      return res.data;
    }
    return null;
  };

  const openScheduleModalFromGenerated = () => {
    if (!generated) return;
    setScheduleTarget({
      itemId: generated.savedId,
      title: extractTitle(generated.type, generated.payload),
      type: generated.type,
      channel: generated.platformOrChannel,
      clientId: clientId || null,
      payload: generated.payload,
    });
  };

  const openScheduleModalFromItem = (item: MarketingContentItem) => {
    setScheduleTarget({
      itemId: item.id,
      title: item.title,
      type: item.type,
      channel: item.platformOrChannel,
      clientId: item.clientId,
      payload: item.payload,
    });
    if (item.scheduledDate) setScheduleDate(item.scheduledDate);
  };

  const handleConfirmSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleTarget) return;

    if (!scheduleTarget.itemId && generated) {
      handleSaveGenerated('Programmé', scheduleDate);
    } else if (scheduleTarget.itemId) {
      updateMarketingContent(scheduleTarget.itemId, {
        status: 'Programmé',
        scheduledDate: scheduleDate,
      });
    }

    if (can('manage_events')) {
      const [hh, mm] = scheduleTime.split(':').map(Number);
      const endH = String(Math.min(23, (hh || 10) + 1)).padStart(2, '0');
      const endTime = `${endH}:${String(mm || 0).padStart(2, '0')}`;

      addEvent({
        title: `[${TYPE_META[scheduleTarget.type].shortLabel}] ${scheduleTarget.title}`,
        type: 'Échéance',
        status: 'Planifié',
        date: scheduleDate,
        startTime: scheduleTime,
        endTime,
        allDay: false,
        location: scheduleTarget.channel,
        clientId: scheduleTarget.clientId,
        employeeId: null,
        projectId: null,
        description: `Diffusion planifiée depuis Studio IA (${scheduleTarget.channel}).`,
      });
    }

    setScheduleTarget(null);
  };

  const handleExportItemPdf = (
    type: MarketingContentType,
    title: string,
    channel: string,
    payload: SocialGeneratedContent | SeoGeneratedContent | AdsGeneratedContent,
  ) => {
    const rows: (string | number)[][] = [];
    if (type === 'social') {
      const p = payload as SocialGeneratedContent;
      rows.push(['Accroche', p.hook]);
      rows.push(['Légende', p.caption]);
      rows.push(['Hashtags', p.hashtags.join(' ')]);
      rows.push(['CTA', p.cta]);
      rows.push(['Idée visuelle', p.visualIdea]);
      rows.push(['Créneau idéal', p.bestTimeToPost]);
      p.variations.forEach((v, idx) =>
        rows.push([`Variante ${idx + 1} (${v.label})`, `${v.hook}\n${v.caption}\nCTA : ${v.cta}`]),
      );
    } else if (type === 'seo') {
      const p = payload as SeoGeneratedContent;
      rows.push(['Meta Title', p.metaTitle]);
      rows.push(['Meta Description', p.metaDescription]);
      rows.push(['URL Slug', p.urlSlug]);
      rows.push(['H1', p.h1]);
      rows.push(['Mot-clé principal', p.primaryKeyword]);
      rows.push(['Mots-clés secondaires', p.secondaryKeywords.join(', ')]);
      rows.push(['Contenu complet', p.articleBody]);
      p.faq.forEach((f) => rows.push([`FAQ : ${f.question}`, f.answer]));
    } else {
      const p = payload as AdsGeneratedContent;
      rows.push(['Campagne', p.campaignName]);
      rows.push(['Objectif', p.objective]);
      rows.push(['Audience cible', p.targetAudience]);
      rows.push(['Budget suggéré', p.budgetSplitSuggestion]);
      rows.push(['Texte principal', p.primaryText]);
      rows.push(['Titres', p.headlines.join(' | ')]);
      rows.push(['Descriptions', p.descriptions.join(' | ')]);
      rows.push(['Mots-clés / Ciblage', p.keywords.join(', ')]);
      p.adVariations.forEach((v, idx) =>
        rows.push([`Variante ${idx + 1} (${v.angle})`, `${v.headline}\n${v.body}\nCTA : ${v.cta}`]),
      );
    }

    exportToPDF({
      filename: `studio-ia-${type}-${new Date().toISOString().slice(0, 10)}.pdf`,
      title: `${TYPE_META[type].label} — ${channel}`,
      companyName: db.settings.companyName,
      summaryLines: [
        { label: 'Titre', value: title.slice(0, 38) },
        { label: 'Type', value: TYPE_META[type].shortLabel },
        { label: 'Canal', value: channel },
      ],
      headers: ['Section', 'Contenu'],
      rows,
    });
    pushToast('success', 'Document PDF exporté.');
  };

  const handleExportLibraryCsv = () => {
    const headers = ['Code', 'Type', 'Titre', 'Canal', 'Client', 'Statut', 'Date planifiée', 'Créé le'];
    const rows = filteredItems.map((it) => [
      it.code,
      TYPE_META[it.type].label,
      it.title,
      it.platformOrChannel,
      it.clientId ? clientMap.get(it.clientId) || '' : '',
      it.status,
      it.scheduledDate || '',
      formatDate(it.createdAt),
    ]);
    exportToCSV(`studio-ia-bibliotheque-${new Date().toISOString().slice(0, 10)}`, headers, rows);
    pushToast('success', `${rows.length} contenu(s) exporté(s) en CSV.`);
  };

  const inputClass =
    'w-full h-10 px-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white placeholder:text-[#6B7280] dark:placeholder:text-[#94A3B8] focus:border-[#D4AF37] outline-none transition-colors';
  const labelClass = 'block text-xs font-medium text-[#374151] dark:text-[#CBD5E1] mb-1.5';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#111827] dark:text-white tracking-tight flex items-center gap-2.5">
            <Megaphone className="h-6 w-6 text-[#D4AF37] shrink-0" />
            Studio IA Marketing
          </h1>
          <p className="mt-1 text-sm text-[#6B7280] dark:text-[#94A3B8]">
            Générez des publications sociales, articles SEO et campagnes publicitaires à partir de vos clients et packs.
          </p>
        </div>
        {tab === 'library' && filteredItems.length > 0 && (
          <button
            type="button"
            onClick={handleExportLibraryCsv}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-white dark:bg-[#111827] text-xs font-medium text-[#111827] dark:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Exporter CSV
          </button>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
          <p className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8]">
            Contenus sauvegardés
          </p>
          <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
            {stats.total}
          </p>
          <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
            {stats.scheduled} programmé{stats.scheduled > 1 ? 's' : ''} au calendrier
          </p>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
          <p className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8]">
            Publications sociales
          </p>
          <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
            {stats.social}
          </p>
          <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
            LinkedIn · IG · FB · TikTok
          </p>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
          <p className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8]">Contenus SEO</p>
          <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
            {stats.seo}
          </p>
          <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
            Articles, pages & FAQ
          </p>
        </div>
        <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5">
          <p className="text-xs font-medium text-[#6B7280] dark:text-[#94A3B8]">
            Campagnes publicitaires
          </p>
          <p className="mt-2 text-2xl font-bold text-[#111827] dark:text-white tabular-nums">
            {stats.ads}
          </p>
          <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
            Google · Meta · LinkedIn · TikTok
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] w-fit">
        <button
          type="button"
          onClick={() => setTab('generator')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
            tab === 'generator'
              ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] font-semibold'
              : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Générateur IA
        </button>
        <button
          type="button"
          onClick={() => setTab('library')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
            tab === 'library'
              ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827] font-semibold'
              : 'text-[#4B5563] dark:text-[#CBD5E1] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]'
          }`}
        >
          <Eye className="h-3.5 w-3.5" />
          Bibliothèque ({stats.total})
        </button>
      </div>

      {/* TAB 1: Generator */}
      {tab === 'generator' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Form */}
          <form
            onSubmit={(e) => void handleGenerate(e)}
            className="xl:col-span-5 rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5 space-y-4"
          >
            {/* Mode selector */}
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-lg bg-[#F3F4F6] dark:bg-[#1A2232]">
              {(['social', 'seo', 'ads'] as MarketingContentType[]).map((t) => {
                const Icon = TYPE_META[t].icon;
                const active = contentType === t;
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => handleSelectType(t)}
                    className={`flex items-center justify-center gap-1.5 px-2 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#111827] text-[#D4AF37] dark:bg-[#D4AF37] dark:text-[#111827]'
                        : 'text-[#4B5563] dark:text-[#CBD5E1] hover:text-[#111827] dark:hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    {TYPE_META[t].shortLabel}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className={labelClass}>
                  {contentType === 'seo' ? 'Format SEO' : 'Plateforme'}
                </label>
                <select
                  value={platformOrChannel}
                  onChange={(e) => setPlatformOrChannel(e.target.value)}
                  className={inputClass}
                >
                  {CHANNELS_BY_TYPE[contentType].map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Langue</label>
                <select
                  value={language}
                  onChange={(e) =>
                    setLanguage(e.target.value as 'Français' | 'Arabe' | 'Anglais')
                  }
                  className={inputClass}
                >
                  {LANGUAGES.map((l) => (
                    <option key={l} value={l}>
                      {l}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className={labelClass}>Client lié (optionnel)</label>
                <select
                  value={clientId}
                  onChange={(e) => handleSelectClient(e.target.value)}
                  className={inputClass}
                >
                  <option value="">— {db.settings.companyName} —</option>
                  {db.clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.companyName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Pack lié (optionnel)</label>
                <select
                  value={packId}
                  onChange={(e) => handleSelectPack(e.target.value)}
                  className={inputClass}
                >
                  <option value="">— Aucun pack —</option>
                  {db.packs.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.code} · {p.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className={labelClass}>Sujet / Offre à promouvoir *</label>
              <input
                type="text"
                value={topic}
                onChange={(e) => {
                  setTopic(e.target.value);
                  setGenError('');
                }}
                className={inputClass}
                placeholder={
                  contentType === 'social'
                    ? 'Ex : Lancement d’une offre gestion Instagram pour PME'
                    : contentType === 'seo'
                      ? 'Ex : Comment choisir une agence SEO performante au Maroc'
                      : 'Ex : Campagne acquisition leads pour création de site e-commerce'
                }
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className={labelClass}>Ton éditorial</label>
                <select
                  value={tone}
                  onChange={(e) => setTone(e.target.value)}
                  className={inputClass}
                >
                  {TONES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Objectif principal</label>
                <input
                  type="text"
                  value={objective}
                  onChange={(e) => setObjective(e.target.value)}
                  className={inputClass}
                  placeholder="Ex : Notoriété, leads, ventes..."
                />
              </div>
            </div>

            <div>
              <label className={labelClass}>Audience cible</label>
              <input
                type="text"
                value={targetAudience}
                onChange={(e) => setTargetAudience(e.target.value)}
                className={inputClass}
                placeholder="Ex : Dirigeants de PME, responsables marketing..."
              />
            </div>

            {(contentType === 'seo' || contentType === 'ads') && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className={contentType === 'seo' ? 'sm:col-span-2' : ''}>
                  <label className={labelClass}>Mots-clés prioritaires</label>
                  <input
                    type="text"
                    value={keywords}
                    onChange={(e) => setKeywords(e.target.value)}
                    className={inputClass}
                    placeholder="Ex : agence digitale, SEO Casablanca..."
                  />
                </div>
                {contentType === 'ads' && (
                  <div>
                    <label className={labelClass}>Budget indicatif ({db.settings.currency})</label>
                    <input
                      type="text"
                      value={budget}
                      onChange={(e) => setBudget(e.target.value)}
                      className={inputClass}
                      placeholder="Ex : 5 000 / mois"
                    />
                  </div>
                )}
              </div>
            )}

            <div>
              <label className={labelClass}>Consignes complémentaires (optionnel)</label>
              <textarea
                rows={3}
                value={extraInstructions}
                onChange={(e) => setExtraInstructions(e.target.value)}
                className="w-full p-3 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-sm text-[#111827] dark:text-white placeholder:text-[#6B7280] dark:placeholder:text-[#94A3B8] focus:border-[#D4AF37] outline-none resize-none"
                placeholder="Ex : Mentionner un audit gratuit, éviter le jargon technique..."
              />
            </div>

            {genError && (
              <div className="rounded-lg bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 px-3 py-2.5 text-xs text-red-700 dark:text-red-300 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{genError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={generating}
              className="w-full h-10 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] disabled:opacity-50 text-[#111827] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              {generating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Génération en cours...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Générer {TYPE_META[contentType].label.toLowerCase()}
                </>
              )}
            </button>
          </form>

          {/* Preview Panel */}
          <div className="xl:col-span-7 rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-5 min-h-[480px] flex flex-col">
            {!generated && !generating && (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-12 px-4 max-w-md mx-auto">
                <div className="h-12 w-12 rounded-xl bg-[#111827] text-[#D4AF37] flex items-center justify-center mb-4">
                  <Sparkles className="h-6 w-6" />
                </div>
                <h2 className="text-base font-semibold text-[#111827] dark:text-white">
                  Prêt à créer votre prochain livrable marketing
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-[#6B7280] dark:text-[#94A3B8]">
                  Sélectionnez un mode, liez éventuellement un client ou un pack de votre base de données, puis lancez la génération pour obtenir un contenu structuré et prêt à publier.
                </p>
              </div>
            )}

            {generating && (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-16">
                <Loader2 className="h-8 w-8 animate-spin text-[#D4AF37] mb-3" />
                <p className="text-sm font-semibold text-[#111827] dark:text-white">
                  Rédaction en cours sur {platformOrChannel}...
                </p>
                <p className="mt-1 text-xs text-[#6B7280] dark:text-[#94A3B8]">
                  Création des accroches, variantes et recommandations stratégiques.
                </p>
              </div>
            )}

            {generated && !generating && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E5E7EB] dark:border-[#243044]">
                  <div>
                    <p className="text-xs font-semibold text-[#9A7B16] dark:text-[#D4AF37]">
                      {TYPE_META[generated.type].label} · {generated.platformOrChannel}
                    </p>
                    <h2 className="text-base font-bold text-[#111827] dark:text-white">
                      {extractTitle(generated.type, generated.payload)}
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleSaveGenerated('Brouillon')}
                      disabled={Boolean(generated.savedId)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111827] text-white dark:bg-[#D4AF37] dark:text-[#111827] disabled:opacity-50 text-xs font-semibold whitespace-nowrap"
                    >
                      <Save className="h-3.5 w-3.5" />
                      {generated.savedId ? 'Sauvegardé' : 'Sauvegarder'}
                    </button>
                    <button
                      type="button"
                      onClick={openScheduleModalFromGenerated}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white hover:border-[#D4AF37] whitespace-nowrap"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                      Planifier
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopy(
                          'gen-all',
                          formatContentAsText(generated.type, generated.payload),
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] whitespace-nowrap"
                    >
                      {copiedId === 'gen-all' ? (
                        <Check className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <ClipboardCopy className="h-3.5 w-3.5" />
                      )}
                      Copier
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleExportItemPdf(
                          generated.type,
                          extractTitle(generated.type, generated.payload),
                          generated.platformOrChannel,
                          generated.payload,
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937] whitespace-nowrap"
                    >
                      <Download className="h-3.5 w-3.5" />
                      PDF
                    </button>
                  </div>
                </div>

                <ContentPreview
                  type={generated.type}
                  payload={generated.payload}
                  onCopySnippet={(id, txt) => void handleCopy(id, txt)}
                  copiedId={copiedId}
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Library */}
      {tab === 'library' && (
        <div className="space-y-4">
          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] p-4 flex flex-col md:flex-row gap-3">
            <div className="relative flex-1 min-w-0">
              <Search className="h-4 w-4 text-[#9CA3AF] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Rechercher par titre, code MKT, sujet ou canal..."
                className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] text-sm text-[#111827] dark:text-white focus:border-[#D4AF37] outline-none"
              />
            </div>
            <div className="flex flex-wrap gap-2.5 shrink-0">
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as MarketingContentType | 'all')}
                className="h-9 px-3 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white focus:border-[#D4AF37] outline-none"
              >
                <option value="all">Tous les types</option>
                <option value="social">Social</option>
                <option value="seo">SEO</option>
                <option value="ads">Ads</option>
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as MarketingContentStatus | 'all')}
                className="h-9 px-3 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white focus:border-[#D4AF37] outline-none"
              >
                <option value="all">Tous les statuts</option>
                {STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
              <select
                value={clientFilter}
                onChange={(e) => setClientFilter(e.target.value)}
                className="h-9 px-3 rounded-lg bg-[#F9FAFB] dark:bg-[#1A2232] border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white focus:border-[#D4AF37] outline-none"
              >
                <option value="all">Tous les clients</option>
                {db.clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.companyName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-xl bg-white dark:bg-[#111827] border border-[#E5E7EB] dark:border-[#243044] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse min-w-[900px]">
                <thead>
                  <tr className="border-b border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232]/60 text-[11px] font-semibold uppercase tracking-wide text-[#6B7280] dark:text-[#94A3B8]">
                    <th className="py-3 px-4">Contenu</th>
                    <th className="py-3 px-4">Type / Canal</th>
                    <th className="py-3 px-4">Client</th>
                    <th className="py-3 px-4">Statut</th>
                    <th className="py-3 px-4">Planifié</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F3F4F6] dark:divide-[#1F2937] text-sm">
                  {filteredItems.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="py-10 px-4 text-center text-sm text-[#6B7280] dark:text-[#94A3B8]"
                      >
                        Aucun contenu marketing enregistré. Utilisez le générateur IA pour créer votre première publication, article SEO ou campagne.
                      </td>
                    </tr>
                  ) : (
                    filteredItems.map((it) => {
                      const TypeIcon = TYPE_META[it.type].icon;
                      return (
                        <tr
                          key={it.id}
                          className="hover:bg-[#F9FAFB] dark:hover:bg-[#1A2232]/40 transition-colors"
                        >
                          <td className="py-3.5 px-4 max-w-[300px]">
                            <button
                              type="button"
                              onClick={() => setViewingItem(it)}
                              className="text-left group"
                            >
                              <p className="font-semibold text-[#111827] dark:text-white group-hover:text-[#9A7B16] dark:group-hover:text-[#D4AF37] truncate">
                                {it.title}
                              </p>
                              <p className="text-xs text-[#6B7280] dark:text-[#94A3B8] truncate">
                                <span className="font-mono text-[11px] mr-1.5">{it.code}</span>
                                {it.language} · {formatDate(it.createdAt)}
                              </p>
                            </button>
                          </td>
                          <td className="py-3.5 px-4">
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#111827] dark:text-[#E5E7EB] whitespace-nowrap">
                              <TypeIcon className="h-3.5 w-3.5 text-[#D4AF37] shrink-0" />
                              {it.platformOrChannel}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#4B5563] dark:text-[#CBD5E1]">
                            {it.clientId ? clientMap.get(it.clientId) || '—' : db.settings.companyName}
                          </td>
                          <td className="py-3.5 px-4">
                            <select
                              value={it.status}
                              onChange={(e) =>
                                updateMarketingContent(it.id, {
                                  status: e.target.value as MarketingContentStatus,
                                })
                              }
                              aria-label="Statut du contenu"
                              className="h-8 px-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] bg-[#F9FAFB] dark:bg-[#1A2232] text-xs font-medium text-[#111827] dark:text-white focus:border-[#D4AF37] outline-none"
                            >
                              {STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-[#6B7280] dark:text-[#94A3B8] tabular-nums whitespace-nowrap">
                            {it.scheduledDate ? formatDate(it.scheduledDate) : '—'}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setViewingItem(it)}
                                title="Consulter"
                                className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#111827] dark:hover:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => openScheduleModalFromItem(it)}
                                title="Planifier au calendrier"
                                className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#9A7B16] dark:hover:text-[#D4AF37] hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                              >
                                <CalendarPlus className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopy(it.id, formatContentAsText(it.type, it.payload))
                                }
                                title="Copier le contenu"
                                className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#111827] dark:hover:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                              >
                                <ClipboardCopy className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleExportItemPdf(
                                    it.type,
                                    it.title,
                                    it.platformOrChannel,
                                    it.payload,
                                  )
                                }
                                title="Exporter en PDF"
                                className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#111827] dark:hover:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                              >
                                <Download className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setPendingDelete(it)}
                                title="Supprimer"
                                className="p-1.5 rounded-lg text-[#6B7280] hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* View saved item modal */}
      <Modal
        open={Boolean(viewingItem)}
        onClose={() => setViewingItem(null)}
        title={viewingItem?.title || ''}
        subtitle={
          viewingItem
            ? `${viewingItem.code} · ${TYPE_META[viewingItem.type].label} · ${viewingItem.platformOrChannel} · Créé le ${formatDateTime(viewingItem.createdAt, db.settings.timezone)}`
            : ''
        }
        size="xl"
      >
        {viewingItem && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E5E7EB] dark:border-[#243044]">
              <div className="flex items-center gap-3">
                <StatusLabel status={viewingItem.status} />
                {viewingItem.scheduledDate && (
                  <span className="text-xs text-[#6B7280] dark:text-[#94A3B8] tabular-nums">
                    Planifié le {formatDate(viewingItem.scheduledDate)}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => openScheduleModalFromItem(viewingItem)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white hover:border-[#D4AF37]"
                >
                  <CalendarPlus className="h-3.5 w-3.5" />
                  Planifier
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void handleCopy(
                      viewingItem.id,
                      formatContentAsText(viewingItem.type, viewingItem.payload),
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-xs font-medium text-[#111827] dark:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#1F2937]"
                >
                  <ClipboardCopy className="h-3.5 w-3.5" />
                  Copier
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleExportItemPdf(
                      viewingItem.type,
                      viewingItem.title,
                      viewingItem.platformOrChannel,
                      viewingItem.payload,
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D4AF37] text-[#111827] text-xs font-semibold"
                >
                  <Download className="h-3.5 w-3.5" />
                  Exporter PDF
                </button>
              </div>
            </div>
            <ContentPreview
              type={viewingItem.type}
              payload={viewingItem.payload}
              onCopySnippet={(id, txt) => void handleCopy(id, txt)}
              copiedId={copiedId}
            />
          </div>
        )}
      </Modal>

      {/* Schedule to Calendar modal */}
      <Modal
        open={Boolean(scheduleTarget)}
        onClose={() => setScheduleTarget(null)}
        title="Planifier dans le calendrier"
        subtitle={scheduleTarget ? `${scheduleTarget.channel} · ${scheduleTarget.title}` : ''}
        size="sm"
      >
        <form onSubmit={handleConfirmSchedule} className="space-y-4">
          <p className="text-xs leading-relaxed text-[#4B5563] dark:text-[#CBD5E1]">
            Cette action passe le contenu au statut <strong>Programmé</strong> et crée une échéance dans le module Calendrier.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Date de publication</label>
              <input
                type="date"
                required
                value={scheduleDate}
                onChange={(e) => setScheduleDate(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Heure</label>
              <input
                type="time"
                required
                value={scheduleTime}
                onChange={(e) => setScheduleTime(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setScheduleTarget(null)}
              className="px-4 py-2 rounded-lg border border-[#E5E7EB] dark:border-[#243044] text-sm font-medium text-[#374151] dark:text-[#E5E7EB]"
            >
              Annuler
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#B89422] text-[#111827] text-sm font-semibold"
            >
              <CalendarPlus className="h-4 w-4" />
              Programmer
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmModal
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) deleteMarketingContent(pendingDelete.id);
        }}
        title="Supprimer ce contenu marketing ?"
        description={
          pendingDelete
            ? `Le contenu ${pendingDelete.code} (« ${pendingDelete.title} ») sera supprimé définitivement de votre bibliothèque.`
            : ''
        }
        confirmLabel="Supprimer"
      />
    </div>
  );
};
