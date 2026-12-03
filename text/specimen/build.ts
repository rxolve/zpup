import { writeFileSync } from 'node:fs';
import { pictures } from './scene.ts';

for (const [name, svg] of Object.entries(pictures())) {
  writeFileSync(new URL(`../${name}`, import.meta.url), svg);
}
