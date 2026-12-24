import type { VocabularyLookupResult } from './types';
import type { VocabularyType } from '../../types/domain';
import { normalizeSearchText } from '../../utils/search';

function typeFor(result: VocabularyLookupResult): VocabularyType {
  if (result.type) return result.type;
  const words = normalizeSearchText(result.term).split(' ');
  const pos = result.partOfSpeech?.toLowerCase() ?? '';
  const commonVerbLeads = new Set([
    'break', 'bring', 'call', 'come', 'deal', 'find', 'follow', 'get', 'give', 'go', 'keep', 'look', 'make', 'pick', 'put', 'run', 'set', 'take', 'turn', 'work',
  ]);
  const commonParticles = new Set(['about', 'across', 'after', 'around', 'away', 'back', 'by', 'down', 'for', 'in', 'into', 'off', 'on', 'out', 'over', 'through', 'to', 'up', 'with']);
  if (words.length > 1 && commonVerbLeads.has(words[0]!) && commonParticles.has(words[1]!)) {
    return 'phrasal-verb';
  }
  if (['noun', 'verb', 'adjective', 'adverb', 'pronoun', 'preposition'].includes(pos)) {
    return pos as VocabularyType;
  }
  if (words.length === 1) return 'word';
  return words.length === 2 ? 'collocation' : 'expression';
}

export function inferVocabularyType(result: VocabularyLookupResult): VocabularyType {
  return typeFor(result);
}

export function extractUsagePatterns(term: string, examples: string[]): string[] {
  const target = normalizeSearchText(term);
  return Array.from(
    new Set(
      examples.flatMap((example) => {
        const words = normalizeSearchText(example).split(' ');
        const needle = target.split(' ');
        const index = words.findIndex((_word, start) =>
          needle.every((word, offset) => words[start + offset] === word),
        );
        if (index < 0) return [];
        return [words.slice(Math.max(0, index - 1), Math.min(words.length, index + needle.length + 1)).join(' ')];
      }),
    ),
  )
    .filter((pattern) => pattern !== target)
    .slice(0, 8);
}
