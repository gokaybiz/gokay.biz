import { createStore } from './store.mjs';
import { validateRepository } from './entries.mjs';
import { fileURLToPath } from 'node:url';

const count = await validateRepository(createStore(fileURLToPath(new URL('../', import.meta.url))));
console.log(`Validated ${count} CMS records.`);
