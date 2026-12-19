import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-helium';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '512kb' }));

// Simple in-memory rate limiter for AI routes (30 req / minute per IP)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 30;

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (bucket.count >= RATE_LIMIT_MAX) {
    return false;
  }
  bucket.count += 1;
  return true;
}

setInterval(() => {
  const now = Date.now();
  for (const [ip, bucket] of rateBuckets.entries()) {
    if (now > bucket.resetAt) {
      rateBuckets.delete(ip);
    }
  }
}, 120_000).unref();

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function mapGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const statusMatch = raw.match(/\b(400|401|403|404|429|500|503)\b/);
  const code = statusMatch ? Number(statusMatch[1]) : 500;

  if (code === 403 || code === 401 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(raw)) {
    return {
      status: 403,
      message:
        'La clé API Gemini est invalide ou refusée. Vérifiez la configuration dans Settings > Secrets.',
    };
  }
  if (code === 429 || /RESOURCE_EXHAUSTED|quota/i.test(raw)) {
    return {
      status: 429,
      message:
        'Le quota de requêtes Gemini est temporairement atteint. Patientez quelques instants ou vérifiez votre forfait dans Settings > Secrets.',
    };
  }
  if (code === 404 || /NOT_FOUND/i.test(raw)) {
    return {
      status: 404,
      message: `Le modèle IA demandé (${MODEL_NAME}) est introuvable. Contactez l’administrateur.`,
    };
  }
  return {
    status: 500,
    message: 'Le service d’analyse IA est momentanément indisponible. Réessayez dans un instant.',
  };
}

// Validation schemas
const historyItemSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(6000),
});

const chatRequestSchema = z.object({
  question: z.string().trim().min(2, 'La question est trop courte.').max(2000),
  snapshot: z.record(z.string(), z.unknown()),
  history: z.array(historyItemSchema).max(16).optional().default([]),
});

const reportRequestSchema = z.object({
  snapshot: z.record(z.string(), z.unknown()),
});

const EXECUTIVE_REPORT_SCHEMA = {
  type: 'object',
  properties: {
    healthScore: {
      type: 'number',
      description: 'Score global de santé de l’entreprise entre 0 et 100, fondé strictement sur les données fournies.',
    },
    healthLabel: {
      type: 'string',
      enum: ['Critique', 'À surveiller', 'Stable', 'Performant', 'Excellent'],
    },
    executiveSummary: {
      type: 'string',
      description: 'Synthèse exécutive claire en 3 à 4 phrases maximum, citant les chiffres exacts du snapshot.',
    },
    strengths: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          detail: { type: 'string' },
          metric: { type: 'string' },
        },
        required: ['title', 'detail', 'metric'],
      },
    },
    risks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          severity: { type: 'string', enum: ['Faible', 'Modérée', 'Élevée'] },
          detail: { type: 'string' },
          impact: { type: 'string' },
        },
        required: ['title', 'severity', 'detail', 'impact'],
      },
    },
    recommendations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          priority: { type: 'string', enum: ['Haute', 'Moyenne', 'Basse'] },
          title: { type: 'string' },
          action: { type: 'string' },
          expectedImpact: { type: 'string' },
          ownerRole: { type: 'string' },
        },
        required: ['priority', 'title', 'action', 'expectedImpact', 'ownerRole'],
      },
    },
    focusQuestions: {
      type: 'array',
      items: { type: 'string' },
      description: 'Exactement 3 questions stratégiques pertinentes à poser ensuite sur ces données.',
    },
  },
  required: [
    'healthScore',
    'healthLabel',
    'executiveSummary',
    'strengths',
    'risks',
    'recommendations',
    'focusQuestions',
  ],
};

function buildSystemInstruction(snapshot: Record<string, unknown>): string {
  const company = typeof snapshot.companyName === 'string' ? snapshot.companyName : 'EXPERT DIGITAL';
  const currency = typeof snapshot.currency === 'string' ? snapshot.currency : 'MAD';
  const roleLabel = typeof snapshot.viewerRoleLabel === 'string' ? snapshot.viewerRoleLabel : 'Utilisateur';
  const hasFinancials = snapshot.permissions && typeof snapshot.permissions === 'object'
    ? Boolean((snapshot.permissions as Record<string, unknown>).canViewFinancials)
    : false;

  return [
    `Tu es le conseiller analytique et stratégique senior de l’agence ${company}.`,
    `Langue obligatoire : français professionnel, direct, clair et orienté décision.`,
    `Devise de référence : ${currency}.`,
    `Profil de la personne connectée : ${roleLabel}.`,
    hasFinancials
      ? 'Tu disposes de la vue financière et opérationnelle autorisée pour ce rôle.'
      : 'La vue financière et les salaires sont masqués pour ce rôle : ne devine aucun chiffre financier, reste sur l’analyse opérationnelle (clients, projets, packs, agenda, documents).',
    'Règles strictes d’intégrité :',
    '1. Base chaque constat exclusivement sur les chiffres présents dans le JSON de données fourni.',
    '2. Ne fabrique jamais de statistiques, de prévisions non étayées ou de clients absents du snapshot.',
    '3. Si la base est vide ou insuffisante pour répondre à un point, dis-le clairement et explique quelles données saisir.',
    '4. Signale si les données portent la mention isDemoData=true.',
    '5. Utilise une mise en forme concise (titres courts ###, puces, valeurs en gras) avec des recommandations concrètes et priorisées.',
    '6. N’affiche jamais d’identifiants techniques internes ni de JSON brut dans ta réponse.',
  ].join('\n');
}

app.get('/api/ai/status', (_req: Request, res: Response) => {
  res.json({
    configured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    model: MODEL_NAME,
  });
});

app.post('/api/ai/executive-report', async (req: Request, res: Response) => {
  const clientIp = req.ip || 'local';
  if (!checkRateLimit(clientIp)) {
    res.status(429).json({
      error: 'Trop de requêtes d’analyse IA en peu de temps. Veuillez patienter une minute.',
    });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'La clé API Gemini n’est pas encore configurée sur le serveur. Vérifiez Settings > Secrets.',
    });
    return;
  }

  const parsed = reportRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Données d’analyse invalides.' });
    return;
  }

  const { snapshot } = parsed.data;
  const serializedSnapshot = JSON.stringify(snapshot);
  if (serializedSnapshot.length > 180_000) {
    res.status(413).json({ error: 'Le volume de données dépasse la taille maximale analysable.' });
    return;
  }

  try {
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      system_instruction: buildSystemInstruction(snapshot),
      input: [
        'Analyse ce snapshot consolidé des données réelles de l’entreprise et produis un diagnostic exécutif JSON structuré.',
        'Fournis entre 2 et 4 points forts, entre 1 et 4 risques (ou un risque faible de collecte si la base est vide), 3 à 5 recommandations concrètes priorisées, et exactement 3 questions de suivi.',
        'DONNÉES ENTREPRISE (JSON) :',
        serializedSnapshot,
      ].join('\n\n'),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: EXECUTIVE_REPORT_SCHEMA,
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Réponse vide reçue du service IA.' });
      return;
    }

    const report = JSON.parse(rawText);
    res.json({
      report,
      generatedAt: new Date().toISOString(),
      model: MODEL_NAME,
    });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

app.post('/api/ai/chat', async (req: Request, res: Response) => {
  const clientIp = req.ip || 'local';
  if (!checkRateLimit(clientIp)) {
    res.status(429).json({
      error: 'Trop de requêtes envoyées à l’assistant. Veuillez patienter une minute.',
    });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'La clé API Gemini n’est pas encore configurée sur le serveur. Vérifiez Settings > Secrets.',
    });
    return;
  }

  const parsed = chatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Requête invalide.' });
    return;
  }

  const { question, snapshot, history } = parsed.data;
  const serializedSnapshot = JSON.stringify(snapshot);
  if (serializedSnapshot.length > 180_000) {
    res.status(413).json({ error: 'Le volume de données dépasse la taille maximale analysable.' });
    return;
  }

  const historyBlock =
    history.length > 0
      ? [
          'HISTORIQUE RÉCENT DE LA CONVERSATION :',
          ...history.map((m) => `${m.role === 'user' ? 'Utilisateur' : 'Assistant'} : ${m.content}`),
        ].join('\n\n')
      : '';

  const prompt = [
    'DONNÉES ACTUELLES DE L’ENTREPRISE (JSON) :',
    serializedSnapshot,
    historyBlock,
    `QUESTION DE L’UTILISATEUR :\n${question}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  // Stream SSE tokens back to client
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let closed = false;
  req.on('close', () => {
    closed = true;
  });

  try {
    const stream = await ai.interactions.create({
      model: MODEL_NAME,
      system_instruction: buildSystemInstruction(snapshot),
      input: prompt,
      stream: true,
      store: false,
    });

    for await (const event of stream) {
      if (closed) break;
      if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
        res.write(`data: ${JSON.stringify({ type: 'delta', text: event.delta.text })}\n\n`);
      }
    }

    if (!closed) {
      res.write(`data: ${JSON.stringify({ type: 'done' })}\n\n`);
      res.end();
    }
  } catch (err) {
    const mapped = mapGeminiError(err);
    if (!closed) {
      res.write(`data: ${JSON.stringify({ type: 'error', error: mapped.message })}\n\n`);
      res.end();
    }
  }
});

// ---------------- MARKETING CONTENT GENERATOR ----------------
const marketingRequestSchema = z.object({
  contentType: z.enum(['social', 'seo', 'ads']),
  companyName: z.string().trim().max(160).optional().default('EXPERT DIGITAL'),
  currency: z.string().trim().max(12).optional().default('MAD'),
  platformOrChannel: z.string().trim().min(1).max(80),
  topic: z.string().trim().min(3, 'Veuillez préciser le sujet ou l’offre (3 caractères min.).').max(400),
  targetAudience: z.string().trim().max(300).optional().default(''),
  objective: z.string().trim().max(200).optional().default(''),
  tone: z.string().trim().max(80).optional().default('Professionnel'),
  language: z.enum(['Français', 'Arabe', 'Anglais']).optional().default('Français'),
  keywords: z.string().trim().max(300).optional().default(''),
  budget: z.string().trim().max(100).optional().default(''),
  extraInstructions: z.string().trim().max(1000).optional().default(''),
  clientContext: z
    .object({
      companyName: z.string().max(160),
      industry: z.string().max(160).optional().default(''),
      city: z.string().max(120).optional().default(''),
    })
    .nullable()
    .optional(),
  packContext: z
    .object({
      title: z.string().max(160),
      subtitle: z.string().max(240).optional().default(''),
      description: z.string().max(800).optional().default(''),
      features: z.array(z.string().max(160)).max(20).optional().default([]),
    })
    .nullable()
    .optional(),
});

const SOCIAL_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    platform: { type: 'string' },
    hook: { type: 'string' },
    caption: { type: 'string' },
    hashtags: { type: 'array', items: { type: 'string' } },
    cta: { type: 'string' },
    visualIdea: { type: 'string' },
    bestTimeToPost: { type: 'string' },
    variations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          hook: { type: 'string' },
          caption: { type: 'string' },
          cta: { type: 'string' },
        },
        required: ['label', 'hook', 'caption', 'cta'],
      },
    },
  },
  required: [
    'title',
    'platform',
    'hook',
    'caption',
    'hashtags',
    'cta',
    'visualIdea',
    'bestTimeToPost',
    'variations',
  ],
};

const SEO_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    metaTitle: { type: 'string' },
    metaDescription: { type: 'string' },
    urlSlug: { type: 'string' },
    h1: { type: 'string' },
    primaryKeyword: { type: 'string' },
    secondaryKeywords: { type: 'array', items: { type: 'string' } },
    outline: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          heading: { type: 'string' },
          keyPoints: { type: 'array', items: { type: 'string' } },
        },
        required: ['heading', 'keyPoints'],
      },
    },
    articleBody: { type: 'string' },
    faq: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          question: { type: 'string' },
          answer: { type: 'string' },
        },
        required: ['question', 'answer'],
      },
    },
    internalLinkIdeas: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'metaTitle',
    'metaDescription',
    'urlSlug',
    'h1',
    'primaryKeyword',
    'secondaryKeywords',
    'outline',
    'articleBody',
    'faq',
    'internalLinkIdeas',
  ],
};

const ADS_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    campaignName: { type: 'string' },
    platform: { type: 'string' },
    objective: { type: 'string' },
    targetAudience: { type: 'string' },
    budgetSplitSuggestion: { type: 'string' },
    headlines: { type: 'array', items: { type: 'string' } },
    descriptions: { type: 'array', items: { type: 'string' } },
    primaryText: { type: 'string' },
    cta: { type: 'string' },
    keywords: { type: 'array', items: { type: 'string' } },
    adVariations: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          angle: { type: 'string' },
          headline: { type: 'string' },
          body: { type: 'string' },
          cta: { type: 'string' },
        },
        required: ['angle', 'headline', 'body', 'cta'],
      },
    },
    kpisToTrack: { type: 'array', items: { type: 'string' } },
    abTestIdeas: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'campaignName',
    'platform',
    'objective',
    'targetAudience',
    'budgetSplitSuggestion',
    'headlines',
    'descriptions',
    'primaryText',
    'cta',
    'keywords',
    'adVariations',
    'kpisToTrack',
    'abTestIdeas',
  ],
};

app.post('/api/ai/marketing-generate', async (req: Request, res: Response) => {
  const clientIp = req.ip || 'local';
  if (!checkRateLimit(clientIp)) {
    res.status(429).json({
      error: 'Trop de requêtes de génération en peu de temps. Veuillez patienter une minute.',
    });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error:
        'La clé API Gemini n’est pas encore configurée sur le serveur. Vérifiez Settings > Secrets.',
    });
    return;
  }

  const parsed = marketingRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Brief invalide.' });
    return;
  }

  const brief = parsed.data;
  const schema =
    brief.contentType === 'social'
      ? SOCIAL_RESPONSE_SCHEMA
      : brief.contentType === 'seo'
        ? SEO_RESPONSE_SCHEMA
        : ADS_RESPONSE_SCHEMA;

  const taskInstruction =
    brief.contentType === 'social'
      ? [
          `Génère une publication performante pour ${brief.platformOrChannel} prête à publier.`,
          'Inclus : une accroche percutante (hook), une légende engageante bien aérée, 8 à 12 hashtags pertinents (sans doublon), un appel à l’action clair, un concept visuel concret, le meilleur créneau de publication, et exactement 2 variantes alternatives (ex : "Preuve sociale / Résultat", "Question / Engagement").',
        ].join(' ')
      : brief.contentType === 'seo'
        ? [
            `Rédige un contenu SEO complet pour un format « ${brief.platformOrChannel} ».`,
            'Respecte les bonnes pratiques SEO : metaTitle <= 60 caractères, metaDescription entre 140 et 160 caractères, urlSlug en minuscules sans accents séparés par des tirets, H1 optimisé, mot-clé principal + 6 à 8 mots-clés secondaires/LSI, plan structuré, articleBody complet en Markdown bien structuré (titres ##, ###, listes, paragraphes fluides, 500 à 900 mots), 3 à 4 FAQ pertinentes, et 4 idées de maillage interne.',
          ].join(' ')
        : [
            `Conçois une campagne publicitaire complète sur ${brief.platformOrChannel} orientée conversion.`,
            'Inclus : un nom de campagne structuré, une audience cible précise, une recommandation de répartition budgétaire, 5 titres courts percutants, 3 descriptions, un texte principal persuasif, un CTA clair, 8 à 12 mots-clés ou critères de ciblage, 3 variantes d’annonces avec angles distincts, 4 KPIs clés à suivre et 3 idées de tests A/B.',
          ].join(' ');

  const systemInstruction = [
    `Tu es directeur de création et stratège marketing digital senior chez ${brief.companyName}.`,
    `Langue obligatoire de rédaction : ${brief.language}.`,
    `Ton souhaité : ${brief.tone}.`,
    `Devise de référence si un budget est mentionné : ${brief.currency}.`,
    'Ne mentionne jamais que tu es une IA. Fournis un livrable directement exploitable par une agence digitale professionnelle, sans placeholders génériques entre crochets.',
  ].join('\n');

  const briefLines = [
    taskInstruction,
    '',
    'BRIEF MARKETING :',
    `- Canal / Format : ${brief.platformOrChannel}`,
    `- Sujet / Offre : ${brief.topic}`,
    brief.targetAudience ? `- Audience cible : ${brief.targetAudience}` : '',
    brief.objective ? `- Objectif : ${brief.objective}` : '',
    brief.keywords ? `- Mots-clés prioritaires : ${brief.keywords}` : '',
    brief.budget ? `- Budget indicatif : ${brief.budget}` : '',
    brief.clientContext
      ? `- Client concerné : ${brief.clientContext.companyName}${brief.clientContext.industry ? ` (${brief.clientContext.industry})` : ''}${brief.clientContext.city ? ` — ${brief.clientContext.city}` : ''}`
      : '',
    brief.packContext
      ? `- Pack mis en avant : ${brief.packContext.title}${brief.packContext.subtitle ? ` — ${brief.packContext.subtitle}` : ''}\n  Description : ${brief.packContext.description}\n  Prestations : ${(brief.packContext.features || []).join(', ')}`
      : '',
    brief.extraInstructions ? `- Consignes complémentaires : ${brief.extraInstructions}` : '',
  ].filter(Boolean);

  try {
    const interaction = await ai.interactions.create({
      model: MODEL_NAME,
      system_instruction: systemInstruction,
      input: briefLines.join('\n'),
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
      },
      store: false,
    });

    const rawText = interaction.output_text?.trim();
    if (!rawText) {
      res.status(502).json({ error: 'Réponse vide reçue du service de génération.' });
      return;
    }

    const content = JSON.parse(rawText);
    res.json({
      content,
      contentType: brief.contentType,
      generatedAt: new Date().toISOString(),
      model: MODEL_NAME,
    });
  } catch (err) {
    const mapped = mapGeminiError(err);
    res.status(mapped.status).json({ error: mapped.message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EXPERT DIGITAL server running on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
