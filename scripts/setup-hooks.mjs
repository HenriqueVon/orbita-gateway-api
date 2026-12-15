#!/usr/bin/env node
// Points Git at the versioned hooks in .githooks/ (see "Git hooks" in the README).
// Runs from the `prepare` script, so `npm install` and `npm ci` enable the hooks on their own.
// It does nothing outside a Git checkout (a Docker build, a source tarball), where there is nothing to protect.

import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

if (existsSync(join(ROOT, '.git')) && existsSync(join(ROOT, '.githooks'))) {
  try {
    execFileSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: ROOT, stdio: 'ignore' });
  } catch {
    console.warn('Could not enable the Git hooks. Run: git config core.hooksPath .githooks');
  }
}
