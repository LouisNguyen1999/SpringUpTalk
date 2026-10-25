import { ArrowRight, BookOpenText, LockKeyhole, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ProgressBar } from '../components/common/ProgressBar';
import { LONG_FORM_TARGETS, longFormTopics, topicsInCategory } from '../data/long-form/catalog';
import type { LongFormCategory } from '../data/long-form/types';
import { longFormTopicStatus } from '../engine/long-form/progression';
import { useProgressStore } from '../store/progress-store';

const categories: Array<{ id: LongFormCategory; title: string; description: string }> = [
  { id: 'it', title: 'IT presentations', description: 'Technical presentations, career stories, and clear explanations of engineering work.' },
  { id: 'daily-life', title: 'Daily life', description: 'Routines, relationships, health, money, travel, and personal goals.' },
  { id: 'stories-society', title: 'Stories and society', description: 'Narratives, social situations, education, culture, science, and personal development.' },
];

export default function LongFormPage() {
  const progress = useProgressStore((state) => state.longFormProgress);
  const [category, setCategory] = useState<LongFormCategory | 'all'>('all');
  const [search, setSearch] = useState('');
  const filtered = useMemo(() => longFormTopics.filter((topic) =>
    (category === 'all' || topic.category === category)
      && `${topic.title} ${topic.description} ${topic.subcategory}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())), [category, search]);
  const completed = longFormTopics.filter((topic) => progress[topic.id]?.runs.at(-1)?.completedAt).length;
  const published = longFormTopics.length;

  return <div className="page long-form-page">
    <p className="eyebrow">Vietnamese-first long-form practice</p>
    <h1>Build confidence with complete English lessons.</h1>
    <p className="subhead">Practise a long Vietnamese text in short aligned segments. English stays hidden until you pass a segment or use all three attempts. Progress is saved on this device.</p>
    <section className="card long-form-overview">
      <BookOpenText size={25} />
      <div><b>{published} complete lessons available · {completed} completed</b><p>Curriculum target: 30 IT, 30 daily-life, and 100 stories-and-society topics. Lessons are being added in validated batches.</p></div>
      <ProgressBar value={completed} max={published || 1} />
    </section>
    <div className="long-form-filters" role="group" aria-label="Filter lesson category">
      <button className={category === 'all' ? 'active' : ''} onClick={() => setCategory('all')}>All categories</button>
      {categories.map((item) => <button key={item.id} className={category === item.id ? 'active' : ''} onClick={() => setCategory(item.id)}>{item.title}</button>)}
    </div>
    <label className="long-form-search"><Search size={17} /><span className="sr-only">Search lessons</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search available lessons" /></label>
    {categories.filter((item) => category === 'all' || item.id === category).map((item) => {
      const topics = topicsInCategory(item.id).filter((topic) => filtered.some((candidate) => candidate.id === topic.id));
      if (!topics.length) return null;
      const categoryTopics = topicsInCategory(item.id);
      return <section className="long-form-category" key={item.id}>
        <header><div><h2>{item.title}</h2><p>{item.description}</p></div><span>{topics.length}/{LONG_FORM_TARGETS[item.id]} complete lessons published</span></header>
        <div className="long-form-topic-grid">{topics.map((topic) => {
          const saved = progress[topic.id]?.runs.at(-1);
          const done = Object.values(saved?.segments ?? {}).filter((segment) => segment.passed || segment.revealedAfterLimit).length;
          const status = longFormTopicStatus(topic, categoryTopics, progress);
          return <article className={`long-form-topic-card card ${status}`} key={topic.id}>
            <div className="long-form-topic-meta"><span>{topic.level}</span><span>{topic.subcategory}</span><span>{topic.estimatedMinutes} min</span></div>
            <h3>{topic.title}</h3><p>{topic.description}</p>
            <ul>{topic.objectives.map((objective) => <li key={objective}>{objective}</li>)}</ul>
            <div className="long-form-topic-progress"><span>{done}/{topic.segmentCount} segments completed</span><ProgressBar value={done} max={topic.segmentCount} /></div>
            {status === 'locked' ? <span className="long-form-locked"><LockKeyhole size={15} /> Complete the previous lesson in this category</span> : <Link className="btn btn-secondary" to={`/long-form/${topic.id}`}>{status === 'completed' ? 'Review lesson' : status === 'in-progress' ? 'Resume lesson' : 'Start lesson'} <ArrowRight size={16} /></Link>}
          </article>;
        })}</div>
      </section>;
    })}
  </div>;
}
