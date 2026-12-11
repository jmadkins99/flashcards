        // Cloud sync: the Decks in Firestore, per Google account. Follows
        // kanban's js/sync.js, with the layout of ADR 0001.
        //
        // - Only the live site talks to the real Firebase project. Anywhere else
        //   (localhost, tests, a tunnel) Firebase stays off, unless a developer
        //   opts in, and then it talks to the local emulators, never production:
        //     bash tests/emulators.sh                                   (Java 21+)
        //     localStorage.setItem('flashcards.firebaseDev', 'true')    (then reload)
        // - Signed out, nothing changes: the app runs on localStorage alone.
        //   Signed in, localStorage stays a full mirror.
        // - Each Deck is a Deck document (users/{uid}/decks/{deckId}: name, next
        //   position and history), Word chunk documents (users/{uid}/chunks/
        //   {deckId}-{n}: the Deck's Words whose position is in [n * 500,
        //   n * 500 + 500)) and schedule chunk documents (users/{uid}/schedules/
        //   {deckId}-{n}: the Cards of those same Words, packed into one JSON
        //   string field). A Grade rewrites only the schedule chunk holding
        //   its Card, and the Deck document when the history changed.
        // - Each write carries a new rev and, as its base, the rev of the
        //   document it was made from; the rules refuse a write whose base is
        //   not the cloud's current rev. After a refusal nothing goes up for
        //   that document until the cloud's copy is here; then this device
        //   merges it with its own, Card by Card and Word by Word, and writes
        //   again. Of two copies of a Card or Word, one that only one side
        //   changed since the cloud's copy this device last saw wins, and when
        //   both changed, the newer modified time does, as in Anki's own sync.
        // - Deleting a Deck or a Word leaves a tombstone (users/{uid}/
        //   tombstones/{id}), so a device that missed the deletion can't bring
        //   it back: the rules refuse creating a deleted Deck's documents, and
        //   a tombstone that arrives removes the Deck or Word here.
        // - On the first snapshot from the server, Decks the cloud doesn't have
        //   go up and the cloud's Decks come down.
        // - Signing in or out reloads the page.
        (() => {
            const CONFIG = {
                apiKey: 'AIzaSyCwl09r-rDbSFbC6Pz4dN7is03qRa8Mb2I', // not a secret: the rules guard the data
                authDomain: 'jmadkins-flashcards.firebaseapp.com',
                projectId: 'jmadkins-flashcards',
                storageBucket: 'jmadkins-flashcards.firebasestorage.app',
                messagingSenderId: '506432304613',
                appId: '1:506432304613:web:11294ff270f3b2bd77eb0c',
            };
            const SDK = 'https://www.gstatic.com/firebasejs/10.14.1/';
            const LIVE = location.hostname === 'jmadkins99.github.io';
            const DEV = !LIVE && localStorage.getItem('flashcards.firebaseDev') === 'true';
            const CHUNK_SIZE = 500;
            const PUSH_DELAY_MS = 300;

            const warn = (what) => (e) => console.warn('[sync] ' + what + ' failed:', e && (e.code || e.message));
            const plain = (x) => JSON.parse(JSON.stringify(x)); // Firestore takes plain objects only

            const sync = window.cloudSync = {
                // Resolves to 'off', 'signed-out' or 'signed-in'.
                ready: null,
                email: null,
                signIn: () => Promise.resolve(),
                signOut: () => Promise.resolve(),
            };
            sync.ready = (LIVE || DEV) ? init() : Promise.resolve('off');

            function load(name) {
                return new Promise((resolve, reject) => {
                    const s = document.createElement('script');
                    s.src = SDK + name;
                    s.onload = resolve;
                    s.onerror = () => reject(new Error('SDK script failed to load: ' + name));
                    document.head.appendChild(s);
                });
            }

            async function init() {
                try {
                    // app-compat must run before the feature SDKs.
                    await load('firebase-app-compat.js');
                    await Promise.all([load('firebase-auth-compat.js'), load('firebase-firestore-compat.js')]);
                    firebase.initializeApp(DEV ? { ...CONFIG, projectId: 'demo-flashcards' } : CONFIG);
                    const db = firebase.firestore();
                    if (DEV) {
                        // Cases that run side by side on their own emulators say which ports.
                        const ports = JSON.parse(localStorage.getItem('flashcards.emulatorPorts') || '{"auth":9199,"firestore":8180}');
                        firebase.auth().useEmulator('http://127.0.0.1:' + ports.auth, { disableWarnings: true });
                        db.useEmulator('127.0.0.1', ports.firestore);
                    }
                    db.enablePersistence({ synchronizeTabs: true }).catch(warn('offline persistence'));

                    // The first auth callback decides, from cached credentials, so it works offline too.
                    const user = await new Promise((resolve) => {
                        const off = firebase.auth().onAuthStateChanged((u) => { off(); resolve(u); });
                    });
                    // Popup, not redirect: redirect breaks on browsers that partition
                    // third-party storage when authDomain isn't the app's own domain.
                    sync.signIn = () => firebase.auth().signInWithPopup(new firebase.auth.GoogleAuthProvider())
                        .then(() => location.reload())
                        .catch((e) => {
                            if (e && e.code === 'auth/popup-closed-by-user') return;
                            alert('Sign-in failed: ' + ((e && e.message) || 'unknown error'));
                        });
                    sync.signOut = () => firebase.auth().signOut().then(() => location.reload());
                    if (!user) return 'signed-out';
                    sync.email = user.email;
                    start(user);
                    return 'signed-in';
                } catch (e) {
                    console.warn('[sync] unavailable, staying local-only:', e && e.message);
                    return 'off';
                }
            }

            const sortKeys = (x) => {
                if (Array.isArray(x)) return x.map(sortKeys);
                if (!x || typeof x !== 'object') return x;
                const o = Object.create(null);
                Object.keys(x).sort().forEach((k) => { o[k] = sortKeys(x[k]); });
                return o;
            };
            // Compared by content, in a fixed key order: the server hands maps
            // back in its own order.
            const canon = (x) => JSON.stringify(sortKeys(x));
            const chunkOf = (word) => Math.floor(word.position / CHUNK_SIZE);
            const CHUNKED = ['chunk', 'schedule']; // the kinds whose ids are a Deck's id, a dash and a number
            const chunkId = (deckId, n) => deckId + '-' + n;
            const same = (a, b) => canon(a) === canon(b);

            // Of one Card, Word or Deck name as this device has it (l), as the cloud
            // has it (c) and as the cloud had it when this device last saw it (b,
            // undefined if it never did): the side only one device changed, or else
            // the newer one, the cloud's on a tie.
            function pick(l, c, b) {
                if (same(l, c)) return c;
                if (b !== undefined && same(c, b)) return l;
                if (b !== undefined && same(l, b)) return c;
                return (l.modified || 0) > (c.modified || 0) ? l : c;
            }

            const mergeMaps = (l, c, b) => {
                const out = {};
                for (const id of new Set([...Object.keys(l), ...Object.keys(c)])) {
                    out[id] = id in l && id in c ? pick(l[id], c[id], b[id]) : (l[id] || c[id]);
                }
                return out;
            };

            // The Study day's counts. Two devices that each studied since the cloud's
            // copy both count; with no common copy, the larger count stands.
            function mergeHistory(l, c, b) {
                if (b !== undefined && same(c, b)) return l;
                if (b !== undefined && same(l, b)) return c;
                if (!l || !c) return l || c;
                if (l.day !== c.day) return l.day > c.day ? l : c;
                const from = b === null ? { newStudied: 0, reviewStudied: 0 } : (b && b.day === c.day ? b : null);
                const count = (k) => (from ? Math.max(0, c[k] + l[k] - from[k]) : Math.max(l[k], c[k]));
                return { ...c, newStudied: count('newStudied'), reviewStudied: count('reviewStudied') };
            }

            // Merges this device's content of a cloud document (l) with the cloud's (c),
            // given the content the cloud had when this device last saw it (b or null).
            function merge(kind, l, c, b) {
                if (kind === 'deck') {
                    const meta = (x) => ({ name: x.name, bothWays: x.bothWays, modified: x.modified });
                    const { name, bothWays, modified } = pick(meta(l), meta(c), b ? meta(b) : undefined);
                    return {
                        name, bothWays, modified,
                        nextPosition: Math.max(l.nextPosition, c.nextPosition),
                        history: mergeHistory(l.history, c.history, b ? b.history : undefined),
                    };
                }
                if (kind === 'schedule') {
                    return { deckId: c.deckId, chunk: c.chunk, cards: mergeMaps(l.cards, c.cards, b ? b.cards : {}) };
                }
                const byId = (words) => Object.fromEntries(words.map((w) => [w.id, w]));
                const words = Object.values(mergeMaps(byId(l.words), byId(c.words), b ? byId(b.words) : {}));
                return { deckId: c.deckId, chunk: c.chunk, words: words.sort((x, y) => x.position - y.position) };
            }

            function start(user) {
                const db = firebase.firestore();
                const userDoc = db.collection('users').doc(user.uid);
                const cols = { deck: userDoc.collection('decks'), chunk: userDoc.collection('chunks'), schedule: userDoc.collection('schedules'), tombstone: userDoc.collection('tombstones') };

                // Per cloud document, by "kind:id": { synced: canon of its content as
                // the cloud last had it, made: the rev this device's copy was made
                // from (its next write's base), seen: the rev of the cloud's copy it
                // last saw, base: that copy's content, stale: a write was refused, so
                // nothing goes up until the cloud's copy is here }.
                const docs = new Map();
                const newEntry = () => ({ synced: null, made: null, seen: null, stale: false, base: null });
                const known = { deck: false, chunk: false, schedule: false, tombstone: false };
                // The ids of the tombstones the cloud has (or is being sent).
                const cloudTombstones = new Set(); // each collection's server snapshot has arrived
                // Which Deck and schedule chunk a Card belongs to, as the cloud said:
                // a Card can arrive before the chunk holding its Word.
                const homeOfCard = new Map();
                let timer = null;

                const isKnown = () => known.deck && known.chunk && known.schedule && known.tombstone;

                // What this device's Store says each cloud document holds: key -> { kind, id, content }.
                function localDocs() {
                    const { decks, words, cards, histories } = Store.getState();
                    const out = new Map();
                    for (const deck of decks) {
                        out.set('deck:' + deck.id, {
                            kind: 'deck', id: deck.id,
                            content: { name: deck.name, bothWays: deck.bothWays, modified: deck.modified || 0, nextPosition: deck.nextPosition, history: histories[deck.id] || null },
                        });
                        const wordChunk = new Map();
                        const chunks = new Map();
                        for (const w of words) {
                            if (w.deckId !== deck.id) continue;
                            wordChunk.set(w.id, chunkOf(w));
                            if (!chunks.has(chunkOf(w))) chunks.set(chunkOf(w), []);
                            chunks.get(chunkOf(w)).push(w);
                        }
                        for (const [n, ws] of chunks) {
                            out.set('chunk:' + chunkId(deck.id, n), {
                                kind: 'chunk', id: chunkId(deck.id, n),
                                content: { deckId: deck.id, chunk: n, words: ws.sort((a, b) => a.position - b.position) },
                            });
                        }
                        const schedules = new Map();
                        for (const c of cards) {
                            const home = homeOfCard.get(c.id);
                            const n = wordChunk.has(c.wordId) ? wordChunk.get(c.wordId) : (home && home.deckId === deck.id ? home.chunk : undefined);
                            if (n === undefined) continue;
                            if (!schedules.has(n)) schedules.set(n, {});
                            schedules.get(n)[c.id] = c;
                        }
                        for (const [n, cs] of schedules) {
                            out.set('schedule:' + chunkId(deck.id, n), {
                                kind: 'schedule', id: chunkId(deck.id, n), content: { deckId: deck.id, chunk: n, cards: cs },
                            });
                        }
                        // A chunk that lost its last Word or Card is written empty, not
                        // deleted: a device that missed it would otherwise create it again.
                        for (const key of docs.keys()) {
                            const kind = key.slice(0, key.indexOf(':'));
                            const prefix = kind + ':' + deck.id + '-';
                            if (!CHUNKED.includes(kind) || !key.startsWith(prefix) || out.has(key)) continue;
                            const empty = kind === 'chunk' ? { words: [] } : { cards: {} };
                            out.set(key, { kind, id: key.slice(kind.length + 1), content: { deckId: deck.id, chunk: Number(key.slice(prefix.length)), ...empty } });
                        }
                    }
                    return out;
                }

                const contentOf = (kind, data) => {
                    if (kind === 'deck') return { name: data.name, bothWays: data.bothWays, modified: data.modified || 0, nextPosition: data.nextPosition, history: data.history || null };
                    if (kind === 'schedule') return { deckId: data.deckId, chunk: data.chunk, cards: JSON.parse(data.cards || '{}') };
                    return { deckId: data.deckId, chunk: data.chunk, words: data.words || [] };
                };

                function write(key, local) {
                    const entry = docs.get(key) || newEntry();
                    docs.set(key, entry);
                    const ref = cols[local.kind].doc(local.id);
                    const data = plain(local.content);
                    if (local.kind === 'schedule') data.cards = JSON.stringify(local.content.cards);
                    data.rev = ref.parent.doc().id; // a random id, no write
                    data.base = entry.made;
                    data.updatedAt = firebase.firestore.FieldValue.serverTimestamp();
                    entry.synced = canon(local.content);
                    entry.made = data.rev;
                    ref.set(data).catch((e) => {
                        if (!e || e.code !== 'permission-denied') return warn('write')(e);
                        // The server refused it: Firestore rolls back its copy and the
                        // listener brings in the cloud's document, which is applied.
                        // Unless that has already happened.
                        console.warn('[sync] write refused: this device\'s ' + key + ' was stale, so it takes the cloud\'s');
                        entry.stale = entry.made !== entry.seen;
                    });
                }

                function push() {
                    clearTimeout(timer);
                    timer = null;
                    if (!isKnown()) return;
                    // Word tombstones of a deleted Deck stay here: the Deck's tombstone
                    // removes them all, and one document each would be a read each.
                    const { tombstones } = Store.getState();
                    const deckDeletions = new Set(tombstones.filter((t) => t.kind === 'deck').map((t) => t.deleted));
                    for (const t of tombstones) {
                        if (cloudTombstones.has(t.id) || (t.kind === 'word' && deckDeletions.has(t.deleted))) continue;
                        cloudTombstones.add(t.id);
                        cols.tombstone.doc(t.id).set(plain(t)).catch(warn('tombstone'));
                    }
                    const local = localDocs();
                    for (const [key, l] of local) {
                        const entry = docs.get(key);
                        if (entry && entry.stale) continue;
                        if (!entry || entry.synced !== canon(l.content)) write(key, l);
                    }
                    for (const key of [...docs.keys()]) {
                        if (local.has(key)) continue;
                        const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)];
                        docs.delete(key);
                        cols[kind].doc(id).delete().catch(warn('delete'));
                    }
                }

                const schedulePush = () => { clearTimeout(timer); timer = setTimeout(push, PUSH_DELAY_MS); };
                Store.subscribe(schedulePush);
                window.addEventListener('pagehide', () => { if (timer) push(); });
                document.addEventListener('visibilitychange', () => { if (document.hidden && timer) push(); });

                // Lands cloud documents and tombstones in the Store: `changed` is
                // [{ kind, id, data }], `removed` is [{ kind, id }], `tombs` is [{ id, kind, deleted }].
                function land(changed, removed, tombs) {
                    Store.applyCloud((state) => {
                        let { decks, words, cards, histories, openDeckId, tombstones } = state;
                        const dropWords = (gone) => {
                            words = words.filter((w) => !gone.has(w.id));
                            cards = cards.filter((c) => !gone.has(c.wordId));
                        };
                        const dropDeck = (deckId) => {
                            dropWords(new Set(words.filter((w) => w.deckId === deckId).map((w) => w.id)));
                            decks = decks.filter((d) => d.id !== deckId);
                            cards = cards.filter((c) => (homeOfCard.get(c.id) || {}).deckId !== deckId);
                            const { [deckId]: dropped, ...rest } = histories;
                            histories = rest;
                            if (openDeckId === deckId) openDeckId = null;
                        };
                        const dropChunk = (deckId, n, keep) => dropWords(new Set(
                            words.filter((w) => w.deckId === deckId && chunkOf(w) === n && !keep.has(w.id)).map((w) => w.id)));
                        // The Cards of a schedule chunk, wherever their Words are.
                        const inSchedule = (deckId, n) => {
                            const wordOf = new Map(words.map((w) => [w.id, w]));
                            return (c) => {
                                const w = wordOf.get(c.wordId);
                                if (w) return w.deckId === deckId && chunkOf(w) === n;
                                const home = homeOfCard.get(c.id);
                                return !!home && home.deckId === deckId && home.chunk === n;
                            };
                        };
                        // A Word's tombstone older than a copy of the Word coming in
                        // is overruled: the copy was finished (or edited) after it.
                        const newer = new Set(changed.filter((c) => c.kind === 'chunk').flatMap((c) => (c.data.words || [])
                            .filter((w) => tombstones.some((t) => t.kind === 'word' && t.id === w.id && (w.modified || 0) > t.deleted))
                            .map((w) => w.id)));
                        if (newer.size) tombstones = tombstones.filter((t) => !(t.kind === 'word' && newer.has(t.id)));
                        const have = new Set(tombstones.map((t) => t.id));
                        for (const t of tombs) {
                            if (have.has(t.id)) continue;
                            have.add(t.id);
                            tombstones = [...tombstones, t];
                            if (t.kind === 'deck') dropDeck(t.id); else dropWords(new Set([t.id]));
                        }
                        for (const { kind, id } of removed) {
                            if (kind === 'deck') { dropDeck(id); continue; }
                            const at = id.lastIndexOf('-');
                            const [deckId, n] = [id.slice(0, at), Number(id.slice(at + 1))];
                            if (kind === 'chunk') dropChunk(deckId, n, new Set());
                            else { const mine = inSchedule(deckId, n); cards = cards.filter((c) => !mine(c)); }
                        }
                        for (const { kind, id, data } of changed) {
                            if (kind === 'deck') {
                                if (have.has(id)) continue;
                                const deck = { id, name: data.name, nextPosition: data.nextPosition };
                                if (data.bothWays !== undefined) deck.bothWays = data.bothWays;
                                if (data.modified) deck.modified = data.modified;
                                decks = decks.some((d) => d.id === id) ? decks.map((d) => d.id === id ? deck : d) : [...decks, deck];
                                const { [id]: dropped, ...rest } = histories;
                                histories = data.history ? { ...rest, [id]: data.history } : rest;
                            } else if (kind === 'schedule') {
                                if (have.has(data.deckId)) continue;
                                const mine = inSchedule(data.deckId, data.chunk);
                                const deletedAt = new Map(tombstones.map((t) => [t.id, t.deleted]));
                                const incoming = Object.values(data.cards).filter((c) => !deletedAt.has(c.wordId) || (c.modified || 0) > deletedAt.get(c.wordId));
                                const ids = new Set(incoming.map((c) => c.id));
                                cards = cards.filter((c) => !mine(c) && !ids.has(c.id));
                                for (const c of incoming) { cards.push(c); homeOfCard.set(c.id, { deckId: data.deckId, chunk: data.chunk }); }
                            } else {
                                if (have.has(data.deckId)) continue;
                                const incoming = (data.words || []).filter((w) => !have.has(w.id));
                                const ids = new Set(incoming.map((w) => w.id));
                                dropChunk(data.deckId, data.chunk, ids);
                                words = [...words.filter((w) => !ids.has(w.id)), ...incoming];
                            }
                        }
                        return { ...state, decks, words, cards, histories, openDeckId, tombstones };
                    });
                }

                function onSnapshot(kind, snap) {
                    if (!snap.metadata.fromCache) known[kind] = true;
                    const changed = [];
                    const present = new Set();
                    let locals = null;
                    snap.forEach((d) => {
                        const key = kind + ':' + d.id;
                        present.add(key);
                        if (d.metadata.hasPendingWrites) return; // our own write, not news
                        const data = d.data();
                        const rev = data.rev || null;
                        const entry = docs.get(key) || newEntry();
                        // A refused write rolls back to the copy this device last saw,
                        // which the refusal proves the cloud has moved on from: wait
                        // for the server's.
                        if (entry.stale && (snap.metadata.fromCache || rev === entry.seen)) return;
                        docs.set(key, entry);
                        // By rev, not by content: another device's write can hold the
                        // same content as ours (each Graded one new Card).
                        const echo = rev !== null && rev === entry.made;
                        entry.seen = rev;
                        entry.made = rev;
                        entry.stale = false;
                        const content = contentOf(kind, data);
                        const base = entry.base;
                        entry.base = content;
                        if (echo) return; // our own write's echo
                        entry.synced = canon(content);
                        // This device's copy has changes the cloud's doesn't: merge them.
                        locals = locals || localDocs();
                        const local = locals.get(key);
                        const mine = local && !same(local.content, base) ? merge(kind, local.content, content, base) : content;
                        changed.push({ kind, id: d.id, data: mine });
                    });
                    const removed = [];
                    if (!snap.metadata.fromCache) {
                        for (const key of [...docs.keys()]) {
                            if (!key.startsWith(kind + ':') || present.has(key)) continue;
                            // Written here but not on the server yet.
                            if (docs.get(key).seen === null && docs.get(key).made !== null) continue;
                            docs.delete(key);
                            removed.push({ kind, id: key.slice(kind.length + 1) });
                        }
                    }
                    if (changed.length || removed.length) land(changed, removed, []);
                    if (isKnown()) schedulePush();
                }

                function onTombstones(snap) {
                    if (!snap.metadata.fromCache) known.tombstone = true;
                    const fresh = [];
                    const have = new Set(Store.getState().tombstones.map((t) => t.id));
                    snap.forEach((d) => {
                        const { id, kind, deleted } = d.data();
                        cloudTombstones.add(d.id);
                        if (!have.has(id)) fresh.push({ id, kind, deleted });
                        if (kind !== 'deck' || have.has(id)) return;
                        for (const key of [...docs.keys()]) {
                            if (key === 'deck:' + id || key.startsWith('chunk:' + id + '-') || key.startsWith('schedule:' + id + '-')) docs.delete(key);
                        }
                    });
                    if (fresh.length) land([], [], fresh);
                    if (isKnown()) schedulePush();
                }

                cols.deck.onSnapshot({ includeMetadataChanges: true }, (snap) => onSnapshot('deck', snap), warn('Deck listener'));
                cols.chunk.onSnapshot({ includeMetadataChanges: true }, (snap) => onSnapshot('chunk', snap), warn('chunk listener'));
                cols.schedule.onSnapshot({ includeMetadataChanges: true }, (snap) => onSnapshot('schedule', snap), warn('schedule listener'));
                cols.tombstone.onSnapshot({ includeMetadataChanges: true }, onTombstones, warn('tombstone listener'));
            }
        })();
