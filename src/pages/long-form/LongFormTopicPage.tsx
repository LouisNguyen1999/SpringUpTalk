import { ArrowLeft, ArrowRight, CheckCircle2, Mic, PenLine, RotateCcw } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ProgressBar } from '../../components/common/ProgressBar';
import { loadLongFormLesson, topicsInCategory } from '../../data/long-form/catalog';
import type { LongFormLesson } from '../../data/long-form/types';
import { compareLongFormSpeech, compareLongFormWriting, isLongFormTopicCompleted, longFormTopicStatus, nextLongFormSegmentIndex } from '../../engine/long-form/progression';
import { useProgressStore } from '../../store/progress-store';
import type { ITEnglishAttemptResult, ITEnglishMode } from '../../types/domain';

interface RecognitionEvent extends Event { results: ArrayLike<ArrayLike<{ transcript: string }>> }
interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: RecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
}

function recognitionConstructor(): (new () => RecognitionLike) | undefined {
  const browser = window as Window & { SpeechRecognition?: new () => RecognitionLike; webkitSpeechRecognition?: new () => RecognitionLike };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}

const emptyResult: ITEnglishAttemptResult = { passed: false, similarity: 0, coverage: 0, feedback: '', corrections: [] };

export default function LongFormTopicPage() {
  const { topicId = '' } = useParams();
  const savedProgress = useProgressStore((state) => state.longFormProgress);
  const startTopic = useProgressStore((state) => state.startLongFormTopic);
  const replayTopic = useProgressStore((state) => state.replayLongFormTopic);
  const recordAttempt = useProgressStore((state) => state.recordLongFormAttempt);
  const [lesson, setLesson] = useState<LongFormLesson>();
  const [failedTopicId, setFailedTopicId] = useState<string>();
  const [mode, setMode] = useState<ITEnglishMode>('speaking');
  const [draft, setDraft] = useState('');
  const [attempt, setAttempt] = useState<ITEnglishAttemptResult>();
  const [transcript, setTranscript] = useState('');
  const [speechError, setSpeechError] = useState('');
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const [heldSegmentId, setHeldSegmentId] = useState<string>();
  const inFlight = useRef(false);
  const progress = savedProgress[topicId];
  const run = progress?.runs.at(-1);

  useEffect(() => {
    let active = true;
    void loadLongFormLesson(topicId).then((loaded) => {
      if (!active) return;
      setLesson(loaded);
      setHeldSegmentId(undefined); setAttempt(undefined); setDraft(''); setTranscript(''); setSpeechError('');
      if (loaded) startTopic(loaded.id);
    }).catch(() => {
      if (active) setFailedTopicId(topicId);
    });
    return () => { active = false; };
  }, [topicId, startTopic]);

  const categoryTopics = lesson ? topicsInCategory(lesson.category) : [];
  const status = lesson ? longFormTopicStatus(lesson, categoryTopics, savedProgress) : 'locked';
  const nextIndex = lesson ? nextLongFormSegmentIndex(lesson.segments, progress) : -1;
  const heldIndex = lesson && heldSegmentId ? lesson.segments.findIndex((segment) => segment.id === heldSegmentId) : -1;
  const segmentIndex = heldIndex >= 0 ? heldIndex : nextIndex;
  const current = lesson && segmentIndex >= 0 ? lesson.segments[segmentIndex] : undefined;
  const currentProgress = current ? run?.segments[current.id] : undefined;
  const hasAnswer = Boolean(currentProgress?.passed || currentProgress?.revealedAfterLimit);
  const complete = Boolean(lesson && progress && isLongFormTopicCompleted(lesson, savedProgress, lesson.segments.length));
  const completedSegments = Object.values(run?.segments ?? {}).filter((item) => item.passed || item.revealedAfterLimit).length;
  const attemptsTotal = Object.values(run?.segments ?? {}).reduce((total, item) => total + item.attemptCount, 0);
  const recognitionAvailable = typeof window !== 'undefined' && Boolean(recognitionConstructor());
  const displayedAttempt = attempt ?? (currentProgress ? {
    ...emptyResult,
    passed: currentProgress.passed,
    similarity: currentProgress.latestSimilarity,
    feedback: currentProgress.latestResult,
  } : undefined);

  function saveResult(selectedMode: ITEnglishMode, result: ITEnglishAttemptResult) {
    if (!lesson || !current || inFlight.current === false) return;
    const attemptNumber = (currentProgress?.attemptCount ?? 0) + 1;
    recordAttempt(lesson.id, current.id, segmentIndex, lesson.segments.length, selectedMode, result);
    setAttempt(result);
    if (result.passed || attemptNumber >= 3) setHeldSegmentId(current.id);
    inFlight.current = false;
    setBusy(false);
  }

  function startRecognition() {
    const Constructor = recognitionConstructor();
    if (!Constructor || !current || inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setListening(true); setSpeechError(''); setTranscript(''); setAttempt(undefined);
    const recognizer = new Constructor();
    recognizer.lang = 'en-US'; recognizer.interimResults = false; recognizer.maxAlternatives = 1;
    recognizer.onresult = (event) => {
      const recognized = event.results[0]?.[0]?.transcript ?? '';
      if (!recognized.trim()) {
        inFlight.current = false; setBusy(false); setListening(false);
        setSpeechError('No transcript was recognized, so this did not count as an attempt. Try again or use Writing.');
        return;
      }
      setTranscript(recognized);
      saveResult('speaking', compareLongFormSpeech(current, recognized));
    };
    recognizer.onerror = (event) => { setSpeechError(`Speech recognition could not complete (${event.error}). This did not count as an attempt.`); inFlight.current = false; setBusy(false); setListening(false); };
    recognizer.onend = () => { setListening(false); inFlight.current = false; setBusy(false); };
    try { recognizer.start(); } catch { setSpeechError('Speech recognition could not start. This did not count as an attempt. Use Writing instead.'); inFlight.current = false; setBusy(false); setListening(false); }
  }

  function submitWriting(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!current || inFlight.current || !draft.trim()) return;
    inFlight.current = true; setBusy(true);
    saveResult('writing', compareLongFormWriting(current, draft));
  }

  if (!lesson || lesson.id !== topicId) {
    if (failedTopicId === topicId) return <div className="page narrow"><h1>Lesson not found</h1><Link className="back-link" to="/long-form"><ArrowLeft size={16} /> All lessons</Link></div>;
    return <div className="page-loader" role="status">Loading lesson…</div>;
  }
  if (status === 'locked') return <div className="page narrow"><Link className="back-link" to="/long-form"><ArrowLeft size={16} /> All lessons</Link><section className="card"><h1>This lesson is locked</h1><p>Complete the previous lesson in this category first.</p></section></div>;

  if (complete && heldIndex < 0) return <main className="page long-form-review">
    <Link to="/long-form" className="back-link"><ArrowLeft size={17} /> All lessons</Link>
    <p className="eyebrow">Lesson complete · {lesson.level}</p><h1>{lesson.title}</h1>
    <section className="card long-form-review-summary"><CheckCircle2 size={27} /><div><b>{completedSegments}/{lesson.segments.length} segments completed</b><p>{attemptsTotal} evaluated submissions in this practice run. Segments revealed after three failures count as completed.</p></div></section>
    <section className="card long-form-review-text"><h2>Vietnamese source</h2>{lesson.segments.map((segment) => <p key={segment.id} lang="vi">{segment.vietnamese}</p>)}</section>
    <section className="card long-form-review-text"><h2>English translation</h2>{lesson.segments.map((segment) => <p key={segment.id} lang="en">{segment.english}</p>)}</section>
    <section className="card long-form-vocabulary"><h2>Useful vocabulary and phrases</h2><dl>{lesson.vocabulary.map((item) => <div key={item.phrase}><dt>{item.phrase}</dt><dd>{item.meaning}<br /><span lang="en">{item.example}</span></dd></div>)}</dl></section>
    <button className="btn btn-primary" onClick={() => { replayTopic(lesson.id); setHeldSegmentId(undefined); setAttempt(undefined); setDraft(''); setTranscript(''); }}><RotateCcw size={17} /> Practice this lesson again</button>
  </main>;

  return <div className="page long-form-practice">
    <Link to="/long-form" className="back-link"><ArrowLeft size={17} /> All lessons</Link>
    <header className="long-form-heading"><div><p className="eyebrow">{lesson.subcategory} · {lesson.level}</p><h1>{lesson.title}</h1><p>{lesson.description}</p></div><span className="tag">{lesson.estimatedMinutes} min</span></header>
    <section className="card long-form-objectives"><b>Learning objectives</b><ul>{lesson.objectives.map((objective) => <li key={objective}>{objective}</li>)}</ul><div><span>{completedSegments}/{lesson.segments.length} segments completed</span><ProgressBar value={completedSegments} max={lesson.segments.length} /></div></section>
    <section className="card long-form-source" aria-label="Vietnamese source text"><h2>Vietnamese source</h2>{lesson.segments.map((segment, index) => {
      const saved = run?.segments[segment.id];
      const revealed = Boolean(saved?.passed || saved?.revealedAfterLimit);
      return <article className={`long-form-source-segment ${segment.id === current?.id ? 'current' : ''}`} key={segment.id}>
        <b>Part {index + 1}</b><p lang="vi">{segment.vietnamese}</p>
        {revealed && <p className="long-form-answer" lang="en">{segment.english}</p>}
      </article>;
    })}</section>

    {current && <section className="card long-form-practice-card" aria-labelledby="long-form-practice-heading">
      <div className="long-form-segment-count"><span>Segment {segmentIndex + 1} of {lesson.segments.length}</span><b>Lần thử: {currentProgress?.attemptCount ?? 0}/3</b></div>
      <h2 id="long-form-practice-heading">Translate this segment into English</h2><p lang="vi" className="long-form-current-prompt">{current.vietnamese}</p>
      <div className="it-mode-tabs" role="tablist" aria-label="Practice mode"><button role="tab" aria-selected={mode === 'speaking'} className={mode === 'speaking' ? 'active' : ''} onClick={() => { setMode('speaking'); setAttempt(undefined); setSpeechError(''); setTranscript(''); }}><Mic size={17} /> Speaking</button><button role="tab" aria-selected={mode === 'writing'} className={mode === 'writing' ? 'active' : ''} onClick={() => { setMode('writing'); setAttempt(undefined); setSpeechError(''); setTranscript(''); }}><PenLine size={17} /> Writing</button></div>
      {mode === 'speaking' ? <div className="it-speaking-panel">
        {recognitionAvailable ? <><button type="button" className="btn btn-primary" disabled={busy} onClick={startRecognition}>{listening ? 'Listening…' : 'Start speaking'} <Mic size={17} /></button><p className="it-mode-note">This compares the recognized words with the target. It does not score pronunciation.</p></> : <p className="it-mode-note">Speech recognition is unavailable in this browser. You can practise aloud, or switch to Writing to record progress.</p>}
        {speechError && <p className="it-error" role="alert">{speechError}</p>}
        {transcript && hasAnswer && <p className="it-transcript"><b>Recognized transcript:</b> “{transcript}”</p>}
      </div> : <form className="it-writing-form" onSubmit={submitWriting}><label htmlFor="long-form-answer">Type the English translation</label><textarea id="long-form-answer" className="textarea" value={draft} onChange={(event) => setDraft(event.target.value)} rows={4} /><button className="btn btn-primary" type="submit" disabled={busy || !draft.trim()}>Check segment <ArrowRight size={17} /></button></form>}
      {displayedAttempt && <div className={`it-attempt-feedback ${hasAnswer && displayedAttempt.passed ? 'success' : 'retry'}`} role="status">
        <b>{currentProgress?.revealedAfterLimit ? 'Answer revealed' : displayedAttempt.passed ? 'Segment passed' : 'Try again'}</b>
        <p>{currentProgress?.revealedAfterLimit ? 'Bạn đã thử 3 lần. Đây là bản dịch tiếng Anh.' : displayedAttempt.passed ? 'Your translation matches the target.' : 'Check the meaning, word order, and missing or extra words. The answer remains hidden while retries are available.'}</p>
        {hasAnswer && <p className="long-form-answer" lang="en">{current.english}</p>}
        {hasAnswer ? <button className="btn btn-primary" onClick={() => { setHeldSegmentId(undefined); setAttempt(undefined); setDraft(''); setTranscript(''); }}>Continue to next segment <ArrowRight size={17} /></button> : <small>You can switch modes without losing attempts.</small>}
      </div>}
    </section>}
  </div>;
}
