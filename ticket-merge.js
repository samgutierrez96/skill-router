/* Exact-ID merge review. Rendering/opening is inert; confirmation is explicit. */
(function (root) {
  'use strict';
  function node(tag, text, className) {
    const value=document.createElement(tag); if(text)value.textContent=text;
    if(className)value.className=className; return value;
  }
  const savedFlows=new Map();
  const lostDraftResponses=new Set();
  const acceptedStates=['submitting','pending','unconfirmed','completed','reopening','reopen_unconfirmed'];
  function remember(data){
    if(!data?.approval_id||!data.follow_up||!data.selection)return;
    const previous=savedFlows.get(data.approval_id),source=data.selection.source_ticket_id;
    if(previous&&Number(previous.revision||0)>Number(data.revision||0))return;
    // Late reads cannot resurrect a cancelled preview or downgrade a verified merge.
    if(previous?.state==='completed'&&data.state!=='completed')return;
    if(previous?.source_reopen_result?.status==='source_open'&&['reopening','reopen_unconfirmed'].includes(data.state))return;
    if(data.state==='ready'&&previous&&['dismissed','stale','not_applied'].includes(previous.state))return;
    const siblings=[...savedFlows.values()].filter(row=>row.approval_id!==data.approval_id
      &&row.selection.source_ticket_id===source);
    if(data.state==='ready'&&siblings.some(row=>acceptedStates.includes(row.state)
        ||row.state==='ready'&&row.expires_at>data.expires_at)){
      data={...data,state:'dismissed',follow_up:{...data.follow_up,state:'cancelled'}};
    }
    // The server supersedes all unsubmitted previews for this source when it
    // returns a new approval. Reconcile their local holds too, not just the card.
    // Never retire an accepted/uncertain operation or a different merge source.
    if(data.state==='ready'||acceptedStates.includes(data.state))for(const row of siblings){
      if(row.state==='ready'&&(data.state!=='ready'||data.expires_at>=row.expires_at))
        savedFlows.set(row.approval_id,{...row,state:'dismissed',follow_up:{...row.follow_up,state:'cancelled'}});
    }
    savedFlows.set(data.approval_id,data);
    if(data.state==='completed'&&!data.needs_draft_pair)lostDraftResponses.delete(data.approval_id);
  }
  function completedFor(number,source,target){
    return [...savedFlows.values()].reverse().find(data=>data.state==='completed'
      && [data.selection.source_ticket_id,data.selection.target_ticket_id].includes(String(number))
      && data.selection.source_ticket_id===String(source)&&data.selection.target_ticket_id===String(target));
  }
  function completedReviewFor(number,review){
    if(['related','blocked'].includes(review.kind))return review.tickets.length ? [...savedFlows.values()].reverse().find(data=>data.state==='completed'
      && [data.selection.source_ticket_id,data.selection.target_ticket_id].includes(String(number))
      && review.tickets.every(ticket=>[data.selection.source_ticket_id,data.selection.target_ticket_id].includes(String(ticket.id)))) : undefined;
    const plain=review.recommendation.replace(/https:\/\/opendoor\.zendesk\.com\/agent\/tickets\/(\d+)/g,'#$1')
      .replace(/\[([^\]]+)\]\(#[^)]+\)/g,'$1');
    const pairs=[...plain.matchAll(/#?(\d{4,})\s*(?:→|\binto\b|\bto\b)\s*#?(\d{4,})\b/gi)];
    return pairs.length>0 && pairs.every(pair=>completedFor(number,pair[1],pair[2]))
      ? completedFor(number,pairs[0][1],pairs[0][2]) : undefined;
  }
  function reviewCompleted(number,review){return Boolean(completedReviewFor(number,review));}
  function verified(data){
    const result=data?.result,selection=data?.selection;
    return data?.state==='completed'&&selection&&result?.private_reciprocal_notes_verified===true
      &&result.source_status==='closed'&&String(result.source_ticket_id)===selection.source_ticket_id
      &&String(result.target_ticket_id)===selection.target_ticket_id;
  }
  function receipts(){return [...savedFlows.values()].filter(verified);}
  function currentFor(number){return receipts().reverse().find(data=>
    [data.selection.source_ticket_id,data.selection.target_ticket_id].includes(String(number)));}
  function pendingFor(number){const data=currentFor(number);return data?.follow_up
    &&!['done','done_no_response','cancelled'].includes(data.follow_up.state)?data:null;}
  function gateFor(number,display){
    let known=false;
    for(const data of savedFlows.values()){
      const selection=data.selection,follow=data.follow_up;
      if(![selection.source_ticket_id,selection.target_ticket_id].includes(String(number)))continue;
      known=true;
      if(['dismissed','blocked','stale','not_applied'].includes(data.state))continue;
      if(data.state==='ready'&&Date.now()/1000>data.expires_at)continue;
      if(data.state==='completed'&&String(number)===selection.source_ticket_id)
        return {message:'This source was merged. Continue on #'+selection.target_ticket_id+'.'};
      if(data.state==='completed'){
        if(pairs.has(data.approval_id))
          return {progressId:data.approval_id,message:'Review paused until the updated reply and internal note are on screen.'};
        if(lostDraftResponses.has(data.approval_id))
          return {message:'Draft update unconfirmed. Use Check draft result in the merge notice before reviewing.'};
        if(display?.approvalId===data.approval_id&&display.pending&&data.needs_draft_pair)
          return {message:'The post-merge drafts haven’t started. Use Update drafts in the merge notice before reviewing.'};
        if(follow.state==='preparing')return {message:'Merge verified. Waiting for the updated drafts. Check draft result in the merge notice.'};
        if(['draft_unconfirmed','submission_unconfirmed','blocked'].includes(follow.state)&&!data.needs_draft_pair)
          return {message:follow.message||'Check the merge result before reviewing a submission.'};
        if(display?.approvalId===data.approval_id&&display.waiting)
          return {message:'Updated drafts saved. Review is paused because the previous draft is still displayed. Open the updated drafts in the merge notice.'};
      }
      if(data.state==='completed'&&['decision','ready','done_no_response','done'].includes(follow.state))continue;
      return {message:'Finish the merge and its follow-up choice before reviewing a submission. Continue on #'+selection.target_ticket_id+'.'};
    }
    return known?null:undefined;
  }
  async function send(base,payload){
    const response=await fetch((base || '')+'/api/zendesk-merge',{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    if(response.status===404)throw Error('This control is saved locally, but the running server needs the update activated. Nothing was submitted. Restart Skill Router when idle.');
    const data=await response.json();
    if(!response.ok||data.status!=='finished'){
      const error=Error(data.message || 'The request was not confirmed. Check result before another action.');
      error.errorKind=data.error_kind;throw error;
    }
    if(payload.approval_id&&(data.approval_id!==payload.approval_id||data.selection?.ticket_id!==payload.ticket_id))
      throw Error('The result did not match the original merge approval. Nothing further was submitted.');
    const previous=payload.approval_id&&savedFlows.get(payload.approval_id);
    if(previous&&!Object.keys(previous.selection).every(key=>data.selection?.[key]===previous.selection[key]))
      throw Error('The result did not match the approved ticket direction. Do not submit again.');
    if(data.state==='completed'){
      const result=data.result,selection=data.selection;
      if(!selection||String(result?.source_ticket_id)!==selection.source_ticket_id
          ||String(result?.target_ticket_id)!==selection.target_ticket_id||result.source_status!=='closed'
          ||result.private_reciprocal_notes_verified!==true)
        throw Error('The merge receipt is incomplete. Completion is still unconfirmed; do not submit again.');
    }
    remember(data);return data;
  }
  const drafting=new Set();
  const pairs=new Map();
  function draftUpdateStatus(data){
    if(pairs.has(data.approval_id))return 'Updating drafts';
    if(lostDraftResponses.has(data.approval_id)||['preparing','draft_unconfirmed'].includes(data.follow_up?.state))
      return 'Check draft result';
    return data.needs_draft_pair?'Drafts not started':'';
  }
  // Elapsed time measures this request, never the duration of the previous draft.
  // Use a local clock only. A timer tick must not start another request.
  function progress(host,id){
    const pair=pairs.get(id);
    if(!pair||host.querySelector('[data-merge-clock]')?.dataset.mergeClock===id)return;
    const label=node('strong','Merge verified. Updating reply and internal note');
    const clock=node('span');clock.dataset.mergeClock=id;clock.setAttribute('aria-hidden','true');
    const meter=node('progress');meter.setAttribute('aria-label','Updating merged drafts');
    const line=node('span',null,'merge-draft-progress');
    line.append(label,clock,meter);host.replaceChildren(line);
    const tick=()=>{
      const seconds=Math.floor((Date.now()-pair.started)/1000);
      clock.textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
    };
    tick();
    const timer=root.setInterval(()=>{
      if(!clock.isConnected||pairs.get(id)!==pair){root.clearInterval(timer);return;}
      tick();
    },1000);
  }
  async function draftPair(data,options){
    const {approval_id:id,selection:s,follow_up:stage}=data;
    const owner=options.getCurrentTicket(),version=options.getViewVersion();
    const selected=()=>owner===options.getCurrentTicket()&&version===options.getViewVersion()
      &&currentFor(owner)?.approval_id===id;
    if(!verified(data)||!selected()||!stage||!options.canContinue())return;
    try{
      if(stage.state==='ready'){
        if(owner!==s.target_ticket_id&&stage.request_id)await options.onDraftReady(data);
        return;
      }
      if(!pairs.has(id)){
        if(lostDraftResponses.has(id)||!data.needs_draft_pair||!Number.isSafeInteger(data.revision))return;
        // Server claims the exact receipt revision once, even across tabs.
        const request=send(options.apiBase,{action:'draft_pair',ticket_id:s.ticket_id,approval_id:id,
          source_ticket_id:s.source_ticket_id,target_ticket_id:s.target_ticket_id,revision:data.revision});
        pairs.set(id,{started:Date.now(),request:request.catch(error=>{
          if(savedFlows.get(id)?.needs_draft_pair)lostDraftResponses.add(id);
          throw error;
        }).finally(()=>pairs.delete(id))});
      }
      options.onChange(data);
      const next=await pairs.get(id).request;
      if(!selected()||currentFor(owner)?.revision!==next.revision)return;
      options.onState(next);
      if(next.follow_up?.state==='ready'&&options.canContinue(next))await options.onDraftReady(next);
    }catch(error){if(selected())options.onError(error.message);}
  }
  async function prepareDestination(data,options,kind){
    if(!verified(data)||drafting.has(data.approval_id))return;
    const owner=options.getCurrentTicket?.()||data.selection.ticket_id;
    const version=options.getViewVersion?.();
    const current=()=>String(options.getCurrentTicket?.()||owner)===owner
      &&options.getViewVersion?.()===version&&currentFor(owner)?.approval_id===data.approval_id;
    if(!current())return;
    drafting.add(data.approval_id);
    try{
      options.onChange?.(data);
      const next=await send(options.apiBase,{action:'followup',ticket_id:data.selection.ticket_id,
        approval_id:data.approval_id,kind});
      if(!current()||currentFor(owner)?.revision!==next.revision)return;
      drafting.delete(data.approval_id);
      options.onState?.(next);options.onChange?.(next);
      if(next.follow_up?.state==='ready'&&current())
        await options.onDraftReady?.(next,next.follow_up.no_reply_recommended?'internal_note':kind);
    }catch(error){
      if(current())options.onError?.(error.message);
    }finally{drafting.delete(data.approval_id);}
  }
  function followup(host,data,options){
    if(!data?.follow_up||data.state!=='completed')return;
    host.replaceChildren();host.dataset.mergeFollowup='true';
    const current=String(options.getCurrentTicket?.() || options.ticketId || data.selection.ticket_id);
    const selected=()=>host.isConnected&&String(options.getCurrentTicket?.() || options.ticketId || current)===current;
    const stage=data.follow_up;
    host.dataset.mergeFollowupState=stage.state;
    const target=data.selection.target_ticket_id,solved=data.result?.target_status==='solved';
    const noteOnly=stage.private_only||stage.no_reply_recommended||solved&&stage.state!=='ready';
    const oldBlock=solved&&stage.state==='blocked'&&stage.message?.includes('before preparing a fresh reply or internal note');
    if(pairs.has(data.approval_id)){
      host.dataset.mergeFollowupState='updating';
      progress(host,data.approval_id);
      host.append(node('p','Review is paused until the new drafts are displayed. Nothing is being sent.'));return;
    }
    if(options.automatic&&stage.state==='blocked'&&!data.needs_draft_pair){
      host.append(node('p',stage.message||'Destination drafting is blocked. Check ticket access and current work.'));return;
    }
    const lost=lostDraftResponses.has(data.approval_id);
    if(options.automatic&&data.needs_draft_pair&&!lost){
      host.dataset.mergeFollowupState='pending';
      const reason=node('p'),start=node('button','Update drafts','secondary');
      start.type='button';start.dataset.mergeStart='true';
      const version=options.getViewVersion?.();
      start.refreshBlocker=()=>{
        const latest=currentFor(current);
        const stale=!Number.isSafeInteger(data.revision)||latest?.approval_id!==data.approval_id||latest?.revision!==data.revision
          ||!latest?.needs_draft_pair||options.getViewVersion?.()!==version;
        const blocker=options.draftBlocker?.();
        const message=stale?'This merge changed. Reopen the continuing ticket to see its latest status.'
          :blocker?'Draft update hasn’t started. '+blocker
          :'Update the reply and internal note on #'+target+' using both conversations. Nothing will be sent.';
        if(reason.textContent!==message)reason.textContent=message;
        start.disabled=stale||Boolean(blocker)||!options.startDrafts;
      };
      start.addEventListener('click',()=>{
        if(!selected())return;
        start.refreshBlocker();
        if(!start.disabled)options.startDrafts(data);
      });
      host.append(reason,start);start.refreshBlocker();return;
    }
    if(options.automatic&&stage.state==='ready'){
      if(current!==target)host.append(node('p','Updated drafts saved on #'+target+'. Open the continuing conversation to review them.'));
      else if(options.display?.waiting){
        host.dataset.mergeFollowupState='saved';
        host.append(node('p','Updated drafts saved. The previous draft is still displayed. Finish any edits before switching.'));
        const open=node('button','Open updated drafts');open.type='button';open.className='secondary';
        open.addEventListener('click',()=>{if(selected())options.openSaved?.(data);});
        host.append(open);
      }
      else if(stage.private_only&&stage.message&&(stage.kind==='customer_reply'
          ||stage.assigned_note&&stage.request_id===options.draftRequestId))host.append(node('p',stage.message));
      else if(stage.request_id&&options.draftRequestId===stage.request_id)
        host.append(node('p',stage.private_only?'Updated private note ready for review.':'Updated drafts ready for review.'));
      return;
    }
    if(drafting.has(data.approval_id)){
      host.append(node('p','Preparing '+(solved?'a private note':'drafts')+' on #'+target+'. Nothing has been submitted.'));return;
    }
    if(lost)host.dataset.mergeFollowupState='draft_unconfirmed';
    const summary=lost?'Draft update unconfirmed. Check the saved result without repeating the merge.'
      :solved&&(stage.state==='decision'||oldBlock||stage.state==='done_no_response')
      ?'Ticket #'+target+' stays Solved. '+(stage.source_no_reply?'No customer reply recommended. ':'')+'You can add a private note without reopening.'
      :stage.message||'Prepare a reply or internal note here. Nothing has been sent.';
    host.append(node('p',summary));
    let busy=false;
    const buttons=node('div',null,'ticket-merge-followup-actions');host.append(buttons);
    const status=node('p');status.setAttribute('role','status');host.append(status);
    async function choose(action,kind){
      if(busy||!selected())return;busy=true;for(const button of buttons.querySelectorAll('button'))button.disabled=true;
      if(action==='followup'&&kind!=='no_response'&&options.onError){
        await prepareDestination(data,options,kind);return;
      }
      status.textContent=kind==='no_response'?'Saving the no-response choice locally…':'Refreshing the destination draft only. Nothing is being sent or posted…';
      try{
        const result=await send(options.apiBase,{action,ticket_id:data.selection.ticket_id,approval_id:data.approval_id,...(kind?{kind}:{})});
        if(!selected()||currentFor(current)?.approval_id!==data.approval_id||savedFlows.get(data.approval_id)?.revision!==result.revision)return;
        if(action==='followup_status')lostDraftResponses.delete(data.approval_id);
        options.onState?.(result);
        const ready=result.follow_up?.state==='ready';
        const effectiveKind=kind || result.follow_up?.kind;
        if(ready&&effectiveKind!=='no_response')
          await options.onDraftReady?.(result,options.automatic&&result.follow_up.automatic_pair?null:effectiveKind);
        if(host.isConnected){if(options.onChange)options.onChange(result);else followup(host,result,options);}
      }catch(error){if(host.isConnected)status.textContent=error.message;}
      finally{busy=false;if(host.isConnected)for(const button of buttons.querySelectorAll('button'))button.disabled=false;}
    }
    function button(text,kind,action='followup'){
      const control=node('button',text);control.type='button';control.dataset.mergeFollowupChoice=kind || 'status';
      control.addEventListener('click',()=>choose(action,kind));buttons.append(control);
    }
    if(lost||['preparing','draft_unconfirmed'].includes(stage.state)){
      button('Check draft result',null,'followup_status');return;
    }
    if(stage.state==='submission_unconfirmed'){
      host.append(node('p','A destination submission needs verification. Do not send it again.'));
      const control=node('button','Open destination to verify submission');control.type='button';
      control.addEventListener('click',()=>{if(selected())options.onDraftReady?.(data,stage.kind);});buttons.append(control);return;
    }
    if(stage.state==='done'||stage.state==='done_no_response'&&!solved)return;
    if(stage.state==='ready'&&current===target&&stage.request_id&&options.draftRequestId===stage.request_id){
      if(!stage.submission_id)button('No further response needed','no_response');
      return;
    }
    if(stage.no_reply_recommended)host.append(node('p','The refreshed draft recommends no customer reply. You can stop without sending.'));
    if(!noteOnly)button(stage.state==='ready'?'Open prepared reply & solve':'Review reply & solve','customer_reply');
    button(stage.state==='ready'?'Open prepared internal note':solved?'Prepare internal note on #'+target:'Review internal note','internal_note');
    if(stage.state!=='done_no_response')button('No further response needed','no_response');
  }
  function mount(card, options) {
    const entry=node('button',options.entryLabel || 'Merge tickets…','ticket-merge-open'); entry.type='button';
    entry.dataset.mergeOpen='true';
    const header=options.reviewCandidates&&card.querySelector('.merge-header');
    if(header)header.append(entry);else card.insertBefore(entry,card.querySelector('[data-ticket-merge-guide]'));
    const outcome=node('div','','ticket-merge-outcome'); outcome.setAttribute('role','status');
    card.insertBefore(outcome,card.querySelector('[data-ticket-merge-guide]'));
    entry.addEventListener('click',()=>open(card,options,outcome));
  }
  function open(card,options,outcome) {
    document.querySelector('#ticket-merge-dialog')?.remove();
    const owner=String(options.ticketId || '');
    const dialog=node('dialog',null,'ticket-merge-dialog'); dialog.id='ticket-merge-dialog';
    dialog.setAttribute('aria-label','Merge Zendesk tickets');
    const form=node('form'); form.noValidate=true; dialog.append(form);
    const candidateIds=[...new Set([owner,...(options.reviewCandidates||[]),options.source,options.target]
      .map(id=>String(id||'')).filter(id=>/^\d{5,15}$/.test(id)))];
    const directedSource=String(options.source||''),directedTarget=String(options.target||'');
    const hasDirection=/^\d{5,15}$/.test(directedSource)&&/^\d{5,15}$/.test(directedTarget)
      &&directedSource!==directedTarget&&[directedSource,directedTarget].includes(owner);
    // Carry the owning workflow's direction from the card, not creation dates
    // or the currently open ticket. Ticket age does not identify the last reply.
    const defaultTarget=hasDirection?directedTarget:owner;
    const defaultSource=hasDirection?directedSource:candidateIds.length===2?candidateIds.find(id=>id!==owner):'';
    const title=node('h2','Merge Zendesk tickets'),intro=node('p',
      'Choose which ticket closes and which conversation continues. Review both before confirming.');
    form.append(title,intro);
    const fields=node('div',null,'ticket-merge-fields'); form.append(fields);
    function field(label,value,kind='input') {
      const choices=kind==='input'&&candidateIds.length>1?candidateIds:null;
      const wrap=node('label',label), input=node(choices?'select':kind);
      if(choices){
        const placeholder=node('option','Choose a ticket');placeholder.value='';input.append(placeholder);
        for(const id of choices){const option=node('option','#'+id+(id===owner?' · Current ticket':''));option.value=id;input.append(option);}
        const other=node('option','Enter another ticket number…');other.value='manual';input.append(other);
      }
      input.value=value || '';
      if(kind==='input'){input.inputMode='numeric';input.autocomplete='off';input.maxLength=16;}
      else {input.rows=3;input.maxLength=8000;}
      wrap.append(input); fields.append(wrap);
      if(choices){
        const manual=node('input');manual.inputMode='numeric';manual.autocomplete='off';manual.maxLength=16;
        manual.hidden=true;manual.placeholder='Exact ticket number';manual.setAttribute('aria-label',label+' · other ticket number');
        wrap.append(manual);input.manualEntry=manual;
        input.addEventListener('change',()=>{manual.hidden=input.value!=='manual';if(!manual.hidden)manual.focus();});
      }
      return input;
    }
    const source=field('Ticket to merge and close',defaultSource);
    const target=field('Keep ticket · continue here',defaultTarget);
    const reason=field('Private merge note',options.reason || 'Consolidating this customer conversation. Continue any remaining follow-up on the destination ticket.', 'textarea');
    source.dataset.mergeSource='true';target.dataset.mergeTarget='true';reason.dataset.mergeReason='true';
    if(source.manualEntry)source.manualEntry.dataset.mergeSourceCustom='true';
    if(target.manualEntry)target.manualEntry.dataset.mergeTargetCustom='true';
    const valueOf=input=>(input.value==='manual'?input.manualEntry.value:input.value).trim().replace(/^#/,'');
    function setTicket(input,id){
      if(input.tagName==='SELECT'&&id&&![...input.options].some(option=>option.value===id)){
        const option=node('option','#'+id);option.value=id;input.append(option);
      }
      input.value=id||'';if(input.manualEntry)input.manualEntry.hidden=true;
    }
    reason.placeholder='Why these tickets belong together, and any remaining customer question.';
    const review=node('div',null,'ticket-merge-preview');review.dataset.mergePreview='true';
    review.tabIndex=-1;review.setAttribute('role','region');review.setAttribute('aria-label','Merge preview');form.append(review);
    const acknowledgment=node('label',null,'ticket-merge-ack');acknowledgment.hidden=true;
    const ack=node('input');ack.type='checkbox';ack.disabled=true;ack.dataset.mergeAck='true';
    acknowledgment.append(ack,node('span','These are the same conversation. Permanently close the source ticket.'));
    form.append(acknowledgment);
    const privacyAck=node('label',null,'ticket-merge-ack');privacyAck.hidden=true;
    const privacyCheck=node('input');privacyCheck.type='checkbox';privacyCheck.dataset.mergePrivacyAck='true';
    privacyAck.append(privacyCheck,node('span','Add the people listed above. They may see the conversation and receive notifications.'));
    form.append(privacyAck);
    const requesterAck=node('label',null,'ticket-merge-ack');requesterAck.hidden=true;
    const requesterCheck=node('input');requesterCheck.type='checkbox';requesterCheck.dataset.mergeRequesterAck='true';
    requesterAck.append(requesterCheck,node('span','I checked both contacts. They belong to this conversation; keep both profiles unchanged.'));
    form.append(requesterAck);
    const message=node('p',null,'ticket-merge-message');message.tabIndex=-1;message.setAttribute('role','status');message.setAttribute('aria-live','polite');form.append(message);
    const actions=node('div',null,'ticket-merge-actions');form.append(actions);
    const cancel=node('button','Cancel'),preview=node('button','Continue to merge'),confirm=node('button','Merge tickets');
    cancel.type='button';preview.type='submit';confirm.type='button';
    preview.dataset.mergePreviewButton='true'; confirm.dataset.mergeConfirm='true';confirm.hidden=true;confirm.disabled=true;
    const verify=node('button','Check result');verify.type='button';verify.hidden=true;verify.dataset.mergeVerify='true';
    actions.append(cancel,preview,confirm,verify);
    let saved=null,busy=false,accepted=false,generation=0,completed=false,verificationTimer=null,checks=0,verificationStarted=0,verificationError='';
    let confirmedHere=null;
    const verificationDelays=[1000,2000,3000,5000,5000,7500,7500,10000,10000,15000,15000,15000];
    const awaitingVerification=()=>['submitting','pending','unconfirmed','reopening','reopen_unconfirmed'].includes(saved?.state);
    const context=()=>{
      const current=options.getContext?.();
      return current && String(current.ticket_id)===owner && /^[a-f0-9]{20}$/.test(current.context_version || '') ? current : null;
    };
    const selected=()=>{
      const current=context(); if(!current)throw Error('Open the current saved ticket and wait for it to finish before merging.');
      const src=valueOf(source),dst=valueOf(target);
      if(!/^\d{5,15}$/.test(src)||!/^\d{5,15}$/.test(dst)||src===dst||![src,dst].includes(owner))
        throw Error('Choose two different exact ticket numbers, including this ticket.');
      if(!reason.value.trim())throw Error('Enter a private merge note.');
      return {ticket_id:owner,source_ticket_id:src,target_ticket_id:dst,internal_note:reason.value.trim(),context_version:current.context_version};
    };
    const live=()=>dialog.isConnected && !!context()
      &&(!saved||context().context_version===saved.selection.context_version);
    const privacyIds=()=>saved?.preview?.privacy_review?.additional_collaborator_ids || [];
    const validPrivacy=()=>!saved?.preview?.privacy_review || (Array.isArray(privacyIds())&&privacyIds().length>0
      &&privacyIds().every(id=>Number.isSafeInteger(id)&&id>0)
      &&Array.isArray(saved.preview.privacy_review.additional_collaborators)
      &&saved.preview.privacy_review.additional_collaborators.length===privacyIds().length
      &&new Set(privacyIds()).size===privacyIds().length
      &&privacyIds().every(id=>saved.preview.privacy_review.additional_collaborators.some(user=>user.id===id&&user.name&&(user.email||user.phone))));
    const requesterIds=()=>saved?.preview?.requester_review?.requester_ids || null;
    const validRequesters=()=>{
      const details=saved?.preview,ids=requesterIds();
      if(!ids)return details?.source?.requester_id===details?.target?.requester_id;
      return options.canUseRequesterReview?.()===true&&Array.isArray(ids)&&ids.length===2&&ids[0]!==ids[1]
        &&ids.every(id=>Number.isSafeInteger(id)&&id>0)&&details.requester_review.ccs_enabled===true
        &&['source','target'].every((key,index)=>details[key]?.requester_id===ids[index]
          &&details.requester_review[key]?.id===ids[index]&&details.requester_review[key].name
          &&(details.requester_review[key].email||details.requester_review[key].phone));
    };
    const validPreview=()=>saved?.state==='ready'
      &&String(saved.preview?.source?.id)===saved.selection.source_ticket_id
      &&String(saved.preview?.target?.id)===saved.selection.target_ticket_id
      &&!(saved.preview.errors||[]).length&&validPrivacy()&&validRequesters();
    function reveal(control){
      control.focus({preventScroll:true});
      dialog.scrollTop+=control.getBoundingClientRect().top-dialog.getBoundingClientRect().top-20;
    }
    function lock() {
      for(const input of [source,target,source.manualEntry,target.manualEntry,reason].filter(Boolean))input.disabled=busy||accepted;
      preview.disabled=busy||accepted||options.canUseFollowup?.()===false||options.canUseReview?.()===false;
      confirm.disabled=busy||accepted||!validPreview()||!ack.checked||(privacyIds().length>0&&!privacyCheck.checked)||(!!requesterIds()&&!requesterCheck.checked);
      verify.disabled=busy;ack.disabled=busy||accepted||!validPreview();
      // Consent is meaningful only after a successful, current preview.
      acknowledgment.hidden=ack.disabled;
      privacyAck.hidden=ack.disabled||!privacyIds().length;privacyCheck.disabled=ack.disabled;
      const canReviewRequester=(validPreview()||saved?.state==='blocked'&&saved.preview?.source_reopen_available===true&&validRequesters());
      requesterAck.hidden=!canReviewRequester||!requesterIds();requesterCheck.disabled=busy||accepted||!canReviewRequester;
      for(const button of review.querySelectorAll('[data-merge-reopen]'))button.disabled=busy||accepted||(!!requesterIds()&&!requesterCheck.checked);
      cancel.textContent=accepted?'Close':'Cancel';
      preview.dataset.mergeReviewed=String(['ready','blocked'].includes(saved?.state));
      preview.textContent=busy&&!accepted?'Checking tickets…':saved?.state==='ready'?'Refresh review':saved?.state==='blocked'?'Check tickets again':'Continue to merge';
    }
    function invalidate() {
      if(accepted)return;
      if(saved?.state==='ready'&&saved.follow_up)void dismiss(saved);
      generation++;saved=null;ack.checked=false;privacyCheck.checked=false;requesterCheck.checked=false;ack.disabled=true;confirm.hidden=true;
      review.replaceChildren();message.textContent='Continue to check the selected tickets. Nothing has been merged.';lock();
    }
    let previousSource=valueOf(source),previousTarget=valueOf(target);
    for(const input of [source,target]){
      const update=()=>{
        const other=input===source?target:source,value=valueOf(input),old=input===source?previousSource:previousTarget;
        if(value&&value===valueOf(other))setTicket(other,old&&old!==value?old:candidateIds.length===2?candidateIds.find(id=>id!==value):'');
        if(value&&value!==owner&&valueOf(other)!==owner)setTicket(other,owner);
        previousSource=valueOf(source);previousTarget=valueOf(target);invalidate();
      };
      input.addEventListener('input',update);input.manualEntry?.addEventListener('input',update);
    }
    reason.addEventListener('input',invalidate);
    ack.addEventListener('change',lock);
    privacyCheck.addEventListener('change',lock);
    requesterCheck.addEventListener('change',lock);
    cancel.addEventListener('click',()=>dialog.close());
    dialog.addEventListener('close',()=>{clearTimeout(verificationTimer);generation++;if(!accepted&&saved?.state==='ready'&&saved.follow_up)void dismiss(saved);dialog.remove();});
    async function request(payload) {
      return send(options.apiBase,payload);
    }
    async function dismiss(row){
      try{const result=await request({action:'dismiss',ticket_id:owner,approval_id:row.approval_id});options.onState?.(result);}catch(_){/* An accepted/uncertain operation is never cleared by cancellation. */}
    }
    function show(data) {
      remember(data);options.onState?.(data);
      saved=data;review.replaceChildren();ack.checked=false;privacyCheck.checked=false;requesterCheck.checked=false;
      if(data.state==='completed'){
        clearTimeout(verificationTimer);
        accepted=true;
        const dst=String(data.selection.target_ticket_id);
        if(card.isConnected){
          outcome.textContent='Merge verified · #'+data.selection.source_ticket_id+' closed → #'+dst+'. Nothing additional was sent.';
          if(owner!==dst){
            const link=node('button','Open continuing ticket #'+dst);link.type='button';link.dataset.mergeDestination='true';
            link.addEventListener('click',()=>options.openTicket?.(dst));outcome.append(link);
          }
        }
        // A verified, selected merge can prepare drafts, never a submission.
        dialog.close();
        if(!completed){
          completed=true;options.onComplete?.(data);
          if(options.onDraftPair&&data.needs_draft_pair)options.onDraftPair(data);
          else if(confirmedHere===data.approval_id&&data.follow_up?.state==='decision'&&options.canDraftAfterMerge?.())
            void prepareDestination(data,options,data.result.target_status==='solved'?'internal_note':'customer_reply');
        }
        return;
      }
      if(data.selection?.ticket_id===owner){
        setTicket(source,data.selection.source_ticket_id);setTicket(target,data.selection.target_ticket_id);
        previousSource=valueOf(source);previousTarget=valueOf(target);
      }
      const details=data.state==='stale'&&data.source_reopen_result?.status==='source_open'&&data.preview
        ? {...data.preview,source:{...data.preview.source,...data.source_reopen_result.source,status:data.source_reopen_result.source?.status||'open'},errors:[]}
        : data.preview;
      const verified=data.state==='completed';
      if(data.state==='ready')review.append(node('h3','Review source and destination'));
      fields.hidden=verified;
      title.textContent=verified?'Merge verified':'Merge Zendesk tickets';
      intro.textContent=verified?'Choose what is still needed on the continuing ticket. The merge will not be repeated.':
        'The source closes permanently. The continuing ticket keeps its status and assignee.';
      if(details?.source && details?.target) {
        for(const [label,title,ticket] of [['source','Source · will close',details.source],['target','Destination · continue here',details.target]]) {
          const box=node('section',null,'ticket-merge-ticket');
          const status=verified?(label==='source'?data.result.source_status:data.result.target_status):ticket.status;
          const heading=verified?(label==='source'?'Merged source':'Continuing ticket'):title;
          box.append(node('strong',heading+' #'+ticket.id),node('p',ticket.subject || 'Subject unavailable'),
            node('p',(verified?'Status at verification: ':'Status: ')+status));
          const metadata=node('details',null,'ticket-merge-metadata');
          metadata.append(node('summary','Ticket details'),node('p','Requester ID: '+ticket.requester_id));
          if(ticket.created_at)metadata.append(node('p','Created: '+ticket.created_at));
          box.append(metadata);
          if(/^\d{5,15}$/.test(String(ticket.id))){
            const link=node('a','Open #'+ticket.id+' in Zendesk');link.href='https://opendoor.zendesk.com/agent/tickets/'+ticket.id;
            link.target='_blank';link.rel='noopener noreferrer';box.append(link);
          }
          const conversation=details.conversation?.[label];
          if(conversation&&!verified){
            box.append(node('p',conversation.coverage,'ticket-merge-coverage'));
            for(const [index,comment] of (conversation.comments || []).entries()){
              const excerpt=node('details',null,'ticket-merge-comment');
              excerpt.open=index===0;
              excerpt.append(node('summary',(comment.public?'Public message':'Internal note')+(comment.created_at?' · '+comment.created_at:'')),
                node('p',comment.body+(comment.truncated?'\n[Excerpt shortened. Open the ticket for the complete message.]':'')));
              box.append(excerpt);
            }
          }
          review.append(box);
        }
        review.append(node('p',verified?'Private merge comments verified. Any further reply or note is a separate reviewed action.':
          'Both merge comments are private. Destination status stays '+details.target.status+'.'));
        if(details.target.status==='solved'&&!verified)review.append(node('p',
          'The continuing ticket is already Solved. Merging will not reopen it or send a reply. Reopening requires separate approval.','ticket-merge-warning'));
        if(data.state==='ready'&&options.onDraftPair)review.append(node('p','After verification, both drafts update automatically. Nothing is sent or posted.'));
        else if(data.state==='ready'&&options.canDraftAfterMerge?.())review.append(node('p',details.target.status==='solved'
          ?'After verification, prepare a private note for review. Nothing will be posted.'
          :'After verification, prepare fresh drafts on the continuing ticket. Nothing will be sent or posted.'));
      }
      for(const error of details?.errors || [])review.append(node('p',String(error),'ticket-merge-warning'));
      for(const warning of details?.warnings || [])review.append(node('p',String(warning),'ticket-merge-warning'));
      const requesters=details?.requester_review;
      if(requesters&&!verified){
        const section=node('section',null,'ticket-merge-ticket');section.dataset.mergeRequesterReview='true';
        section.append(node('h3','Different requester identities'),node('p',
          'Check that both contacts belong to this conversation. Neither profile changes. The source contact may be added as a CC.','ticket-merge-warning'));
        for(const [key,label] of [['source','Source requester'],['target','Continuing ticket requester']]){
          const user=requesters[key]||{};
          section.append(node('p',label+': '+(user.name||'Unknown person')+' · '+(user.email||user.phone||'Contact unavailable')+' · ID '+user.id));
        }
        review.append(section);
      }
      const privacy=details?.privacy_review;
      if(privacy&&!verified){
        review.append(node('h3','People added to the continuing ticket'));
        review.append(node('p','These people may see the conversation and receive notifications.','ticket-merge-warning'));
        for(const user of privacy.additional_collaborators||[])review.append(node('p',
          (user.name||'Unknown person')+' · '+(user.email||user.phone||'Contact unavailable')+' · '+(user.role||'Unknown role')+' · ID '+user.id));
      }
      if(data.state==='blocked'&&details?.source_reopen_available===true){
        review.append(node('p','The source ticket is Solved. Reopen it first so Zendesk can merge it away. This changes only that ticket to Open; it does not merge, send a reply, or reassign either ticket. Merge approval comes next.','ticket-merge-warning'));
        const reopen=node('button','Reopen #'+data.selection.source_ticket_id+' for merge');reopen.type='button';reopen.dataset.mergeReopen='true';
        reopen.addEventListener('click',reopenSource);review.append(reopen);
      }
      message.textContent=data.message || '';
      if(data.state==='blocked'&&details?.source_reopen_available===true)message.textContent='Reopen the ticket above, then review and confirm the merge. Nothing has been merged.';
      if(data.state==='blocked'&&details?.source?.requester_id!==details?.target?.requester_id&&options.canUseRequesterReview?.()===false)
        message.textContent='Different-requester review needs an authorized idle Skill Router restart, then a safe page refresh. No merge was submitted.';
      if(data.source_reopen_result?.status==='source_open')message.textContent='The source ticket is now Open. Continue to review the merge, then confirm it. No merge has been submitted.';
      else if(data.source_reopen_result?.errors?.length)message.textContent=data.source_reopen_result.errors.join(' ');
      if(data.state==='ready'&&!validPreview())message.textContent='The merge preview is incomplete or does not match these tickets. Refresh preview; nothing was submitted.';
      confirm.hidden=!validPreview();
      verify.hidden=!['submitting','pending','unconfirmed','reopening','reopen_unconfirmed'].includes(data.state);
      if(data.state==='ready') {
        confirm.textContent='Merge tickets · close #'+data.selection.source_ticket_id;
        accepted=false;
      } else if(acceptedStates.includes(data.state))accepted=true;
      else {accepted=false;confirm.hidden=true;}
      preview.hidden=accepted;
      lock();
    }
    function scheduleVerification(){
      clearTimeout(verificationTimer);
      if(!awaitingVerification()||!live())return;
      if(!verificationStarted)verificationStarted=Date.now();
      if(checks>=verificationDelays.length||Date.now()-verificationStarted>=120000){
        verify.hidden=false;
        message.textContent='Automatic checks paused; the outcome is still unconfirmed. '
          +(verificationError?verificationError+' ':'')+'Check result when ready. Do not submit again.';
        return;
      }
      verify.hidden=true;
      if(!busy)message.textContent='Waiting for Zendesk verification… This window closes automatically once verified. No merge will be repeated.';
      verificationTimer=setTimeout(async()=>{
        if(!live())return;
        if(busy){scheduleVerification();return;}
        checks++;await checkResult();scheduleVerification();
      },verificationDelays[checks]);
    }
    async function checkResult(){
      if(busy||!saved||!live())return;
      busy=true;message.textContent='Checking the saved merge result…';lock();
      const approvalId=saved.approval_id;
      try{const data=await request({action:'verify',ticket_id:owner,approval_id:approvalId});
        if(live()&&data.approval_id===approvalId){
          if(!Object.keys(saved.selection).every(key=>data.selection?.[key]===saved.selection[key]))
            throw Error('Verification did not match the approved ticket direction. Do not submit again.');
          verificationError='';show(data);
        }else if(dialog.isConnected)message.textContent='The selected request changed. Reopen the original saved ticket to review this merge; no action was repeated.';
      }catch(error){if(live()){
        verificationError=error.message;message.textContent=error.message;
        if(error.errorKind==='sign_in_required')checks=verificationDelays.length;
      }}
      finally{busy=false;if(dialog.isConnected)lock();}
    }
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(busy||accepted)return;
      if(options.canUseReview?.()===false){message.textContent='The updated merge flow is saved locally but needs an idle Skill Router restart. No ticket action was started.';return;}
      if(options.canUseFollowup?.()===false){message.textContent='The button-driven follow-up update needs an idle Skill Router restart before use. No ticket action was started.';return;}
      let selection;try{selection=selected();}catch(error){message.textContent=error.message;reveal(message);return;}
      const sequence=++generation;busy=true;message.textContent='Checking the exact tickets…';lock();
      try {
        const data=await request({action:'preview',...selection,flow_version:options.canUseRequesterReview?.()===true?4:3,prefer_newer:false,
          draft:options.getDraft?.() || {customer_reply:'',internal_note:''}});
        if(sequence!==generation||!dialog.isConnected){if(data.state==='ready'&&data.follow_up)void dismiss(data);return;}
        if(!live()||context().context_version!==selection.context_version){if(data.state==='ready'&&data.follow_up)void dismiss(data);throw Error('The saved conversation changed. Preview again from the current ticket.');}
        show(data);
        if(['ready','blocked'].includes(data.state))reveal(review);
        scheduleVerification();
      } catch(error){if(dialog.isConnected){message.textContent=error.message;reveal(message);}}
      finally{busy=false;if(dialog.isConnected)lock();}
    });
    confirm.addEventListener('click',async()=>{
      if(busy||accepted||options.canUseReview?.()===false||!ack.checked||!validPreview()||(privacyIds().length>0&&!privacyCheck.checked)||(!!requesterIds()&&!requesterCheck.checked))return;
      try {if(JSON.stringify(selected())!==JSON.stringify(saved.selection))throw Error('This review changed. Preview again.');}
      catch(error){invalidate();message.textContent=error.message;return;}
      // Disable synchronously before awaiting, including double-clicks.
      accepted=true;busy=true;checks=0;verificationStarted=0;verificationError='';message.textContent='Submitting the approved merge once…';lock();
      confirmedHere=options.canDraftAfterMerge?.()?saved.approval_id:null;
      try {
        const data=await request({action:'submit',ticket_id:owner,approval_id:saved.approval_id,selection:saved.selection,
          confirmed:true,approved_collaborator_ids:privacyIds(),
          ...(requesterIds()?{approved_requester_ids:requesterIds()}:{})});
        if(live())show(data);
      } catch(error){if(dialog.isConnected){show({...saved,state:'unconfirmed'});message.textContent=error.message;verify.hidden=false;}}
      finally{busy=false;if(dialog.isConnected){lock();scheduleVerification();}}
    });
    async function reopenSource(){
      if(busy||accepted||options.canUseReview?.()===false||saved?.state!=='blocked'||!saved.preview?.source_reopen_available)return;
      if(!validRequesters()||(!!requesterIds()&&!requesterCheck.checked))return;
      try{if(JSON.stringify(selected())!==JSON.stringify(saved.selection))throw Error('This review changed. Check these tickets again.');}
      catch(error){invalidate();message.textContent=error.message;return;}
      accepted=true;busy=true;checks=0;verificationStarted=0;verificationError='';message.textContent='Reopening the source ticket only. No merge is being submitted…';lock();
      try{const data=await request({action:'reopen_source',ticket_id:owner,approval_id:saved.approval_id,selection:saved.selection,confirmed:true,
          ...(requesterIds()?{approved_requester_ids:requesterIds()}:{})});
        if(dialog.isConnected)show(data);
      }catch(error){if(dialog.isConnected){show({...saved,state:'reopen_unconfirmed'});message.textContent=error.message;}}
      finally{busy=false;if(dialog.isConnected){lock();scheduleVerification();reveal(message);}}
    }
    verify.addEventListener('click',async()=>{
      clearTimeout(verificationTimer);await checkResult();
    });
    document.body.append(dialog);dialog.showModal();(valueOf(source)?preview:source).focus();
    lock();
    const retained=[...savedFlows.values()].reverse().find(data=>data.selection.ticket_id===owner
      && [data.selection.source_ticket_id,data.selection.target_ticket_id].sort().join(',')===[valueOf(source),valueOf(target)].sort().join(',')
      && acceptedStates.includes(data.state));
    if(retained){show(retained);scheduleVerification();}
    if(!context())message.textContent='Open the current saved ticket and wait for it to finish before merging.';
    else if(options.canUseReview?.()===false)message.textContent='The updated merge flow is saved locally but needs an idle Skill Router restart. No ticket action was started.';
    else if(options.canUseFollowup?.()===false)message.textContent='The button-driven follow-up update needs an idle Skill Router restart before use. No ticket action was started.';
  }
  root.TicketMerge={mount,followup,draftPair,draftUpdateStatus,progress,gateFor,remember,completedFor,completedReviewFor,reviewCompleted,verified,receipts,currentFor,pendingFor};
})(window);
