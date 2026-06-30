/**
 * mcp-server/test/helpers.js
 *
 * Test infrastructure for NutriTrace integration tests.
 * Spawns a real server instance with a temp DB, registers a user,
 * and returns a PAT with all known scopes.
 */
import { spawn } from 'node:child_process';
import { randomInt } from 'node:crypto';
import { unlinkSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SERVER_DIR = path.resolve(__dirname, '../../server');

/**
 * Wait until the server is accepting connections on the given port.
 * Resolves once a fetch to /api/auth/register returns any HTTP response
 * (even 4xx — that means it's up). Times out after 10 s.
 */
async function waitForServer(port, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      await fetch(`http://localhost:${port}/api/auth/register`, { method: 'HEAD' });
      return; // any response means the server is up
    } catch {
      await new Promise(r => setTimeout(r, 150));
    }
  }
  throw new Error(`Server on port ${port} did not start within ${timeoutMs}ms`);
}

/**
 * Spawn the NutriTrace server with isolated DB and return helpers.
 *
 * @returns {{ baseUrl: string, token: string, cleanup: () => void }}
 */
export async function setup() {
  const port = randomInt(3100, 3200);
  const dbPath = `/tmp/nt-test-${process.pid}-${port}.db`;
  const baseUrl = `http://localhost:${port}`;

  const child = spawn('node', ['index.js'], {
    cwd: SERVER_DIR,
    env: {
      ...process.env,
      PORT: String(port),
      DB_PATH: dbPath,
      JWT_SECRET: 'test-secret',
      NODE_ENV: 'test',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  child.stdout.on('data', () => {}); // drain to avoid blocking
  child.stderr.on('data', () => {});

  await waitForServer(port);

  // Register a test user
  const username = `testuser_${port}`;
  const password = 'TestPass1!';

  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!regRes.ok) {
    const txt = await regRes.text();
    throw new Error(`Registration failed ${regRes.status}: ${txt}`);
  }

  // Grab the session cookie from the register response
  const setCookie = regRes.headers.get('set-cookie');
  if (!setCookie) throw new Error('No session cookie from register');
  const cookieHeader = setCookie.split(';')[0]; // just the name=value

  // Fetch CSRF token from /api/auth/me
  const meRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: cookieHeader },
  });
  const meData = await meRes.json();
  const csrfToken = meData.csrf || '';

  // Create a PAT with all scopes (CSRF header required for cookie-based POST)
  const patRes = await fetch(`${baseUrl}/api/admin/api-tokens`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookieHeader,
      'X-CSRF-Token': csrfToken,
    },
    body: JSON.stringify({
      name: 'test-token',
      scopes: ['read:foods', 'write:foods', 'read:meals', 'write:meals', 'read:diary', 'write:diary', 'read:activity', 'write:activity', 'read:fasts', 'write:fasts'],
    }),
  });
  if (!patRes.ok) {
    const txt = await patRes.text();
    throw new Error(`PAT creation failed ${patRes.status}: ${txt}`);
  }
  const patData = await patRes.json();
  const token = patData.raw;
  if (!token) throw new Error(`No raw token in response: ${JSON.stringify(patData)}`);

  function cleanup() {
    child.kill('SIGTERM');
    try { unlinkSync(dbPath); } catch {}
  }

  return { baseUrl, token, cleanup };
}

export async function teardown({ cleanup }) {
  cleanup();
}
