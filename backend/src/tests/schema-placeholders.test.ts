import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const MOCKS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../mocks');
const PLACEHOLDER = '[TEXT SAKNAS';

const schemaFiles = fs.readdirSync(MOCKS_DIR).filter(name => name.endsWith('.json'));

const holdsPlaceholder = (name: string): boolean => fs.readFileSync(path.join(MOCKS_DIR, name), 'utf8').includes(PLACEHOLDER);

describe('published schema texts', () => {
  it('reads the authoring source', () => {
    expect(schemaFiles.length).toBeGreaterThan(0);
  });

  it.each(schemaFiles)('%s reaches the citizen without a placeholder', name => {
    expect(holdsPlaceholder(name)).toBe(false);
  });
});
