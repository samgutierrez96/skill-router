# Context-aware OpsHub status palettes

Checked December 1, 2026 through an explicitly authorized, read-only desktop
browser inspection. The visible Estimated and Sent badges expose their classes
and computed colors. The already-loaded application modules establish the other
header mappings without changing records or searching more customer cases.

Primary UI sources in deployed build `9df0f154796fc50079b74f17e9530c075e9a319a`:

- `AcquisitionTransactionPage-DkqpJQ9S.js`: `sa` maps offer state Sent to sky and
  Accepted to amber; `la` maps progress Estimated to violet, Finalizing to amber,
  and Final to emerald. The `pa` header renders state and progress independently.
- `statusBadgeClass-bKKH-XsC.js`: those tones use shade 600 text in light mode,
  shade 400 text in dark mode, and shade 500 at 10% opacity for the background.
- The live stylesheet's `--color-{tone}-{shade}` values supply the exact OKLCH
  values now used in the Router badge CSS. Do not flatten the alpha background
  into screenshot-picked RGB; its composite depends on the surface underneath.

Finalizing and Accepted use the same amber classes in this deployed version.
The earlier two provisional yellow pairs and screenshot-sampled purple/cyan
pairs are superseded. Final is a separate emerald progress label; coloring
Accepted amber is not evidence that underwriting or finalization completed.

## Full Properties coverage

The subsequent read-only Properties study verified eight process profiles and
61 type/status combinations (45 distinct state codes) in
`PropertiesPage-IfXZPR4u.js`. `conversation-view.js` owns the runtime presentation
dictionary; the corpus fingerprint in the pure regression is `59b696ab`.
Profiles are Direct Offer, Inventory, Resale Buyer Offer, Inventory Listing,
External Listing, Assessment, Digital Checkout and Home Access Monitoring.
Every defined combination has a checked color; legacy options retain their
explicit legacy identity and are not automatically treated as historical cases.

The renderer accepts `Stage tag scope: properties` plus the exact `Stage PE type`
or its displayed type name. It matches only that profile's exact label/code,
without singularizing contingency labels, cross-process fallbacks or semantic
stage inference. The actual `ASSESSSMENT` filter-enum spelling is an explicit
compatibility alias for Assessment, not a broader fuzzy matcher.

`Stage tag scope: acquisition-header` uses the separate 14-label offer-state /
progress palette. Safe acquisition URLs can retain that namespace for older
drafts; the previous four offer-progress labels retain their bounded compatibility
path. All other ambiguous old contexts remain neutral until the owning workflow
supplies the missing namespace. No browser/read/model call occurs for matching.

Examples that must remain distinct:

- Properties Direct Offer / Entered Contract: blue.
- Properties Resale Buyer Offer / In Contract and Contingencies Released: emerald.
- Properties Inventory / On the Market: orange; Selling: amber; Sold: emerald.
- Acquisition header / Expired: gray; Properties Direct Offer / Expired: red.

The badge shows the known process type when using a Properties profile. Raw enum
values may use their exact catalog display labels, but the saved stage/source,
copy boxes and original check timestamp remain untouched. Valid combined header
state/progress labels keep distinct transport badges. Unknown, stale, ambiguous,
conflicting or mismatched fields remain neutral. Rendering neither verifies a
stage nor authorizes a send/post; a previous flip or stale search match is not a
current-stage receipt. Shared context checks now explicitly inspect actual MCP
coverage because get_property can supply physical characteristics only.

Router requires one safe property link and retained check evidence.
Explicit property/stage/time-bound observed metadata retains precedence.
No customer identifiers, page content, screenshots, full application bundles,
tokens or private browser data belong in this provenance note or its fixtures.
