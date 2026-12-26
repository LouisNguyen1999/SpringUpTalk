export interface SynonymEntry {
  word: string;
  synonyms: string[];
  meaning: string;
  contexts?: string[];
  cefrLevel?: string;
  antonyms?: string[];
}

/** Context-aware seed data. Entries only participate when the question targets the head word. */
export const synonymDictionary: readonly SynonymEntry[] = [
  { word: 'shy', synonyms: ['self-conscious', 'embarrassed', 'bashful', 'timid'], meaning: 'uncomfortable or nervous in social situations', contexts: ['social', 'communication'], cefrLevel: 'A2', antonyms: ['confident', 'outgoing'] },
  { word: 'happy', synonyms: ['glad', 'pleased', 'delighted', 'cheerful'], meaning: 'feeling pleasure or satisfaction', contexts: ['emotion', 'daily life'], cefrLevel: 'A1', antonyms: ['sad', 'unhappy'] },
  { word: 'important', synonyms: ['significant', 'essential', 'crucial', 'vital'], meaning: 'having great value or importance', contexts: ['general', 'business', 'education'], cefrLevel: 'A2', antonyms: ['unimportant', 'insignificant'] },
  { word: 'look forward to', synonyms: ['be excited about', "can't wait for", 'anticipate'], meaning: 'to feel pleased about something expected', contexts: ['plans', 'social'], cefrLevel: 'B1' },
];

export function findSynonymEntry(term: string): SynonymEntry | undefined {
  const normalized = term.normalize('NFKC').toLocaleLowerCase('en').trim().replace(/\s+/g, ' ');
  return synonymDictionary.find((entry) => entry.word === normalized || entry.synonyms.includes(normalized));
}
