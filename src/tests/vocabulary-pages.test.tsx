import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AddCustomVocabularyPage from '../pages/AddCustomVocabularyPage';
import VocabularyDetailPage from '../pages/VocabularyDetailPage';
import VocabularyPage from '../pages/VocabularyPage';
import VocabularyPracticePage from '../pages/VocabularyPracticePage';
import * as vocabularyLookup from '../services/vocabulary-lookup';
import * as aiVocabulary from '../services/ai-vocabulary-analysis';
import { defaultProgress, useProgressStore } from '../store/progress-store';
import type { VocabularyEntry } from '../types/domain';

const translationMock = vi.hoisted(() => ({ translateForEvaluation: vi.fn() }));
vi.mock('../services/translation-service', () => translationMock);

describe('vocabulary pages', () => {
  beforeEach(() => {
    localStorage.clear();
    useProgressStore.setState(defaultProgress);
  });

  afterEach(() => vi.restoreAllMocks());

  it('searches the offline repository and offers honest custom entry for unknown terms', () => {
    const { unmount } = render(
      <MemoryRouter>
        <VocabularyPage />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText('Tìm một từ hoặc cụm từ'), {
      target: { value: 'deadline' },
    });
    expect(screen.getByRole('link', { name: 'deadline' })).toBeInTheDocument();
    unmount();

    render(
      <MemoryRouter>
        <VocabularyPage />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText('Tìm một từ hoặc cụm từ'), {
      target: { value: 'not-a-real-offline-term-xyz' },
    });
    expect(screen.getByText('Từ này chưa có trong từ điển offline.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Thêm từ thủ công/ })).toBeInTheDocument();
  });

  it('makes Vocabulary Practice and direct practice starters visible immediately', () => {
    render(
      <MemoryRouter>
        <VocabularyPage />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Vocabulary Practice' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Bắt đầu luyện ngay' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Luyện ngay/ })).toHaveLength(6);
  });

  it('quick-adds a vocabulary item from an empty search and shows it in the notebook', async () => {
    useProgressStore.getState().addVocabulary('vocab:deadline', 'existing-test');
    const existingProgress = useProgressStore
      .getState()
      .vocabulary.find((item) => item.id === 'vocab:deadline');

    render(
      <MemoryRouter initialEntries={['/vocabulary']}>
        <Routes>
          <Route path="/vocabulary" element={<VocabularyPage />} />
          <Route path="/vocabulary/custom" element={<AddCustomVocabularyPage />} />
          <Route path="/vocabulary/:vocabularyId" element={<VocabularyDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByLabelText('Tìm một từ hoặc cụm từ')).toHaveValue('');
    fireEvent.click(screen.getByRole('link', { name: 'Thêm từ mới' }));
    expect(await screen.findByRole('heading', { name: '+ Thêm từ mới' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Vocabulary'), { target: { value: 'latency' } });
    fireEvent.change(screen.getByLabelText('Vietnamese meaning'), { target: { value: 'độ trễ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu từ' }));

    expect(await screen.findByRole('heading', { name: 'latency' })).toBeInTheDocument();
    expect(useProgressStore.getState().customVocabulary).toHaveLength(1);
    expect(useProgressStore.getState().vocabulary.find((item) => item.id === 'vocab:deadline'))
      .toEqual(existingProgress);
    fireEvent.click(screen.getByRole('link', { name: 'Vocabulary Practice' }));
    expect(await screen.findByRole('link', { name: 'latency' })).toBeInTheDocument();
  });

  it('opens the shared form in edit mode and updates fields/examples without changing progress or ID', async () => {
    const saved: VocabularyEntry = {
      id: 'custom:phrase-stable', term: 'phrase stable', normalizedTerm: 'phrase stable', type: 'phrase',
      meanings: [{ id: 'custom:phrase-stable:sense-1', meaning: 'nghĩa cũ', explanationVietnamese: 'Ghi chú ngữ pháp cũ' }],
      definitionEnglish: 'old definition', explanationVietnamese: 'Ghi chú cũ', collocations: ['old pattern'], phrases: [], wordFamily: [],
      synonyms: [], antonyms: [], examples: Array.from({ length: 5 }, (_unused, index) => ({
        id: `custom:phrase-stable:example-${index + 1}`, english: `Old sentence ${index + 1}.`, vietnamese: `Câu cũ ${index + 1}.`,
      })), cefr: 'A2', tags: ['Custom'], sourceTopicIds: ['work'], custom: true,
    };
    useProgressStore.getState().addCustomVocabulary(saved);
    useProgressStore.getState().addVocabulary(saved.id, 'existing-topic');
    useProgressStore.setState((state) => ({
      vocabulary: state.vocabulary.map((item) => item.id === saved.id
        ? { ...item, timesSeen: 7, timesCorrect: 5, practiceCount: 9, mastery: 'mastered', nextReviewAt: '2026-12-30' }
        : item),
    }));
    const beforeProgress = useProgressStore.getState().vocabulary.find((item) => item.id === saved.id);

    render(
      <MemoryRouter initialEntries={[`/vocabulary/${saved.id}`]}>
        <Routes>
          <Route path="/vocabulary" element={<VocabularyPage />} />
          <Route path="/vocabulary/custom" element={<AddCustomVocabularyPage />} />
          <Route path="/vocabulary/:vocabularyId" element={<VocabularyDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText('5 active · 5 total')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('link', { name: /Chỉnh sửa/ }));
    expect(await screen.findByRole('heading', { name: 'Chỉnh sửa vocabulary' })).toBeInTheDocument();
    expect(screen.getByLabelText('Vocabulary')).toHaveValue('phrase stable');
    expect(screen.getByLabelText('Vietnamese meaning')).toHaveValue('nghĩa cũ');
    expect(screen.getByLabelText('Mức từ vựng')).toHaveValue('A2');
    expect(screen.getByLabelText('English sentence 5')).toHaveValue('Old sentence 5.');
    fireEvent.change(screen.getByLabelText('Vocabulary'), { target: { value: 'renamed phrase' } });
    fireEvent.change(screen.getByLabelText('Vietnamese meaning'), { target: { value: 'nghĩa mới' } });
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'idiom' } });
    fireEvent.change(screen.getByLabelText('Mức từ vựng'), { target: { value: 'C1' } });
    fireEvent.change(screen.getByLabelText('Note / usage note (Vietnamese)'), { target: { value: 'Ghi chú mới' } });
    fireEvent.change(screen.getByLabelText('English sentence 1'), { target: { value: 'A revised sentence.' } });
    fireEvent.change(screen.getByLabelText('Vietnamese translation 1'), { target: { value: 'Câu đã sửa.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    expect(await screen.findByRole('heading', { name: 'renamed phrase' })).toBeInTheDocument();
    const updated = useProgressStore.getState().customVocabulary.find((item) => item.id === saved.id);
    expect(updated).toMatchObject({ id: saved.id, term: 'renamed phrase', type: 'idiom', cefr: 'C1', explanationVietnamese: 'Ghi chú mới' });
    expect(updated?.examples).toHaveLength(5);
    expect(updated?.examples[0]).toMatchObject({ id: saved.examples[0]?.id, english: 'A revised sentence.', vietnamese: 'Câu đã sửa.' });
    expect(updated?.examples[4]?.english).toBe('Old sentence 5.');
    expect(updated?.sourceTopicIds).toEqual(['work']);
    expect(useProgressStore.getState().vocabulary.find((item) => item.id === saved.id)).toEqual(beforeProgress);
    fireEvent.click(screen.getByRole('link', { name: 'Vocabulary Practice' }));
    fireEvent.change(await screen.findByLabelText('Tìm một từ hoặc cụm từ'), { target: { value: 'renamed phrase' } });
    expect(screen.getAllByRole('link', { name: 'renamed phrase' }).length).toBeGreaterThan(0);
  });

  it('warns and blocks a duplicate expression while editing', async () => {
    const saved: VocabularyEntry = {
      id: 'custom:editing-duplicate', term: 'editing duplicate', normalizedTerm: 'editing duplicate', type: 'word',
      meanings: [{ id: 'sense', meaning: 'meaning' }], collocations: [], phrases: [], wordFamily: [], synonyms: [], antonyms: [], examples: [], tags: [], sourceTopicIds: [], custom: true,
    };
    useProgressStore.getState().addCustomVocabulary(saved);
    render(
      <MemoryRouter initialEntries={[`/vocabulary/custom?edit=${saved.id}`]}>
        <Routes>
          <Route path="/vocabulary/custom" element={<AddCustomVocabularyPage />} />
          <Route path="/vocabulary/:vocabularyId" element={<VocabularyDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.change(await screen.findByLabelText('Vocabulary'), { target: { value: 'deadline' } });
    expect(screen.getByText(/đã tồn tại/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Lưu thay đổi' })).toBeDisabled();
    expect(useProgressStore.getState().customVocabulary[0]?.term).toBe('editing duplicate');
  });

  it('edits a built-in saved vocabulary item through the same form and keeps its built-in ID', async () => {
    useProgressStore.getState().addVocabulary('vocab:deadline', 'work');
    render(
      <MemoryRouter initialEntries={['/vocabulary/vocab:deadline']}>
        <Routes>
          <Route path="/vocabulary/custom" element={<AddCustomVocabularyPage />} />
          <Route path="/vocabulary/:vocabularyId" element={<VocabularyDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('link', { name: /Chỉnh sửa/ }));
    expect(await screen.findByRole('heading', { name: 'Chỉnh sửa vocabulary' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Vietnamese meaning'), { target: { value: 'hạn chót đã cập nhật' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));
    expect(await screen.findByRole('heading', { name: 'deadline' })).toBeInTheDocument();
    expect(useProgressStore.getState().customVocabulary.find((item) => item.id === 'vocab:deadline')?.meanings[0]?.meaning)
      .toBe('hạn chót đã cập nhật');
    expect(useProgressStore.getState().vocabulary.find((item) => item.id === 'vocab:deadline')).toBeDefined();
  });

  it('cancels edit drafts without changing the saved entry', async () => {
    const saved: VocabularyEntry = {
      id: 'custom:cancel-edit', term: 'cancel edit', normalizedTerm: 'cancel edit', type: 'word',
      meanings: [{ id: 'sense', meaning: 'cũ' }], collocations: [], phrases: [], wordFamily: [], synonyms: [], antonyms: [], examples: [], tags: [], sourceTopicIds: [], custom: true,
    };
    useProgressStore.getState().addCustomVocabulary(saved);
    render(
      <MemoryRouter initialEntries={[`/vocabulary/custom?edit=${saved.id}`]}>
        <Routes>
          <Route path="/vocabulary/custom" element={<AddCustomVocabularyPage />} />
          <Route path="/vocabulary/:vocabularyId" element={<VocabularyDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.change(await screen.findByLabelText('Vietnamese meaning'), { target: { value: 'draft only' } });
    fireEvent.click(screen.getByRole('link', { name: 'Hủy' }));
    expect(await screen.findByRole('heading', { name: 'cancel edit' })).toBeInTheDocument();
    expect(useProgressStore.getState().customVocabulary[0]?.meanings[0]?.meaning).toBe('cũ');
  });

  it('keeps online lookup results in the edit draft until Save is pressed', async () => {
    const saved: VocabularyEntry = {
      id: 'custom:lookup-draft', term: 'lookup draft', normalizedTerm: 'lookup draft', type: 'word',
      meanings: [{ id: 'sense', meaning: 'saved meaning' }], collocations: [], phrases: [], wordFamily: [], synonyms: [], antonyms: [], examples: [], tags: [], sourceTopicIds: [], custom: true,
    };
    useProgressStore.getState().addCustomVocabulary(saved);
    const lookupSpy = vi.spyOn(vocabularyLookup, 'lookupVocabularyOnline').mockResolvedValue({
      entry: { ...saved, meanings: [{ id: 'sense', meaning: 'lookup draft meaning' }] },
      practice: [], providersTried: ['Mock'], providerUsed: 'Mock', examplesRetrieved: 0,
      status: 'exact-dictionary-match',
    });
    render(
      <MemoryRouter initialEntries={[`/vocabulary/custom?edit=${saved.id}`]}>
        <Routes><Route path="/vocabulary/custom" element={<AddCustomVocabularyPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole('button', { name: /Tra cứu online/ }));
    expect(await screen.findByLabelText('Vietnamese meaning')).toHaveValue('lookup draft meaning');
    expect(lookupSpy).toHaveBeenCalledWith('lookup draft', expect.any(Object));
    expect(useProgressStore.getState().customVocabulary[0]?.meanings[0]?.meaning).toBe('saved meaning');
  });

  it('reviews editable online results and saves all five examples with the selected level', async () => {
    useProgressStore.getState().addVocabulary('vocab:deadline', 'existing-test');
    const existingProgress = useProgressStore.getState().vocabulary.find((item) => item.id === 'vocab:deadline');
    const source = { provider: 'Tatoeba', url: 'https://tatoeba.org/en/sentences/show/1', license: 'CC BY 2.0 FR', retrievedAt: '2026-12-24T00:00:00.000Z' };
    const entry: VocabularyEntry = {
      id: 'custom:lookforwardto', term: 'look forward to', normalizedTerm: 'look forward to', type: 'phrasal-verb',
      partOfSpeech: 'verb', ipa: '/lʊk ˈfɔːrwərd tuː/', meanings: [{ id: 'custom:lookforwardto:sense-1', meaning: 'mong chờ' }],
      definitionEnglish: 'to anticipate with pleasure', explanationVietnamese: 'mong chờ', collocations: [], phrases: [], wordFamily: [],
      synonyms: [], antonyms: [], examples: Array.from({ length: 5 }, (_unused, index) => ({
        id: `custom:lookforwardto:online-example-${index + 1}`,
        english: `We look forward to the event ${index + 1}.`, vietnamese: `Chúng tôi mong chờ sự kiện ${index + 1}.`,
        sourceReferences: [source],
      })), cefr: 'C1', tags: ['Custom', 'Online lookup'], sourceTopicIds: [], custom: true,
      sourceReferences: [{ ...source, provider: 'Wiktionary', url: 'https://en.wiktionary.org/wiki/look_forward_to' }], lookupUpdatedAt: '2026-12-24T00:00:00.000Z',
    };
    const lookupSpy = vi.spyOn(vocabularyLookup, 'lookupVocabularyOnline').mockResolvedValue({
      entry, practice: [], providersTried: ['Wiktionary'], providerUsed: 'Wiktionary', translationProvider: 'MyMemory', examplesRetrieved: 5,
    });
    render(
      <MemoryRouter initialEntries={['/vocabulary/custom']}>
        <Routes>
          <Route path="/vocabulary/custom" element={<AddCustomVocabularyPage />} />
          <Route path="/vocabulary/:vocabularyId" element={<VocabularyDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText('Vocabulary'), { target: { value: 'look forward to' } });
    fireEvent.change(screen.getByLabelText('Mức từ vựng'), { target: { value: 'C1' } });
    fireEvent.click(screen.getByRole('button', { name: /Tra cứu online/ }));
    expect(await screen.findByText(/5\/5 ví dụ từ nguồn công khai/)).toBeInTheDocument();
    expect(lookupSpy).toHaveBeenCalledWith('look forward to', expect.objectContaining({ level: 'C1' }));
    expect(screen.getByLabelText('English sentence 1')).toHaveValue('We look forward to the event 1.');
    fireEvent.change(screen.getByLabelText('English sentence 1'), { target: { value: 'I look forward to meeting my team.' } });
    fireEvent.change(screen.getByLabelText('Vietnamese translation 1'), { target: { value: 'Tôi mong chờ gặp nhóm của mình.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Xóa ví dụ 2' }));
    expect(screen.getByLabelText('English sentence 2')).toHaveValue('');
    fireEvent.change(screen.getByLabelText('English sentence 2'), { target: { value: 'I look forward to the results.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu từ' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/cần có cả câu tiếng Anh và bản dịch tiếng Việt/);
    expect(useProgressStore.getState().customVocabulary).toHaveLength(0);
    fireEvent.change(screen.getByLabelText('Vietnamese translation 2'), { target: { value: 'Tôi mong chờ kết quả.' } });
    fireEvent.click(screen.getByRole('button', { name: /Lưu từ/ }));

    expect(await screen.findByRole('heading', { name: 'look forward to' })).toBeInTheDocument();
    const saved = useProgressStore.getState().customVocabulary[0];
    expect(saved?.cefr).toBe('C1');
    expect(saved?.examples).toHaveLength(5);
    expect(saved?.examples[0]).toMatchObject({ english: 'I look forward to meeting my team.', vietnamese: 'Tôi mong chờ gặp nhóm của mình.' });
    expect(saved?.examples.every((item) => item.sourceReferences?.[0]?.provider === 'Tatoeba')).toBe(true);
    expect(useProgressStore.getState().vocabulary.find((item) => item.id === 'vocab:deadline')).toEqual(existingProgress);
    vi.restoreAllMocks();
  });

  it('prevents repeated lookup submissions while a lookup is pending', async () => {
    let resolveLookup: ((value: Awaited<ReturnType<typeof vocabularyLookup.lookupVocabularyOnline>>) => void) | undefined;
    vi.spyOn(vocabularyLookup, 'lookupVocabularyOnline').mockImplementation(() => new Promise((resolve) => { resolveLookup = resolve; }));
    render(
      <MemoryRouter initialEntries={['/vocabulary/custom']}>
        <Routes><Route path="/vocabulary/custom" element={<AddCustomVocabularyPage />} /></Routes>
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText('Vocabulary'), { target: { value: 'latency' } });
    const lookupButton = screen.getByRole('button', { name: /Tra cứu online/ });
    fireEvent.click(lookupButton);
    expect(await screen.findByText(/Đang tìm định nghĩa tiếng Anh/)).toBeInTheDocument();
    expect(lookupButton).toBeDisabled();
    resolveLookup?.({
      entry: {
        id: 'custom:latency', term: 'latency', normalizedTerm: 'latency', type: 'noun', meanings: [], collocations: [], phrases: [], wordFamily: [], synonyms: [], antonyms: [], examples: [], tags: ['Custom'], sourceTopicIds: [], custom: true,
      },
      practice: [], providersTried: ['Dictionary'], providerUsed: 'Dictionary', examplesRetrieved: 0,
    });
    await screen.findByText(/Đã tìm thấy định nghĩa từ Dictionary/);
    expect(vocabularyLookup.lookupVocabularyOnline).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
  });

  it('renders multiple senses and sourced usage on the detail page', async () => {
    render(
      <MemoryRouter initialEntries={['/vocabulary/vocab%3Aissue']}>
        <Routes>
          <Route path="/vocabulary/:vocabularyId" element={<VocabularyDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { name: 'issue' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Nghĩa 1 · noun/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Nghĩa 2 · verb/ })).toBeInTheDocument();
    expect(screen.getByText('Collocations hữu ích')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Mở chủ đề nguồn' }).length).toBeGreaterThan(0);
  });

  it('keeps vocabulary synonyms separate from sentence alternatives and reveals accepted answers only after submission', async () => {
    const geminiSpy = vi.spyOn(aiVocabulary, 'analyzeVocabularyWithAI');
    const entry: VocabularyEntry = {
      id: 'custom:shy', term: 'shy', normalizedTerm: 'shy', type: 'adjective',
      meanings: [{ id: 'shy:sense', meaning: 'Feeling uncomfortable or nervous in social situations.' }],
      collocations: [], phrases: [], wordFamily: [], synonyms: ['self-conscious', 'bashful'], antonyms: ['confident'],
      examples: [{
        id: 'shy:example', english: 'I feel shy while speaking English.', vietnamese: 'Tôi thấy ngại khi nói tiếng Anh.', context: 'social',
        acceptedAnswers: [
          { text: 'I feel shy while speaking English.', source: 'reference', meaning: 'Reference.' },
          { text: 'I feel self-conscious while speaking English.', source: 'ai_generated', meaning: 'A natural equivalent in this context.' },
        ],
      }],
      tags: [], sourceTopicIds: [], custom: true,
    };
    useProgressStore.getState().addCustomVocabulary(entry);
    render(<MemoryRouter initialEntries={['/vocabulary/custom%3Ashy']}><Routes>
      <Route path="/vocabulary/:vocabularyId" element={<VocabularyDetailPage />} />
      <Route path="/vocabulary/:vocabularyId/practice" element={<VocabularyPracticePage />} />
    </Routes></MemoryRouter>);
    expect(await screen.findByRole('heading', { name: 'shy' })).toBeInTheDocument();
    expect(screen.getByText('self-conscious')).toBeInTheDocument();
    expect(screen.getByText('bashful')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Các câu trả lời tương đương · Accepted sentence answers'));
    expect(screen.getByText('I feel self-conscious while speaking English.')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('lingotalk-progress') ?? '{}').state.customVocabulary[0].examples[0].acceptedAnswers).toHaveLength(2);
    expect(await screen.findByText('1 active · 1 total')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('link', { name: 'Luyện từ này' }));
    expect(await screen.findByRole('heading', { name: 'Luyện “shy”' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Bắt đầu luyện/ }));
    expect(screen.queryByText('I feel self-conscious while speaking English.')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('YOUR ENGLISH'), { target: { value: 'I feel self-conscious while speaking English.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra' }));
    expect(await screen.findByRole('heading', { name: 'Đúng ý, hãy dùng cụm mục tiêu' })).toBeInTheDocument();
    expect(screen.getAllByText('I feel self-conscious while speaking English.')).toHaveLength(2);
    expect(screen.getByText('I feel shy while speaking English.')).toBeInTheDocument();
    expect(screen.getByText(/Matched an accepted alternative/)).toBeInTheDocument();
    expect(useProgressStore.getState().customVocabulary[0]?.examples[0]?.acceptedAnswers).toHaveLength(2);
    const timesSeenBeforeReview = useProgressStore.getState().vocabulary.find((item) => item.id === entry.id)?.timesSeen ?? 0;
    translationMock.translateForEvaluation.mockResolvedValue('I feel shy while speaking English.');
    fireEvent.click(screen.getByRole('button', { name: /Thử lại/ }));
    fireEvent.change(screen.getByLabelText('YOUR ENGLISH'), { target: { value: 'Tôi thấy ngại khi nói tiếng Anh.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra' }));
    expect(await screen.findByRole('heading', { name: 'Câu cần được xem lại' })).toBeInTheDocument();
    expect(screen.getByText('Chưa cộng điểm')).toBeInTheDocument();
    expect(screen.getByText('I feel self-conscious while speaking English.')).toBeInTheDocument();
    expect(useProgressStore.getState().vocabulary.find((item) => item.id === entry.id)?.timesSeen ?? 0).toBe(timesSeenBeforeReview);
    expect(geminiSpy).not.toHaveBeenCalled();
  });

  it('creates a custom entry without inventing a translation', async () => {
    render(
      <MemoryRouter initialEntries={['/vocabulary/custom?term=latency']}>
        <Routes>
          <Route path="/vocabulary/custom" element={<AddCustomVocabularyPage />} />
          <Route path="/vocabulary/:vocabularyId" element={<VocabularyDetailPage />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByLabelText('Vietnamese meaning'), {
      target: { value: 'độ trễ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Lưu từ/ }));
    expect(await screen.findByRole('heading', { name: 'latency' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'độ trễ' })).toBeInTheDocument();
    expect(useProgressStore.getState().customVocabulary).toHaveLength(1);
  });

  it('blocks canonical duplicates across case, hyphens and whitespace', () => {
    useProgressStore.getState().addCustomVocabulary({
      id: 'custom:lookforwardto',
      term: 'look forward to',
      normalizedTerm: 'look forward to',
      type: 'phrasal-verb',
      meanings: [{ id: 'custom:lookforwardto:sense-1', meaning: 'mong chờ' }],
      collocations: [],
      phrases: [],
      wordFamily: [],
      synonyms: [],
      antonyms: [],
      examples: [],
      tags: ['Custom'],
      sourceTopicIds: [],
      custom: true,
    });
    render(
      <MemoryRouter initialEntries={['/vocabulary/custom?term=LOOK-forward%20%20to']}>
        <Routes>
          <Route path="/vocabulary/custom" element={<AddCustomVocabularyPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('“look forward to” đã tồn tại.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tra cứu online/ })).toBeDisabled();
  });

  it('shows the manual fallback when adding vocabulary offline', () => {
    const online = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    render(
      <MemoryRouter initialEntries={['/vocabulary/custom?term=run%20late']}>
        <Routes>
          <Route path="/vocabulary/custom" element={<AddCustomVocabularyPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      screen.getByText(/Bạn đang offline\. Thông tin đã nhập vẫn được giữ để thêm từ thủ công/),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tra cứu online/ })).toBeDisabled();
    expect(screen.getByLabelText('Vietnamese meaning')).toBeEnabled();
    online.mockRestore();
  });

  it('starts a five-item practice session and supports unlimited retry', async () => {
    render(
      <MemoryRouter initialEntries={['/vocabulary/vocab%3Adeadline/practice']}>
        <Routes>
          <Route path="/vocabulary/:vocabularyId/practice" element={<VocabularyPracticePage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole('heading', { name: 'Luyện “deadline”' }, { timeout: 10_000 }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Bắt đầu luyện/ }));
    expect(screen.getByText('Practice 1 / 5')).toBeInTheDocument();
    expect(screen.queryByText('We need to meet the deadline by Friday.')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('YOUR ENGLISH'), {
      target: { value: 'I do not know.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra' }));
    expect(await screen.findByRole('heading', { name: 'Chưa đúng lắm' })).toBeInTheDocument();
    expect(screen.getByText('We need to meet the deadline by Friday.')).toBeInTheDocument();
    expect(screen.getByText('We have to meet the deadline by Friday.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Thử lại/ }));
    expect(screen.getByLabelText('YOUR ENGLISH')).toHaveValue('');
    expect(screen.getByText('Practice 1 / 5')).toBeInTheDocument();
  });

  it('includes a custom generic practice item when the detail link selects a sense', async () => {
    useProgressStore.getState().addCustomVocabulary({
      id: 'custom:offlinelatency',
      term: 'offline-latency',
      normalizedTerm: 'offline latency',
      type: 'expression',
      meanings: [{ id: 'custom:offlinelatency:sense-1', meaning: 'độ trễ ngoại tuyến' }],
      collocations: [],
      phrases: [],
      wordFamily: [],
      synonyms: [],
      antonyms: [],
      examples: [],
      tags: ['Custom'],
      sourceTopicIds: [],
      custom: true,
    });
    useProgressStore.getState().addCustomVocabularyPractice({
      id: 'custom-practice:offlinelatency:1',
      vocabularyId: 'custom:offlinelatency',
      vietnamese: 'Độ trễ đang quá cao.',
      canonicalAnswer: 'The offline-latency is too high.',
      acceptedAnswers: ['The offline-latency is too high.'],
      naturalAlternatives: [],
      targetExpressions: ['offline-latency'],
      grammarFocus: [],
      level: 'A2',
      custom: true,
    });
    render(
      <MemoryRouter
        initialEntries={[
          '/vocabulary/custom%3Aofflinelatency/practice?sense=custom%3Aofflinelatency%3Asense-1',
        ]}
      >
        <Routes>
          <Route path="/vocabulary/:vocabularyId/practice" element={<VocabularyPracticePage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(
      await screen.findByRole('heading', { name: 'Luyện “offline-latency”' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Bắt đầu luyện/ }));
    expect(screen.getByText('Practice 1 / 1')).toBeInTheDocument();
  });

  it('shows AI analysis and fills the existing editable draft without saving automatically', async () => {
    const generated = {
      vietnameseMeaning: 'quá thân thiết với ai đó', type: 'phrase' as const,
      partOfSpeech: 'verb phrase', definition: 'To become closer than appropriate.',
      ipa: { american: '/ɡɛt tuː kloʊs/' }, grammaticalExplanation: 'get + too + adjective + to + someone',
      usageNote: 'Dùng trong giao tiếp.', examples: Array.from({ length: 5 }, (_unused, index) => ({ english: `Example ${index + 1}.`, vietnamese: `Ví dụ ${index + 1}.`, context: `Ngữ cảnh ${index + 1}.`, acceptedAnswers: [
        { text: `Example ${index + 1}.`, source: 'reference' as const, meaning: 'Reference answer.' },
        { text: `Alternative example ${index + 1}.`, source: 'ai_generated' as const, meaning: 'Equivalent expression.' },
      ] })),
    };
    const analyze = vi.spyOn(aiVocabulary, 'analyzeVocabularyWithAI').mockResolvedValue(generated);
    render(<MemoryRouter initialEntries={['/vocabulary/custom']}><Routes><Route path="/vocabulary/custom" element={<AddCustomVocabularyPage />} /><Route path="/vocabulary/:vocabularyId" element={<VocabularyDetailPage />} /></Routes></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('Vocabulary'), { target: { value: 'Get too close to someone' } });
    fireEvent.change(screen.getByLabelText('Mức từ vựng'), { target: { value: 'B2' } });
    fireEvent.change(screen.getByLabelText('Giọng phát âm'), { target: { value: 'british' } });
    fireEvent.click(screen.getByRole('button', { name: /Phân tích bằng AI/ }));
    expect(analyze).toHaveBeenCalledWith({ term: 'Get too close to someone', level: 'B2', dialect: 'british' });
    expect(await screen.findByText(/Đã phân tích bằng AI/)).toBeInTheDocument();
    expect(screen.getByLabelText('Vietnamese meaning')).toHaveValue(generated.vietnameseMeaning);
    expect(screen.getByLabelText('Definition in English')).toHaveValue(generated.definition);
    expect(screen.getByLabelText('Grammatical explanation')).toHaveValue(generated.grammaticalExplanation);
    expect(screen.getByLabelText('Note / usage note (Vietnamese)')).toHaveValue(generated.usageNote);
    expect(screen.getByLabelText('English sentence 5')).toHaveValue('Example 5.');
    expect(useProgressStore.getState().customVocabulary).toHaveLength(0);
    fireEvent.change(screen.getByLabelText('Vietnamese meaning'), { target: { value: 'đã chỉnh sửa' } });
    expect(screen.getByLabelText('Vietnamese meaning')).toHaveValue('đã chỉnh sửa');
    fireEvent.click(screen.getByRole('button', { name: 'Lưu từ' }));
    expect(await screen.findByRole('heading', { name: 'Get too close to someone' })).toBeInTheDocument();
    expect(useProgressStore.getState().customVocabulary[0]?.examples[0]?.acceptedAnswers).toHaveLength(2);
  });

  it('asks before replacing an existing editable draft during AI re-analysis', async () => {
    const generated = { vietnameseMeaning: 'mới', type: 'phrase' as const, partOfSpeech: 'phrase', definition: 'New.', ipa: { american: '/nuː/' }, grammaticalExplanation: 'New grammar.', usageNote: 'New usage.', examples: Array.from({ length: 5 }, (_unused, index) => ({ english: `New ${index}.`, vietnamese: `Mới ${index}.`, context: 'Mới.' })) };
    vi.spyOn(aiVocabulary, 'analyzeVocabularyWithAI').mockResolvedValue(generated);
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<MemoryRouter initialEntries={['/vocabulary/custom']}><Routes><Route path="/vocabulary/custom" element={<AddCustomVocabularyPage />} /></Routes></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('Vocabulary'), { target: { value: 'close' } });
    fireEvent.change(screen.getByLabelText('Vietnamese meaning'), { target: { value: 'my own draft' } });
    fireEvent.click(screen.getByRole('button', { name: /Phân tích bằng AI/ }));
    expect(confirm).toHaveBeenCalled();
    expect(aiVocabulary.analyzeVocabularyWithAI).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Vietnamese meaning')).toHaveValue('my own draft');
  });
});
