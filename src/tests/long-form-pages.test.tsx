import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import LongFormPage from '../pages/LongFormPage';
import LongFormTopicPage from '../pages/long-form/LongFormTopicPage';
import { loadLongFormLesson, longFormTopics } from '../data/long-form/catalog';
import { defaultProgress, useProgressStore } from '../store/progress-store';

beforeEach(() => {
  localStorage.clear();
  useProgressStore.setState(defaultProgress);
});

afterEach(() => {
  Reflect.deleteProperty(window, 'SpeechRecognition');
  Reflect.deleteProperty(window, 'webkitSpeechRecognition');
});

function renderTopic(topicId = longFormTopics[0]!.id) {
  return render(<MemoryRouter initialEntries={[`/long-form/${topicId}`]}><Routes><Route path="/long-form/:topicId" element={<LongFormTopicPage />} /></Routes></MemoryRouter>);
}

function installRecognition(transcript: string, error?: string) {
  class MockRecognition {
    lang = '';
    interimResults = false;
    maxAlternatives = 1;
    onresult: ((event: never) => void) | null = null;
    onerror: ((event: { error: string }) => void) | null = null;
    onend: (() => void) | null = null;
    start() {
      if (error) this.onerror?.({ error });
      else this.onresult?.({ results: [[{ transcript }]] } as never);
    }
  }
  Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: MockRecognition });
}

describe('long-form learning screens', () => {
  it('lists categories, searchable lesson metadata, and the current published batch', async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><LongFormPage /></MemoryRouter>);
    expect(screen.getByText('6 complete lessons available · 0 completed')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'IT presentations' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Daily life' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stories and society' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Start lesson/i })).toHaveLength(3);
    await user.type(screen.getByRole('textbox', { name: 'Search lessons' }), 'rainstorm');
    expect(screen.getByRole('heading', { name: 'An Unexpected Rainstorm and a Helpful Stranger' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'A Typical Weekday and the Choices Behind It' })).not.toBeInTheDocument();
  });

  it('shows Vietnamese source but keeps all English segments out of the DOM until evaluated', async () => {
    const lesson = await loadLongFormLesson(longFormTopics[0]!.id);
    expect(lesson).toBeDefined();
    renderTopic(lesson!.id);
    expect(await screen.findByRole('heading', { name: lesson!.title })).toBeInTheDocument();
    expect(screen.getAllByText(lesson!.segments[0]!.vietnamese)).toHaveLength(2);
    for (const segment of lesson!.segments) expect(document.body.textContent).not.toContain(segment.english);
    expect(document.querySelector('#long-form-answer')).toBeNull();
  });

  it('reveals a correct writing answer and keeps the following segment hidden', async () => {
    const user = userEvent.setup();
    const lesson = (await loadLongFormLesson(longFormTopics[0]!.id))!;
    renderTopic(lesson.id);
    await screen.findByRole('heading', { name: lesson.title });
    await user.click(screen.getByRole('tab', { name: 'Writing' }));
    const input = screen.getByLabelText('Type the English translation');
    expect(input).toHaveValue('');
    await user.type(input, lesson.segments[0]!.english);
    await user.click(screen.getByRole('button', { name: /check segment/i }));
    expect(await screen.findByText('Segment passed')).toBeInTheDocument();
    expect(document.body.textContent).toContain(lesson.segments[0]!.english);
    expect(document.body.textContent).not.toContain(lesson.segments[1]!.english);
    await user.click(screen.getByRole('button', { name: /continue to next segment/i }));
    expect(screen.getByText('Segment 2 of 15')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(lesson.segments[1]!.english);
  });

  it('reveals a correct speech transcript and does not count recognition errors', async () => {
    const user = userEvent.setup();
    const lesson = (await loadLongFormLesson(longFormTopics[0]!.id))!;
    installRecognition(lesson.segments[0]!.english);
    const view = renderTopic(lesson.id);
    await screen.findByRole('heading', { name: lesson.title });
    await user.click(screen.getByRole('button', { name: /start speaking/i }));
    expect(await screen.findByText('Segment passed')).toBeInTheDocument();
    expect(document.body.textContent).toContain(lesson.segments[0]!.english);

    view.unmount();
    useProgressStore.setState(defaultProgress);
    installRecognition('', 'not-allowed');
    renderTopic(lesson.id);
    await screen.findByRole('heading', { name: lesson.title });
    await user.click(screen.getByRole('button', { name: /start speaking/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/did not count as an attempt/i);
    expect(screen.getByText('Lần thử: 0/3')).toBeInTheDocument();
  });

  it('shares attempts across modes and reveals only after the third failed evaluation', async () => {
    const user = userEvent.setup();
    const lesson = (await loadLongFormLesson(longFormTopics[0]!.id))!;
    renderTopic(lesson.id);
    await screen.findByRole('heading', { name: lesson.title });
    await user.click(screen.getByRole('tab', { name: 'Writing' }));
    let input = screen.getByLabelText('Type the English translation');
    await user.type(input, 'not the translation');
    await user.click(screen.getByRole('button', { name: /check segment/i }));
    expect(screen.getByText('Lần thử: 1/3')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(lesson.segments[0]!.english);
    await user.click(screen.getByRole('tab', { name: 'Speaking' }));
    await user.click(screen.getByRole('tab', { name: 'Writing' }));
    input = screen.getByLabelText('Type the English translation');
    await user.type(input, 'another incorrect answer');
    await user.click(screen.getByRole('button', { name: /check segment/i }));
    expect(screen.getByText('Lần thử: 2/3')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(lesson.segments[0]!.english);
    input = screen.getByLabelText('Type the English translation');
    await user.clear(input);
    await user.type(input, 'a third wrong answer');
    await user.click(screen.getByRole('button', { name: /check segment/i }));
    expect(await screen.findByText('Answer revealed')).toBeInTheDocument();
    expect(document.body.textContent).toContain(lesson.segments[0]!.english);
    expect(useProgressStore.getState().longFormProgress[lesson.id]!.runs[0]!.segments[lesson.segments[0]!.id]).toMatchObject({ attemptCount: 3, passed: false, revealedAfterLimit: true });
  });

  it('opens a bilingual review only after every segment is complete and preserves a replay run', async () => {
    const topic = longFormTopics[0]!;
    const lesson = (await loadLongFormLesson(topic.id))!;
    useProgressStore.getState().startLongFormTopic(topic.id);
    for (const segment of lesson.segments) {
      useProgressStore.getState().recordLongFormAttempt(topic.id, segment.id, segment.order - 1, lesson.segments.length, 'writing', {
        passed: true, similarity: 1, coverage: 1, feedback: 'Matched.', corrections: [],
      });
    }
    const user = userEvent.setup();
    renderTopic(topic.id);
    expect(await screen.findByRole('heading', { name: topic.title })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'English translation' })).toBeInTheDocument();
    expect(document.body.textContent).toContain(lesson.segments.at(-1)!.english);
    await user.click(screen.getByRole('button', { name: /practice this lesson again/i }));
    expect(useProgressStore.getState().longFormProgress[topic.id]!.runs).toHaveLength(2);
    expect(screen.getByText('Segment 1 of 15')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(lesson.segments[0]!.english);
  });
});
