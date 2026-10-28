"""Keep HTTP tests out of the running app's persisted conversations."""
from pathlib import Path
import tempfile
from unittest.mock import patch
import server


def isolate_app_state(test):
    directory = tempfile.TemporaryDirectory()
    test.addCleanup(directory.cleanup)
    root = Path(directory.name)
    states = {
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
