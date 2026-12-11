// Serves the app's CDN libraries from tests/node_modules instead of the network.
//
// The app loads React, ReactDOM and @babel/standalone from unpkg in a plain
// <script> tag. That is fine in a browser on a phone, but it makes the test suite depend on
// outbound HTTPS to third-party CDNs — and in a sandboxed CI container that
// egress is often blocked outright, in which case every browser case dies at
// `waitForApp` with nothing but a selector timeout to explain it, or trips the
// `no console errors` assertion that most cases end with.
//
// So we intercept those requests and answer them from disk. The app's
// index.html does not change: production is untouched, and the suite becomes hermetic.
//
// The versions in package.json must track the versions the apps request.
// react@^18 is pinned deliberately — React 19 dropped the UMD builds entirely,
// so react/umd/react.production.min.js would simply not exist. @babel/standalone
// is pinned to ^7 for the same reason in reverse: it has since moved to 8.x
// while index.html still asks for 7, and serving a version the live app does
// not use would make the suite lie about what ships.

const fs = require('fs');
const path = require('path');

// The app has no dictionary any more. A request to the old one is refused and
// listed in page.dictionaryRequests, which a case can check stays empty.
const DICTIONARY_HOST = 'api.dictionaryapi.dev';

const NODE_MODULES = path.join(__dirname, '..', 'node_modules');

// Keyed by "hostname + pathname", so a version drift in
// index.html surfaces as a loud 502 rather than silently falling through to a
// network request that may or may not be reachable.
const CDN_MAP = {
    'unpkg.com/react@18/umd/react.production.min.js': 'react/umd/react.production.min.js',
    'unpkg.com/react-dom@18/umd/react-dom.production.min.js': 'react-dom/umd/react-dom.production.min.js',
    'unpkg.com/@babel/standalone@7/babel.min.js': '@babel/standalone/babel.min.js',
};

// jsDelivr has nothing mapped, but stays a CDN host so a stray request to it
// fails as a loud 502 instead of quietly reaching the network.
const CDN_HOSTS = new Set(['unpkg.com', 'cdn.jsdelivr.net']);

// Firebase's SDK host is mapped only for the sync cases, which opt in to
// Firebase (js/sync.js): any other page makes zero gstatic requests. The SDK
// comes from the `firebase` npm package, which package.json pins at the
// version js/sync.js loads; a request for another version or file is a loud
// 502.
const FIREBASE_SDK = /^\/firebasejs\/10\.14\.1\/(firebase-[a-z-]+-compat\.js)$/;

// Fail at setup time, not request time. An interception that never resolves
// hangs `waitUntil: 'networkidle0'` until timeout with no useful message.
function assertVendored() {
    const missing = Object.values(CDN_MAP).filter(
        rel => !fs.existsSync(path.join(NODE_MODULES, rel)));
    if (missing.length) {
        throw new Error(
            'Vendored CDN libraries are missing:\n  ' + missing.join('\n  ') +
            '\nRun: cd tests && npm install');
    }
}

async function installCdnShim(page) {
    assertVendored();
    await page.setRequestInterception(true);
    page.on('request', req => {
        let url;
        try { url = new URL(req.url()); } catch (_) { return req.continue(); }
        if (url.hostname === DICTIONARY_HOST) {
            (page.dictionaryRequests = page.dictionaryRequests || []).push(req.url());
            return req.respond({ status: 502, contentType: 'text/plain', body: 'the app has no dictionary' });
        }
        if (url.hostname === 'www.gstatic.com') {
            const file = FIREBASE_SDK.exec(url.pathname);
            const local = file && path.join(NODE_MODULES, 'firebase', file[1]);
            if (!local) {
                return req.respond({ status: 502, contentType: 'text/plain', body: 'unmapped Firebase SDK url: ' + req.url() });
            }
            if (!fs.existsSync(local)) {
                const msg = 'the firebase package is not installed in tests/node_modules (needed for ' + req.url() + '). Run: cd tests && npm install';
                console.error(msg);
                return req.respond({ status: 502, contentType: 'text/plain', body: msg });
            }
            return req.respond({
                status: 200,
                contentType: 'application/javascript',
                headers: { 'Access-Control-Allow-Origin': '*' },
                body: fs.readFileSync(local),
            });
        }
        if (!CDN_HOSTS.has(url.hostname)) return req.continue();

        const rel = CDN_MAP[url.hostname + url.pathname];
        if (!rel) {
            // Loud, not silent: a 502 shows up as a console error that
            // attachConsole records, naming the URL we failed to map.
            return req.respond({
                status: 502,
                contentType: 'text/plain',
                body: 'unmapped CDN url: ' + req.url(),
            });
        }
        req.respond({
            status: 200,
            contentType: 'application/javascript',
            // react and react-dom are loaded with `crossorigin`, so their
            // requests are CORS-mode. Without this header Chrome rejects the
            // synthetic response and reports only a bare "Failed to load
            // resource". Set unconditionally — babel does not need it.
            headers: { 'Access-Control-Allow-Origin': '*' },
            body: fs.readFileSync(path.join(NODE_MODULES, rel)),
        });
    });
}

module.exports = { installCdnShim, CDN_MAP };
