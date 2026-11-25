# Saved prose offers — November 24, 2026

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
