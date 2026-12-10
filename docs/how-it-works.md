# How glama-submit works

## Glama's discovery mechanism

Glama indexes MCP servers by crawling GitHub repositories for a `glama.json` file in the repo root. Once this file is present and contains your GitHub username in the `maintainers` array, Glama:

1. Indexes the repo in its [MCP server directory](https://glama.ai/mcp/servers)
2. Associates the listing with your Glama account
3. Gives you access to usage reports and the ability to edit the listing

There is no manual submission form: the file is the submission.

## What glama-submit does

```
GitHub API → list all repos for user
         → filter by MCP keywords (name / description / topics)
         → for each MCP repo:
              skip archived and private repos
              read glama.json (GET /repos/{owner}/{repo}/contents/glama.json)
              maintainers already lists you        → skip
              file missing                         → PUT a new glama.json
              file present without you             → PUT it back with you appended
              file present but not valid JSON      → PUT a fresh glama.json
```

All writes use the GitHub Contents API with your PAT. No third-party dependencies.

## Rate limiting

The script waits 400ms after each write to stay within GitHub's secondary rate limit (max ~1 write/second sustained). A `403` or `429` response that carries a `Retry-After` of 60 seconds or less is waited out and retried once. If the primary rate limit is exhausted, the run stops with the time it resets.

## glama.json format

```json
{
  "$schema": "https://glama.ai/mcp/schemas/server.json",
  "maintainers": ["your-github-username"]
}
```

## Existing glama.json files

Maintainer names are compared case-insensitively as whole entries of the `maintainers` array, never as substrings, so `bob` is not mistaken for `bobby`. When the file has to change, your username is appended and every other key and maintainer is preserved.

## Exit codes and failures

`0` when every repo was handled, `1` when any write failed or the run could not start (missing env vars, unknown option, unknown GitHub user, exhausted rate limit). A failed write is listed under `Failed` in the summary and never counted as created.

## Self-hosted GitHub

Set `GITHUB_API_URL` to your GitHub Enterprise Server API base (for example `https://github.example.com/api/v3`). The tests use the same variable to point the CLI at a local stand-in.

## MCP keyword detection

A repo qualifies as an MCP server if any of the following fields contain an MCP keyword:

| Field | Source |
|---|---|
| Repo name | `repo.name` |
| Description | `repo.description` |
| Topics | `repo.topics[]` |

Keywords: `mcp`, `model-context-protocol`, `modelcontextprotocol`, `model context protocol`

## After submission

Glama lists new repos after its next crawl of GitHub. Check your listings at [glama.ai/mcp/servers](https://glama.ai/mcp/servers).
