import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser, type Page } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';

const configFile = resolve(process.cwd(), 'vite.config.ts');
const chromiumCandidates = [
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  process.env.CHROME_BIN,
  '/repl/tools/bin/chromium',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter((candidate): candidate is string => Boolean(candidate));

let server: ViteDevServer;
let browser: Browser;
let appUrl: string;

async function expectVisible(page: Page, text: string) {
  await page.getByText(text, { exact: true }).waitFor({ state: 'visible', timeout: 10_000 });
}

beforeAll(async () => {
  server = await createServer({
    configFile,
    logLevel: 'error',
    server: { host: '127.0.0.1', port: 0, strictPort: false },
  });
  await server.listen();

  const address = server.httpServer?.address();
  if (!address || typeof address === 'string') {
    throw new Error('Zabaan test server did not bind to a TCP port.');
  }
  appUrl = `http://127.0.0.1:${(address as AddressInfo).port}/`;

  const executablePath = chromiumCandidates.find((candidate) => existsSync(candidate));
  browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ['--no-sandbox'],
  });
}, 60_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
});

describe('real-browser deal-to-lock smoke test', () => {
  it('resolves a job-site demo audit, locks the deal, and verifies its SHA-256 proof', async () => {
    const page = await browser.newPage();
    try {
      await page.route('**/api/voice-config', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            cloudSttAvailable: false,
            cloudTtsAvailable: false,
            provider: 'webspeech',
          }),
        }),
      );

      await page.goto(appUrl, { waitUntil: 'domcontentloaded' });
      await page.getByRole('heading', { name: /Your word\./ }).waitFor({ state: 'visible' });
      await page.getByRole('button', { name: 'Play Vijayawada demo' }).click();

      await page.getByRole('heading', { name: 'Loophole Caught' }).waitFor({
        state: 'visible',
        timeout: 10_000,
      });
      const lockButton = page.getByRole('button', {
        name: 'Both Parties Confirm & Lock Zabaan',
      });
      expect(await lockButton.isDisabled()).toBe(true);

      await page.getByRole('button', { name: 'Play 5-Sec Voice Fix' }).click();
      await expectVisible(page, '3/3 passed');
      expect(await lockButton.isEnabled()).toBe(true);
      await lockButton.click();

      await page.getByRole('heading', { name: 'A promise, made solid.' }).waitFor({
        state: 'visible',
      });
      const seal = page
        .locator('section')
        .filter({ has: page.getByRole('heading', { name: 'Cryptographic Seal (SHA-256)' }) });
      const hash = (await seal.locator('code').textContent())?.trim() ?? '';
      expect(hash).toMatch(/^[a-f0-9]{64}$/);

      await page.getByRole('button', { name: 'Verify Hash' }).click();
      await expectVisible(
        page,
        '✓ Cryptographically verified on-device (0 bytes altered)',
      );

      await page.getByRole('button', { name: /Copy Hash & Verify/ }).click();
      await expectVisible(page, 'Verified — payload matches the SHA-256 proof.');

      const savedDeals = await page.evaluate(() =>
        JSON.parse(localStorage.getItem('zabaan-deals-v1') ?? '[]'),
      );
      expect(savedDeals).toHaveLength(1);
      expect(savedDeals[0].hash).toBe(hash);
      expect(createHash('sha256').update(savedDeals[0].payload, 'utf8').digest('hex')).toBe(hash);
    } finally {
      await page.close();
    }
  }, 60_000);
});
