import type { EvaluationResult, VocabularyPracticeItem } from '../../types/domain';
import { evaluateAnswer } from '../answer-evaluator';
import { normalizeSearchText } from '../../utils/search';
import { synonymDictionary } from '../../data/vocabulary/synonym-dictionary';
import { normalizeForEvaluation } from '../sentence-normalizer';
import { tokenSimilarity } from '../similarity';
import { translateForEvaluation } from '../../services/translation-service';

export type VocabularyEvaluationStatus =
  'correct-target' | 'acceptable-meaning' | 'almost' | 'incorrect' | 'manual-review';
export interface VocabularyEvaluation {
  status: VocabularyEvaluationStatus;
  targetUsed: boolean;
  result: EvaluationResult;
  targetExpressions: string[];
}

export function usesTargetExpression(answer: string, targets: string[]): boolean {
  const normalized = ` ${normalizeSearchText(answer)} `;
  return targets.some((target) => normalized.includes(` ${normalizeSearchText(target)} `));
}

function synonymEquivalent(answer: string, item: VocabularyPracticeItem): string | undefined {
  if (item.requiresExactTargetVocabulary) return undefined;
  const normalizedTargets = item.targetExpressions.map(normalizeForEvaluation);
  const answerNormalized = normalizeForEvaluation(answer);
  for (const entry of synonymDictionary) {
    if (!normalizedTargets.some((target) => target === normalizeForEvaluation(entry.word) || target.includes(normalizeForEvaluation(entry.word)))) continue;
    if (entry.antonyms?.some((opposite) => ` ${answerNormalized} `.includes(` ${normalizeForEvaluation(opposite)} `))) continue;
    for (const synonym of entry.synonyms) {
      const normalizedSynonym = normalizeForEvaluation(synonym);
      const replaced = ` ${answerNormalized} `.replace(` ${normalizedSynonym} `, ` ${entry.word} `).trim();
      if (replaced !== answerNormalized) return replaced;
    }
  }
  return undefined;
}

function containsTargetAntonym(answer: string, item: VocabularyPracticeItem): boolean {
  const targets = item.targetExpressions.map(normalizeForEvaluation);
  const normalizedAnswer = ` ${normalizeForEvaluation(answer)} `;
  return synonymDictionary.some((entry) =>
    targets.some((target) => target === normalizeForEvaluation(entry.word) || target.includes(normalizeForEvaluation(entry.word))) &&
    entry.antonyms?.some((opposite) => normalizedAnswer.includes(` ${normalizeForEvaluation(opposite)} `)),
  );
}

export function evaluateVocabularyAnswer(
  answer: string,
  item: VocabularyPracticeItem,
  attempt = 1,
  showAnswer = false,
): VocabularyEvaluation {
  const normalizedAnswer = normalizeForEvaluation(answer);
  const normalizedAccepted = [item.canonicalAnswer, ...(item.acceptedAnswers ?? []), ...(item.acceptedAnswerDetails ?? []).map((accepted) => accepted.text)]
    .filter((candidate) => candidate.trim())
    .map(normalizeForEvaluation);
  const exactOrAccepted = normalizedAccepted.includes(normalizedAnswer);
  const contradictory = !exactOrAccepted && containsTargetAntonym(answer, item);
  const synonymAnswer = exactOrAccepted ? undefined : synonymEquivalent(answer, item);
  const result = evaluateAnswer(
    synonymAnswer ?? answer,
    {
      id: item.id,
      speaker: 'A',
      vietnamese: item.vietnamese,
      canonicalAnswer: item.canonicalAnswer,
      acceptedAnswers: item.acceptedAnswers,
      naturalAlternatives: item.naturalAlternatives,
      requiredKeywords: [],
      grammarPoints: item.grammarFocus,
      vocabulary: [],
      commonMistakes: item.commonMistakes ?? [],
      explanation: item.explanation,
      hint: item.hint,
      semanticConstraints: item.semanticConstraints,
      difficulty: item.level,
    },
    { attempt, showAnswer },
  );
  if (contradictory) {
    result.status = 'incorrect';
    result.score = Math.min(result.score, 25);
    result.matchedAnswer = undefined;
    result.explanation = ['Câu dùng từ trái nghĩa với ý nghĩa mục tiêu của bài.'];
  }
  const targetUsed = usesTargetExpression(answer, item.targetExpressions);
  const forcedExactMissing = item.requiresExactTargetVocabulary === true && !targetUsed;
  if (synonymAnswer && (result.status === 'correct' || result.status === 'acceptable')) {
    result.matchedBy = 'semantic';
    result.matchedAnswer = result.matchedAnswer ?? item.canonicalAnswer;
    result.explanation = ['Câu được chấp nhận vì cách dùng từ đồng nghĩa phù hợp với từ vựng và ngữ cảnh của bài.'];
  }
  const successful = !forcedExactMissing && (result.status === 'correct' || result.status === 'acceptable');
  if (forcedExactMissing) {
    result.status = 'incorrect';
    result.score = Math.min(result.score, 70);
    result.matchedAnswer = undefined;
    result.explanation = [`Bài này yêu cầu dùng đúng từ/cụm từ: ${item.targetExpressions.join(', ')}.`];
  }
  return {
    status: successful
      ? targetUsed
        ? 'correct-target'
        : 'acceptable-meaning'
      : result.status === 'almost-correct'
        ? 'almost'
        : 'incorrect',
    targetUsed,
    result,
    targetExpressions: item.targetExpressions,
  };
}

/** Translation can only flag a near match for human review; it can never grant correctness. */
export async function evaluateVocabularyAnswerWithTranslation(
  answer: string,
  item: VocabularyPracticeItem,
  attempt = 1,
  translator: typeof translateForEvaluation = translateForEvaluation,
): Promise<VocabularyEvaluation> {
  const local = evaluateVocabularyAnswer(answer, item, attempt, false);
  if (local.status !== 'incorrect' || !item.translationDirection) return local;
  try {
    const translated = await translator(answer, item.translationDirection);
    const candidates = [item.canonicalAnswer, ...(item.acceptedAnswers ?? [])];
    const best = Math.max(0, ...candidates.map((candidate) => tokenSimilarity(translated, candidate)));
    if (best < 0.72) return local;
    return {
      ...local,
      status: 'manual-review',
      result: {
        ...local.result,
        explanation: ['Bản dịch có vẻ gần với một đáp án đã lưu, nhưng bản dịch tự động không đủ để chấm đúng. Hãy so sánh với đáp án mẫu hoặc thử viết lại.'],
        revealCanonical: true,
      },
    };
  } catch {
    return local;
  }
}
