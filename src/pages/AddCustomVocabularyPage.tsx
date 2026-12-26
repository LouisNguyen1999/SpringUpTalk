import { ArrowLeft, CloudDownload, LoaderCircle, Save, Sparkles, Trash2, WifiOff } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { vocabularyIndex, vocabularyRepository } from '../data/vocabulary/vocabulary-repository';
import {
  lookupVocabularyOnline,
  VocabularyLookupError,
  type VocabularyLevelChoice,
  type VocabularyLookupBundle,
} from '../services/vocabulary-lookup';
import { useProgressStore } from '../store/progress-store';
import { analyzeVocabularyWithAI, mapAIType, type PronunciationDialect } from '../services/ai-vocabulary-analysis';
import type { Difficulty, VocabularyEntry, VocabularyExample, VocabularyType } from '../types/domain';
import { normalizeSearchText, normalizeVocabularyIdentityKey } from '../utils/search';

function useOnlineStatus() {
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return online;
}

const EMPTY_EXAMPLES = 5;

function emptyExamples(term: string): VocabularyExample[] {
  return Array.from({ length: EMPTY_EXAMPLES }, (_unused, index) => ({
    id: `draft:${normalizeVocabularyIdentityKey(term) || 'vocabulary'}:${index + 1}`,
    english: '',
    vietnamese: '',
  }));
}

function errorMessage(error: unknown) {
  if (!(error instanceof VocabularyLookupError)) {
    return 'Không thể kết nối nguồn tra cứu. Hãy thử lại hoặc tiếp tục nhập thủ công.';
  }
  switch (error.code) {
    case 'offline':
      return 'Bạn đang offline. Thông tin đã nhập được giữ lại; hãy nhập nghĩa thủ công để lưu.';
    case 'timeout':
      return 'Nguồn tra cứu phản hồi quá chậm. Thông tin đã nhập được giữ lại để bạn nhập thủ công.';
    case 'rate-limited':
      return 'Nguồn từ điển đang giới hạn yêu cầu. Hãy thử lại sau hoặc tiếp tục nhập thủ công.';
    case 'no-result':
      return `${error.message} Bạn vẫn có thể nhập nghĩa và ví dụ thủ công.`;
    default:
      return `${error.message} Bạn có thể nhập thông tin thủ công.`;
  }
}

export default function AddCustomVocabularyPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { customVocabulary, addCustomVocabulary, updateCustomVocabulary, addVocabulary, addCustomVocabularyPractice } =
    useProgressStore();
  const editId = params.get('edit') ?? undefined;
  const online = useOnlineStatus();
  const [term, setTerm] = useState(params.get('term') ?? '');
  const [meaning, setMeaning] = useState('');
  const [type, setType] = useState<VocabularyType>('word');
  const [note, setNote] = useState('');
  const [grammarExplanation, setGrammarExplanation] = useState('');
  const [definitionEnglish, setDefinitionEnglish] = useState('');
  const [partOfSpeech, setPartOfSpeech] = useState('');
  const [ipa, setIpa] = useState('');
  const [audioUrl, setAudioUrl] = useState('');
  const [examples, setExamples] = useState<VocabularyExample[]>(() => emptyExamples(params.get('term') ?? ''));
  const [level, setLevel] = useState<VocabularyLevelChoice>('mixed');
  const [dialect, setDialect] = useState<PronunciationDialect>('american');
  const [loading, setLoading] = useState(false);
  const [stage, setStage] = useState('');
  const [error, setError] = useState('');
  const [lookupMessage, setLookupMessage] = useState('');
  const [lookupBundle, setLookupBundle] = useState<VocabularyLookupBundle>();
  const [aiLoading, setAiLoading] = useState(false);
  const [aiMessage, setAiMessage] = useState('');
  const [aiError, setAiError] = useState('');
  const [aiGeneratedFields, setAiGeneratedFields] = useState<string[]>([]);
  const [saveError, setSaveError] = useState('');
  const [entryForEdit, setEntryForEdit] = useState<VocabularyEntry>();
  const [editLoading, setEditLoading] = useState(Boolean(editId));
  const existing = useMemo(() => {
    const identity = normalizeVocabularyIdentityKey(term);
    if (!identity) return undefined;
    return (
      customVocabulary.find((item) => item.id !== editId && normalizeVocabularyIdentityKey(item.term) === identity) ??
      vocabularyIndex.find((item) => item.id !== editId && normalizeVocabularyIdentityKey(item.term) === identity)
    );
  }, [customVocabulary, editId, term]);

  useEffect(() => {
    if (!editId) return;
    let active = true;
    const custom = customVocabulary.find((item) => item.id === editId);
    (custom ? Promise.resolve(custom) : vocabularyRepository.getById(editId)).then((entry) => {
      if (!active) return;
      setEditLoading(false);
      if (!entry) {
        setSaveError('Không tìm thấy vocabulary cần sửa.');
        return;
      }
      setEntryForEdit(entry);
      setTerm(entry.term);
      setMeaning(entry.meanings[0]?.meaning ?? '');
      setType(entry.type);
      setNote(entry.explanationVietnamese && entry.explanationVietnamese !== entry.meanings[0]?.meaning ? entry.explanationVietnamese : '');
      setGrammarExplanation(entry.meanings[0]?.explanationVietnamese ?? '');
      setDefinitionEnglish(entry.definitionEnglish ?? '');
      setPartOfSpeech(entry.partOfSpeech ?? '');
      setIpa(entry.ipa ?? '');
      setDialect(entry.pronunciationDialect ?? 'american');
      setAiGeneratedFields(entry.aiGeneratedFields ?? []);
      setAudioUrl(entry.pronunciationAudioUrl ?? '');
      setLevel(entry.cefr ?? 'mixed');
      setExamples([
        ...entry.examples,
        ...emptyExamples(entry.term).slice(entry.examples.length, Math.max(5, entry.examples.length)),
      ]);
    });
    return () => { active = false; };
  }, [customVocabulary, editId]);

  const openExisting = () => {
    if (!existing) return false;
    addVocabulary(existing.id, existing.id.startsWith('custom:') ? 'custom' : 'vocabulary-practice');
    navigate(`/vocabulary/${encodeURIComponent(existing.id)}`);
    return true;
  };

  const updateExample = (id: string, field: 'english' | 'vietnamese' | 'context', value: string) => {
    setExamples((current) => current.map((item) => item.id === id ? { ...item, [field]: value } : item));
  };

  const moveExample = (index: number, direction: -1 | 1) => {
    setExamples((current) => {
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= current.length) return current;
      const next = [...current];
      [next[index], next[nextIndex]] = [next[nextIndex]!, next[index]!];
      return next;
    });
  };

  const lookup = async () => {
    setError('');
    setLookupMessage('');
    setSaveError('');
    if (!term.trim()) {
      setError('Hãy nhập một từ hoặc cụm từ.');
      return;
    }
    if (!editId && openExisting()) return;
    if (editId && existing) {
      setError(`“${existing.term}” đã tồn tại. Hãy đổi expression trước khi tra cứu.`);
      return;
    }
    if (!online) {
      setError('Bạn đang offline. Có thể nhập nghĩa và ví dụ thủ công rồi lưu.');
      return;
    }
    setLoading(true);
    setStage('Đang tìm định nghĩa tiếng Anh…');
    try {
      const bundle = await lookupVocabularyOnline(term, {
        level,
        count: EMPTY_EXAMPLES,
        onStage: (nextStage) => {
          setStage({
            definition: 'Đang tra cứu định nghĩa và thông tin từ…',
            examples: 'Đang tìm ví dụ thực tế…',
            translation: 'Đang dịch các thông tin tìm được…',
          }[nextStage]);
        },
      });
      setLookupBundle(bundle);
      setMeaning(bundle.entry.meanings[0]?.meaning || bundle.entry.explanationVietnamese || meaning);
      setType(bundle.entry.type);
      setDefinitionEnglish(bundle.entry.definitionEnglish ?? definitionEnglish);
      setPartOfSpeech(bundle.entry.partOfSpeech ?? partOfSpeech);
      setIpa(bundle.entry.ipa ?? ipa);
      setAudioUrl(bundle.entry.pronunciationAudioUrl ?? audioUrl);
      if (bundle.entry.meanings[0]?.explanationVietnamese) {
        setGrammarExplanation(bundle.entry.meanings[0].explanationVietnamese);
      }
      setExamples((current) => {
        const next = [...current];
        let insertAt = 0;
        for (const fetched of bundle.entry.examples) {
          while (insertAt < next.length && (next[insertAt]?.english.trim() || next[insertAt]?.vietnamese.trim())) insertAt += 1;
          if (insertAt >= 5) break;
          next[insertAt] = { ...fetched, id: next[insertAt]?.id ?? fetched.id };
          insertAt += 1;
        }
        while (next.length < 5) next.push(emptyExamples(term)[next.length]!);
        return next;
      });
      setLookupMessage(
        bundle.status === 'translation-fallback'
          ? `Đã nhận được bản dịch toàn cụm từ ${bundle.translationProvider ?? bundle.providerUsed}; đây là kết quả dịch, không phải định nghĩa từ điển. Tìm thấy ${bundle.examplesRetrieved}/5 ví dụ.`
          : bundle.status === 'partial-lookup'
            ? `Chỉ tìm thấy thông tin cho một số thành phần từ ${bundle.providerUsed}; chưa có định nghĩa xác minh cho toàn cụm. Tìm thấy ${bundle.examplesRetrieved}/5 ví dụ.`
          : `Đã tìm thấy định nghĩa từ ${bundle.providerUsed} và ${bundle.examplesRetrieved}/5 ví dụ từ nguồn công khai. Bạn có thể sửa từng trường trước khi lưu.`,
      );
      if (!bundle.entry.meanings[0]?.meaning && !bundle.entry.explanationVietnamese) {
        setError('Đã tìm thấy định nghĩa tiếng Anh nhưng dịch vụ dịch chưa trả nghĩa tiếng Việt. Hãy nhập nghĩa thủ công trước khi lưu.');
      }
    } catch (lookupError) {
      setLookupBundle(undefined);
      setError(errorMessage(lookupError));
    } finally {
      setLoading(false);
      setStage('');
    }
  };

  const analyzeWithAI = async () => {
    setAiError('');
    setAiMessage('');
    if (!term.trim()) {
      setAiError('Hãy nhập một từ hoặc cụm từ trước khi phân tích.');
      return;
    }
    const hasDraft = Boolean(meaning.trim() || definitionEnglish.trim() || grammarExplanation.trim() || note.trim() || examples.some((item) => item.english.trim() || item.vietnamese.trim()));
    if (hasDraft && !window.confirm('Phân tích lại sẽ thay thế các trường bản nháp hiện tại. Bạn có muốn tiếp tục?')) return;
    setAiLoading(true);
    try {
      const result = await analyzeVocabularyWithAI({ term: term.trim(), level, dialect });
      setMeaning(result.vietnameseMeaning);
      setType(mapAIType(result.type));
      setPartOfSpeech(result.partOfSpeech);
      setDefinitionEnglish(result.definition);
      setIpa(result.ipa[dialect] ?? result.ipa.american ?? result.ipa.british ?? '');
      setDialect(dialect);
      setGrammarExplanation(result.grammaticalExplanation);
      setNote(result.usageNote);
      setExamples(result.examples.map((example, index) => ({
        id: `ai-draft:${normalizeVocabularyIdentityKey(term)}:${index + 1}`,
        english: example.english,
        vietnamese: example.vietnamese,
        context: example.context,
        acceptedAnswers: example.acceptedAnswers,
      })));
      setAiGeneratedFields(['vietnameseMeaning', 'type', 'partOfSpeech', 'definitionEnglish', 'ipa', 'grammaticalExplanation', 'usageNote', 'examples']);
      setAiMessage('Đã phân tích bằng AI và điền vào bản nháp. Hãy kiểm tra, chỉnh sửa rồi tự lưu. Nội dung AI chưa được xác minh từ nguồn công khai.');
    } catch (analysisError) {
      setAiError(analysisError instanceof Error ? analysisError.message : 'Không thể phân tích bằng AI.');
    } finally {
      setAiLoading(false);
    }
  };

  const save = () => {
    setError('');
    setSaveError('');
    if (!term.trim() || !meaning.trim()) {
      setSaveError('Hãy nhập từ và nghĩa tiếng Việt trước khi lưu.');
      return;
    }
    if (examples.some((item) => Boolean(item.english.trim()) !== Boolean(item.vietnamese.trim()))) {
      setSaveError('Mỗi ví dụ cần có cả câu tiếng Anh và bản dịch tiếng Việt. Hãy bổ sung hoặc xóa ví dụ chưa hoàn chỉnh.');
      return;
    }
    if (existing) {
      setSaveError(`“${existing.term}” đã tồn tại. Không thể lưu thành vocabulary trùng.`);
      return;
    }
    if (!editId && openExisting()) return;
    if (editId && !entryForEdit) {
      setSaveError('Chưa tải được vocabulary cần sửa.');
      return;
    }
    const id = editId ?? `custom:${normalizeVocabularyIdentityKey(term)}`;
    const savedExamples = [
      ...examples
        .filter((item) => item.english.trim())
        .map((item, index) => ({
          ...item,
          id: item.id.startsWith('draft:') ? `${id}:example-${index + 1}` : item.id,
          english: item.english.trim(),
          vietnamese: item.vietnamese.trim(),
        })),
    ];
    const selectedCefr: Difficulty | undefined = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'].includes(level)
      ? level as Difficulty
      : undefined;
    const sourceMeanings = entryForEdit?.meanings.length ? entryForEdit.meanings : lookupBundle?.entry.meanings;
    const savedMeanings = sourceMeanings?.length
      ? sourceMeanings.map((item, index) => index === 0
        ? { ...item, meaning: meaning.trim(), partOfSpeech: partOfSpeech.trim() || item.partOfSpeech, explanationVietnamese: grammarExplanation.trim() || undefined }
        : item)
      : [{
          id: `${id}:sense-1`,
          partOfSpeech: partOfSpeech.trim() || type,
          meaning: meaning.trim(),
          explanationVietnamese: grammarExplanation.trim() || undefined,
        }];
    const updates = {
      term: term.trim(),
      normalizedTerm: normalizeSearchText(term),
      type,
      partOfSpeech: partOfSpeech.trim() || undefined,
      ipa: ipa.trim() || undefined,
      pronunciationDialect: ipa.trim() ? dialect : undefined,
      pronunciationAudioUrl: audioUrl.trim() || undefined,
      meanings: savedMeanings,
      definitionEnglish: definitionEnglish.trim() || undefined,
      explanationVietnamese: note.trim() || undefined,
      collocations: entryForEdit?.collocations ?? lookupBundle?.entry.collocations ?? [],
      phrases: entryForEdit?.phrases ?? lookupBundle?.entry.phrases ?? [],
      wordFamily: entryForEdit?.wordFamily ?? lookupBundle?.entry.wordFamily ?? [],
      synonyms: entryForEdit?.synonyms ?? lookupBundle?.entry.synonyms ?? [],
      antonyms: entryForEdit?.antonyms ?? lookupBundle?.entry.antonyms ?? [],
      examples: savedExamples,
      cefr: selectedCefr,
      tags: Array.from(new Set([...(entryForEdit?.tags ?? []), ...(lookupBundle?.entry.tags ?? []), 'Custom'])),
      sourceReferences: Array.from(new Map([...(entryForEdit?.sourceReferences ?? []), ...(lookupBundle?.entry.sourceReferences ?? [])].map((source) => [source.url, source])).values()),
      lookupUpdatedAt: lookupBundle?.entry.lookupUpdatedAt ?? entryForEdit?.lookupUpdatedAt,
      aiGeneratedFields: aiGeneratedFields.length ? aiGeneratedFields : entryForEdit?.aiGeneratedFields,
    };
    if (editId && entryForEdit) {
      updateCustomVocabulary(id, updates, entryForEdit);
    } else {
      addCustomVocabulary({
        ...updates,
        id,
        sourceTopicIds: [],
        custom: true,
      });
    }
    if (lookupBundle && !editId) {
      lookupBundle.practice
        .filter((item) => savedExamples.some((saved) => saved.english === item.canonicalAnswer))
        .forEach(addCustomVocabularyPractice);
    }
    if (!editId) addVocabulary(id, lookupBundle ? 'online-lookup' : 'custom');
    navigate(`/vocabulary/${encodeURIComponent(id)}`);
  };

  return (
    <div className="page custom-vocabulary-page">
      <Link className="text-link" to="/vocabulary">
        <ArrowLeft size={16} /> Quay lại
      </Link>
      <p className="eyebrow">Flexible Vocabulary</p>
      <h1>{editId ? 'Chỉnh sửa vocabulary' : '+ Thêm từ mới'}</h1>
      <p className="subhead">
        {editId ? 'Sửa thông tin đã lưu. Tra cứu online chỉ cập nhật bản nháp; thay đổi chỉ được lưu khi bạn chọn Lưu thay đổi.' : 'Tra cứu từ đơn hoặc cụm từ. Kết quả từ điển và ví dụ công khai được ghi nguồn, bạn có thể sửa trước khi lưu.'}
      </p>

      {editLoading && <p className="lookup-progress" role="status">Đang tải vocabulary…</p>}

      {!online && (
        <div className="offline-vocabulary-notice" role="status">
          <WifiOff size={19} />
          <span>Bạn đang offline. Thông tin đã nhập vẫn được giữ để thêm từ thủ công.</span>
        </div>
      )}

      <section className="card vocabulary-lookup-form form-stack">
        <label>
          Vocabulary
          <input
            aria-label="Vocabulary"
            value={term}
            onChange={(event) => {
              setTerm(event.target.value);
              setLookupBundle(undefined);
              setLookupMessage('');
              if (!editId) setExamples(emptyExamples(event.target.value));
            }}
            placeholder="look forward to"
            autoFocus
          />
        </label>
        {existing && (
          <div className="existing-vocabulary-notice" role="status">
            <b>“{existing.term}” đã tồn tại.</b>
            <button className="btn btn-secondary" onClick={openExisting}>
              Mở vocabulary này
            </button>
          </div>
        )}
        <label>
          Mức từ vựng
          <select aria-label="Mức từ vựng" value={level} onChange={(event) => setLevel(event.target.value as VocabularyLevelChoice)}>
            <option value="A1">A1 · Beginner</option>
            <option value="A2">A2 · Elementary</option>
            <option value="B1">B1 · Intermediate</option>
            <option value="B2">B2 · Upper intermediate</option>
            <option value="C1">C1 · Advanced</option>
            <option value="C2">C2 · Proficiency</option>
            <option value="mixed">Mixed</option>
          </select>
        </label>
        <label>
          Giọng phát âm
          <select aria-label="Giọng phát âm" value={dialect} onChange={(event) => setDialect(event.target.value as PronunciationDialect)}>
            <option value="american">American English</option>
            <option value="british">British English</option>
          </select>
        </label>
        <small>Mức này được lưu cùng từ vựng. Ví dụ lấy từ nguồn công khai được giữ nguyên, không viết lại để khớp cấp độ.</small>
        <div className="inline-actions">
        <button className="btn btn-primary" onClick={lookup} disabled={loading || aiLoading || Boolean(existing) || !term.trim()}>
          {loading ? <><LoaderCircle className="spin" size={17} /> Đang tra cứu…</> : <><CloudDownload size={17} /> Tra cứu online và tạo 5 câu</>}
        </button>
        <button className="btn btn-secondary" onClick={analyzeWithAI} disabled={loading || aiLoading || Boolean(existing) || !term.trim()}>
          {aiLoading ? <><LoaderCircle className="spin" size={17} /> Đang phân tích…</> : <><Sparkles size={17} /> {aiGeneratedFields.length ? 'Phân tích lại bằng AI' : '✨ Phân tích bằng AI'}</>}
        </button>
        </div>
        {loading && <p className="lookup-progress" role="status" aria-live="polite">{stage}</p>}
        {aiLoading && <p className="lookup-progress" role="status" aria-live="polite">AI đang phân tích từ/cụm từ và tạo năm ví dụ phù hợp trình độ {level}…</p>}
        <small>
          Nguồn dùng: Free Dictionary API và Wiktionary cho định nghĩa; Tatoeba cho ví dụ; MyMemory cho bản dịch tiếng Việt. Ví dụ chỉ được đưa vào nếu có trong nguồn công khai.
        </small>
      </section>

      {lookupMessage && <p className="lookup-success" role="status">{lookupMessage}</p>}
      {aiMessage && <p className="lookup-success" role="status">✨ {aiMessage}</p>}
      {aiError && <p className="form-error" role="alert">{aiError}</p>}
      {lookupBundle && (
        <section className="card lookup-result-review" aria-label="Kết quả tra cứu">
          <h2>Kết quả để bạn kiểm tra</h2>
          {lookupBundle.entry.definitionEnglish
            ? <p><b>Định nghĩa tiếng Anh từ {lookupBundle.providerUsed}:</b> {lookupBundle.entry.definitionEnglish}</p>
            : <p><b>Bản dịch toàn cụm · {lookupBundle.translationProvider ?? lookupBundle.providerUsed}:</b> {lookupBundle.entry.explanationVietnamese}</p>}
          {lookupBundle.lookupExplanation && <p>{lookupBundle.lookupExplanation}</p>}
          {lookupBundle.expressionStructure && <div><b>Cấu trúc cụm từ (phân tích thành phần):</b><ul>{lookupBundle.expressionStructure.map((part) => <li key={part}>{part}</li>)}</ul></div>}
          {lookupBundle.componentAnalysis?.length ? <div><b>Thông tin từng thành phần (không phải định nghĩa đã xác minh của toàn cụm):</b><ul>{lookupBundle.componentAnalysis.map((part) => <li key={part}>{part}</li>)}</ul></div> : null}
          {lookupBundle.usageExplanation && <p><b>Gợi ý cách dùng:</b> {lookupBundle.usageExplanation}</p>}
          {lookupBundle.entry.ipa && <p><b>Phiên âm:</b> {lookupBundle.entry.ipa}</p>}
          {lookupBundle.entry.pronunciationAudioUrl && <audio controls preload="none" aria-label="Pronunciation" src={lookupBundle.entry.pronunciationAudioUrl} />}
          <p><b>Ví dụ lấy được:</b> {lookupBundle.examplesRetrieved}/5</p>
          <ul>
            {lookupBundle.entry.sourceReferences?.map((source) => (
              <li key={`${source.provider}-${source.url}`}>
                <a href={source.url} target="_blank" rel="noreferrer">{source.provider}</a>
                {source.license ? ` · ${source.license}` : ''}
              </li>
            ))}
          </ul>
          <small>Bản dịch tiếng Việt dùng dịch vụ MyMemory khi dịch vụ trả kết quả; hãy kiểm tra và sửa trước khi lưu.</small>
        </section>
      )}

      <div className="manual-divider"><span>hoặc nhập/chỉnh sửa thủ công</span></div>
      {aiGeneratedFields.length > 0 && <p className="lookup-success" role="status">Các trường có nhãn “AI tạo” là bản nháp do AI sinh; chúng không được xem là thông tin đã xác minh từ từ điển hay ví dụ công khai.</p>}
      <section className="card form-stack">
        <label>
          Vietnamese meaning {aiGeneratedFields.includes('vietnameseMeaning') && <small>· AI tạo</small>}
          <input aria-label="Vietnamese meaning" value={meaning} onChange={(event) => setMeaning(event.target.value)} placeholder="nghĩa do bạn xác nhận" />
        </label>
        <label>
          Type {aiGeneratedFields.includes('type') && <small>· AI tạo</small>}
          <select aria-label="Type" value={type} onChange={(event) => setType(event.target.value as VocabularyType)}>
            {['word', 'noun', 'verb', 'adjective', 'adverb', 'phrasal-verb', 'idiom', 'phrase', 'expression', 'collocation'].map((item) => <option key={item}>{item}</option>)}
          </select>
        </label>
        <label>
          Part of speech {aiGeneratedFields.includes('partOfSpeech') && <small>· AI tạo</small>}
          <input aria-label="Part of speech" value={partOfSpeech} onChange={(event) => setPartOfSpeech(event.target.value)} placeholder="verb, noun, phrase…" />
        </label>
        <label>
          Definition in English {aiGeneratedFields.includes('definitionEnglish') && <small>· AI tạo</small>}
          <textarea aria-label="Definition in English" value={definitionEnglish} onChange={(event) => setDefinitionEnglish(event.target.value)} />
        </label>
        <div className="practice-editor-row">
          <label>IPA {aiGeneratedFields.includes('ipa') && <small>· AI tạo</small>}<input aria-label="IPA" value={ipa} onChange={(event) => setIpa(event.target.value)} /></label>
          <label>Pronunciation audio URL<input aria-label="Pronunciation audio URL" type="url" value={audioUrl} onChange={(event) => setAudioUrl(event.target.value)} /></label>
        </div>
        <label>
          Grammatical explanation {aiGeneratedFields.includes('grammaticalExplanation') && <small>· AI tạo</small>}
          <textarea aria-label="Grammatical explanation" value={grammarExplanation} onChange={(event) => setGrammarExplanation(event.target.value)} placeholder="Cấu trúc hoặc lưu ý ngữ pháp…" />
        </label>
        <label>
          Note / usage note (Vietnamese) {aiGeneratedFields.includes('usageNote') && <small>· AI tạo</small>}
          <textarea aria-label="Note / usage note (Vietnamese)" value={note} onChange={(event) => setNote(event.target.value)} placeholder="Cách dùng hoặc ghi chú…" />
        </label>
        <section className="lookup-example-editor" aria-label="Five editable example slots">
          <h2>Ví dụ câu · {examples.length} câu</h2>
          <p>{aiGeneratedFields.includes('examples') ? 'Ví dụ AI tạo · chưa được xác minh từ Tatoeba hoặc từ điển.' : 'Ví dụ lấy từ nguồn công khai được ghi nguồn; ô trống không được tự bịa.'}</p>
          {examples.map((item, index) => (
            <article className="lookup-example-row" key={item.id}>
              <header><b>Ví dụ {index + 1}{aiGeneratedFields.includes('examples') ? ' · AI tạo' : ''}</b>{item.sourceReferences?.[0] && <a href={item.sourceReferences[0].url} target="_blank" rel="noreferrer">Nguồn: {item.sourceReferences[0].provider}</a>}</header>
              <label>English sentence<textarea aria-label={`English sentence ${index + 1}`} value={item.english} onChange={(event) => updateExample(item.id, 'english', event.target.value)} /></label>
              <label>Vietnamese translation<textarea aria-label={`Vietnamese translation ${index + 1}`} value={item.vietnamese} onChange={(event) => updateExample(item.id, 'vietnamese', event.target.value)} /></label>
              <label>Context / usage<textarea aria-label={`Example context ${index + 1}`} value={item.context ?? ''} onChange={(event) => updateExample(item.id, 'context', event.target.value)} /></label>
              <div className="inline-actions">
                <button className="btn btn-secondary" type="button" onClick={() => moveExample(index, -1)} disabled={index === 0}>Di chuyển lên</button>
                <button className="btn btn-secondary" type="button" onClick={() => moveExample(index, 1)} disabled={index === examples.length - 1}>Di chuyển xuống</button>
              </div>
              <button className="btn btn-secondary" type="button" onClick={() => { updateExample(item.id, 'english', ''); updateExample(item.id, 'vietnamese', ''); }} disabled={!item.english && !item.vietnamese}>
                <Trash2 size={15} /> Xóa ví dụ {index + 1}
              </button>
              <button className="btn btn-secondary" type="button" onClick={() => setExamples((current) => current.filter((exampleItem) => exampleItem.id !== item.id))}>
                Gỡ ô ví dụ
              </button>
            </article>
          ))}
          {examples.length < 5 && <button className="btn btn-secondary" type="button" onClick={() => setExamples((current) => [...current, { id: `draft:${normalizeVocabularyIdentityKey(term)}:${Date.now()}`, english: '', vietnamese: '' }])}>+ Thêm ví dụ</button>}
        </section>
        {error && <p className="form-error" role="alert">{error}</p>}
        {saveError && <p className="form-error" role="alert">{saveError}</p>}
        <div className="inline-actions">
          {editId && <Link className="btn btn-secondary" to={`/vocabulary/${encodeURIComponent(editId)}`}>Hủy</Link>}
          <button className="btn btn-primary" onClick={save} disabled={loading || editLoading || Boolean(existing)}>
            <Save size={17} /> {editId ? 'Lưu thay đổi' : 'Lưu từ'}
          </button>
        </div>
      </section>
    </div>
  );
}
