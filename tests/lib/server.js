// Minimal static HTTP server. Used to serve the app for browser tests.
// Each test launches its own server on a free port so concurrent tests
// don't collide.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { loadCompiled, compiledHtml } = require('./precompile');

const MIME = {
    '.html': 'text/html',
    '.js':   'application/javascript',
    '.jsx':  'application/javascript',
    '.css':  'text/css',
    '.json': 'application/json',
    '.svg':  'image/svg+xml',
    '.png':  'image/png',
};

function start({ root, port = 0 } = {}) {
    if (!root) throw new Error('start({root}) requires a root directory');

    // run.sh compiles the app's JSX once per run (lib/precompile.js) and names
    // the folder in TEST_COMPILED_DIR.
    const compiled = loadCompiled(process.env.TEST_COMPILED_DIR, root);

    const server = http.createServer((req, res) => {
        const urlPath = decodeURIComponent(req.url.split('?')[0]);
        let filePath = path.join(root, urlPath === '/' ? '/index.html' : urlPath);

        // Prevent path traversal outside root
        if (!filePath.startsWith(path.resolve(root))) {
            res.writeHead(403); res.end('forbidden'); return;
        }

        const relPath = urlPath === '/' ? 'index.html' : urlPath.replace(/^\//, '');
        if (compiled && compiled.scripts.has(relPath)) filePath = path.join(compiled.dir, relPath);

        fs.readFile(filePath, (err, data) => {
            if (err) {
                res.writeHead(404); res.end('not found'); return;
            }
            const ext = path.extname(filePath).toLowerCase();
            if (compiled && relPath === 'index.html') data = compiledHtml(data.toString('utf8'));
            res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
            res.end(data);
        });
    });

    return new Promise((resolve, reject) => {
        server.listen(port, '127.0.0.1', () => {
            const addr = server.address();
            resolve({
                url: `http://127.0.0.1:${addr.port}`,
                port: addr.port,
                stop: () => new Promise(r => server.close(r)),
            });
        });
        server.on('error', reject);
    });
}

module.exports = { start };
