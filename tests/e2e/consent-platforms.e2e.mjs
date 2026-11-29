// End-to-end: one fixture site per consent platform (see tests/fixtures/server.mjs).
// For each: no receipt before a choice → click "Reject all" → receipt from the right source.
// Platforms that store the choice are also loaded again with the extension's own data wiped,
// to check that a returning visitor's stored choice is read at page start.
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { startServer, FIXTURE_HOSTS } from '../fixtures/server.mjs';

const EXT = resolve(process.argv[2] ?? 'dist/chrome');
const CHROME = process.env.CHROME_BIN ?? '/usr/bin/google-chrome';
const PORT = Number(process.env.SMT_PORT ?? 8080);
const ONLY = process.env.SMT_ONLY ? process.env.SMT_ONLY.split(',') : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// kind → what the stored choice allows us to check
const PLATFORMS = [
  { kind: 'klaro', source: 'klaro', stored: true },
  { kind: 'klaroapi', source: 'klaro', stored: true },
  { kind: 'klarolate', source: 'klaro', stored: true },
  { kind: 'tarteaucitron', source: 'tarteaucitron', stored: true },
  { kind: 'cookieconsent', source: 'cookieconsent', stored: true },
  { kind: 'c15t', source: 'c15t', stored: true },
  { kind: 'shopify', source: 'shopify', stored: false },
  { kind: 'gcm', source: 'gcm', stored: false },
  { kind: 'gcmrepeat', source: 'gcm', stored: false },
  { kind: 'gcmreload', source: 'gcm', stored: false },
  { kind: 'gcmforge', source: 'gcm', stored: false },
  { kind: 'uet', source: 'uet', stored: false },
].filter((p) => !ONLY || ONLY.includes(p.kind));

const { srv } = await startServer(PORT);
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    `--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`,
    `--host-resolver-rules=${FIXTURE_HOSTS.map((h) => `MAP ${h} 127.0.0.1:${PORT}`).join(', ')}`,
    '--no-sandbox', '--no-first-run', '--no-proxy-server', '--disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable',
  ],
});

const failures = [];
try {
  const sw = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('background.js'), { timeout: 15000 });
  const extId = new URL(sw.url()).host;
  await sleep(1500);
  const ext = await browser.newPage();
  await ext.goto(`chrome-extension://${extId}/dashboard.html`);
  const report = async (host) => {
    const tabId = await ext.evaluate(async (h) => (await chrome.tabs.query({ url: `http://${h}/*` }))[0]?.id, host);
    return ext.evaluate((id) => chrome.runtime.sendMessage({ type: 'getTabReport', tabId: id }), tabId);
  };
  const p161 = (rep, phase) => rep.orgs.find((o) => /Platform161/.test(o.orgName))?.phases[phase];

  for (const p of PLATFORMS) {
    const host = `${p.kind}-fixture.com`;
    const page = await browser.newPage();
    try {
      await page.goto(`http://${host}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
      await sleep(1800);
      const before = await report(host);
      assert.equal(before.receipt, null, 'no receipt before the visitor chooses');

      await page.click('#reject');
      await sleep(2800);
      const after = await report(host);
      assert.equal(after.receipt?.choice, 'rejected', 'receipt after clicking reject');
      assert.equal(after.receipt?.source, p.source, 'receipt source');
      assert.ok(p161(after, 'after_reject')?.requests >= 1, 'tracker after the reject is labeled after_reject');
      assert.ok(!JSON.stringify(after.receipts).includes('fixtureid0001') && !JSON.stringify(after.receipts).includes('sub_fixtureSubject01'), 'stored IDs are not kept in receipts');

      if (p.kind === 'uet') {
        const r10 = after.findings.find((f) => f.rule === 'R10');
        assert.ok(r10 && /^Microsoft still received/.test(r10.text), 'R10 names Microsoft for UET consent-denied pings');
      }

      if (p.stored) {
        // Returning visitor whose choice the extension never saw (for example, made before install).
        await ext.evaluate(() => chrome.runtime.sendMessage({ type: 'wipe' }));
        await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 });
        await sleep(1800);
        const back = await report(host);
        assert.equal(back.receipt?.choice, 'rejected', 'stored choice is read on a return visit');
        assert.equal(back.receipt?.source, p.source, 'return-visit receipt source');
        assert.equal(back.receipts.length, 1, 'one receipt for the stored choice, with no provisional misreading before it');
        assert.ok(p161(back, 'after_reject')?.requests >= 1, 'tracker fired at page load counts as after the stored reject');
        assert.equal(p161(back, 'pre_choice'), undefined, 'nothing on a return visit is labeled "before any choice"');
      }
      console.log(`PASS ${p.kind}`);
    } catch (e) {
      failures.push(p.kind);
      console.error(`FAIL ${p.kind}: ${e.message}`);
    }
    await page.close().catch(() => {});
  }

  // A page cannot backdate a receipt by claiming its choice "was already stored at page start".
  if (!ONLY || ONLY.includes('forgeatload')) {
    const host = 'forgeatload-fixture.com';
    const page = await browser.newPage();
    try {
      // First load plants an unrelated cookie shaped like a consent record. On the second load (with the
      // extension's own data wiped) the page points its claim at that cookie, which did exist at page start.
      await page.goto(`http://${host}/`, { waitUntil: 'domcontentloaded', timeout: 20000 });
      await sleep(1500);
      await ext.evaluate(() => chrome.runtime.sendMessage({ type: 'wipe' }));
      await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 });
      await sleep(2800);
      const rep = await report(host);
      assert.ok(p161(rep, 'pre_choice')?.requests >= 1, 'tracker fired before the forged claim stays "before any choice"');
      assert.equal(p161(rep, 'after_reject'), undefined, 'a forged "stored at page start" claim does not relabel earlier requests');
      console.log('PASS forgeatload');
    } catch (e) {
      failures.push('forgeatload');
      console.error(`FAIL forgeatload: ${e.message}`);
    }
    await page.close().catch(() => {});
  }
} catch (e) {
  failures.push('setup');
  console.error('FAIL setup', e);
} finally {
  await browser.close();
  srv.close();
}
console.log(failures.length ? `\nCONSENT PLATFORMS E2E: FAIL (${failures.join(', ')})` : '\nCONSENT PLATFORMS E2E: PASS');
process.exit(failures.length ? 1 : 0);
