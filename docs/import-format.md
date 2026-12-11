# Import format

This page describes the file that Import turns into Cards. Point an agent at
it, and the file it writes should import the first time. A test imports every
example below through the app and checks the Cards it produces, so this page
cannot drift from the app.

## The rules

- The file is a .csv, .tsv or .txt file, read as UTF-8 text. All three
  extensions follow the same rules.
- Each line is one Card: the Front, then the Back.
- A UTF-8 byte order mark at the start of the file is ignored.
- The separator is a tab if any line of the file contains a tab, a comment
  line included but not a line of only spaces and tabs. Otherwise it is a
  comma. A file never mixes the two, so in a tab file a comma is plain
  text.
- Fields may be quoted as in RFC 4180. A quoted field may contain the
  separator, a line break, and a double quote written as two double quotes
  (`""`). Nothing but spaces may follow a closing quote before the
  separator or the end of the line, or the line is bad.
- Blank lines and lines that start with `#` are skipped. There is no header
  row detection, so a header line becomes a Card unless it starts with `#`.
- Each field is trimmed of spaces at both ends.
- Both sides are required. A record with fewer or more than two fields, or
  with an empty Front or Back after trimming, is a bad line.
- Any bad line refuses the whole Import, and no Card is added. The refusal
  lists the numbers of the bad lines.
- A Front that is already in the Deck, or that appeared earlier in the file,
  is skipped, ignoring case. The first one stays. The result message says how
  many Cards were added and how many duplicates were skipped.

Each example below is a file followed by what it imports as. The `cards`
block lists the Front and Back of each new Card in file order. A `refused`
block lists the bad line numbers instead.

## Comma separator

```csv
France,Paris
Spain,Madrid
```

```cards
[["France", "Paris"], ["Spain", "Madrid"]]
```

## Tab separator

The separator below is a tab character, so the comma in the Front is plain
text.

```tsv
hello, world	bonjour
Spain	Madrid
```

```cards
[["hello, world", "bonjour"], ["Spain", "Madrid"]]
```

## Quoting and multi-line fields

Quote a field to put a comma, a double quote or a line break in it. The Back
of the second Card below runs over two lines.

```csv
"a,b",c
"say ""hi""",salut
list,"line one
line two"
```

```cards
[["a,b", "c"], ["say \"hi\"", "salut"], ["list", "line one\nline two"]]
```

## Skipped lines and trimmed fields

```csv
# Capitals

  France , Paris  

Spain,Madrid
```

```cards
[["France", "Paris"], ["Spain", "Madrid"]]
```

## Duplicates

The second line repeats the first Front in another case, so it is skipped.

```csv
Paris,France
PARIS,again
Rome,Italy
```

```cards
[["Paris", "France"], ["Rome", "Italy"]]
```

## A bad line refuses everything

Line 2 has no Back and line 3 has three fields, so nothing is imported.

```csv
France,Paris
Spain
Italy,Rome,Europe
```

```refused
2, 3
```

## For an agent writing an import file

When you turn material into an import file, write one Card per line with the
Front first, in a .csv file with a comma, or a .tsv file if the text has many
commas. Quote any field that holds the separator, a double quote or a line
break. Put no header row in the file, or start it with `#`. Keep each Front
unique within the Deck, since a repeat is skipped. Check that no line has an
empty side, because one bad line refuses the whole file.

Also tell Josh whether the Deck should study both ways. That setting is
chosen when the Deck is created and cannot change afterwards.

- Study both ways when both sides are short and each side points to exactly
  one answer on the other: vocabulary, symbols, capitals.
- Study one way (Front to Back only) when the Back is long, when the Front is
  a question, or when many Fronts share one Back.
