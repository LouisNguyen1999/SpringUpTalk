import { beforeEach, describe, expect, it } from 'vitest';
import { LONG_FORM_TARGETS, loadLongFormLesson, longFormTopics } from '../data/long-form/catalog';
import { compareLongFormSpeech, compareLongFormWriting, isLongFormTopicCompleted, nextLongFormSegmentIndex, LONG_FORM_RETRY_LIMIT } from '../engine/long-form/progression';
import { countVietnameseWords, validateLongFormCurriculum } from '../engine/long-form/validation';
import { CURRENT_PROGRESS_VERSION, defaultProgress, migrateProgress, useProgressStore } from '../store/progress-store';

const lessons = await Promise.all(longFormTopics.map((topic) => loadLongFormLesson(topic.id)));
const availableLessons = lessons.filter((lesson) => lesson !== undefined);

describe('long-form curriculum batches', () => {
  it('declares the requested 30/30/100 targets and reports the published first batch honestly', () => {
    expect(LONG_FORM_TARGETS).toEqual({ it: 30, 'daily-life': 30, 'stories-society': 100 });
    expect(longFormTopics).toHaveLength(6);
    expect(availableLessons).toHaveLength(6);
    expect(longFormTopics.map((topic) => topic.title)).toEqual([
      'Presenting Your Software Engineering Experience',
      'A Typical Weekday and the Choices Behind It',
      'An Unexpected Rainstorm and a Helpful Stranger',
      'Explaining a Java Concurrency Design Choice',
      'Building Morning and Evening Routines That Last',
      'Resolving a Misunderstanding with a Neighbor',
    ]);
  });

  it('validates Vietnamese length, bilingual alignment, segment ordering, and IDs for every published lesson', () => {
    expect(validateLongFormCurriculum(longFormTopics, availableLessons)).toEqual([]);
    for (const lesson of availableLessons) {
      expect(countVietnameseWords(lesson.segments.map((segment) => segment.vietnamese).join(' '))).toBeGreaterThanOrEqual(500);
      expect(countVietnameseWords(lesson.segments.map((segment) => segment.vietnamese).join(' '))).toBeLessThanOrEqual(1000);
      expect(lesson.segments.map((segment) => segment.order)).toEqual(lesson.segments.map((_, index) => index + 1));
      expect(lesson.segments.every((segment) => segment.vietnamese.trim() && segment.english.trim())).toBe(true);
    }
  });

  it('fails strict completeness and content-length checks instead of claiming the target is done', () => {
    expect(validateLongFormCurriculum(longFormTopics, availableLessons, true).some((error) => error.includes('Expected 160'))).toBe(true);
    const shortened = { ...availableLessons[0]!, segments: [{ ...availableLessons[0]!.segments[0]!, vietnamese: 'Quá ngắn.', english: 'Too short.' }] };
    expect(validateLongFormCurriculum(longFormTopics, [shortened, ...availableLessons.slice(1)]).some((error) => error.includes('outside 500–1,000'))).toBe(true);
  });

  it('uses the existing normalized writing and guarded transcript evaluators', () => {
    const segment = availableLessons[0]!.segments[0]!;
    expect(compareLongFormWriting(segment, `  ${segment.english.toLowerCase()}  `).passed).toBe(true);
    expect(compareLongFormWriting(segment, 'A completely unrelated sentence.').passed).toBe(false);
    expect(compareLongFormSpeech(segment, segment.english)).toMatchObject({ passed: true, similarity: 1, coverage: 1 });
    expect(compareLongFormSpeech(segment, '').passed).toBe(false);
    expect(LONG_FORM_RETRY_LIMIT).toBe(3);
  });
});

describe('long-form persisted progression', () => {
  beforeEach(() => {
    localStorage.clear();
    useProgressStore.setState(defaultProgress);
  });

  it('shares attempts across modes, reveals after three failures, and preserves historical runs on replay', () => {
    const topic = longFormTopics[0]!;
    const nextTopic = longFormTopics.find((item) => item.category === topic.category && item.id !== topic.id)!;
    const lesson = availableLessons[0]!;
    const first = lesson.segments[0]!;
    useProgressStore.getState().startLongFormTopic(topic.id);
    useProgressStore.getState().startLongFormTopic(nextTopic.id);
    expect(useProgressStore.getState().longFormProgress[nextTopic.id]).toBeUndefined();
    const failure = { passed: false, similarity: 0.1, coverage: 0.1, feedback: 'Try again.', corrections: [] };
    for (const [index, mode] of (['writing', 'speaking', 'writing'] as const).entries()) {
      useProgressStore.getState().recordLongFormAttempt(topic.id, first.id, 0, lesson.segments.length, mode, failure);
      const saved = useProgressStore.getState().longFormProgress[topic.id]!.runs[0]!.segments[first.id]!;
      expect(saved.attemptCount).toBe(index + 1);
      expect(saved.revealedAfterLimit).toBe(index === 2);
    }
    for (const segment of lesson.segments.slice(1)) {
      useProgressStore.getState().recordLongFormAttempt(topic.id, segment.id, segment.order - 1, lesson.segments.length, 'writing', {
        passed: true, similarity: 1, coverage: 1, feedback: 'Matched.', corrections: [],
      });
    }
    const finished = useProgressStore.getState().longFormProgress;
    expect(nextLongFormSegmentIndex(lesson.segments, finished[topic.id])).toBe(-1);
    expect(isLongFormTopicCompleted(topic, finished, lesson.segments.length)).toBe(true);
    expect(finished[topic.id]!.runs).toHaveLength(1);
    useProgressStore.getState().startLongFormTopic(nextTopic.id);
    expect(useProgressStore.getState().longFormProgress[nextTopic.id]!.runs).toHaveLength(1);

    const stored = JSON.parse(localStorage.getItem('lingotalk-progress') ?? '{}') as { state?: { longFormProgress?: typeof finished } };
    expect(stored.state?.longFormProgress?.[topic.id]?.runs[0]?.segments[first.id]?.revealedAfterLimit).toBe(true);
    useProgressStore.getState().replayLongFormTopic(topic.id);
    expect(useProgressStore.getState().longFormProgress[topic.id]!.runs).toHaveLength(2);
    expect(useProgressStore.getState().longFormProgress[topic.id]!.runs[0]!.completedAt).toBeDefined();
  });

  it('adds V15 long-form progress without discarding IT conversation progress', () => {
    const legacy = { ...defaultProgress, version: 14, xp: 42, itEnglishProgress: { kept: { sentences: {} } }, longFormProgress: undefined };
    const migrated = migrateProgress(legacy, 14);
    expect(migrated).toMatchObject({ version: CURRENT_PROGRESS_VERSION, xp: 42, itEnglishProgress: { kept: { sentences: {} } }, longFormProgress: {} });
  });
});
