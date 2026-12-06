# Riftbound Card Vault | Source showcase

A standalone, synthetic-data showcase of the collection and deck-building logic behind a personal trading-card vault. This is not a public instance of the Vault.

## Try it locally

Run `python -m http.server 8000` from this directory and open `http://localhost:8000`. No account, database, camera permission, or API key is needed. Try a clean collector number, a missing signature marker, or a recognized promo badge. Choose a printing and add a copy to the disposable demo collection to see the deck's remaining needs change.

`node --test test.mjs` runs the matcher and collection-isolation examples (Node.js 22+).

## Included

- OCR-text matching and conservative printing review (`src/match.mjs`, `src/live-match.mjs`).
- Collection quantities, folders, imports, deck parsing, and ownership comparison (`src/model.mjs`, `src/import-text.mjs`, `src/deck.mjs`).
- A small, in-memory demo with invented card names, artwork-free cards, and preset scan text.

The original app uses on-device OCR with an optional camera flow. This edition demonstrates the matching step using OCR text, not a camera or a live card feed. The original deployment, user inventory, buy lists, decks, backups, API credentials, price snapshots, card artwork, and repository history are not included. The demo does not contact external services or retain changes after reload.

This is an unaffiliated code showcase, not an official Riot Games product. Riftbound belongs to its respective owners. See [Riot’s Riftbound developer policy](https://developer.riotgames.com/policies/riftbound) before integrating official card data or offering a product to players. No open-source license is granted for the original project code in this showcase.
