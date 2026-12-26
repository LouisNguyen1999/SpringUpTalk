import type { VocabularyEntry, VocabularyPracticeItem } from '../../types/domain';
import { normalizeSearchText } from '../../utils/search';

export interface PracticeBankRow {
  item: VocabularyPracticeItem;
  disabled: boolean;
  local: boolean;
}

/** Resolve the sentence alternatives attached to this exact practice item, excluding its reference. */
export function acceptedSentenceAlternatives(item: VocabularyPracticeItem): string[] {
  const reference = normalizeSearchText(item.canonicalAnswer);
  const seen = new Set<string>();
  const answers = [...(item.acceptedAnswers ?? []), ...(item.acceptedAnswerDetails ?? []).map((answer) => answer.text)];
  return answers.flatMap((answer) => {
    const text = answer.trim();
    const key = normalizeSearchText(text);
    if (!text || !key || key === reference || seen.has(key)) return [];
    seen.add(key);
    return [text];
  });
}

export function vocabularyExamplesAsPractice(entry: VocabularyEntry): VocabularyPracticeItem[] {
  if (!entry.custom) return [];
  return entry.examples
    .filter((example) => example.english.trim() && example.vietnamese.trim())
    .map((example) => {
      const canonicalAnswer = example.english.trim();
      const temporaryItem: VocabularyPracticeItem = {
        id: `example-practice:${entry.id}:${example.id}`,
        vocabularyId: entry.id,
        vietnamese: example.vietnamese.trim(),
        canonicalAnswer,
        acceptedAnswers: (example.acceptedAnswers ?? []).map((answer) => answer.text),
        acceptedAnswerDetails: example.acceptedAnswers,
        naturalAlternatives: [],
        targetExpressions: [],
        grammarFocus: [],
        level: entry.cefr ?? 'B1',
      };
      return {
        ...temporaryItem,
        senseId: entry.meanings[0]?.id,
        acceptedAnswers: [canonicalAnswer, ...acceptedSentenceAlternatives(temporaryItem)],
        translationDirection: 'vi-en',
        targetExpressions: [entry.term, ...entry.collocations],
        context: example.context,
        custom: true,
        generated: false,
        sourceReferences: example.sourceReferences,
        explanation: 'Practice prompt derived from a saved vocabulary example.',
      };
    });
}

export function mergeVocabularyPracticeBank(
  staticItems: VocabularyPracticeItem[],
  localItems: VocabularyPracticeItem[],
  disabledIds: string[],
): PracticeBankRow[] {
  const localById = new Map(localItems.map((item) => [item.id, item]));
  const merged = [
    ...staticItems.map((item) => localById.get(item.id) ?? item),
    ...localItems.filter((item) => !staticItems.some((staticItem) => staticItem.id === item.id)),
  ];
  const unique = merged.filter(
    (item, index, all) =>
      all.findIndex(
        (candidate) =>
          normalizeSearchText(candidate.canonicalAnswer) ===
          normalizeSearchText(item.canonicalAnswer),
      ) === index,
  );
  const disabled = new Set(disabledIds);
  return unique.map((item) => ({
    item,
    disabled: disabled.has(item.id),
    local: localById.has(item.id),
  }));
}

export function activeVocabularyPracticeItems(rows: PracticeBankRow[]): VocabularyPracticeItem[] {
  return rows.filter((row) => !row.disabled).map((row) => row.item);
}
