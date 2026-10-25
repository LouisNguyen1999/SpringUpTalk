import { compareSpeechTranscript, compareWriting } from '../it-english/progression';
import type { ITEnglishAttemptResult, ITEnglishMode } from '../../types/domain';
import type { LongFormSegment, LongFormTopicProgress } from '../../data/long-form/types';
import type { LongFormTopicSummary } from '../../data/long-form/types';

export const LONG_FORM_RETRY_LIMIT = 3;

export type LongFormTopicStatus = 'locked' | 'available' | 'in-progress' | 'completed';

export function longFormTopicStatus(
  topic: LongFormTopicSummary,
  categoryTopics: readonly LongFormTopicSummary[],
  progress: Record<string, LongFormTopicProgress>,
): LongFormTopicStatus {
  const index = categoryTopics.findIndex((item) => item.id === topic.id);
  if (index < 0) return 'locked';
  if (index > 0 && !progress[categoryTopics[index - 1]!.id]?.runs.some((run) => run.completedAt)) return 'locked';
  const topicProgress = progress[topic.id];
  if (!topicProgress?.runs.length) return 'available';
  if (isLongFormTopicCompleted(topic, progress, topic.segmentCount)) return 'completed';
  return 'in-progress';
}

export function compareLongFormWriting(segment: LongFormSegment, answer: string): ITEnglishAttemptResult {
  const candidates = [segment.english, ...(segment.acceptedAnswers ?? [])];
  for (const target of candidates) {
    const result = compareWriting(target, answer);
    if (result.passed) return result;
  }
  return compareWriting(segment.english, answer);
}

export function compareLongFormSpeech(segment: LongFormSegment, transcript: string): ITEnglishAttemptResult {
  const candidates = [segment.english, ...(segment.acceptedAnswers ?? [])];
  const results = candidates.map((target) => compareSpeechTranscript(target, transcript));
  return results.find((result) => result.passed)
    ?? results.reduce((best, result) => result.similarity > best.similarity ? result : best);
}

export function nextLongFormSegmentIndex(
  segments: readonly LongFormSegment[],
  progress?: LongFormTopicProgress,
): number {
  const active = progress?.runs.at(-1)?.segments;
  return segments.findIndex((segment) => {
    const saved = active?.[segment.id];
    return !saved?.passed && !saved?.revealedAfterLimit;
  });
}

export function isLongFormTopicCompleted(
  topic: LongFormTopicSummary,
  progress: Record<string, LongFormTopicProgress>,
  segmentCount: number,
): boolean {
  const runs = progress[topic.id]?.runs;
  if (!runs?.length) return false;
  const activeRun = runs[runs.length - 1]!;
  return Boolean(activeRun.completedAt) || Object.keys(activeRun.segments).filter((id) => {
    const item = activeRun.segments[id];
    return item?.passed || item?.revealedAfterLimit;
  }).length >= segmentCount;
}

export function canAttemptLongFormSegment(
  topic: LongFormTopicSummary,
  categoryTopics: readonly LongFormTopicSummary[],
  progress: Record<string, LongFormTopicProgress>,
  segment: LongFormSegment,
  orderedSegments: readonly LongFormSegment[],
): boolean {
  const topicIndex = categoryTopics.findIndex((item) => item.id === topic.id);
  if (topicIndex < 0) return false;
  if (topicIndex > 0) {
    const previous = categoryTopics[topicIndex - 1]!;
    if (!progress[previous.id]?.runs.some((run) => run.completedAt)) return false;
  }
  const index = orderedSegments.findIndex((item) => item.id === segment.id);
  return index >= 0 && index === nextLongFormSegmentIndex(orderedSegments, progress[topic.id]);
}

export function updateLongFormSegmentProgress(
  previous: LongFormTopicProgress | undefined,
  segmentId: string,
  mode: ITEnglishMode,
  result: ITEnglishAttemptResult,
  now: string,
  segmentCount: number,
): LongFormTopicProgress {
  const run = previous?.runs.at(-1) ?? { startedAt: now, updatedAt: now, segments: {} };
  const oldSegment = run.segments[segmentId];
  const attemptCount = (oldSegment?.attemptCount ?? 0) + 1;
  const passed = Boolean(oldSegment?.passed || result.passed);
  const revealedAfterLimit = Boolean(oldSegment?.revealedAfterLimit || (!passed && attemptCount >= LONG_FORM_RETRY_LIMIT));
  const saved = {
    passed,
    revealedAfterLimit,
    attemptCount,
    latestMode: mode,
    latestResult: result.feedback,
    latestSimilarity: result.similarity,
    bestSimilarity: Math.max(oldSegment?.bestSimilarity ?? 0, result.similarity),
    history: [...(oldSegment?.history ?? []), {
      mode,
      passed: result.passed,
      similarity: result.similarity,
      coverage: result.coverage,
      feedback: result.feedback,
      createdAt: now,
    }],
    updatedAt: now,
    completedAt: oldSegment?.completedAt ?? (passed || revealedAfterLimit ? now : undefined),
  };
  const segments = { ...run.segments, [segmentId]: saved };
  const complete = Object.values(segments).filter((item) => item.passed || item.revealedAfterLimit).length;
  const nextRun = {
    ...run,
    segments,
    updatedAt: now,
    completedAt: complete >= segmentCount ? now : run.completedAt,
  };
  return { runs: [...(previous?.runs.slice(0, -1) ?? []), nextRun] };
}

export function beginLongFormRun(previous: LongFormTopicProgress | undefined, now: string): LongFormTopicProgress {
  const runs = previous?.runs ?? [];
  const latest = runs.at(-1);
  if (latest && !latest.completedAt) return previous!;
  return { runs: [...runs, { startedAt: now, updatedAt: now, segments: {} }] };
}
