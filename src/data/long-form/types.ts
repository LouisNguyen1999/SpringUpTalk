export type LongFormCategory = 'it' | 'daily-life' | 'stories-society';
export type LongFormLevel = 'A2' | 'B1' | 'B2' | 'C1';

export interface LongFormTopicSummary {
  id: string;
  title: string;
  category: LongFormCategory;
  subcategory: string;
  level: LongFormLevel;
  description: string;
  objectives: string[];
  estimatedMinutes: number;
  segmentCount: number;
  batchId: string;
}

export interface LongFormSegment {
  id: string;
  order: number;
  vietnamese: string;
  english: string;
  acceptedAnswers?: string[];
}

export interface LongFormVocabularyItem {
  phrase: string;
  meaning: string;
  example: string;
}

export interface LongFormLesson extends LongFormTopicSummary {
  segments: LongFormSegment[];
  vocabulary: LongFormVocabularyItem[];
}

export interface LongFormSegmentProgress {
  passed: boolean;
  revealedAfterLimit: boolean;
  attemptCount: number;
  latestMode: 'speaking' | 'writing';
  latestResult: string;
  latestSimilarity: number;
  bestSimilarity: number;
  history: Array<{
    mode: 'speaking' | 'writing';
    passed: boolean;
    similarity: number;
    coverage: number;
    feedback: string;
    createdAt: string;
  }>;
  updatedAt: string;
  completedAt?: string;
}

export interface LongFormPracticeRun {
  segments: Record<string, LongFormSegmentProgress>;
  startedAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface LongFormTopicProgress {
  runs: LongFormPracticeRun[];
}
