import { describe, expect, it } from 'vitest';
import {
  activeVocabularyPracticeItems,
  acceptedSentenceAlternatives,
  mergeVocabularyPracticeBank,
  vocabularyExamplesAsPractice,
} from '../data/vocabulary/vocabulary-practice-bank';
import type { VocabularyPracticeItem } from '../types/domain';

function item(id: string, canonicalAnswer: string): VocabularyPracticeItem {
  return {
    id,
    vocabularyId: 'vocab:deadline',
    vietnamese: 'Hạn chót là ngày mai.',
    canonicalAnswer,
    acceptedAnswers: [canonicalAnswer],
    naturalAlternatives: [],
    targetExpressions: ['deadline'],
    grammarFocus: [],
    level: 'A2',
  };
}

describe('editable vocabulary practice bank', () => {
  it('uses a local edit as an override without duplicating the static item', () => {
    const original = item('practice-1', 'The deadline is tomorrow.');
    const edited = { ...original, vietnamese: 'Ngày mai là hạn chót.', custom: true, edited: true };
    const rows = mergeVocabularyPracticeBank([original], [edited], []);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ item: edited, local: true, disabled: false });
  });

  it('deduplicates canonical answers and excludes disabled items from active practice', () => {
    const first = item('practice-1', 'The deadline is tomorrow.');
    const duplicate = item('generated-2', 'The deadline is tomorrow!');
    const second = item('generated-3', 'We must meet the deadline.');
    const rows = mergeVocabularyPracticeBank([first], [duplicate, second], ['generated-3']);
    expect(rows).toHaveLength(2);
    expect(activeVocabularyPracticeItems(rows)).toEqual([first]);
  });

  it('turns complete saved custom examples into playable practice items', () => {
    const entry = {
      id: 'custom:secretly-have-feelings-for-someone',
      term: 'secretly have feelings for someone',
      normalizedTerm: 'secretly have feelings for someone',
      type: 'expression' as const,
      meanings: [{ id: 'sense-1', meaning: 'thầm yêu một người nào đó' }],
      collocations: [], phrases: [], wordFamily: [], synonyms: [], antonyms: [],
      examples: [
        {
          id: 'example-1', english: 'I secretly have feelings for her.', vietnamese: 'Tôi thầm yêu cô ấy.',
          acceptedAnswers: [
            { text: 'I secretly have feelings for her.', source: 'reference' as const },
            { text: 'I have hidden feelings for her.', source: 'ai_generated' as const, meaning: 'Equivalent sentence.' },
          ],
        },
        {
          id: 'example-2', english: 'He secretly has feelings for someone.', vietnamese: 'Anh ấy thầm yêu ai đó.',
          acceptedAnswers: [
            { text: 'He secretly has feelings for someone.', source: 'reference' as const },
            { text: 'He has a secret crush on someone.', source: 'ai_generated' as const },
          ],
        },
        { id: 'example-3', english: 'This sentence is incomplete.', vietnamese: '' },
      ],
      tags: ['Custom'], sourceTopicIds: [], custom: true,
    };
    const practice = vocabularyExamplesAsPractice(entry);
    expect(practice).toHaveLength(2);
    expect(practice[0]).toMatchObject({
      vocabularyId: entry.id,
      canonicalAnswer: entry.examples[0]?.english,
      vietnamese: entry.examples[0]?.vietnamese,
      targetExpressions: [entry.term],
    });
    expect(activeVocabularyPracticeItems(mergeVocabularyPracticeBank([], practice, []))).toHaveLength(2);
    expect(practice[0]?.acceptedAnswers).toEqual([
      'I secretly have feelings for her.',
      'I have hidden feelings for her.',
    ]);
    expect(practice[1]?.acceptedAnswers).toEqual([
      'He secretly has feelings for someone.',
      'He has a secret crush on someone.',
    ]);
    expect(acceptedSentenceAlternatives(practice[0]!)).toEqual(['I have hidden feelings for her.']);
    expect(acceptedSentenceAlternatives(practice[1]!)).toEqual(['He has a secret crush on someone.']);
  });

  it('filters empty, duplicate and reference answers while keeping legacy items safe', () => {
    const legacy = item('legacy', 'Reference sentence.');
    expect(acceptedSentenceAlternatives(legacy)).toEqual([]);
    expect(acceptedSentenceAlternatives({
      ...legacy,
      acceptedAnswers: [' ', 'Reference sentence!', 'A valid alternative.', 'A valid alternative!'],
    })).toEqual(['A valid alternative.']);
  });
});
