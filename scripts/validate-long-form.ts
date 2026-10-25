import { longFormTopics, loadLongFormLesson, LONG_FORM_TARGETS } from '../src/data/long-form/catalog';
import { validateLongFormCurriculum } from '../src/engine/long-form/validation';

const requireFull = process.argv.includes('--complete');
const lessons = (await Promise.all(longFormTopics.map((topic) => loadLongFormLesson(topic.id))))
  .filter((lesson) => lesson !== undefined);
const errors = validateLongFormCurriculum(longFormTopics, lessons, requireFull);
if (errors.length) {
  console.error(errors.map((error) => `ERROR: ${error}`).join('\n'));
  process.exitCode = 1;
} else {
  const authored = Object.keys(LONG_FORM_TARGETS).map((category) => `${category}: ${longFormTopics.filter((topic) => topic.category === category).length}/${LONG_FORM_TARGETS[category as keyof typeof LONG_FORM_TARGETS]}`).join(', ');
  console.log(`Validated ${lessons.length} complete bilingual lessons (${authored}).`);
  if (lessons.length < 160) console.log(`INCOMPLETE CONTENT BATCHES: ${160 - lessons.length} lessons remain; use --complete to require all 160.`);
}
