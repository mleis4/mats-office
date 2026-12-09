/*
 * ============================================================================
 * Program Name:   recordNotesPlugin.js
 * Author:         Mats Leis
 * Student Number: 251409940
 * Date:           November 18, 2026
 * Description:    Dev-only Vite plugin behind the record notes applet
 *                 (/record-notes.html). GET /__record-notes returns
 *                 records.json; POST /__record-notes saves one record's
 *                 story fields back into it. It only runs under
 *                 `npm run dev`, so nothing here ships with the site.
 * ============================================================================
 */

import fs from 'node:fs';
import path from 'node:path';

const RECORDS_FILE = path.resolve('src/data/records.json');

// The fields the applet may write. Everything else in a record is left alone.
export const STORY_FIELDS = ['gotWhen', 'source', 'why', 'firstListen', 'favouriteSong', 'note'];
const MAX_FIELD_LENGTH = 2000;

// Key order on disk: the existing fields first, then the story fields.
const KEY_ORDER = ['title', 'artist', 'year', 'edition', 'front', 'back', ...STORY_FIELDS];

function readRecords() {
  return JSON.parse(fs.readFileSync(RECORDS_FILE, 'utf8'));
}

// Writes one record per line, the way the file was laid out by hand.
function writeRecords(records) {
  const lines = records.map((record) => {
    const keys = [...KEY_ORDER, ...Object.keys(record).filter((key) => !KEY_ORDER.includes(key))];
    const pairs = keys.map((key) => `${JSON.stringify(key)}: ${JSON.stringify(record[key] ?? '')}`);
    return `  { ${pairs.join(', ')} }`;
  });
  fs.writeFileSync(RECORDS_FILE, '[\n' + lines.join(',\n') + '\n]\n', 'utf8');
}

function sendJson(response, status, body) {
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json');
  response.end(JSON.stringify(body));
}

export default function recordNotesPlugin() {
  return {
    name: 'record-notes',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__record-notes', (request, response) => {
        if (request.method === 'GET') {
          sendJson(response, 200, readRecords());
          return;
        }
        if (request.method !== 'POST') {
          sendJson(response, 405, { error: 'GET or POST only' });
          return;
        }

        let body = '';
        request.on('data', (chunk) => { body += chunk; });
        request.on('end', () => {
          try {
            const { index, title, fields } = JSON.parse(body);
            const records = readRecords();
            const record = records[index];
            // The title check stops a save landing on the wrong album if the file was reordered.
            if (!record || record.title !== title) {
              sendJson(response, 409, { error: 'records.json changed; reload the page' });
              return;
            }
            for (const key of STORY_FIELDS) {
              if (typeof fields?.[key] === 'string') {
                record[key] = fields[key].trim().slice(0, MAX_FIELD_LENGTH);
              }
            }
            writeRecords(records);
            sendJson(response, 200, record);
          } catch (error) {
            sendJson(response, 400, { error: error.message });
          }
        });
      });
    },
  };
}
