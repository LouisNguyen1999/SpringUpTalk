import type { LongFormCategory, LongFormLesson, LongFormTopicSummary } from './types';

export const LONG_FORM_TARGETS: Record<LongFormCategory, number> = {
  it: 30,
  'daily-life': 30,
  'stories-society': 100,
};

// The catalog contains lightweight metadata only. Lesson text is loaded by batch on demand.
export const longFormTopics: LongFormTopicSummary[] = [
  {
    id: 'lf-it-presenting-experience', title: 'Presenting Your Software Engineering Experience', category: 'it',
    subcategory: 'Career presentations', level: 'B1',
    description: 'Present a fictional engineer’s experience, responsibilities, and technical achievements clearly and honestly.',
    objectives: ['Describe experience chronologically', 'Explain personal contributions', 'Support achievements with evidence'],
    estimatedMinutes: 25, segmentCount: 15, batchId: 'batch-001',
  },
  {
    id: 'lf-life-typical-weekday', title: 'A Typical Weekday and the Choices Behind It', category: 'daily-life',
    subcategory: 'Routines and habits', level: 'A2',
    description: 'Tell a detailed story about an ordinary weekday, including routines, interruptions, and small adjustments.',
    objectives: ['Sequence daily events', 'Describe habits and time', 'Explain how routines change'],
    estimatedMinutes: 25, segmentCount: 14, batchId: 'batch-001',
  },
  {
    id: 'lf-story-unexpected-rain', title: 'An Unexpected Rainstorm and a Helpful Stranger', category: 'stories-society',
    subcategory: 'Unexpected events and problem-solving', level: 'B1',
    description: 'Follow a coherent story about a sudden problem, practical decisions, and an unexpected act of kindness.',
    objectives: ['Narrate events in sequence', 'Explain decisions and consequences', 'Describe a lesson learned'],
    estimatedMinutes: 25, segmentCount: 14, batchId: 'batch-001',
  },
  {
    id: 'lf-it-java-concurrency-choice', title: 'Explaining a Java Concurrency Design Choice', category: 'it',
    subcategory: 'Java and concurrency', level: 'B2',
    description: 'Explain a fictional service’s thread-safety problem, design options, measured trade-offs, and rollout.',
    objectives: ['Describe shared-state risks', 'Compare synchronization approaches', 'Justify a measured technical trade-off'],
    estimatedMinutes: 27, segmentCount: 13, batchId: 'batch-002',
  },
  {
    id: 'lf-life-morning-evening-routines', title: 'Building Morning and Evening Routines That Last', category: 'daily-life',
    subcategory: 'Routines and habits', level: 'B1',
    description: 'Explore how a fictional student adjusts daily routines to energy, family responsibilities, and changing schedules.',
    objectives: ['Compare morning and evening habits', 'Explain reasons for routine changes', 'Describe a realistic personal goal'],
    estimatedMinutes: 25, segmentCount: 13, batchId: 'batch-002',
  },
  {
    id: 'lf-story-neighbor-misunderstanding', title: 'Resolving a Misunderstanding with a Neighbor', category: 'stories-society',
    subcategory: 'Communication and misunderstandings', level: 'B1',
    description: 'Follow a respectful conversation that turns an assumption into a practical agreement between neighbors.',
    objectives: ['Describe a misunderstanding fairly', 'Use questions to clarify intent', 'Summarize a cooperative solution'],
    estimatedMinutes: 25, segmentCount: 13, batchId: 'batch-002',
  },
];

export const longFormTopicById = new Map(longFormTopics.map((topic) => [topic.id, topic]));

const batchLoaders: Record<string, () => Promise<{ lessons: LongFormLesson[] }>> = {
  'batch-001': () => import('./lessons/batch-001'),
  'batch-002': () => import('./lessons/batch-002'),
};

export async function loadLongFormLesson(topicId: string): Promise<LongFormLesson | undefined> {
  const summary = longFormTopicById.get(topicId);
  if (!summary) return undefined;
  const batch = await batchLoaders[summary.batchId]?.();
  return batch?.lessons.find((lesson) => lesson.id === topicId);
}

export function topicsInCategory(category: LongFormCategory): LongFormTopicSummary[] {
  return longFormTopics.filter((topic) => topic.category === category);
}
