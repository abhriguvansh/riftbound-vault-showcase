# Riftbound Card Vault

Selected production source and engineering notes for a private trading-card collection app. The Vault tracks individual printings, organizes owned copies into folders, compares saved decks against inventory, and turns confirmed scans into collection updates.

## How it’s built

- **Frontend:** vanilla JavaScript ES modules, HTML and CSS. The private app uses browser camera access and a local Tesseract/WASM worker; image recognition does not require uploading card photos.
- **Backend:** a Cloudflare Worker packaged for ChatGPT Sites. A small Node build bundles the assets and shared domain logic into the Worker.
- **Data:** Cloudflare D1 (SQLite). Collections, decklists, and shopping groups are separate, revisioned records. Scan receipts keep a retry from adding copies twice; database triggers capture activity with the corresponding write.

Start with **[Architecture and design decisions](docs/architecture.md)**. Then read:

| What you want to understand | Where to look |
| --- | --- |
| OCR scoring and exact-printing review | [Matcher](src/match.mjs) · [Live decisions](src/live-match.mjs) · [Production camera controller](reference/production/scan.mjs) |
| Collection quantities, folders, and scan batches | [Inventory model](src/model.mjs) |
| Imports and deck vs. collection comparison | [Import parser](src/import-text.mjs) · [Deck logic](src/deck.mjs) |
| Buy List browsing, navigation, and export decisions | [Buy List design](docs/buy-list.md) · [Browse state](src/browse-state.mjs) · [Catalog filters](src/buy-browse.mjs) |
| Persistence, scan receipts, and activity history | [SQLite migrations](reference/schema/) |
| Packaging the deployed app | [Production build script](reference/production/build.mjs) |
| Tests for ambiguous printings and batch changes | [Test suite](test.mjs) |

Run the tests with `node --test test.mjs test-browse-state.mjs` (Node.js 22+). An [optional, synthetic-data example](examples/) exercises the matcher and inventory logic without an account, camera, network calls, or persistence.

This is a source release for technical review, not a deployable clone of the private Vault. It omits real inventory, saved decks, artwork, live deployment settings and credentials. The production reference files use private-app routes and assets that are not packaged here. The original project code is not offered under an open-source license. This is not an official Riot Games product; see the [Riftbound developer policy](https://developer.riotgames.com/policies/riftbound) before integrating official assets.
