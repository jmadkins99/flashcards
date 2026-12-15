// What this test covers
// ----------------------
// Every example in docs/import-format.md, imported through the app, produces
// the Cards (or the refusal) the doc says it does, so the doc cannot drift
// from the parser.

const fs = require('fs');
const path = require('path');
const { start } = require('web-test-kit/lib/server');
const { APP_ROOT } = require('../lib/paths');
const { launch, attachConsole, waitForApp, tap } = require('../lib/browser');
const { eq } = require('web-test-kit/lib/assert');
const { addDeck, openAddCards, sheetClosed, appErrors } = require('../lib/decks');
const { importFile, setShuffle, importOutcome, storedPairs } = require('../lib/importing');

// The doc's examples: each file block (csv, tsv or txt) with the `cards` or
// `refused` block that follows it.
function docExamples() {
    const doc = fs.readFileSync(path.join(APP_ROOT, 'docs', 'import-format.md'), 'utf8').replace(/\r\n/g, '\n');
    const blocks = [...doc.matchAll(/^```(\w+)\n([\s\S]*?)^```$/gm)].map((m) => ({ kind: m[1], body: m[2] }));
    const examples = [];
    blocks.forEach((b, i) => {
        if (!['csv', 'tsv', 'txt'].includes(b.kind)) return;
        const result = blocks[i + 1];
        if (!result || !['cards', 'refused'].includes(result.kind)) throw new Error('example ' + (examples.length + 1) + ' has no result block');
        examples.push({ ext: b.kind, file: b.body, result });
    });
    return examples;
}

(async () => {
    const examples = docExamples();
    eq(examples.map((e) => e.ext).filter((x) => x === 'csv').length > 0, true, 'the doc has a comma example');
    eq(examples.map((e) => e.ext).filter((x) => x === 'tsv').length > 0, true, 'the doc has a tab example');
    eq(examples.some((e) => e.result.kind === 'refused'), true, 'the doc has a refusal example');

    const server = await start({ root: APP_ROOT });
    const browser = await launch();
    try {
        const page = await browser.newPage();
        const errors = attachConsole(page);

        await page.goto(server.url + '/index.html', { waitUntil: 'networkidle0' });
        await waitForApp(page);

        for (const [i, ex] of examples.entries()) {
            const name = 'Example ' + (i + 1);
            await addDeck(page, name);
            await openAddCards(page, name);
            await setShuffle(page, false);
            await importFile(page, ex.file, 'example.' + ex.ext);
            const outcome = await importOutcome(page);
            if (ex.result.kind === 'cards') {
                eq(outcome.error, null, name + ' is not refused');
                eq(await storedPairs(page, name), JSON.parse(ex.result.body), name + ' imports as the doc says');
            } else {
                eq(outcome.error.includes('Bad lines: ' + ex.result.body.trim() + '.'), true, name + ' is refused with the doc\'s bad lines');
                eq(await storedPairs(page, name), [], name + ' adds nothing');
            }
            await tap(page, '.modal-overlay .modal-btn', { text: 'Done' });
            await sheetClosed(page);
        }

        eq(appErrors(errors), [], 'no console errors');
        console.log('PASS: the import format doc\'s ' + examples.length + ' examples import as stated.');
    } finally {
        await browser.close();
        await server.stop();
    }
})().catch((err) => {
    console.error('FAIL:', err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
