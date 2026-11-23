"""Synthetic local reuse latency; connector/network/model time is not measured."""
import json
from pathlib import Path
import statistics
import tempfile
import time

from ticket_chats import TicketChats, reply_check_query
from zendesk_review import read_ticket


def main():
    def read(name, args):
        if name == 'get_ticket':
            return {'id':5123456,'status':'open','requester_id':42,'via':{'channel':'email'}}
        if name == 'get_ticket_comments':
            return {'ticket_id':5123456,'comments':[{'id':101,'author_id':42,
                'body':'Synthetic support question.','public':True}]}
        raise AssertionError('Only synthetic reads are allowed')
    samples = []
    with tempfile.TemporaryDirectory(prefix='router-reuse-benchmark-') as folder:
        store = TicketChats(Path(folder)/'tickets.json')
        def check(request, runner):
            snapshot = read_ticket('5123456',read)['ticket']
            return store.execute('5123456',reply_check_query('5123456'),runner,
                request_id=request,reply_check=True,instruction_mode='synthetic',source_revision='rev-a',
                metadata={'review_incoming_id':101},review_snapshot=snapshot)
        check('seed',lambda *_:{'status':'finished','reply_check_draft':True,
            'result':'```\nSynthetic reply.\n```\n\n```\nSynthetic note.\n```'})
        original = store.open('5123456')['draft_binding']
        def no_model(*_):
            raise AssertionError('A fresh unchanged draft must not start the model')
        for index in range(100):
            started = time.perf_counter()
            result = check(f'check-{index}',no_model)
            samples.append((time.perf_counter()-started)*1000)
            assert result['draft_reused'] and result['model_calls'] == 0
            assert result['ticket_chat']['draft_binding'] == original
        assert TicketChats(store.path).open('5123456')['draft_binding'] == original
    print(json.dumps({'scope':'synthetic local reads and durable reuse only; not end-to-end latency',
        'samples':len(samples),'model_calls':0,'external_reads':0,
        'median_ms':round(statistics.median(samples),2),'p95_ms':round(sorted(samples)[94],2),
        'unchanged_draft_preserved':True,'reload_verified':True}))


if __name__ == '__main__':main()
