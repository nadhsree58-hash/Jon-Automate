import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { chromium } from 'playwright';

const PORTALS = {
  linkedin: 'https://www.linkedin.com/login',
  naukri: 'https://www.naukri.com/nlogin/login',
  indeed: 'https://secure.indeed.com/auth'
};

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const waitEnter = prompt => new Promise(res => rl.question(prompt, res));

async function main() {
  const target = (process.argv[2] || '').toLowerCase();
  const list = target && PORTALS[target] ? [target] : Object.keys(PORTALS);

  fs.mkdirSync(path.resolve('sessions'), { recursive: true });
  const browser = await chromium.launch({ headless: false });

  try {
    for (const portal of list) {
      console.log(`\n=== Logging into ${portal.toUpperCase()} ===`);
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(PORTALS[portal], { waitUntil: 'domcontentloaded' });
      await waitEnter(`Complete sign-in (+ any OTP/2FA) for ${portal} in the browser window, then press ENTER here to save session... `);
      const outPath = path.resolve(`sessions/${portal}.json`);
      await context.storageState({ path: outPath });
      console.log(`Saved session to ${outPath}`);
      await context.close();
    }
  } finally {
    await browser.close();
    rl.close();
  }
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
