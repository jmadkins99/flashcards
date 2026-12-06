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
        // - Each Deck is a schedule document (users/{uid}/decks/{deckId}: name,
        //   next position, history and every Card) plus Word chunk documents
        //   (users/{uid}/chunks/{deckId}-{n}: the Deck's Words whose position
        //   is in [n * 500, n * 500 + 500)). A Grade changes only Cards and
        //   history, so it rewrites only the schedule document.
        // - Each write carries a new rev and, as its base, the rev of the
        //   document it was made from; the rules refuse a write whose base is
        //   not the cloud's current rev. After a refusal this device takes the
        //   cloud's document and nothing goes up for that document until it
        //   has. (Merging Card by Card instead is ticket #13.)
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
                        firebase.auth().useEmulator('http://127.0.0.1:9199', { disableWarnings: true });
                        db.useEmulator('127.0.0.1', 8180);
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
            const chunkId = (deckId, n) => deckId + '-' + n;

            function start(user) {
                const db = firebase.firestore();
                const userDoc = db.collection('users').doc(user.uid);
                const cols = { deck: userDoc.collection('decks'), chunk: userDoc.collection('chunks') };

                // Per cloud document, by "kind:id": { synced: canon of its content as
                // the cloud last had it, made: the rev this device's copy was made
                // from (its next write's base), seen: the rev of the cloud's copy it
                // last saw, stale: a write was refused, so nothing goes up until the
                // cloud's copy is here }.
                const docs = new Map();
                const known = { deck: false, chunk: false }; // each collection's server snapshot has arrived
                // Which Deck a Card belongs to, as the cloud said: a Card can arrive
                // before the chunk holding its Word.
                const deckOfCard = new Map();
                let timer = null;

                const isKnown = () => known.deck && known.chunk;

                // What this device's Store says each cloud document holds: key -> { kind, id, content }.
                function localDocs() {
                    const { decks, words, cards, histories } = Store.getState();
                    const out = new Map();
                    for (const deck of decks) {
                        const mine = new Set(words.filter((w) => w.deckId === deck.id).map((w) => w.id));
                        const deckCards = {};
                        for (const c of cards) {
                            if (mine.has(c.wordId) || deckOfCard.get(c.id) === deck.id) deckCards[c.id] = c;
                        }
                        out.set('deck:' + deck.id, {
                            kind: 'deck', id: deck.id,
                            content: { name: deck.name, nextPosition: deck.nextPosition, history: histories[deck.id] || null, cards: deckCards },
                        });
                        const chunks = new Map();
                        for (const w of words) {
                            if (w.deckId !== deck.id) continue;
                            if (!chunks.has(chunkOf(w))) chunks.set(chunkOf(w), []);
                            chunks.get(chunkOf(w)).push(w);
                        }
                        for (const [n, ws] of chunks) {
                            out.set('chunk:' + chunkId(deck.id, n), {
                                kind: 'chunk', id: chunkId(deck.id, n),
                                content: { deckId: deck.id, chunk: n, words: ws.sort((a, b) => a.position - b.position) },
                            });
                        }
                    }
                    return out;
                }

                const contentOf = (kind, data) => kind === 'deck'
                    ? { name: data.name, nextPosition: data.nextPosition, history: data.history || null, cards: data.cards || {} }
                    : { deckId: data.deckId, chunk: data.chunk, words: data.words || [] };

                function write(key, local) {
                    const entry = docs.get(key) || { synced: null, made: null, seen: null, stale: false };
                    docs.set(key, entry);
                    const ref = cols[local.kind].doc(local.id);
                    const data = plain(local.content);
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

                // Lands cloud documents in the Store: `changed` is [{ kind, id, data }], `removed` is [{ kind, id }].
                function land(changed, removed) {
                    Store.applyCloud((state) => {
                        let { decks, words, cards, histories, openDeckId } = state;
                        const dropDeck = (deckId) => {
                            const gone = new Set(words.filter((w) => w.deckId === deckId).map((w) => w.id));
                            decks = decks.filter((d) => d.id !== deckId);
                            words = words.filter((w) => w.deckId !== deckId);
                            cards = cards.filter((c) => !gone.has(c.wordId) && deckOfCard.get(c.id) !== deckId);
                            const { [deckId]: dropped, ...rest } = histories;
                            histories = rest;
                            if (openDeckId === deckId) openDeckId = null;
                        };
                        const dropChunk = (deckId, n, keep) => {
                            const gone = new Set(words.filter((w) => w.deckId === deckId && chunkOf(w) === n && !keep.has(w.id)).map((w) => w.id));
                            words = words.filter((w) => !gone.has(w.id));
                            cards = cards.filter((c) => !gone.has(c.wordId));
                        };
                        for (const { kind, id } of removed) {
                            if (kind === 'deck') dropDeck(id);
                            else {
                                const at = id.lastIndexOf('-');
                                dropChunk(id.slice(0, at), Number(id.slice(at + 1)), new Set());
                            }
                        }
                        for (const { kind, id, data } of changed) {
                            if (kind === 'deck') {
                                const mine = new Set(words.filter((w) => w.deckId === id).map((w) => w.id));
                                const incoming = data.cards || {};
                                cards = cards.filter((c) => !mine.has(c.wordId) && deckOfCard.get(c.id) !== id && !(c.id in incoming));
                                for (const c of Object.values(incoming)) { cards.push(c); deckOfCard.set(c.id, id); }
                                const deck = { id, name: data.name, nextPosition: data.nextPosition };
                                decks = decks.some((d) => d.id === id) ? decks.map((d) => d.id === id ? deck : d) : [...decks, deck];
                                const { [id]: dropped, ...rest } = histories;
                                histories = data.history ? { ...rest, [id]: data.history } : rest;
                            } else {
                                const incoming = data.words || [];
                                dropChunk(data.deckId, data.chunk, new Set(incoming.map((w) => w.id)));
                                const ids = new Set(incoming.map((w) => w.id));
                                words = [...words.filter((w) => !ids.has(w.id)), ...incoming];
                            }
                        }
                        return { ...state, decks, words, cards, histories, openDeckId };
                    });
                }

                function onSnapshot(kind, snap) {
                    if (!snap.metadata.fromCache) known[kind] = true;
                    const changed = [];
                    const present = new Set();
                    snap.forEach((d) => {
                        const key = kind + ':' + d.id;
                        present.add(key);
                        if (d.metadata.hasPendingWrites) return; // our own write, not news
                        const data = d.data();
                        const rev = data.rev || null;
                        const entry = docs.get(key) || { synced: null, made: null, seen: null, stale: false };
                        // A refused write rolls back to the copy this device last saw,
                        // which the refusal proves the cloud has moved on from: wait
                        // for the server's.
                        if (entry.stale && (snap.metadata.fromCache || rev === entry.seen)) return;
                        docs.set(key, entry);
                        entry.seen = rev;
                        entry.made = rev;
                        entry.stale = false;
                        const content = contentOf(kind, data);
                        if (canon(content) === entry.synced) return; // our own write's echo
                        entry.synced = canon(content);
                        changed.push({ kind, id: d.id, data: content });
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
                    if (changed.length || removed.length) land(changed, removed);
                    if (isKnown()) schedulePush();
                }

                cols.deck.onSnapshot({ includeMetadataChanges: true }, (snap) => onSnapshot('deck', snap), warn('Deck listener'));
                cols.chunk.onSnapshot({ includeMetadataChanges: true }, (snap) => onSnapshot('chunk', snap), warn('chunk listener'));
            }
        })();
