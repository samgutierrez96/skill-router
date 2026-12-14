#!/usr/bin/env python3
"""Compare serial and overlapping read preparation, never a live send.

The same real context/catalog validators and shared Budget run against delayed
synthetic HTTP responses. This measures the changed read phase, not end-to-end
SMS latency, provider delivery, AI quality or a promised production saving.
"""
import argparse
import statistics
import tempfile
import time

from submission_read_fixture import ReadFixture
from zendesk_submit import submission_plan


def measure(channel,delay,iterations):
    samples={True:[],False:[]};reference=None;expected_reads=None
    for iteration in range(iterations):
        # Alternate ordering; each sample gets a fresh catalog and shared pacer.
        for serial in ((True,False) if iteration%2==0 else (False,True)):
            with tempfile.TemporaryDirectory(prefix='submission-read-benchmark-') as folder:
                fixture=ReadFixture(folder,channel=channel,delay=delay,paced=True)
                with fixture.activate(serial=serial):
                    started=time.perf_counter()
                    context=fixture.client().context('5123456',force_schema=True)
                    elapsed=time.perf_counter()-started
                selection={'mode':'email_reply' if channel=='email' else 'sms_reply',
                    **({'sms_provider':'opendoor_webhook'} if channel=='sms' else {}),
                    'body':'Synthetic approved message.','status':'solved','custom_status_id':700,
                    'fields':{'101':'general','102':'resolved'}}
                output=(context,submission_plan(context,selection))
                if reference is None:reference=output;expected_reads=sorted(fixture.calls)
                assert output==reference,'Context/plan quality changed'
                assert sorted(fixture.calls)==expected_reads,'Successful read coverage changed'
                assert fixture.active==0,'A worker escaped the operation'
                samples[serial].append(elapsed)
    before=statistics.median(samples[True]);after=statistics.median(samples[False])
    return {'channel':channel,'serial':before,'parallel':after,'saving':100*(before-after)/before,
        'reads':len(expected_reads),'same_evidence':True}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--iterations',type=int,default=3)
    parser.add_argument('--delay-ms',type=float,default=350)
    args=parser.parse_args()
    if not 1<=args.iterations<=10 or not 0<=args.delay_ms<=1000:parser.error('Use 1-10 iterations and 0-1000 ms delay.')
    print(f'Synthetic fixed HTTP delay: {args.delay_ms:g} ms. Actual unchanged shared pacing enabled.',flush=True)
    for channel in ('email','sms'):
        row=measure(channel,args.delay_ms/1000,args.iterations)
        print(f"{channel}: {row['serial']:.3f}s serial / {row['parallel']:.3f}s overlapping median "
            f"({row['saving']:.1f}% read-phase reduction); {row['reads']} identical GETs, context and plan match.",flush=True)
    print('Read preparation only. Zero network/provider calls or remote writes. No live speed claim.')


if __name__=='__main__':main()
