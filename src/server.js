import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { readDb, writeDb } from './store.js';
import { extractResumeText, tailorResumeForJD } from './resumeEngine.js';
import { runPortalWorkflow } from './worker.js';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(cors());
app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.resolve('public')));

const upload = multer({ dest: path.resolve('uploads/') });

// Server-Sent Events (SSE) for live Playwright logs
const sseClients = new Set();
function broadcast(event) {
  const payload = `data: ${JSON.stringify({ ts: new Date().toISOString(), ...event })}\n\n`;
  for (const res of sseClients) res.write(payload);
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    dryRun: String(process.env.DRY_RUN ?? 'true').toLowerCase() !== 'false',
    sessions: ['linkedin', 'naukri', 'indeed'].filter(p => fs.existsSync(path.resolve(`sessions/${p}.json`)))
  });
});

app.get('/api/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();
  sseClients.add(res);
  req.on('close', () => sseClients.delete(res));
});

app.get('/api/applications', (_req, res) => {
  const db = readDb();
  res.json({ applications: db.applications, stats: db.stats, masterResume: db.masterResume });
});

app.post('/api/resume/upload', upload.single('resume'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No resume file uploaded.' });
  const text = extractResumeText(req.file.path, req.body?.text || '');
  const db = readDb();
  db.masterResume = {
    filename: req.file.originalname,
    path: req.file.path,
    text,
    updatedAt: new Date().toISOString()
  };
  writeDb(db);
  res.json({ ok: true, masterResume: db.masterResume });
});

app.post('/api/resume/tailor', async (req, res) => {
  try {
    const db = readDb();
    const { jobTitle, company, jdText, skills, masterText } = req.body || {};
    const result = await tailorResumeForJD({
      masterText: masterText || db.masterResume?.text || '',
      jobTitle: jobTitle || 'Automation Engineer',
      company: company || 'Target Company',
      jdText: jdText || '',
      skills: Array.isArray(skills) ? skills : []
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

let isRunning = false;
app.post('/api/workflow/execute', async (req, res) => {
  if (isRunning) return res.status(409).json({ error: 'A workflow run is already in progress.' });
  isRunning = true;
  res.json({ ok: true, message: 'Workflow started. Subscribe to /api/stream for live logs.' });

  const db = readDb();
  const { portals, role, location, minMatch, autoTailor, masterResumeText } = req.body || {};

  try {
    await runPortalWorkflow({
      portals: Array.isArray(portals) && portals.length ? portals : ['linkedin', 'naukri'],
      role: role || 'Automation Engineer',
      location: location || 'Bengaluru',
      minMatch: Number(minMatch) || 65,
      autoTailor: autoTailor !== false,
      masterResumeText: masterResumeText || db.masterResume?.text || '',
      emit: broadcast
    });
  } catch (err) {
    broadcast({ level: 'error', message: `Fatal worker error: ${err.message}` });
  } finally {
    isRunning = false;
  }
});

app.listen(PORT, () => {
  console.log(`JobPilot Production Worker running at http://localhost:${PORT}`);
  console.log(`DRY_RUN=${process.env.DRY_RUN ?? 'true'} | HEADLESS=${process.env.HEADLESS ?? 'false'}`);
});
