# Architecture and design decisions

## System map

```text
Browser UI and camera
    ├─ Tesseract/WASM worker → recognized text → catalog matcher
    ├─ draft queue, imports, deck editor, and inventory comparison
    └─ signed-in request → Cloudflare Worker → Cloudflare D1 (SQLite)
                              ├─ revisioned collections, decks, and shopping groups
                              └─ scan receipts and activity history
```

The frontend is built around vanilla JavaScript modules. The production browser controller handles camera frames, glare, rotated battlefields, drafts, and the review UI. The reusable matcher, inventory model, and deck logic contain the decisions rather than the DOM code. A Node script builds a single Worker bundle and embeds the application assets. For operations that need a server-side preview or save, the build shares the same pure domain modules with the Worker rather than duplicating the matching rules.

## From camera frame to saved card

1. The browser starts a camera stream and crops to the guide. It tries the collector footer first; if that is insufficient, it can read a larger frame or try rotated passes. Photo uploads to the scanner are local image inputs, not submissions to the backend.
2. The OCR worker returns text. The matcher scores the set and collector number, then the name. Live confidence uses both the gap to competing matches and repeated observations when a single read is weak.
3. The printing resolver checks known variants. A missing signature asterisk is not proof that a card is unsigned, and some promos share their printed collector number with regular cards. The controller reads a targeted crop for extra evidence. It only auto-queues a special printing when there is positive evidence; otherwise it shows the competing printings for review. Ordinary cards do not pay the cost of those extra OCR passes.
4. The queue is a draft. Selecting a printing or changing the quantity does not immediately change the stored collection. Saving applies the batch to inventory and allows retry with the same receipt ID.

Start with [resolvePrintingVariant](../src/live-match.mjs) and the [production scanner](../reference/production/scan.mjs). The optional example starts at step 2, using synthetic OCR text.

## Inventory is not a decklist

- **Inventory** tracks owned quantities for exact printings, including finish. A folder records where owned copies are stored; unfiled copies are owned copies not allocated to a folder.
- **Decks** record intended quantities. Unless strict printing is selected, deck coverage can count equivalent owned printings. The live Vault distinguishes Active deck reservations from Future plans: an unambiguous same-Legend Active deck can supply a Future variant in a forecast without moving cards. Different Active decks keep their reservations. Assembly in a linked folder is a separate question from ownership anywhere in the collection.
- **Shopping groups** organize missing-card lists without making ownership decisions. The [Buy List design notes](buy-list.md) cover scoped browsing, full-list export, and removing a single wanted printing. Adding copies to inventory and removing wanted quantities are distinct actions.
- **Imports** parse structured or pasted input against the catalog before presenting the user with a review. Folder-to-deck conversion seeds a decklist from stored quantities and leaves inventory unchanged.

See [model.mjs](../src/model.mjs), [import-text.mjs](../src/import-text.mjs), and [deck.mjs](../src/deck.mjs).

## Persistence and reliability

The hosted service authenticates requests before collection operations, and storage is scoped to the signed-in account. The schema stores one revisioned snapshot per account per domain. A write based on an old revision is rejected instead of overwriting newer data. A scan receipt is unique per account and batch, so a retry after a lost response can return the current state without duplicating cards.

Activity is recorded by database triggers alongside saves. The history records collection, deck, and shopping-group revisions, with old and new state for changed items. One debugging lesson: counting all database changes can include trigger writes. Collection and deck saves use the revision returned by the row write to distinguish a successful update from a stale one.

See the [schema migrations](../reference/schema/). They are schema only, with no rows from the live database.

## Why these tradeoffs

- **Browser-side OCR:** less data sent to the server, but phone lighting and glare remain variable. Give the user a clear way to resolve ambiguous results.
- **SQLite snapshots:** straightforward for a small personal library, atomic revision checks, and easy backup/export. A multi-user product at larger scale would likely benefit from finer-grained rows and pagination.
- **Shared domain logic:** avoids drift between browser previews and backend writes. Tests use synthetic cases and check uncertain variants, explicit marker evidence, and immutable batch updates.

The published source is for technical review. The live infrastructure, production data and artwork are deliberately excluded.

## Saved-deck action hierarchy

The deck header keeps editing visible and groups secondary tools under Deck and Linked folder. Desktop navigation uses the sidebar; smaller layouts retain a deck picker. The deck summary offers Fill from Unfiled only when the allocation preview identifies eligible copies; the actual move still requires reviewing the server's preview and confirming it. A text export can be copied or downloaded without modifying a deck, folder, or inventory.

## Collector-code scanning

The camera guide frames just the printed set and collector number. On-device OCR sends only that text to an exact catalog lookup, using the denominator and any printing suffix when present. No art or card-name recognition is used. The live scanner waits for two separate captures before queuing a unique printing; shared codes and possible missing suffixes go to review. Finish and inventory confirmation remain separate. Uploaded close-ups use the same lookup, while the full-card photo option first crops to the corner.

The live scanner prioritizes a red-channel read when glare is detected and retries the same corner crop after a failed or ambiguous read. An explicitly read suffix can narrow the candidates only when it belongs to the same base code. Conflicting codes are rejected. Alternate reads of one frame never count as two captures, and glare is not evidence of finish.
