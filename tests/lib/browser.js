// Puppeteer wrapper. Centralizes browser launch + page setup so test cases
// stay focused on the *what*, not the *how*.

const kit = require('web-test-kit/lib/browser');
const { installCdnShim } = require('./cdn');
const { setNow } = require('web-test-kit/lib/clock');

// Every page the harness opens runs in this time zone, whatever the machine's,
// so a case sees the same local date and hour everywhere. Phoenix has no DST.
// Keep it equal to KIT_TIME_ZONE in test-kit.config.sh, which the runner
// exports to Node.
const TIME_ZONE = 'America/Phoenix';

// The kit's browser core, with this app's settings: every page opened through
// browser.newPage() gets the CDN shim (pages made any other way do not), and
// resizeTo waits on the bottom nav.
const { launch, launchChrome, resizeTo } = kit.createBrowser({
    timeZone: TIME_ZONE,
    shellSelector: '.bottom-nav',
    onNewPage: installCdnShim,
});
const { attachConsole, waitFor, tap, waitForPageTime } = kit;

// Waits for the app shell to render: the header and the bottom nav exist.
async function waitForApp(page, timeoutMs = 8000) {
    try {
        await page.waitForFunction(() =>
            !!document.querySelector('.header') && !!document.querySelector('.bottom-nav'),
            { timeout: timeoutMs, polling: 50 });
    } catch (err) {
        throw new Error('timed out after ' + (timeoutMs / 1000) + 's waiting for the app shell ' +
            '(no .header and .bottom-nav)');
    }
}

const waitForStorageKey = (page, ns, key) =>
    waitFor(page, `${key} to appear in localStorage`,
        (ns, key) => !!localStorage.getItem(ns + key), ns, key);

module.exports = { launch, launchChrome, setNow, TIME_ZONE, attachConsole, waitForApp,
                   resizeTo, waitFor, waitForPageTime, tap, waitForStorageKey };
