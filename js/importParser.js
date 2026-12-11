        // Turns the text of an Import file into the Cards to add. Rules: a UTF-8
        // BOM is ignored; the separator is tab when any line has one, else
        // comma; fields may be quoted as in RFC 4180 (a quoted field may hold the
        // separator, "" and line breaks); blank lines and lines starting with #
        // are skipped; each field is trimmed; a record that does not have exactly
        // two non-empty fields is a bad line, and any bad line refuses the whole
        // Import; a Front already in the Deck or earlier in the file (ignoring
        // case) is skipped.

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

        // The records of the file as { fields, line } (line is the 1-based line
        // the record starts on) and whether the record is `malformed`: a quote
        // never closed, or characters follow a closing quote before the separator.
        function splitRecords(text, sep) {
            const records = [];
            let i = 0;
            let line = 1;
            while (i < text.length) {
                let end = text.indexOf('\n', i);
                if (end < 0) end = text.length;
                const first = text.slice(i, end);
                if (first.trim() === '' || first[0] === '#') { i = end + 1; line++; continue; }
                const record = { fields: [], line, malformed: false };
                let field = '';
                let quoted = false;
                let atStart = true;
                let closed = false;
                while (i < text.length) {
                    const ch = text[i];
                    if (quoted) {
                        if (ch === '"' && text[i + 1] === '"') { field += '"'; i += 2; continue; }
                        if (ch === '"') { quoted = false; closed = true; i++; continue; }
                        if (ch === '\n') line++;
                        field += ch;
                        i++;
                    } else if (ch === '"' && atStart) {
                        quoted = true; atStart = false; i++;
                    } else if (ch === sep) {
                        record.fields.push(field.trim()); field = ''; atStart = true; closed = false; i++;
                    } else if (ch === '\n') {
                        break;
                    } else {
                        if (ch !== ' ' && ch !== '\r') { atStart = false; if (closed) record.malformed = true; }
                        if (ch !== '\r' || text[i + 1] !== '\n') field += ch;
                        i++;
                    }
                }
                if (quoted) record.malformed = true;
                record.fields.push(field.trim());
                records.push(record);
                i++;
                line++;
            }
            return records;
        }

        // Returns { cards: [{ front, back }], skipped } (in file order, or shuffled
        // when `shuffle`) or { error }. `existingFronts` are the Fronts
        // already in the Deck.
        function parseImport(text, existingFronts, shuffle) {
            text = text.replace(/^\uFEFF/, '');
            const sep = text.split('\n').some((l) => l.trim() !== '' && l.includes('\t')) ? '\t' : ',';
            const records = splitRecords(text, sep);
            const badLines = records
                .filter((r) => r.malformed || r.fields.length !== 2 || !r.fields[0] || !r.fields[1])
                .map((r) => r.line);
            if (badLines.length) {
                return { error: 'Nothing was imported. Each line needs a front and a back. Bad lines: ' + badLines.join(', ') + '.' };
            }
            const seen = new Set(existingFronts.map((f) => f.toLowerCase()));
            const cards = [];
            let skipped = 0;
            for (const { fields: [front, back] } of records) {
                const key = front.toLowerCase();
                if (seen.has(key)) { skipped++; continue; }
                seen.add(key);
                cards.push({ front, back });
            }
            return { cards: shuffle ? shuffled(cards) : cards, skipped };
        }
