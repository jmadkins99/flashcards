// What this test covers
// ----------------------
// Cloud sync against the Firebase Auth and Firestore emulators: runs
// sync/sync.js inside `firebase emulators:exec`, which starts both with the
// repo's firestore.rules and stops them afterwards. Needs Java 21+ and the
// emulators' ports (9199, 8180), so only this one case uses them. See
// sync/sync.js for the scenarios.

const { spawnSync } = require('child_process');
const path = require('path');

const run = spawnSync(
    'npx -y firebase-tools@15.36.0 emulators:exec --project demo-flashcards --only auth,firestore "node ../tests/sync/sync.js"',
    { cwd: path.join(__dirname, '..', '..', 'firebase'), encoding: 'utf8', shell: true, maxBuffer: 64 * 1024 * 1024 });
process.stdout.write(run.stdout || '');
process.stderr.write(run.stderr || '');
if (run.error) console.error('FAIL:', run.error.message);
process.exit(run.status === 0 ? 0 : 1);
