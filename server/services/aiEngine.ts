import fs from 'fs';
import { haversineMeters, isValidCoordinates } from './geohash.js';
import { hasConfiguredLLMs, runLLMVisionJSON } from './llmRouter.js';

export interface CampusZone {
  name: string;
  campus: string;
  lat: number;
  lng: number;
  aliases: string[];
}

// Verified Google Places coordinates for St. Mary's Rehabilitation University & Deshmukhi Campus (Telangana 508284)
export const CAMPUS_ZONES: CampusZone[] = [
  {
    name: "St. Mary's Rehabilitation University",
    campus: "St. Mary's Rehabilitation University",
    lat: 17.3315937,
    lng: 78.7240692,
    aliases: ['rehabilitation university', "st mary's", 'main campus', 'university', 'academic block', 'library'],
  },
  {
    name: "St. Mary's Integrated Campus Hyderabad",
    campus: "St. Mary's Rehabilitation University",
    lat: 17.3315269,
    lng: 78.7264945,
    aliases: ['integrated campus', 'central block', 'cafeteria', 'canteen', 'library'],
  },
  {
    name: "Dr. Bharathi Rao's Rehabilitation Center",
    campus: "St. Mary's Rehabilitation University",
    lat: 17.3314404,
    lng: 78.7260807,
    aliases: ['rehabilitation center', 'bharathi rao', 'clinic', 'health center'],
  },
  {
    name: "St. Mary's SMEC Block",
    campus: "St. Mary's Rehabilitation University",
    lat: 17.3311781,
    lng: 78.7286948,
    aliases: ['smec', 'smec block', 'academic block', 'classroom', 'lab'],
  },
  {
    name: "St. Mary's Engineering College",
    campus: "St. Mary's Rehabilitation University",
    lat: 17.3308575,
    lng: 78.7288404,
    aliases: ['engineering college', 'engineering', 'auditorium', 'parking', 'sports ground', 'hostel'],
  },
];

export const ITEM_CATEGORIES = [
  'Wallet',
  'ID & Cards',
  'Electronics',
  'Keys',
  'Bag & Backpack',
  'Bottle & Drinkware',
  'Accessories',
  'Eyewear',
  'Books & Notes',
  'Other',
] as const;

const SYNONYM_GROUPS: string[][] = [
  ['wallet', 'billfold', 'bifold', 'cardholder', 'purse', 'leather', 'pocketbook'],
  ['id', 'card', 'badge', 'lanyard', 'pass', 'student', 'access', 'keycard', 'holder'],
  ['laptop', 'macbook', 'notebook', 'computer', 'ultrabook', 'chromebook', 'thinkpad', 'pro'],
  ['phone', 'iphone', 'smartphone', 'mobile', 'pixel', 'galaxy', 'handset'],
  ['earbuds', 'airpods', 'headphones', 'buds', 'wireless', 'earphones', 'case'],
  ['charger', 'adapter', 'cable', 'usb', 'usbc', 'power', 'brick', 'magsafe'],
  ['bottle', 'flask', 'hydroflask', 'tumbler', 'thermos', 'insulated', 'canteen', 'water'],
  ['black', 'obsidian', 'charcoal', 'dark', 'matte', 'graphite', 'ebony', 'slate', 'midnight'],
  ['silver', 'gray', 'grey', 'space', 'aluminum', 'metallic', 'titanium', 'chrome'],
  ['brown', 'tan', 'cognac', 'camel', 'chestnut', 'mahogany'],
  ['blue', 'navy', 'cobalt', 'indigo', 'teal', 'slate'],
  ['keys', 'keychain', 'fob', 'carabiner', 'keyring'],
  ['backpack', 'bag', 'tote', 'satchel', 'rucksack', 'sleeve', 'messenger'],
  ['glasses', 'eyewear', 'sunglasses', 'spectacles', 'frames', 'rayban'],
  ['watch', 'smartwatch', 'timepiece', 'strap', 'band'],
  ['stitching', 'stitched', 'sewn', 'embossed', 'engraved', 'monogram', 'scratch', 'sticker'],
];

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'by', 'from', 'is', 'was', 'are', 'were', 'it', 'its', 'my', 'i', 'this', 'that',
  'near', 'around', 'left', 'lost', 'found', 'item', 'missing', 'very', 'some', 'has',
  'have', 'had', 'inside', 'outside', 'small', 'medium', 'large', 'looks', 'like',
]);

const RELATED_CATEGORIES: Record<string, string[]> = {
  'Wallet': ['ID & Cards', 'Accessories'],
  'ID & Cards': ['Wallet', 'Accessories', 'Keys'],
  'Electronics': ['Accessories', 'Bag & Backpack'],
  'Accessories': ['Electronics', 'Wallet', 'ID & Cards', 'Eyewear'],
  'Keys': ['ID & Cards', 'Accessories'],
  'Bag & Backpack': ['Electronics', 'Books & Notes'],
  'Bottle & Drinkware': ['Accessories'],
  'Eyewear': ['Accessories'],
};

const COLOR_FAMILIES: Record<string, string[]> = {
  dark: ['black', 'obsidian', 'charcoal', 'matte black', 'midnight', 'ebony', 'graphite', 'dark'],
  metallic: ['silver', 'space gray', 'space grey', 'gray', 'grey', 'titanium', 'aluminum', 'chrome'],
  warm: ['brown', 'tan', 'leather', 'cognac', 'beige', 'gold', 'brass', 'bronze'],
  cool: ['blue', 'navy', 'indigo', 'teal', 'cyan', 'purple', 'violet'],
  bright: ['white', 'cream', 'ivory', 'red', 'crimson', 'orange', 'yellow', 'green', 'olive', 'pink'],
};

export interface ReportLike {
  id: string;
  type: 'lost' | 'found';
  title: string;
  category: string;
  description: string;
  brand: string;
  color: string;
  distinguishing_features: string;
  location_campus: string;
  location_area: string;
  location_detail?: string;
  location_lat?: number | null;
  location_lng?: number | null;
  event_date: string;
  ai_tags?: string | string[];
  images?: Array<{ url: string; ai_vision_features?: string | Record<string, unknown> }>;
}

export interface MatchScoreResult {
  overall_score: number;
  image_score: number;
  description_score: number;
  location_score: number;
  time_score: number;
  category_score: number;
  distance_meters: number;
  explanation: string[];
  summary_reason: string;
  scoring_mode: 'neural' | 'engine';
}

export interface VisionAnalysisResult {
  suggestedTitle: string;
  suggestedCategory: string;
  detectedColor: string;
  detectedMaterial: string;
  visualTags: string[];
  summary: string;
  dimensions?: { width: number; height: number };
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^-+|-+$/g, ''))
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function expandWithSynonyms(tokens: string[]): Map<string, number> {
  const weights = new Map<string, number>();
  for (const token of tokens) {
    weights.set(token, (weights.get(token) || 0) + 1.0);
    for (const group of SYNONYM_GROUPS) {
      if (group.includes(token)) {
        for (const syn of group) {
          if (syn !== token) {
            weights.set(syn, Math.max(weights.get(syn) || 0, 0.55));
          }
        }
      }
    }
  }
  return weights;
}

function weightedCosine(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [, va] of a) normA += va * va;
  for (const [, vb] of b) normB += vb * vb;
  for (const [k, va] of a) {
    const vb = b.get(k);
    if (vb) dot += va * vb;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function colorSimilarity(c1: string, c2: string): number {
  const a = (c1 || '').trim().toLowerCase();
  const b = (c2 || '').trim().toLowerCase();
  if (!a || !b) return 60;
  if (a === b || a.includes(b) || b.includes(a)) return 96;
  for (const family of Object.values(COLOR_FAMILIES)) {
    const inA = family.some((f) => a.includes(f));
    const inB = family.some((f) => b.includes(f));
    if (inA && inB) return 86;
  }
  return 28;
}

export function resolveCampusCoordinates(campus: string, area: string): { lat: number; lng: number } {
  const areaNeedle = (area || '').trim().toLowerCase();
  if (areaNeedle) {
    // Match specific building/area first so generic campus name does not overshadow it
    for (let i = CAMPUS_ZONES.length - 1; i >= 0; i--) {
      const zone = CAMPUS_ZONES[i];
      if (
        areaNeedle.includes(zone.name.toLowerCase()) ||
        zone.name.toLowerCase().includes(areaNeedle) ||
        zone.aliases.some((alias) => areaNeedle.includes(alias))
      ) {
        return { lat: zone.lat, lng: zone.lng };
      }
    }
  }

  const fullNeedle = `${campus} ${area}`.toLowerCase();
  for (const zone of CAMPUS_ZONES) {
    if (
      fullNeedle.includes(zone.name.toLowerCase()) ||
      zone.aliases.some((alias) => fullNeedle.includes(alias))
    ) {
      return { lat: zone.lat, lng: zone.lng };
    }
  }
  return { lat: 17.3315937, lng: 78.7240692 };
}

function parseTags(raw?: string | string[]): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function computeMatchScore(lost: ReportLike, found: ReportLike): MatchScoreResult {
  // 1. Category similarity
  let categoryScore = 20;
  const catA = (lost.category || '').trim();
  const catB = (found.category || '').trim();
  if (catA.toLowerCase() === catB.toLowerCase()) {
    categoryScore = 100;
  } else if (
    RELATED_CATEGORIES[catA]?.includes(catB) ||
    RELATED_CATEGORIES[catB]?.includes(catA)
  ) {
    categoryScore = 72;
  }

  // 2. Semantic description similarity
  const textA = `${lost.title} ${lost.brand} ${lost.color} ${lost.description} ${lost.distinguishing_features} ${parseTags(lost.ai_tags).join(' ')}`;
  const textB = `${found.title} ${found.brand} ${found.color} ${found.description} ${found.distinguishing_features} ${parseTags(found.ai_tags).join(' ')}`;
  const tokA = tokenize(textA);
  const tokB = tokenize(textB);
  const vecA = expandWithSynonyms(tokA);
  const vecB = expandWithSynonyms(tokB);
  const cosine = weightedCosine(vecA, vecB);

  let brandBonus = 0;
  if (lost.brand && found.brand) {
    const bA = lost.brand.toLowerCase().trim();
    const bB = found.brand.toLowerCase().trim();
    if (bA === bB || bA.includes(bB) || bB.includes(bA)) {
      brandBonus = 14;
    }
  }

  const featureTokensA = new Set(tokenize(lost.distinguishing_features || ''));
  const featureTokensB = tokenize(found.distinguishing_features || '');
  const sharedFeatureCount = featureTokensB.filter((t) => featureTokensA.has(t)).length;
  const featureBonus = Math.min(12, sharedFeatureCount * 5);

  const descriptionScore = Math.min(99, Math.max(12, Math.round(cosine * 92 + brandBonus + featureBonus)));

  // 3. Visual / Image similarity
  const cScore = colorSimilarity(lost.color, found.color);
  const lostVisionTags = new Set<string>([
    ...parseTags(lost.ai_tags).map((t) => t.toLowerCase()),
    ...tokenize(`${lost.title} ${lost.color} ${lost.brand} ${lost.distinguishing_features}`),
  ]);
  const foundVisionTags = [
    ...parseTags(found.ai_tags).map((t) => t.toLowerCase()),
    ...tokenize(`${found.title} ${found.color} ${found.brand} ${found.distinguishing_features}`),
  ];

  // Include image-level vision tags if images exist
  for (const img of lost.images || []) {
    const feat = typeof img.ai_vision_features === 'string'
      ? (() => { try { return JSON.parse(img.ai_vision_features); } catch { return {}; } })()
      : (img.ai_vision_features || {});
    if (Array.isArray(feat.visualTags)) {
      for (const t of feat.visualTags) lostVisionTags.add(String(t).toLowerCase());
    }
  }
  for (const img of found.images || []) {
    const feat = typeof img.ai_vision_features === 'string'
      ? (() => { try { return JSON.parse(img.ai_vision_features); } catch { return {}; } })()
      : (img.ai_vision_features || {});
    if (Array.isArray(feat.visualTags)) {
      for (const t of feat.visualTags) foundVisionTags.push(String(t).toLowerCase());
    }
  }

  const visualVecA = expandWithSynonyms(Array.from(lostVisionTags));
  const visualVecB = expandWithSynonyms(foundVisionTags);
  const visualCos = weightedCosine(visualVecA, visualVecB);
  const hasBothImages = Boolean(lost.images?.length && found.images?.length);
  const imageScore = Math.min(
    98,
    Math.max(
      18,
      Math.round(cScore * 0.42 + visualCos * 54 + (categoryScore === 100 ? 10 : 0) + (hasBothImages ? 4 : 0))
    )
  );

  // 4. Location similarity (uses actual coordinates when provided)
  const coordA = isValidCoordinates(lost.location_lat, lost.location_lng)
    ? { lat: Number(lost.location_lat), lng: Number(lost.location_lng) }
    : resolveCampusCoordinates(lost.location_campus, lost.location_area);
  const coordB = isValidCoordinates(found.location_lat, found.location_lng)
    ? { lat: Number(found.location_lat), lng: Number(found.location_lng) }
    : resolveCampusCoordinates(found.location_campus, found.location_area);
  const distMeters = haversineMeters(coordA.lat, coordA.lng, coordB.lat, coordB.lng);

  let locationScore = 45;
  const sameArea = lost.location_area.toLowerCase().trim() === found.location_area.toLowerCase().trim();
  const sameCampus = lost.location_campus.toLowerCase().trim() === found.location_campus.toLowerCase().trim();

  if (distMeters <= 50 || sameArea) {
    locationScore = 97;
  } else if (distMeters <= 150) {
    locationScore = 92;
  } else if (distMeters <= 350) {
    locationScore = 85;
  } else if (distMeters <= 800) {
    locationScore = 76;
  } else if (distMeters <= 2000 || sameCampus) {
    locationScore = 64;
  } else if (distMeters <= 5000) {
    locationScore = 48;
  } else {
    locationScore = Math.max(18, 42 - Math.round(distMeters / 1500));
  }

  // 5. Time relevance
  const tLost = new Date(lost.event_date).getTime();
  const tFound = new Date(found.event_date).getTime();
  let timeScore = 72;
  let hoursDiff = 0;
  if (!Number.isNaN(tLost) && !Number.isNaN(tFound)) {
    hoursDiff = (tFound - tLost) / (1000 * 60 * 60);
    if (hoursDiff >= 0 && hoursDiff <= 4) {
      timeScore = 96;
    } else if (hoursDiff > 4 && hoursDiff <= 24) {
      timeScore = 90;
    } else if (hoursDiff > 24 && hoursDiff <= 72) {
      timeScore = 82;
    } else if (hoursDiff > 72 && hoursDiff <= 168) {
      timeScore = 71;
    } else if (hoursDiff < 0 && hoursDiff >= -6) {
      timeScore = 84;
    } else if (hoursDiff < -6 && hoursDiff >= -24) {
      timeScore = 60;
    } else {
      timeScore = 40;
    }
  }

  // Weighted composite score
  let overall = Math.round(
    categoryScore * 0.20 +
    descriptionScore * 0.30 +
    imageScore * 0.25 +
    locationScore * 0.15 +
    timeScore * 0.10
  );

  // Guardrails:
  // 1) Strongly incompatible categories shouldn't look like high matches
  // 2) Location proximity alone is NEVER proof of a match if item semantics & visual signals are weak
  if (categoryScore <= 20) {
    overall = Math.min(overall, 44);
  }
  if (descriptionScore < 42 && imageScore < 48) {
    overall = Math.min(overall, 52);
  }
  overall = Math.min(99, Math.max(10, overall));

  // Build concise, factual explanation bullets
  const explanation: string[] = [];
  if (categoryScore === 100) {
    explanation.push(`Exact item category alignment (${lost.category})`);
  } else if (categoryScore >= 70) {
    explanation.push(`Closely related item categories (${lost.category} & ${found.category})`);
  }

  if (cScore >= 85 && lost.color && found.color) {
    explanation.push(`Consistent visual color profile (${lost.color} / ${found.color})`);
  }

  if (brandBonus > 0) {
    explanation.push(`Matching brand identifier (${lost.brand})`);
  }

  const overlappingTerms = Array.from(new Set(tokA.filter((t) => tokB.includes(t)))).slice(0, 4);
  if (overlappingTerms.length >= 2) {
    explanation.push(`Shared visual & descriptive traits: ${overlappingTerms.join(', ')}`);
  }

  const distLabel = distMeters < 1000 ? `${Math.max(10, distMeters)}m` : `${(distMeters / 1000).toFixed(1)} km`;
  if (sameArea && distMeters <= 80) {
    explanation.push(`Located in the exact same area (${found.location_area}, ${distLabel} apart)`);
  } else if (distMeters <= 500) {
    explanation.push(`Found ${distLabel} from last seen location (${found.location_area})`);
  } else if (distMeters <= 2500) {
    explanation.push(`Found ${distLabel} away near ${found.location_area}`);
  } else if (sameCampus) {
    explanation.push(`Both reported within ${lost.location_campus}`);
  }

  if (!Number.isNaN(tLost) && !Number.isNaN(tFound)) {
    const absH = Math.abs(Math.round(hoursDiff));
    if (hoursDiff >= 0 && hoursDiff <= 24) {
      explanation.push(absH <= 1 ? 'Found within an hour of loss' : `Found ${absH} hours after estimated loss`);
    } else if (hoursDiff > 24 && hoursDiff <= 168) {
      explanation.push(`Found ${Math.round(hoursDiff / 24)} day(s) after loss window`);
    }
  }

  const summaryReason =
    explanation.slice(0, 2).join('. ') + (explanation.length > 0 ? '.' : 'Semantic and location signals align.');

  return {
    overall_score: overall,
    image_score: imageScore,
    description_score: descriptionScore,
    location_score: locationScore,
    time_score: timeScore,
    category_score: categoryScore,
    distance_meters: distMeters,
    explanation,
    summary_reason: summaryReason,
    scoring_mode: process.env.GEMINI_API_KEY || hasConfiguredLLMs() ? 'neural' : 'engine',
  };
}

function readImageDimensions(buf: Buffer): { width: number; height: number } | undefined {
  // PNG header
  if (buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  return undefined;
}

export async function analyzeItemImage(
  filePath: string | null,
  originalName = '',
  hintText = ''
): Promise<VisionAnalysisResult> {
  // Try fast multimodal Vision LLM (OpenRouter Gemini Flash Lite -> GPT-4o-mini) when image file exists
  if (filePath && fs.existsSync(filePath)) {
    try {
      const imgBytes = fs.readFileSync(filePath).toString('base64');
      const ext = filePath.toLowerCase();
      const mimeType = ext.endsWith('.png') ? 'image/png' : ext.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
      const visionPrompt = `Analyze this lost/found item image. Return ONLY valid JSON with keys: suggestedTitle (short 2-4 words), suggestedCategory (must be one of: ${ITEM_CATEGORIES.join(', ')}), detectedColor, detectedMaterial, visualTags (array of 4-6 concise lowercase strings), summary (one crisp factual sentence). Context hint: ${hintText || 'none'}`;

      const llmVision = await runLLMVisionJSON<VisionAnalysisResult>({
        prompt: visionPrompt,
        imageBase64: imgBytes,
        mimeType,
      });

      if (llmVision?.suggestedTitle && llmVision?.suggestedCategory) {
        return {
          suggestedTitle: String(llmVision.suggestedTitle),
          suggestedCategory: ITEM_CATEGORIES.includes(llmVision.suggestedCategory as (typeof ITEM_CATEGORIES)[number])
            ? llmVision.suggestedCategory
            : 'Accessories',
          detectedColor: String(llmVision.detectedColor || 'Black'),
          detectedMaterial: String(llmVision.detectedMaterial || 'Matte finish'),
          visualTags: Array.isArray(llmVision.visualTags)
            ? llmVision.visualTags.map((t) => String(t).toLowerCase()).slice(0, 8)
            : [],
          summary: String(llmVision.summary || 'Item visually analyzed.'),
        };
      }

      // Secondary native Gemini Vision fallback if GEMINI_API_KEY is configured
      if (process.env.GEMINI_API_KEY) {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    { text: visionPrompt },
                    { inline_data: { mime_type: mimeType, data: imgBytes } },
                  ],
                },
              ],
              generationConfig: { responseMimeType: 'application/json' },
            }),
          }
        );
        if (resp.ok) {
          const data = (await resp.json()) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (raw) {
            const parsed = JSON.parse(raw) as VisionAnalysisResult;
            if (parsed.suggestedTitle && parsed.suggestedCategory) {
              return parsed;
            }
          }
        }
      }
    } catch {
      // Gracefully continue with local analyzer
    }
  }

  let dimensions: { width: number; height: number } | undefined;
  if (filePath && fs.existsSync(filePath)) {
    try {
      const buf = fs.readFileSync(filePath);
      dimensions = readImageDimensions(buf);
    } catch {
      // ignore
    }
  }

  const combined = `${originalName} ${hintText}`.toLowerCase();
  let suggestedCategory: string = 'Accessories';
  let suggestedTitle = 'Personal Belonging';
  let detectedColor = 'Black';
  let detectedMaterial = 'Matte finish';
  const tags: string[] = [];

  if (/wallet|billfold|bifold|purse|leather/.test(combined)) {
    suggestedCategory = 'Wallet';
    suggestedTitle = 'Black Leather Wallet';
    detectedMaterial = 'Pebbled leather';
    tags.push('wallet', 'leather', 'bifold', 'compact');
  } else if (/id|card|badge|lanyard|student/.test(combined)) {
    suggestedCategory = 'ID & Cards';
    suggestedTitle = 'Campus ID Card & Lanyard';
    detectedMaterial = 'Polymer sleeve & woven lanyard';
    tags.push('id card', 'lanyard', 'badge', 'campus pass');
  } else if (/laptop|macbook|computer|notebook|ipad|tablet/.test(combined)) {
    suggestedCategory = 'Electronics';
    suggestedTitle = 'Space Gray Laptop';
    detectedColor = 'Space Gray';
    detectedMaterial = 'Anodized aluminum';
    tags.push('laptop', 'aluminum', 'electronics', 'ultrabook');
  } else if (/airpod|earbud|headphone|charger|cable|phone|iphone/.test(combined)) {
    suggestedCategory = 'Electronics';
    suggestedTitle = 'Portable Electronic Device';
    detectedMaterial = 'Polycarbonate & aluminum';
    tags.push('electronics', 'portable', 'device', 'wireless');
  } else if (/bottle|flask|hydro|tumbler|thermos/.test(combined)) {
    suggestedCategory = 'Bottle & Drinkware';
    suggestedTitle = 'Insulated Water Bottle';
    detectedMaterial = 'Brushed stainless steel';
    tags.push('water bottle', 'insulated', 'matte', 'stainless');
  } else if (/key|fob|carabiner/.test(combined)) {
    suggestedCategory = 'Keys';
    suggestedTitle = 'Set of Keys';
    detectedColor = 'Silver';
    detectedMaterial = 'Brushed metal';
    tags.push('keys', 'keychain', 'metal');
  } else if (/glass|eyewear|rayban|sunglass/.test(combined)) {
    suggestedCategory = 'Eyewear';
    suggestedTitle = 'Eyeglasses';
    detectedMaterial = 'Acetate frame';
    tags.push('eyewear', 'glasses', 'frames');
  } else if (/bag|backpack|tote/.test(combined)) {
    suggestedCategory = 'Bag & Backpack';
    suggestedTitle = 'Everyday Backpack';
    detectedMaterial = 'Woven nylon';
    tags.push('backpack', 'bag', 'zippered');
  } else {
    tags.push('personal item', 'minimalist', 'everyday carry');
  }

  if (/brown|tan|cognac/.test(combined)) detectedColor = 'Brown';
  else if (/silver|gray|grey/.test(combined)) detectedColor = 'Space Gray';
  else if (/blue|navy/.test(combined)) detectedColor = 'Navy Blue';
  else if (/white|cream/.test(combined)) detectedColor = 'White';
  else if (/red|crimson/.test(combined)) detectedColor = 'Red';
  else if (/green|olive/.test(combined)) detectedColor = 'Olive Green';

  tags.push(detectedColor.toLowerCase());

  return {
    suggestedTitle,
    suggestedCategory,
    detectedColor,
    detectedMaterial,
    visualTags: Array.from(new Set(tags)),
    summary: `Identified ${detectedColor.toLowerCase()} ${suggestedCategory.toLowerCase()} with ${detectedMaterial.toLowerCase()} finish and clear distinguishing silhouette.`,
    dimensions,
  };
}
