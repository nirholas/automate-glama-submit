# glama-submit

glama-submit is a Node.js command-line tool that adds a `glama.json` to every public MCP server repo you own, so [glama.ai](https://glama.ai/mcp/servers) can list them, in one command.

Glama indexes MCP servers via a `glama.json` file in each repo root. This tool finds every public MCP repo in your GitHub account and commits that file to each one through the GitHub Contents API. It has no dependencies and needs Node.js 22.20 or newer (or 24.5 or newer), the range `engines` declares in `package.json`.

## Quickstart

1. Create a [Personal Access Token](https://github.com/settings/tokens/new) with the `public_repo` scope.
2. Clone this repo. Run from the clone: the `glama-submit` package on npm is still the 1.0.0 release from before the co-maintainer and exact-login fixes, so `npx glama-submit` does not match this README.

   ```bash
   git clone https://github.com/nirholas/automate-glama-submit.git
   cd automate-glama-submit
   ```

3. Preview first. A dry run only reads from GitHub and writes nothing:

   ```bash
   GITHUB_TOKEN=ghp_... GITHUB_USERNAME=yourname node index.js --dry-run
   ```

4. Submit for real:

   ```bash
   GITHUB_TOKEN=ghp_... GITHUB_USERNAME=yourname node index.js
   ```

Output looks like this (a dry run says `would create` / `would update` and the summary reads `Would create`):

```text
  [1/3] weather-mcp ... created
  [2/3] notes-server ... updated
  [3/3] legacy-mcp ... skipped (archived)
```

Exit code is `0` when every repo was handled and `1` if any repo failed or the run could not start, so it is safe to use in scripts.

Try the whole flow with no token and no network writes: `npm run demo` (from a clone) starts a local stand-in for the GitHub API and runs the CLI against it. See [examples/try-it-locally.js](examples/try-it-locally.js).

## How it works

1. Fetches all your public GitHub repos
2. Filters for MCP repos (by name, description, or topic containing `mcp` / `model-context-protocol`)
3. Skips archived and private repos
4. Commits a `glama.json` to each remaining repo's default branch
5. Glama crawls GitHub and lists your repos at [glama.ai/mcp/servers](https://glama.ai/mcp/servers) after its next crawl

## Options and environment

| Name | Kind | Meaning |
|---|---|---|
| `GITHUB_TOKEN` | env, required | Token with the `public_repo` scope |
| `GITHUB_USERNAME` | env, required | Account whose public repos are scanned |
| `GITHUB_API_URL` | env, optional | API base URL for GitHub Enterprise Server (default `https://api.github.com`) |
| `--dry-run` | flag | Read-only preview, no writes |
| `-h`, `--help` | flag | Print usage |
| `-v`, `--version` | flag | Print the version |

Unknown flags are rejected, so a typo such as `--dryrun` can never turn a preview into a real submit.

## What gets committed

A `glama.json` is added to each MCP repo root:

```json
{
  "$schema": "https://glama.ai/mcp/schemas/server.json",
  "maintainers": ["your-github-username"]
}
```

Existing files are handled conservatively:

- If `maintainers` already lists your username (compared case-insensitively), the repo is skipped.
- If the file exists without your username, it is updated: your username is appended to `maintainers` and every other field and maintainer is kept.
- If the existing file is not valid JSON, it is replaced with the file above.

## MCP detection

A repo is considered an MCP server if its name, description, or GitHub topics contain any of:

- `mcp`
- `model-context-protocol`
- `modelcontextprotocol`
- `model context protocol`

## Rate limits and failures

- Writes are spaced 400 ms apart to stay under GitHub's secondary rate limit.
- A `403`/`429` response with a `Retry-After` of 60 seconds or less is waited out and retried once.
- An exhausted primary rate limit stops the run with the reset time.
- A failed write (for example a token without write access) is listed under `Failed` and never counted as created.
- A username that does not exist is a clear error, not an empty success.

## Development

```bash
git clone https://github.com/nirholas/automate-glama-submit.git
cd automate-glama-submit
npm test      # runs the real CLI against a loopback stand-in for the GitHub API
npm run demo  # same stand-in, narrated, no token needed
```

The tests never touch github.com and never need a token.

## Documentation

- [How it works](docs/how-it-works.md): detailed walkthrough of the submission flow.
- [Local demo](examples/try-it-locally.js): dry run, real run and re-run against a local API stand-in.
- [llms.txt](llms.txt): index for LLM tooling.

## FAQ

### What is a glama.json and why does Glama need it?

Glama lists MCP servers by crawling GitHub for a `glama.json` file in the repo root. The file carries a `$schema` URL and a `maintainers` array of GitHub logins. Per [docs/how-it-works.md](docs/how-it-works.md) there is no submission form: the file is the submission.

### How do I list all my MCP servers on glama.ai at once?

Clone this repo, export `GITHUB_TOKEN` and `GITHUB_USERNAME`, preview with `node index.js --dry-run`, then run `node index.js`. It commits one `glama.json` per MCP repo to each default branch.

### Does it change anything on a dry run?

No. `--dry-run` only reads from the GitHub API and prints `would create` or `would update` per repo. Unknown flags are rejected, so a typo such as `--dryrun` cannot turn a preview into a real run.

### Which repos does it pick?

Public, non-archived repos you own whose name, description or topics contain `mcp`, `model-context-protocol`, `modelcontextprotocol` or `model context protocol`.

### What if a repo already has a glama.json?

If your username is already in `maintainers` (compared case-insensitively) the repo is skipped. If the file exists without it, your username is appended and every other field and maintainer is kept. A file that is not valid JSON is replaced.

### What token scope does it need?

`public_repo` on a classic Personal Access Token, because it writes to public repos. A fine-grained token needs contents write access to those repos. The token is read from the `GITHUB_TOKEN` environment variable only.

### Does it work with GitHub Enterprise Server?

Yes. Set `GITHUB_API_URL` to your server's API base URL (default `https://api.github.com`).

### Can I try it without a token?

Yes. `npm run demo` from a clone starts a local stand-in for the GitHub API and runs the CLI against it. `npm test` does the same with assertions and never touches github.com.

## License

All rights reserved. See [LICENSE](LICENSE).

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=nirholas/automate-glama-submit&type=Date)](https://www.star-history.com/#nirholas/automate-glama-submit&Date)

<!-- three.ws:growth -->
## Support the project

If automate-glama-submit saves you time, **[star it on GitHub](https://github.com/nirholas/automate-glama-submit)**. Stars are how other developers and AI agents find the repositories worth trusting, and they cost you one click.

Know someone who would use it? [Post on X](https://twitter.com/intent/tweet?text=automate-glama-submit%3A%20Bulk-submit%20all%20your%20MCP%20server%20repos%20to%20glama.ai%20in%20one%20command&url=https%3A%2F%2Fgithub.com%2Fnirholas%2Fautomate-glama-submit) · [Share on Bluesky](https://bsky.app/intent/compose?text=automate-glama-submit%3A%20Bulk-submit%20all%20your%20MCP%20server%20repos%20to%20glama.ai%20in%20one%20command%20https%3A%2F%2Fgithub.com%2Fnirholas%2Fautomate-glama-submit) · [Share on LinkedIn](https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Fgithub.com%2Fnirholas%2Fautomate-glama-submit) · [Submit to Hacker News](https://news.ycombinator.com/submitlink?u=https%3A%2F%2Fgithub.com%2Fnirholas%2Fautomate-glama-submit&t=automate-glama-submit%3A%20Bulk-submit%20all%20your%20MCP%20server%20repos%20to%20glama.ai%20in%20one%20command) · [Share on Reddit](https://www.reddit.com/submit?url=https%3A%2F%2Fgithub.com%2Fnirholas%2Fautomate-glama-submit&title=automate-glama-submit%3A%20Bulk-submit%20all%20your%20MCP%20server%20repos%20to%20glama.ai%20in%20one%20command)

## Built for AI agents too

Coding agents and LLM tooling can read this repo directly: [AGENTS.md](./AGENTS.md), [llms.txt](./llms.txt), [llms-full.txt](./llms-full.txt). Point an agent at `https://github.com/nirholas/automate-glama-submit` and it has the context it needs.

## More from the same author

- [All repositories by nirholas](https://github.com/nirholas/nirholas#readme): the full catalog, grouped by topic
- [three.ws](https://three.ws): the platform for 3D AI agents with Solana wallets, a skill marketplace and x402 payments
- Questions or ideas: [open an issue](https://github.com/nirholas/automate-glama-submit/issues) or [start a discussion](https://github.com/nirholas/automate-glama-submit/discussions)

## Contributors

[![Contributors](https://contrib.rocks/image?repo=nirholas/automate-glama-submit)](https://github.com/nirholas/automate-glama-submit/graphs/contributors)

<!-- /three.ws:growth -->

<!-- nirholas:watermark -->

---

<p align="center">
  Built by <a href="https://github.com/nirholas"><b>nirholas</b></a> · <a href="https://x.com/nichxbt">@nichxbt</a> · <a href="https://github.com/nirholas">github.com/nirholas</a>
</p>

<!-- /nirholas:watermark -->
