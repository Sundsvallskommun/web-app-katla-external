import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const MOCKS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../mocks');
const PLACEHOLDER = '[TEXT SAKNAS';

// Wording still owned by the verksamhet. Remove a file here once its text lands.
const PENDING_WORDING = [
  'aot-alcohol-serving-permit-application-farm-sales.schema.json',
  'aot-alcohol-serving-permit-application-farm-sales.ui-schema.json',
  'aot-alcohol-serving-permit-application-permanent-catering.schema.json',
];

const schemaFiles = fs.readdirSync(MOCKS_DIR).filter(name => name.endsWith('.json'));
const readyFiles = schemaFiles.filter(name => !PENDING_WORDING.includes(name));

const holdsPlaceholder = (name: string): boolean => fs.readFileSync(path.join(MOCKS_DIR, name), 'utf8').includes(PLACEHOLDER);

describe('published schema texts', () => {
  it('reads the authoring source', () => {
    expect(schemaFiles.length).toBeGreaterThan(0);
    expect(readyFiles.length).toBeGreaterThan(0);
  });

  it.each(readyFiles)('%s reaches the citizen without a placeholder', name => {
    expect(holdsPlaceholder(name)).toBe(false);
  });

  it.each(PENDING_WORDING)('%s is still pending, so the exemption is not stale', name => {
    expect(schemaFiles).toContain(name);
    expect(holdsPlaceholder(name)).toBe(true);
  });
});
