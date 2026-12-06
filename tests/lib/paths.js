// Where the app lives on disk: the root of this repo, one level above tests/.

const path = require('path');

const APP_ROOT = path.resolve(__dirname, '..', '..');

module.exports = { APP_ROOT };
