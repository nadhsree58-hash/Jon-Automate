import { syncApplicationToSupabase } from './supabaseClient.js';
import fs from 'node:fs';
import path from 'node:path';

const DB_PATH = path.resolve('data/db.json');

const DEFAULT_DB = {
  applications: [],
  masterResume: {
    filename: 'Master_Resume.txt',
    path: null,
    text: '',
    updatedAt: null
  },
  stats: {
    date: new Date().toISOString().slice(0, 10),
    byPortal: {}
  }
};

function ensureDb() {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  if (!fs.existsSync(DB_PATH)) {
    fs.writeFileSync(DB_PATH, JSON.stringify(DEFAULT_DB, null, 2));
  }
}

export function readDb() {
  ensureDb();
  const db = JSON.parse(fs.readFileSync(DB_PATH, 'utf-8'));
  const today = new Date().toISOString().slice(0, 10);
  if (!db.stats || db.stats.date !== today) {
    db.stats = { date: today, byPortal: {} };
    writeDb(db);
  }
  return db;
}

export function writeDb(db) {
  ensureDb();
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

export function hasApplied(jobKey) {
  const db = readDb();
  return db.applications.some(a => a.jobKey === jobKey && a.status !== 'Failed');
}

export function recordApplication(app) {
  const db = readDb();
  db.applications.unshift({
    id: `app-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    createdAt: new Date().toISOString(),
    ...app
  });
  db.stats.byPortal[app.portal] = (db.stats.byPortal[app.portal] || 0) + 1;
  writeDb(db);
  // Fire-and-forget cloud sync when Supabase env vars are configured
  syncApplicationToSupabase(db.applications[0]).catch(() => {});
  return db.applications[0];
}

export function getPortalUsedToday(portalId) {
  const db = readDb();
  return db.stats.byPortal[portalId] || 0;
}
