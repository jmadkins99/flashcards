        function App() {
            const { useState, useEffect } = React;
            const [tab, setTab] = useState('decks');
            const [showSettings, setShowSettings] = useState(false);

            // Keep --vvh on <html> equal to the VISUAL viewport height, which is
            // what the app shell is sized to, and --vvo to how far iOS has
            // panned it (see .app in styles.css).
            useEffect(() => {
                const vv = window.visualViewport;
                const apply = () => {
                    const style = document.documentElement.style;
                    style.setProperty('--vvh', (vv ? vv.height : window.innerHeight) + 'px');
                    style.setProperty('--vvo', (vv ? vv.offsetTop : 0) + 'px');
                };
                apply();
                if (vv) {
                    vv.addEventListener('resize', apply);
                    vv.addEventListener('scroll', apply);
                }
                window.addEventListener('resize', apply);
                window.addEventListener('orientationchange', apply);
                return () => {
                    if (vv) {
                        vv.removeEventListener('resize', apply);
                        vv.removeEventListener('scroll', apply);
                    }
                    window.removeEventListener('resize', apply);
                    window.removeEventListener('orientationchange', apply);
                };
            }, []);

            return (
                <div className="app">
                    {showSettings && <SettingsModal onClose={() => setShowSettings(false)} />}

                    <div className="header">
                        <div className="header-top">
                            <div className="wordmark">
                                <h1>Flashcards</h1>
                            </div>
                            <UndoPill />
                            <SettingsButton onClick={() => setShowSettings(true)} />
                        </div>
                    </div>

                    <div className="content">
                        {tab === 'decks' && <DecksTab onOpenDeck={() => setTab('flashcards')} />}
                        {tab === 'flashcards' && <FlashcardsTab onGoToDecks={() => setTab('decks')} />}
                    </div>

                    <nav className="bottom-nav">
                        <button
                            className={`bottom-nav-btn ${tab === 'decks' ? 'active' : ''}`}
                            onClick={() => setTab('decks')}
                        >
                            <span className="bottom-nav-icon">▤</span>
                            Decks
                        </button>
                        <button
                            className={`bottom-nav-btn ${tab === 'flashcards' ? 'active' : ''}`}
                            onClick={() => setTab('flashcards')}
                        >
                            <span className="bottom-nav-icon">◉</span>
                            Flashcards
                        </button>
                    </nav>
                </div>
            );
        }

        ReactDOM.render(<App />, document.getElementById('root'));
