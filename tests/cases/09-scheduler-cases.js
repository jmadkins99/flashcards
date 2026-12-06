// What this test covers
// ----------------------
// Runs the scheduler's Node cases (tests/scheduler/cases/) as one case of the
// suite, so the `test` check includes them. Case files are added there.

const { spawnSync } = require('child_process');
const path = require('path');

const run = spawnSync(process.execPath, [path.join(__dirname, '..', 'scheduler', 'run.js')], { encoding: 'utf8' });
process.stdout.write(run.stdout);
process.stderr.write(run.stderr);
process.exit(run.status === 0 ? 0 : 1);
