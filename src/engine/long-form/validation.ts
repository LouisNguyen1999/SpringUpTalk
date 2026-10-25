import { LONG_FORM_TARGETS } from '../../data/long-form/catalog';
import type { LongFormLesson, LongFormTopicSummary } from '../../data/long-form/types';

export function countVietnameseWords(text: string): number {
  return text.trim().split(/\s+/u).filter(Boolean).length;
}

export function countSentences(text: string): number {
  return (text.match(/[.!?…]+(?=[”’"')\]]*(?:\s|$))/gu) ?? []).length;
}

export function validateLongFormCurriculum(
  topics: readonly LongFormTopicSummary[],
  lessons: readonly LongFormLesson[],
  requireFullCurriculum = false,
): string[] {
  const errors: string[] = [];
  const topicIds = new Set<string>();
  const segmentIds = new Set<string>();
  const titles = new Set<string>();
  const vietnameseSources = new Set<string>();
  const englishSources = new Set<string>();
  const lessonById = new Map(lessons.map((lesson) => [lesson.id, lesson]));

  if (lessonById.size !== lessons.length) errors.push('Lesson IDs must be unique.');
  for (const topic of topics) {
    if (topicIds.has(topic.id)) errors.push(`Duplicate topic ID: ${topic.id}`);
    topicIds.add(topic.id);
    const normalizedTitle = topic.title.trim().toLocaleLowerCase();
    if (titles.has(normalizedTitle)) errors.push(`Duplicate topic title: ${topic.title}`);
    titles.add(normalizedTitle);
    if (!topic.id || !topic.title.trim() || !topic.description.trim() || !topic.subcategory.trim()) errors.push(`Missing topic metadata: ${topic.id || '(empty ID)'}`);
    if (!topic.objectives.length || topic.objectives.some((objective) => !objective.trim())) errors.push(`Missing learning objectives: ${topic.id}`);
    if (!Number.isFinite(topic.estimatedMinutes) || topic.estimatedMinutes <= 0) errors.push(`Invalid duration: ${topic.id}`);
    const lesson = lessonById.get(topic.id);
    if (!lesson) {
      errors.push(`Missing bilingual lesson: ${topic.id}`);
      continue;
    }
    if (lesson.category !== topic.category || lesson.title !== topic.title) errors.push(`Lesson metadata does not match catalog: ${topic.id}`);
    if (lesson.segments.length !== topic.segmentCount) errors.push(`Catalog segment count does not match lesson: ${topic.id}`);
    if (!lesson.vocabulary.length || lesson.vocabulary.some((item) => !item.phrase.trim() || !item.meaning.trim() || !item.example.trim())) errors.push(`Missing useful vocabulary: ${topic.id}`);
    if (lesson.segments.length < 8) errors.push(`Too few practice segments: ${topic.id}`);
    const vietnameseText = lesson.segments.map((segment) => segment.vietnamese).join(' ');
    const normalizedSource = vietnameseText.replace(/\s+/gu, ' ').trim().toLocaleLowerCase();
    if (vietnameseSources.has(normalizedSource)) errors.push(`Duplicate Vietnamese source text: ${topic.id}`);
    vietnameseSources.add(normalizedSource);
    const normalizedEnglish = lesson.segments.map((segment) => segment.english).join(' ').replace(/\s+/gu, ' ').trim().toLocaleLowerCase();
    if (englishSources.has(normalizedEnglish)) errors.push(`Duplicate English translation: ${topic.id}`);
    englishSources.add(normalizedEnglish);
    const wordCount = countVietnameseWords(vietnameseText);
    if (wordCount < 500 || wordCount > 1000) errors.push(`Vietnamese source length ${wordCount} is outside 500–1,000 words: ${topic.id}`);
    lesson.segments.forEach((segment, index) => {
      if (segmentIds.has(segment.id)) errors.push(`Duplicate segment ID: ${segment.id}`);
      segmentIds.add(segment.id);
      if (segment.order !== index + 1 || segment.id !== `${topic.id}-s${String(index + 1).padStart(2, '0')}`) errors.push(`Unstable segment ID or order: ${topic.id}/${segment.id}`);
      if (!segment.vietnamese.trim() || !segment.english.trim()) errors.push(`Missing bilingual segment text: ${topic.id}/${segment.id}`);
      const viSentences = countSentences(segment.vietnamese);
      const enSentences = countSentences(segment.english);
      if (viSentences < 1 || viSentences > 3 || enSentences < 1 || enSentences > 3) errors.push(`Segment should contain 1–3 sentences in each language: ${topic.id}/${segment.id}`);
      if (segment.acceptedAnswers?.some((answer) => !answer.trim())) errors.push(`Empty accepted answer: ${topic.id}/${segment.id}`);
    });
  }
  for (const lesson of lessons) if (!topicIds.has(lesson.id)) errors.push(`Lesson is missing from the catalog: ${lesson.id}`);

  if (requireFullCurriculum) {
    for (const [category, target] of Object.entries(LONG_FORM_TARGETS)) {
      const count = topics.filter((topic) => topic.category === category).length;
      if (count !== target) errors.push(`Expected ${target} catalog topics in ${category}; found ${count}.`);
    }
    if (topics.length !== 160) errors.push(`Expected 160 new topics; found ${topics.length}.`);
    if (lessons.length !== 160) errors.push(`Expected 160 complete bilingual lessons; found ${lessons.length}.`);
  }
  return errors;
}
