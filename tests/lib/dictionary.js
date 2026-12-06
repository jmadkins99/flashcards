// The Free Dictionary API, faked. Every page the harness opens answers the
// app's dictionary requests from here, so no case touches the network.
//
// By default a request gets a 200 with a canned entry. A case changes that
// with `dictionary(page).respond = (word, n) => ...`, where n counts the
// requests so far; the function returns (or resolves to) one of:
//   { status, headers?, body? }   an HTTP answer (body is JSON-encoded)
//   'network-failure'             the request fails as with no connection
//   'hang'                        the request never answers
// `dictionary(page).requests` lists the words asked for, in order, and
// `.maxInFlight` is the most requests ever waiting at once.

const DICTIONARY_HOST = 'api.dictionaryapi.dev';

const entryFor = (word, meanings) => [{
    word,
    meanings: meanings || [{ partOfSpeech: 'noun', definitions: [{ definition: `the meaning of ${word}` }] }],
}];

const found = (word, meanings) => ({ status: 200, body: entryFor(word, meanings) });

function dictionary(page) {
    if (!page.dictionaryFake) {
        page.dictionaryFake = { requests: [], inFlight: 0, maxInFlight: 0, respond: (word) => found(word) };
    }
    return page.dictionaryFake;
}

async function answer(page, req, url) {
    const fake = dictionary(page);
    const word = decodeURIComponent(url.pathname.split('/').pop());
    fake.requests.push(word);
    fake.inFlight++;
    fake.maxInFlight = Math.max(fake.maxInFlight, fake.inFlight);
    try {
        const reply = await fake.respond(word, fake.requests.length);
        if (reply === 'hang') return;
        if (reply === 'network-failure') return req.abort('connectionrefused');
        req.respond({
            status: reply.status,
            contentType: 'application/json',
            headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': '*', ...reply.headers },
            body: JSON.stringify(reply.body === undefined ? {} : reply.body),
        });
    } catch (_) {
        // The page closed or navigated away while the request was waiting.
    } finally {
        fake.inFlight--;
    }
}

// For a case that waits on the app asking, not on a Node-side loop: call it
// before page.goto and the page keeps the words it has asked the dictionary
// for, so `waitForAsked` can wait on that with waitFor. Asking is counted when
// the app calls fetch, so wait for the answer's effect before reading
// `.requests`.
async function trackAsked(page) {
    await page.evaluateOnNewDocument((host) => {
        const realFetch = window.fetch;
        window.__asked = [];
        window.fetch = (url, ...rest) => {
            if (String(url).includes(host)) window.__asked.push(decodeURIComponent(String(url).split('/').pop()));
            return realFetch.call(window, url, ...rest);
        };
    }, DICTIONARY_HOST);
}

// Waits until the app has asked for `word` at least `times` times, or for
// anything, `times` times in all, when no word is given.
function waitForAsked(page, times, word) {
    const { waitFor } = require('./browser'); // browser.js loads this file, so not at the top
    return waitFor(page, `the app to ask the dictionary${word ? ' for ' + word : ''} ${times} time(s)`,
        (n, w) => window.__asked.filter((a) => !w || a === w).length >= n, times, word);
}

module.exports = { DICTIONARY_HOST, dictionary, found, answer, trackAsked, waitForAsked };
