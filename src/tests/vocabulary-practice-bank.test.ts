import { describe, expect, it } from 'vitest';
import {
  activeVocabularyPracticeItems,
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
        { id: 'example-1', english: 'I secretly have feelings for her.', vietnamese: 'Tôi thầm yêu cô ấy.' },
        { id: 'example-2', english: 'This sentence is incomplete.', vietnamese: '' },
      ],
      tags: ['Custom'], sourceTopicIds: [], custom: true,
    };
    const practice = vocabularyExamplesAsPractice(entry);
    expect(practice).toHaveLength(1);
    expect(practice[0]).toMatchObject({
      vocabularyId: entry.id,
      canonicalAnswer: entry.examples[0]?.english,
      vietnamese: entry.examples[0]?.vietnamese,
      targetExpressions: [entry.term],
    });
    expect(activeVocabularyPracticeItems(mergeVocabularyPracticeBank([], practice, []))).toHaveLength(1);
  });
});
