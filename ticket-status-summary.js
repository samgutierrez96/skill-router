/* Presentation only. Original receipts and guarded submission controls own state. */
(function(root){
  'use strict';
  function create({output,dock,timer,loadState,current}){
    const document=output.ownerDocument;
    const navigation=document.querySelector('#draft-navigation');
    const duration=document.createElement('span');duration.dataset.draftDuration='';
    let summary=null,owner='',historyKey='';
    const sources='[data-ticket-submission-outcome],[data-ticket-current-status],'
      +'[data-ticket-merge-result],[data-ticket-draft-saved],[data-ticket-generated-draft-status],[data-local-draft-save],[data-ticket-reply-checking]';
    const text=node=>node?.textContent.trim()||'';
    const receiptText=node=>[...node.childNodes].filter(child=>!child.hasAttribute?.('data-draft-processing-time')).map(text).filter(Boolean).join(' ');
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
      if(!ready){summary?.remove();duration.remove();summary=null;owner='';historyKey='';return;}
      const tabs=navigation?.querySelector('.draft-tabs');
      const submission=candidates.find(row=>row.hasAttribute('data-ticket-submission-outcome'));
      const local=candidates.find(row=>row.hasAttribute('data-local-draft-save'));
      const status=candidates.find(row=>row.hasAttribute('data-ticket-current-status'));
      const checking=candidates.find(row=>row.hasAttribute('data-ticket-reply-checking'));
      const saved=candidates.find(row=>row.hasAttribute('data-ticket-draft-saved')||row.hasAttribute('data-ticket-generated-draft-status'));
      const merge=candidates.find(row=>row.hasAttribute('data-ticket-merge-result'));
      const followState=output.querySelector('[data-ticket-merge-result] [data-merge-followup]')?.dataset.mergeFollowupState;
      const updateLabel={pending:'Draft update not started',updating:'Updating merged drafts',preparing:'Waiting for merged drafts',saved:'Updated drafts saved',
        draft_unconfirmed:'Draft update unconfirmed',blocked:'Draft update blocked'}[followState];
      // A recorded SMS from a different incoming message is not the status
      // of this draft. Keep the send guard visible and the full receipt below.
      const priorSMS=submission?.hasAttribute('data-earlier-sms')&&!status;
      const lead=priorSMS?(local||saved):(submission||local||checking||status||saved||merge);
      const heading=lead?.querySelector('strong,h2,h3');
      let title=text(heading)||(lead?text(lead):'Drafts ready');
      if(merge&&lead===merge)title='Merge verified';
      if(updateLabel&&!submission&&!local&&!status&&!checking)title=updateLabel;
      let detail=lead&&heading?[...lead.querySelectorAll('p:not([data-draft-processing-time])')].map(text).filter(Boolean).join(' '):'';
      if(status&&status!==lead)title=text(status.querySelector('h2'))+' · '+title;
      if(priorSMS)detail+=(detail?' ':'')+'Verify the earlier SMS before sending. Its handoff is unconfirmed.';
      // A local-save failure is independent of delivery. Neither can disappear
      // behind history merely because the other has higher visual priority.
      if(local&&local!==lead)detail+=(detail?' ':'')+text(local.querySelector('strong'))+'. '+text(local.querySelector('p'));
      const history=candidates.filter(row=>row!==lead&&row!==local&&row!==status).map(row=>
        (row===saved&&submission?'Current draft: ':'')+receiptText(row));
      if(merge&&lead===merge)history.push(text(merge));
      // A revised draft owns its duration, including an explicit unavailable
      // result. Only first drafts use the shared request timer.
      const previous=Boolean(output.querySelector('.copy-card [data-previous-draft]'));
      if(previous&&!submission&&!local&&!checking&&!status&&!updateLabel){
        title='Previous draft · Revision not saved';
        detail='';
      }
      const timing=updateLabel||previous?'':text(saved?.querySelector('[data-draft-processing-time]'))||(!timer.hidden?text(timer):'');
      const seconds=timing.match(/^Processing time: (\d+(?:\.\d+)?s)$/)?.[1];
      const timeLabel=seconds||(timing.startsWith('Processing time unavailable')?'Time unavailable':timing);
      if(duration.textContent!==timeLabel)duration.textContent=timeLabel;
      if(duration.title!==timing)duration.title=timing;
      if(duration.hidden!==!timeLabel)duration.hidden=!timeLabel;
      if(status)history.push(text(status.querySelector('p')));
      if(ready&&view.loading&&!view.loadError&&text(loadState.querySelector('p')))history.push('Background refresh: '+text(loadState.querySelector('p')));
      if(foldFollowup)history.push(text(followup.querySelector('p')));
      const nextOwner=String(view.ticket)+'/'+String(view.version);
      if(!summary?.isConnected){
        summary=document.createElement('section');summary.className='ticket-status-summary';summary.dataset.ticketStatusSummary='';
        summary.setAttribute('aria-label','Current ticket outcome');
        const live=document.createElement('div');live.setAttribute('role','status');live.setAttribute('aria-live','polite');
        live.append(document.createElement('strong'),document.createElement('p'));
        const details=document.createElement('details'),label=document.createElement('summary');
        details.dataset.ticketStatusDetails='';label.textContent='History';details.append(label,document.createElement('div'));
        details.addEventListener('keydown',event=>{if(event.key==='Escape'&&details.open){event.preventDefault();event.stopPropagation();details.open=false;label.focus({preventScroll:true});}});
        summary.append(live,details);historyKey='';
      }
      if(owner!==nextOwner){summary.querySelector('details').open=false;owner=nextOwner;}
      const titleNode=summary.querySelector('strong'),detailNode=summary.querySelector('[role="status"] > p');
      // Keep submission guards and save errors in the reader. Routine outcomes
      // share the tab row, outside the keyboard-controlled tablist.
      const inline=tabs&&!submission&&!status&&!local&&!checking&&!detail&&!/unconfirmed/i.test(title);
      const shortTitle=inline&&saved===lead ? title.replace(/^.+ updated · Saved locally · Not posted$/,'Saved locally')
        .replace(/^Drafts ready · Not sent or posted$/,'Drafts ready') : title;
      if(titleNode.textContent!==shortTitle)titleNode.textContent=shortTitle;
      if(titleNode.title!==title){
        titleNode.title=title;
        titleNode.parentElement.setAttribute('aria-label',title);
      }
      if(detailNode.textContent!==detail)detailNode.textContent=detail;
      if(detailNode.hidden!==!detail)detailNode.hidden=!detail;
      const details=summary.querySelector('details'),nextHistory=JSON.stringify(history);
      if(nextHistory!==historyKey){
        const body=details.querySelector('div');body.replaceChildren(...history.map(value=>{const p=document.createElement('p');p.textContent=value;return p;}));
        historyKey=nextHistory;
      }
      if(!history.length&&details.open)details.open=false;
      if(details.hidden!==!history.length)details.hidden=!history.length;
      if(inline){
        if(tabs.nextElementSibling!==summary)tabs.after(summary);
        if(duration.parentElement!==summary)details.before(duration);
      }else{
        if(tabs){if(tabs.nextElementSibling!==duration)tabs.after(duration);}
        else if(duration.parentElement!==summary)details.before(duration);
        if(output.firstElementChild!==summary)output.prepend(summary);
      }
    }
    const observer=new MutationObserver(sync);
    const options={childList:true,subtree:true,characterData:true,attributes:true,
      attributeFilter:['hidden','class','data-draft-pair','data-stale-ticket-draft','data-ticket-complete','data-merge-followup-state','data-earlier-sms']};
    observer.observe(output,options);observer.observe(dock,options);observer.observe(timer,options);observer.observe(loadState,options);
    if(navigation)observer.observe(navigation,{childList:true});
    sync();return {sync,disconnect:()=>observer.disconnect()};
  }
  root.TicketStatusSummary={create};
})(window);
