import { beforeEach, describe, expect, it, vi } from 'vitest';

const gemini = vi.hoisted(() => {
  class FakeApiError extends Error {
    constructor(public status: number, message = 'provider error') { super(message); }
  }
  class FakeGoogleGenAI {
    static lastOptions: unknown;
    models = { generateContent: gemini.generateContent };
    constructor(options: unknown) { FakeGoogleGenAI.lastOptions = options; }
  }
  return { generateContent: vi.fn(), FakeApiError, FakeGoogleGenAI };
});

vi.mock('@google/genai', () => ({
  ApiError: gemini.FakeApiError,
  GoogleGenAI: gemini.FakeGoogleGenAI,
}));

import { analyzeVocabularyWithAI, validateAIVocabularyAnalysis } from '../services/ai-vocabulary-analysis';

const analysis = {
  vietnameseMeaning: 'quá thân mật với ai đó',
  type: 'phrase',
  partOfSpeech: 'verb phrase',
  definition: 'To become closer than is appropriate.',
  ipa: { american: '/ɡɛt tuː kloʊs/' },
  grammaticalExplanation: 'get + too + adjective + to + someone',
  usageNote: 'Dùng trong giao tiếp đời thường.',
  examples: Array.from({ length: 5 }, (_unused, index) => ({
    english: `Example ${index + 1} gets too close to someone.`,
    vietnamese: `Ví dụ ${index + 1}.`,
    context: `Ngữ cảnh ${index + 1}.`,
  })),
};

describe('Gemini vocabulary analysis', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('uses Gemini structured JSON with the configured model, level, dialect and target', async () => {
    gemini.generateContent.mockResolvedValue({ text: JSON.stringify(analysis) });
    const result = await analyzeVocabularyWithAI(
      { term: 'Get too close to someone', level: 'B2', dialect: 'british' },
      { apiKey: 'test-key', model: 'gemini-test-free' },
    );
    expect(result).toEqual(analysis);
    expect(gemini.FakeGoogleGenAI.lastOptions).toEqual({ apiKey: 'test-key' });
    expect(gemini.generateContent).toHaveBeenCalledWith(expect.objectContaining({
      model: 'gemini-test-free',
      contents: expect.stringContaining('Get too close to someone'),
      config: expect.objectContaining({ responseMimeType: 'application/json', responseJsonSchema: expect.any(Object) }),
    }));
    expect(gemini.generateContent.mock.calls[0]?.[0].contents).toContain('Trình độ người học: B2');
    expect(gemini.generateContent.mock.calls[0]?.[0].contents).toContain('British English');
  });

  it('validates eight groups, exactly five bilingual examples, and rejects malformed data', () => {
    expect(validateAIVocabularyAnalysis(analysis)).toEqual(analysis);
    expect(() => validateAIVocabularyAnalysis({ ...analysis, examples: analysis.examples.slice(1) })).toThrow(/đúng năm/);
    expect(() => validateAIVocabularyAnalysis({ ...analysis, type: 'unknown' })).toThrow(/loại từ/i);
    expect(() => validateAIVocabularyAnalysis({ ...analysis, examples: [{ ...analysis.examples[0], vietnamese: '' }, ...analysis.examples.slice(1)] })).toThrow(/mỗi ví dụ/i);
    expect(() => validateAIVocabularyAnalysis({ ...analysis, ipa: { american: 4 } })).toThrow(/IPA american/i);
  });

  it('retries malformed JSON exactly once and then returns validated data', async () => {
    gemini.generateContent.mockResolvedValueOnce({ text: '{broken' }).mockResolvedValueOnce({ text: JSON.stringify(analysis) });
    await expect(analyzeVocabularyWithAI({ term: 'look forward to', level: 'B1', dialect: 'american' }, { apiKey: 'test-key' })).resolves.toEqual(analysis);
    expect(gemini.generateContent).toHaveBeenCalledTimes(2);
  });

  it('does not retry credentials, model, quota, or provider failures and hides provider messages', async () => {
    for (const [status, expected] of [[401, /không chấp nhận API key/i], [403, /từ chối yêu cầu/i], [404, /model/i], [429, /hết quota/i], [503, /lỗi dịch vụ/i]] as const) {
      gemini.generateContent.mockClear();
      gemini.generateContent.mockRejectedValueOnce(new gemini.FakeApiError(status, 'secret-like provider body'));
      await expect(analyzeVocabularyWithAI({ term: 'break the ice', level: 'A2', dialect: 'american' }, { apiKey: 'test-key' })).rejects.toThrow(expected);
      expect(gemini.generateContent).toHaveBeenCalledTimes(1);
    }
  });

  it('reports missing key and times out a stalled Gemini call', async () => {
    await expect(analyzeVocabularyWithAI({ term: 'word', level: 'A1', dialect: 'american' }, { apiKey: '' })).rejects.toThrow(/chưa cấu hình Gemini API key/i);
    gemini.generateContent.mockImplementationOnce(({ config }: { config: { abortSignal: AbortSignal } }) => new Promise((_resolve, reject) => {
      config.abortSignal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    }));
    await expect(analyzeVocabularyWithAI({ term: 'word', level: 'A1', dialect: 'american' }, { apiKey: 'test-key', timeoutMs: 5 })).rejects.toThrow(/quá thời gian chờ/i);
  });
});
