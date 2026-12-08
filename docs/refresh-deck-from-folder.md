# Refresh a linked deck from its folder

When the physical folder is the source of truth, an explicit refresh rebuilds the main deck from the linked folder. It does not write to inventory, move cards, or change other decks. The existing chosen champion is retained if present, sideboard copies keep their assignment, and token accessories do not count toward the main deck. Illegal or incomplete lists are still saved and reported by the deck checker. This is separate from an editor-driven update that previews inventory moves.

A synthetic end-to-end test starts with a stale deck and a physical folder containing different units and token accessories. Refresh includes the filed units, excludes loose and token copies from the main deck, leaves the inventory revision unchanged, rejects stale saves, and does nothing on a second identical refresh.
