#!/usr/bin/env node
/**
 * Tests installing @anvilco-pkg/sanity-plugin-rich-table in minimal Studio setups
 * for Sanity 6. Exits 0 if all installs succeed; prints summary.
 * Run from repo root: node scripts/test-studio-install.mjs
 */

import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pkg from '../package.json' with {type: 'json'};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const testDir = path.join(root, 'tmp-studio-install-test');

const STUDIOS = [
  {
    name: 'Sanity 6 (6.28)',
    deps: {
      react: '^19.2.2',
      'react-dom': '^19.2.2',
      sanity: '^6.28.2',
      'styled-components': '^6.1.15',
    },
  },
];

function run(cmd, opts = {}) {
  return execSync(cmd, { encoding: 'utf8', ...opts });
}

function main() {
  const tarballBaseName = `${pkg.name.replace('/', '-').replace('@', '')}-${pkg.version}.tgz`;
  const tarball = path.join(root, tarballBaseName);
  if (!fs.existsSync(tarball)) {
    console.error(`Missing ${tarballBaseName}. Run \`npm pack\` first so this tests the local build.`);
    process.exit(1);
  }
  const pluginRef = `file:${tarball}`;

  const useLegacyPeer = process.env.LEGACY_PEER === '1';
  console.log(`Testing plugin install across ${STUDIOS.map((s) => s.name).join(', ')}...`);
  console.log(useLegacyPeer ? '(using npm --legacy-peer-deps)\n' : '(strict peer deps)\n');

  if (fs.existsSync(testDir)) {
    fs.rmSync(testDir, { recursive: true });
  }
  fs.mkdirSync(testDir, { recursive: true });

  const results = [];

  for (const studio of STUDIOS) {
    const dir = path.join(testDir, studio.name.replace(/\s*\([^)]+\)/, '').replace(/\s+/g, '-').toLowerCase());
    fs.mkdirSync(dir, { recursive: true });

    const pkg = {
      name: 'test-studio',
      private: true,
      dependencies: {
        ...studio.deps,
        '@anvilco-pkg/sanity-plugin-rich-table': pluginRef,
      },
    };
    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkg, null, 2));

    let ok = false;
    let stderr = '';
    let stdout = '';
    const npmCmd = useLegacyPeer ? 'npm install --legacy-peer-deps 2>&1' : 'npm install 2>&1';
    try {
      const out = run(npmCmd, { cwd: dir });
      stdout = out;
      ok = true;
    } catch (e) {
      stderr = e.stderr || e.stdout || e.message || '';
      stdout = e.stdout || '';
    }

    const hasPeerWarn = /peer dep|unmet peer|WARN.*peer/i.test(stdout + stderr);
    results.push({
      name: studio.name,
      ok,
      hasPeerWarn,
      stdout: stdout.slice(-2000),
      stderr: stderr.slice(-1000),
    });

    console.log(`${studio.name}: ${ok ? 'install OK' : 'install FAILED'}${hasPeerWarn ? ' (peer warnings)' : ''}`);
  }

  console.log('');
  const allOk = results.every((r) => r.ok);
  if (!allOk) {
    console.log('Details for failed installs:');
    results.filter((r) => !r.ok).forEach((r) => {
      console.log('\n---', r.name, '---');
      console.log(r.stderr || r.stdout);
    });
  }

  const withWarnings = results.filter((r) => r.hasPeerWarn);
  if (withWarnings.length) {
    console.log('\nPeer dependency warnings in:', withWarnings.map((r) => r.name).join(', '));
    withWarnings.forEach((r) => {
      const snippet = (r.stdout + r.stderr).match(/(.*(?:peer|unmet|WARN).*)/is);
      if (snippet) console.log(r.name + ':', snippet[1].trim().slice(0, 400));
    });
  }

  try {
    fs.rmSync(testDir, { recursive: true });
  } catch (_) {}

  process.exit(allOk ? 0 : 1);
}

main();
