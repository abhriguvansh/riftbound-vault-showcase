# Linked deck removal and shortages

A linked active deck and its physical folder represent different things: a planned list can legitimately request an unowned copy. Folder-side sync therefore preserves planned shortages for untouched cards and for partial removals. When a user deliberately moves the last assigned copy of a card out of the folder, the corresponding deck requirement is removed rather than left as a stale missing copy.

Synthetic regression: a deck requests two copies of Training Unit, but the linked folder holds one. Moving that one copy to Unfiled leaves the deck requesting zero Training Units. An unrelated planned shortage stays in the deck, and overall collection ownership is unchanged.

This does not reconcile whole decks after restoring a collection backup, or change independent future deck plans. Collection and linked-deck updates are revision-guarded.
