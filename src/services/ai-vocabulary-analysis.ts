import { ApiError, GoogleGenAI } from '@google/genai';
import type { AcceptedAnswer, VocabularyType } from '../types/domain';
import type { VocabularyLevelChoice } from './vocabulary-lookup';
import { normalizeForEvaluation } from '../engine/sentence-normalizer';

export type PronunciationDialect = 'american' | 'british';

export interface AIVocabularyAnalysis {
  vietnameseMeaning: string;
  type: 'word' | 'phrase' | 'idiom' | 'phrasal verb' | 'expression';
  partOfSpeech: string;
  definition: string;
  ipa: { american?: string; british?: string };
  grammaticalExplanation: string;
  usageNote: string;
  examples: Array<{ english: string; vietnamese: string; context: string; acceptedAnswers: AcceptedAnswer[] }>;
}

export interface AIVocabularyAnalysisRequest {
  term: string;
  level: VocabularyLevelChoice;
  dialect: PronunciationDialect;
}

export class AIVocabularyAnalysisError extends Error {
  constructor(message: string, public readonly code: 'configuration' | 'network' | 'invalid-response' | 'invalid-key' | 'unsupported-model' | 'rate-limited' | 'provider-error' | 'timeout') {
    super(message);
    this.name = 'AIVocabularyAnalysisError';
  }
}

export const AI_VOCABULARY_ANALYSIS_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['vietnameseMeaning', 'type', 'partOfSpeech', 'definition', 'ipa', 'grammaticalExplanation', 'usageNote', 'examples'],
  properties: {
    vietnameseMeaning: { type: 'string' },
    type: { enum: ['word', 'phrase', 'idiom', 'phrasal verb', 'expression'] },
    partOfSpeech: { type: 'string' },
    definition: { type: 'string' },
    ipa: { type: 'object', additionalProperties: false, properties: { american: { type: 'string' }, british: { type: 'string' } } },
    grammaticalExplanation: { type: 'string' },
    usageNote: { type: 'string' },
    examples: { type: 'array', minItems: 5, maxItems: 5, items: { type: 'object', additionalProperties: false, required: ['english', 'vietnamese', 'context', 'acceptedAnswers'], properties: { english: { type: 'string' }, vietnamese: { type: 'string' }, context: { type: 'string' }, acceptedAnswers: { type: 'array', minItems: 3, maxItems: 8, items: { type: 'object', additionalProperties: false, required: ['text', 'meaning', 'source'], properties: { text: { type: 'string' }, meaning: { type: 'string' }, source: { enum: ['reference', 'ai_generated'] } } } } } } },
  },
} as const;

const REQUIRED_TEXT_FIELDS = ['vietnameseMeaning', 'partOfSpeech', 'definition', 'grammaticalExplanation', 'usageNote'] as const;
const TYPES = new Set<AIVocabularyAnalysis['type']>(['word', 'phrase', 'idiom', 'phrasal verb', 'expression']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Parse real JSON with the platform parser and validate its shape; never scrape JSON with regex. */
export function validateAIVocabularyAnalysis(value: unknown): AIVocabularyAnalysis {
  if (!isRecord(value)) throw new Error('Kết quả AI không phải object JSON.');
  for (const field of REQUIRED_TEXT_FIELDS) {
    if (typeof value[field] !== 'string' || !value[field].trim()) throw new Error(`Thiếu trường ${field}.`);
  }
  if (typeof value.type !== 'string' || !TYPES.has(value.type as AIVocabularyAnalysis['type'])) throw new Error('Loại từ AI trả về không hợp lệ.');
  if (!isRecord(value.ipa)) throw new Error('Trường IPA không hợp lệ.');
  for (const dialect of ['american', 'british'] as const) {
    const pronunciation = value.ipa[dialect];
    if (pronunciation !== undefined && (typeof pronunciation !== 'string' || Array.from(pronunciation).some((character) => character.charCodeAt(0) < 32))) {
      throw new Error(`IPA ${dialect} không hợp lệ.`);
    }
  }
  if (!Array.isArray(value.examples) || value.examples.length !== 5) throw new Error('AI cần trả đúng năm ví dụ.');
  const examples = value.examples.map((example) => {
    if (!isRecord(example) || ['english', 'vietnamese', 'context'].some((field) => typeof example[field] !== 'string' || !String(example[field]).trim())) {
      throw new Error('Mỗi ví dụ cần có câu tiếng Anh, bản dịch và ngữ cảnh.');
    }
    const reference = String(example.english).trim();
    const alternatives: AcceptedAnswer[] = [{ text: reference, meaning: 'Reference answer.', source: 'reference' }];
    const seen = new Set([normalizeForEvaluation(reference)]);
    if (Array.isArray(example.acceptedAnswers)) for (const candidate of example.acceptedAnswers) {
      if (!isRecord(candidate) || typeof candidate.text !== 'string' || typeof candidate.meaning !== 'string' || !['reference', 'ai_generated'].includes(String(candidate.source))) continue;
      const text = candidate.text.trim();
      const normalizedText = normalizeForEvaluation(text);
      if (!text || text.length > 300 || !normalizedText || seen.has(normalizedText)) continue;
      seen.add(normalizedText);
      alternatives.push({ text, normalizedText, meaning: candidate.meaning.slice(0, 300), source: 'ai_generated' });
    }
    return { english: reference, vietnamese: example.vietnamese as string, context: example.context as string, acceptedAnswers: alternatives };
  });
  return {
    vietnameseMeaning: value.vietnameseMeaning as string,
    type: value.type as AIVocabularyAnalysis['type'],
    partOfSpeech: value.partOfSpeech as string,
    definition: value.definition as string,
    ipa: value.ipa as AIVocabularyAnalysis['ipa'],
    grammaticalExplanation: value.grammaticalExplanation as string,
    usageNote: value.usageNote as string,
    examples,
  };
}

export function mapAIType(type: AIVocabularyAnalysis['type']): VocabularyType {
  return type === 'phrasal verb' ? 'phrasal-verb' : type;
}

export async function analyzeVocabularyWithAI(
  request: AIVocabularyAnalysisRequest,
  options: { apiKey?: string; model?: string; provider?: string; timeoutMs?: number; client?: GoogleGenAI } = {},
): Promise<AIVocabularyAnalysis> {
  const apiKey = options.apiKey ?? import.meta.env.VITE_GEMINI_API_KEY;
  if (!apiKey?.trim()) throw new AIVocabularyAnalysisError('Chưa cấu hình Gemini API key. Hãy thêm VITE_GEMINI_API_KEY vào .env.local rồi khởi động lại Vite.', 'configuration');
  const provider = options.provider ?? import.meta.env.VITE_AI_PROVIDER ?? 'gemini';
  if (provider !== 'gemini') throw new AIVocabularyAnalysisError('AI provider hiện chỉ hỗ trợ Gemini. Đặt VITE_AI_PROVIDER=gemini.', 'configuration');
  const model = options.model ?? import.meta.env.VITE_GEMINI_MODEL ?? 'gemini-3.5-flash-lite';
  const timeoutMs = options.timeoutMs ?? 25_000;
  const prompt = [
    `Hãy phân tích từ/cụm từ tiếng Anh sau: "${request.term}"`,
    `Trình độ người học: ${request.level}`,
    `Giọng tiếng Anh: ${request.dialect === 'american' ? 'American English' : 'British English'}`,
    'Hãy trình bày đầy đủ theo đúng schema JSON được gửi và chỉ trả JSON, không thêm Markdown hay lời dẫn.',
    '1. vietnameseMeaning: nghĩa tiếng Việt ngắn gọn, sát nghĩa và đúng ngữ cảnh; phân biệt các nghĩa nếu cần.',
    '2. type: chỉ word, phrase, idiom, phrasal verb hoặc expression.',
    '3. partOfSpeech: loại từ hoặc cấu trúc phù hợp.',
    '4. definition: giải thích tiếng Anh rõ ràng, kiểu từ điển, dễ hiểu với người học; giải thích nghĩa bóng khi cần.',
    '5. ipa: IPA chuẩn theo giọng đã chọn; có thể cung cấp cả american và british nếu chắc chắn. Không đoán IPA; để trường giọng không chắc là chuỗi rỗng.',
    '6. grammaticalExplanation: giải thích bằng tiếng Việt cấu trúc, mẫu động từ, giới từ, cách chia, giới hạn và lỗi người học thường mắc.',
    '7. usageNote: viết tiếng Việt về sắc thái, mức độ trang trọng, tình huống dùng, đồng nghĩa, trái nghĩa và cụm dễ nhầm.',
    '8. examples: tạo đúng năm ví dụ tự nhiên, đúng ngữ pháp. Mỗi ví dụ gồm english, vietnamese, context và acceptedAnswers. acceptedAnswers luôn chứa câu english làm source=reference, cùng 3–7 cách trả lời tiếng Anh khác tự nhiên, đúng nghĩa/ngữ cảnh/trình độ, meaning ngắn và source=ai_generated. Không tạo câu chỉ liên quan chủ đề, sai ngữ pháp, sai/ngược nghĩa hoặc trùng nhau. Nếu câu yêu cầu dùng chính xác từ/cụm từ thì mọi đáp án phải giữ nguyên từ/cụm từ hoặc biến thể ngữ pháp hợp lệ; nếu là dịch nghĩa thì có thể dùng cách diễn đạt tương đương.',
    'Giữ nguyên nghĩa thực tế, không làm sai nghĩa để đơn giản hóa. Điều chỉnh độ khó của định nghĩa, giải thích và ví dụ theo CEFR. Hỗ trợ cả từ, cụm từ, idiom, phrasal verb và câu tiếng Anh hoàn chỉnh.',
  ].join('\n');
  let lastValidationError = '';
  const client = options.client ?? new GoogleGenAI({ apiKey });
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await client.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseJsonSchema: AI_VOCABULARY_ANALYSIS_SCHEMA,
          maxOutputTokens: 1800,
          temperature: 0.25,
          abortSignal: controller.signal,
        },
      });
      let payload: unknown;
      try { payload = JSON.parse(response.text ?? ''); }
      catch { lastValidationError = 'Phản hồi không phải JSON hợp lệ.'; continue; }
      if (isRecord(payload) && 'analysis' in payload) payload = payload.analysis;
      try { return validateAIVocabularyAnalysis(payload); }
      catch (error) { lastValidationError = error instanceof Error ? error.message : 'Schema không hợp lệ.'; }
    } catch (error) {
      if (error instanceof AIVocabularyAnalysisError) throw error;
      if (controller.signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) throw new AIVocabularyAnalysisError('Gemini phản hồi quá thời gian chờ. Hãy thử lại.', 'timeout');
      if (error instanceof ApiError) {
        if (error.status === 401) throw new AIVocabularyAnalysisError('Gemini không chấp nhận API key. Hãy kiểm tra hoặc tạo lại key trong Google AI Studio.', 'invalid-key');
        if (error.status === 403) throw new AIVocabularyAnalysisError('Gemini từ chối yêu cầu. Kiểm tra quyền API key, project và quyền truy cập model trong AI Studio.', 'invalid-key');
        if (error.status === 404) throw new AIVocabularyAnalysisError(`Không tìm thấy hoặc không được phép dùng model “${model}”. Hãy chọn model có trong project của bạn.`, 'unsupported-model');
        if (error.status === 429) throw new AIVocabularyAnalysisError('Gemini đã giới hạn hoặc hết quota hiện tại. Hãy kiểm tra Rate limits/Usage trong Google AI Studio rồi thử lại sau.', 'rate-limited');
        if (error.status >= 500) throw new AIVocabularyAnalysisError('Gemini đang gặp lỗi dịch vụ. Hãy thử lại sau.', 'provider-error');
        throw new AIVocabularyAnalysisError(`Gemini từ chối yêu cầu (HTTP ${error.status}). Hãy kiểm tra model và cấu hình.`, 'provider-error');
      }
      throw new AIVocabularyAnalysisError('Không thể kết nối Gemini. Hãy kiểm tra mạng rồi thử lại.', 'network');
    } finally {
      clearTimeout(timeout);
    }
  }
  throw new AIVocabularyAnalysisError(`AI trả dữ liệu không hợp lệ sau hai lần thử: ${lastValidationError}`, 'invalid-response');
}
