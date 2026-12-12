        // The Import controls shared by the New Deck and Add cards sheets: a
        // Choose file button for a .csv, .tsv or .txt file, read as UTF-8 text and
        // handed to onText (onReading tells when the read starts and ends), and the Shuffle checkbox.
        // The line both sheets show after an Import, from its { added, skipped }.
        function importMessage({ added, skipped }) {
            const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
            return `Added ${plural(added, 'card')}, skipped ${plural(skipped, 'duplicate')}.`;
        }

        function ImportPicker({ shuffle, onShuffle, onText, onReading, fileName }) {
            const { useRef } = React;
            const input = useRef(null);

            const chosen = async (e) => {
                const file = e.target.files[0];
                e.target.value = '';
                if (!file) return;
                if (onReading) onReading(true);
                const text = await file.text();
                if (onReading) onReading(false);
                onText(text, file.name);
            };

            return (
                <div className="import-picker">
                    <button className="modal-btn" onClick={() => input.current.click()}>Choose file</button>
                    <input ref={input} type="file" accept=".csv,.tsv,.txt" hidden onChange={chosen} aria-label="Import file" />
                    {fileName && <div className="modal-text">{fileName}</div>}
                    <label className="shuffle-option">
                        <input type="checkbox" aria-label="Shuffle" checked={shuffle} onChange={(e) => onShuffle(e.target.checked)} />
                        {' '}Shuffle
                    </label>
                </div>
            );
        }
