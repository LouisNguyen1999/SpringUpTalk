# Long-form English curriculum

## Architecture

The existing 30-topic IT conversation module remains in `src/data/it-english` with its original IDs and progress map. Long-form lessons use a separate lightweight catalog at `src/data/long-form/catalog.ts`, bilingual lesson chunks under `src/data/long-form/lessons`, dedicated validation/progression functions, and a separate `longFormProgress` field in the existing Zustand store. Topic pages dynamically import their batch, so the overview does not load lesson text.

Each segment has a stable ID of the form `<topic-id>-sNN`, an explicit order, one Vietnamese prompt, one English target, and optional curated accepted answers. The topic reconstructs its complete source and translation by joining ordered segments. The store persists per-topic practice runs and per-segment attempts/results, not curriculum text. Replaying starts a new run and keeps prior completion history.

## Word-count rule

Vietnamese word count is the number of non-empty tokens after trimming and splitting the complete source on Unicode whitespace (`text.trim().split(/\s+/u)`). The title and metadata are excluded. Every published lesson must have 500–1,000 counted words. Each aligned segment must contain one to three punctuated sentences in each language, matching IDs and order.

## Current batch and remaining work

The first two authored batches contain six complete bilingual lessons: two IT presentations, two daily-life narratives, and two stories about unexpected events or communication. All six pass the length and segment checks. The requested curriculum target is 30 IT topics, 30 daily-life topics, and 100 stories-and-society topics; 154 complete lessons remain to be authored and validated. The ordinary validator checks every published lesson and reports the remaining count. `npm run long-form:validate:complete` additionally requires the full 160 and intentionally fails until later batches are complete.

Published titles:

- **IT:** Presenting Your Software Engineering Experience; Explaining a Java Concurrency Design Choice.
- **Daily life:** A Typical Weekday and the Choices Behind It; Building Morning and Evening Routines That Last.
- **Stories and society:** An Unexpected Rainstorm and a Helpful Stranger; Resolving a Misunderstanding with a Neighbor.

## Commands

- `npm run long-form:validate` validates all published lesson metadata, bilingual segments, IDs, ordering, sentence grouping, and Vietnamese word counts.
- `npm run long-form:validate:complete` applies the same checks and enforces exactly 160 catalog entries and complete lessons in the 30/30/100 category split.
- `npm run dev` starts the application locally.
