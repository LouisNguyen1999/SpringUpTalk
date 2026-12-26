import { beforeAll, describe, expect, it } from 'vitest';
import { vocabularyRepository } from '../data/vocabulary/vocabulary-repository';
import {
  evaluateVocabularyAnswer,
  evaluateVocabularyAnswerWithTranslation,
  usesTargetExpression,
} from '../engine/vocabulary-evaluator';
import type { VocabularyPracticeItem } from '../types/domain';

describe('vocabulary evaluator', () => {
  let deadlineItems: VocabularyPracticeItem[];

  beforeAll(async () => {
    deadlineItems = await vocabularyRepository.getPracticeItems('vocab:deadline');
  });

  it('classifies a correct answer that uses the target expression', () => {
    const result = evaluateVocabularyAnswer('We need to meet the deadline by Friday.', deadlineItems[0]!);
    expect(result.status).toBe('correct-target');
    expect(result.targetUsed).toBe(true);
  });

  it('accepts the meaning but does not advance target-expression mastery', () => {
    const result = evaluateVocabularyAnswer('We might finish late.', deadlineItems[1]!);
    expect(result.status).toBe('acceptable-meaning');
    expect(result.result.matchedBy).toBe('accepted');
    expect(result.targetUsed).toBe(false);
  });

  it('rejects a semantic reversal and checks expression boundaries', () => {
    expect(evaluateVocabularyAnswer('We will meet the deadline.', deadlineItems[1]!).status).toBe(
      'incorrect',
    );
    expect(usesTargetExpression('The deadline is approaching.', ['deadline is approaching'])).toBe(
      true,
    );
    expect(usesTargetExpression('This is a deadlineish label.', ['deadline'])).toBe(false);
  });

  it('accepts a context-appropriate target synonym and keeps opposite meanings incorrect', () => {
    const item: VocabularyPracticeItem = {
      id: 'shy-test', vocabularyId: 'shy', vietnamese: 'Tôi thấy ngại khi nói trước đám đông.',
      canonicalAnswer: 'I feel shy when speaking in public.', acceptedAnswers: ['I feel shy when speaking in public.'],
      naturalAlternatives: [], targetExpressions: ['shy'], grammarFocus: [], level: 'A2',
    };
    const synonym = evaluateVocabularyAnswer('I feel self-conscious when speaking in public!', item);
    expect(synonym.status).toBe('acceptable-meaning');
    expect(synonym.result.matchedBy).toBe('semantic');
    expect(evaluateVocabularyAnswer('I feel confident when speaking in public.', item).status).toBe('incorrect');
    expect(evaluateVocabularyAnswer('I do not feel self-conscious when speaking in public.', item).status).toBe('incorrect');
  });

  it('requires an explicitly requested target expression and supports legacy items without answer metadata', () => {
    const item: VocabularyPracticeItem = {
      id: 'target-test', vocabularyId: 'look-forward', vietnamese: 'Tôi mong được gặp bạn.',
      canonicalAnswer: 'I look forward to meeting you.', acceptedAnswers: ['I look forward to meeting you.'],
      naturalAlternatives: [], targetExpressions: ['look forward to'], grammarFocus: [], level: 'B1',
      requiresExactTargetVocabulary: true,
    };
    expect(evaluateVocabularyAnswer("I can't wait to meet you.", item).status).toBe('incorrect');
    expect(evaluateVocabularyAnswer('I look forward to meeting you.', item).status).toBe('correct-target');
    const legacy = { ...item, requiresExactTargetVocabulary: undefined, acceptedAnswerDetails: undefined };
    expect(evaluateVocabularyAnswer('I look forward to meeting you', legacy).status).toBe('correct-target');
  });

  it('uses translation only to flag manual review and falls back to local grading when unavailable', async () => {
    const item: VocabularyPracticeItem = {
      id: 'translate-test', vocabularyId: 'shy', vietnamese: 'Tôi thấy ngại khi nói trước đám đông.',
      canonicalAnswer: 'I feel shy when speaking in public.', acceptedAnswers: ['I feel shy when speaking in public.'],
      naturalAlternatives: [], targetExpressions: ['shy'], grammarFocus: [], level: 'A2', translationDirection: 'vi-en',
    };
    const review = await evaluateVocabularyAnswerWithTranslation('Tôi cảm thấy ngại khi nói trước đám đông.', item, 1, async () => 'I feel shy when speaking in public.');
    expect(review.status).toBe('manual-review');
    const unavailable = await evaluateVocabularyAnswerWithTranslation('nonsense', item, 1, async () => { throw new Error('offline'); });
    expect(unavailable.status).toBe('incorrect');
  });
});
