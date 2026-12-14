/* Presentation only. Original receipts and guarded submission controls own state. */
(function(root){
  'use strict';
  function create({output,dock,timer,loadState,current}){
    const document=output.ownerDocument;
    let summary=null,owner='',historyKey='';
    const sources='[data-ticket-submission-outcome],[data-ticket-current-status],'
      +'[data-ticket-merge-result],[data-ticket-draft-saved],[data-ticket-generated-draft-status],[data-local-draft-save],[data-ticket-reply-checking]';
    const text=node=>node?.textContent.trim()||'';
    const receiptText=node=>[...node.childNodes].map(text).filter(Boolean).join(' ');
    const mark=(node,value)=>{
      if(value){if(!node.hasAttribute('data-compact-ticket-status'))node.setAttribute('data-compact-ticket-status','');}
      else if(node?.hasAttribute('data-compact-ticket-status'))node.removeAttribute('data-compact-ticket-status');
    };
    function sync(){
      const view=current(),rows=[...output.querySelectorAll(sources)];
      const ready=Boolean(view.ticket&&view.ticket===view.renderedTicket&&view.route==='zendesk'
        &&output.dataset.draftPair==='true'&&output.dataset.staleTicketDraft!=='true'
        &&output.dataset.ticketComplete!=='true'&&output.classList.contains('visible')
        &&output.querySelector('.copy-card'));
      const recovery=dock.querySelector('[data-ticket-verify]');
      const followup=output.querySelector('[data-destination-merge-followup]');
      // Only fold the redundant destination handoff when its existing guarded
      // verification action is available. Decisions and unknown blockers stay out.
      const foldFollowup=ready&&followup?.dataset.mergeFollowupState==='submission_unconfirmed'
        &&Boolean(recovery&&!recovery.hidden);
      const candidates=rows.filter(row=>!row.querySelector('button,a,input,select,textarea'));
      for(const row of rows)mark(row,ready&&candidates.includes(row));
      mark(followup,foldFollowup);
      mark(timer,ready&&!timer.hidden);
      mark(loadState,ready&&view.loading&&!view.loadError);
      if(!ready){summary?.remove();summary=null;owner='';historyKey='';return;}
      const submission=candidates.find(row=>row.hasAttribute('data-ticket-submission-outcome'));
      const local=candidates.find(row=>row.hasAttribute('data-local-draft-save'));
      const status=candidates.find(row=>row.hasAttribute('data-ticket-current-status'));
      const checking=candidates.find(row=>row.hasAttribute('data-ticket-reply-checking'));
      const saved=candidates.find(row=>row.hasAttribute('data-ticket-draft-saved')||row.hasAttribute('data-ticket-generated-draft-status'));
      const merge=candidates.find(row=>row.hasAttribute('data-ticket-merge-result'));
      const lead=submission||local||checking||status||saved||merge;
      const heading=lead?.querySelector('strong,h2,h3');
      let title=text(heading)||(lead?text(lead):'Drafts ready');
      if(merge&&lead===merge)title='Merge verified';
      let detail=lead&&heading?[...lead.querySelectorAll('p:not([data-draft-processing-time])')].map(text).filter(Boolean).join(' '):'';
      if(status&&status!==lead)title=text(status.querySelector('h2'))+' · '+title;
      // A local-save failure is independent of delivery. Neither can disappear
      // behind history merely because the other has higher visual priority.
      if(local&&local!==lead)detail+=(detail?' ':'')+text(local.querySelector('strong'))+'. '+text(local.querySelector('p'));
      const history=candidates.filter(row=>row!==lead&&row!==local&&row!==status).map(row=>
        (row===saved&&submission?'Current draft: ':'')+receiptText(row));
      if(merge&&lead===merge)history.push(text(merge));
      if(saved&&lead===saved){const timing=lead.querySelector('[data-draft-processing-time]');if(timing)history.push(text(timing));}
      if(status)history.push(text(status.querySelector('p')));
      if(!timer.hidden&&!saved?.querySelector('[data-draft-processing-time]')&&text(timer))history.push(text(timer));
      if(ready&&view.loading&&!view.loadError&&text(loadState.querySelector('p')))history.push('Background refresh: '+text(loadState.querySelector('p')));
      if(foldFollowup)history.push(text(followup.querySelector('p')));
      const nextOwner=String(view.ticket)+'/'+String(view.version);
      if(!summary?.isConnected){
        summary=document.createElement('section');summary.className='ticket-status-summary';summary.dataset.ticketStatusSummary='';
        summary.setAttribute('aria-label','Current ticket outcome');
        const live=document.createElement('div');live.setAttribute('role','status');live.setAttribute('aria-live','polite');
        live.append(document.createElement('strong'),document.createElement('p'));
        const details=document.createElement('details'),label=document.createElement('summary');
        details.dataset.ticketStatusDetails='';label.textContent='History & timing';details.append(label,document.createElement('div'));
        details.addEventListener('keydown',event=>{if(event.key==='Escape'&&details.open){event.preventDefault();event.stopPropagation();details.open=false;label.focus({preventScroll:true});}});
        summary.append(live,details);historyKey='';
      }
      if(owner!==nextOwner){summary.querySelector('details').open=false;owner=nextOwner;}
      const titleNode=summary.querySelector('strong'),detailNode=summary.querySelector('[role="status"] > p');
      if(titleNode.textContent!==title)titleNode.textContent=title;
      if(detailNode.textContent!==detail)detailNode.textContent=detail;
      if(detailNode.hidden!==!detail)detailNode.hidden=!detail;
      const details=summary.querySelector('details'),nextHistory=JSON.stringify(history);
      if(nextHistory!==historyKey){
        const body=details.querySelector('div');body.replaceChildren(...history.map(value=>{const p=document.createElement('p');p.textContent=value;return p;}));
        historyKey=nextHistory;
      }
      if(details.hidden!==!history.length)details.hidden=!history.length;
      if(output.firstElementChild!==summary)output.prepend(summary);
    }
    const observer=new MutationObserver(sync);
    const options={childList:true,subtree:true,characterData:true,attributes:true,
      attributeFilter:['hidden','class','data-draft-pair','data-stale-ticket-draft','data-ticket-complete','data-merge-followup-state']};
    observer.observe(output,options);observer.observe(dock,options);observer.observe(timer,options);observer.observe(loadState,options);
    sync();return {sync,disconnect:()=>observer.disconnect()};
  }
  root.TicketStatusSummary={create};
})(window);
