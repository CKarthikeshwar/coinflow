/**
 * SPEC-implementation.md §33.2(b) — the no-network assertion. Exactly two code paths can open a
 * socket: `src/services/crash/` (Sentry, and only after `armCrashReporting(true)`) and, since
 * CR-44 (§47, D57), `src/services/updates/` — the optional update check against GitHub's release
 * of this repository. Every other source file under `src/domain`, `src/db`, `src/features`,
 * `src/services` must never make a direct network call. This scans those trees and fails the
 * moment one shows up outside those directories — a static grep, not a runtime check, so it
 * catches the mistake at test time rather than relying on someone remembering to check it by hand.
 * A second block below pins the update folder itself: only `check.ts` and `download.ts` may call
 * `fetch`, and the only hosts it may name are GitHub's.
 */

import { readdirSync, readFileSync } from 'fs';
import { join, relative } from 'path';

const ROOTS = ['src/domain', 'src/db', 'src/features', 'src/services'];
const EXCLUDED_DIRS = [join('src', 'services', 'crash'), join('src', 'services', 'updates')];

// Real network-call shapes, not the word appearing in prose/comments/string literals —
// `\bfetch\(` won't match `'fetch'` (a breadcrumb category name) or `re-fetch` in a comment.
const PATTERNS: { name: string; re: RegExp }[] = [
  { name: 'fetch(', re: /\bfetch\s*\(/ },
  { name: 'XMLHttpRequest', re: /\bXMLHttpRequest\b/ },
  { name: 'WebSocket', re: /\bWebSocket\b/ },
  { name: 'axios', re: /\baxios\b/ },
];

function listSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listSourceFiles(full));
      continue;
    }
    if (!/\.(ts|tsx)$/.test(entry.name)) continue;
    if (/\.(test|d)\.(ts|tsx)$/.test(entry.name)) continue;
    out.push(full);
  }
  return out;
}

const projectRoot = process.cwd();
const files = ROOTS.flatMap((root) => listSourceFiles(join(projectRoot, root))).filter(
  (f) => !EXCLUDED_DIRS.some((d) => relative(projectRoot, f).startsWith(d)),
);

describe('no-network assertion (§33.2b)', () => {
  it('found source files to scan (guards against this test silently scanning nothing)', () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it.each(files.map((f): [string, string] => [relative(projectRoot, f), f]))(
    '%s makes no direct network call',
    (_label, file) => {
      const contents = readFileSync(file, 'utf8');
      const hit = PATTERNS.find(({ re }) => re.test(contents));
      expect(hit?.name).toBeUndefined();
    },
  );
});

// CR-44 (§47.1 D57) — the update check may talk to GitHub's release of this repository, and nothing else.
describe('update check network surface (CR-44)', () => {
  const updateFiles = listSourceFiles(join(projectRoot, 'src', 'services', 'updates'));

  it('only check.ts and download.ts call fetch', () => {
    const callers = updateFiles
      .filter((f) => /\bfetch\s*\(/.test(readFileSync(f, 'utf8')))
      .map((f) => relative(projectRoot, f).split(/[\\/]/).pop())
      .sort();
    expect(callers).toEqual(['check.ts', 'download.ts']);
  });

  it('never opens a socket another way (XMLHttpRequest, WebSocket, axios)', () => {
    for (const f of updateFiles) {
      const contents = readFileSync(f, 'utf8');
      expect(PATTERNS.filter(({ name }) => name !== 'fetch(').find(({ re }) => re.test(contents))?.name).toBeUndefined();
    }
  });

  it('names no host except GitHub', () => {
    for (const f of updateFiles) {
      const hosts = [...readFileSync(f, 'utf8').matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map((m) => m[1].toLowerCase());
      for (const host of hosts) expect(['api.github.com', 'github.com']).toContain(host);
    }
  });
});
