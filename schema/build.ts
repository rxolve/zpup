/** Writes `schema.json` at the root of the repository. Run it with `pnpm schema`. */
import { writeFileSync } from 'node:fs';
import { schemaText } from './scene.ts';

writeFileSync(new URL('../schema.json', import.meta.url), schemaText());
