# Flashcards

Josh's minimal spaced-repetition app: Anki's default scheduling, with gym-tracker's swipe cards as the interface.

## Language

### Content

**Deck**:
A named collection of Cards, each Deck scheduled on its own, with its own daily limits. Whether it is studied both ways is chosen when it is created and fixed after.
_Avoid_: List, set, collection

**Card**:
One thing being learnt, added and edited as a whole: a Front and a Back, both required. Within a Deck no two Cards share a Front (ignoring case).
_Avoid_: Note, Word, entry, term

**Front**:
The side of a Card that is shown first when the Card is studied Forward.
_Avoid_: Word, question, prompt

**Back**:
The other side of a Card, shown first when the Card is studied in Reverse.
_Avoid_: Definition, answer, meaning

**Study both ways**:
A Deck's setting: off, each Card is studied only Forward; on, each Card is studied both Forward and in Reverse.
_Avoid_: Reversed, reverse cards

**Import**:
Adding many Cards to a Deck at once from a file of Front/Back lines. Every line must have both sides, or nothing is imported.
_Avoid_: Paste, bulk add, upload

### Study

**Direction**:
One way a Card is studied, with its own schedule: Forward (shows the Front; its Flip shows the Back) or Reverse (shows the Back; its Flip shows the Front). On screen it is simply a card.
_Avoid_: Note, flashcard, Word card, Definition card

**Siblings**:
The two Directions of one Card. Once one has been studied on a Study day, the other waits until the next.

**Study day**:
The day as the schedule counts it, which rolls over at 4 AM local time, not midnight.
_Avoid_: Day, calendar day

**Flip**:
Swiping up on a Direction to see the Card's other side, which also brings up the four Grade hints.
_Avoid_: Reveal, show answer

**Grade**:
How Josh rates his recall of a Direction after a Flip, one of Anki's four: Again, Hard, Good, Easy.
_Avoid_: Rating, answer, ease (ease is a scheduling number, not the button)

**Undo**:
Taking back the last Grade, which puts the Direction and its schedule back exactly as they were before it.
