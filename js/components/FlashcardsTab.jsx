        // The Flashcards tab studies one open Deck. With no Deck open, or the
        // open Deck deleted, it points to the Decks tab.
        function FlashcardsTab({ onGoToDecks }) {
            const { useState, useEffect } = React;
            const [state, setState] = useState(Store.getState());
            useEffect(() => Store.subscribe(() => setState(Store.getState())), []);

            const deck = state.decks.find((d) => d.id === state.openDeckId);
            if (!deck) {
                return (
                    <div className="empty-state">
                        <p>Open a deck from the Decks tab to study it.</p>
                        <button className="modal-btn" onClick={onGoToDecks}>Go to Decks</button>
                    </div>
                );
            }
            return <StudyDeck key={deck.id} deck={deck} />;
        }

        const GRADE_OF_DIRECTION = { up: 4, right: 3, left: 2, down: 1 };
        const HINTS = [
            { direction: 'up', key: 'easy', name: 'Easy', arrow: '↑' },
            { direction: 'right', key: 'good', name: 'Good', arrow: '→' },
            { direction: 'left', key: 'hard', name: 'Hard', arrow: '←' },
            { direction: 'down', key: 'again', name: 'Again', arrow: '↓' },
        ];

        const MIN_TEXT_PX = 14;

        // One face of a Card: the Word card shows the Word, the Definition card the
        // Definition, and a Flip shows the other.
        function CardFace({ card, flipped }) {
            const { useState, useLayoutEffect, useRef } = React;
            const wordSide = (card.ord === 0) !== flipped;
            // The text shrinks from its normal size down to MIN_TEXT_PX until it fits, and is a
            // scroll container only if it still overflows then, so a swipe over text that fits
            // still reaches the stage (a scroll container keeps its own pans).
            const textRef = useRef(null);
            const [scrolls, setScrolls] = useState(false);
            useLayoutEffect(() => {
                const el = textRef.current;
                const fit = () => {
                    el.style.fontSize = '';
                    let size = parseFloat(getComputedStyle(el).fontSize);
                    while (el.scrollHeight > el.clientHeight && size > MIN_TEXT_PX) {
                        size = Math.max(size - 1, MIN_TEXT_PX);
                        el.style.fontSize = size + 'px';
                    }
                    setScrolls(el.scrollHeight > el.clientHeight);
                };
                fit();
                window.addEventListener('resize', fit);
                return () => window.removeEventListener('resize', fit);
            }, [card.front, card.back, flipped]);
            return (
                <>
                    <div className="study-side-label">{wordSide ? 'Word' : 'Definition'}</div>
                    <div ref={textRef} className={'study-text ' + (wordSide ? 'study-word' : 'study-definition') + (scrolls ? ' scrolls' : '')}>
                        {flipped ? card.back : card.front}
                    </div>
                </>
            );
        }

        // The header's Undo pill: there while the last Grade can be taken back.
        function UndoPill() {
            const { useState, useEffect } = React;
            const [, setStore] = useState(0);
            useEffect(() => Store.subscribe(() => setStore((n) => n + 1)), []);
            if (!Store.getUndo()) return null;
            return <button className="undo-pill" onClick={() => Store.undo()}>Undo</button>;
        }

        function StudyDeck({ deck }) {
            const { useState, useEffect, useRef } = React;
            const [flippedId, setFlippedId] = useState(null);
            const [leaving, setLeaving] = useState([]);
            const [, tick] = useState(0);
            const [, setStore] = useState(0);
            // The Word the edit sheet was opened on, so a queue change leaves it be.
            const [editingWordId, setEditingWordId] = useState(null);

            // Undo puts the Card back as it was Graded, so it shows unflipped.
            const hadUndo = useRef(false);
            useEffect(() => Store.subscribe(() => {
                const hasUndo = !!Store.getUndo();
                if (hadUndo.current && !hasUndo) setFlippedId(null);
                hadUndo.current = hasUndo;
                setStore((n) => n + 1);
            }), []);
            useEffect(() => () => Store.clearUndo(), []);

            const study = Store.studyQueue(deck.id, Date.now());
            const card = study.card;
            const flipped = !!card && flippedId === card.id;

            // The queue changes by itself at the 4 AM rollover and when a learning
            // Card comes within the learn-ahead limit, and a phone left open
            // overnight returns to the foreground after the rollover.
            const boundary = useRef(0);
            boundary.current = study.boundaryMs;
            useEffect(() => {
                const bump = () => tick((n) => n + 1);
                const timer = setInterval(() => { if (Date.now() >= boundary.current) bump(); }, 1000);
                const onVisible = () => { if (document.visibilityState === 'visible') bump(); };
                document.addEventListener('visibilitychange', onVisible);
                return () => {
                    clearInterval(timer);
                    document.removeEventListener('visibilitychange', onVisible);
                };
            }, []);

            const grade = (direction, { dx, dy }) => {
                if (!card) return;
                const exit = { id: card.id, card, direction, from: { x: dx, y: dy } };
                Store.grade(deck.id, card.id, GRADE_OF_DIRECTION[direction], Date.now());
                setFlippedId(null);
                setLeaving((all) => [...all, exit]);
                setTimeout(() => setLeaving((all) => all.filter((e) => e !== exit)), CARD_EXIT_MS);
            };
            const { stageProps, cardRef } = useCardSwipe({
                flipped,
                onFlip: () => card && setFlippedId(card.id),
                onGrade: grade,
            });

            const editedWord = editingWordId ? Store.getState().words.find((w) => w.id === editingWordId) : null;

            return (
                <div className="study">
                    {card && (
                        <button className="edit-pencil" aria-label="Edit word" onClick={() => setEditingWordId(card.wordId)}>✎</button>
                    )}
                    {editedWord && <EditWordModal key={editedWord.id} word={editedWord} onClose={() => setEditingWordId(null)} />}
                    <div className="study-stage" {...stageProps}>
                        {leaving.map((exit) => (
                            <div
                                key={exit.id}
                                className={'study-card leaving leave-' + exit.direction}
                                style={{ '--from-x': exit.from.x + 'px', '--from-y': exit.from.y + 'px' }}
                            >
                                <CardFace card={exit.card} flipped />
                            </div>
                        ))}
                        {card ? (
                            <div className="study-card" key={card.id} ref={cardRef} data-card-id={card.id}>
                                <CardFace card={card} flipped={flipped} />
                                {!flipped && (
                                    <div className="card-hint">
                                        <div className="card-hint-arrow">↑</div>
                                        swipe up
                                    </div>
                                )}
                                {flipped && HINTS.map((h) => (
                                    <div key={h.key} className={'grade-hint hint-' + h.direction} data-grade={h.key}>
                                        <span className="hint-arrow">{h.arrow}</span>
                                        <span className="hint-grade">{h.name}</span>
                                        <span className="hint-sep"> · </span>
                                        <span className="hint-interval">{card.intervals[h.key].label}</span>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="study-card study-done">
                                <div className="study-text">Done for today</div>
                                {study.nextLearningMs !== null && (
                                    <div className="study-next">
                                        Next learning card at {new Date(study.nextLearningMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            );
        }
