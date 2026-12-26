import { normalizeSearchText, normalizeVocabularyIdentityKey } from '../../utils/search';
import type { VocabularyExample, VocabularyPracticeItem } from '../../types/domain';
import {
  FreeDictionaryProvider,
  MyMemoryTranslationProvider,
  TatoebaExampleProvider,
  WiktionaryProvider,
} from './providers';
import { extractUsagePatterns, inferVocabularyType } from './practice-generator';
import type { LookupVocabularyOptions, VocabularyLookupResult } from './types';
import { LEVELS_BY_CHOICE, VocabularyLookupError } from './types';

export * from './types';
export * from './providers';
export * from './practice-generator';

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const lookupCache = new Map<string, { expiresAt: number; value: Awaited<ReturnType<typeof lookupUncached>> }>();
const pendingLookups = new Map<string, Promise<Awaited<ReturnType<typeof lookupUncached>>>>();

function normalizeLookupExpression(value: string) {
  return value.normalize('NFKC').replace(/[’‘]/g, "'").trim().replace(/\s+/g, ' ').toLowerCase();
}

const FUNCTION_WORDS = new Set(['a', 'an', 'the', 'to', 'for', 'of', 'in', 'on', 'at', 'with', 'by', 'and', 'or', 'too', 'very', 'really', 'quite', 'so']);
const INTENSIFIERS = new Set(['too', 'very', 'really', 'quite', 'so', 'extremely']);
const PLACEHOLDERS = new Set(['someone', 'somebody', 'something', 'oneself', 'somewhere']);

function expressionAnalysis(term: string) {
  const tokens = term.split(/\s+/).filter(Boolean);
  const underlying = tokens.length > 2 && INTENSIFIERS.has(tokens[1]!)
    ? [tokens[0], ...tokens.slice(2)].join(' ')
    : term;
  const structure = tokens.map((token, index) => {
    const role = index === 0 ? 'main verb / expression head'
      : INTENSIFIERS.has(token) ? 'intensifier / adverb'
        : PLACEHOLDERS.has(token) ? 'object placeholder'
          : ['to', 'for', 'with', 'of', 'in', 'on', 'at'].includes(token) ? 'preposition / particle'
            : 'content word';
    return `${token}: ${role}`;
  });
  const coreTokens = tokens.filter((token) => !FUNCTION_WORDS.has(token) && !PLACEHOLDERS.has(token));
  const queryVariants = Array.from(new Set([term, underlying, coreTokens.join(' ')].filter(Boolean)));
  return { underlying, structure, coreTokens, queryVariants };
}

function sentenceRelevant(sentence: string, term: string, coreTokens: string[]) {
  const normalized = normalizeLookupExpression(sentence).replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ');
  const target = term.replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ');
  if (normalized.includes(target)) return true;
  if (!coreTokens.length) return false;
  const present = coreTokens.filter((token) => {
    const stem = token.length > 4 ? token.slice(0, -1) : token;
    return normalized.split(' ').some((word) => word === token || word.startsWith(stem));
  });
  return present.length >= Math.min(2, coreTokens.length);
}

async function withTimeout<T>(request: Promise<T>, timeoutMs: number): Promise<T> {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      request,
      new Promise<T>((_resolve, reject) => {
        timeout = setTimeout(
          () => reject(new VocabularyLookupError('timeout', 'Tra cứu đã quá thời gian chờ.')),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

function toPracticeItems(
  examples: VocabularyExample[],
  term: string,
  level: LookupVocabularyOptions['level'],
): VocabularyPracticeItem[] {
  const normalizedTerm = normalizeSearchText(term);
  const selectedLevel = level && level !== 'mixed' && !['easy', 'normal', 'advanced'].includes(level)
    ? level
    : level === 'easy'
      ? 'A2'
      : level === 'normal'
        ? 'B1'
        : level === 'advanced'
          ? 'B2'
          : 'B1';
  return examples
    .filter((example) => example.english.trim() && example.vietnamese.trim())
    .map((example, index): VocabularyPracticeItem => ({
      id: `${example.id}:practice`,
      vocabularyId: `custom:${normalizeVocabularyIdentityKey(term)}`,
      vietnamese: example.vietnamese,
      canonicalAnswer: example.english,
      acceptedAnswers: [example.english],
      translationDirection: 'vi-en',
      naturalAlternatives: [],
      targetExpressions: [normalizedTerm],
      grammarFocus: [],
      level: selectedLevel,
      context: example.context ?? 'Online example',
      custom: true,
      sourceReferences: example.sourceReferences,
      generated: false,
      explanation: `Example ${index + 1} was retrieved from a public sentence source.`,
    }));
}

async function lookupUncached(termInput: string, options: LookupVocabularyOptions) {
  const term = normalizeLookupExpression(termInput);
  const fetcher = options.fetcher ?? fetch;
  const providers = options.providers ?? [new FreeDictionaryProvider(), new WiktionaryProvider()];
  const exampleProvider = options.exampleProvider ?? new TatoebaExampleProvider();
  const translator = options.translator ?? new MyMemoryTranslationProvider();
  const timeoutMs = options.timeoutMs ?? 10_000;
  options.onStage?.('definition');
  const tried: string[] = [];
  const providerErrors: unknown[] = [];
  let lookup: VocabularyLookupResult | undefined;
  for (const provider of providers) {
    tried.push(provider.name);
    try {
      lookup = await withTimeout(provider.lookup(term, fetcher), timeoutMs);
      if (lookup.definitionEnglish) break;
    } catch (error) {
      providerErrors.push(error);
    }
  }
  let translatedFullPhrase = '';
  const componentAnalysis: string[] = [];
  const componentSourceReferences = [] as VocabularyLookupResult['sourceReferences'];
  if (!lookup?.definitionEnglish) {
    options.onStage?.('translation');
    translatedFullPhrase = await withTimeout(translator.translateEnglishToVietnamese(term, fetcher), timeoutMs).catch(() => '');
    const componentTerms = expressionAnalysis(term).coreTokens.slice(0, 3);
    for (const component of componentTerms) {
      for (const provider of providers) {
        try {
          const componentResult = await withTimeout(provider.lookup(component, fetcher), timeoutMs);
          if (componentResult.definitionEnglish) {
            componentAnalysis.push(`${component}: ${componentResult.definitionEnglish} (${componentResult.sourceReferences[0]?.provider ?? provider.name})`);
            componentSourceReferences.push(...componentResult.sourceReferences);
            break;
          }
        } catch { /* Keep looking through the configured public sources. */ }
      }
    }
  }
  if (!lookup?.definitionEnglish && !translatedFullPhrase && !componentAnalysis.length) {
    if (providerErrors.some((error) => error instanceof VocabularyLookupError && error.code === 'timeout')) {
      throw new VocabularyLookupError('timeout', 'Các nguồn tra cứu đã quá thời gian chờ.');
    }
    if (providerErrors.some((error) => error instanceof VocabularyLookupError && error.code === 'rate-limited')) {
      throw new VocabularyLookupError('rate-limited', 'Nguồn từ điển đang giới hạn yêu cầu. Hãy thử lại sau.');
    }
    if (providerErrors.length > 0 && providerErrors.every((error) => /404|no definition|no english definition/i.test(String(error)))) {
      throw new VocabularyLookupError('no-result', `Không tìm thấy “${termInput.trim()}” trên các nguồn công khai.`);
    }
    throw new VocabularyLookupError('providers-unavailable', 'Không nguồn từ điển nào trả về kết quả phù hợp.');
  }

  const analysis = expressionAnalysis(term);
  options.onStage?.('examples');
  const remoteExampleGroups = await Promise.all(analysis.queryVariants.map((query) =>
    withTimeout(exampleProvider.find(query, fetcher), timeoutMs).catch(() => []),
  ));
  const sourceExamples = [...(lookup?.examples ?? []), ...remoteExampleGroups.flat()]
    .map((item) => ({ ...item, english: item.english.trim() }))
    .filter((item) => item.english && sentenceRelevant(item.english, term, analysis.coreTokens))
    .filter((item, index, all) => all.findIndex((candidate) => normalizeLookupExpression(candidate.english) === normalizeLookupExpression(item.english)) === index)
    .slice(0, 5);

  const translate = async (text: string) => {
    try {
      const value = await withTimeout(translator.translateEnglishToVietnamese(text, fetcher), timeoutMs);
      return value.trim();
    } catch {
      return '';
    }
  };
  options.onStage?.('translation');
  const sourceMeanings = lookup?.meanings?.length
    ? lookup.meanings.slice(0, 6)
    : lookup?.definitionEnglish ? [{ definitionEnglish: lookup.definitionEnglish, partOfSpeech: lookup.partOfSpeech }] : [];
  const [translatedMeanings, translatedExamples] = await Promise.all([
    Promise.all(sourceMeanings.map((item) => translate(item.definitionEnglish))),
    Promise.all(sourceExamples.map((item) => translate(item.english))),
  ]);
  const meaning = translatedMeanings[0] ?? translatedFullPhrase;
  const id = `custom:${normalizeVocabularyIdentityKey(term)}`;
  const now = (options.now ?? (() => new Date()))().toISOString();
  const examples: VocabularyExample[] = sourceExamples.map((item, index) => ({
    id: `${id}:online-example-${index + 1}`,
    english: item.english,
    vietnamese: translatedExamples[index] ?? '',
    context: item.context,
    sourceReferences: [item.source],
  }));
  const level = options.level ?? 'mixed';
  const cefr = level in LEVELS_BY_CHOICE && !['mixed', 'easy', 'normal', 'advanced'].includes(level)
    ? (level as 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2')
    : undefined;
  const entry = {
    id,
    term: termInput.trim(),
    normalizedTerm: term,
    type: lookup?.type ?? inferVocabularyType(lookup ?? { term, definitionEnglish: '', partOfSpeech: 'expression', examples: [], synonyms: [], antonyms: [], sourceReferences: [] }),
    partOfSpeech: lookup?.partOfSpeech,
    ipa: lookup?.ipa,
    pronunciationAudioUrl: lookup?.pronunciationAudioUrl,
    meanings: sourceMeanings.flatMap((item, index) => {
      const translated = translatedMeanings[index]?.trim();
      return translated
        ? [{ id: `${id}:sense-${index + 1}`, partOfSpeech: item.partOfSpeech, meaning: translated }]
        : [];
    }),
    definitionEnglish: lookup?.definitionEnglish || undefined,
    explanationVietnamese: meaning || undefined,
    collocations: extractUsagePatterns(term, examples.map((item) => item.english)),
    phrases: [],
    wordFamily: [],
    synonyms: lookup?.synonyms ?? [],
    antonyms: lookup?.antonyms ?? [],
    examples,
    cefr,
    tags: ['Custom', 'Online lookup'],
    sourceTopicIds: [],
    custom: true,
    sourceReferences: lookup?.sourceReferences ?? [
      ...(translatedFullPhrase ? [{ provider: translator.name, url: 'https://mymemory.translated.net/', retrievedAt: now }] : []),
      ...componentSourceReferences,
    ],
    lookupUpdatedAt: now,
  };
  return {
    entry,
    practice: toPracticeItems(examples, term, options.level),
    providersTried: tried,
    providerUsed: lookup?.sourceReferences[0]?.provider ?? (translatedFullPhrase ? translator.name : 'Component dictionary lookup'),
    translationProvider: translatedFullPhrase || translatedMeanings[0] ? translator.name : undefined,
    examplesRetrieved: examples.length,
    status: !lookup ? translatedFullPhrase ? 'translation-fallback' : 'partial-lookup' : term.includes(' ') ? 'phrase-match' : 'exact-dictionary-match',
    lookupExplanation: !lookup
      ? 'Bản dịch của toàn cụm từ do dịch vụ dịch trả về; đây không phải định nghĩa đã xác minh từ điển.'
      : 'Định nghĩa tiếng Anh được lấy từ nguồn công khai. Phân tích cấu trúc bên dưới được suy ra từ các thành phần của cụm từ.',
    expressionStructure: analysis.structure,
    componentAnalysis,
    componentSourceReferences,
    usageExplanation: analysis.underlying !== term
      ? `Cụm nền “${analysis.underlying}” được nhấn mạnh bởi “${term.split(' ')[1]}”. Tùy ngữ cảnh, cụm có thể mô tả nghĩa đen hoặc nghĩa quan hệ/ẩn dụ; hãy xác nhận cách hiểu theo câu sử dụng.`
      : `Cấu trúc được phân tích từ các thành phần “${term}”; nghĩa cụ thể phụ thuộc vào ngữ cảnh.`,
  };
}

export async function lookupVocabularyOnline(termInput: string, options: LookupVocabularyOptions = {}) {
  const term = normalizeLookupExpression(termInput);
  if (!term) throw new VocabularyLookupError('no-result', 'Hãy nhập một từ hoặc cụm từ.');
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new VocabularyLookupError('offline', 'Thiết bị đang offline.');
  }
  const now = (options.now ?? (() => new Date()))().getTime();
  const cacheKey = `${term}|${options.level ?? 'mixed'}`;
  const cached = lookupCache.get(cacheKey);
  if (cached && cached.expiresAt > now) return structuredClone(cached.value);
  if (cached) lookupCache.delete(cacheKey);

  const pending = pendingLookups.get(cacheKey);
  if (pending) return structuredClone(await pending);
  const request = lookupUncached(termInput, options);
  pendingLookups.set(cacheKey, request);
  try {
    const value = await request;
    lookupCache.set(cacheKey, { expiresAt: now + CACHE_TTL_MS, value });
    return structuredClone(value);
  } finally {
    pendingLookups.delete(cacheKey);
  }
}

export function clearVocabularyLookupCache() {
  lookupCache.clear();
  pendingLookups.clear();
}
