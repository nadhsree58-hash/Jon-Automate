import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { hasApplied, recordApplication, getPortalUsedToday } from './store.js';
import { tailorResumeForJD } from './resumeEngine.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const randBetween = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

function getSessionPath(portalId) {
  return path.resolve(`sessions/${portalId}.json`);
}

function buildSearchUrl(portalId, role, location) {
  const q = encodeURIComponent(role || 'Automation Engineer');
  const loc = encodeURIComponent(location === 'ALL' ? 'India' : location || 'India');
  if (portalId === 'linkedin') {
    return `https://www.linkedin.com/jobs/search/?keywords=${q}&location=${loc}&f_AL=true`;
  }
  if (portalId === 'naukri') {
    const slug = (role || 'automation-engineer').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const locSlug = (location && location !== 'ALL') ? `-in-${location.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` : '';
    return `https://www.naukri.com/${slug}-jobs${locSlug}`;
  }
  return `https://in.indeed.com/jobs?q=${q}&l=${loc}`;
}

/**
 * Executes a single Playwright portal run with saved storageState,
 * human-like delays, per-portal caps, DRY_RUN safety, and screenshot-on-error.
 */
export async function runPortalWorkflow({
  portals = ['linkedin', 'naukri'],
  role = 'Automation Engineer',
  location = 'Bengaluru',
  minMatch = 65,
  autoTailor = true,
  masterResumeText = '',
  emit = () => {}
}) {
  const dryRun = String(process.env.DRY_RUN ?? 'true').toLowerCase() !== 'false';
  const headless = String(process.env.HEADLESS ?? 'false').toLowerCase() === 'true';
  const minDelay = Number(process.env.MIN_DELAY_MS) || 4500;
  const maxDelay = Number(process.env.MAX_DELAY_MS) || 11000;
  const dailyCap = Number(process.env.DAILY_APPLY_CAP) || 25;

  const portalLimits = {
    linkedin: Number(process.env.PORTAL_LINKEDIN_LIMIT) || 12,
    naukri: Number(process.env.PORTAL_NAUKRI_LIMIT) || 15,
    indeed: 10
  };

  fs.mkdirSync(path.resolve('logs'), { recursive: true });
  const browser = await chromium.launch({ headless });
  let totalSubmitted = 0;

  try {
    for (const portal of portals) {
      const sessionFile = getSessionPath(portal);
      if (!fs.existsSync(sessionFile)) {
        emit({ level: 'warn', message: `[${portal}] No saved session found at sessions/${portal}.json. Run "npm run login" first.` });
        continue;
      }

      const usedToday = getPortalUsedToday(portal);
      const limit = portalLimits[portal] || 10;
      if (usedToday >= limit) {
        emit({ level: 'warn', message: `[${portal}] Daily portal cap (${limit}) already reached.` });
        continue;
      }

      emit({ level: 'step', message: `[${portal}] Launching browser context with saved session...` });
      const context = await browser.newContext({ storageState: sessionFile });
      const page = await context.newPage();

      try {
        const url = buildSearchUrl(portal, role, location);
        emit({ level: 'step', message: `[${portal}] Navigating to ${url}` });
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
        await sleep(randBetween(2500, 4500));

        // Capture a diagnostic screenshot so you can verify logged-in state & selectors
        const shotPath = path.resolve(`logs/${portal}-search-${Date.now()}.png`);
        await page.screenshot({ path: shotPath, fullPage: false });

        // NOTE: Portal DOM selectors change frequently. Verify these selectors against your live session
        // with DRY_RUN=true before enabling real submissions.
        const cards = portal === 'linkedin'
          ? await page.locator('.job-card-container').all()
          : portal === 'naukri'
            ? await page.locator('.srp-jobtuple-wrapper, article.jobTuple').all()
            : await page.locator('.job_seen_beacon').all();

        emit({ level: 'info', message: `[${portal}] Found ${cards.length} visible job cards (screenshot saved).` });

        for (const card of cards.slice(0, Math.min(5, limit - usedToday))) {
          if (totalSubmitted >= dailyCap) break;

          const rawText = (await card.innerText().catch(() => '')).trim();
          const lines = rawText.split('\n').map(l => l.trim()).filter(Boolean);
          const title = lines[0] || role;
          const company = lines[1] || 'Company';
          const jobKey = `${portal}:${company}:${title}`.toLowerCase();

          if (hasApplied(jobKey)) {
            emit({ level: 'warn', message: `[${portal}] Skipping duplicate: ${title} @ ${company}` });
            continue;
          }

          let tailoredInfo = { filename: 'Master_Resume.txt', mode: 'master' };
          if (autoTailor) {
            tailoredInfo = await tailorResumeForJD({
              masterText: masterResumeText,
              jobTitle: title,
              company,
              jdText: rawText,
              skills: role.split(/[, ]+/).filter(Boolean)
            });
            emit({ level: 'step', message: `[Resume AI] Tailored ${tailoredInfo.filename} (${tailoredInfo.mode})` });
          }

          if (dryRun) {
            emit({ level: 'ok', message: `[DRY_RUN] Would apply to "${title}" @ ${company} (${portal}) with ${tailoredInfo.filename}` });
            recordApplication({
              jobKey, title, company, portal, location,
              matchScore: Math.max(minMatch, 78),
              resumeFile: tailoredInfo.filename,
              status: 'DryRun'
            });
            totalSubmitted++;
          } else {
            // LIVE APPLY STEP: Click card, locate Easy Apply / Apply button, upload tailoredInfo.path if prompted.
            await card.click().catch(() => {});
            await sleep(randBetween(1800, 3200));
            const applyBtn = page.getByRole('button', { name: /easy apply|apply now|apply/i }).first();
            if (await applyBtn.isVisible().catch(() => false)) {
              await applyBtn.click();
              await sleep(randBetween(1500, 2500));
              const fileInput = page.locator('input[type="file"]').first();
              if (autoTailor && tailoredInfo.path && await fileInput.count() > 0) {
                await fileInput.setInputFiles(tailoredInfo.path).catch(() => {});
              }
              emit({ level: 'ok', message: `[LIVE] Opened & prepared application for "${title}" @ ${company}. Complete final submit if screening questions appear.` });
              recordApplication({
                jobKey, title, company, portal, location,
                matchScore: Math.max(minMatch, 78),
                resumeFile: tailoredInfo.filename,
                status: 'Applied'
              });
              totalSubmitted++;
            } else {
              emit({ level: 'warn', message: `[${portal}] Apply button not found for "${title}" — skipped safely.` });
            }
          }

          await sleep(randBetween(minDelay, maxDelay));
        }
      } catch (err) {
        const errShot = path.resolve(`logs/${portal}-error-${Date.now()}.png`);
        await page.screenshot({ path: errShot }).catch(() => {});
        emit({ level: 'error', message: `[${portal}] Error: ${err.message} (saved ${path.basename(errShot)})` });
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }

  emit({ level: 'ok', message: `[Worker] Completed. Processed ${totalSubmitted} job(s) (DRY_RUN=${dryRun}).` });
  return { totalSubmitted, dryRun };
}
