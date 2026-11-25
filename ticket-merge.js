/* Exact-ID merge review. Rendering/opening is inert; confirmation is explicit. */
(function (root) {
  'use strict';
  function node(tag, text, className) {
    const value=document.createElement(tag); if(text)value.textContent=text;
    if(className)value.className=className; return value;
  }
  const savedFlows=new Map();
  function remember(data){if(data?.approval_id&&data.follow_up)savedFlows.set(data.approval_id,data);}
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
  function gateFor(number){
    let known=false;
    for(const data of savedFlows.values()){
      const selection=data.selection,follow=data.follow_up;
      if(![selection.source_ticket_id,selection.target_ticket_id].includes(String(number)))continue;
      known=true;
      if(['dismissed','blocked','stale','not_applied'].includes(data.state))continue;
      if(data.state==='ready'&&Date.now()/1000>data.expires_at)continue;
      if(data.state==='completed'&&String(number)===selection.source_ticket_id)
        return {message:'This source was merged. Continue on #'+selection.target_ticket_id+'.'};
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
    if(!response.ok||data.status!=='finished')throw Error(data.message || 'The request was not confirmed. Check result before another action.');
    remember(data);return data;
  }
  function followup(host,data,options){
    if(!data?.follow_up||data.state!=='completed')return;
    host.replaceChildren();host.dataset.mergeFollowup='true';
    const current=String(options.getCurrentTicket?.() || options.ticketId || data.selection.ticket_id);
    const selected=()=>host.isConnected&&String(options.getCurrentTicket?.() || options.ticketId || current)===current;
    const stage=data.follow_up;
    host.append(node('h3','After the merge'),node('p',stage.message || 'Choose what is still needed on the continuing ticket. No additional message has been sent.'));
    let busy=false;
    const buttons=node('div',null,'ticket-merge-followup-actions');host.append(buttons);
    const status=node('p');status.setAttribute('role','status');host.append(status);
    async function choose(action,kind){
      if(busy||!selected())return;busy=true;for(const button of buttons.querySelectorAll('button'))button.disabled=true;
      status.textContent=kind==='no_response'?'Saving the no-response choice locally…':'Refreshing the destination draft only. Nothing is being sent or posted…';
      try{
        const result=await send(options.apiBase,{action,ticket_id:data.selection.ticket_id,approval_id:data.approval_id,...(kind?{kind}:{})});
        if(!selected())return;
        options.onState?.(result);
        const ready=result.follow_up?.state==='ready';
        const effectiveKind=kind || result.follow_up?.kind;
        if(ready&&effectiveKind!=='no_response'&&!(effectiveKind==='customer_reply'&&result.follow_up.no_reply_recommended))
          await options.onDraftReady?.(result,effectiveKind);
        if(host.isConnected){if(options.onChange)options.onChange(result);else followup(host,result,options);}
      }catch(error){if(host.isConnected)status.textContent=error.message;}
      finally{busy=false;if(host.isConnected)for(const button of buttons.querySelectorAll('button'))button.disabled=false;}
    }
    function button(text,kind,action='followup'){
      const control=node('button',text);control.type='button';control.dataset.mergeFollowupChoice=kind || 'status';
      control.addEventListener('click',()=>choose(action,kind));buttons.append(control);
    }
    if(['preparing','draft_unconfirmed'].includes(stage.state)){
      button('Check draft result',null,'followup_status');return;
    }
    if(stage.state==='submission_unconfirmed'){
      host.append(node('p','A destination submission needs verification. Do not send it again.'));
      const control=node('button','Open destination to verify submission');control.type='button';
      control.addEventListener('click',()=>{if(selected())options.onDraftReady?.(data,stage.kind);});buttons.append(control);return;
    }
    if(stage.state==='done_no_response'||stage.state==='done')return;
    if(stage.no_reply_recommended)host.append(node('p','The refreshed draft recommends no customer reply. You can stop without sending.'));
    button('No further response needed','no_response');
    if(!stage.no_reply_recommended)button(stage.state==='ready'?'Open prepared reply & solve':'Review reply & solve','customer_reply');
    button(stage.state==='ready'?'Open prepared internal note':'Review internal note','internal_note');
  }
  function mount(card, options) {
    const entry=node('button',options.entryLabel || 'Merge tickets…','ticket-merge-open'); entry.type='button';
    entry.dataset.mergeOpen='true';
    const header=options.reviewCandidates&&card.querySelector('.merge-header');
    if(header)header.append(entry);else card.insertBefore(entry,card.querySelector('[data-ticket-merge-guide]'));
    const outcome=node('p','','ticket-merge-outcome'); outcome.setAttribute('role','status');
    card.insertBefore(outcome,card.querySelector('[data-ticket-merge-guide]'));
    entry.addEventListener('click',()=>open(card,options,outcome));
  }
  function open(card,options,outcome) {
    document.querySelector('#ticket-merge-dialog')?.remove();
    const owner=String(options.ticketId || '');
    const dialog=node('dialog',null,'ticket-merge-dialog'); dialog.id='ticket-merge-dialog';
    dialog.setAttribute('aria-label','Merge Zendesk tickets');
    const form=node('form'); form.noValidate=true; dialog.append(form);
    const title=node('h2','Merge Zendesk tickets'),intro=node('p',
      'Enter exact ticket numbers. Zendesk suggestions are not required. Preview is read-only.');
    form.append(title,intro);
    const fields=node('div',null,'ticket-merge-fields'); form.append(fields);
    function field(label,value,kind='input') {
      const choices=kind==='input'&&options.reviewCandidates;
      const wrap=node('label',label), input=node(choices?'select':kind);
      if(choices){
        const placeholder=node('option','Choose a ticket');placeholder.value='';input.append(placeholder);
        for(const id of choices){const option=node('option','#'+id);option.value=id;input.append(option);}
      }
      input.value=value || '';
      if(kind==='input'){input.inputMode='numeric';input.autocomplete='off';input.maxLength=16;}
      else {input.rows=3;input.maxLength=8000;}
      wrap.append(input); fields.append(wrap); return input;
    }
    const source=field('Source ticket · will close',options.source || (options.reviewCandidates?'':owner));
    const target=field('Destination ticket · continue here',options.target || '');
    const reason=field('Private merge note',options.reason || 'Consolidating this customer conversation. Continue any remaining follow-up on the destination ticket.', 'textarea');
    source.dataset.mergeSource='true';target.dataset.mergeTarget='true';reason.dataset.mergeReason='true';
    reason.placeholder='Why these tickets belong together, and any remaining customer question.';
    const review=node('div',null,'ticket-merge-preview');review.dataset.mergePreview='true';form.append(review);
    const acknowledgment=node('label',null,'ticket-merge-ack');acknowledgment.hidden=true;
    const ack=node('input');ack.type='checkbox';ack.disabled=true;ack.dataset.mergeAck='true';
    acknowledgment.append(ack,node('span','I verified these are the same conversation and approve permanently closing the source.'));
    form.append(acknowledgment);
    const message=node('p',null,'ticket-merge-message');message.setAttribute('role','status');message.setAttribute('aria-live','polite');form.append(message);
    const actions=node('div',null,'ticket-merge-actions');form.append(actions);
    const cancel=node('button','Cancel'),preview=node('button','Preview merge'),confirm=node('button','Confirm merge');
    cancel.type='button';preview.type='submit';confirm.type='button';
    preview.dataset.mergePreviewButton='true'; confirm.dataset.mergeConfirm='true';confirm.hidden=true;confirm.disabled=true;
    const verify=node('button','Check result');verify.type='button';verify.hidden=true;verify.dataset.mergeVerify='true';
    actions.append(cancel,preview,confirm,verify);
    let saved=null,busy=false,accepted=false,generation=0,completed=false,verificationTimer=null,checks=0;
    const context=()=>{
      const current=options.getContext?.();
      return current && String(current.ticket_id)===owner && /^[a-f0-9]{20}$/.test(current.context_version || '') ? current : null;
    };
    const selected=()=>{
      const current=context(); if(!current)throw Error('Open the current saved ticket and wait for it to finish before merging.');
      const src=source.value.trim().replace(/^#/,''),dst=target.value.trim().replace(/^#/,'');
      if(!/^\d{5,15}$/.test(src)||!/^\d{5,15}$/.test(dst)||src===dst||![src,dst].includes(owner))
        throw Error('Choose two different exact ticket numbers, including this ticket.');
      if(!reason.value.trim())throw Error('Enter a private merge note.');
      return {ticket_id:owner,source_ticket_id:src,target_ticket_id:dst,internal_note:reason.value.trim(),context_version:current.context_version};
    };
    const live=()=>dialog.isConnected && !!context();
    function lock() {
      for(const input of [source,target,reason])input.disabled=busy||accepted;
      preview.disabled=busy||accepted||options.canUseFollowup?.()===false;confirm.disabled=busy||accepted||!ack.checked;
      verify.disabled=busy;ack.disabled=busy||accepted||saved?.state!=='ready';
      // Consent is meaningful only after a successful, current preview.
      acknowledgment.hidden=ack.disabled;
      cancel.textContent=accepted?'Close':'Cancel';
    }
    function invalidate() {
      if(accepted)return;
      if(saved?.state==='ready'&&saved.follow_up)void dismiss(saved);
      generation++;saved=null;ack.checked=false;ack.disabled=true;confirm.hidden=true;
      review.replaceChildren();message.textContent='Preview again after changing the direction or note.';lock();
    }
    for(const input of [source,target,reason])input.addEventListener('input',invalidate);
    ack.addEventListener('change',lock);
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
      saved=data;review.replaceChildren();ack.checked=false;
      const details=data.preview;
      const verified=data.state==='completed';
      fields.hidden=verified;
      title.textContent=verified?'Merge verified':'Merge Zendesk tickets';
      intro.textContent=verified?'Choose what is still needed on the continuing ticket. The merge will not be repeated.':
        'Enter exact ticket numbers. Zendesk suggestions are not required. Preview is read-only.';
      if(details?.source && details?.target) {
        for(const [label,title,ticket] of [['source','Source · will close',details.source],['target','Destination · continue here',details.target]]) {
          const box=node('section',null,'ticket-merge-ticket');
          const status=verified?(label==='source'?data.result.source_status:data.result.target_status):ticket.status;
          const heading=verified?(label==='source'?'Merged source':'Continuing ticket'):title;
          box.append(node('strong',heading+' #'+ticket.id),node('p',ticket.subject || 'Subject unavailable'),
            node('p',(verified?'Status at verification: ':'Status: ')+status+' · Requester ID: '+ticket.requester_id));
          if(/^\d{5,15}$/.test(String(ticket.id))){
            const link=node('a','Open #'+ticket.id+' in Zendesk');link.href='https://opendoor.zendesk.com/agent/tickets/'+ticket.id;
            link.target='_blank';link.rel='noopener noreferrer';box.append(link);
          }
          const conversation=details.conversation?.[label];
          if(conversation&&!verified){
            box.append(node('p',conversation.coverage,'ticket-merge-coverage'));
            for(const comment of conversation.comments || []){
              const excerpt=node('details',null,'ticket-merge-comment');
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
          'The destination is Solved and will stay Solved. Reopen it separately first if you need an open conversation.','ticket-merge-warning'));
      }
      for(const error of details?.errors || [])review.append(node('p',String(error),'ticket-merge-warning'));
      message.textContent=data.message || '';
      confirm.hidden=data.state!=='ready';
      verify.hidden=!['submitting','pending','unconfirmed'].includes(data.state);
      if(data.state==='ready') {
        confirm.textContent='Confirm merge · close #'+data.selection.source_ticket_id;
        accepted=false;
      } else if(['submitting','pending','unconfirmed','completed'].includes(data.state))accepted=true;
      else {accepted=false;confirm.hidden=true;}
      preview.hidden=accepted;
      if(data.state==='completed') {
        const result=data.result || {}, src=result.source_ticket_id,dst=result.target_ticket_id;
        message.textContent='Verified: #'+src+' is '+result.source_status+'; continue on #'+dst+' ('+result.target_status+'). Private merge notes verified.';
        if(card.isConnected)outcome.textContent=message.textContent;
        const link=node('button','Open continuing ticket #'+dst);link.type='button';link.dataset.mergeDestination='true';
        link.addEventListener('click',()=>{dialog.close();options.openTicket?.(String(dst));});review.append(link);
        const next=node('section',null,'ticket-merge-followup');review.append(next);
        followup(next,data,{...options,getCurrentTicket:()=>options.getContext?.()?.ticket_id,
          onChange:show,onDraftReady:async(result,kind)=>{
            if(!dialog.isConnected||!context())return;
            await options.onDraftReady?.(result,kind);if(dialog.isConnected)dialog.close();
          }});
        preview.hidden=true;acknowledgment.hidden=true;
        if(!completed){completed=true;options.onComplete?.(data);if(data.follow_up)dialog.scrollTop=Math.max(0,next.offsetTop-16);}
      }
      lock();
    }
    function scheduleVerification(){
      clearTimeout(verificationTimer);
      if(!saved||!['submitting','pending','unconfirmed'].includes(saved.state)||checks>=3||!live())return;
      verificationTimer=setTimeout(async()=>{
        if(busy||!live())return;
        checks++;await checkResult();scheduleVerification();
      },[1000,2500,5000][checks]);
    }
    async function checkResult(){
      if(busy||!saved||!live())return;
      busy=true;message.textContent='Checking the saved merge result…';lock();
      try{const data=await request({action:'verify',ticket_id:owner,approval_id:saved.approval_id});
        if(dialog.isConnected)show(data);
      }catch(error){if(dialog.isConnected)message.textContent=error.message;}
      finally{busy=false;if(dialog.isConnected)lock();}
    }
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(busy||accepted)return;
      if(options.canUseFollowup?.()===false){message.textContent='The button-driven follow-up update needs an idle Skill Router restart before use. No ticket action was started.';return;}
      let selection;try{selection=selected();}catch(error){message.textContent=error.message;return;}
      const sequence=++generation;busy=true;message.textContent='Checking the exact tickets…';lock();
      try {
        const data=await request({action:'preview',...selection,flow_version:2,
          draft:options.getDraft?.() || {customer_reply:'',internal_note:''}});
        if(sequence!==generation||!dialog.isConnected){if(data.state==='ready'&&data.follow_up)void dismiss(data);return;}
        if(!live()||context().context_version!==selection.context_version){if(data.state==='ready'&&data.follow_up)void dismiss(data);throw Error('The saved conversation changed. Preview again from the current ticket.');}
        show(data);
      } catch(error){if(dialog.isConnected)message.textContent=error.message;}
      finally{busy=false;if(dialog.isConnected)lock();}
    });
    confirm.addEventListener('click',async()=>{
      if(busy||accepted||!ack.checked||saved?.state!=='ready')return;
      try {if(JSON.stringify(selected())!==JSON.stringify(saved.selection))throw Error('This review changed. Preview again.');}
      catch(error){invalidate();message.textContent=error.message;return;}
      // Disable synchronously before awaiting, including double-clicks.
      accepted=true;busy=true;message.textContent='Submitting the approved merge once…';lock();
      try {
        const data=await request({action:'submit',ticket_id:owner,approval_id:saved.approval_id,selection:saved.selection,confirmed:true});
        if(dialog.isConnected)show(data);
      } catch(error){if(dialog.isConnected){show({...saved,state:'unconfirmed'});message.textContent=error.message;verify.hidden=false;}}
      finally{busy=false;if(dialog.isConnected){lock();scheduleVerification();}}
    });
    verify.addEventListener('click',async()=>{
      clearTimeout(verificationTimer);await checkResult();
    });
    document.body.append(dialog);dialog.showModal();target.focus();
    lock();
    const retained=[...savedFlows.values()].reverse().find(data=>data.selection.ticket_id===owner
      && data.selection.source_ticket_id===source.value&&data.selection.target_ticket_id===target.value
      && ['submitting','pending','unconfirmed','completed'].includes(data.state));
    if(retained){show(retained);scheduleVerification();}
    if(!context())message.textContent='Open the current saved ticket and wait for it to finish before merging.';
    else if(options.canUseFollowup?.()===false)message.textContent='The button-driven follow-up update needs an idle Skill Router restart before use. No ticket action was started.';
  }
  root.TicketMerge={mount,followup,gateFor,remember,completedFor,completedReviewFor,reviewCompleted};
})(window);
