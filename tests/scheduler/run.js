// The scheduler's Node test seam: runs every file in scheduler/cases/ in
// turn, with no browser. A case file exports an async function that throws
// when the scheduler is wrong; to add a case, add a file there named
// `NN-what-it-checks.js`. cases/09-scheduler-cases.js runs this inside the
// suite, so the `test` check covers it.

const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, 'cases');

(async () => {
    const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.js')).sort();
    if (files.length === 0) { console.error('FAIL: no scheduler cases in ' + DIR); process.exit(1); }
    let failed = 0;
    for (const file of files) {
        try {
            await require(path.join(DIR, file))();
            console.log('  pass  ' + file);
        } catch (err) {
            failed++;
            console.log('  FAIL  ' + file + '\n' + (err.stack || err.message));
        }
    }
    if (failed) { console.error('FAIL: ' + failed + ' of ' + files.length + ' scheduler cases failed'); process.exit(1); }
    console.log('PASS: ' + files.length + ' scheduler cases');
})();
