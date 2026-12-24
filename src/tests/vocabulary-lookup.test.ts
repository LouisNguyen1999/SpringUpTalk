import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearVocabularyLookupCache,
  FreeDictionaryProvider,
  lookupVocabularyOnline,
  TatoebaExampleProvider,
  VocabularyLookupError,
  WiktionaryProvider,
  type FetchLike,
  type VocabularyExampleProvider,
  type VocabularyLookupProvider,
  type VocabularyLookupResult,
  type VocabularyTranslationProvider,
} from '../services/vocabulary-lookup';

const source = {
  provider: 'Test Dictionary',
  url: 'https://example.test/run-late',
  license: 'Test license',
  retrievedAt: '2026-08-13T00:00:00.000Z',
};

function result(term = 'run late'): VocabularyLookupResult {
  return {
    term,
    definitionEnglish: 'to arrive or happen later than planned',
    partOfSpeech: 'verb',
    type: 'phrasal-verb',
    ipa: '/rʌn leɪt/',
    examples: [],
    synonyms: ['be delayed'],
    antonyms: ['be on time'],
    sourceReferences: [source],
  };
}

const translator: VocabularyTranslationProvider = {
  name: 'Test Translator',
  translateEnglishToVietnamese: async (text) => `VI: ${text}`,
};

function sentenceExamples(term: string, count = 5): VocabularyExampleProvider {
  return {
    name: 'Test Examples',
    find: async () => Array.from({ length: count }, (_unused, index) => ({
      english: `Sentence ${index + 1}: We ${term} in context ${index + 1}.`,
      source: { ...source, provider: 'Tatoeba', url: `https://tatoeba.test/${index + 1}` },
    })),
  };
}

function response(payload: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(payload), { status }));
}

describe('online vocabulary lookup pipeline', () => {
  beforeEach(() => clearVocabularyLookupCache());

  it('looks up a single word through the public dictionary response shape', async () => {
    const fetcher: FetchLike = vi.fn(async () => response([{
      word: 'deadline',
      phonetic: '/ˈded.laɪn/',
      phonetics: [{ audio: 'https://audio.test/deadline.mp3' }],
      meanings: [{ partOfSpeech: 'noun', definitions: [{ definition: 'a time by which something must be done' }] }],
    }])) as unknown as FetchLike;
    const found = await new FreeDictionaryProvider().lookup('deadline', fetcher);
    expect(found.definitionEnglish).toContain('time by which');
    expect(found.partOfSpeech).toBe('noun');
    expect(found.ipa).toContain('ded');
    expect(found.pronunciationAudioUrl).toBe('https://audio.test/deadline.mp3');
    expect(found.sourceReferences[0]?.url).toContain('dictionaryapi.dev');
  });

  it('uses Wiktionary for multi-word phrase definitions when the word dictionary has no phrase entry', async () => {
    const fetcher: FetchLike = vi.fn(async () => response({ en: [{
      partOfSpeech: 'verb',
      definitions: [{ definition: 'to anticipate with pleasure', examples: ['I look forward to seeing you.'] }],
    }] })) as unknown as FetchLike;
    const found = await new WiktionaryProvider().lookup('look forward to', fetcher);
    expect(found.definitionEnglish).toContain('anticipate');
    expect(found.examples[0]?.english).toContain('look forward to');
    expect(found.sourceReferences[0]?.provider).toBe('Wiktionary');
  });

  it.each(['look forward to', 'break the ice', 'get too close to someone'])(
    'supports expression lookup for “%s” and retrieves five distinct paired examples',
    async (term) => {
      const provider: VocabularyLookupProvider = { name: 'Phrase dictionary', lookup: async () => result(term) };
      const bundle = await lookupVocabularyOnline(term, {
        providers: [provider],
        exampleProvider: sentenceExamples(term),
        translator,
        level: 'B2',
      });
      expect(bundle.examplesRetrieved).toBe(5);
      expect(bundle.entry.cefr).toBe('B2');
      expect(bundle.entry.examples).toHaveLength(5);
      expect(new Set(bundle.entry.examples.map((item) => item.english)).size).toBe(5);
      expect(bundle.entry.examples.every((item) => item.english.includes(term))).toBe(true);
      expect(bundle.entry.examples.every((item) => item.vietnamese.startsWith('VI:'))).toBe(true);
      expect(bundle.practice).toHaveLength(5);
    },
  );

  it.each([
    'get too close to someone', 'look forward to', 'come up with', 'break the ice',
    'take responsibility for', 'run into a problem', 'keep an eye on', 'in advance',
    'make up for', 'get along with someone', 'have something in common',
    'be used to doing something', "take something into account", "go out of one's way",
  ])('keeps the complete expression intact for “%s”', async (term) => {
    let received = '';
    const provider: VocabularyLookupProvider = {
      name: 'Phrase dictionary',
      lookup: async (query) => { received = query; return result(query); },
    };
    const bundle = await lookupVocabularyOnline(term, {
      providers: [provider], translator,
      exampleProvider: { name: 'Empty', find: async () => [] },
    });
    expect(received).toBe(term);
    expect(bundle.entry.term).toBe(term);
    expect(bundle.entry.normalizedTerm).toBe(term);
  });

  it('uses the Tatoeba response and preserves each sentence source', async () => {
    const fetcher: FetchLike = vi.fn(async () => response({ data: [{ id: 91, text: 'I look forward to our meeting.' }] })) as unknown as FetchLike;
    const found = await new TatoebaExampleProvider().find('look forward to', fetcher);
    expect(found[0]?.english).toContain('look forward to');
    expect(found[0]?.source.url).toContain('/91');
  });

  it('falls back from an exact phrase miss to a whole-expression translation and labels it clearly', async () => {
    const missing: VocabularyLookupProvider = { name: 'No exact headword', lookup: async () => { throw new Error('404 no definition'); } };
    const phraseTranslator: VocabularyTranslationProvider = {
      name: 'MyMemory', translateEnglishToVietnamese: async (text) => {
        expect(text).toBe('get too close to someone!');
        return 'Trở nên quá thân thiết với ai đó';
      },
    };
    const bundle = await lookupVocabularyOnline('  Get   too close to someone! ', {
      providers: [missing], translator: phraseTranslator,
      exampleProvider: { name: 'Empty', find: async () => [] },
    });
    expect(bundle.status).toBe('translation-fallback');
    expect(bundle.entry.explanationVietnamese).toContain('quá thân thiết');
    expect(bundle.entry.definitionEnglish).toBeUndefined();
    expect(bundle.lookupExplanation).toContain('không phải định nghĩa');
    expect(bundle.expressionStructure).toContain('too: intensifier / adverb');
    expect(bundle.usageExplanation).toContain('get close to someone');
  });

  it('uses Wiktionary MediaWiki search and page extracts after an exact REST miss', async () => {
    const fetcher: FetchLike = vi.fn(async (input) => {
      const url = String(input);
      if (url.includes('/api/rest_v1/')) return response({ error: 'not found' }, 404);
      if (url.includes('list=search')) return response({ query: { search: [{ title: 'take responsibility' }] } });
      return response({ query: { pages: { '1': { extract: 'To accept responsibility for an action or situation.' } } } });
    }) as unknown as FetchLike;
    const found = await new WiktionaryProvider().lookup('take responsibility for', fetcher);
    expect(found.definitionEnglish).toContain('accept responsibility');
    expect(found.sourceReferences[0]?.url).toContain('/take%20responsibility');
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('keeps relevant phrase variations and rejects unrelated source sentences', async () => {
    const missing: VocabularyLookupProvider = { name: 'No exact phrase', lookup: async () => { throw new Error('404 no definition'); } };
    const examples: VocabularyExampleProvider = {
      name: 'Tatoeba',
      find: async (query) => query === 'get close to someone' ? [
        { english: 'She is getting too close to her coworkers.', source },
        { english: 'The train arrived in the morning.', source },
      ] : [],
    };
    const bundle = await lookupVocabularyOnline('get too close to someone', {
      providers: [missing], exampleProvider: examples, translator,
    });
    expect(bundle.entry.examples.map((item) => item.english)).toEqual(['She is getting too close to her coworkers.']);
    expect(bundle.examplesRetrieved).toBe(1);
  });

  it('normalizes case and spacing without collapsing distinct apostrophe expressions', async () => {
    const provider: VocabularyLookupProvider = { name: 'Counted', lookup: vi.fn(async (term) => result(term)) };
    const options = { providers: [provider], translator };
    await lookupVocabularyOnline("Go out of one's way", options);
    await lookupVocabularyOnline("go  out of one's way", options);
    await lookupVocabularyOnline('go out of someones way', options);
    expect(provider.lookup).toHaveBeenCalledTimes(2);
  });

  it('falls back to Wiktionary after a primary provider returns a missing entry', async () => {
    const failed: VocabularyLookupProvider = { name: 'Missing', lookup: async () => { throw new Error('404'); } };
    const fallback: VocabularyLookupProvider = { name: 'Fallback', lookup: async () => result() };
    const bundle = await lookupVocabularyOnline('run late', {
      providers: [failed, fallback], exampleProvider: sentenceExamples('run late', 1), translator,
    });
    expect(bundle.providersTried).toEqual(['Missing', 'Fallback']);
    expect(bundle.providerUsed).toBe('Test Dictionary');
  });

  it('does not fabricate sentences when public sources have no examples', async () => {
    const provider: VocabularyLookupProvider = { name: 'Primary', lookup: async () => result() };
    const bundle = await lookupVocabularyOnline('run late', {
      providers: [provider], exampleProvider: { name: 'Empty source', find: async () => [] }, translator,
    });
    expect(bundle.entry.examples).toEqual([]);
    expect(bundle.practice).toEqual([]);
    expect(bundle.examplesRetrieved).toBe(0);
  });

  it('reports a missing definition instead of making one up', async () => {
    const missing: VocabularyLookupProvider = { name: 'Missing', lookup: async () => { throw new Error('404 no definition'); } };
    await expect(lookupVocabularyOnline('not in dictionary', { providers: [missing] }))
      .rejects.toMatchObject({ code: 'no-result' });
  });

  it('handles offline, network failure, rate limiting, and timeout distinctly', async () => {
    const failed: VocabularyLookupProvider = { name: 'Network', lookup: async () => { throw new Error('network'); } };
    await expect(lookupVocabularyOnline('network phrase', { providers: [failed] }))
      .rejects.toMatchObject({ code: 'providers-unavailable' });
    const throttled: VocabularyLookupProvider = {
      name: 'Throttled',
      lookup: async () => { throw new VocabularyLookupError('rate-limited', '429'); },
    };
    await expect(lookupVocabularyOnline('limited phrase', { providers: [throttled] }))
      .rejects.toMatchObject({ code: 'rate-limited' });
    const slow: VocabularyLookupProvider = { name: 'Slow', lookup: () => new Promise(() => {}) };
    await expect(lookupVocabularyOnline('slow phrase', { providers: [slow], timeoutMs: 5 }))
      .rejects.toMatchObject({ code: 'timeout' });
  });

  it('caches successful lookups for the same term and selected level', async () => {
    const provider: VocabularyLookupProvider = { name: 'Counted', lookup: vi.fn(async () => result()) };
    const options = { providers: [provider], exampleProvider: sentenceExamples('run late'), translator, level: 'A1' as const };
    const first = await lookupVocabularyOnline('run late', options);
    const second = await lookupVocabularyOnline('run late', options);
    expect(provider.lookup).toHaveBeenCalledTimes(1);
    expect(first.entry.cefr).toBe('A1');
    expect(second.entry.examples).toHaveLength(5);
  });

  it('expires successful lookup cache entries after six hours', async () => {
    const provider: VocabularyLookupProvider = { name: 'Expiring', lookup: vi.fn(async () => result()) };
    const firstTime = new Date('2026-12-24T00:00:00.000Z');
    await lookupVocabularyOnline('run late', {
      providers: [provider], translator, now: () => firstTime,
    });
    await lookupVocabularyOnline('run late', {
      providers: [provider], translator, now: () => new Date(firstTime.getTime() + 7 * 60 * 60 * 1000),
    });
    expect(provider.lookup).toHaveBeenCalledTimes(2);
  });

  it('does not cache failed lookups', async () => {
    let calls = 0;
    const provider: VocabularyLookupProvider = {
      name: 'Retryable',
      lookup: async () => {
        calls += 1;
        if (calls <= 3) throw new Error('temporary error');
        return result('retry phrase');
      },
    };
    await expect(lookupVocabularyOnline('retry phrase', { providers: [provider] })).rejects.toThrow();
    await expect(lookupVocabularyOnline('retry phrase', { providers: [provider], translator }))
      .resolves.toMatchObject({ entry: { term: 'retry phrase' } });
    expect(calls).toBe(4);
  });

  it('keeps partial results if the translation provider cannot translate the definition or an example', async () => {
    const brokenTranslator: VocabularyTranslationProvider = {
      name: 'Unavailable translator', translateEnglishToVietnamese: async () => { throw new Error('quota'); },
    };
    const bundle = await lookupVocabularyOnline('run late', {
      providers: [{ name: 'Primary', lookup: async () => result() }],
      exampleProvider: sentenceExamples('run late', 1), translator: brokenTranslator,
    });
    expect(bundle.entry.definitionEnglish).toBeTruthy();
    expect(bundle.entry.meanings).toEqual([]);
    expect(bundle.entry.examples[0]?.vietnamese).toBe('');
    expect(bundle.practice).toEqual([]);
  });
});
