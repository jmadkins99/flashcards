// Puppeteer wrapper. Centralizes browser launch + page setup so test cases
// stay focused on the *what*, not the *how*.

const path = require('path');
const puppeteer = require(path.join(__dirname, '..', 'node_modules', 'puppeteer-core'));
const { installCdnShim } = require('./cdn');
const { setNow } = require('./clock');

// Every page the harness opens runs in this time zone, whatever the machine's,
// so a case sees the same local date and hour everywhere. Phoenix has no DST.
const TIME_ZONE = 'America/Phoenix';
// The Node process running a case (fixtures built from `new Date()`) and the
// Chrome it launches use the same zone, so they agree on what day it is.
// run.sh exports it too; this covers a case run by hand. Chrome's launch
// environment also carries it, which closes the first-script race of a popup
// that the CDP override below cannot win.
process.env.TZ = TIME_ZONE;

async function pinTimeZone(page) {
    const cdp = await page.createCDPSession();
    await cdp.send('Emulation.setTimezoneOverride', { timezoneId: TIME_ZONE });
}

// Try a few common chrome locations so this works on different boxes.
// puppeteer-core (unlike puppeteer) never downloads a browser of its own, so
// one of these has to exist. Set CHROME_PATH to override on an unusual box.
const CHROME_CANDIDATES = [
    process.env.CHROME_PATH,
    // Linux
    '/usr/bin/google-chrome',
    // Playwright's browser cache, which is what CI containers usually ship
    // instead of a system Chrome. A symlink, and statSync follows symlinks.
    '/opt/pw-browsers/chromium',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    // macOS
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    // Windows. Both Program Files variants plus the per-user install, which is
    // where Chrome lands when it is installed without admin rights.
    process.env.ProgramFiles && process.env.ProgramFiles + '\\Google\\Chrome\\Application\\chrome.exe',
    process.env['ProgramFiles(x86)'] && process.env['ProgramFiles(x86)'] + '\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA && process.env.LOCALAPPDATA + '\\Google\\Chrome\\Application\\chrome.exe',
].filter(Boolean);

function findChrome() {
    const fs = require('fs');
    for (const p of CHROME_CANDIDATES) {
        try { if (fs.statSync(p)) return p; } catch (_) {}
    }
    throw new Error(
        'No Chrome found. Set CHROME_PATH, or install Chrome. Tried:\n  ' +
        CHROME_CANDIDATES.join('\n  '));
}

// One Chrome, started the way every test Chrome is started. Used by launch()
// for a case run by hand, and by lib/slot-chrome.js for the runner's slot
// Chromes.
function launchChrome(userDataDir) {
    // Deliberately no FIXED userDataDir. Without one, Puppeteer creates a fresh
    // temp profile per launch (the only caller that passes one is run.sh, via
    // slot-chrome.js, with a folder unique to that one Chrome so that it can
    // delete it after force-killing the Chrome), so two Chromes never share the `flashcards-local:` localStorage
    // namespace. (Cases sharing ONE slot Chrome are isolated by a fresh browser
    // context each, which has storage of its own; see launch() below.) Setting
    // a fixed userDataDir here (a tempting way to shave launch time) would make
    // parallel runs silently nondeterministic rather than failing outright.
    // Cases also land on different ports, so they are different origins too;
    // that is a second layer, not the one to rely on.
    return puppeteer.launch({
        ...(userDataDir ? { userDataDir } : {}),
        executablePath: findChrome(),
        headless: 'new',
        env: { ...process.env, TZ: TIME_ZONE },
        // --disable-dev-shm-usage: containers default /dev/shm to 64 MB SHARED
        // across every concurrent Chrome, and renderers crash in ways that read
        // as random flakes. Costs nothing outside a container.
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
    });
}

// What a case gets from launch(): something with newPage() and close().
//
// Under run.sh, TEST_CHROME_WS names the slot's long-lived Chrome. A Chrome
// exit costs 2.6 to 19.5 s on Windows, a fresh browser context 0.03 to 0.3 s,
// so the runner keeps one Chrome per job slot for the whole run and each case
// connects to it and works in a context of its own (own storage, own cookies).
// close() then closes only that context and disconnects; the Chrome lives on.
// Run by hand (no TEST_CHROME_WS), launch() starts a Chrome of its own and
// close() ends it, exactly as before.
async function launch() {
    const ws = process.env.TEST_CHROME_WS;
    let browser;
    if (ws) {
        const shared = await puppeteer.connect({ browserWSEndpoint: ws });
        try {
            browser = await shared.createBrowserContext();
        } catch (err) {
            await shared.disconnect();
            throw err;
        }
        const closeContext = browser.close.bind(browser);
        browser.close = async () => {
            try { await closeContext(); } finally { await shared.disconnect(); }
        };
    } else {
        browser = await launchChrome();
    }
    // Every case builds its page with browser.newPage(), so wrapping it here
    // installs the CDN shim suite-wide without touching a single case file.
    const newPage = browser.newPage.bind(browser);
    browser.newPage = async (...args) => {
        const page = await newPage(...args);
        await pinTimeZone(page);
        await installCdnShim(page);
        return page;
    };
    // Tabs the app opens itself (window.open, target=_blank) never pass through
    // newPage, so pin them as they appear. Best effort: unlike newPage this
    // cannot finish before the new tab's first script, so a case that
    // depends on a popup's time zone should open it with newPage instead.
    browser.on('targetcreated', async (target) => {
        if (target.type() !== 'page') return;
        try { await pinTimeZone(await target.page()); } catch (_) {}
    });
    return browser;
}

// Surfaces page-side errors back to the test process so a silent JS failure
// in the app shows up as a clear test failure.
//
// Chrome reports a generic "Failed to load resource: 404" console error for
// every 404, with no URL in the message. To filter the harmless favicon
// 404, we also watch the network layer and ignore any 404 console error
// that lines up (timing-wise) with a favicon.ico request failure.
function attachConsole(page) {
    const errors = [];
    let faviconFailed = false;

    page.on('pageerror', err => errors.push(`[pageerror] ${err.message}`));
    page.on('response', resp => {
        if (resp.status() === 404 && resp.url().endsWith('/favicon.ico')) {
            faviconFailed = true;
        }
    });
    page.on('console', msg => {
        if (msg.type() !== 'error') return;
        const text = msg.text();
        // Swallow the matching favicon 404 console error.
        if (faviconFailed && /Failed to load resource.*404/i.test(text)) {
            faviconFailed = false;
            return;
        }
        errors.push(`[console.error] ${text}`);
    });
    return errors;
}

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

// Wait for something to become true in the page, instead of sleeping a fixed
// amount and hoping.
//
// A fixed sleep is a bet on how fast the machine is. Too short and the case
// fails spuriously; too long and every run pays for the worst case forever.
// Both halves of that bet got worse when run.sh started running six cases at
// once, because the machine is now busier exactly when a case is waiting.
//
// `label` is not decoration: when this throws, it is the only thing that says
// what the test was waiting for. "timed out waiting for the coach-code config
// to be written" is a bug report; "waitForFunction timed out" is a puzzle.
async function waitFor(page, label, fn, ...args) {
    try {
        await page.waitForFunction(fn, { timeout: 20000, polling: 50 }, ...args);
    } catch (err) {
        throw new Error(`timed out after 20s waiting for ${label}`);
    }
}

// A real tap: waits for the element, scrolls it to the middle of the screen
// and clicks its center through the browser's input pipeline, so hit-testing
// applies and an overlay covering it eats the tap, as it would for a thumb.
// Prefer it to `el.click()` inside page.evaluate, which skips hit-testing. To wait for a condition, use
// waitFor above, which polls rather than sleeping.
//
// Most buttons in the app have no id, so `text` narrows the selector's matches
// by label: a string must equal the trimmed textContent ('Edit' does not match
// 'Edit Plan'), a RegExp is tested against it, and the first match is tapped.
// Without `text` the selector goes to Puppeteer as it is, so its own selector
// syntax (`::-p-text(...)`, `aria/...`) still works; with it, the selector must
// be plain CSS.
//
// A button only the case can pick out, such as the arrow in one named row,
// can be passed as an ElementHandle instead of a selector (from
// page.evaluateHandle); it is tapped as it is, with no waiting.
async function tap(page, selector, { text, timeout = 20000 } = {}) {
    let el;
    if (typeof selector !== 'string') {
        el = selector && selector.asElement && selector.asElement();
        if (!el) throw new Error('tap: expected a selector or an ElementHandle, got ' + selector);
    } else {
        el = await findTapTarget(page, selector, text, timeout);
    }
    await el.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await el.click();
}

async function findTapTarget(page, selector, text, timeout) {
    const label = selector +
        (text === undefined ? '' : ` with text ${text instanceof RegExp ? text : JSON.stringify(text)}`);
    // A RegExp cannot cross into the page, so it goes as source and flags.
    const want = text instanceof RegExp ? { re: text.source, flags: text.flags }
        : text === undefined ? null : { eq: String(text) };
    try {
        if (!want) return await page.waitForSelector(selector, { timeout });
        const handle = await page.waitForFunction((sel, want) => {
            const re = want.re !== undefined && new RegExp(want.re, want.flags);
            return Array.from(document.querySelectorAll(sel)).find((e) => {
                const t = e.textContent.trim();
                if (!re) return t === want.eq;
                re.lastIndex = 0; // g and y make test() resume where the last element left off
                return re.test(t);
            }) || false;
        }, { timeout, polling: 50 }, selector, want);
        return handle.asElement();
    } catch (err) {
        throw new Error(`timed out after ${timeout / 1000}s waiting for ${label} to exist`);
    }
}

// Wait until the page's own clock reads `ms` or later (epoch ms, what Date.now()
// returns in the page). For a case whose subject is elapsed time, such as two
// stamps a known gap apart or a timer that must have had its chance to fire,
// this is the condition a fixed sleep stood in for. It reads the clock the app
// stamps with, so a gap asserted between two page timestamps really is there.
async function waitForPageTime(page, label, ms) {
    if (!Number.isFinite(ms)) throw new Error(`waitForPageTime: no valid instant to wait for (${label}): ${ms}`);
    await waitFor(page, label, (t) => Date.now() >= t, ms);
}

// Resizes the page to width x height and returns once the app has re-fit to
// it. `page.setViewport` returns before the app hears about the new size: it
// sizes its shell from the visualViewport `resize` event, which arrives
// later, so a measurement taken straight after reads the old layout. Done when the layout viewport has the new
// screen's shape and the bottom nav sits on its bottom edge. The layout viewport is
// not the requested size on a phone (0.75 zoom), which is why the shape is
// compared and not width and height.
// Keeps the rest of the viewport (scale factor, mobile and touch flags). Needs
// the app mounted, so it waits for the nav to exist and times out loudly if
// the page has none. A case never calls `page.setViewport` itself.
async function resizeTo(page, width, height) {
    await page.setViewport({ ...page.viewport(), width, height });
    await waitFor(page, `the shell to fit a ${width}x${height} screen`, (w, h) => {
        const nav = document.querySelector('.bottom-nav');
        // On a phone the page is laid out at 0.75 zoom, so innerWidth reads
        // 520 for a 390 screen: compare the shape (height over width), not the
        // size, and the shell's bottom edge against the layout height.
        return !!nav && Math.abs(window.innerHeight / window.innerWidth - h / w) < 0.01 &&
            Math.abs(nav.getBoundingClientRect().bottom - window.innerHeight) < 2;
    }, width, height);
}

const waitForStorageKey = (page, ns, key) =>
    waitFor(page, `${key} to appear in localStorage`,
        (ns, key) => !!localStorage.getItem(ns + key), ns, key);

module.exports = { launch, launchChrome, setNow, TIME_ZONE, attachConsole, waitForApp,
                   resizeTo, waitFor, waitForPageTime, tap, waitForStorageKey };
