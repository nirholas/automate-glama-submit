#!/usr/bin/env node
// Runs the real glama-submit CLI against a local, in-process stand-in for the GitHub REST API.
// No token, no network, no writes to GitHub. Shows a dry run, a real run, and a second run
// that skips everything because the first run already added glama.json.
//
//   node examples/try-it-locally.js

import { startGithub, runCli, repo } from '../test/helpers.js';

const gh = await startGithub({
  users: {
    demo: {
      repos: [
        repo('weather-mcp', { description: 'MCP server for weather data' }),
        repo('notes-server', { topics: ['model-context-protocol'] }),
        repo('personal-site'),
        repo('legacy-mcp', { archived: true }),
      ],
    },
  },
});

const env = { GITHUB_API_URL: gh.url, GITHUB_TOKEN: 'local-demo-token', GITHUB_USERNAME: 'demo' };

try {
  for (const [title, args] of [
    ['1. Dry run (writes nothing)', ['--dry-run']],
    ['2. Real run against the local API', []],
    ['3. Run again (everything already submitted)', []],
  ]) {
    console.log(`\n=== ${title}: glama-submit ${args.join(' ')}`);
    const { stdout, stderr } = await runCli(args, env);
    process.stdout.write(stdout + stderr);
  }
  console.log('\nglama.json files the local API received:');
  for (const w of gh.writes) {
    console.log(`  ${w.repo}: ${Buffer.from(w.body.content, 'base64').toString().replace(/\s+/g, ' ')}`);
  }
} finally {
  await gh.close();
}
