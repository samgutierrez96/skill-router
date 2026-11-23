"""Construct persisted application state only when it is actually used."""
import threading


class LazyState:
    def __init__(self, factory):
        object.__setattr__(self, '_factory', factory)
        object.__setattr__(self, '_value', None)
        object.__setattr__(self, '_lock', threading.RLock())

    def _get(self):
        with self._lock:
            if self._value is None:
                object.__setattr__(self, '_value', self._factory())
            return self._value

    def __getattr__(self, name):
        return getattr(self._get(), name)

    def __setattr__(self, name, value):
        setattr(self._get(), name, value)
