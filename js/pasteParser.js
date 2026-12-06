        // Turns Paste text into the Words to add: lines trimmed, blank lines
        // dropped, duplicates dropped (ignoring case) both within the Paste and
        // against the Words already in the Deck, then shuffled. A Paste of more
        // than MAX_PASTE_WORDS Words (after that) is refused with a message.
        const MAX_PASTE_WORDS = 450;

        // A seeded generator, so a test can fix the shuffle: set
        // window.__shuffleSeed before the page loads. Without it the shuffle
        // is random.
        function shuffleRandom() {
            let a = window.__shuffleSeed;
            if (typeof a !== 'number') return Math.random;
            return () => {
                a = (a + 0x6d2b79f5) | 0;
                let t = Math.imul(a ^ (a >>> 15), 1 | a);
                t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
                return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
            };
        }

        function shuffled(list) {
            const random = shuffleRandom();
            const out = list.slice();
            for (let i = out.length - 1; i > 0; i--) {
                const j = Math.floor(random() * (i + 1));
                [out[i], out[j]] = [out[j], out[i]];
            }
            return out;
        }

        // Returns { words, skipped } (words in their shuffled order, skipped the
        // number of duplicates dropped) or { error }.
        function parsePaste(text, existingWords = []) {
            const seen = new Set(existingWords.map((w) => w.toLowerCase()));
            const words = [];
            let skipped = 0;
            for (const line of text.split(/\r?\n/)) {
                const word = line.trim();
                if (!word) continue;
                const key = word.toLowerCase();
                if (seen.has(key)) { skipped++; continue; }
                seen.add(key);
                words.push(word);
            }
            if (words.length > MAX_PASTE_WORDS) {
                const n = words.length;
                return { error: `${n} words: ${n - MAX_PASTE_WORDS} over the ${MAX_PASTE_WORDS} limit` };
            }
            return { words: shuffled(words), skipped };
        }
