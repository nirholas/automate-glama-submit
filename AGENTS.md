# AGENTS.md

Operating notes for AI coding agents (Claude Code, Codex, Cursor, Copilot and others) working in this repository. Everything here is derived from the files actually in the tree, so trust it over guesses, and update it when the facts change.

## What this repository is

Bulk-submit all your MCP server repos to glama.ai in one command.

- Source: https://github.com/nirholas/automate-glama-submit
- Primary language: JavaScript
- License: Other (see the LICENSE file)

## Repository layout

- `index.js`: the entire CLI (flag parsing, GitHub API calls, glama.json planning, summary)
- `test/cli.test.js`: behaviour tests that run the real CLI as a child process
- `test/helpers.js`: loopback stand-in for the GitHub REST API subset the CLI uses, plus a CLI runner
- `examples/try-it-locally.js`: narrated demo built on the same helpers
- `docs/how-it-works.md`: flow, rate limits, exit codes
- `plugins/glama-submit/`: Claude Code plugin wrapping the CLI
- `README.md`, `llms.txt`, `llms-full.txt`, `LICENSE`, `package.json`

## Setup

```bash
npm install
```

## Commands

| Task | Command |
|---|---|
| test | `npm test` |
| demo (no token) | `npm run demo` |
| start | `npm start` |
| preview | `GITHUB_TOKEN=... GITHUB_USERNAME=... npm run dry-run` |

Never run the CLI without `--dry-run` against github.com while developing: it commits to real repos. Tests and the demo talk to a loopback server through `GITHUB_API_URL` instead. Run the test command above before you consider a change finished. If a command fails on code you did not touch, say so in your report instead of silently skipping it.

## Conventions

- `.env` files are gitignored; never commit credentials, and read configuration from environment variables.
- Commit messages follow Conventional Commits (`type(scope): summary`), matching the existing history.
- Read the surrounding code before adding to it, and match its naming, file organisation and error-handling style.
- Keep `README.md` accurate: if a change alters behaviour, commands or configuration, update the docs in the same commit.
- Do not leave TODO comments, stub functions, placeholder data or commented-out code behind. Finish what you start or leave it out.
- Small, focused commits with a subject line that describes the change, not the act of committing.

## Where to raise things

- Bugs and feature requests: https://github.com/nirholas/automate-glama-submit/issues
- Questions and ideas: https://github.com/nirholas/automate-glama-submit/discussions
- Security issues: report privately at https://github.com/nirholas/automate-glama-submit/security/advisories/new, never in a public issue.
