"""Keep HTTP tests out of the running app's persisted conversations."""
from pathlib import Path
import tempfile
from unittest.mock import patch
import server
import hashlib
import json
import source_catalog


def owning_catalog_fixture(test, home, route, source, files):
    """Real temporary active/canonical provenance for guarded save tests."""
    directory = tempfile.TemporaryDirectory()
    test.addCleanup(directory.cleanup)
    repository = Path(directory.name).resolve()
    records = []
    package = source_catalog.ROUTES[route]
    for path in files:
        destination = (f'adapters/codex/{package}/AGENTS.md' if path.name == 'AGENTS.md'
                       else f'skills/{package}/' + str(path.relative_to(source.parent)))
        canonical = repository / destination
        canonical.parent.mkdir(parents=True, exist_ok=True)
        canonical.write_text(path.read_text())
        records.append({'source':str(path.relative_to(home)), 'destination':destination,
                        'sha256':hashlib.sha256(canonical.read_bytes()).hexdigest()})
    inventory = repository / 'shared/source-inventory.json'
    inventory.parent.mkdir()
    inventory.write_text(json.dumps({'files':records}, indent=2))
    return lambda: source_catalog.SourceCatalog(repository, home, [{'id':route, 'source':str(source)}])


def isolate_app_state(test):
    # Synthetic ownership by default; assignment regressions override this
    # explicitly. Never open local credentials or a live connector in tests.
    access = patch.object(server.zendesk_status, 'draft_access',
        return_value={'ownership':'yours', 'draft_allowed':True})
    access.start()
    test.addCleanup(access.stop)
    readback = patch.object(server.note_confirmation.client, 'call',
        side_effect=server.note_confirmation.ReviewUnavailable('Synthetic read-back unavailable.'))
    readback.start()
    test.addCleanup(readback.stop)
    directory = tempfile.TemporaryDirectory()
    test.addCleanup(directory.cleanup)
    root = Path(directory.name)
    shared = root / 'shared-context.md'
    shared.write_text('Synthetic shared identity lookup guidance. Preserve successful action receipts.\n')
    lookup = patch.object(server, 'lookup_runtime_sources', return_value={str(shared):{
        'text':shared.read_text(), 'record':{'destination':'skills/opshub-context/SKILL.md'}}})
    lookup.start()
    test.addCleanup(lookup.stop)
    states = {
        'STATE_ROOT': root,
        '_chat_history': server.chat_history.ChatHistory(root / 'history.json'),
        '_macro_learning': server.macro_learning.MacroLearning(root / 'macro-learning.json'),
        '_run_controls': {},
        '_ticket_chats': server.ticket_chats.TicketChats(root / 'tickets.json'),
        '_task_workflows': server.taskflows.Sessions(root / 'tasks.json'),
        '_notes_chat': server.notes_chat.NotesChat(root / 'notes.json'),
        '_escalation_workflows': server.escalations.Workflows(root / 'escalations.json'),
    }
    for name, value in states.items():
        replacement = patch.object(server, name, value)
        replacement.start()
        test.addCleanup(replacement.stop)
