# Saved prose offers — November 24, 2026

December 14 caller email review: bold operator prompts are recognized on new
responses and when reopening older saved work without question metadata. A
caller email ownership question following a complete linked comparison can use
the distinct addresses as buttons, including when a shared-number explanation
and pending posting status intervene. Explicit answer lists take precedence.
Missing, repeated or ambiguous email evidence keeps manual entry available.
The buttons answer only the email question within the original workflow. They
do not assert shared identity, authorize a merge or confirm posting.

Isolated coverage in `scripts/test_profile_review_choices.mjs` exercises saved
Notes, retained tasks and Escalations. `scripts/test_escalations.py` covers
native prompt recognition and exclusion of quoted or fenced questions.

December 10 contact-cleanup layout: an explicitly supplied single-profile
name/email/phone statement now renders as labeled Name, Email, and Phone numbers
fields. Each number has its own chip with tabular numerals. Desktop fields use
three columns; narrow layouts stack them. The original search finding and
posting blocker remain visible below the facts on separate lines. No number is
inferred to be primary, incorrect, shared, or safe to remove. Quoted, fenced,
partial, count-mismatched, and multiple-profile statements retain their prose.
All fields are literal text, not links or workflow controls. The shared compact
review also hides its already-classified generic reply instructions in form
placement, without hiding concrete status or links.

`scripts/test_contact_facts.mjs` passed the pure fallbacks and isolated Notes,
Account merge, and Escalations checks in both themes at three widths, preserving
choices, saved source, and unsent input without workflow submissions. Measured
headless fixture time was 1,625 ms, monotonic, not a live-workflow benchmark.
Existing compact-review/profile-layout/parser tests, submission, all 17 routing
and nine fast-path cases, whitespace, and the existing-index publication guard
passed. Existing brand colors, typography, and muted field labels were retained.
The full isolated Python rerun completed 1,611 tests with one skip and the same
three unrelated wording-bundle/macro-source failures documented below. Shared
pending-outcome and composer-choice browser regressions also passed.
Saved in the owning Router source on `codex/work`, not in any business skill;
GitHub publication remains deferred to the scheduled evening synchronization.
No live app, customer record, working browser tab, or service was operated.

December 10 follow-up: role-first comparison paragraphs with name, contacts,
and a separate customer URL now populate the existing profile cards. The raw
comparison is no longer repeated above those cards, and the cards retain each
supplied role, name, email, phone, and safe customer link. The compact posting
outcome and concrete blocker remain visible. Original responses stay unchanged
in saved history; unsupported or incomplete comparisons remain visible rather
than being silently discarded. Existing styling and independent answer guards
are unchanged. This is an application display fix, not a merge-skill change.

The pure parser covers 40 format combinations and rejects missing/unsupported
role-first links. The isolated layout fixture covers the reported shape in
Notes, retained Account merge tasks, and Escalations in both themes, without
submitting a workflow. Its measured headless-browser run was 7,107 ms using a
monotonic clock, not a live-browser or customer-workflow benchmark. Existing
compact-review, profile-snapshot, and profile-choice checks also passed.
Submission, all 17 routing cases, all nine fast paths, whitespace, and the
existing-index publication guard passed. Full isolated Python discovery ran
1,611 tests with one skip and three unrelated saved-source failures: the call
wording bundle and Escalations macro evidence for runtime-topics/runtime-drafts
do not match their owning sources. No wording bundle, macro evidence, or owning
skill was changed for this UI request; those checks remain unresolved.
Saved locally on `codex/work`; publication awaits the scheduled evening sync.
No live customer conversation, browser tab, service, or action was operated.

November 30 follow-up: saved phone-match profile lists immediately before an
email question now supply the actual profile/email buttons. Recovery is bounded
to that explicit adjacent customer-record list outside quotes and copy boxes;
unrelated contacts or intervening questions cannot supply answers. Choosing an
email answers only that email question, never same-person identity or merge
authority. The visible outcome retains the actual pause/non-posting statement
without repeating the question or candidate list; original saved text is unchanged.
`scripts/test_profile_review_choices.mjs` covers Notes, retained verification
tasks and Escalations, including custom entry and stale/duplicate reply guards.

Pending reviews without a fenced deliverable now sit in the reading area next
to the compact outcome, with quieter supporting controls and subtle color/opacity
motion that respects reduced-motion preferences. Long note/Slack deliverables
retain the existing reachable action dock, and structured name-entry forms keep
their full-size layout. The bottom new-request composer remains in place.

The separate workflow correction belongs to the inventory-selected
`agent-verification/SKILL.md`: classify exact-phone, near-name matches as possible
same-person duplicates, reuse already-confirmed facts, and offer only unresolved
identity/email/name decisions independently through the merge skill's gates.
Canonical agent-skills and active local copies/hash agree. This does not assert
that near-matching names alone prove identity or resume any live customer work.
Saved locally on the existing branches; GitHub publication awaits the scheduled
7 p.m. America/New_York sync. No live browser, conversation or service was touched.

November 30 validation: the new profile-review browser test, existing composer
choices, verification decisions, workflow dock, name fields, visual hierarchy,
saved prose, adaptive composer, pending outcomes and New chat suites passed in
isolated headless fixtures. Submission and all 26 routing/fast-path cases passed;
124 focused ownership/task/project Python tests passed. Full Python discovery ran
1,358 tests with one skip and two remaining unrelated stale-reference failures:
`test_call_wording`'s saved Notes wording bundle and `test_request_macro_sources`'
Escalations runtime-topic evidence. Neither owning Notes nor Escalations source
was changed here. The verification skill validator, active/canonical equality
and inventory hash checks passed. Whitespace and the existing-index publication
guard passed; that guard does not validate untracked files or publish changes.

Owner: `samgutierrez96/skill-router`, application root on `codex/work`.
Fetched the repository references and compared the existing shared parser with
`origin/main`; the same missing prose shapes exist there. The active workspace
contains accepted newer UI changes, which remain intact. This is a local
application display correction, not a change to a registry-selected skill.

The shared pending-question parser now recognizes direct caller alternatives
such as “Who called—Alex Example or Jordan Example?” and imperative confirmation
of a supplied US address, such as “Please confirm the property address: 123
Example Ln, Example City, TX 76177”. Explicit answer lists still take precedence.
Quoted/reported prompts, unknown addresses, ambiguous and conditional proposals
are not promoted into confirmations.

Caller selection and address confirmation use the existing independent question
controls and explicit Submit answer. A different caller or corrected address can
be entered without submitting an instruction as if it were a value. Confirming
an address answers only the proposed factual question; it never supplies a
verified-match, send or posting receipt. Lookup failures, pending outcomes and
other unknown facts remain visible; repeated button prompts are removed only
from the display summary, not the saved response.

Synthetic coverage: `scripts/test_confirmation_decisions.mjs` and
`scripts/test_prose_reply_choices.mjs`, across Notes, retained tasks and
Escalations. They cover saved reopening, independent choices, corrected entry,
unchanged original data, visible blockers and stale/duplicate submission guards.
No live conversation, browser tab, action or service is operated by this change.
Publication is deferred to the existing 7 p.m. synchronization.

Local validation passed: 1,321 isolated Python tests (one skipped), all 17 routing
and nine fast-path cases, submission checks, parser coverage, the new saved-prose
browser suite, existing composer/numbered-choice/pending-outcome browser suites,
and whitespace checks. The publication guard passed for the existing Git index;
this is not a publication or an audit of unstaged files. Browser suites used an
already-cached Playwright package and private headless fixtures, not live Chrome.
