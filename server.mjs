import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_HOLIDAYS,
  DEFAULT_SHIFTS,
  DEFAULT_TEMPLATES,
  SCHEMA_VERSION,
  validateBackupPayload,
  validateShiftsPayload,
  validateTemplatesPayload
} from './js/defaults.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 4180;
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8'
};

const STORE_FILES = {
  shifts: path.join(DATA_DIR, 'shifts.json'),
  templates: path.join(DATA_DIR, 'templates.json'),
  entries: path.join(DATA_DIR, 'entries.json'),
  holidays: path.join(DATA_DIR, 'holidays.json'),
  meta: path.join(DATA_DIR, 'meta.json')
};

const KEY_FIELD = {
  shifts: 'id',
  templates: 'id',
  entries: 'date',
  holidays: 'date'
};

// Serialized write queue so concurrent requests never race on disk
let writeQueue = Promise.resolve();
function enqueueWrite(fn) {
  const next = writeQueue.then(fn, fn);
  writeQueue = next.catch(() => {});
  return next;
}

async function atomicWriteJSON(filePath, data) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmpPath, filePath);
}

async function readJSONOrNull(filePath) {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    if (err?.code === 'ENOENT') return null;
    throw err;
  }
}

async function ensureDiskDatabase() {
  await fs.mkdir(DATA_DIR, { recursive: true });

  const shifts = await readJSONOrNull(STORE_FILES.shifts);
  if (!Array.isArray(shifts)) {
    await atomicWriteJSON(STORE_FILES.shifts, structuredClone(DEFAULT_SHIFTS));
  }

  const templates = await readJSONOrNull(STORE_FILES.templates);
  if (!Array.isArray(templates)) {
    await atomicWriteJSON(STORE_FILES.templates, structuredClone(DEFAULT_TEMPLATES));
  }

  const entries = await readJSONOrNull(STORE_FILES.entries);
  if (!Array.isArray(entries)) {
    await atomicWriteJSON(STORE_FILES.entries, []);
  }

  const holidays = await readJSONOrNull(STORE_FILES.holidays);
  if (!Array.isArray(holidays)) {
    await atomicWriteJSON(STORE_FILES.holidays, structuredClone(DEFAULT_HOLIDAYS));
  }

  const meta = await readJSONOrNull(STORE_FILES.meta);
  if (!meta || typeof meta !== 'object') {
    await atomicWriteJSON(STORE_FILES.meta, {
      schemaVersion: SCHEMA_VERSION,
      theme: 'dark',
      storage: 'disk',
      createdAt: new Date().toISOString()
    });
  }
}

async function readFullState() {
  await ensureDiskDatabase();
  const [shifts, templates, entries, holidays, meta] = await Promise.all([
    readJSONOrNull(STORE_FILES.shifts),
    readJSONOrNull(STORE_FILES.templates),
    readJSONOrNull(STORE_FILES.entries),
    readJSONOrNull(STORE_FILES.holidays),
    readJSONOrNull(STORE_FILES.meta)
  ]);

  const sortedShifts = [...(shifts || [])].sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
  return {
    shifts: sortedShifts,
    templates: templates || [],
    entries: entries || [],
    holidays: holidays || [],
    meta: meta || { theme: 'dark' },
    dataDir: DATA_DIR,
    files: ['shifts.json', 'templates.json', 'entries.json', 'holidays.json', 'meta.json']
  };
}

function upsertItems(list, items, keyName) {
  const map = new Map();
  for (const existing of list) {
    if (existing && existing[keyName] !== undefined) {
      map.set(existing[keyName], existing);
    }
  }
  for (const item of items) {
    if (item && item[keyName] !== undefined) {
      map.set(item[keyName], item);
    }
  }
  return Array.from(map.values());
}

async function readBodyJSON(req) {
  const chunks = [];
  let totalBytes = 0;
  const MAX_BYTES = 10 * 1024 * 1024; // 10 MB limit
  for await (const chunk of req) {
    totalBytes += chunk.length;
    if (totalBytes > MAX_BYTES) {
      throw new Error('Податоците се преголеми (над 10MB).');
    }
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

function sendJSON(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(data));
}

async function handleApiRequest(req, res, pathname) {
  try {
    // GET /api/db/state
    if (req.method === 'GET' && pathname === '/api/db/state') {
      const state = await readFullState();
      return sendJSON(res, 200, state);
    }

    // PUT /api/db/store/:store  (upsert one item or array of items)
    const storeMatch = pathname.match(/^\/api\/db\/store\/(shifts|templates|entries|holidays)$/);
    if (storeMatch && req.method === 'PUT') {
      const store = storeMatch[1];
      const body = await readBodyJSON(req);
      const items = Array.isArray(body.items) ? body.items : (body.item ? [body.item] : null);
      if (!items) {
        return sendJSON(res, 400, { error: 'Missing item or items array.' });
      }

      const result = await enqueueWrite(async () => {
        await ensureDiskDatabase();
        const current = (await readJSONOrNull(STORE_FILES[store])) || [];
        const updated = upsertItems(current, items, KEY_FIELD[store]);
        await atomicWriteJSON(STORE_FILES[store], updated);
        return { ok: true, count: updated.length };
      });
      return sendJSON(res, 200, result);
    }

    // DELETE /api/db/store/:store/:key
    const delMatch = pathname.match(/^\/api\/db\/store\/(shifts|templates|entries|holidays)\/(.+)$/);
    if (delMatch && req.method === 'DELETE') {
      const store = delMatch[1];
      const key = decodeURIComponent(delMatch[2]);
      const result = await enqueueWrite(async () => {
        await ensureDiskDatabase();
        const current = (await readJSONOrNull(STORE_FILES[store])) || [];
        const keyName = KEY_FIELD[store];
        const updated = current.filter((item) => item?.[keyName] !== key);
        await atomicWriteJSON(STORE_FILES[store], updated);
        return { ok: true, count: updated.length };
      });
      return sendJSON(res, 200, result);
    }

    // PUT /api/db/meta
    if (req.method === 'PUT' && pathname === '/api/db/meta') {
      const body = await readBodyJSON(req);
      const result = await enqueueWrite(async () => {
        await ensureDiskDatabase();
        const current = (await readJSONOrNull(STORE_FILES.meta)) || {};
        const updated = {
          ...current,
          ...(body.key ? { [body.key]: body.value } : body),
          updatedAt: new Date().toISOString()
        };
        await atomicWriteJSON(STORE_FILES.meta, updated);
        return { ok: true, meta: updated };
      });
      return sendJSON(res, 200, result);
    }

    // POST /api/db/import
    if (req.method === 'POST' && pathname === '/api/db/import') {
      const body = await readBodyJSON(req);
      const scope = body.scope || 'full';
      const mode = body.mode === 'replace' ? 'replace' : 'merge';
      const payload = body.payload;

      const result = await enqueueWrite(async () => {
        await ensureDiskDatabase();

        if (scope === 'shifts') {
          const validShifts = validateShiftsPayload(payload);
          const current = mode === 'replace' ? [] : ((await readJSONOrNull(STORE_FILES.shifts)) || []);
          const updated = upsertItems(current, validShifts, 'id');
          await atomicWriteJSON(STORE_FILES.shifts, updated);
          return { ok: true, shiftsCount: validShifts.length };
        }

        if (scope === 'templates') {
          const { templates, referencedShifts } = validateTemplatesPayload(payload);
          const currentTpls = mode === 'replace' ? [] : ((await readJSONOrNull(STORE_FILES.templates)) || []);
          const updatedTpls = upsertItems(currentTpls, templates, 'id');
          await atomicWriteJSON(STORE_FILES.templates, updatedTpls);

          let addedShiftsCount = 0;
          if (referencedShifts.length > 0) {
            const currentShifts = (await readJSONOrNull(STORE_FILES.shifts)) || [];
            const existingIds = new Set(currentShifts.map((s) => s.id));
            const missing = referencedShifts.filter((s) => !existingIds.has(s.id));
            if (missing.length > 0) {
              await atomicWriteJSON(STORE_FILES.shifts, [...currentShifts, ...missing]);
              addedShiftsCount = missing.length;
            }
          }
          return { ok: true, templatesCount: templates.length, addedShiftsCount };
        }

        // Full backup import
        const clean = validateBackupPayload(payload);
        const curShifts = mode === 'replace' ? [] : ((await readJSONOrNull(STORE_FILES.shifts)) || []);
        const curTpls = mode === 'replace' ? [] : ((await readJSONOrNull(STORE_FILES.templates)) || []);
        const curEntries = mode === 'replace' ? [] : ((await readJSONOrNull(STORE_FILES.entries)) || []);
        const curHolidays = mode === 'replace' ? [] : ((await readJSONOrNull(STORE_FILES.holidays)) || []);

        const nextShifts = clean.shifts.length > 0
          ? upsertItems(curShifts, clean.shifts, 'id')
          : (mode === 'replace' ? structuredClone(DEFAULT_SHIFTS) : curShifts);

        const nextTpls = clean.templates.length > 0
          ? upsertItems(curTpls, clean.templates, 'id')
          : (mode === 'replace' ? structuredClone(DEFAULT_TEMPLATES) : curTpls);

        const nextEntries = clean.entries.length > 0
          ? upsertItems(curEntries, clean.entries, 'date')
          : curEntries;

        const nextHolidays = clean.holidays.length > 0
          ? upsertItems(curHolidays, clean.holidays, 'date')
          : curHolidays;

        await Promise.all([
          atomicWriteJSON(STORE_FILES.shifts, nextShifts),
          atomicWriteJSON(STORE_FILES.templates, nextTpls),
          atomicWriteJSON(STORE_FILES.entries, nextEntries),
          atomicWriteJSON(STORE_FILES.holidays, nextHolidays)
        ]);

        if (
          clean.settings?.theme ||
          clean.settings?.sundayHourlyRate !== undefined ||
          Array.isArray(clean.settings?.calculatorPresets)
        ) {
          const curMeta = (await readJSONOrNull(STORE_FILES.meta)) || {};
          await atomicWriteJSON(STORE_FILES.meta, {
            ...curMeta,
            ...(clean.settings.theme ? { theme: clean.settings.theme } : {}),
            ...(clean.settings.sundayHourlyRate !== undefined
              ? { sundayHourlyRate: Math.max(0, Number(clean.settings.sundayHourlyRate) || 0) }
              : {}),
            ...(Array.isArray(clean.settings.calculatorPresets)
              ? { calculatorPresets: clean.settings.calculatorPresets }
              : {})
          });
        }

        return {
          ok: true,
          shiftsCount: clean.shifts.length,
          entriesCount: clean.entries.length,
          templatesCount: clean.templates.length,
          holidaysCount: clean.holidays.length
        };
      });

      return sendJSON(res, 200, result);
    }

    // POST /api/db/reset
    if (req.method === 'POST' && pathname === '/api/db/reset') {
      const result = await enqueueWrite(async () => {
        const curMeta = (await readJSONOrNull(STORE_FILES.meta)) || {};
        await Promise.all([
          atomicWriteJSON(STORE_FILES.shifts, structuredClone(DEFAULT_SHIFTS)),
          atomicWriteJSON(STORE_FILES.templates, structuredClone(DEFAULT_TEMPLATES)),
          atomicWriteJSON(STORE_FILES.entries, []),
          atomicWriteJSON(STORE_FILES.holidays, structuredClone(DEFAULT_HOLIDAYS)),
          atomicWriteJSON(STORE_FILES.meta, {
            ...curMeta,
            schemaVersion: SCHEMA_VERSION,
            theme: curMeta.theme || 'dark',
            storage: 'disk',
            resetAt: new Date().toISOString()
          })
        ]);
        return { ok: true };
      });
      return sendJSON(res, 200, result);
    }

    return sendJSON(res, 404, { error: 'Unknown API endpoint.' });
  } catch (err) {
    console.error('Disk DB API error:', err);
    return sendJSON(res, 400, { error: err?.message || 'Грешка при запис на диск.' });
  }
}

function getLocalNetworkUrls(port) {
  const urls = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${port}`);
      }
    }
  }
  return urls;
}

await ensureDiskDatabase();

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    let pathname = decodeURIComponent(reqUrl.pathname);

    if (pathname.startsWith('/api/db/')) {
      return await handleApiRequest(req, res, pathname);
    }

    if (pathname === '/') {
      pathname = '/index.html';
    }

    const normalized = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
    const filePath = path.join(__dirname, normalized);

    // Prevent serving raw internal data directory directly via static GET unless needed, and block traversal
    if (!filePath.startsWith(__dirname) || filePath.startsWith(DATA_DIR)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    let stat;
    try {
      stat = await fs.stat(filePath);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }

    const finalPath = stat.isDirectory() ? path.join(filePath, 'index.html') : filePath;
    const ext = path.extname(finalPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const data = await fs.readFile(finalPath);

    const isIcon = ext === '.png' || ext === '.svg' || ext === '.ico';
    const headers = {
      'Content-Type': contentType,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': isIcon
        ? 'public, max-age=3600'
        : 'no-store, no-cache, must-revalidate'
    };

    if (finalPath.endsWith('sw.js')) {
      headers['Service-Worker-Allowed'] = '/';
    }

    res.writeHead(200, headers);
    res.end(data);
  } catch (err) {
    console.error('Server error:', err);
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Internal server error');
  }
});

server.listen(PORT, HOST, () => {
  console.log('\n================================================');
  console.log('  Работен Календар PWA — Диск База (активна)!');
  console.log('================================================');
  console.log(`  Локално:  http://localhost:${PORT}`);
  const lanUrls = getLocalNetworkUrls(PORT);
  for (const url of lanUrls) {
    console.log(`  Мрежа:    ${url}`);
  }
  console.log(`  База на диск: ${DATA_DIR}`);
  console.log('  Датотеки: shifts.json, templates.json, entries.json, holidays.json, meta.json');
  console.log('================================================\n');
});
