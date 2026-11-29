import { test } from 'node:test';
import { cases } from './slice.test.js';

for (const c of cases) {
  test(c.name, () => { c.run(); });
}
