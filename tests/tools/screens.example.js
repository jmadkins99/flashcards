// Example screens module for screens.js: the empty Decks tab, the Flashcards
// tab and Settings.
// Run: node tests/tools/screens.js <out-dir> tests/tools/screens.example.js

module.exports = {
    screens: [
        { name: 'decks' },
        { name: 'flashcards', run: (page, h) => h.tap(page, '.bottom-nav-btn', { text: /Flashcards/ }) },
        { name: 'settings', run: (page, h) => h.tap(page, '.settings-btn') },
    ],
};
