        // Fetches each waiting Word's Definition from the Free Dictionary API,
        // quietly, one request at a time, whenever the app is open.
        (() => {
            const URL_BASE = 'https://api.dictionaryapi.dev/api/v2/entries/en/';
            // The API allows 450 requests per window of 5 minutes; stay under it.
            const WINDOW_MS = 5 * 60 * 1000;
            const MAX_PER_WINDOW = 440;
            const MAX_SENSES = 3;
            const LABELS = {
                noun: 'n.', verb: 'v.', adjective: 'adj.', adverb: 'adv.', pronoun: 'pron.',
                preposition: 'prep.', conjunction: 'conj.', interjection: 'interj.',
            };

            // The first sense of each part of speech, up to three, one labelled
            // line each. Null when the entries hold no sense.
            function reduceEntries(entries) {
                const seen = new Set();
                const lines = [];
                for (const entry of entries) {
                    for (const meaning of entry.meanings || []) {
                        const sense = meaning.definitions && meaning.definitions[0];
                        if (!sense || !sense.definition || seen.has(meaning.partOfSpeech)) continue;
                        seen.add(meaning.partOfSpeech);
                        lines.push(`${LABELS[meaning.partOfSpeech] || meaning.partOfSpeech + '.'} ${sense.definition}`);
                    }
                }
                return lines.length ? lines.slice(0, MAX_SENSES).join('\n') : null;
            }

            // How long a 429 says to wait: Retry-After in seconds, else the
            // window reset (an epoch time in seconds, or seconds from now).
            function resetDelayMs(headers) {
                const retryAfter = Number(headers.get('Retry-After'));
                if (retryAfter > 0) return retryAfter * 1000;
                const reset = Number(headers.get('X-RateLimit-Reset'));
                if (reset > 0) return reset > 1e9 ? Math.max(0, reset * 1000 - Date.now()) : reset * 1000;
                return WINDOW_MS;
            }

            const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

            let running = false;
            let requestTimes = [];
            // Words left waiting this session by a network error or 5xx: tried
            // again when the app next opens.
            const skipped = new Set();

            async function waitForRoom() {
                for (;;) {
                    const now = Date.now();
                    requestTimes = requestTimes.filter((t) => now - t < WINDOW_MS);
                    if (requestTimes.length < MAX_PER_WINDOW) return;
                    await sleep(requestTimes[0] + WINDOW_MS - now);
                }
            }

            // Fetches one Word's entry. A 429 waits out the window and asks again.
            async function fetchWord(word) {
                for (;;) {
                    await waitForRoom();
                    requestTimes.push(Date.now());
                    let response;
                    try {
                        response = await fetch(URL_BASE + encodeURIComponent(word.text));
                    } catch (_) {
                        return { retryLater: true };
                    }
                    if (response.status === 429) {
                        await sleep(resetDelayMs(response.headers));
                        continue;
                    }
                    if (response.status === 404) return { failed: true };
                    if (!response.ok) return { retryLater: true };
                    try {
                        return { definition: reduceEntries(await response.json()) };
                    } catch (_) {
                        return { retryLater: true };
                    }
                }
            }

            async function run() {
                if (running) return;
                running = true;
                try {
                    for (;;) {
                        const word = Store.pendingWords().find((w) => !skipped.has(w.id));
                        if (!word) return;
                        const result = await fetchWord(word);
                        if (result.retryLater) skipped.add(word.id);
                        else if (result.definition) Store.setDefinition(word.id, result.definition);
                        else Store.setFailed(word.id);
                    }
                } finally {
                    running = false;
                }
            }

            Store.subscribe(run);
            run();
        })();
