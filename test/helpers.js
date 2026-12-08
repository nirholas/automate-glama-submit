import http from 'node:http';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const INDEX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.js');

/**
 * Loopback test double for the subset of the GitHub REST API glama-submit uses:
 *   GET /users/:user/repos, GET /repos/:owner/:repo/contents/glama.json,
 *   PUT /repos/:owner/:repo/contents/glama.json
 * The CLI under test is the real index.js, run as a child process.
 */
export async function startGithub({ users }) {
  const writes = [];
  const state = { users, writes, failPut: new Set(), rateLimitOnce: new Set() };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    const send = (code, body, headers = {}) => {
      res.writeHead(code, { 'content-type': 'application/json', ...headers });
      res.end(body === undefined ? '' : JSON.stringify(body));
    };
    let m = url.pathname.match(/^\/users\/([^/]+)\/repos$/);
    if (m && req.method === 'GET') {
      const user = state.users[m[1]];
      if (!user) return send(404, { message: 'Not Found' });
      const page = Number(url.searchParams.get('page') || 1);
      const per = Number(url.searchParams.get('per_page') || 30);
      return send(200, user.repos.slice((page - 1) * per, page * per));
    }
    m = url.pathname.match(/^\/repos\/([^/]+)\/([^/]+)\/contents\/glama\.json$/);
    if (!m) return send(404, { message: 'Not Found' });
    const [, owner, repoName] = m;
    const repo = state.users[owner]?.repos.find((r) => r.name === repoName);
    if (!repo) return send(404, { message: 'Not Found' });
    if (req.method === 'GET') {
      if (state.rateLimitOnce.delete(repoName)) {
        return send(403, { message: 'You have exceeded a secondary rate limit.' }, { 'retry-after': '1' });
      }
      if (!repo.file) return send(404, { message: 'Not Found' });
      return send(200, {
        sha: repo.file.sha,
        content: Buffer.from(repo.file.text).toString('base64'),
        encoding: 'base64',
      });
    }
    if (req.method === 'PUT') {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        if (state.failPut.has(repoName)) return send(404, { message: 'Not Found' });
        const body = JSON.parse(raw);
        writes.push({ repo: repoName, auth: req.headers.authorization, body });
        repo.file = { sha: `sha-${writes.length}`, text: Buffer.from(body.content, 'base64').toString('utf8') };
        send(201, { content: { sha: repo.file.sha } });
      });
      return;
    }
    send(405, { message: 'Method not allowed' });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  return { url, state, writes, close: () => new Promise((resolve) => server.close(resolve)) };
}

export function runCli(args, env) {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [INDEX, ...args],
      { env: { PATH: process.env.PATH, ...env }, timeout: 30000 },
      (error, stdout, stderr) => resolve({ code: error ? (error.code ?? 1) : 0, stdout, stderr })
    );
  });
}

export function repo(name, extra = {}) {
  return { name, description: '', topics: [], default_branch: 'main', archived: false, private: false, ...extra };
}
