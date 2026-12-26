export type TranslationDirection = 'vi-en' | 'en-vi';
export type TranslationErrorCode = 'configuration' | 'timeout' | 'quota' | 'authentication' | 'network' | 'provider';

export class TranslationServiceError extends Error {
  constructor(message: string, readonly code: TranslationErrorCode) {
    super(message);
    this.name = 'TranslationServiceError';
  }
}

const cache = new Map<string, string>();

/** Optional Cloud Translation adapter. Its output is advisory and must never grade an answer. */
export async function translateForEvaluation(
  text: string,
  direction: TranslationDirection,
  options: { apiKey?: string; fetcher?: typeof fetch; timeoutMs?: number } = {},
): Promise<string> {
  const apiKey = options.apiKey ?? import.meta.env.VITE_GOOGLE_TRANSLATE_API_KEY;
  if (!apiKey?.trim()) throw new TranslationServiceError('Google Translation chưa được cấu hình.', 'configuration');
  const normalized = text.normalize('NFKC').trim().replace(/\s+/g, ' ');
  const cacheKey = `${direction}:${normalized.toLocaleLowerCase('en')}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 5_000);
  try {
    const [source, target] = direction === 'vi-en' ? ['vi', 'en'] : ['en', 'vi'];
    const response = await (options.fetcher ?? fetch)(`https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ q: normalized, source, target, format: 'text' }),
      signal: controller.signal,
    });
    if (response.status === 401 || response.status === 403) throw new TranslationServiceError('Google Translation không chấp nhận API key hoặc quyền truy cập.', 'authentication');
    if (response.status === 429) throw new TranslationServiceError('Google Translation đã hết quota hoặc giới hạn tần suất.', 'quota');
    if (!response.ok) throw new TranslationServiceError(`Google Translation trả lỗi HTTP ${response.status}.`, 'provider');
    const payload = await response.json() as { data?: { translations?: Array<{ translatedText?: string }> } };
    const translated = payload.data?.translations?.[0]?.translatedText?.trim();
    if (!translated) throw new TranslationServiceError('Google Translation không trả về bản dịch.', 'provider');
    cache.set(cacheKey, translated);
    return translated;
  } catch (error) {
    if (error instanceof TranslationServiceError) throw error;
    if (controller.signal.aborted) throw new TranslationServiceError('Google Translation quá thời gian chờ.', 'timeout');
    throw new TranslationServiceError('Không thể kết nối Google Translation.', 'network');
  } finally {
    clearTimeout(timeout);
  }
}

export function clearTranslationCache(): void { cache.clear(); }
