// Opens the Settings sheet from the header's gear.
const { tap, waitFor } = require('./browser');

async function openSettings(page) {
    await tap(page, '.settings-btn');
    await waitFor(page, 'Settings', () => !!document.querySelector('.modal-title'));
}

module.exports = { openSettings };
