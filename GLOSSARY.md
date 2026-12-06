# Flashcards

Josh's minimal spaced-repetition app for vocabulary: Anki's default scheduling, with gym-tracker's swipe cards as the interface.

## Language

### Content

**Deck**:
A named collection of Words, each Deck scheduled on its own, with its own daily limits.
_Avoid_: List, set, collection

**Word**:
One line of a Paste: the thing being learnt, together with its Definition once one is found. A Word gives rise to two Cards.
_Avoid_: Note, entry, term

**Definition**:
The meaning shown for a Word, fetched automatically from a dictionary when the Word is added.
_Avoid_: Answer, meaning, gloss

**Failed word**:
A Word whose Definition could not be fetched. It has no Cards, so it is never studied until it gets a Definition.
_Avoid_: Error, broken word

**Paste**:
The newline-separated text typed or pasted when adding a Deck or adding Words to one. Its Words enter the Deck in shuffled order, never in the order pasted. A Paste holds at most 450 Words.
_Avoid_: Import, list

### Study

**Card**:
One studyable side-pair of a Word, with its own schedule. Every Word with a Definition has exactly two: one that shows the Word and one that shows the Definition.
_Avoid_: Flashcard (fine for the app's name and tab, not for the thing)

**Word card**:
The Card that shows the Word; its Flip shows the Definition.
_Avoid_: Forward card, front card

**Definition card**:
The Card that shows the Definition; its Flip shows the Word.
_Avoid_: Reverse card, back card

**Siblings**:
The two Cards of one Word. Once one has been studied on a Study day, the other waits until the next.

**Study day**:
The day as the schedule counts it, which rolls over at 4 AM local time, not midnight.
_Avoid_: Day, calendar day

**Flip**:
Swiping up on a Card to see its other side, which also brings up the four Grade hints.
_Avoid_: Reveal, show answer

**Grade**:
How Josh rates his recall of a Card after a Flip, one of Anki's four: Again, Hard, Good, Easy.
_Avoid_: Rating, answer, ease (ease is a scheduling number, not the button)

**Undo**:
Taking back the last Grade, which puts the Card and its schedule back exactly as they were before it.
