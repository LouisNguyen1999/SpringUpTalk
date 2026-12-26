import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearTranslationCache, translateForEvaluation, TranslationServiceError } from '../services/translation-service';

function response(status: number, translatedText = 'I feel shy.') {
  return { ok: status >= 200 && status < 300, status, json: async () => ({ data: { translations: [{ translatedText }] } }) } as Response;
}

describe('optional Google Cloud Translation adapter', () => {
  beforeEach(() => clearTranslationCache());

  it('translates Vietnamese to English and caches repeated requests', async () => {
    const fetcher = vi.fn().mockResolvedValue(response(200, 'I feel shy.'));
    await expect(translateForEvaluation('Tôi thấy ngại.', 'vi-en', { apiKey: 'key', fetcher })).resolves.toBe('I feel shy.');
    await translateForEvaluation('Tôi thấy ngại.', 'vi-en', { apiKey: 'key', fetcher });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({ source: 'vi', target: 'en' });
  });

  it('supports English to Vietnamese', async () => {
    const fetcher = vi.fn().mockResolvedValue(response(200, 'Tôi thấy ngại.'));
    await translateForEvaluation('I feel shy.', 'en-vi', { apiKey: 'key', fetcher });
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({ source: 'en', target: 'vi' });
  });

  it('reports missing key, quota, authentication, network and timeout errors', async () => {
    await expect(translateForEvaluation('text', 'vi-en', { apiKey: '' })).rejects.toMatchObject({ code: 'configuration' });
    await expect(translateForEvaluation('text', 'vi-en', { apiKey: 'key', fetcher: vi.fn().mockResolvedValue(response(429)) })).rejects.toMatchObject({ code: 'quota' });
    await expect(translateForEvaluation('text', 'vi-en', { apiKey: 'key', fetcher: vi.fn().mockResolvedValue(response(403)) })).rejects.toMatchObject({ code: 'authentication' });
    await expect(translateForEvaluation('text', 'vi-en', { apiKey: 'key', fetcher: vi.fn().mockRejectedValue(new Error('offline')) })).rejects.toMatchObject({ code: 'network' });
    const stalled: typeof fetch = (_input, init) => new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('abort', 'AbortError'))));
    await expect(translateForEvaluation('text', 'vi-en', { apiKey: 'key', fetcher: stalled, timeoutMs: 1 })).rejects.toBeInstanceOf(TranslationServiceError);
  });
});
