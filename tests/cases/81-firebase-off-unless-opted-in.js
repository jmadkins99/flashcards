// What this test covers
// ----------------------
// On localhost and in tests Firebase stays off unless a developer opts in:
// the page loads no Firebase SDK, Settings offers no sign-in, and the app
// runs on localStorage alone.

const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
const { openSettings } = require('../lib/settings');

(async () => {
    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);
        const sdkRequests = [];
        page.on('request', (r) => { if (r.url().includes('gstatic.com')) sdkRequests.push(r.url()); });
        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);
        eq(await page.evaluate(() => cloudSync.ready), 'off', 'sync is off');
        eq(await page.evaluate(() => typeof firebase), 'undefined', 'no Firebase SDK is loaded');
        eq(sdkRequests, [], 'the page asked Google for nothing');

        await openSettings(page);
        eq(await page.evaluate(() => Array.from(document.querySelectorAll('.modal .modal-btn')).map((b) => b.textContent.trim())),
            ['Close'], 'Settings offers neither Sign in nor Sign out');

        eq(errors, [], 'no console errors');
        console.log('PASS: Firebase stays off unless a developer opts in.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
