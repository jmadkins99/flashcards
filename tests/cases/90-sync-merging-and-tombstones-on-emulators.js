// What this test covers
// ----------------------
// Merging and deletions that stick, against the Firebase emulators: runs
// sync/merge.js inside `firebase emulators:exec` on ports of its own
// (firebase/firebase.merge.json), so it can run beside case 80. See
// sync/merge.js for the scenarios.

const { spawnSync } = require('child_process');
const path = require('path');

const run = spawnSync(
    'npx -y firebase-tools@15.36.0 emulators:exec --config firebase.merge.json --project demo-flashcards --only auth,firestore "node ../tests/sync/merge.js"',
    { cwd: path.join(__dirname, '..', '..', 'firebase'), encoding: 'utf8', shell: true, maxBuffer: 64 * 1024 * 1024 });
process.stdout.write(run.stdout || '');
process.stderr.write(run.stderr || '');
if (run.error) console.error('FAIL:', run.error.message);
process.exit(run.status === 0 ? 0 : 1);
