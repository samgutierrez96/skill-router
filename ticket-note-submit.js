/* Exact-body internal-note approvals. These handlers never ask AI to execute. */
(function(root) {
  'use strict';
  function create({document, request, current}) {
    const output = document.querySelector('#output');
    let card = null, panel = null, approval = null, preparing = false, sending = false, revision = 0;
    const make = (tag,text) => { const node=document.createElement(tag); if(text!==undefined)node.textContent=text; return node; };
    const body = () => {
      const editor=card?.querySelector('textarea');
      return (editor && !editor.hidden ? editor.value : card?.querySelector('pre')?.textContent || '').replace(/\r\n/g,'\n');
    };
    const selected = view => {
      const now=current();
      return now.route==='zendesk' && now.ticket===view.ticket && now.renderedTicket===view.ticket && now.version===view.version;
    };
    function invalidate() {
      ++revision; approval=null;
      if(panel && !sending) {
        panel.querySelector('[data-note-review]').replaceChildren();
        panel.querySelector('[data-note-status]').textContent='Review again after editing. Nothing new has been posted.';
      }
    }
    function show(result, view) {
      if(!panel || !selected(view) || result.ticket_id!==view.ticket) return;
      const area=panel.querySelector('[data-note-review]'); area.replaceChildren();
      const status=panel.querySelector('[data-note-status]');
      const messages={ready:'Review the exact private note below. Posting is a separate explicit action.',
        confirmed:'Internal note confirmed in Zendesk. No public reply was requested.',
        stale:'Approval expired or the ticket/account changed. Review the latest state before posting.',
        checking:'The previous attempt is being checked. Do not submit another note.',
        submitting:'Submission was attempted. Verify its outcome; do not submit again.',
        unconfirmed:'The note outcome is unconfirmed. Verify only; no automatic retry will be made.'};
      status.textContent=messages[result.state] || 'Check the note’s saved receipt in Zendesk.';
      const context=result.context || {};
      const info=make('dl');
      for(const [label,value] of [
        ['Ticket',`#${result.ticket_id} · ${context.subject || 'Subject unavailable'}`],
        ['Posting as',[context.actor?.name,context.actor?.email].filter(Boolean).join(' · ')],
        ['Requester',[context.requester?.name,context.requester?.email].filter(Boolean).join(' · ') || `ID ${context.requester?.id || 'unknown'}`],
        ['Visibility','Internal note only · no public reply'],
        ['Reviewed status',`${context.ticket_status || 'Unknown'} · no status change requested`],
      ])info.append(make('dt',label),make('dd',value));
      area.append(info,make('pre',result.body));
      const link=make('a','Open this ticket in Zendesk');
      link.href=`https://opendoor.zendesk.com/agent/tickets/${result.ticket_id}`;
      link.target='_blank';link.rel='noopener noreferrer';area.append(link);
      if(result.state==='ready') {
        approval={...result,view};
        area.append(make('p','Zendesk automations may notify teammates. This posts only the text above; it does not send the customer reply or request a status change.'));
        const button=make('button','Post this internal note');button.type='button';button.dataset.noteApprove='';
        button.addEventListener('click',post);area.append(button);
      } else if(['checking','submitting','unconfirmed'].includes(result.state)) {
        approval={...result,view};
        const button=make('button','Verify note outcome');button.type='button';button.className='secondary';
        button.addEventListener('click',verify);area.append(button);
      } else {
        approval=null;
        if(result.state==='confirmed')area.append(make('p',`Verified comment ${result.comment_id} · audit ${result.audit_id}.`));
      }
    }
    async function prepare() {
      if(preparing || sending || current().busy || current().staleDraft || !card) return;
      const view=current(), text=body(), version=++revision;
      preparing=true; approval=null;
      panel.querySelector('[data-note-review]').replaceChildren();
      panel.querySelector('[data-note-status]').textContent='Checking the live ticket and signed-in agent. This step is read-only…';
      const button=panel.querySelector('[data-note-prepare]');button.disabled=true;
      try {
        const data=await request({action:'prepare_note',ticket_id:view.ticket,body:text});
        if(version!==revision || !selected(view) || current().staleDraft || body()!==text)return;
        if(data.ticket_id!==view.ticket || data.body!==text)throw Error('The returned approval did not match this ticket and text. Nothing was posted.');
        show(data,view);
      } catch(error) {
        if(version===revision && selected(view)) panel.querySelector('[data-note-status]').textContent=error.message;
      } finally {preparing=false;button.disabled=false;}
    }
    async function post() {
      if(sending || !approval || approval.state!=='ready')return;
      const approved=approval;
      if(!selected(approved.view) || current().staleDraft || body()!==approved.body || Date.now()/1000>approved.expires_at) {
        invalidate();return;
      }
      sending=true;
      for(const button of panel.querySelectorAll('button'))button.disabled=true;
      const editor=card.querySelector('textarea');if(editor)editor.disabled=true;
      panel.querySelector('[data-note-status]').textContent='Posting this approved private note once…';
      try {
        const data=await request({action:'post_note',ticket_id:approved.ticket_id,approval_id:approved.approval_id,body:approved.body});
        if(selected(approved.view))show(data,approved.view);
      } catch(error) {
        if(selected(approved.view))show({...approved,state:'unconfirmed'},approved.view);
      } finally {
        sending=false;if(editor)editor.disabled=false;
        if(panel && selected(approved.view)) for(const button of panel.querySelectorAll('button'))button.disabled=false;
      }
    }
    async function verify() {
      if(sending || !approval || !selected(approval.view))return;
      const approved=approval;
      sending=true;
      for(const button of panel.querySelectorAll('button'))button.disabled=true;
      try {
        const data=await request({action:'verify_note',ticket_id:approved.ticket_id,approval_id:approved.approval_id});
        if(selected(approved.view))show(data,approved.view);
      } catch(error) {
        if(selected(approved.view))panel.querySelector('[data-note-status]').textContent='Verification could not complete. Check this ticket in Zendesk; do not post again.';
      } finally {
        sending=false;
        if(panel && selected(approved.view))for(const button of panel.querySelectorAll('button'))button.disabled=false;
      }
    }
    async function receipts() {
      if(sending || preparing || !card)return;
      const view=current(), version=++revision;
      try {
        const data=await request({action:'note_receipts',ticket_id:view.ticket});
        if(version!==revision || !selected(view))return;
        const result=(data.actions || []).find(row=>['confirmed','checking','submitting','unconfirmed'].includes(row.state));
        if(result)show(result,view);
        else panel.querySelector('[data-note-status]').textContent='No previous submission attempt is recorded for this ticket.';
      } catch(error) {if(selected(view))panel.querySelector('[data-note-status]').textContent=error.message;}
    }
    function attach() {
      const view=current();
      const cards=output.querySelectorAll('.copy-card');
      const next=view.route==='zendesk' && view.ticket && view.renderedTicket===view.ticket
        &&cards[0]?.dataset.deliverable==='customer-reply'&&cards[1]?.dataset.deliverable==='internal-note' ? cards[1] : null;
      if(next===card && panel?.isConnected)return;
      ++revision;approval=null;card=next;panel=null;
      if(!card)return;
      panel=make('section');panel.className='private-note-panel';panel.setAttribute('aria-label','Review and submit internal note');
      const button=make('button','Review internal note');button.type='button';button.className='secondary';button.dataset.notePrepare='';
      button.addEventListener('click',prepare);
      const recover=make('button','Check saved note receipts');recover.type='button';recover.className='secondary';recover.addEventListener('click',receipts);
      const status=make('p','Customer-reply sending remains in Zendesk. This control is for the internal note only.');status.dataset.noteStatus='';status.setAttribute('role','status');
      const area=make('div');area.dataset.noteReview='';
      panel.append(button,recover,status,area);card.append(panel);
    }
    output.addEventListener('input',event=>{if(card?.contains(event.target))invalidate();});
    const observer=new MutationObserver(records=>{
      if(records.every(record=>record.target.closest?.('.private-note-panel')
          || record.addedNodes.length>0 && [...record.addedNodes].every(node=>node===panel) && record.removedNodes.length===0))return;
      const oldCard=card;attach();
      if(card===oldCard && records.some(record=>card?.contains(record.target)))invalidate();
    });
    observer.observe(output,{childList:true,subtree:true});attach();
    return {invalidate,attach};
  }
  root.TicketNoteSubmit={create};
})(typeof window==='undefined'?globalThis:window);
