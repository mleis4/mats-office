/*
 * ============================================================================
 * Program Name:   spotify-now-playing.gs
 * Author:         Mats Leis
 * Date:           December 8, 2026
 * Description:    Tells my site what I'm listening to on Spotify. The site
 *                 asks this script (a Google Apps Script web app) and gets
 *                 back the song, the artist, the cover, how far into the song
 *                 I am, and my top artist and top song of the last 4 weeks.
 *
 *                 Spotify needs my Client Secret and a refresh token to answer,
 *                 and neither can go in the site's code, where anyone could
 *                 read them. They live here, in Script Properties, on Google's
 *                 servers. The script only reads from Spotify; it can't play,
 *                 pause or change anything.
 *
 * Setup (once):   1. Run `npm run spotify-login` on my computer and log in.
 *                    It saves SPOTIFY_REFRESH_TOKEN in .env.local.
 *                 2. Go to https://script.google.com, make a new project and
 *                    paste this file in.
 *                 3. Project Settings > Script Properties: add
 *                      SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET and
 *                      SPOTIFY_REFRESH_TOKEN with the values from .env.local.
 *                 4. Deploy > New deployment > Web app. Execute as: Me.
 *                    Who has access: Anyone.
 *                 5. Copy the web app URL (it ends in /exec) into .env.local:
 *                      VITE_SPOTIFY_NOW_PLAYING_URL=<that URL>
 *                    and add the same value as a GitHub Actions secret for
 *                    the deploy build.
 *                 After editing this file, deploy a new version (Deploy >
 *                 Manage deployments > edit > New version) or the old code
 *                 keeps running.
 * ============================================================================
 */

// ---- Settings ----
const ANSWER_CACHE_SECONDS = 20;        // visitors share one answer for this long, to spare Spotify's limits
const TOKEN_CACHE_SECONDS = 50 * 60;    // Spotify access tokens last 60 minutes
const TOP_TIME_RANGE = 'short_term';    // Spotify's "about the last 4 weeks"

const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const API_URL = 'https://api.spotify.com/v1';

// ---------------------------------------------------------------------------
// doGet: the site's request. Always answers JSON, never an error page.
// ---------------------------------------------------------------------------
function doGet() {
  const cache = CacheService.getScriptCache();
  let answer = cache.get('answer');

  if (!answer) {
    try {
      answer = JSON.stringify(buildAnswer());
      cache.put('answer', answer, ANSWER_CACHE_SECONDS);
    } catch (error) {
      console.error(error);
      answer = JSON.stringify({ ok: false });
    }
  }

  return ContentService.createTextOutput(answer).setMimeType(ContentService.MimeType.JSON);
}

// ---------------------------------------------------------------------------
// buildAnswer: asks Spotify and keeps only what the site shows
// ---------------------------------------------------------------------------
function buildAnswer() {
  const accessToken = getAccessToken();
  return {
    ok: true,
    track: getCurrentTrack(accessToken) || getLastTrack(accessToken),
    topArtist: getTopArtist(accessToken),
    topTrack: getTopTrack(accessToken),
  };
}

// What's playing now, or null if nothing is (Spotify answers 204 No Content)
function getCurrentTrack(accessToken) {
  const playing = spotifyGet('/me/player/currently-playing', accessToken);
  if (!playing || !playing.item || playing.currently_playing_type !== 'track') return null;

  return Object.assign(describeTrack(playing.item), {
    status: playing.is_playing ? 'live' : 'recent', // paused counts as "last listened to"
    progressMs: playing.progress_ms,
    durationMs: playing.item.duration_ms,
  });
}

// The last song I finished, for when nothing is playing
function getLastTrack(accessToken) {
  const history = spotifyGet('/me/player/recently-played?limit=1', accessToken);
  const item = history && history.items && history.items[0];
  return item ? Object.assign(describeTrack(item.track), { status: 'recent' }) : null;
}

function getTopArtist(accessToken) {
  const top = spotifyGet('/me/top/artists?limit=1&time_range=' + TOP_TIME_RANGE, accessToken);
  const artist = top && top.items && top.items[0];
  return artist ? { name: artist.name } : null;
}

function getTopTrack(accessToken) {
  const top = spotifyGet('/me/top/tracks?limit=1&time_range=' + TOP_TIME_RANGE, accessToken);
  const track = top && top.items && top.items[0];
  return track ? { title: track.name, artist: joinArtists(track) } : null;
}

// Song title, artists and the largest cover (Spotify lists covers largest first)
function describeTrack(track) {
  const images = (track.album && track.album.images) || [];
  return {
    title: track.name,
    artist: joinArtists(track),
    artUrl: images.length ? images[0].url : null,
  };
}

function joinArtists(track) {
  return (track.artists || []).map(function (artist) { return artist.name; }).join(', ');
}

// ---------------------------------------------------------------------------
// spotifyGet: one Web API read. Returns the JSON, or null for 204 No Content.
// ---------------------------------------------------------------------------
function spotifyGet(path, accessToken) {
  const response = UrlFetchApp.fetch(API_URL + path, {
    headers: { Authorization: 'Bearer ' + accessToken },
    muteHttpExceptions: true,
  });
  const code = response.getResponseCode();
  if (code === 204) return null;
  if (code !== 200) throw new Error('Spotify ' + path + ' responded ' + code + ': ' + response.getContentText());
  return JSON.parse(response.getContentText());
}

// ---------------------------------------------------------------------------
// getAccessToken: trades the refresh token for an access token, kept for 50
// minutes so most requests skip this step
// ---------------------------------------------------------------------------
function getAccessToken() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get('accessToken');
  if (cached) return cached;

  const settings = PropertiesService.getScriptProperties();
  const clientId = settings.getProperty('SPOTIFY_CLIENT_ID');
  const clientSecret = settings.getProperty('SPOTIFY_CLIENT_SECRET');
  const refreshToken = settings.getProperty('SPOTIFY_REFRESH_TOKEN');
  if (!clientId || !clientSecret || !refreshToken) throw new Error('Spotify Script Properties are missing');

  const response = UrlFetchApp.fetch(TOKEN_URL, {
    method: 'post',
    headers: { Authorization: 'Basic ' + Utilities.base64Encode(clientId + ':' + clientSecret) },
    payload: { grant_type: 'refresh_token', refresh_token: refreshToken },
    muteHttpExceptions: true,
  });
  if (response.getResponseCode() !== 200) {
    throw new Error('Spotify token request responded ' + response.getResponseCode() + ': ' + response.getContentText());
  }

  const token = JSON.parse(response.getContentText());
  // Spotify sometimes hands out a new refresh token; keep it so the old one can expire
  if (token.refresh_token) settings.setProperty('SPOTIFY_REFRESH_TOKEN', token.refresh_token);

  cache.put('accessToken', token.access_token, TOKEN_CACHE_SECONDS);
  return token.access_token;
}

// Run this from the editor (Run > testAnswer) to check the setup before deploying
function testAnswer() {
  console.log(JSON.stringify(buildAnswer(), null, 2));
}
