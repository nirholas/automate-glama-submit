#!/usr/bin/env node
// glama-submit: bulk-submit all your MCP repos to glama.ai
// by nichxbt
//
// Usage:
//   GITHUB_TOKEN=ghp_... GITHUB_USERNAME=yourname npx glama-submit
//   GITHUB_TOKEN=ghp_... GITHUB_USERNAME=yourname npx glama-submit --dry-run
//   npx glama-submit --help

import { readFileSync } from 'node:fs';

const USAGE = `glama-submit: add glama.json to every public MCP repo you own so glama.ai lists it.

Usage:
  GITHUB_TOKEN=<token> GITHUB_USERNAME=<login> glama-submit [--dry-run]

Options:
  --dry-run       Read-only preview. Shows what would be created or updated, writes nothing.
  -h, --help      Show this help.
  -v, --version   Show the version.

Environment:
  GITHUB_TOKEN      Personal access token with the public_repo scope (required).
  GITHUB_USERNAME   The GitHub account whose public repos are scanned (required).
  GITHUB_API_URL    API base URL, for GitHub Enterprise Server (default https://api.github.com).
`;

const KNOWN_FLAGS = new Set(['--dry-run', '--help', '-h', '--version', '-v']);
const args = process.argv.slice(2);

if (args.includes('--help') || args.includes('-h')) {
  process.stdout.write(USAGE);
  process.exit(0);
}

if (args.includes('--version') || args.includes('-v')) {
  const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
  console.log(pkg.version);
  process.exit(0);
}

const unknownFlags = args.filter((a) => !KNOWN_FLAGS.has(a));
if (unknownFlags.length > 0) {
  console.error(`Unknown option: ${unknownFlags.join(' ')}\n`);
  console.error(USAGE);
  process.exit(1);
}

const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const GITHUB_USERNAME = process.env.GITHUB_USERNAME;
const DRY_RUN = args.includes('--dry-run');
const API = (process.env.GITHUB_API_URL || 'https://api.github.com').replace(/\/+$/, '');
const WRITE_DELAY_MS = 400;
const MAX_RETRY_WAIT_S = 60;
const SCHEMA_URL = 'https://glama.ai/mcp/schemas/server.json';

if (!GITHUB_TOKEN || !GITHUB_USERNAME) {
  console.error('Required env vars: GITHUB_TOKEN, GITHUB_USERNAME');
  console.error('\nExample:');
  console.error('  GITHUB_TOKEN=ghp_... GITHUB_USERNAME=yourname npx glama-submit');
  process.exit(1);
}

const HEADERS = {
  Authorization: `Bearer ${GITHUB_TOKEN}`,
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'Content-Type': 'application/json',
  'User-Agent': 'glama-submit',
};

const MCP_KEYWORDS = [
  'mcp',
  'model-context-protocol',
  'modelcontextprotocol',
  'model context protocol',
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function isMcpRepo(repo) {
  const text = [repo.name, repo.description || '', ...(repo.topics || [])].join(' ').toLowerCase();
  return MCP_KEYWORDS.some((kw) => text.includes(kw));
}

// GitHub logins are case-insensitive, so compare them that way.
function sameLogin(a, b) {
  return typeof a === 'string' && a.toLowerCase() === b.toLowerCase();
}

// Returns the parsed glama.json object, or null when the text is not a JSON object.
function parseGlamaJson(text) {
  try {
    const value = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

// Decide what to do with a repo given the glama.json it already has (or null).
// Returns { action: 'skip' } or { action: 'create' | 'update', json }.
// An existing file keeps its other fields and maintainers; only the username is added.
function planGlamaJson(existingText, username) {
  if (existingText === null) {
    return { action: 'create', json: { $schema: SCHEMA_URL, maintainers: [username] } };
  }
  const current = parseGlamaJson(existingText);
  if (!current) {
    return { action: 'update', json: { $schema: SCHEMA_URL, maintainers: [username] } };
  }
  const maintainers = Array.isArray(current.maintainers) ? current.maintainers : [];
  if (maintainers.some((m) => sameLogin(m, username))) return { action: 'skip' };
  return {
    action: 'update',
    json: { $schema: SCHEMA_URL, ...current, maintainers: [...maintainers, username] },
  };
}

async function gh(path, { allowNotFound = false, retried = false, ...options } = {}) {
  const res = await fetch(`${API}${path}`, { headers: HEADERS, ...options });
  if (res.status === 404 && allowNotFound) return null;

  if (res.status === 429 || res.status === 403) {
    const retryAfter = Number(res.headers.get('retry-after'));
    if (retryAfter > 0 && retryAfter <= MAX_RETRY_WAIT_S && !retried) {
      console.log(`rate limited by GitHub, waiting ${retryAfter}s ...`);
      await sleep(retryAfter * 1000);
      return gh(path, { allowNotFound, retried: true, ...options });
    }
    if (res.headers.get('x-ratelimit-remaining') === '0') {
      const reset = Number(res.headers.get('x-ratelimit-reset'));
      const when = reset ? ` Resets at ${new Date(reset * 1000).toISOString()}.` : '';
      throw new Error(`GitHub API rate limit exhausted.${when}`);
    }
  }

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub ${res.status}: ${body.slice(0, 200)}`);
  }
  return res.status === 204 ? null : res.json();
}

async function getAllRepos() {
  const repos = [];
  let page = 1;
  while (true) {
    const batch = await gh(`/users/${GITHUB_USERNAME}/repos?type=owner&per_page=100&page=${page}`, {
      allowNotFound: true,
    });
    if (batch === null) throw new Error(`GitHub user "${GITHUB_USERNAME}" not found`);
    if (batch.length === 0) break;
    repos.push(...batch);
    if (batch.length < 100) break;
    page++;
  }
  return repos;
}

async function submitRepo(repo) {
  const { name, default_branch, archived, private: isPrivate } = repo;

  if (archived) return { status: 'skipped', reason: 'archived' };
  if (isPrivate) return { status: 'skipped', reason: 'private' };

  const contentsPath = `/repos/${GITHUB_USERNAME}/${name}/contents/glama.json`;
  const existing = await gh(contentsPath, { allowNotFound: true });
  if (Array.isArray(existing)) throw new Error('glama.json is a directory');

  const existingText = existing ? Buffer.from(existing.content || '', 'base64').toString('utf8') : null;
  const plan = planGlamaJson(existingText, GITHUB_USERNAME);
  if (plan.action === 'skip') return { status: 'skipped', reason: 'already has glama.json' };

  if (DRY_RUN) {
    return { status: 'dry-run', reason: plan.action === 'update' ? 'would update' : 'would create' };
  }

  await gh(contentsPath, {
    method: 'PUT',
    body: JSON.stringify({
      message: 'chore: add glama.json for MCP registry submission',
      content: Buffer.from(JSON.stringify(plan.json, null, 2) + '\n').toString('base64'),
      branch: default_branch,
      ...(existing ? { sha: existing.sha } : {}),
    }),
  });

  return { status: plan.action === 'update' ? 'updated' : 'created' };
}

async function main() {
  console.log(`\n  glama-submit\n`);
  console.log(`  Fetching repos for ${GITHUB_USERNAME}...`);
  const allRepos = await getAllRepos();
  console.log(`  ${allRepos.length} total repos found`);

  const mcpRepos = allRepos.filter(isMcpRepo);
  console.log(`  ${mcpRepos.length} MCP repos to process\n`);

  if (DRY_RUN) console.log('  DRY RUN: no changes will be made\n');

  const results = { created: [], updated: [], wouldCreate: [], wouldUpdate: [], skipped: [], failed: [] };

  for (let i = 0; i < mcpRepos.length; i++) {
    const repo = mcpRepos[i];
    process.stdout.write(`  [${i + 1}/${mcpRepos.length}] ${repo.name} ... `);
    try {
      const result = await submitRepo(repo);
      const label = result.reason ? `${result.status} (${result.reason})` : result.status;
      process.stdout.write(`${label}\n`);

      if (result.status === 'created') results.created.push(repo.name);
      else if (result.status === 'updated') results.updated.push(repo.name);
      else if (result.status === 'dry-run') {
        (result.reason === 'would update' ? results.wouldUpdate : results.wouldCreate).push(repo.name);
      } else results.skipped.push(`${repo.name}: ${result.reason}`);

      if (result.status === 'created' || result.status === 'updated') await sleep(WRITE_DELAY_MS);
    } catch (err) {
      process.stdout.write(`failed (${err.message})\n`);
      results.failed.push(`${repo.name}: ${err.message}`);
    }
  }

  console.log('\n  ' + '-'.repeat(44));
  console.log('  Summary');
  console.log('  ' + '-'.repeat(44));
  if (DRY_RUN) {
    console.log(`  Would create:  ${results.wouldCreate.length}`);
    console.log(`  Would update:  ${results.wouldUpdate.length}`);
  } else {
    console.log(`  Created:  ${results.created.length}`);
    console.log(`  Updated:  ${results.updated.length}`);
  }
  console.log(`  Skipped:  ${results.skipped.length}`);
  console.log(`  Failed:   ${results.failed.length}`);

  if (results.failed.length > 0) {
    console.log('\n  Failed:');
    results.failed.forEach((r) => console.log(`    - ${r}`));
  }

  if (results.created.length + results.updated.length > 0) {
    console.log('\n  glama.json committed to the repos listed above as created or updated.');
    console.log('  Repos will appear at https://glama.ai/mcp/servers within ~24h\n');
  }

  if (results.failed.length > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error('Fatal:', err.message);
  process.exit(1);
});
