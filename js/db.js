// Hybrid database client:
// 1) Local Node server (node server.mjs): 100% Disk JSON files via ./api/db/* (zero browser storage).
// 2) Online static hosting (GitHub Pages / Netlify / Vercel / offline PWA): local on-device IndexedDB.

import {
  DEFAULT_HOLIDAYS,
  DEFAULT_SHIFTS,
  DEFAULT_TEMPLATES,
  SCHEMA_VERSION,
  validateBackupPayload,
  validateShiftsPayload,
  validateTemplatesPayload
} from './defaults.js';

export { DEFAULT_HOLIDAYS, DEFAULT_SHIFTS, DEFAULT_TEMPLATES, SCHEMA_VERSION };

const ONLINE_IDB_NAME = 'RabotenKalendarOnlineDB';
const ONLINE_IDB_VERSION = 1;
const LEGACY_IDB_NAME = 'RabotenKalendarDB';
const LEGACY_LS_KEY = 'raboten_kalendar_fallback_v1';

class HybridDB {
  constructor() {
    this.storageMode = 'disk'; // 'disk' | 'indexeddb'
    this.dataDir = '';
    this.files = ['shifts.json', 'templates.json', 'entries.json', 'holidays.json', 'meta.json'];
    this.connected = false;
    this.idb = null;
    this.cachedInitialDiskState = null;
  }

  async #purgeBrowserStorage() {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(LEGACY_LS_KEY);
      }
    } catch {
      // ignore
    }
    try {
      if (typeof indexedDB !== 'undefined' && typeof indexedDB.deleteDatabase === 'function') {
        indexedDB.deleteDatabase(LEGACY_IDB_NAME);
        indexedDB.deleteDatabase(ONLINE_IDB_NAME);
      }
    } catch {
      // ignore
    }
  }

  async #requestDisk(apiPath, options = {}) {
    const res = await fetch(apiPath, {
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      },
      ...options
    });

    const ct = res.headers.get('content-type') || '';
    let data = null;
    if (ct.includes('application/json')) {
      try {
        data = await res.json();
      } catch {
        data = null;
      }
    }

    if (!res.ok || !data) {
      throw new Error(data?.error || `HTTP ${res.status}`);
    }
    this.connected = true;
    return data;
  }

  async #openOnlineIDB() {
    if (this.idb) return this.idb;

    this.idb = await new Promise((resolve, reject) => {
      const req = indexedDB.open(ONLINE_IDB_NAME, ONLINE_IDB_VERSION);
      req.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains('shifts')) db.createObjectStore('shifts', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('templates')) db.createObjectStore('templates', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('entries')) db.createObjectStore('entries', { keyPath: 'date' });
        if (!db.objectStoreNames.contains('holidays')) db.createObjectStore('holidays', { keyPath: 'date' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });

    const seeded = await this.#idbGetMeta('seeded');
    if (!seeded) {
      await this.#idbSeedDefaults();
    }
    this.connected = true;
    return this.idb;
  }

  async #idbGetAll(storeName) {
    return new Promise((resolve, reject) => {
      const tx = this.idb.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async #idbPutMany(storeName, items) {
    if (!Array.isArray(items) || items.length === 0) return;
    return new Promise((resolve, reject) => {
      const tx = this.idb.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      for (const item of items) store.put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async #idbRemove(storeName, key) {
    return new Promise((resolve, reject) => {
      const tx = this.idb.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async #idbClear(storeName) {
    return new Promise((resolve, reject) => {
      const tx = this.idb.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async #idbGetMeta(key) {
    return new Promise((resolve, reject) => {
      const tx = this.idb.transaction('meta', 'readonly');
      const req = tx.objectStore('meta').get(key);
      req.onsuccess = () => resolve(req.result ? req.result.value : undefined);
      req.onerror = () => reject(req.error);
    });
  }

  async #idbSetMeta(key, value) {
    return new Promise((resolve, reject) => {
      const tx = this.idb.transaction('meta', 'readwrite');
      tx.objectStore('meta').put({ key, value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async #fetchStaticSeed(url, fallback) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) {
        const json = await res.json();
        if (Array.isArray(json) && json.length > 0) return json;
      }
    } catch {
      // fallback to bundled defaults
    }
    return structuredClone(fallback);
  }

  async #idbSeedDefaults() {
    const [shifts, templates, holidays] = await Promise.all([
      this.#fetchStaticSeed('./data/shifts.json', DEFAULT_SHIFTS),
      this.#fetchStaticSeed('./data/templates.json', DEFAULT_TEMPLATES),
      this.#fetchStaticSeed('./data/holidays.json', DEFAULT_HOLIDAYS)
    ]);

    await Promise.all([
      this.#idbPutMany('shifts', shifts),
      this.#idbPutMany('templates', templates),
      this.#idbPutMany('holidays', holidays),
      this.#idbSetMeta('seeded', true),
      this.#idbSetMeta('theme', (await this.#idbGetMeta('theme')) || 'dark'),
      this.#idbSetMeta('sundayHourlyRate', Number(await this.#idbGetMeta('sundayHourlyRate')) || 0)
    ]);
  }

  async init() {
    // Probe local disk API first
    try {
      const state = await this.#requestDisk('./api/db/state', { method: 'GET' });
      if (state && Array.isArray(state.shifts) && typeof state.dataDir === 'string') {
        this.storageMode = 'disk';
        this.cachedInitialDiskState = state;
        await this.#purgeBrowserStorage();
        return;
      }
    } catch {
      // Static online hosting (GitHub Pages / offline PWA) -> switch to on-device IndexedDB
    }

    this.storageMode = 'indexeddb';
    await this.#openOnlineIDB();
  }

  async loadAllState() {
    if (this.storageMode === 'disk') {
      const raw = this.cachedInitialDiskState || await this.#requestDisk('./api/db/state', { method: 'GET' });
      this.cachedInitialDiskState = null;
      this.dataDir = raw.dataDir || '';
      this.files = Array.isArray(raw.files) ? raw.files : this.files;
      return this.#formatState(raw.shifts, raw.entries, raw.holidays, raw.templates, raw.meta);
    }

    await this.#openOnlineIDB();
    const [shifts, entries, holidays, templates, theme, sundayHourlyRate, calculatorSettings, calculatorPresets] = await Promise.all([
      this.#idbGetAll('shifts'),
      this.#idbGetAll('entries'),
      this.#idbGetAll('holidays'),
      this.#idbGetAll('templates'),
      this.#idbGetMeta('theme'),
      this.#idbGetMeta('sundayHourlyRate'),
      this.#idbGetMeta('calculatorSettings'),
      this.#idbGetMeta('calculatorPresets')
    ]);
    return this.#formatState(shifts, entries, holidays, templates, {
      theme,
      sundayHourlyRate,
      calculatorSettings,
      calculatorPresets
    });
  }

  #formatState(rawShifts, rawEntries, rawHolidays, rawTemplates, meta) {
    const shifts = [...(rawShifts || [])].sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
    const templates = rawTemplates || [];
    const entriesMap = new Map();
    for (const entry of rawEntries || []) {
      if (entry && entry.date) entriesMap.set(entry.date, entry);
    }
    const holidaysMap = new Map();
    for (const h of rawHolidays || []) {
      if (h && h.date) holidaysMap.set(h.date, h);
    }

    return {
      shifts,
      entriesMap,
      holidaysMap,
      templates,
      theme: meta?.theme || 'dark',
      sundayHourlyRate: Math.max(0, Number(meta?.sundayHourlyRate) || 0),
      calculatorSettings: meta?.calculatorSettings || null,
      calculatorPresets: Array.isArray(meta?.calculatorPresets) ? meta.calculatorPresets : []
    };
  }

  async put(storeName, value) {
    if (this.storageMode === 'disk') {
      await this.#requestDisk(`./api/db/store/${storeName}`, {
        method: 'PUT',
        body: JSON.stringify({ item: value })
      });
      return value;
    }
    await this.#openOnlineIDB();
    await this.#idbPutMany(storeName, [value]);
    return value;
  }

  async putMany(storeName, values) {
    if (!Array.isArray(values) || values.length === 0) return;
    if (this.storageMode === 'disk') {
      await this.#requestDisk(`./api/db/store/${storeName}`, {
        method: 'PUT',
        body: JSON.stringify({ items: values })
      });
      return;
    }
    await this.#openOnlineIDB();
    await this.#idbPutMany(storeName, values);
  }

  async remove(storeName, key) {
    if (this.storageMode === 'disk') {
      await this.#requestDisk(`./api/db/store/${storeName}/${encodeURIComponent(key)}`, {
        method: 'DELETE'
      });
      return;
    }
    await this.#openOnlineIDB();
    await this.#idbRemove(storeName, key);
  }

  async setMeta(key, value) {
    if (this.storageMode === 'disk') {
      await this.#requestDisk('./api/db/meta', {
        method: 'PUT',
        body: JSON.stringify({ key, value })
      });
      return;
    }
    await this.#openOnlineIDB();
    await this.#idbSetMeta(key, value);
  }

  async #getRawSnapshot() {
    if (this.storageMode === 'disk') {
      return this.#requestDisk('./api/db/state', { method: 'GET' });
    }
    await this.#openOnlineIDB();
    const [shifts, entries, holidays, templates, theme, sundayHourlyRate, calculatorPresets] = await Promise.all([
      this.#idbGetAll('shifts'),
      this.#idbGetAll('entries'),
      this.#idbGetAll('holidays'),
      this.#idbGetAll('templates'),
      this.#idbGetMeta('theme'),
      this.#idbGetMeta('sundayHourlyRate'),
      this.#idbGetMeta('calculatorPresets')
    ]);
    return { shifts, entries, holidays, templates, meta: { theme, sundayHourlyRate, calculatorPresets } };
  }

  async exportBackup() {
    const raw = await this.#getRawSnapshot();
    return {
      app: 'RabotenKalendar',
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      data: {
        shifts: raw.shifts || [],
        entries: raw.entries || [],
        holidays: raw.holidays || [],
        templates: raw.templates || [],
        settings: {
          theme: raw.meta?.theme || 'dark',
          sundayHourlyRate: Math.max(0, Number(raw.meta?.sundayHourlyRate) || 0),
          calculatorPresets: Array.isArray(raw.meta?.calculatorPresets) ? raw.meta.calculatorPresets : []
        }
      }
    };
  }

  validateBackup(payload) {
    return validateBackupPayload(payload);
  }

  async importBackup(payload, mode = 'merge') {
    const clean = validateBackupPayload(payload);
    if (this.storageMode === 'disk') {
      return this.#requestDisk('./api/db/import', {
        method: 'POST',
        body: JSON.stringify({ scope: 'full', mode, payload })
      });
    }

    await this.#openOnlineIDB();
    if (mode === 'replace') {
      await Promise.all([
        this.#idbClear('shifts'),
        this.#idbClear('entries'),
        this.#idbClear('holidays'),
        this.#idbClear('templates')
      ]);
    }

    if (clean.shifts.length > 0) await this.#idbPutMany('shifts', clean.shifts);
    else if (mode === 'replace') await this.#idbPutMany('shifts', structuredClone(DEFAULT_SHIFTS));

    if (clean.templates.length > 0) await this.#idbPutMany('templates', clean.templates);
    else if (mode === 'replace') await this.#idbPutMany('templates', structuredClone(DEFAULT_TEMPLATES));

    if (clean.entries.length > 0) await this.#idbPutMany('entries', clean.entries);
    if (clean.holidays.length > 0) await this.#idbPutMany('holidays', clean.holidays);
    else if (mode === 'replace') await this.#idbPutMany('holidays', structuredClone(DEFAULT_HOLIDAYS));

    if (clean.settings?.theme) await this.#idbSetMeta('theme', clean.settings.theme);
    if (clean.settings?.sundayHourlyRate !== undefined) {
      await this.#idbSetMeta('sundayHourlyRate', Math.max(0, Number(clean.settings.sundayHourlyRate) || 0));
    }
    if (Array.isArray(clean.settings?.calculatorPresets)) {
      await this.#idbSetMeta('calculatorPresets', clean.settings.calculatorPresets);
    }

    return {
      shiftsCount: clean.shifts.length,
      entriesCount: clean.entries.length,
      templatesCount: clean.templates.length,
      holidaysCount: clean.holidays.length
    };
  }

  async exportShiftsOnly() {
    const raw = await this.#getRawSnapshot();
    const shifts = [...(raw.shifts || [])].sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
    return {
      app: 'RabotenKalendar',
      exportType: 'shifts',
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      shifts
    };
  }

  validateShiftsImport(payload) {
    return validateShiftsPayload(payload);
  }

  async importShiftsOnly(payload, mode = 'merge') {
    const validShifts = validateShiftsPayload(payload);
    if (this.storageMode === 'disk') {
      return this.#requestDisk('./api/db/import', {
        method: 'POST',
        body: JSON.stringify({ scope: 'shifts', mode, payload })
      });
    }
    await this.#openOnlineIDB();
    if (mode === 'replace') await this.#idbClear('shifts');
    await this.#idbPutMany('shifts', validShifts);
    return { shiftsCount: validShifts.length };
  }

  async exportTemplatesOnly(templateId = null) {
    const raw = await this.#getRawSnapshot();
    const allTemplates = raw.templates || [];
    const allShifts = raw.shifts || [];
    const templates = templateId
      ? allTemplates.filter((t) => t.id === templateId)
      : allTemplates;

    const usedShiftIds = new Set();
    for (const tpl of templates) {
      for (const day of tpl.days || []) {
        if (day?.primaryShiftId) usedShiftIds.add(day.primaryShiftId);
        if (day?.secondaryShiftId) usedShiftIds.add(day.secondaryShiftId);
      }
    }
    const referencedShifts = allShifts.filter((s) => usedShiftIds.has(s.id));

    return {
      app: 'RabotenKalendar',
      exportType: 'templates',
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      templates,
      referencedShifts
    };
  }

  validateTemplatesImport(payload) {
    return validateTemplatesPayload(payload);
  }

  async importTemplatesOnly(payload, mode = 'merge') {
    const { templates, referencedShifts } = validateTemplatesPayload(payload);
    if (this.storageMode === 'disk') {
      return this.#requestDisk('./api/db/import', {
        method: 'POST',
        body: JSON.stringify({ scope: 'templates', mode, payload })
      });
    }

    await this.#openOnlineIDB();
    if (mode === 'replace') await this.#idbClear('templates');
    await this.#idbPutMany('templates', templates);

    let addedShiftsCount = 0;
    if (referencedShifts.length > 0) {
      const existingShifts = await this.#idbGetAll('shifts');
      const existingIds = new Set(existingShifts.map((s) => s.id));
      const missing = referencedShifts.filter((s) => !existingIds.has(s.id));
      if (missing.length > 0) {
        await this.#idbPutMany('shifts', missing);
        addedShiftsCount = missing.length;
      }
    }
    return { templatesCount: templates.length, addedShiftsCount };
  }

  async resetAll() {
    if (this.storageMode === 'disk') {
      await this.#requestDisk('./api/db/reset', { method: 'POST' });
      return;
    }
    await this.#openOnlineIDB();
    await Promise.all([
      this.#idbClear('shifts'),
      this.#idbClear('entries'),
      this.#idbClear('holidays'),
      this.#idbClear('templates')
    ]);
    await this.#idbSeedDefaults();
  }
}

export const db = new HybridDB();
