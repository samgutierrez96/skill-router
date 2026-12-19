# Context-aware OpsHub status palettes

## Temp Off Market, December 17, 2026

At `opendoor-labs/code` commit `7cae2e4629fa43604e921f2dec896948e6fb1dd1`,
`js/packages/opshub/src/features/Flip/components/FlipHeader/FlipHeader.tsx`
renders Temp Off Market as a separate red pill. Under the same source root,
`shared/utils/statusBadgeClass.ts` uses red-400 text in both themes, red-500
at 10% fill and a red-300/40 light or red-400/20 dark border. This exception
does not change other red badges or the Properties state inventory.

Match the checked Resale label (Temp Off Market or Temporarily Off Market)
on inventory/external listing records and Resale or flip headers. Keep the
original evidence, label, freshness and lookup warnings. A failed refresh
does not become a successful status check because the saved badge is red.

## Expired acquisition badge, December 14, 2026

Router deliberately uses the existing red badge for Expired in both themes
across acquisition, flip and Direct Offer. OpsHub's acquisition header uses
gray, which blends into Router's dark mode. This display preference overrides
saved colors for an exact Expired tag without editing the underlying data.
Separate progress badges keep their own colors. A checked Acquisition Expired
label can use red with a generic property link or a single unlinked address.
For an unlinked address, do not infer a profile, observed tag or link.
Keep the original label, check time and any lookup warning visible.
Explicit conflicting scopes, stale checks and ambiguous addresses do not get
this fallback. Use the existing light and dark palette, not sampled pixels.

## Contact labels — December 3, 2026

The OpsHub summary's displayed contact headings are exactly Seller, Agent or
Vendor when that role is explicitly retained in the current draft. Other roles
remain in raw saved facts but are not substituted into these three headings.
Contact role / Caller role / Caller type / Customer role fields take precedence
over a role explicitly included in Transaction side, so an agent on a seller
transaction is not labeled Seller. Acquisition, Resale, property stage and link
enrichment alone never establish a role. Missing, uncertain, conflicting or
multi-contact context keeps the name/link without a generic Contact/Person
heading or an invented classification. The same display-only
matcher serves final drafts and request-bound progress previews; no additional
lookup, redraft, post or saved-conversation mutation is performed.

Follow-up: renderer-only support left Contact visible when the actual workflow
emitted only Acquisition/Resale, not a caller role. The existing inventory-selected
Zendesk output owner now requires `Contact role` in its final appendix and early
snapshots, reusing established requester evidence without extra lookups. Its
active project, canonical agent-skills adapter and affected inventory hash agree.
For older saved drafts, the renderer also accepts an explicit opening internal-note
caller subject such as Seller/Agent/Vendor requested, or the exact retained name
with that role in an appositive. It never takes roles from a reply or later third-
party mention; an explicit role field still wins. Generic Customer and genuinely
unknown roles remain unclassified, with no generic heading. No saved chat is
regenerated or rewritten.
Follow-up validation passed: pure role compatibility/negative cases, both
isolated headless context/preview suites, link enrichment, stage palettes,
128 focused isolated Python source/contract/preview tests and all three affected
worktrees' scoped whitespace checks. This verifies local sources and synthetic
rendering, not fresh-model output or the operator's currently open customer case.

A second follow-up found a concrete parser omission: an opening role followed
by the retained caller's name and a communication verb did not match. The parser
now accepts, for example, `Agent Alex Example reports ...`, requiring that exact
single retained requester name rather than another participant. Seller, Vendor,
Buyer and agent aliases share this path. Passive references, mismatched names,
unknown roles, explicit-field precedence and unrelated reply text stay guarded.
The screenshot-bound saved draft was checked read-only in memory; no customer
data was copied to fixtures, no stored conversation changed and no run occurred.
That frozen draft now resolves to Agent with the corrected parser. Pure role and
link regressions and both isolated headless context/preview suites pass. A direct
read-only static-file GET confirms the running service serves byte-identical
corrected JavaScript with no-store headers; the operator's tab was not reloaded.

The later screenshot exposed another legacy format: the role was present in a
directly named caller's authorization caveat in current Stage evidence, not the
note's opening subject. Display compatibility now recognizes that caller's
explicit role-qualified authorization/verification/status wording, using their
exact full or first name only when one contact is retained. This does not infer
role from a stage value or property engagement, does not confirm authorization,
and does not use an unqualified possessive such as a caller's agent. Different
names, conflicting roles, explicit Unknown and customer-reply text remain guarded.
The screenshot-bound current draft resolves to Agent read-only with saved-state
bytes unchanged. The running service's static display source matches locally;
no working-tab refresh, service restart, model run or customer action occurred.

Sam's final clarification restricts the contact heading to Seller / Agent /
Vendor only. The renderer now clamps to those three, never displays its internal
Contact fallback or Buyer classification, and preserves the name/link when no
supported role is known. Heading-specific styling no longer applies to a known
unlinked name when its role heading is absent. Isolated browser regressions cover
all three headings and absence of generic/unsupported headings without changes
to copies, authorization uncertainty, unsent text or saved state.

Saved in the active canonical repository workspace on `codex/work`, preserving
unrelated local changes. The cached remote branch's two additional commits do
not contain these context-renderer/preview files; reconciliation and publication
remain with the scheduled 7 p.m. sync. No commit, push, main integration, service
restart or working-tab refresh was performed.

Local validation: the new pure contact-label regression, isolated headless
ticket-context and streaming-preview suites, four preview unit tests, link
enrichment, stage-palette regression, submission suite, 17 routing and nine
fast-path cases, JavaScript syntax and `git diff --check` passed. Browser suites
used bundled Playwright through `NODE_PATH`, fresh headless browsers, synthetic
loopback fixtures and blocked external navigation. The full isolated Python
suite ran 1,500 tests (one skipped) with two failures outside this edit:
`test_call_wording.CallWordingTests.test_local_display_bundle_matches_registry_selected_owner`
and the `runtime-topics` case of
`test_request_macro_sources.MacroSourceTests.test_escalation_wording_has_verified_owning_source_evidence`.
Both report saved wording/source hash drift in untouched packages; no unrelated
wording was rebuilt or source-evidence hashes changed to make them pass.

## Specific transaction headers and broad flip labels — December 2, 2026

The Acquisition/Resale transaction header is more specific than the property's
broad flip status. New retrieval must retain the exact applicable transaction
header and, when shown, both offer-state/progress labels. `Sent · Estimated`
renders separate sky/violet badges; a comma between these exact labels is also
accepted. `Accepted` remains its own amber label, not a fabricated Sent/Final
pair. Sam clarified that this acquisition label identifies final-offer
availability/reception, not proof of seller signature. Delivery and contract
execution still require independent evidence. These semantics live in the
owning Zendesk/shared OpsHub guidance, not in the presentation matcher.

Read-only primary source review at `opendoor-labs/code` commit
`7990932d7ba72c459a46b8cbc424823f87477c15` verified:

- `js/packages/opshub/src/features/Flip/utils/flipStatusDisplay.ts`: Offered is
  sky; Contingencies Released is blue. These are flip-header labels, not the
  Properties Direct Offer domain-state vocabulary.
- `js/packages/opshub/src/features/AcquisitionTransaction/components/AcqHeader/AcqHeader.tsx`:
  Sent/Expired/Final Offer Unreleased may show a separate finalization badge;
  Accepted does not require one. The existing header color families remain.

Update, December 8, 2026: re-reading the same `flipStatusDisplay.ts` at the same
commit confirmed its label and color maps are side-independent, so the renderer
now supports the complete flip-header enum under `Stage tag scope: flip`,
including `Resale In Contract` and `Resale CR` (teal), `In Contract` and
`Contingencies Released` (blue), `Listed`/`Pre-Listing` (orange), the
renovation pair (amber), `Early Access`/`Late Checkout` (violet), `Sold` and
`Sold (Brokerage)` (emerald), `Offered`/`Acq Accepted` (sky), the
`Expired`/`Withdrawn`/`Denied` reds, the gray request/unqualified/undefined
states, and the six deprecated third-party/LWOD labels the source keeps. The
badge CSS gained the matching `teal` tone with the same shade pattern as the
existing tones (600 light text, 400 dark text, 500 at 10% background; exact
OKLCH values from the Tailwind v4 default theme, consistent with the deployed
stylesheet's other tones). A conflicting PE type still fails closed, and the
acquisition-only legacy mislabel recovery below is unchanged.

For earlier drafts mislabeled `properties` / `DIRECT_OFFER`, display-only
compatibility requires the exact label/code, Acquisition side, one safe matched
property link, original check time and retained property-header evidence naming
that label. Missing/negative/stale evidence, conflicting scope, another PE type,
Resale and invalid explicit observed tags remain neutral on that legacy path.
Raw saved facts and check times are never rewritten. Resale Buyer Offer /
Contingencies Released remains emerald under the Properties scope; the flip
scope's identically named label is blue per the flip source. Labels outside the
verified enum remain neutral. No display fallback infers preliminary/final
status.

No customer lookup, live request, chat turn, redraft, post, tab refresh or service
restart is required to render this correction. The source-code review used no
customer cases. Runtime facts for the already supplied examples were inspected
read-only and were not copied into source or fixtures.

## Prior verified palette inventory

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
- Acquisition header / Expired: gray in OpsHub, red in Router. Properties
  Direct Offer / Expired: red in both.

The badge shows the known process type when using a Properties profile. Raw enum
values may use their exact catalog display labels, but the saved stage/source,
copy boxes and original check timestamp remain untouched. Valid combined header
state/progress labels keep distinct transport badges. Unknown, stale, ambiguous,
conflicting or mismatched fields remain neutral. Rendering neither verifies a
stage nor authorizes a send/post; a previous flip or stale search match is not a
current-stage receipt. Shared context checks now explicitly inspect actual MCP
coverage because get_property can supply physical characteristics only.

Router requires one safe property link and retained check evidence for a
matched stage profile or observed tag.
Explicit property/stage/time-bound observed metadata retains precedence
except for the Expired color preference above.
No customer identifiers, page content, screenshots, full application bundles,
tokens or private browser data belong in this provenance note or its fixtures.
