        // The Flashcards tab studies one open Deck. With no Deck open it points
        // to the Decks tab.
        function FlashcardsTab({ onGoToDecks }) {
            return (
                <div className="empty-state">
                    <p>Open a deck from the Decks tab to study it.</p>
                    <button className="modal-btn" onClick={onGoToDecks}>Go to Decks</button>
                </div>
            );
        }
