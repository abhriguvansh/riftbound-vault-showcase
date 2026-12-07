# Buy List browsing and navigation

The live Vault supports shopping in physical stores as well as exporting a want list. For a bulk box, sort by color and then card name. For a numbered binder, sort by set and collector number. Rarity and finish let a shopper narrow the list to the bin they're standing at. The filters take metadata from matching printings, not image color. Multicolor cards match either domain; unknown fields stay unknown.

On mobile, search and Filters stay within reach above the Buy List. Active filters are removable chips, so users do not have to reopen the panel to clear something. A newly opened list, deck, or folder starts at the top; returning to a previously visited destination through the app restores its browsing position and relevant filters. The [browse memory helper](../src/browse-state.mjs) lives in the tab session and does not store collection data.

## Mutations and export

- TCGplayer Mass Entry can use the entire **All Wanted** list or one shopping group. Long lists fall back to copy-and-paste. Search and browsing filters never silently truncate the export.
- A wanted printing is removed through its card details. The action clears its wanted quantity across shopping groups, not its ownership. A revision check prevents clearing against a stale confirmation. A returned database revision confirms the write without relying on trigger-inclusive counts.
- Tests use synthetic state. This showcase includes selected source and notes, not the live card catalog, any user's list or filters, or the hosted app's configuration.

Top-of-view navigation uses native smooth scrolling. Reduced-motion preferences and restored nonzero positions use immediate scrolling.

## Filter counts

Browse filters show the number of printings each option would display, keeping the search and all other selections fixed. Changing a folder or Buy List group from its filter dropdown keeps the current filters; sidebar navigation still restores saved per-view state. Counts include zero, do not sum physical copies, and never change the Buy List export. Deck filters count displayed card entries.

Filter labels use compact counts (for example, `All · 35`), while the desktop layout lets the controls wrap rather than squeeze their labels.
