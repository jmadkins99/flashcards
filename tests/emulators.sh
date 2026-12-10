#!/usr/bin/env bash
# Starts the local Firebase emulators (auth + Firestore, with firebase/
# firestore.rules) for trying sign-in and sync on localhost without touching
# the real project. Needs Java 21+. Then, in the page's browser console:
#   localStorage.setItem('flashcards.firebaseDev', 'true')
# and reload. "Sign in with Google" in Settings opens the emulator's fake
# account picker (the owner's rules check needs the email clowdmail@gmail.com).
cd "$(dirname "$0")/../firebase" || exit 1
exec npx -y firebase-tools@15.36.0 emulators:start --project demo-flashcards --only auth,firestore
