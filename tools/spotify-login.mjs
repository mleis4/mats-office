/*
 * ============================================================================
 * Program Name:   spotify-login.mjs
 * Author:         Mats Leis
 * Date:           December 8, 2026
 * Description:    One-time Spotify login for the turntable's "now playing".
 *                 It opens Spotify's login page; after I agree, Spotify sends
 *                 me back to http://127.0.0.1:3000/callback (the Redirect URI
 *                 set in the Spotify dashboard), and this script trades the
 *                 code for a refresh token. The token is saved in .env.local
 *                 as SPOTIFY_REFRESH_TOKEN and never printed.
 *
 *                 The token only allows reading what I play, what I played
 *                 last and my top artists/songs. Copy it, with the Client ID
 *                 and Secret, into the Apps Script's Script Properties
 *                 (see apps-script/spotify-now-playing.gs).
 *
 * Usage:          Stop `npm run dev` first (it also uses port 3000), then
 *                   npm run spotify-login
 *                 Needs SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in .env.local.
 * ============================================================================
 */

import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { exec } from 'node:child_process';

const ENV_FILE = new URL('../.env.local', import.meta.url);
const PORT = 3000;
const REDIRECT_URI = `http://127.0.0.1:${PORT}/callback`;
const SCOPES = ['user-read-currently-playing', 'user-read-recently-played', 'user-top-read'];

// ---- Read .env.local ----
const envText = readFileSync(ENV_FILE, 'utf8');
const readEnv = (name) => envText.match(new RegExp(`^${name}=(.*)$`, 'm'))?.[1]?.trim();
const clientId = readEnv('SPOTIFY_CLIENT_ID');
const clientSecret = readEnv('SPOTIFY_CLIENT_SECRET');
if (!clientId || !clientSecret) {
  console.error('Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET to .env.local first.');
  process.exit(1);
}

// A random value Spotify sends back unchanged, so a stray request can't log in
const state = randomBytes(16).toString('hex');

const loginUrl = 'https://accounts.spotify.com/authorize?' + new URLSearchParams({
  response_type: 'code',
  client_id: clientId,
  scope: SCOPES.join(' '),
  redirect_uri: REDIRECT_URI,
  state,
});

// saveEnv: sets one line of .env.local, adding it if it isn't there yet
function saveEnv(name, value) {
  const current = readFileSync(ENV_FILE, 'utf8');
  const line = `${name}=${value}`;
  const pattern = new RegExp(`^${name}=.*$`, 'm');
  const updated = pattern.test(current) ? current.replace(pattern, line) : `${current.trimEnd()}\n${line}\n`;
  writeFileSync(ENV_FILE, updated);
}

async function exchangeCode(code) {
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${clientId}:${clientSecret}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT_URI }),
  });
  if (!response.ok) throw new Error(`Spotify token request responded ${response.status}: ${await response.text()}`);
  return response.json();
}

const server = createServer(async (request, response) => {
  const url = new URL(request.url, REDIRECT_URI);
  if (url.pathname !== '/callback') {
    response.writeHead(404).end();
    return;
  }

  const finish = (message, exitCode) => {
    response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' }).end(message);
    console.log(message);
    server.close();
    process.exitCode = exitCode;
  };

  if (url.searchParams.get('state') !== state) return finish('Login failed: the state did not match. Run it again.', 1);
  if (url.searchParams.get('error')) return finish(`Login cancelled: ${url.searchParams.get('error')}`, 1);

  try {
    const token = await exchangeCode(url.searchParams.get('code'));
    saveEnv('SPOTIFY_REFRESH_TOKEN', token.refresh_token);
    finish('Done. SPOTIFY_REFRESH_TOKEN is saved in .env.local. You can close this tab.', 0);
  } catch (error) {
    finish(`Login failed: ${error.message}`, 1);
  }
});

server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE'
    ? `Port ${PORT} is in use. Stop \`npm run dev\` and run this again.`
    : error.message);
  process.exit(1);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('Log in to Spotify in the browser window that opens. If none opens, go to:\n');
  console.log(loginUrl + '\n');
  const openCommand = process.platform === 'win32' ? `start "" "${loginUrl}"`
    : process.platform === 'darwin' ? `open "${loginUrl}"` : `xdg-open "${loginUrl}"`;
  exec(openCommand, () => {}); // if it can't open, the printed link still works
});
