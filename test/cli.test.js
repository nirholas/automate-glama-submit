import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startGithub, runCli, repo } from './helpers.js';

async function withGithub(users, fn) {
  const gh = await startGithub({ users });
  try {
    await fn(gh);
  } finally {
    await gh.close();
  }
}

const envFor = (gh, username) => ({ GITHUB_API_URL: gh.url, GITHUB_TOKEN: 'test-token', GITHUB_USERNAME: username });

test('creates glama.json on MCP repos and skips non-MCP, archived and private ones', async () => {
  await withGithub(
    {
      alice: {
        repos: [
          repo('weather-mcp'),
          repo('notes', { topics: ['model-context-protocol'] }),
          repo('website'),
          repo('old-mcp', { archived: true }),
          repo('secret-mcp', { private: true }),
        ],
      },
    },
    async (gh) => {
      const out = await runCli([], envFor(gh, 'alice'));
      assert.equal(out.code, 0, out.stderr);
      assert.deepEqual(gh.writes.map((w) => w.repo).sort(), ['notes', 'weather-mcp']);
      const w = gh.writes[0];
      assert.equal(w.auth, 'Bearer test-token');
      assert.equal(w.body.branch, 'main');
      assert.deepEqual(JSON.parse(Buffer.from(w.body.content, 'base64').toString()), {
        $schema: 'https://glama.ai/mcp/schemas/server.json',
        maintainers: ['alice'],
      });
      assert.match(out.stdout, /Created:\s+2/);
      assert.match(out.stdout, /old-mcp.*archived/);
      assert.match(out.stdout, /secret-mcp.*private/);
    }
  );
});

test('--dry-run reads but never writes, and labels the summary as a preview', async () => {
  await withGithub({ alice: { repos: [repo('a-mcp'), repo('b-mcp')] } }, async (gh) => {
    const out = await runCli(['--dry-run'], envFor(gh, 'alice'));
    assert.equal(out.code, 0, out.stderr);
    assert.equal(gh.writes.length, 0);
    assert.match(out.stdout, /Would create:\s+2/);
    assert.doesNotMatch(out.stdout, /committed to all MCP repos/);
  });
});

test('paginates through more than 100 repos', async () => {
  const repos = Array.from({ length: 130 }, (_, i) => repo(i === 120 ? 'late-mcp' : `plain-${i}`));
  await withGithub({ alice: { repos } }, async (gh) => {
    const out = await runCli(['--dry-run'], envFor(gh, 'alice'));
    assert.equal(out.code, 0, out.stderr);
    assert.match(out.stdout, /130 total repos found/);
    assert.match(out.stdout, /late-mcp \.\.\. dry-run/);
  });
});

test('skips a repo whose glama.json already lists the maintainer', async () => {
  const text = JSON.stringify({ $schema: 'https://glama.ai/mcp/schemas/server.json', maintainers: ['Alice'] });
  await withGithub({ alice: { repos: [repo('done-mcp', { file: { sha: 's1', text } })] } }, async (gh) => {
    const out = await runCli([], envFor(gh, 'alice'));
    assert.equal(out.code, 0, out.stderr);
    assert.equal(gh.writes.length, 0);
    assert.match(out.stdout, /already has glama\.json/);
  });
});

test('a maintainer whose name is only a substring of another maintainer is not treated as present', async () => {
  const text = JSON.stringify({ $schema: 'https://glama.ai/mcp/schemas/server.json', maintainers: ['bobby'] });
  await withGithub({ bob: { repos: [repo('x-mcp', { file: { sha: 's1', text } })] } }, async (gh) => {
    const out = await runCli([], envFor(gh, 'bob'));
    assert.equal(out.code, 0, out.stderr);
    assert.equal(gh.writes.length, 1);
    assert.equal(gh.writes[0].body.sha, 's1');
    const written = JSON.parse(Buffer.from(gh.writes[0].body.content, 'base64').toString());
    assert.deepEqual(written.maintainers, ['bobby', 'bob']);
  });
});

test('updating an existing glama.json keeps its other maintainers and fields', async () => {
  const text = JSON.stringify({
    $schema: 'https://glama.ai/mcp/schemas/server.json',
    maintainers: ['carol'],
    name: 'Custom Name',
  });
  await withGithub({ alice: { repos: [repo('team-mcp', { file: { sha: 's9', text } })] } }, async (gh) => {
    const out = await runCli([], envFor(gh, 'alice'));
    assert.equal(out.code, 0, out.stderr);
    const written = JSON.parse(Buffer.from(gh.writes[0].body.content, 'base64').toString());
    assert.deepEqual(written.maintainers, ['carol', 'alice']);
    assert.equal(written.name, 'Custom Name');
    assert.match(out.stdout, /Updated:\s+1/);
  });
});

test('an unparseable existing glama.json is replaced with a valid one', async () => {
  await withGithub(
    { alice: { repos: [repo('broken-mcp', { file: { sha: 's2', text: '{ not json' } })] } },
    async (gh) => {
      const out = await runCli([], envFor(gh, 'alice'));
      assert.equal(out.code, 0, out.stderr);
      const written = JSON.parse(Buffer.from(gh.writes[0].body.content, 'base64').toString());
      assert.deepEqual(written.maintainers, ['alice']);
    }
  );
});

test('an unknown GitHub user is a clear error, not a silent zero-repo success', async () => {
  await withGithub({ alice: { repos: [] } }, async (gh) => {
    const out = await runCli([], envFor(gh, 'nobody'));
    assert.notEqual(out.code, 0);
    assert.match(out.stderr, /nobody/);
    assert.match(out.stderr, /not found/i);
  });
});

test('a failed write (404 from PUT) is reported as failed, not created', async () => {
  await withGithub({ alice: { repos: [repo('ro-mcp'), repo('ok-mcp')] } }, async (gh) => {
    gh.state.failPut.add('ro-mcp');
    const out = await runCli([], envFor(gh, 'alice'));
    assert.equal(out.code, 1);
    assert.match(out.stdout, /Failed:\s+1/);
    assert.match(out.stdout, /Created:\s+1/);
    assert.deepEqual(gh.writes.map((w) => w.repo), ['ok-mcp']);
  });
});

test('a secondary rate limit with Retry-After is waited out and retried', async () => {
  await withGithub({ alice: { repos: [repo('slow-mcp')] } }, async (gh) => {
    gh.state.rateLimitOnce.add('slow-mcp');
    const out = await runCli([], envFor(gh, 'alice'));
    assert.equal(out.code, 0, out.stderr);
    assert.deepEqual(gh.writes.map((w) => w.repo), ['slow-mcp']);
    assert.match(out.stdout, /rate limit/i);
  });
});

test('--help prints usage without needing credentials', async () => {
  const out = await runCli(['--help'], {});
  assert.equal(out.code, 0);
  assert.match(out.stdout, /Usage:/);
  assert.match(out.stdout, /GITHUB_TOKEN/);
  assert.match(out.stdout, /--dry-run/);
});

test('missing credentials exit 1 with the variable names', async () => {
  const out = await runCli([], {});
  assert.equal(out.code, 1);
  assert.match(out.stderr, /GITHUB_TOKEN/);
  assert.match(out.stderr, /GITHUB_USERNAME/);
});

test('an unknown flag is rejected instead of silently running a real submit', async () => {
  await withGithub({ alice: { repos: [repo('a-mcp')] } }, async (gh) => {
    const out = await runCli(['--dryrun'], envFor(gh, 'alice'));
    assert.equal(out.code, 1);
    assert.match(out.stderr, /--dryrun/);
    assert.equal(gh.writes.length, 0);
  });
});
