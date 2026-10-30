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
    directory = tempfile.TemporaryDirectory()
    test.addCleanup(directory.cleanup)
    root = Path(directory.name)
    states = {
        'STATE_ROOT': root,
        '_chat_history': server.chat_history.ChatHistory(root / 'history.json'),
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
