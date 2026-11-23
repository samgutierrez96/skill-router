#!/usr/bin/env python3
"""Measure durable synthetic direct edits; excludes browser/network/model time."""
import json
from pathlib import Path
import statistics
import tempfile
import time
from ticket_chats import TicketChats, latest_draft


def main():
    samples=[]
    with tempfile.TemporaryDirectory(prefix='router-draft-benchmark-') as folder:
        store=TicketChats(Path(folder)/'synthetic.json')
        original='```\nSynthetic reply.\n```\n\n```\nUnchanged synthetic internal note.\n```'
        store.execute('5123456','Synthetic draft',lambda *a:{'status':'finished','result':original},request_id='original')
        for index in range(50):
            binding=store.open('5123456')['draft_binding']
            started=time.perf_counter()
            result=store.save_draft('5123456',binding,'customer-reply',f'Synthetic revision {index}.',f'edit-{index}')
            samples.append((time.perf_counter()-started)*1000)
            assert result['draft_saved'] is True
            assert 'Unchanged synthetic internal note.' in latest_draft(store.open('5123456')['turns'])['text']
        restored=TicketChats(store.path)
        assert 'Synthetic revision 49.' in latest_draft(restored.open('5123456')['turns'])['text']
    print(json.dumps({'scope':'synthetic local storage only; not end-to-end ticket latency',
        'samples':len(samples),'model_calls':0,'model_tokens':0,
        'median_ms':round(statistics.median(samples),2),'p95_ms':round(sorted(samples)[47],2),
        'unchanged_field_preserved':True,'reload_verified':True}))


if __name__=='__main__':main()
