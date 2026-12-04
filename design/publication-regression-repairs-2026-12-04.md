# Publication regression repairs — December 4, 2026

## Ownership and scope

Application source belongs to private samgutierrez96/skill-router at the
repository root. Reconciled fetched main and the current PR #16 branch against
the active canonical workspace before editing. The active `codex/work` branch
and index stay preserved; implementation and focused tests are saved in both
that workspace and the isolated publication checkout. This continues Sam's
requested main integration, not a service activation or customer-workflow run.

No registry, skill, business policy, target-selection rule, send/post permission,
customer chat, saved production state or live browser was changed. All test
records and transports are synthetic. The Opendoor brand skill guided the
click-target adjustment; existing colors, typography and component styling stay.

## Real defects

- A fresh exact-ticket connector read can discover reopening while the separate
  30-second status display still says Solved. Reconcile only that ticket through
  the existing read-only status tracker when the categories conflict. Trigger
  once per actual coalesced read, never from cached re-rendering. A wrong-ticket
  response is rejected and an unavailable status read cannot certify completion.
  This updates display status, not posting authority or a send receipt.
- A subsequent unavailable/reopened status used to erase confirmed submission
  text. Clearing completion now retains a confirmed receipt only for this exact
  ticket and matching draft body (or a status-only action). Options and approval
  still retire; another write needs fresh details and exact review. Uncertain
  attempts retain their separate blockers and cannot become confirmed from status.
- Read-only note verification can settle the note while an independent factual
  question remains. Refresh only the pending controls, preserving note edits,
  typed replies, caller identity and independent work. Retire the old question
  guards; the new controls stay bound to the original selected workflow. The
  visible message says the note is posted rather than falsely saying posting is
  pending. A status refresh performs no continuation or repeat post.
- Drafting errors retain the concrete server explanation in the existing
  failure state, including after inbox refresh. Keep the single visible action
  footer instead of requiring duplicate banners; background failures do not
  replace another selected ticket's explanation.
- The compact Draft reply control now has a 44px minimum target on desktop as
  well as mobile, preserving its existing Opendoor appearance.

## Reconciled test assumptions

The accepted December 2 design already moved retained escalation status and
guarded actions above the note, with concrete blockers and links visible. Its
new-action selector stays hidden inside a retained workflow. Recovery checks now
assert that reader placement, visible blockers, usable reading space, original
identity and zero automatic actions instead of the obsolete collapsed dock and
105px height rule.

Wide tickets already have one shared conversation rail; narrower tickets show
the inline disclosure. The handoff fixture now verifies the wide rail and then
the supported narrow disclosure. The full-message helper exercises that actual
inline control and restores its previous viewport. It never restores duplicate
conversation surfaces.

The corrected-draft test uses the accepted “Not saved to OpsHub” status and also
requires “No note was submitted.” A confirmed solved SMS retires its approval
and send controls; the unified fixture now checks those protections rather than
requiring an old mode selector to remain available after completion.

These are explicit current-behavior assertions, not skipped failures or weaker
posting guards. Original exact-approval, stale-view, duplicate-send/post,
unconfirmed-action, original-caller and unsent-work checks remain in the suites.

## Regression coverage and limits

The ten formerly failing suites cover the repaired behavior. The added
`test_ticket_status_reconciliation.mjs` specifically covers coalesced reads,
single-record reconciliation, unrelated-record isolation, wrong-ticket rejection,
unavailable status and no render/read loop. Its fixture rejects model/workflow
runs and mutation actions. The note-status fixture additionally preserves an
actual typed reply while changing the independent question and verifies the
truthful posted-note message.

Full publication results are recorded in PUBLICATION_STATUS.md and PR #16.
Tests use configured authoritative local skills and isolated headless browsers,
not live customer work or fresh-model acceptance. No production service restart
or working-page refresh is part of this repair. Preserve unsent work before an
operator-controlled refresh loads these frontend changes.
