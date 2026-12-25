/* Ticket-bound form options, read-only proposals and exact-payload approval. */
(function(root){
  'use strict';
  function operatorPlaceholder(text){
    if(!text.startsWith('['))return false;
    let depth=0;
    for(const char of text){
      if(char==='[')depth++;
      else if(char===']'){if(!depth)return false;depth--;}
      else if(!depth&&char.trim())return false;
    }
    return depth===0;
  }
  // Transport intent comes from the reply deliverable, never from an escalation,
  // an edited-field label or incidental wording in the private note. Keep this
  // parser in parity with reply_intent.py using the shared synthetic cases.
  function replyIntent(value){
    const text=String(value??'').trim().replace(/^(?:customer\s+)?(?:reply|response)\s*:\s*/i,'');
    if(!text)return {kind:'internal_note',reason:'empty'};
    const directive=text.replace(/^\[\s*/,'');
    if(/^(?:(?:(?:customer|public)\s+)?(?:reply|response)|outbound(?:\s+(?:message|reply))?)\s+(?:(?:is|was|remains)\s+)?(?:held|withheld|on\s+hold|paused|blocked|not\s+(?:sent|approved))\b/i.test(directive)
        || /^(?:hold|withhold|pause)\s+(?:off\s+on\s+)?(?:sending\s+)?(?:(?:the|any)\s+)?(?:(?:customer|public|outbound)\s+)?(?:reply|response|message)\b/i.test(directive))return {kind:'internal_note',reason:'held'};
    if(/^(?:no\s+(?:(?:customer\s+)?(?:reply|response)|outbound(?:\s+(?:message|reply))?|need\s+to\s+(?:reply|respond))|do\s+not\s+(?:reply|respond|send)|not\s+applicable|n\/a|(?:private\s+)?internal\s+(?:note|reply)\s+only|internal[ -]only)\b/i.test(directive))return {kind:'internal_note',reason:'no_reply'};
    // A whole bracketed copy-box placeholder is operator guidance, regardless
    // of its wording. It must never become a public message by default or send.
    if(operatorPlaceholder(text))return {kind:'internal_note',reason:'operator_placeholder'};
    return {kind:'customer_reply',reason:'reply'};
  }
  const noReply=text=>replyIntent(text).kind==='internal_note';
  const isReply=kind=>kind==='email_reply'||kind==='sms_reply';
  function create({document,request,current,onConfirmed=()=>{},nextOpen=()=>{},onDraftStatus=()=>{},onOptions=()=>{}}){
    const output=document.querySelector('#output');
    let card=null,panel=null,options=null,approval=null,version=0,busy=false,completed=false;
    let mode='internal_note',modeExplicit=false,smsProvider='',statusChoice='unchanged',statusExplicit=false,edits={},assignmentEdit=null,assignmentPendingUser=null,choiceSequence=0,closeChoice=null;
    let attachments=[],attachmentBusy=false,attachmentGeneration=0,attachmentMessage='';
    let optionsGeneration=0,optionsLoading=false,preparing=false,assignmentLoading=false;
    let deliveryLoading=false,deliveryCheck=null,verifying=false;
    let receiptsLoaded=false,receiptsLoading=false,receiptsError='',optionsError='';
    let dispositionLoading=false,dispositionMessage='',dispositionAttempted=false,dispositionAutoRetry=false,dispositionAutoRuns=0;
    let dispositionRecovering=false,pendingMergeRefresh=null;
    const refreshedMerges=new Set();
    let suggestedFields=new Set();
    let savedActions=[],settingsDialog=null,boundView=null,actionRow=null;
    let handoffIntent=null;
    const mergeHold=()=>current().mergeHold===undefined?options?.merge_hold:current().mergeHold;
    const privateMergeNote=()=> {
      const merge=root.TicketMerge?.currentFor(boundView?.ticket);
      return merge?.selection.target_ticket_id===boundView?.ticket&&merge?.follow_up?.private_only
        &&merge.follow_up.state==='ready';
    };
    const assignedMergeNote=()=>privateMergeNote()&&root.TicketMerge.currentFor(boundView.ticket).follow_up.assigned_note===true;
    const dock=document.querySelector('.composer-area')||output.parentElement;
    const uncertainStates=['checking','submitting','unconfirmed'];
    const pendingAction=()=>savedActions.find(row=>row.ticket_id===boundView?.ticket&&uncertainStates.includes(row.state));
    // Scope the receipt to the displayed draft, never to a newer inbox
    // preview or a comparison of reply wording. Submission stays ticket-wide.
    const earlierSMS=row=>{
      const prior=row?.context?.incoming_id,anchor=boundView?.draftIncomingId;
      return row?.ticket_id===boundView?.ticket&&row?.mode==='sms_reply'
        &&row.state==='unconfirmed'&&row.ticket_update_verified===true
        &&Number.isSafeInteger(prior)&&prior>0&&Number.isSafeInteger(anchor)&&anchor>prior
        &&anchor===current().draftIncomingId;
    };
    const replyIncomingId=()=>current().draftIncomingId??(!options?.delivery_deferred?options?.context.incoming_id:null);
    const sentAction=kind=>savedActions.find(row=>row.ticket_id===boundView?.ticket&&row.state==='confirmed'&&row.mode===kind
      &&(row.selection?.body??row.body)===draftText(isReply(kind)?0:1)
      &&(!isReply(kind)||replyIncomingId()!=null&&row.context?.incoming_id===replyIncomingId()
        &&(options?.delivery_deferred||options?.context.incoming_id==null||options.context.incoming_id===replyIncomingId())))
      ||(isReply(kind)&&recordedReply()?.mode===kind?recordedReply():null);
    const replyMode=()=>options?.context.sms?.allowed?'sms_reply':'email_reply';
    const smsProviderKey=()=>options?.context.sms?.route||'zendesk_text';
    const smsProviderLabel=key=>key==='opendoor_webhook'?'Opendoor SMS · Zendesk API':'Zendesk Text';
    const replyAllowed=()=>Boolean(options?.context.sms?.allowed||options?.context.email.allowed);
    const sentReply=()=>sentAction('email_reply')||sentAction('sms_reply');
    const fileSize=n=>n<1048576?`${Math.ceil(n/1024)} KiB`:`${(n/1048576).toFixed(1)} MiB`;
    const make=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
    // These calls never send a customer message. Bound the operator's wait and
    // ignore late results; do not apply this timeout/retry path to submissions.
    async function readRequest(payload,onTick=()=>{}){
      const started=Date.now();let timeout,tick;
      try{return await Promise.race([request(payload),new Promise((_,reject)=>{
        timeout=root.setTimeout(()=>reject(Error('Zendesk checks took too long. Nothing was submitted. Retry the details when ready.')),30000);
        tick=root.setInterval(()=>onTick(Math.floor((Date.now()-started)/1000)),1000);
      })]);}finally{root.clearTimeout(timeout);root.clearInterval(tick);}
    }
    const reviewDialog=make('dialog');reviewDialog.id='ticket-submit-review';reviewDialog.className='ticket-submit-modal';
    reviewDialog.setAttribute('aria-labelledby','ticket-submit-review-title');reviewDialog.setAttribute('aria-describedby','ticket-submit-review-description');
    document.body.append(reviewDialog);let reviewView=null,progressTimer=null;
    function stopProgress(){if(progressTimer!==null){root.clearInterval(progressTimer);progressTimer=null;}}
    function startProgress(node,text,sending=false){
      stopProgress();const started=Date.now();node.hidden=false;node.textContent=text;
      progressTimer=root.setInterval(()=>{
        if(!node.isConnected||!reviewDialog.open){stopProgress();return;}
        const seconds=Math.floor((Date.now()-started)/1000);
        node.textContent=`${text} Elapsed: ${seconds}s.`+(seconds>=10
          ?sending?' Waiting for Zendesk confirmation. Do not resend; a delay does not mean the action failed.'
            :' Zendesk checks are taking longer than usual. No submission has been sent; you can go back to edit.':'');
      },1000);
    }
    const labelText=text=>String(text??'').replace(/\s*::\s*/g,' › ');
    const selected=view=>{const now=current();return Boolean(view)&&now.route==='zendesk'&&now.ticket===view.ticket&&now.renderedTicket===view.ticket&&now.version===view.version;};
    const draftText=index=>{
      const target=output.querySelectorAll('.copy-card')[index],editor=target?.querySelector('textarea');
      return (editor&&!editor.hidden?editor.value:target?.querySelector('pre')?.textContent||'').replace(/\r\n/g,'\n');
    };
    const usableReply=()=>replyIntent(draftText(0)).kind==='customer_reply';
    function publicReplyEvidence({includeAssignee=false}={}){
      // Fresh connector evidence only, never the rendered rail, an OpsHub
      // mirror, related-ticket history or a saved/model-authored preview.
      // This verifies a public comment, not delivery or an attachment receipt.
      const ticket=current().conversationEvidence,latest=ticket?.latest_customer_message;
      if(!selected(boundView)||!options||!ticket||ticket.ticket_id!==boundView.ticket
          ||ticket.read_only!==true||!Number.isFinite(ticket.checked_at)||ticket.checked_at<=0
          ||!Number.isSafeInteger(latest?.id)||latest.id<=0
          ||!Number.isSafeInteger(ticket.requester_id)||ticket.requester_id<=0
          ||ticket.requester_id!==options.context.requester?.id
          ||!Number.isSafeInteger(options.context.actor?.id)||options.context.actor.id<=0)return null;
      const customerIds=ticket.customer_author_ids?.length?ticket.customer_author_ids:[ticket.requester_id];
      if(!Array.isArray(customerIds)||!customerIds.includes(latest.author_id)||customerIds.includes(options.context.actor.id))return null;
      const at=Date.parse(latest.created_at);
      if(!Number.isFinite(at))return null;
      const authors=new Set([options.context.actor.id]);
      const assignee=options.system_values?.assignee_id??options.context.assignment?.current?.assignee_id;
      if(includeAssignee&&Number.isSafeInteger(assignee)&&assignee>0&&!customerIds.includes(assignee))authors.add(assignee);
      const replies=(Array.isArray(ticket.comments)?ticket.comments:[]).filter(comment=>comment?.public===true&&!comment.truncated
        &&!comment.history_ticket_id&&(!comment.source||comment.source==='zendesk')
        &&Number.isSafeInteger(comment.id)&&comment.id>0&&authors.has(comment.author_id)
        &&typeof comment.body==='string'&&comment.body.trim()
        &&(comment.id>latest.id&&Date.parse(comment.created_at)>=at
          ||comment.id<latest.id&&Date.parse(comment.created_at)<=at));
      return {ticket,latest,replies};
    }
    const replyText=value=>String(value??'').replace(/\r\n?/g,'\n').trim();
    function recordedReply(){
      const evidence=publicReplyEvidence(),anchor=replyIncomingId();
      if(!evidence||evidence.latest.id!==anchor
          ||!options.delivery_deferred&&options.context.incoming_id!=null&&options.context.incoming_id!==anchor)return null;
      const match=evidence.replies.find(comment=>comment.id>anchor&&replyText(comment.body)===replyText(draftText(0)));
      return match?{mode:options.context.sms?.applicable?'sms_reply':'email_reply',source:'zendesk_readback',comment_id:match.id}:null;
    }
    // History is display-only. A real public reply may precede a follow-up
    // or use different wording. Neither is a receipt for the current draft.
    function replyHistory(){
      const evidence=publicReplyEvidence();
      const comment=evidence?.replies.reduce((last,row)=>!last||row.id>last.id?row:last,null);
      if(comment){
        const when=new Date(comment.created_at).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
        return {when,followedUp:comment.id<evidence.latest.id,different:replyText(comment.body)!==replyText(draftText(0))};
      }
      // The conversation preview is bounded. A verified comment can also be
      // known from the journal, which has no authoritative send timestamp.
      const actor=options?.context.actor?.id,requester=options?.context.requester?.id;
      if(!Number.isSafeInteger(actor)||actor<=0||!Number.isSafeInteger(requester)||requester<=0||actor===requester)return null;
      const receipt=savedActions.find(row=>row.ticket_id===boundView.ticket&&row.state==='confirmed'
        &&isReply(row.mode)&&row.public===true&&row.ticket_update_verified===true
        &&Number.isSafeInteger(row.comment_id)&&row.comment_id>0
        &&row.context?.actor?.id===actor&&row.context?.requester?.id===requester);
      return receipt?{different:replyText(receipt.selection?.body??receipt.body)!==replyText(draftText(0))}:null;
    }
    const reviewedNoteInstead=()=>{
      const follow=root.TicketMerge?.currentFor(boundView?.ticket)?.follow_up;
      return follow?.state==='done'&&typeof follow.request_id==='string'&&follow.request_id
        &&follow.kind==='internal_note'&&follow.submitted_mode==='internal_note'
        &&follow.request_id===current().draftRequestId&&typeof follow.draft_version==='string'
        &&follow.draft_version===current().draftVersion&&!current().draftHasEdits&&savedActions.some(row=>row.state==='confirmed'
          &&row.ticket_id===boundView.ticket&&row.mode==='internal_note'&&row.approval_id===follow.submission_id&&row.body===draftText(1));
    };
    const replyNeedsVerification=()=>usableReply()&&!sentReply()&&!reviewedNoteInstead();
    // Ticket resolution is separate from delivery of this exact draft. Only
    // the completion view can use an assignee's response or different wording.
    function draftBlocksCompletion(){
      if(!replyNeedsVerification())return false;
      const view=current();
      if(!receiptsLoaded||pendingAction()||view.staleDraft||view.draftHasEdits
          ||output.querySelector('[data-unsaved-draft="true"],[data-edit-save-pending="true"],.copy-card textarea:not([hidden])')
          ||mergeHold()||root.TicketMerge?.pendingFor(boundView.ticket))return true;
      const evidence=publicReplyEvidence({includeAssignee:true});
      if(!evidence||!['solved','closed'].includes(evidence.ticket.status)
          ||evidence.ticket.incoming_id!=null)return true;
      return !evidence.replies.some(comment=>comment.id>evidence.latest.id);
    }
    const replyCheckPending=()=>replyNeedsVerification()&&!pendingAction()
      &&(!receiptsLoaded||optionsLoading||!options&&Boolean(optionsError));
    // Outbound delivery and ticket disposition are independent. An unavailable
    // SMS send must not hide reviewed disposition/status or internal-note actions.
    const externalReply=()=>Boolean(options&&!replyAllowed()&&usableReply()&&!sentReply()&&!pendingAction());
    const message=()=>{
      if(mode==='fields_only')return '';
      return draftText(isReply(mode)?0:1);
    };
    const modeHint=()=>mode==='sms_reply'?'SMS selected. Review the verified phone number and exact message before approving. Handset delivery is not guaranteed.':mode==='fields_only'?'Only disposition, assignment and status selections will be updated. Neither draft will be posted.':mode==='email_reply'
      ? noReply(draftText(0))||!draftText(0).trim()?'This draft has no sendable customer reply. Choose internal note or disposition/status only.':'Customer reply selected. You’ll review the recipients before sending.'
      : replyIntent(draftText(0)).reason==='held'?'Customer reply is held. Internal note is selected; status stays unchanged unless you choose otherwise.'
      : replyIntent(draftText(0)).reason==='empty'?'No customer reply draft is available. Internal note is selected.'
      : assignedMergeNote()?'Private note only. The other agent keeps this ticket. No customer reply will be sent.'
      : noReply(draftText(0))?'No customer reply is needed for this draft. Internal note is selected.'
      : !replyAllowed()?'Customer delivery could not be verified. Internal note is selected; no customer reply can be sent from here.'
      :'Only the internal note will be posted. The customer reply will not be sent.';
    const status=()=>options?.context.schema.statuses.find(s=>String(s.id)===statusChoice);
    const followUpRequired=()=>Boolean(output.querySelector(':scope > [data-follow-up-required]'));
    const waiting=()=>Boolean(output.querySelector(':scope > [data-ticket-waiting]'));
    const needsStatusChoice=()=>followUpRequired()||waiting();
    const statusPrompt=()=>followUpRequired()
      ?'Follow-up required. Choose a ticket status in Disposition before reviewing this reply.'
      :waiting()?'Waiting. Choose a ticket status in Disposition before review.'
      :'Choose the appropriate Solved status in Disposition before reviewing this reply.';
    function defaultReplyStatus(){
      if(statusExplicit||!options)return;
      statusChoice='unchanged';
      if(!isReply(mode)||needsStatusChoice())return;
      // Sam's normal reply lifecycle is one reviewed reply + Solved update.
      // Never issue a second solve later: a new inbound owns its Open state.
      const statuses=options.context.schema.statuses;
      const solved=statuses.filter(row=>row.active&&row.status_category==='solved');
      if(solved.length===1)statusChoice=String(solved[0].id);
      else if(!statuses.length)statusChoice='solved';
    }
    const replyStatusRequired=()=>isReply(mode)&&!statusExplicit&&statusChoice==='unchanged';
    const contactRequired=field=>field.editable&&/\bdisposition(?:\s+point\s+of)?\s+contact\b/i.test(field.title);
    function branch(){
      const schema=options.context.schema,values={...options.values,...edits};
      const fields=new Map(schema.fields.map(f=>[String(f.id),f]));
      const childIds=new Set(schema.conditions.flatMap(c=>c.child_fields.map(v=>String(v.id))));
      const visible=new Set([...fields.keys()].filter(id=>!childIds.has(id)));
      const required=new Set(),category=status()?.status_category||options.system_values.status,customStatus=status()?.id||options.system_values.custom_status_id;
      for(const id of visible)if(fields.get(id).required&&category==='solved')required.add(id);
      for(let i=0;i<=fields.size;i++){
        const size=visible.size;
        for(const c of schema.conditions){
          const id=String(c.parent_field_id);if(!visible.has(id))continue;
          const type=fields.get(id)?.type;
          const value=type==='status'?(status()?.status_category||options.system_values.status):type==='custom_status'?(status()?.id||options.system_values.custom_status_id):type==='tickettype'?options.system_values.type:type==='priority'?options.system_values.priority:values[id];
          if(Array.isArray(value)?value.includes(c.value):value===c.value)for(const child of c.child_fields){
            visible.add(String(child.id));const rule=child.required_on_statuses||{};
            if(child.is_required&&(rule.type==='ALL_STATUSES'||rule.type==='SOME_STATUSES'&&((rule.statuses||[]).includes(category)||(rule.custom_statuses||[]).includes(customStatus))))required.add(String(child.id));
          }
        }
        if(visible.size===size)break;
      }
      for(const id of visible)if(contactRequired(fields.get(id)))required.add(id);
      return {values,visible,required};
    }
    function missingFields(){
      if(!options)return [];
      const {values,visible,required}=branch();
      const missing=options.context.schema.fields.filter(field=>{
        const id=String(field.id);if(!visible.has(id)||!required.has(id))return false;
        let value=values[id];
        if(field.system){
          const type=field.type;
          if(['description','subject'].includes(type)||type==='date'&&options.system_values.type!=='task')return false;
          const key=({assignee:'assignee_id',group:'group_id',tickettype:'type',date:'due_at'})[type]||type;
          const assignment=assignmentEdit||options.context.assignment?.current||{};
          value=['assignee','group'].includes(type)&&key in assignment?assignment[key]:options.system_values[key];
        }
        if(value==null||value===false||typeof value==='string'&&!value.trim()||Array.isArray(value)&&!value.length)return true;
        if(field.type==='tagger')return !field.options.some(option=>option.value===value);
        if(field.type==='multiselect')return !Array.isArray(value)||value.some(v=>!field.options.some(option=>option.value===v));
        return false;
      });
      if(assignmentPendingUser!==null)missing.push({id:'assignment-team',title:'Team for selected assignee'});
      if(mode==='sms_reply'&&(!smsProvider||smsProvider!==smsProviderKey()))missing.push({id:'sms-provider',title:'SMS provider'});
      return missing;
    }
    function selection(){
      const {visible}=branch(),fields={};
      for(const [id,value] of Object.entries(edits))if(visible.has(id)&&JSON.stringify(value)!==JSON.stringify(options.values[id]))fields[id]=value;
      const chosen=status();
      return {mode,body:message(),status:chosen?.status_category||(statusChoice==='unchanged'?'unchanged':statusChoice),custom_status_id:chosen?.id??null,fields,
        ...(mode==='sms_reply'?{sms_provider:smsProvider}:{}),
        ...(mode==='sms_reply'&&options.context.sms?.merged_author_id?{merged_sms:{
          incoming_id:current().draftIncomingId,merged_author_id:options.context.sms.merged_author_id,
          requester_id:options.context.requester.id}}:{}),
        ...(assignmentEdit?{assignment:{...assignmentEdit}}:{}),
        ...(attachments.length?{attachment_ids:attachments.map(v=>v.id)}:{})};
    }
    function closeReview(){stopProgress();if(reviewDialog.open)reviewDialog.close();reviewDialog.replaceChildren();reviewDialog.removeAttribute('aria-busy');}
    function closeSettings(focus=false){
      if(!settingsDialog)return;
      closeChoice?.();
      if(settingsDialog.open)settingsDialog.close();
      if(actionRow)panel?.querySelector('[data-ticket-dock-actions]')?.append(actionRow);
      const recovery=panel?.querySelector('[data-ticket-verify]');
      if(recovery)panel.querySelector('[data-ticket-dock-actions]').append(recovery);
      const line=panel?.querySelector('[data-submit-status]');
      if(line)panel.querySelector('.ticket-dock-details').append(line);
      if(focus&&selected(boundView))panel?.querySelector('[data-ticket-disposition]')?.focus({preventScroll:true});
    }
    function openSettings(){
      if(!panel||panel.hidden||!selected(boundView)||busy||completed)return;
      panel.querySelector('.ticket-dock-details').open=false;
      if(actionRow)settingsDialog.querySelector('.ticket-disposition-footer').append(actionRow);
      settingsDialog.querySelector('.ticket-disposition-footer').append(panel.querySelector('[data-ticket-verify]'));
      settingsDialog.querySelector('.ticket-disposition-scroll').prepend(panel.querySelector('[data-submit-status]'));
      if(!settingsDialog.open)settingsDialog.showModal();
      settingsDialog.querySelector('[data-disposition-close]')?.focus({preventScroll:true});
      maybeAutofillDisposition();
    }
    function completion(value,category='solved',preserve=false){
      if(!panel)return;
      // Zendesk merge closure/status is not completion of its reply task.
      // Keep the exact submission controls and unsent drafts while that handoff
      // is pending, even when the destination was already Solved beforehand.
      if(value&&root.TicketMerge?.pendingFor(boundView.ticket)){value=false;preserve=true;}
      // Ticket completion follows Zendesk status, not whether an old local
      // draft was sent. Actual uncertain attempts still block via refreshStatus
      // and show(); completion never manufactures a delivery/posting receipt.
      const wasCompleted=completed;completed=value;
      if(value)unsentReplyNotice(null);
      completionPresentation(value,category);
      panel.classList.toggle('ticket-submit-completed',value);
      panel.querySelector('h3').textContent=value?'✓ Done':'Disposition & submit';
      panel.querySelector('.ticket-submit-header p').textContent=value?`${category==='closed'?'Closed':'Solved'} in Zendesk. This ticket is complete.`:'Choose how to finish this ticket. You stay in control of the final action.';
      panel.querySelector('[data-submit-options]').hidden=value;
      panel.querySelector('[data-submit-load]').hidden=value;
      panel.querySelector('[data-next-open]').hidden=!value;
      panel.querySelector('[data-ticket-disposition]').hidden=value;
      if(actionRow)actionRow.hidden=value;
      if(value){
        approval=null;closeReview();closeSettings();
        if(!wasCompleted)panel.querySelector('[data-submit-status]').textContent='No further submission is needed. You can move on to an open ticket.';
      }else if(wasCompleted&&!pendingAction()){
        if(!preserve){options=null;edits={};panel.querySelector('[data-submit-options]').replaceChildren();}
        // A reopened/unavailable status clears completion, not a verified
        // earlier write. Retain only a receipt matching this exact draft (or
        // a status-only update), without restoring approval or sendability.
        const receipt=savedActions.find(row=>row.ticket_id===boundView.ticket&&row.state==='confirmed'
          &&row.context&&row.plan&&(row.mode==='fields_only'||(row.selection?.body??row.body)===draftText(isReply(row.mode)?0:1)));
        if(receipt)show(receipt,boundView);
        else panel.querySelector('[data-submit-status]').textContent=preserve
          ?'Check the Zendesk thread before sending this draft.'
          :'Load the current ticket details before making any further changes.';
      }
    }
    function completionPresentation(value,category){
      if(!selected(boundView))return;
      let banner=output.querySelector('[data-ticket-completion]');
      if(!value){
        banner?.remove();delete output.dataset.ticketComplete;delete output.dataset.showCompletedDrafts;return;
      }
      if(!banner){
        banner=make('section');banner.className='ticket-completion';banner.dataset.ticketCompletion=boundView.ticket;
        const status=make('div');status.setAttribute('role','status');
        status.append(make('h2','✓ Ticket complete'),make('p'));banner.append(status);
        const history=make('p','Previous drafts are kept for reference. Ticket status does not confirm that a draft was sent, a note was posted or a merge was performed.');
        history.className='ticket-completion-history';history.hidden=true;banner.append(history);
        const toggle=make('button');toggle.type='button';toggle.className='secondary';toggle.setAttribute('aria-expanded','false');
        toggle.addEventListener('click',()=>{
          if(!completed||!selected(boundView)||!banner.isConnected)return;
          const expanded=output.dataset.showCompletedDrafts!=='true';
          output.dataset.showCompletedDrafts=String(expanded);history.hidden=!expanded;
          toggle.setAttribute('aria-expanded',String(expanded));toggle.textContent=expanded?'Hide previous drafts':'View previous drafts & context';
        });
        toggle.textContent='View previous drafts & context';banner.append(toggle);output.prepend(banner);
      }
      const label=category==='closed'?'Closed':'Solved';
      const text=`Ticket #${boundView.ticket} · ${label} in Zendesk. No further submission is needed.`;
      const detail=banner.querySelector('[role="status"] p');if(detail.textContent!==text)detail.textContent=text;
      const history=banner.querySelector('.ticket-completion-history');
      const historyText=replyNeedsVerification()
        ?'Zendesk shows a public reply after the latest customer message. The draft below is for reference. Router has not confirmed that this exact draft was sent.'
        :'Previous drafts are kept for reference. Ticket status does not confirm that a draft was sent, a note was posted or a merge was performed.';
      if(history.textContent!==historyText)history.textContent=historyText;
      output.dataset.ticketComplete='true';
    }
    // Status alone cannot settle an unanswered draft. Keep the draft visible
    // until there is evidence of an answer or no public reply is needed.
    function unsentReplyNotice(category){
      let banner=output.querySelector('[data-ticket-reply-unsent]');
      let checking=output.querySelector('[data-ticket-reply-checking]');
      if(!category||!panel||!selected(boundView)||pendingAction()||sentReply()){banner?.remove();checking?.remove();return;}
      if(replyCheckPending()){
        banner?.remove();
        if(!checking){checking=make('section');checking.className='ticket-draft-saved';checking.dataset.ticketReplyChecking=boundView.ticket;
          checking.setAttribute('role','status');checking.append(make('strong'),make('p'));output.prepend(checking);}
        const blocker=receiptsError||(!options?optionsError:'');
        const title=blocker?'Reply verification unavailable':'Checking saved reply status';
        const text=blocker+' '+(blocker?'No resend is authorized by a missing check.':'Loading this ticket’s saved submission and public-reply evidence. This does not mean the reply was not sent.');
        if(checking.querySelector('strong').textContent!==title)checking.querySelector('strong').textContent=title;
        if(checking.querySelector('p').textContent!==text.trim())checking.querySelector('p').textContent=text.trim();
        return;
      }
      checking?.remove();
      if(!banner){
        banner=make('section');banner.className='ticket-completion';
        banner.append(make('h2'),make('p'));output.prepend(banner);
      }
      banner.dataset.ticketReplyUnsent=boundView.ticket;
      const label=category==='closed'?'Closed':'Solved';
      const history=replyHistory();
      banner.classList.toggle('ticket-completion-unsent',!history);
      banner.toggleAttribute('data-ticket-reply-history',Boolean(history));
      banner.setAttribute('role',history?'status':'alert');
      const title=history?`${label} in Zendesk · You already replied`:`⚠ ${label} in Zendesk · Current draft not verified`;
      const recorded=history?`Zendesk recorded your public reply${history.when?' on '+history.when:''}.`:'';
      const text=history?recorded+(history.followedUp?' The customer followed up.':'')
        +(history.different?' This draft has different wording.':' Router can’t confirm this draft for the current message.')
        +' Check the thread before sending anything else.'
        :`Router can’t confirm whether this draft was sent on ticket #${boundView.ticket}. Check the Zendesk thread before sending another reply.`;
      const heading=banner.querySelector('h2'),detail=banner.querySelector('p');
      if(heading.textContent!==title)heading.textContent=title;
      if(detail.textContent!==text)detail.textContent=text;
      if(output.firstElementChild!==banner)output.prepend(banner);
    }
    function refreshStatus(){
      // Live ticket status is not proof that an uncertain write succeeded.
      if(!panel||!selected(boundView)||busy)return;
      if(pendingAction()||uncertainStates.includes(approval?.state)){unsentReplyNotice(null);refreshActions();return;}
      // The independently loaded same-ticket form also carries verified
      // status. A not-yet-populated sidebar cache must not erase its warning.
      // Explicit stale/unavailable cache results still take precedence.
      const ticket=current().ticketStatus||(options?{status:options.context.ticket_status}:null);
      const resolved=Boolean(ticket&&!ticket.stale&&!ticket.unavailable&&['solved','closed'].includes(ticket.status));
      const withheld=resolved&&draftBlocksCompletion();
      // A newly resolved status still retires a review prepared against the
      // old state, even while the unsent reply blocks completion. A ready
      // approval prepared after that status is the recovery send itself.
      if(resolved&&withheld&&reviewDialog.open
          &&(approval?.state!=='ready'||approval.context?.ticket_status!==ticket.status)){approval=null;closeReview();}
      completion(resolved&&!withheld,ticket?.status,withheld);
      unsentReplyNotice(withheld?ticket.status:null);
      refreshActions();
    }
    function draftDeliveryState(){
      const modes={'customer-reply':['email_reply','sms_reply'],'internal-note':['internal_note']};
      return {ticket:boundView?.ticket,
        loading:replyCheckPending()&&!receiptsError&&!optionsError,
        confirmed:Object.keys(modes).filter(field=>modes[field].some(kind=>sentAction(kind))),
        unconfirmed:Object.keys(modes).filter(field=>savedActions.some(row=>modes[field].includes(row.mode)
          &&uncertainStates.includes(row.state)&&!earlierSMS(row)
          &&(row.selection?.body??row.body)===draftText(field==='customer-reply'?0:1)))};
    }
    function refreshActions(){
      if(!panel||!selected(boundView))return;
      if(pendingMergeRefresh&&selected(boundView)&&!busy&&!optionsLoading&&!attachmentBusy&&!dispositionRecovering
          &&!current().busy&&!current().staleDraft&&!pendingAction()&&approval?.state!=='ready'){
        pendingMergeRefresh=null;void load({preserveSelections:true,requireSameIdentity:Boolean(options)});return;
      }
      if(completed){
        const ticket=current().ticketStatus;
        const category=ticket&&!ticket.stale&&!ticket.unavailable?ticket.status:options?.context.ticket_status;
        if(['solved','closed'].includes(category)&&!draftBlocksCompletion())completion(true,category);
      }
      // Report the independently verified ticket status even when the saved
      // write still needs verification. Do not mark that write complete, hide
      // its draft/blocker, or enable another submission on status alone.
      const ticket=current().ticketStatus;
      const resolvedStatus=ticket&&!ticket.stale&&!ticket.unavailable&&['solved','closed'].includes(ticket.status)
        ?ticket.status:null;
      const pending=pendingAction();
      const priorSMS=earlierSMS(pending);
      let statusBanner=output.querySelector('[data-ticket-current-status]');
      if(pending&&resolvedStatus){
        if(!statusBanner){statusBanner=make('section');statusBanner.className='ticket-completion';statusBanner.dataset.ticketCurrentStatus=boundView.ticket;statusBanner.setAttribute('role','status');statusBanner.append(make('h2'),make('p'));output.prepend(statusBanner);}
        const label=resolvedStatus==='closed'?'Closed':'Solved';
        const title=`✓ Ticket marked ${label}`;
        const text=`Ticket #${boundView.ticket} is ${label} in Zendesk. This confirms the ticket status, not whether the saved submission succeeded. Verify the saved attempt before resending or submitting again.`;
        if(statusBanner.querySelector('h2').textContent!==title)statusBanner.querySelector('h2').textContent=title;
        if(statusBanner.querySelector('p').textContent!==text)statusBanner.querySelector('p').textContent=text;
      }else statusBanner?.remove();
      // Keep failed/uncertain outcomes above the copyable draft after the
      // approval closes, during live refreshes, and when saved work reopens.
      const related=savedActions.filter(row=>row.ticket_id===boundView?.ticket
        &&(row.mode==='fields_only'||(row.selection?.body??row.body)===draftText(isReply(row.mode)?0:1))
        &&(!isReply(row.mode)||!options||row.context?.incoming_id===options.context.incoming_id));
      // An uncertain write blocks another submission, not a new draft.
      const outcome=pending||related.find(row=>uncertainStates.includes(row.state))
        ||(related[0]?.state==='stale'&&related[0].blocker?related[0]:null);
      let outcomeBanner=output.querySelector('[data-ticket-submission-outcome]');
      if(outcome&&!completed){
        if(!outcomeBanner){outcomeBanner=make('section');outcomeBanner.className='ticket-draft-saved';outcomeBanner.dataset.ticketSubmissionOutcome='';outcomeBanner.setAttribute('role','status');outcomeBanner.append(make('strong'),make('p'));output.prepend(outcomeBanner);}
        const action=outcome.mode==='sms_reply'?'SMS reply':outcome.mode==='email_reply'?'Customer reply':outcome.mode==='internal_note'?'Internal note':'Disposition/status update';
        const title=outcome.ticket_update_attempted===false?'SMS not sent · Setup needs attention':outcome.state==='stale'?'Submission not completed':outcome.ticket_update_verified&&outcome.mode==='sms_reply'?'Reply saved · SMS handoff unconfirmed':`${action} submission unconfirmed`;
        const earlier=(outcome.selection?.body??outcome.body)!==draftText(isReply(outcome.mode)?0:1)&&outcome.mode!=='fields_only';
        const text=(priorSMS?'Earlier SMS: ':earlier?'An earlier submission on this ticket needs verification before you submit again. ':'')+(outcome.blocker||`We haven’t confirmed whether this saved ${action.toLowerCase()} submission succeeded. Verify this saved attempt before making another submission. Do not resend.`);
        outcomeBanner.toggleAttribute('data-earlier-sms',priorSMS);
        if(outcomeBanner.querySelector('strong').textContent!==title)outcomeBanner.querySelector('strong').textContent=title;
        if(outcomeBanner.querySelector('p').textContent!==text)outcomeBanner.querySelector('p').textContent=text;
      }else outcomeBanner?.remove();
      // Status leads; the independent submission warning remains directly below.
      if(statusBanner?.isConnected&&output.firstElementChild!==statusBanner)output.prepend(statusBanner);
      let smsBlocker=output.querySelector('[data-ticket-sms-blocker]');
      const sms=options?.context.sms;
      const needsRoute=externalReply()&&!modeExplicit&&!completed&&!current().staleDraft;
      const checking=needsRoute&&options.delivery_deferred;
      const routeReason=checking?options.delivery_error||'Checking customer delivery. No message will be sent by a status change.'
        :needsRoute?(sms?.applicable?sms.reason:options.context.email?.reason)||'Customer delivery could not be verified.':'';
      if(sms?.applicable&&!sms.allowed&&!sms.deferred&&mode==='sms_reply'&&!sentReply()){
        if(!smsBlocker){smsBlocker=make('p');smsBlocker.dataset.ticketSmsBlocker='';smsBlocker.className='ticket-submit-hint';smsBlocker.setAttribute('role','status');output.prepend(smsBlocker);}
        const text='SMS sending is not currently verified in Router: '+sms.reason+' Disposition and status updates are still available.';if(smsBlocker.textContent!==text)smsBlocker.textContent=text;
      }else smsBlocker?.remove();
      const sent=options&&sentReply(),duplicate=options&&mode!=='fields_only'&&(isReply(mode)?sentReply():sentAction(mode));
      const notice=panel.querySelector('[data-submit-sent]');
      notice.hidden=!sent||completed;
      notice.textContent=sent?(sent.source==='zendesk_readback'?'✓ Matching public reply recorded in this Zendesk ticket. Delivery and attachments are not verified by this check. Do not resend.':sent.mode==='sms_reply'?'✓ SMS reply recorded in Zendesk. Delivery is not verified. Finish with disposition/status only; do not resend.':'✓ Reply already sent, recorded in Zendesk. This does not mean the ticket is solved. Finish with disposition/status only; the reply will not be sent again.') :'';
      const modeSelect=panel.querySelector('[aria-label="What to submit"]');
      const providerSelect=panel.querySelector('[data-sms-provider]');
      if(providerSelect){
        providerSelect.parentElement.hidden=mode!=='sms_reply';
        const disabled=mode!=='sms_reply'||!options.context.sms?.allowed;if(providerSelect.disabled!==disabled)providerSelect.disabled=disabled;
      }
      const providerDetails=panel.querySelector('[data-sms-provider-details]');
      if(providerDetails)providerDetails.hidden=mode!=='sms_reply';
      if(modeSelect)for(const choice of modeSelect.options){
        const disabled=choice.value==='email_reply'?!options.context.email.allowed||!usableReply()||Boolean(sentReply())
          :choice.value==='sms_reply'?!options.context.sms?.allowed||!usableReply()||Boolean(sentReply())
          :choice.value==='internal_note'?Boolean(sentAction('internal_note')):false;
        // Rewriting even an unchanged disabled attribute can dismiss macOS's
        // native menu during a background refresh, consuming the first choice.
        if(choice.disabled!==disabled)choice.disabled=disabled;
      }
      panel.hidden=false;
      if(externalReply()&&!modeExplicit&&mode==='internal_note'){
        mode='fields_only';const choice=panel.querySelector('[aria-label="What to submit"]');if(choice)choice.value=mode;
        const hint=panel.querySelector('.ticket-submit-mode-hint');if(hint)hint.textContent=modeHint();
      }
      const view=current(),held=mergeHold(),blocked=Boolean(view.busy || view.staleDraft || held);
      // Never present the old form as a submission path on a merged-away ticket.
      // Uncertain writes still need their original verification controls.
      const sourceClosed=root.TicketMerge?.currentFor(view.ticket)?.selection.source_ticket_id===view.ticket;
      panel.hidden=Boolean(sourceClosed&&!pendingAction()&&!receiptsError&&!busy);
      if(panel.hidden&&settingsDialog?.open)closeSettings();
      // An approval for the earlier message is not approval for the new reply.
      // Keep verification of attempted writes available; never interrupt a send.
      if(view.staleDraft && !busy && !pendingAction()){
        if(approval?.state==='ready'){++version;approval=null;}
        closeReview();closeSettings();
      }
      const summary=panel.querySelector('.ticket-submit-header p');
      summary.title=routeReason;
      const modeHintNode=panel.querySelector('.ticket-submit-mode-hint');
      if(modeHintNode)modeHintNode.textContent=(options?.delivery_deferred&&!modeExplicit
        ?'Checking reply type. You can choose Internal note or Disposition/status only now. '
        :!modeExplicit&&isReply(mode)?'Selected from the reply draft and verified delivery. You can change this before review. ':'Your selection stays in place. ')+modeHint();
      if(!completed)summary.textContent=pending&&resolvedStatus?`Ticket marked ${resolvedStatus==='closed'?'Closed':'Solved'} · Saved submission needs verification`:view.staleDraft?(view.unverifiedDraft?'Draft saved · Message match unconfirmed':'New customer reply · Draft needed'):priorSMS?'Sending paused · Earlier SMS unconfirmed':options
        ?needsRoute?(checking&&!options.delivery_error?'Checking reply delivery…':(sms?.applicable?'SMS':'Reply')+' unavailable · See Disposition')
        :`${mode==='sms_reply'?'SMS reply':mode==='email_reply'?'Customer reply':mode==='fields_only'?'Disposition/status only':'Internal note'} · ${statusChoice==='unchanged'?'status stays '+options.context.ticket_status:'proposed status: '+(status()?.agent_label||statusChoice)}`
        :optionsLoading?'Loading ticket controls. Saved reply status is checked separately.':'Ticket controls unavailable · Retry details in Disposition.';
      const recovery=panel.querySelector('[data-ticket-verify]');
      recovery.hidden=!pendingAction();recovery.disabled=busy||Boolean(view.busy);
      recovery.textContent=verifying?'Verifying saved attempt…':priorSMS?'Verify earlier SMS':'Verify submission outcome';
      const deliveryRetry=panel.querySelector('[data-delivery-retry]');if(deliveryRetry)deliveryRetry.disabled=deliveryLoading||busy||completed;
      const suggest=panel.querySelector('[data-disposition-suggest]');
      if(suggest)suggest.disabled=optionsLoading||dispositionLoading||dispositionRecovering||busy||completed||Boolean(view.busy||view.staleDraft)||Boolean(pendingAction());
      const dispositionButton=panel.querySelector('[data-ticket-disposition]');
      dispositionButton.disabled=busy;
      dispositionButton.textContent='Disposition';
      const hint=panel.querySelector('[data-submit-pending]');
      const updated=panel.dataset.mergedDraft===view.draftRequestId&&Boolean(view.draftRequestId);
      hint.hidden=completed||(!blocked&&!view.sourceSaving&&!updated);
      if(held?.progressId)root.TicketMerge.progress(hint,held.progressId);
      else hint.textContent=held?held.message:view.staleDraft?(view.unverifiedDraft?'The saved revision could not be matched to this message. Submission is paused.':'A new customer reply arrived. Draft a reply to the new message before reviewing a submission.'):blocked?'Your draft is still being updated. You can choose ticket options now; review becomes available when the draft is ready.'
        :updated&&!view.sourceSaving?'Updated drafts loaded. Review the new text before submitting. Nothing was sent.'
        :'Future-use save continues separately. You can review and submit this draft now.';
      for(const control of panel.querySelectorAll('[data-submit-options] select,[data-submit-options] input,[data-submit-options] textarea')){
        if(optionsLoading){
          if(control.dataset.optionsDisabled===undefined)control.dataset.optionsDisabled=String(control.disabled);
          control.disabled=true;
        }else if(control.dataset.optionsDisabled!==undefined){
          control.disabled=control.dataset.optionsDisabled==='true';delete control.dataset.optionsDisabled;
        }
      }
      const button=panel.querySelector('[data-submit-prepare]');
      if(button){
        const missing=missingFields();
        const assignmentRequired=missing.some(field=>['assignee','group'].includes(field.type));
        const assignment=panel.querySelector('[data-submit-assignment]');
        if(assignmentRequired&&assignment)assignment.open=true;
        for(const type of ['assignee','group']){
          const control=panel.querySelector(`input[aria-label="${type==='assignee'?'Assignee':'Team'}"]`);
          if(control)control.setAttribute('aria-required',String(missing.some(field=>field.type===type)));
        }
        const invalidReply=isReply(mode)&&!usableReply();
        const textFilesPending=mode==='sms_reply'&&attachments.some(item=>!item.content_url);
        button.disabled=!options||completed||blocked||busy||optionsLoading||attachmentBusy||textFilesPending||missing.length>0||replyStatusRequired()||invalidReply||Boolean(duplicate)||Boolean(pendingAction());
        button.hidden=Boolean(pendingAction());
        button.textContent=preparing?'Preparing review…':isReply(mode)&&(status()?.status_category==='solved'||statusChoice==='solved')?'Review reply & solve':'Review submission';
        if(!preparing&&needsRoute&&mode==='fields_only')button.textContent='Review status only';
        const hint=panel.querySelector('[data-submit-review-hint]');
        if(hint){
          hint.textContent=held?held.message:pendingAction()?'Verify the saved attempt before making another submission.':view.staleDraft?(view.unverifiedDraft?'Message match unconfirmed · Submission paused.':'New customer reply · Draft reply before submitting.'):duplicate?'Already recorded. Choose disposition/status only; do not resend.':optionsLoading?'Loading ticket details. Nothing sent or posted.':!options?'Ticket details are unavailable. Retry ticket details before review.':invalidReply?'This draft has no sendable customer reply. '+(attachments.length||attachmentBusy?'Remove customer attachments before choosing an internal note or status-only action.':'Choose internal note or disposition/status only.'):replyStatusRequired()?statusPrompt():missing.length?`Complete before review: ${missing.map(field=>field.title).join(', ')}.`+(missing.some(field=>field.type==='assignee')?' Choose an assignee to solve this ticket.':''):'Review first. Nothing changes yet.';
          hint.dataset.attention=String(Boolean(blocked||duplicate||pendingAction()||invalidReply||replyStatusRequired()||!options&&!optionsLoading||missing.length&&!optionsLoading));
          if(textFilesPending){hint.textContent='Upload the selected files for text review before reviewing the reply.';hint.dataset.attention='true';}
          if(needsRoute&&!blocked&&!missing.length&&!optionsLoading){
            hint.textContent=routeReason;hint.dataset.attention='true';
          }
          button.title=hint.textContent;
        }
      }
      onDraftStatus(draftDeliveryState());
      maybeAutofillDisposition();
      scheduleDeliveryCheck();
    }
    function confirmed(result,view){
      if(result.state!=='confirmed'||!selected(view))return;
      // Navigation is separate from the write result; a navigation failure must
      // never turn a confirmed submission into an uncertain/retryable action.
      Promise.resolve().then(()=>onConfirmed(result,view)).catch(()=>{});
    }
    function reviewBusy(value){for(const button of reviewDialog.querySelectorAll('button'))button.disabled=value;}
    function invalidate(){
      ++version;if(!pendingAction())approval=null;closeReview();
      // Draft edits can change whether a customer reply still needs sending;
      // re-evaluate a withheld or restored completion immediately.
      if(!busy&&(completed?replyNeedsVerification():true))refreshStatus();
      if(panel&&!busy&&!completed&&!pendingAction()){
        // Preserve valid operator choices, but an old public choice cannot
        // authorize a newly held/private placeholder. Staged files stay intact
        // and block review until removed; never silently attach them to a note.
        if(isReply(mode)&&!usableReply()&&!attachments.length&&!attachmentBusy)modeExplicit=false;
        if(options&&!optionsLoading&&!modeExplicit&&!attachments.length&&!attachmentBusy&&selected(boundView)){
          let next=replyAllowed()&&usableReply()&&!sentReply()?replyMode():usableReply()?'fields_only':'internal_note';
          if(sentAction(next))next='fields_only';
          if(next!==mode){mode=next;defaultReplyStatus();refreshReplyControls();renderFields();renderAttachments();}
        }
        panel.querySelector('[data-submit-review]').replaceChildren();
        panel.querySelector('[data-submit-status]').textContent='Review the latest text and selections before submitting.';
        const hint=panel.querySelector('.ticket-submit-mode-hint');if(hint)hint.textContent=modeHint();
      }
      refreshActions();
    }
    function openPreparing(view){
      closeSettings();
      reviewView=view;reviewDialog.replaceChildren();reviewDialog.setAttribute('aria-busy','true');
      const header=make('header');header.className='ticket-submit-modal-header';const titles=make('div');
      const title=make('h2','Preparing submission review…');title.id='ticket-submit-review-title';
      const description=make('p',`Ticket #${view.ticket} · Checking current Zendesk details. Nothing has been sent.`);description.id='ticket-submit-review-description';
      titles.append(title,description);const close=make('button','Back to edit');close.type='button';close.className='secondary';close.addEventListener('click',invalidate);header.append(titles,close);
      const progress=make('p');progress.className='ticket-submit-modal-scroll';progress.setAttribute('role','status');
      reviewDialog.append(header,progress);if(!reviewDialog.open)reviewDialog.showModal();close.focus({preventScroll:true});
      startProgress(progress,'Verifying the ticket, recipients and exact submission before approval…');
    }
    function openReview(result,view){
      stopProgress();reviewView=view;reviewDialog.replaceChildren();reviewDialog.removeAttribute('aria-busy');
      const header=make('header');header.className='ticket-submit-modal-header';const titles=make('div');
      const title=make('h2',result.mode==='sms_reply'?'Review SMS reply':result.mode==='email_reply'?'Review customer reply':result.mode==='fields_only'?'Review ticket changes':'Review internal note');title.id='ticket-submit-review-title';
      const description=make('p',`Ticket #${result.ticket_id} · ${result.context.subject}`);description.id='ticket-submit-review-description';
      description.title=description.textContent;
      titles.append(title,description);const close=make('button','Close');close.type='button';close.className='secondary';close.autofocus=true;close.setAttribute('aria-label','Close submission review');close.addEventListener('click',closeReview);header.append(titles,close);
      const scroll=make('div');scroll.className='ticket-submit-modal-scroll';scroll.tabIndex=0;
      const unsentReply=result.mode==='fields_only'&&replyNeedsVerification();
      const solveWithoutReply=unsentReply&&['solved','closed'].includes(result.plan?.status);
      if(unsentReply){
        const warning=make('section');warning.className='ticket-submit-unsent-warning';warning.dataset.statusOnlyUnsentReply='';warning.setAttribute('role','alert');
        warning.append(make('strong','The saved customer reply has not been sent.'),
          make('p','This saves ticket changes only. The current customer reply will not be sent, and the internal-note draft will not be posted.'
            +(result.context.sms?.deferred||result.context.email?.deferred?' Customer delivery checks have not completed; the reply can still be sent after they finish.':'')));
        if(solveWithoutReply){
          const ackLabel=make('label');ackLabel.className='ticket-submit-unsent-ack';
          const ack=make('input');ack.type='checkbox';ack.dataset.submitUnsentAck='';
          ackLabel.append(ack,document.createTextNode(`I understand the customer reply will not be sent. ${result.plan.status==='closed'?'Close':'Solve'} without replying.`));
          warning.append(ackLabel);
        }
        scroll.append(warning);
      }
      const info=make('dl');info.className='ticket-submit-modal-summary';
      if(result.mode==='email_reply')for(const [label,items] of [['To',result.context.email?.to],['CC',result.context.email?.cc]])info.append(make('dt',label),make('dd',(items||[]).map(u=>`${u.name||''} <${u.email}>`).join(', ')||'None'));
      else if(result.mode==='sms_reply')info.append(make('dt','SMS provider'),make('dd',smsProviderLabel(result.selection.sms_provider)),make('dt','Text to'),make('dd',result.context.sms?.to),make('dt','Text from'),make('dd',result.context.sms?.sender));
      else info.append(make('dt','Action'),make('dd',result.mode==='fields_only'?'Disposition/status only · no message':'Private internal note · no customer reply'));
      const nextStatus=result.plan?.status;
      info.append(make('dt','Ticket status'),make('dd',nextStatus==='unchanged'?`Keep current (${result.context.ticket_status})`:nextStatus?.replace(/^./,s=>s.toUpperCase())||'Keep current'));
      if(result.plan?.assignment)info.append(make('dt','Assignee'),make('dd',result.plan.assignment.assignee_name),make('dt','Team'),make('dd',result.plan.assignment.group_name));
      else if(assignedMergeNote())info.append(make('dt','Assignment'),make('dd','Keep current agent and team'));
      for(const item of result.plan?.review_fields||[])info.append(make('dt',item.field),make('dd',labelText(item.value)));
      if(isReply(result.mode))info.append(make('dt',result.mode==='sms_reply'?'Files sent as links':'Attachments'),make('dd',result.plan?.attachments?.length?result.plan.attachments.map(v=>`${v.name} (${fileSize(v.size)})`).join('\n'):'None'));
      if(result.plan?.text_file_links?.length)info.append(make('dt','File access'),make('dd','Sent as download links, not MMS. Zendesk access rules apply; the recipient may need to sign in.'));
      scroll.append(info);
      if(result.body){const message=make('section');message.className='ticket-submit-modal-message';message.append(make('h3',isReply(result.mode)?'Exact reply':'Exact internal note'),make('pre',result.body));scroll.append(message);}
      const extra=make('details');extra.className='ticket-submit-modal-extra';extra.append(make('summary','More details'));
      extra.append(make('p',`Submitting as ${[result.context.actor?.name,result.context.actor?.email].filter(Boolean).join(' · ')}`));
      if(result.mode==='sms_reply'&&result.context.sms?.service_actor_id)extra.append(make('p','The SMS service connection manages the sending rule only. This ticket reply is authenticated as you.'));
      if(result.mode==='email_reply')extra.append(make('p','Internal followers: '+((result.context.email?.followers||[]).map(u=>`${u.name||''} <${u.email}>`).join(', ')||'None')));
      extra.append(make('p','Zendesk automations may notify participants. Review the exact text, recipients, disposition and status before approving.'));scroll.append(extra);
      const footer=make('footer');footer.className='ticket-submit-modal-footer';
      const back=make('button','Back to edit');back.type='button';back.className='secondary';back.addEventListener('click',()=>{closeReview();openSettings();});
      if(result.mode==='sms_reply')extra.append(make('p',result.context.sms?.route==='opendoor_webhook'
        ?'Zendesk API will send this exact message through Opendoor’s existing SMS service using a rule restricted to this approved action. A saved comment alone does not confirm sending. Do not resend after an uncertain result.'
        :'The approved Zendesk Text trigger sends this reply. A saved comment is not proof of SMS delivery. Do not resend after an uncertain result.'));
      const prefix=result.mode==='sms_reply'?'Send SMS':result.mode==='email_reply'?'Send reply':result.mode==='fields_only'?'Save changes':'Post internal note';
      const button=make('button',prefix+(nextStatus!=='unchanged'?` & mark ${nextStatus}`:''));button.type='button';button.dataset.submitApprove='';button.addEventListener('click',submit);
      if(solveWithoutReply){
        // Solving or closing while the current customer reply is unsent needs
        // an explicit acknowledgment in this review, never a default click.
        button.disabled=true;
        const ack=scroll.querySelector('[data-submit-unsent-ack]');
        ack?.addEventListener('change',()=>{button.disabled=!ack.checked;});
      }
      const progress=make('p');progress.dataset.submitProgress='';progress.setAttribute('role','status');progress.hidden=true;
      footer.append(progress,back,button);reviewDialog.append(header,scroll,footer);
      if(!reviewDialog.open)reviewDialog.showModal();
      scroll.scrollTop=0;close.focus({preventScroll:true});
    }
    function openReviewFailure(error,view){
      stopProgress();reviewView=view;reviewDialog.replaceChildren();reviewDialog.removeAttribute('aria-busy');
      const header=make('header');header.className='ticket-submit-modal-header';
      const titles=make('div'),title=make('h2','Review could not be prepared');title.id='ticket-submit-review-title';
      const description=make('p',`Ticket #${view.ticket} · Checks stopped before approval`);description.id='ticket-submit-review-description';
      titles.append(title,description);header.append(titles);
      const body=make('div');body.className='ticket-submit-modal-scroll';body.setAttribute('role','alert');
      body.append(make('p','This review did not send or post anything. Your draft and selections are kept on this page.'));
      body.append(make('p',/Zendesk disconnected/i.test(error.message)?'The connection to Zendesk was interrupted during the checks.':error.message));
      body.append(make('p','Return to edit and review again when the issue is resolved. Any earlier uncertain submission still needs verification before another send.'));
      const footer=make('footer');footer.className='ticket-submit-modal-footer';
      const back=make('button','Back to edit');back.type='button';back.className='secondary';
      back.addEventListener('click',()=>{closeReview();if(selected(view))openSettings();});footer.append(back);
      reviewDialog.append(header,body,footer);if(!reviewDialog.open)reviewDialog.showModal();back.focus({preventScroll:true});
    }
    // Keep the select as the value source; typing only filters, never invents or
    // silently commits a value. Short lists keep the browser's native control.
    function searchable(select,title,force=false){
      if(!force&&select.options.length<=8)return select;
      const owner=panel,view=boundView,wrapper=make('div');wrapper.className='ticket-search-choice';
      const input=make('input');input.type='text';input.autocomplete='off';input.spellcheck=false;
      input.setAttribute('role','combobox');input.setAttribute('aria-label',title);input.setAttribute('aria-autocomplete','list');
      input.setAttribute('aria-expanded','false');input.placeholder='Type to search or click to browse…';
      const list=make('ul');list.id=`ticket-choice-${++choiceSequence}`;list.className='ticket-choice-list';list.hidden=true;
      const popup=make('div');popup.className='ticket-choice-popup';popup.hidden=true;
      list.setAttribute('role','listbox');list.setAttribute('aria-label',title+' choices');
      if(select.multiple)list.setAttribute('aria-multiselectable','true');input.setAttribute('aria-controls',list.id);
      const hint=make('small');hint.className='ticket-submit-status-hint';hint.id=list.id+'-hint';
      hint.textContent='Type to filter · ↑ ↓ to browse · Enter to choose · Esc to cancel';input.setAttribute('aria-describedby',hint.id);
      const saved=make('small');saved.className='ticket-choice-saved ticket-submit-status-hint';saved.hidden=true;
      const count=make('span');count.className='ticket-choice-count';count.setAttribute('role','status');
      const chips=make('div');chips.className='ticket-choice-chips';
      select.hidden=true;select.tabIndex=-1;select.setAttribute('aria-hidden','true');select.removeAttribute('aria-label');
      let matches=[],active=-1;
      const allowed=()=>panel===owner&&selected(view)&&!busy&&!optionsLoading&&!completed&&!input.disabled;
      const position=()=>{
        if(popup.hidden)return;
        if(!wrapper.isConnected){close();return;}
        const anchor=input.getBoundingClientRect(),scroll=wrapper.closest('.ticket-disposition-scroll');
        const bounds=scroll?.getBoundingClientRect()||{top:8,bottom:root.innerHeight-8,left:8,right:root.innerWidth-8};
        if(anchor.bottom<=bounds.top||anchor.top>=bounds.bottom){close();return;}
        const below=Math.max(0,bounds.bottom-anchor.bottom-8),above=Math.max(0,anchor.top-bounds.top-8);
        const up=below<200&&above>below,room=up?above:below;
        const width=Math.min(anchor.width,bounds.right-bounds.left-8);
        popup.style.width=width+'px';popup.style.left=Math.max(bounds.left+4,Math.min(anchor.left,bounds.right-width-4))+'px';
        hint.hidden=room<125;count.hidden=room<90;
        list.style.maxHeight=Math.max(44,Math.min(240,room-count.offsetHeight-hint.offsetHeight-16))+'px';
        popup.style.top=(up?Math.max(bounds.top+4,anchor.top-popup.offsetHeight-4):anchor.bottom+4)+'px';
      };
      const close=()=>{list.hidden=true;popup.hidden=true;saved.hidden=true;root.removeEventListener('resize',position);settingsDialog?.querySelector('.ticket-disposition-scroll')?.removeEventListener('scroll',position);input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');active=-1;if(closeChoice===close)closeChoice=null;restoreText();};
      const restoreText=()=>{input.value=select.multiple?'':(select.selectedOptions[0]?.textContent||'');};
      const sync=()=>{
        restoreText();chips.replaceChildren();
        if(select.multiple)for(const option of select.selectedOptions){
          const remove=make('button',option.textContent+' ×');remove.type='button';remove.className='secondary';remove.setAttribute('aria-label',`Remove ${option.textContent}`);
          remove.addEventListener('click',()=>{if(!allowed())return;option.selected=false;select.dispatchEvent(new Event('change',{bubbles:true}));sync();});chips.append(remove);
        }
      };
      const highlight=()=>{for(const [i,node] of [...list.children].entries())node.classList.toggle('active',i===active);
        if(active>=0){const row=list.children[active];input.setAttribute('aria-activedescendant',row.id);
          if(row.offsetTop<list.scrollTop)list.scrollTop=row.offsetTop;
          else if(row.offsetTop+row.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=row.offsetTop+row.offsetHeight-list.clientHeight;
        }else input.removeAttribute('aria-activedescendant');};
      const choose=index=>{
        if(!allowed()||!matches[index])return;const option=matches[index];
        if(select.multiple)option.selected=!option.selected;else select.value=option.value;
        select.dispatchEvent(new Event('change',{bubbles:true}));sync();
        if(!wrapper.isConnected){close();return;}
        if(select.multiple)draw('');else close();
      };
      const draw=query=>{
        const wasClosed=list.hidden;
        if(wasClosed){closeChoice?.();closeChoice=close;}
        // Only reveal a clipped input, never scroll the whole wrapper/results
        // into view. Filtering an already visible field leaves the form still.
        const scroll=wrapper.closest('.ticket-disposition-scroll');
        if(scroll){const bounds=scroll.getBoundingClientRect(),anchor=input.getBoundingClientRect();
          if(anchor.bottom>bounds.bottom-8)scroll.scrollTop+=anchor.bottom-bounds.bottom+8;
          else if(anchor.top<bounds.top+8)scroll.scrollTop+=anchor.top-bounds.top-8;
        }
        const words=query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
        matches=[...select.options].filter(o=>!o.disabled&&words.every(w=>o.textContent.toLocaleLowerCase().includes(w)));
        // A typed query offers its first match immediately; highlighting is
        // only a suggestion until Enter/click commits the underlying select.
        list.replaceChildren();active=words.length?matches.findIndex(option=>option.value!==''):-1;input.removeAttribute('aria-activedescendant');
        matches.forEach((option,i)=>{
          const row=make('li',option.textContent);row.id=list.id+'-'+i;row.setAttribute('role','option');row.setAttribute('aria-selected',String(option.selected));
          row.addEventListener('pointerdown',e=>e.preventDefault());row.addEventListener('click',()=>choose(i));list.append(row);
        });
        count.textContent=matches.length?`${matches.length} ${matches.length===1?'choice':'choices'}`:'No matches. Try a different search.';
        list.hidden=false;popup.hidden=false;input.setAttribute('aria-expanded','true');
        list.scrollTop=0;position();highlight();
        if(wasClosed){root.addEventListener('resize',position);settingsDialog?.querySelector('.ticket-disposition-scroll')?.addEventListener('scroll',position);}
      };
      const browse=()=>{if(!allowed())return;input.value='';saved.textContent=select.multiple?'':`Selected: ${select.selectedOptions[0]?.textContent||'None'}`;saved.hidden=select.multiple;draw('');};
      input.addEventListener('focus',()=>{if(input.dataset.restoreFocus){delete input.dataset.restoreFocus;return;}browse();});
      input.addEventListener('click',()=>{if(list.hidden)browse();});
      input.addEventListener('input',()=>{if(allowed())draw(input.value);});
      input.addEventListener('blur',()=>{close();restoreText();count.textContent='';});
      input.addEventListener('keydown',event=>{
        if(!allowed())return;
        if(event.isComposing||event.keyCode===229)return;
        if(['ArrowDown','ArrowUp'].includes(event.key)){event.preventDefault();event.stopPropagation();if(list.hidden)draw('');active=matches.length?(active<0?(event.key==='ArrowDown'?0:matches.length-1):(active+(event.key==='ArrowDown'?1:-1)+matches.length)%matches.length):-1;highlight();}
        else if(event.key==='Enter'&&!list.hidden){event.preventDefault();event.stopPropagation();if(active>=0)choose(active);}
        else if(event.key==='Escape'&&!list.hidden){event.preventDefault();event.stopPropagation();close();sync();count.textContent='';}
        else if(event.key==='Tab'){close();restoreText();count.textContent='';}
        else if(event.key.length===1&&!event.ctrlKey&&!event.metaKey&&list.hidden){input.value='';}
      });
      input.required=select.required;input.setAttribute('aria-required',select.getAttribute('aria-required')||'false');
      if(select.dataset.fieldId)input.dataset.fieldId=select.dataset.fieldId;
      sync();popup.append(list,count,hint);wrapper.append(select,input,saved,chips,popup);return wrapper;
    }
    async function loadAssignment(){
      if(!options||options.context.assignment?.available||assignmentLoading||busy||completed)return;
      const target=panel,view=boundView,generation=optionsGeneration;
      assignmentLoading=true;renderAssignment();
      try{
        const data=await readRequest({action:'assignment_options',ticket_id:view.ticket});
        if(panel!==target||!selected(view)||generation!==optionsGeneration)return;
        if(data.ticket_id!==view.ticket||!data.assignment?.available)throw Error('Assignment choices could not be verified.');
        options.context.assignment={...data.assignment,current:options.context.assignment.current};
      }catch(error){
        if(panel===target&&selected(view)&&generation===optionsGeneration)options.context.assignment={...options.context.assignment,deferred:false,reason:error.message};
      }finally{
        if(panel===target&&generation===optionsGeneration){assignmentLoading=false;renderAssignment();refreshActions();}
      }
    }
    function renderAssignment(focusTitle=null){
      const host=panel.querySelector('[data-submit-assignment]');if(!host)return;
      const scroll=settingsDialog?.querySelector('.ticket-disposition-scroll'),top=scroll?.scrollTop;
      const teamWasOpen=host.querySelector('.ticket-assignment-team')?.open;
      host.replaceChildren();
      const data=options.context.assignment;if(!data)return;
      const current=data.current||{},value=assignmentEdit||current;
      const groupName=id=>data.groups.find(g=>g.id===id)?.name||(id?`Group #${id}`:'No group');
      const userName=id=>data.users.find(u=>u.id===id)?.name||(id?`Agent #${id}`:'Unassigned');
      const summary=make('summary',`Assignment · ${assignmentPendingUser!==null?'Choose team':groupName(value.group_id)} / ${userName(assignmentPendingUser??value.assignee_id)}${assignmentEdit?' · proposed':''}`);host.append(summary,make('p',`Current: ${groupName(current.group_id)} / ${userName(current.assignee_id)}`));
      if(assignmentEdit||assignmentPendingUser!==null)host.append(make('p',`Proposed: ${assignmentPendingUser!==null?'Choose team':groupName(value.group_id)} / ${userName(assignmentPendingUser??value.assignee_id)}`));
      if(!data.available){
        host.append(make('p',assignmentLoading?'Loading assignment choices. Disposition selections are kept.':data.reason||'Load assignment choices only if you need to change the team or assignee.'));
        const load=make('button',assignmentLoading?'Loading assignees…':data.deferred?'Load assignees':'Retry assignees');load.type='button';load.className='secondary';load.disabled=assignmentLoading;
        load.addEventListener('click',()=>{if(panel===owner&&selected(view))void loadAssignment();});
        const owner=panel,view=boundView;host.append(load);return;
      }
      const owner=panel,view=boundView,allowed=()=>panel===owner&&selected(view)&&!busy&&!optionsLoading&&!completed;
      const form=make('div');form.className='ticket-submit-fields ticket-assignee-fields';
      const pendingUser=data.users.find(u=>u.id===assignmentPendingUser);
      const chooseUser=id=>{
        const chosen=data.users.find(u=>u.id===id);
        const team=chosen?(chosen.group_ids.includes(value.group_id)?value.group_id:chosen.group_ids.length===1?chosen.group_ids[0]:null):value.group_id;
        assignmentPendingUser=chosen&&!team?chosen.id:null;
        assignmentEdit=team?{group_id:team,assignee_id:id}:null;
        invalidate();renderAssignment(assignmentPendingUser!==null?'Team':'Assignee');
      };
      const groupLabel=make('label','Team'),group=make('select');group.setAttribute('aria-label','Team');group.dataset.fieldId='assignment-team';
      const add=(control,id,text)=>{const option=make('option',text);option.value=id==null?'':String(id);control.append(option);};
      add(group,'','Choose a team…');for(const item of data.groups.filter(g=>!pendingUser||pendingUser.group_ids.includes(g.id)))add(group,item.id,item.name);
      if(value.group_id&&!data.groups.some(g=>g.id===value.group_id))add(group,value.group_id,groupName(value.group_id)+' · keep current');
      group.value=pendingUser?'':String(value.group_id||'');group.addEventListener('change',()=>{
        if(!allowed())return;const id=Number(group.value);if(!id)return;
        const selectedUser=pendingUser||data.users.find(u=>u.id===value.assignee_id);
        assignmentEdit={group_id:id,assignee_id:selectedUser?.group_ids.includes(id)?selectedUser.id:null};assignmentPendingUser=null;invalidate();renderAssignment('Team');
      });groupLabel.append(searchable(group,'Team',true));
      const userLabel=make('label','Assignee'),user=make('select');user.setAttribute('aria-label','Assignee');user.dataset.fieldId='assignment-assignee';
      add(user,'',`${groupName(value.group_id)} / Unassigned`);for(const item of data.users)add(user,item.id,`${item.group_ids.map(groupName).join(', ')} / ${item.name}${item.email?' · '+item.email:''}`);
      if(value.assignee_id&&![...user.options].some(o=>o.value===String(value.assignee_id)))add(user,value.assignee_id,userName(value.assignee_id)+' · keep current');
      user.value=String(assignmentPendingUser??value.assignee_id??'');user.addEventListener('change',()=>{
        if(!allowed())return;chooseUser(user.value?Number(user.value):null);
      });userLabel.append(searchable(user,'Assignee',true));form.append(userLabel);host.append(form);
      const teamDetails=make('details');teamDetails.className='ticket-assignment-team';teamDetails.open=Boolean(pendingUser||teamWasOpen);
      teamDetails.append(make('summary',pendingUser?'Choose a team for this assignee':`Change team · ${groupName(value.group_id)}`),make('p','Team is the Zendesk group assigned to this ticket, not your sign-in. People can belong to more than one team; the current or proposed team above is the ticket’s destination.'),groupLabel);host.append(teamDetails);
      const guidance=draftText(0);
      if(noReply(guidance)){
        const details=make('details');details.className='ticket-assignment-guidance';details.append(make('summary','Assignment guidance from your draft'),make('pre',guidance));host.append(details);
        // Match only an unambiguous exact directory name already present in the
        // workflow guidance. Never infer a person/role or rewrite either draft.
        const normalized=guidance.toLocaleLowerCase(),counts=new Map();
        for(const item of data.users)counts.set(item.name.toLocaleLowerCase(),(counts.get(item.name.toLocaleLowerCase())||0)+1);
        const candidates=data.users.filter(u=>u.name.trim().split(/\s+/).length>1&&counts.get(u.name.toLocaleLowerCase())===1)
          .map(u=>({user:u,index:normalized.indexOf(u.name.toLocaleLowerCase())}))
          .filter(v=>v.index>=0&&/\b(?:assign(?:ed)?(?:\s+(?:this\s+ticket|it))?\s+to|reassign\s+to|route\s+to|recommended\s+assignee\s*:)\s*[*_]*\s*$/.test(normalized.slice(Math.max(0,v.index-80),v.index))&&!/\p{L}/u.test(normalized[v.index+v.user.name.length]||''))
          .filter(v=>! /\b(?:do not|don't|never|avoid|cannot|can't)\b[^.!?\n]{0,100}$/.test(normalized.slice(Math.max(0,v.index-120),v.index)))
          .sort((a,b)=>a.index-b.index);
        const recommended=candidates[0]?.user;
        if(recommended){
          const row=make('p',`From your guidance: ${recommended.name}. `),use=make('button','Use recommendation');use.type='button';use.className='secondary';
          use.addEventListener('click',()=>{
            if(!allowed())return;
            chooseUser(recommended.id);
          });row.append(use);host.append(row);
        }
      }
      const hint=make('p',pendingUser?'This person belongs to multiple teams. Choose their team before review.':assignmentEdit?'Proposed assignment only. Review and approve to save it.':'Assignment stays unchanged unless you select a change and approve it.');hint.className='ticket-submit-status-hint';host.append(hint);
      if(assignmentEdit||pendingUser){const reset=make('button','Keep current assignment');reset.type='button';reset.className='secondary';reset.addEventListener('click',()=>{if(!allowed())return;assignmentEdit=null;assignmentPendingUser=null;invalidate();renderAssignment('Assignee');});host.append(reset);}
      // Rebuilding a selected control must not launch the next search, collapse
      // its field, or move the form underneath the operator's pointer.
      if(scroll)scroll.scrollTop=top;
      const focused=focusTitle&&host.querySelector(`input[aria-label="${focusTitle}"]`);
      if(focused){focused.dataset.restoreFocus='true';focused.focus({preventScroll:true});}
    }
    function renderFields(){
      const area=panel.querySelector('[data-submit-fields]');
      const existing=new Map([...area.children].map(label=>[label.querySelector('[data-field-id]')?.dataset.fieldId,label]));
      const labels=[];
      const {values,visible,required}=branch();
      for(const field of options.context.schema.fields){
        const id=String(field.id);if(!visible.has(id)||!field.editable)continue;
        const retained=existing.get(id);
        if(retained){
          retained.firstChild.textContent=field.title+(required.has(id)?' *':'');
          for(const control of retained.querySelectorAll('[data-field-id]')){control.required=required.has(id);control.setAttribute('aria-required',String(required.has(id)));}
          labels.push(retained);continue;
        }
        const label=make('label',field.title+(required.has(id)?' *':''));let input;
        if(['tagger','multiselect'].includes(field.type)){
          input=make('select');input.multiple=field.type==='multiselect';
          if(!input.multiple){const empty=make('option','Choose…');empty.value='';input.append(empty);}
          for(const option of field.options){const n=make('option',labelText(option.name));n.value=option.value;n.selected=Array.isArray(values[id])?values[id].includes(option.value):values[id]===option.value;input.append(n);}
        }else{
          input=make(field.type==='textarea'?'textarea':'input');
          if(field.type==='checkbox'){input.type='checkbox';input.checked=values[id]===true;}
          else {if(input.tagName==='INPUT')input.type=field.type==='date'?'date':'text';input.value=values[id]??'';input.maxLength=2000;}
        }
        input.dataset.fieldId=id;input.setAttribute('aria-label',field.title);input.required=required.has(id);input.setAttribute('aria-required',String(required.has(id)));
        const update=()=>{
          edits[id]=field.type==='checkbox'?input.checked:input.multiple?[...input.selectedOptions].map(n=>n.value):input.value;
          // A manual child choice also accepts its visible parent branch. Do
          // not let a later automatic proposal hide that choice by changing it.
          const manual=new Set([id]);
          for(let i=0;i<options.context.schema.fields.length;i++)for(const condition of options.context.schema.conditions)
            if(condition.child_fields.some(child=>manual.has(String(child.id))))manual.add(String(condition.parent_field_id));
          const currentValues=branch().values;
          for(const key of manual){
            if(edits[key]===undefined&&currentValues[key]!==undefined)edits[key]=currentValues[key];
            suggestedFields.delete(key);
          }
          invalidate();if(options.context.schema.conditions.some(c=>String(c.parent_field_id)===id)){
            const scroll=settingsDialog.querySelector('.ticket-disposition-scroll'),top=scroll.scrollTop;
            renderFields();scroll.scrollTop=top;
            const restored=area.querySelector(`input[data-field-id="${id}"],select[data-field-id="${id}"]:not([hidden])`);
            if(restored&&restored!==document.activeElement){restored.dataset.restoreFocus='true';restored.focus({preventScroll:true});}
          }
        };
        input.addEventListener(['tagger','multiselect','checkbox'].includes(field.type)?'change':'input',update);
        label.append(input.tagName==='SELECT'?searchable(input,field.title):input);labels.push(label);
      }
      // Keep unchanged pickers mounted: replacing the focused parent can make
      // the browser jump even though only a dependent field has changed.
      const keep=new Set(labels);for(const label of [...area.children])if(!keep.has(label))label.remove();
      labels.forEach((label,index)=>{if(area.children[index]!==label)area.insertBefore(label,area.children[index]||null);});
      area.closest('[data-submit-disposition]').hidden=!area.childElementCount;refreshActions();
    }
    function renderAttachments(){
      const host=panel?.querySelector('[data-submit-attachments]');if(!host)return;
      host.hidden=!isReply(mode)&&!attachments.length;host.replaceChildren();
      const details=make('details');details.open=attachments.length>0;details.className='ticket-submit-attachments';
      details.append(make('summary',attachments.length?`Attachments (${attachments.length})`:'Attach files (optional)'));
      if(attachmentMessage){const line=make('p',attachmentMessage);line.setAttribute('role','status');line.className='ticket-submit-attachment-hint';details.append(line);}
      const drop=make('div');drop.className='ticket-submit-drop';drop.dataset.attachmentDrop='';
      const label=make('label','Choose files or drop them here');const input=make('input');input.type='file';input.multiple=true;
      input.accept='.pdf,.png,.jpg,.jpeg,.docx,.xlsx,.txt,.csv';input.setAttribute('aria-label','Attach files to customer reply');input.disabled=attachmentBusy||busy||Boolean(pendingAction())||Boolean(current().busy||current().staleDraft||mergeHold());
      input.addEventListener('change',()=>addFiles([...input.files]));label.append(input);drop.append(label);
      drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('drag-over');});
      drop.addEventListener('dragleave',()=>drop.classList.remove('drag-over'));
      drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('drag-over');void addFiles([...e.dataTransfer.files]);});details.append(drop);
      const hint=make('p','PDF, PNG, JPG, DOCX, XLSX, TXT or CSV. Up to 5 files · 10 MiB each · 20 MiB total. Files expire after one hour. '+(mode==='sms_reply'
        ?'Texts include download links, not MMS. Upload files for review, then approve the exact text and links before sending. Zendesk access rules apply; the recipient may need to sign in.'
        :'Files stay local until you approve sending.'));hint.className='ticket-submit-attachment-hint';details.append(hint);
      const list=make('ul');list.className='ticket-submit-attachment-list';
      for(const item of attachments){
        const row=make('li');const name=make('span',`${item.name} · ${fileSize(item.size)}`);
        if(mode==='sms_reply'&&item.content_url){const link=make('a','Preview file link');link.href=item.content_url;link.target='_blank';link.rel='noopener noreferrer';name.append(make('br'),link);}
        row.append(name);
        const remove=make('button','Remove');remove.type='button';remove.className='secondary';remove.setAttribute('aria-label',`Remove ${item.name}`);remove.disabled=attachmentBusy||busy;
        remove.addEventListener('click',async()=>{
          if(busy||attachmentBusy)return;const view=current(),generation=attachmentGeneration;attachmentBusy=true;invalidate();renderAttachments();
          try{await request({action:'remove_attachment',ticket_id:view.ticket,attachment_id:item.id});
            if(selected(view)&&generation===attachmentGeneration)attachments=attachments.filter(v=>v.id!==item.id);
          }catch(error){if(selected(view)&&generation===attachmentGeneration)panel.querySelector('[data-submit-status]').textContent=error.message;}
          finally{if(generation===attachmentGeneration){attachmentBusy=false;invalidate();renderAttachments();}}
        });row.append(remove);list.append(row);
      }
      details.append(list);
      if(mode==='sms_reply'&&attachments.some(item=>!item.content_url)){
        const upload=make('button','Upload files for text review');upload.type='button';upload.className='secondary';upload.dataset.uploadTextAttachments='';upload.disabled=input.disabled;
        upload.addEventListener('click',()=>{if(panel?.contains(upload))void uploadTextFiles();});details.append(upload);
        const notice=make('p','This uploads files to Zendesk. It does not send a text or post a ticket message. Removed or unused uploads expire under Zendesk retention rules.');notice.className='ticket-submit-attachment-hint';details.append(notice);
      }
      if(attachmentBusy)details.append(make('p','Preparing attachments. No message is being sent…'));host.append(details);
    }
    async function uploadTextFiles(){
      if(busy||attachmentBusy||completed||!selected(boundView)||mode!=='sms_reply'||!options?.context.sms?.allowed
        ||pendingAction()||current().busy||current().staleDraft||mergeHold()||!attachments.length)return;
      const view=current(),generation=attachmentGeneration,chosen=attachments.map(item=>item.id);
      attachmentMessage='Uploading files for review. No text is being sent.';attachmentBusy=true;invalidate();renderAttachments();
      try{
        const result=await request({action:'upload_text_attachments',ticket_id:view.ticket,attachment_ids:chosen});
        if(!selected(view)||generation!==attachmentGeneration)return;
        if(result.ticket_id!==view.ticket||!Array.isArray(result.attachments)||result.attachments.length!==chosen.length
          ||result.attachments.some((item,index)=>item.id!==chosen[index]||item.name!==attachments[index].name||item.sha256!==attachments[index].sha256
            ||item.size!==attachments[index].size||item.content_type!==attachments[index].content_type
            ||!/^https:\/\/opendoor\.zendesk\.com\/attachments\/[^\s<>\\{}]+$/.test(item.content_url||'')))throw Error('The file links did not match this ticket. Nothing was sent.');
        attachments=result.attachments;
        attachmentMessage='File links are ready. Review the exact text and links before sending. Nothing has been sent.';
        panel.querySelector('[data-submit-status]').textContent=attachmentMessage;
      }catch(error){if(selected(view)&&generation===attachmentGeneration){attachmentMessage=error.message;panel.querySelector('[data-submit-status]').textContent=error.message;}}
      finally{if(generation===attachmentGeneration){attachmentBusy=false;invalidate();renderAttachments();}}
    }
    async function addFiles(files){
      if(busy||attachmentBusy||completed||!selected(boundView)||!isReply(mode)||!usableReply()||!files.length
        ||pendingAction()||current().busy||current().staleDraft||mergeHold())return;
      if(attachments.length+files.length>5||files.some(f=>!f.size||f.size>10*1048576)||attachments.reduce((n,f)=>n+f.size,0)+files.reduce((n,f)=>n+f.size,0)>20*1048576){
        panel.querySelector('[data-submit-status]').textContent='Choose up to 5 nonempty files, at most 10 MiB each and 20 MiB total.';return;
      }
      const view=current(),generation=attachmentGeneration;attachmentMessage='';attachmentBusy=true;invalidate();renderAttachments();
      try{
        for(const file of files){
          const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(Error('Could not read the selected file.'));reader.readAsDataURL(file);});
          if(!selected(view)||generation!==attachmentGeneration)return;
          const result=await request({action:'stage_attachment',ticket_id:view.ticket,name:file.name,data});
          if(!selected(view)||generation!==attachmentGeneration){
            if(result.attachment?.id)void request({action:'remove_attachment',ticket_id:view.ticket,attachment_id:result.attachment.id}).catch(()=>{});return;
          }
          if(result.ticket_id!==view.ticket||!result.attachment?.id)throw Error('The attachment did not match this ticket.');
          attachments.push(result.attachment);invalidate();
        }
        attachmentMessage='Files added locally. '+(mode==='sms_reply'?'Upload them for text review before sending.':'Review the reply and attachments before sending.');
        panel.querySelector('[data-submit-status]').textContent=attachmentMessage;
      }catch(error){if(selected(view)&&generation===attachmentGeneration){attachmentMessage=error.message;panel.querySelector('[data-submit-status]').textContent=error.message;}}
      finally{if(generation===attachmentGeneration){attachmentBusy=false;renderAttachments();}}
    }
    function refreshReplyControls(){
      if(!panel||!options)return;
      const area=panel.querySelector('[data-submit-options]');
      for(const [label,value] of [['What to submit',mode],['Ticket status',statusChoice]]){
        const select=area.querySelector(`[aria-label="${label}"]`);if(select&&select.value!==value)select.value=value;
      }
      const sms=options.context.sms,provider=area.querySelector('[data-sms-provider]');
      if(provider){
        provider.parentElement.hidden=mode!=='sms_reply';
        const choice=provider.options[0],value=sms?.allowed?smsProviderKey():'',title=sms?.allowed?smsProviderLabel(smsProviderKey()):sms?.deferred?'Checking SMS provider…':'SMS route not verified';
        if(choice.value!==value)choice.value=value;if(choice.textContent!==title)choice.textContent=title;
        if(provider.value!==smsProvider)provider.value=smsProvider;
      }
      const details=area.querySelector('[data-sms-provider-details]');
      if(details){
        const text=sms?.allowed?`Text to ${sms.to} · From ${sms.sender}. Review the exact message before sending.`:sms?.reason||'';
        if(details.textContent!==text)details.textContent=text;
      }
      const unavailable=area.querySelector('.ticket-submit-delivery-details');
      if(unavailable){
        unavailable.hidden=replyAllowed()||Boolean(options.delivery_deferred)||Boolean(sentReply());
        const text=sms?.applicable?sms.reason:options.context.email.reason;
        if(unavailable.lastElementChild.textContent!==text)unavailable.lastElementChild.textContent=text||'';
      }
    }
    function renderOptions(){
      const privateOnly=privateMergeNote();
      const maySolve=assignedMergeNote()&&['new','open','pending','hold'].includes(options.context.ticket_status);
      if(privateOnly){
        mode='internal_note';modeExplicit=true;assignmentEdit=null;
        if(!maySolve||!statusExplicit)statusChoice='unchanged';
      }
      const area=panel.querySelector('[data-submit-options]');area.replaceChildren();
      const layout=make('div');layout.className='ticket-submit-choices';
      const modeLabel=make('label','What to submit');const modeSelect=make('select');modeSelect.setAttribute('aria-label','What to submit');
      const usableReply=Boolean(draftText(0).trim())&&!noReply(draftText(0));
      for(const [value,title] of [['email_reply','Customer reply'],['sms_reply','SMS reply'],['internal_note','Internal note · no customer reply'],['fields_only','Disposition/status only · no message']]){
        const option=make('option',title);option.value=value;option.disabled=value==='email_reply'&&(!options.context.email.allowed||!usableReply)||value==='sms_reply'&&(!options.context.sms?.allowed||!usableReply);modeSelect.append(option);
      }
      modeSelect.value=mode;modeSelect.addEventListener('change',()=>{
        if((attachments.length||attachmentBusy)&&modeSelect.value!==mode){modeSelect.value=mode;panel.querySelector('[data-submit-status]').textContent='Remove customer attachments before choosing a different action.';return;}
        mode=modeSelect.value;modeExplicit=true;defaultReplyStatus();refreshReplyControls();invalidate();renderFields();renderAttachments();
      });modeLabel.append(modeSelect);
      const statusLabel=make('label','Ticket status');const statusSelect=make('select');statusSelect.setAttribute('aria-label','Ticket status');
      const keep=make('option',`Keep current (${options.context.ticket_status})`);keep.value='unchanged';statusSelect.append(keep);
      const statuses=options.context.schema.statuses.filter(s=>['open','pending','solved'].includes(s.status_category)&&s.active);
      for(const item of statuses.length?statuses:[{id:'open',agent_label:'Open'},{id:'pending',agent_label:'Pending'},{id:'solved',agent_label:'Solved'}]){
        if(privateOnly&&(!maySolve||item.status_category!=='solved'&&item.id!=='solved'))continue;
        const option=make('option',item.agent_label||item.status_category);option.value=String(item.id);statusSelect.append(option);
      }
      statusSelect.value=statusChoice;statusSelect.addEventListener('change',()=>{statusExplicit=true;statusChoice=statusSelect.value;invalidate();renderFields();});statusLabel.append(statusSelect);
      const statusHint=make('small','Customer replies propose Solved in the same approved submission. You can choose another status before review. Internal-note and status-only actions keep the current status by default.');statusHint.className='ticket-submit-status-hint';statusLabel.append(statusHint);
      if(privateOnly){
        modeSelect.disabled=true;statusSelect.disabled=!maySolve;
        statusHint.textContent=maySolve?'Keep the current status or choose Solved with the private note. The current agent and team stay assigned.'
          :'Private note only. The continuing ticket stays Solved and keeps its assignment.';
      }
      layout.append(modeLabel,statusLabel);area.append(layout);
      {
        const label=make('label','SMS provider'),provider=make('select');
        provider.setAttribute('aria-label','SMS provider');provider.dataset.smsProvider='';provider.dataset.fieldId='sms-provider';
        const choice=make('option',options.context.sms?.allowed?smsProviderLabel(smsProviderKey()):options.context.sms?.deferred?'Checking SMS provider…':'SMS route not verified');
        choice.value=options.context.sms?.allowed?smsProviderKey():'';provider.append(choice);provider.value=smsProvider;
        provider.addEventListener('change',()=>{smsProvider=provider.value;invalidate();});label.append(provider);layout.append(label);
        const details=make('p');
        details.className='ticket-submit-status-hint';details.dataset.smsProviderDetails='';area.append(details);
      }
      const assignment=make('details');assignment.dataset.submitAssignment='';assignment.className='ticket-assignment';
      assignment.addEventListener('toggle',()=>{if(assignment.open&&panel?.contains(assignment)&&options?.context.assignment?.deferred)void loadAssignment();});
      area.append(assignment);renderAssignment();
      if(privateOnly)assignment.hidden=true;
      const choiceHint=make('p',modeHint());
      choiceHint.className='ticket-submit-mode-hint';area.append(choiceHint);
      const disposition=make('section');disposition.dataset.submitDisposition='';area.append(disposition);
      const heading=make('div');heading.className='ticket-submit-field-heading';heading.append(make('h4','Disposition'),make('span','Zendesk choices · review suggestions'));disposition.append(heading);
      const suggest=make('button',dispositionLoading?'Finding disposition…':'Suggest full disposition');suggest.type='button';suggest.className='secondary';suggest.dataset.dispositionSuggest='';
      suggest.disabled=dispositionLoading||busy||Boolean(current().busy||current().staleDraft)||Boolean(pendingAction());suggest.addEventListener('click',()=>{if(panel?.contains(suggest))void suggestDisposition();});disposition.append(suggest);
      const suggestionStatus=make('p',dispositionMessage||'Uses this ticket’s live Zendesk choices and dependent fields. Suggestions never submit.');suggestionStatus.dataset.dispositionSuggestionStatus='';suggestionStatus.className='ticket-submit-status-hint';suggestionStatus.setAttribute('role','status');disposition.append(suggestionStatus);
      const formInfo=make('p',`${options.context.schema.form_name} · Required fields are marked *.`);formInfo.className='ticket-submit-form-info';disposition.append(formInfo);
      const extra=make('details');extra.className='ticket-submit-delivery-details';extra.append(make('summary','Why is customer reply unavailable?'),make('p'));area.append(extra);
      const fields=make('div');fields.dataset.submitFields='';fields.className='ticket-submit-fields';disposition.append(fields);
      area.insertBefore(disposition,assignment);renderFields();
      const files=make('div');files.dataset.submitAttachments='';area.append(files);renderAttachments();
      refreshReplyControls();renderDeliveryStatus();refreshActions();
    }
    function show(result,view,live=false){
      if(!panel||!selected(view)||result.ticket_id!==view.ticket)return;
      if(result.state==='resolved'){
        if(pendingAction())return;
        const withheld=draftBlocksCompletion();
        if(withheld){approval=null;closeReview();}
        completion(!withheld,result.ticket_status,withheld);
        unsentReplyNotice(withheld?result.ticket_status:null);
        refreshActions();return;
      }
      if(result.approval_id&&result.state!=='ready')savedActions=[result,...savedActions.filter(row=>row.approval_id!==result.approval_id)];
      const area=panel.querySelector('[data-submit-review]');area.replaceChildren();
      const statusLine=panel.querySelector('[data-submit-status]');
      if(result.state==='ready'){
        approval={...result,view};statusLine.textContent='Review the exact submission in the review window. Nothing has been sent.';
        const text=make('p','Your selections are ready for review. Use Back to edit to make changes.');text.className='ticket-submit-review-ready';area.append(text);
        openReview(result,view);return;
      }
      if(['checking','submitting','unconfirmed'].includes(result.state)){unsentReplyNotice(null);completion(false);}
      approval=['checking','submitting','unconfirmed'].includes(result.state)?{...result,view}:null;closeReview();
      if(result.state==='confirmed'){
        if(options?.context.assignment&&result.plan?.assignment){
          options.context.assignment.current={group_id:result.plan.assignment.group_id,assignee_id:result.plan.assignment.assignee_id};assignmentEdit=null;assignmentPendingUser=null;renderAssignment();
        }
        attachments=[];attachmentMessage='';renderAttachments();
        // A confirmed message must not remain the next sendable selection.
        // Keep the chosen disposition/status, but require a new approval.
        if(options&&mode!=='fields_only'&&sentAction(mode)){mode='fields_only';renderOptions();}
        const currentStatus=result.current_ticket_status||result.plan?.status;
        if(live&&['solved','closed'].includes(currentStatus)){
          const withheld=draftBlocksCompletion();
          completion(!withheld,currentStatus);
          unsentReplyNotice(withheld?currentStatus:null);
        }
        statusLine.textContent=result.mode==='fields_only'?'Disposition/status update confirmed. No message was posted.':isReply(result.mode)?'Public reply recorded in Zendesk.':'Internal note confirmed in Zendesk.';
        if(result.status_change_requested)statusLine.textContent+=` Ticket submitted as ${result.plan.status}.`;
        if(result.current_ticket_status&&result.current_ticket_status!==result.plan?.status&&result.plan?.status!=='unchanged')statusLine.textContent+=` The ticket is now ${result.current_ticket_status}; this receipt confirms the earlier update only.`;
        if(result.plan?.assignment)statusLine.textContent+=` Assignment saved: ${result.plan.assignment.group_name} · ${result.plan.assignment.assignee_name}.`;
        if(result.mode==='email_reply')statusLine.textContent+=result.delivery_state==='notification_recorded'?' Email notification recorded; delivery is not yet verified.':' Email notification is not verified. Check Zendesk before any resend.';
        if(result.mode==='sms_reply')statusLine.textContent+=result.delivery_state==='sms_webhook_accepted'
          ?' Zendesk SMS handoff accepted by Opendoor’s sender. Handset delivery is not verified.'
          :result.delivery_state==='sms_notification_recorded'?' SMS notification recorded; handset delivery is not verified.':' SMS notification is not verified. Check Zendesk before any resend.';
        if(!completed&&isReply(result.mode)&&result.plan?.status==='unchanged')statusLine.textContent+=' Ticket status was left unchanged. Review disposition/status only to finish without resending.';
        approval=null;
      }else if(result.state==='stale'){
        statusLine.textContent=result.blocker||'The ticket, form, account or approval changed/expired. Refresh details and review again.';approval=null;return;
      }else statusLine.textContent=result.blocker||(result.state==='ready'?'Check this exact submission. Nothing is sent by reviewing it.':result.delivery_state==='sms_webhook_unconfirmed'
        ?'Reply recorded in Zendesk; SMS handoff is not yet confirmed. Verify this attempt; do not resend.'
        :'Outcome uncertain. Verify this attempt; do not submit again.');
      const info=make('dl');
      for(const [label,value] of [['Ticket',`#${result.ticket_id} · ${result.context.subject}`],['Submitting as',[result.context.actor?.name,result.context.actor?.email].filter(Boolean).join(' · ')],['Action',result.mode==='sms_reply'?'SMS customer reply':result.mode==='email_reply'?'Public customer reply':result.mode==='fields_only'?'Disposition/status only · no message':'Private internal note'],['Status',result.plan?.status==='unchanged'?'Keep current':result.plan?.status||'No change']])info.append(make('dt',label),make('dd',value));
      if(result.mode==='email_reply'){
        for(const [label,items] of [['To',result.context.email?.to],['CC',result.context.email?.cc],['Internal followers',result.context.email?.followers]])info.append(make('dt',label),make('dd',(items||[]).map(u=>`${u.name||''} <${u.email}>`).join(', ')||'None'));
        info.append(make('dt','Attachments'),make('dd',result.plan?.attachments?.map(v=>`${v.name} (${fileSize(v.size)})`).join(', ')||'None'));
      }
      if(result.mode==='sms_reply')info.append(make('dt','SMS provider'),make('dd',smsProviderLabel(result.selection?.sms_provider||result.context.sms?.route)),make('dt','Text to'),make('dd',result.context.sms?.to),make('dt','Text from'),make('dd',result.context.sms?.sender));
      for(const item of result.plan?.review_fields||[])info.append(make('dt',item.field),make('dd',labelText(item.value)));
      const details=make('details');details.open=false;const summary=make('summary',result.state==='confirmed'?'Submission details':'Exact submission');details.append(summary,info);
      if(result.body)details.append(make('pre',result.body));
      const link=make('a','Open ticket in Zendesk');link.href=`https://opendoor.zendesk.com/agent/tickets/${result.ticket_id}`;link.target='_blank';link.rel='noopener noreferrer';details.append(link);area.append(details);
      if(['checking','submitting','unconfirmed'].includes(result.state)){
        approval={...result,view};
      }
    }
    function maybeAutofillDisposition(){
      // Start as soon as the mounted draft can actually use a proposal, so the
      // read-only turn overlaps the operator reading the ticket instead of
      // starting when Disposition opens. Opening Disposition still calls this.
      if(!options?.disposition_autofill||!selected(boundView)||optionsLoading||dispositionRecovering||mergeHold()
          ||dispositionLoading||busy||completed||current().busy||current().staleDraft||pendingAction()||approval?.state==='ready')return;
      const schema=options.context.schema,ids=new Set(schema.fields.filter(f=>/disposition/i.test(f.title)).map(f=>String(f.id)));
      for(let i=0;i<schema.fields.length;i++)for(const condition of schema.conditions)
        if(ids.has(String(condition.parent_field_id)))for(const child of condition.child_fields)ids.add(String(child.id));
      const {values,visible}=branch();
      // A complete saved chain can describe an older message. Reassess it once
      // for this draft as well; only explicit current-review choices are locks.
      if(!schema.fields.some(f=>ids.has(String(f.id))&&visible.has(String(f.id))&&f.editable&&!f.system&&f.type==='tagger'
          &&(!values[String(f.id)]||edits[String(f.id)]===undefined)))return;
      // Automatic attempts start as soon as the draft is ready. Typing,
      // reopening or an uncertain result must not queue repeated model turns,
      // so only a draft that moved under a running automatic attempt earns the
      // one extra bounded try that keeps the operator from clicking Suggest.
      if(dispositionAutoRuns>=2||dispositionAttempted&&!dispositionAutoRetry)return;
      dispositionAttempted=true;void suggestDisposition(true);
    }
    function operatorDispositionFields(){
      const fields={},visible=branch().visible;
      for(const field of options.context.schema.fields){
        const id=String(field.id);
        if(field.editable&&!field.system&&field.type==='tagger'&&visible.has(id)&&edits[id]!==undefined&&!suggestedFields.has(id))fields[id]=edits[id];
      }
      return fields;
    }
    async function suggestDisposition(auto=false,recovered=false){
      if(!selected(boundView)||!options||optionsLoading||dispositionLoading||dispositionRecovering||busy||completed||current().busy||current().staleDraft||pendingAction()||approval?.state==='ready')return;
      if(auto){if(dispositionAutoRuns>=2)return;dispositionAutoRuns++;dispositionAutoRetry=false;}
      dispositionAttempted=true;
      const view=current(),target=panel,generation=optionsGeneration;
      const reply=draftText(0),note=draftText(1),snapshot=JSON.stringify({...options.values,...edits}),chosenStatus=statusChoice;
      const currentFields=operatorDispositionFields();
      let refreshContext=false;
      const statusNode=()=>panel?.querySelector('[data-disposition-suggestion-status]');
      dispositionLoading=true;dispositionMessage=(auto?'Finding the disposition automatically':'Finding the full disposition')+' from Zendesk’s live options… Nothing will be submitted.';
      if(statusNode())statusNode().textContent=dispositionMessage;refreshActions();
      const button=panel.querySelector('[data-disposition-suggest]');if(button)button.textContent='Finding disposition…';
      try{
        const result=await request({action:'recommend_disposition',ticket_id:view.ticket,form_id:options.context.schema.form_id,
          stamp:options.context.stamp,customer_reply:reply,internal_note:note,current_fields:currentFields});
        if(!selected(view)||panel!==target||generation!==optionsGeneration)return;
        const draftMoved=reply!==draftText(0)||note!==draftText(1);
        if(busy||completed||current().busy||current().staleDraft||pendingAction()||approval?.state==='ready'
            ||draftMoved||snapshot!==JSON.stringify({...options.values,...edits})||chosenStatus!==statusChoice
            ||JSON.stringify(currentFields)!==JSON.stringify(operatorDispositionFields())){
          // A draft that is still settling is not an operator decision, so an
          // automatic suggestion tries again instead of making the operator
          // click Suggest for an answer they already waited for.
          if(auto&&draftMoved)dispositionAutoRetry=true;
          dispositionMessage=auto&&draftMoved?'The draft changed while finding a disposition. Trying again automatically…'
            :'The draft or selections changed while finding a disposition. Your choices were kept; request a new suggestion when ready.';return;
        }
        if(result.ticket_id!==view.ticket||result.form_id!==options.context.schema.form_id||result.stamp!==options.context.stamp
            ||!result.fields||typeof result.fields!=='object'||Array.isArray(result.fields))throw Error('The suggestion did not match this ticket’s current form. Refresh details.');
        const originalEdits=edits,candidate={...edits},candidateSuggested=new Set();
        // Suggestions are replaceable advice, not operator choices. Keep all
        // manual selections but remove the prior automatic proposal. Persisted
        // values remain evidence and may be replaced for operator review.
        for(const id of suggestedFields)delete candidate[id];
        for(const [id,value] of Object.entries(result.fields)){
          const field=options.context.schema.fields.find(field=>String(field.id)===id);
          if(!field?.editable||field.system||field.type!=='tagger'||!field.options.some(option=>option.value===value))throw Error('The suggestion contained an unavailable Zendesk choice. Your selections were kept.');
          const existing=candidate[id];
          if(existing&&existing!==value)throw Error('The suggestion changed an existing selection. Your choices were kept.');
          if(!(id in candidate))candidateSuggested.add(id);
          candidate[id]=value;
        }
        edits=candidate;
        if(Object.keys(result.fields).some(id=>!branch().visible.has(id))){edits=originalEdits;throw Error('The suggestion mixed disposition branches. Your choices were kept.');}
        suggestedFields=candidateSuggested;
        if(typeof result.source_revision==='string'&&result.source_revision)options.disposition_source_revision=result.source_revision;
        invalidate();panel.querySelector('[data-submit-fields]').replaceChildren();renderFields();
        dispositionMessage=(Object.keys(result.fields).length?'Suggested disposition choices are filled in below. Check or change before review; unresolved fields stay open. ':'No supported disposition could be selected. ')+String(result.reason||'');
      }catch(error){if(selected(view)&&panel===target&&generation===optionsGeneration){
        refreshContext=!recovered&&error.errorKind==='disposition_context_changed';
        dispositionMessage=refreshContext?'The ticket changed. Refreshing its options once before suggesting again… Nothing will be submitted.'
          :'Disposition could not be suggested. Your selections were kept; nothing was submitted. '+error.message;
      }}
      finally{
        if(panel===target&&generation===optionsGeneration){dispositionLoading=false;if(statusNode())statusNode().textContent=dispositionMessage;
          const button=panel.querySelector('[data-disposition-suggest]');if(button)button.textContent='Suggest full disposition';refreshActions();}
      }
      if(refreshContext&&selected(view)&&panel===target&&generation===optionsGeneration
          &&reply===draftText(0)&&note===draftText(1)&&snapshot===JSON.stringify({...options.values,...edits})){
        // Only a failed read is retried, once. A changed requester/form/actor,
        // draft, approval or navigation cannot borrow the old suggestion intent.
        dispositionRecovering=true;
        let refreshed=false;
        try{refreshed=await load({preserveSelections:true,requireSameIdentity:true});}
        finally{dispositionRecovering=false;}
        if(refreshed&&selected(view)&&panel===target&&reply===draftText(0)&&note===draftText(1))
          await suggestDisposition(auto,true);
        else if(selected(view)&&panel===target){
          dispositionAttempted=true;dispositionAutoRetry=false;
          dispositionMessage='Disposition could not be suggested. Review the ticket details message above; your choices were kept. Nothing was submitted.';
          if(statusNode())statusNode().textContent=dispositionMessage;refreshActions();
        }
      }
    }
    function clearDeliveryCheck(){
      if(deliveryCheck?.timer!=null)root.clearTimeout(deliveryCheck.timer);
      deliveryCheck=null;deliveryLoading=false;
    }
    const currentDeliveryCheck=check=>check&&deliveryCheck===check&&panel===check.target
      &&selected(check.view)&&options===check.original&&optionsGeneration===check.generation;
    function scheduleDeliveryCheck(){
      if(!deliveryCheck&&options?.delivery_deferred&&selected(boundView))
        deliveryCheck={view:current(),target:panel,generation:optionsGeneration,original:options,attempts:0,retryAt:0,timer:null,result:null,blocked:false};
      const check=deliveryCheck;
      if(!currentDeliveryCheck(check)||!options.delivery_deferred||deliveryLoading||optionsLoading
          ||busy||approval?.state==='ready'||pendingAction()||document.hidden
          ||completed||check.timer!=null
          ||!check.result&&(check.blocked||check.attempts>=2))return;
      check.timer=root.setTimeout(()=>{
        check.timer=null;
        if(!currentDeliveryCheck(check)||busy||approval?.state==='ready'||pendingAction()||document.hidden)return;
        if(check.result)applyDeliveryCheck(check);
        else void loadDelivery(true);
      },check.result?0:Math.max(0,check.retryAt-Date.now()));
    }
    function applyDeliveryCheck(check){
      if(!currentDeliveryCheck(check)||!check.result||busy||approval?.state==='ready'||pendingAction())return;
      const data=check.result;check.result=null;
      const scroll=settingsDialog?.querySelector('.ticket-disposition-scroll'),top=scroll?.scrollTop;
      Object.assign(options.context,data.context);options.delivery_deferred=false;delete options.delivery_error;
      const sms=options.context.sms;
      if(sms?.merged_author_id&&(!Number.isSafeInteger(current().draftIncomingId)
          ||current().draftIncomingId!==sms.incoming_id||sms.incoming_id!==data.context.incoming_id
          ||sms.requester_id!==data.context.requester.id)){
        sms.allowed=false;sms.reason='The saved draft does not match the original SMS. Check for new replies before sending.';
      }
      smsProvider=options.context.sms?.allowed?smsProviderKey():'';
      if(!modeExplicit)mode=replyAllowed()&&usableReply()&&!sentReply()?replyMode():usableReply()?'fields_only':'internal_note';
      defaultReplyStatus();
      // Delivery only changes reply controls. Keep operator choices, field
      // pickers and scroll mounted. This never prepares or submits an action.
      refreshReplyControls();invalidate();renderFields();renderAttachments();if(scroll)scroll.scrollTop=top;
      renderDeliveryStatus();refreshActions();applyHandoffIntent();
    }
    async function loadDelivery(automatic=false){
      if(!options||deliveryLoading||busy||approval?.state==='ready'||pendingAction()
          ||completed||!selected(boundView))return;
      const view=current(),target=panel,generation=optionsGeneration,original=options;
      if(!currentDeliveryCheck(deliveryCheck))deliveryCheck={view,target,generation,original,attempts:0,retryAt:0,timer:null,result:null,blocked:false};
      const check=deliveryCheck;
      if(automatic&&check.attempts>=2)return;
      if(check.timer!=null){root.clearTimeout(check.timer);check.timer=null;}
      if(!automatic){check.attempts=0;check.blocked=false;check.result=null;}
      check.attempts++;delete options.delivery_error;
      deliveryLoading=true;renderDeliveryStatus();
      try{
        const data=await readRequest({action:'delivery_options',ticket_id:view.ticket});
        if(!currentDeliveryCheck(check))return;
        if(data.ticket_id!==view.ticket||data.form_id!==options.context.schema.form_id
            ||data.context?.stamp!==options.context.stamp||data.context?.actor?.id!==options.context.actor?.id
            ||data.context?.requester?.id!==options.context.requester?.id){
          check.blocked=true;throw Error('The ticket changed during delivery checks. Refresh ticket details before sending.');
        }
        // A review may open while this read is in flight. Retain its bound
        // result until review closes instead of leaving delivery stuck forever.
        check.result=data;applyDeliveryCheck(check);
      }catch(error){
        if(currentDeliveryCheck(check)){
          options.delivery_error=error.message;
          if(error.errorKind==='sign_in_required')check.blocked=true;
          const delay=Math.max(1500,(Number(error.retryAfter)||0)*1000);
          if(delay>300000)check.blocked=true; // Keep long provider pauses explicit.
          check.retryAt=Date.now()+delay;renderDeliveryStatus();
        }
      }finally{
        if(currentDeliveryCheck(check)){deliveryLoading=false;renderDeliveryStatus();refreshActions();applyHandoffIntent();}
      }
    }
    function renderDeliveryStatus(){
      if(!panel||!options)return;
      const area=panel.querySelector('[data-submit-options]');
      let notice=area.querySelector('[data-delivery-status]');
      if(!options.delivery_deferred){notice?.remove();return;}
      if(!notice){notice=make('section');notice.dataset.deliveryStatus='';notice.setAttribute('role','status');area.prepend(notice);}
      notice.replaceChildren(make('p',deliveryLoading?'Disposition is ready. Checking customer delivery separately… Nothing sent.'
        :deliveryCheck?.result?'Delivery checks are ready and will update after the current review. This check does not send a reply.'
        :options.delivery_error?options.delivery_error+(!deliveryCheck?.blocked&&deliveryCheck?.attempts<2?' Retrying the read-only check automatically.':'')
        :'Customer delivery has not been verified. Disposition and internal-note review remain available.'));
      const retry=make('button',deliveryLoading?'Checking delivery…':'Retry delivery checks');retry.type='button';retry.className='secondary';retry.disabled=deliveryLoading||busy;
      retry.dataset.deliveryRetry='';
      retry.addEventListener('click',()=>{delete options.delivery_error;void loadDelivery();});notice.append(retry);
    }
    async function load({preserveSelections=false,requireSameIdentity=false}={}){
      if(busy||attachmentBusy||completed&&!replyNeedsVerification()||optionsLoading)return;
      const priorOptions=options,priorEdits={...edits},priorSuggested=new Set(suggestedFields),priorMessage=dispositionMessage;
      const view=current(),target=panel,generation=++optionsGeneration;optionsLoading=true;optionsError='';assignmentLoading=false;clearDeliveryCheck();
      dispositionLoading=false;dispositionMessage='';
      invalidate();
      panel.querySelector('[data-submit-load]').disabled=true;refreshActions();
      panel.querySelector('[data-submit-status]').textContent='Loading this ticket’s Zendesk form, status and delivery details…';
      try{const data=await readRequest({action:'options',ticket_id:view.ticket,defer_delivery:true},seconds=>{
        if(panel===target&&selected(view)&&generation===optionsGeneration)panel.querySelector('[data-submit-status]').textContent=`Loading ticket form and delivery controls… ${seconds}s. Saved reply status is checked separately.`;
      });if(!selected(view)||panel!==target||generation!==optionsGeneration)return;
        if(data.ticket_id!==view.ticket)throw Error('Ticket options did not match.');
        const sameContext=priorOptions&&priorOptions.context.stamp===data.context.stamp
          &&priorOptions.context.schema.form_id===data.context.schema.form_id
          &&priorOptions.context.requester?.id===data.context.requester?.id;
        const sameIdentity=priorOptions&&priorOptions.context.schema.form_id===data.context.schema.form_id
          &&priorOptions.context.requester?.id!=null&&priorOptions.context.requester.id===data.context.requester?.id
          &&priorOptions.context.actor?.id!=null&&priorOptions.context.actor.id===data.context.actor?.id;
        if(requireSameIdentity&&!sameIdentity)throw Error('The requester, form or signed-in operator changed. Review this ticket’s details before requesting another suggestion.');
        const guidanceChanged=Boolean(priorOptions&&data.disposition_source_revision
          &&priorOptions.disposition_source_revision!==data.disposition_source_revision);
        options=data;edits={};suggestedFields=new Set();
        if(sameContext||preserveSelections&&sameIdentity)for(const [id,value] of Object.entries(priorEdits)){
          if(priorSuggested.has(id)&&guidanceChanged)continue;
          if(!sameContext){
            if(priorSuggested.has(id))continue;
            const before=priorOptions.context.schema.fields.find(field=>String(field.id)===id);
            const field=data.context.schema.fields.find(field=>String(field.id)===id);
            if(!field?.editable||field.system||field.type!==before?.type)continue;
            if(['tagger','multiselect'].includes(field.type)&&!(Array.isArray(value)?value:[value]).every(v=>v==null||v===''||field.options.some(option=>option.value===v)))continue;
          }
          edits[id]=value;if(priorSuggested.has(id))suggestedFields.add(id);
        }
        if(guidanceChanged||!sameContext){dispositionAttempted=false;dispositionAutoRetry=false;dispositionAutoRuns=0;}
        if(sameContext&&!guidanceChanged)dispositionMessage=priorMessage;
        if(!sameContext&&!(preserveSelections&&sameIdentity)){assignmentEdit=null;assignmentPendingUser=null;statusChoice='unchanged';statusExplicit=false;modeExplicit=false;}
        else if(!sameContext&&statusChoice!=='unchanged'&&!data.context.schema.statuses.some(row=>String(row.id)===statusChoice)){
          statusChoice='unchanged';statusExplicit=false;
        }
        smsProvider=options.context.sms?.allowed?smsProviderKey():'';
        if(Array.isArray(data.saved_actions))savedActions=data.saved_actions.filter(row=>row.ticket_id===view.ticket);
        receiptsLoaded=true;receiptsError='';
        if(!modeExplicit)mode=replyAllowed()&&draftText(0).trim()&&!noReply(draftText(0))?replyMode():usableReply()?'fields_only':'internal_note';approval=null;
        if(sentAction(mode))mode='fields_only';
        defaultReplyStatus();
        panel.querySelector('[data-submit-review]').replaceChildren();renderOptions();
        panel.querySelector('[data-submit-status]').textContent='Ticket details loaded. Check your selections, then review.';
        panel.querySelector('[data-submit-load]').textContent='Refresh details';
        const pending=pendingAction();
        if(pending)show(pending,view);
        else if(['solved','closed'].includes(data.context.ticket_status)){
          const withheld=draftBlocksCompletion();
          // Preserve the just-loaded options while the current reply is
          // unsent, so this load can finish the send instead of completing.
          completion(!withheld,data.context.ticket_status,withheld);
          unsentReplyNotice(withheld?data.context.ticket_status:null);
        }
        onOptions(data);
        if(data.delivery_deferred&&!completed)void loadDelivery(true);
        return true;
      }catch(error){if(selected(view)&&panel===target){
        optionsError=error.message;
        panel.querySelector('[data-submit-status]').textContent=`Could not load ticket details: ${error.message}`;
        panel.querySelector('[data-submit-load]').textContent='Retry ticket details';
      }}finally{if(generation===optionsGeneration){optionsLoading=false;if(panel===target){panel.querySelector('[data-submit-load]').disabled=false;refreshStatus();refreshActions();applyHandoffIntent();}}}
    }
    function mergeCompleted(data){
      if(data?.state!=='completed'||!data.approval_id||refreshedMerges.has(data.approval_id)
          ||!selected(boundView)||String(data.selection?.target_ticket_id)!==boundView.ticket)return;
      refreshedMerges.add(data.approval_id);pendingMergeRefresh=data.approval_id;
      refreshActions();
    }
    function applyHandoffIntent(){
      if(!handoffIntent||!options||optionsLoading||busy||!selected(boundView)||handoffIntent.ticket!==boundView.ticket)return;
      if(pendingAction()){handoffIntent=null;openSettings();return;}
      if(handoffIntent.kind==='customer_reply'&&options.delivery_deferred){scheduleDeliveryCheck();return;}
      const intent=handoffIntent;handoffIntent=null;
      if(intent.kind==='customer_reply'&&(!usableReply()||!replyAllowed())){
        panel.querySelector('[data-submit-status]').textContent='No sendable customer reply is available for the continuing ticket. Review the no-response choice or the current delivery blocker.';openSettings();return;
      }
      mode=intent.kind==='customer_reply'?replyMode():'internal_note';modeExplicit=true;statusChoice='unchanged';
      if(intent.kind==='customer_reply'&&!needsStatusChoice()){
        const solved=options.context.schema.statuses.filter(row=>row.active&&row.status_category==='solved');
        if(solved.length===1)statusChoice=String(solved[0].id);
        else if(!options.context.schema.statuses.length)statusChoice='solved';
      }
      invalidate();renderOptions();openSettings();
      panel.querySelector('[data-submit-status]').textContent=intent.kind==='customer_reply'
        ?needsStatusChoice()?statusPrompt():'Post-merge reply selected for the continuing ticket. Review recipients and disposition, and '+(statusChoice==='unchanged'?'choose the appropriate Solved status':'review the proposed Solved status')+' before approving.'
        :'Post-merge internal note selected for the continuing ticket. Status and assignment stay unchanged unless you explicitly choose otherwise.';
    }
    function reviewHandoff(kind){
      if(!['customer_reply','internal_note'].includes(kind)||!selected(boundView))return false;
      handoffIntent={kind,ticket:boundView.ticket};
      if(!options&&!optionsLoading)void load();else applyHandoffIntent();return true;
    }
    async function prepare(){
      if(mergeHold()){refreshActions();return;}
      if(current().staleDraft){refreshActions();return;}
      if(isReply(mode)&&!usableReply()){invalidate();return;}
      if(!selected(boundView)||busy||attachmentBusy||completed||optionsLoading||!options||externalReply()&&isReply(mode)||pendingAction()||mode!=='fields_only'&&(isReply(mode)?sentReply():sentAction(mode)))return;
      if(mode==='sms_reply'&&attachments.some(item=>!item.content_url))return;
      if(replyStatusRequired()){refreshActions();openSettings();return;}
      if(current().busy){panel.querySelector('[data-submit-status]').textContent='Wait for this ticket’s draft to finish before reviewing a submission.';return;}
      const missing=missingFields();if(missing.length){refreshActions();openSettings();panel.querySelector(`[data-field-id="${missing[0].id}"]`)?.focus();return;}
      const view=current(),value=selection(),revision=++version;busy=true;preparing=true;refreshActions();openPreparing(view);
      panel.querySelector('[data-submit-review]').replaceChildren();panel.querySelector('[data-submit-status]').textContent='Preparing a read-only approval…';
      try{const data=await readRequest({action:'prepare',ticket_id:view.ticket,selection:value});
        if(selected(view)&&!current().staleDraft&&revision===version&&JSON.stringify(selection())===JSON.stringify(value))show(data,view);
      }catch(error){if(selected(view)&&revision===version){openReviewFailure(error,view);panel.querySelector('[data-submit-status]').textContent='Review could not be prepared. '+error.message;await receipts(true,true);}}finally{busy=false;preparing=false;if(!completed)refreshStatus();refreshActions();}
    }
    async function submit(){
      if(mergeHold()){invalidate();refreshActions();return;}
      if(busy||!approval||approval.state!=='ready')return;
      if(isReply(approval.mode)&&sentReply()){invalidate();return;}
      // A solve/close that skips the current customer reply requires the
      // review acknowledgment; an approval alone never implies it.
      if(approval.mode==='fields_only'&&replyNeedsVerification()&&['solved','closed'].includes(approval.plan?.status)
          &&!reviewDialog.querySelector('[data-submit-unsent-ack]:checked'))return;
      if(externalReply()&&isReply(approval.mode)){invalidate();return;}
      if(current().busy||current().staleDraft){invalidate();refreshActions();return;}
      const approved=approval;if(!selected(approved.view)||JSON.stringify(selection())!==JSON.stringify(approved.selection)||Date.now()/1000>approved.expires_at){invalidate();return;}
      busy=true;reviewBusy(true);reviewDialog.setAttribute('aria-busy','true');
      const button=reviewDialog.querySelector('[data-submit-approve]');if(button)button.textContent=isReply(approved.mode)?'Sending…':approved.mode==='fields_only'?'Saving…':'Posting…';
      const progress=reviewDialog.querySelector('[data-submit-progress]');if(progress)startProgress(progress,approved.mode==='sms_reply'
        ?'SMS requires fresh checks, a one-use send rule, cleanup and handoff verification. Submitting once; please don’t retry.'
        :'Submitting once and waiting for Zendesk confirmation. Please don’t retry.',true);
      for(const n of panel.querySelectorAll('button,select,input,textarea'))n.disabled=true;
      const editors=[...output.querySelectorAll('.copy-card > textarea')];for(const n of editors)n.disabled=true;
      panel.querySelector('[data-submit-status]').textContent='Submitting this approved action once…';
      try{const data=await request({action:'submit',ticket_id:approved.ticket_id,approval_id:approved.approval_id,selection:approved.selection});if(selected(approved.view)){show(data,approved.view,true);confirmed(data,approved.view);}
      }catch(error){if(selected(approved.view))show({...approved,state:'unconfirmed'},approved.view);}finally{busy=false;reviewBusy(false);reviewDialog.removeAttribute('aria-busy');for(const n of editors)n.disabled=false;if(panel&&selected(approved.view))for(const n of panel.querySelectorAll('button,select,input,textarea'))n.disabled=false;if(!completed)refreshStatus();refreshActions();}
    }
    async function verify(){
      if(busy||!approval||!selected(approval.view))return;const approved=approval;busy=true;verifying=true;refreshActions();
      panel.querySelector('[data-submit-status]').textContent='Checking the saved attempt and SMS handoff. No message is being resent.';
      try{const data=await readRequest({action:'verify',ticket_id:approved.ticket_id,approval_id:approved.approval_id},seconds=>{
        if(selected(approved.view))panel.querySelector('[data-submit-status]').textContent=`Verifying the saved attempt… ${seconds}s. No message is being resent.`;
      });if(selected(approved.view)){show(data,approved.view,true);confirmed(data,approved.view);}
      }catch(error){if(selected(approved.view))panel.querySelector('[data-submit-status]').textContent='Verification is unavailable. Check Zendesk; do not submit again.';}finally{busy=false;verifying=false;if(!completed)refreshStatus();refreshActions();}
    }
    async function receipts(passive=false,preparingRecovery=false){
      if(busy&&!preparingRecovery)return;const view=current(),revision=++version;
      try{const data=await request({action:'receipts',ticket_id:view.ticket});if(!selected(view)||revision!==version)return;
        // A previous confirmed action is not the outcome of this failed review.
        // Recover uncertain attempts, but keep the current preparation error.
        const row=(data.actions||[]).find(r=>['checking','submitting','unconfirmed'].includes(r.state))||(!preparingRecovery&&(data.actions||[]).find(r=>['confirmed','stale'].includes(r.state)));
        if(row)show(row,view);else if(!passive)panel.querySelector('[data-submit-status]').textContent='No saved submission attempt for this ticket.';
        refreshStatus();refreshActions();
      }catch(error){if(selected(view))panel.querySelector('[data-submit-status]').textContent=error.message;}
    }
    async function restoreReceipts(){
      // The local submission journal must not wait for remote forms, account
      // authentication, delivery checks or a browser. This never verifies or
      // retries a write. Bind every late result to its originating view.
      const view=current(),target=panel;receiptsLoading=true;
      try{
        const data=await readRequest({action:'receipts',ticket_id:view.ticket});
        if(!selected(view)||panel!==target||receiptsLoaded||busy||approval?.state==='ready')return;
        if(data.status!=='finished'||!Array.isArray(data.actions))throw Error('Saved submission receipts could not be loaded.');
        savedActions=data.actions.filter(row=>row.ticket_id===view.ticket);receiptsLoaded=true;receiptsError='';
        const row=pendingAction()||savedActions.find(row=>row.state==='confirmed'&&row.context&&row.plan
          &&(row.mode==='fields_only'||(row.selection?.body??row.body)===draftText(isReply(row.mode)?0:1)));
        if(row)show(row,view);
      }catch(error){if(selected(view)&&panel===target&&!receiptsLoaded)receiptsError=error.message;}
      finally{if(selected(view)&&panel===target){receiptsLoading=false;refreshStatus();refreshActions();}}
    }
    function attach(merge){
      const view=current(),cards=output.querySelectorAll('.copy-card');
      const next=view.route==='zendesk'&&view.ticket&&view.renderedTicket===view.ticket
        &&cards[0]?.dataset.deliverable==='customer-reply'&&cards[1]?.dataset.deliverable==='internal-note'?cards[1]:null;
      if(next===card&&panel?.isConnected&&selected(boundView))return;
      // Only a verified replacement in this exact view can keep the form.
      // Retire the old approval and refresh details with identity checks.
      if(next&&panel?.isConnected&&selected(boundView)&&merge?.follow_up?.automatic_pair
          &&merge.selection.target_ticket_id===view.ticket&&merge.follow_up.state==='ready'
          &&merge.follow_up.request_id===view.draftRequestId&&merge.follow_up.draft_version===view.draftVersion
          &&root.TicketMerge.currentFor(view.ticket)?.approval_id===merge.approval_id){
        card=next;boundView=view;panel.dataset.mergedDraft=view.draftRequestId;
        pendingMergeRefresh=merge.approval_id;
        invalidate();return;
      }
      output.querySelector('[data-ticket-completion]')?.remove();delete output.dataset.ticketComplete;delete output.dataset.showCompletedDrafts;
      output.querySelector('[data-ticket-reply-unsent]')?.remove();
      output.querySelector('[data-ticket-reply-checking]')?.remove();
      output.querySelector('[data-ticket-submission-outcome]')?.remove();
      output.querySelector('[data-ticket-current-status]')?.remove();
      ++version;++attachmentGeneration;++optionsGeneration;clearDeliveryCheck();closeSettings();panel?.remove();settingsDialog=null;actionRow=null;optionsLoading=false;assignmentLoading=false;receiptsLoaded=false;receiptsLoading=false;receiptsError='';optionsError='';dispositionLoading=false;dispositionRecovering=false;pendingMergeRefresh=null;refreshedMerges.clear();dispositionMessage='';dispositionAttempted=false;dispositionAutoRetry=false;dispositionAutoRuns=0;suggestedFields=new Set();attachments=[];attachmentBusy=false;savedActions=[];card=next;panel=null;options=null;approval=null;edits={};assignmentEdit=null;assignmentPendingUser=null;completed=false;statusExplicit=false;closeReview();boundView=view;if(!card)return;
      attachmentMessage='';
      panel=make('section');panel.className='ticket-submit-panel ticket-submit-dock';panel.setAttribute('aria-label','Zendesk disposition and submission');
      const target=panel,guard=handler=>()=>{if(panel===target&&selected(view))return handler();};
      const header=make('div');header.className='ticket-submit-header';const intro=make('div');intro.append(make('h3','Disposition & submit'),make('p','Choose how to finish this ticket. You stay in control of the final action.'));header.append(intro);
      const loadButton=make('button','Refresh details');loadButton.type='button';loadButton.className='secondary';loadButton.dataset.submitLoad='';loadButton.addEventListener('click',guard(load));
      const more=make('details');more.className='ticket-submit-more';more.append(make('summary','More options'));
      const recover=make('button','Check saved submission');recover.type='button';recover.className='secondary';recover.addEventListener('click',guard(()=>receipts()));more.append(recover);
      const toolbar=make('div');toolbar.className='ticket-submit-toolbar';toolbar.append(loadButton,more);
      const statusLine=make('p','Loading ticket details automatically…');statusLine.dataset.submitStatus='';statusLine.setAttribute('role','status');
      const statusDetails=make('details');statusDetails.className='ticket-dock-details';statusDetails.append(make('summary','Details'),statusLine);
      statusDetails.addEventListener('keydown',event=>{if(event.key==='Escape'&&statusDetails.open){event.preventDefault();event.stopPropagation();statusDetails.open=false;statusDetails.querySelector('summary').focus({preventScroll:true});}});
      const pending=make('p');pending.dataset.submitPending='';pending.hidden=true;pending.className='ticket-submit-hint';pending.setAttribute('role','status');
      const sent=make('p');sent.dataset.submitSent='';sent.hidden=true;sent.className='ticket-submit-sent';sent.setAttribute('role','status');
      const form=make('div');form.dataset.submitOptions='';const review=make('div');review.dataset.submitReview='';
      const nextButton=make('button','Next open ticket');nextButton.type='button';nextButton.dataset.nextOpen='';nextButton.hidden=true;
      nextButton.addEventListener('click',async()=>{if(panel!==target||!selected(view)||!completed||busy||nextButton.disabled)return;nextButton.disabled=true;try{await nextOpen(view);}catch(_){if(selected(view)){statusLine.textContent='Could not open the next ticket. Your completed ticket has not been resubmitted.';statusDetails.querySelector('summary').textContent='Next ticket unavailable';}}finally{nextButton.disabled=false;}});
      const dispositionButton=make('button','Disposition');dispositionButton.type='button';dispositionButton.className='secondary';dispositionButton.dataset.ticketDisposition='';dispositionButton.setAttribute('aria-haspopup','dialog');dispositionButton.setAttribute('aria-controls','ticket-disposition');dispositionButton.addEventListener('click',guard(openSettings));
      const recoverButton=make('button','Verify submission outcome');recoverButton.type='button';recoverButton.dataset.ticketVerify='';recoverButton.hidden=true;recoverButton.addEventListener('click',guard(verify));
      const actions=make('div');actions.dataset.ticketDockActions='';actions.className='ticket-dock-actions';actions.append(dispositionButton,recoverButton,nextButton);header.append(actions);
      actionRow=make('div');actionRow.className='ticket-submit-review-action';
      const button=make('button','Review submission');button.type='button';button.dataset.submitPrepare='';button.setAttribute('aria-describedby','ticket-submit-review-hint');button.addEventListener('click',guard(prepare));
      const reviewHint=make('span','Loading ticket details…');reviewHint.dataset.submitReviewHint='';reviewHint.id='ticket-submit-review-hint';reviewHint.setAttribute('role','status');actionRow.append(button,reviewHint);actions.append(actionRow);
      settingsDialog=make('dialog');settingsDialog.id='ticket-disposition';settingsDialog.className='ticket-submit-modal ticket-disposition-modal';settingsDialog.setAttribute('aria-labelledby','ticket-disposition-title');
      const settingsHeader=make('header');settingsHeader.className='ticket-submit-modal-header';const settingsTitles=make('div');const title=make('h2','Disposition & submit');title.id='ticket-disposition-title';settingsTitles.append(title,make('p',`Ticket #${view.ticket} · Proposed changes only. Review before submitting.`));
      const close=make('button','Close');close.type='button';close.className='secondary';close.dataset.dispositionClose='';close.setAttribute('aria-label','Close disposition');close.addEventListener('click',()=>closeSettings(true));settingsHeader.append(settingsTitles,close);
      const scroll=make('div');scroll.className='ticket-submit-modal-scroll ticket-disposition-scroll';scroll.tabIndex=0;scroll.append(toolbar,pending,sent,form,review);
      const footer=make('footer');footer.className='ticket-submit-modal-footer ticket-disposition-footer';settingsDialog.append(settingsHeader,scroll,footer);
      settingsDialog.addEventListener('keydown',event=>event.stopPropagation());
      settingsDialog.addEventListener('cancel',event=>{event.preventDefault();if(!busy)closeSettings(true);});
      settingsDialog.addEventListener('close',()=>{if(!settingsDialog?.open)closeSettings();});
      panel.append(header,statusDetails,settingsDialog);dock.prepend(panel);refreshStatus();void restoreReceipts();if(!completed||replyNeedsVerification())void load();
    }
    output.addEventListener('input',event=>{if(!event.target.closest('.ticket-submit-panel'))invalidate();});
    reviewDialog.addEventListener('keydown',event=>event.stopPropagation());
    reviewDialog.addEventListener('cancel',event=>{if(busy){event.preventDefault();if(preparing)invalidate();}});
    reviewDialog.addEventListener('close',()=>{
      if(reviewDialog.open)return;
      const view=reviewView;reviewView=null;
      if(approval?.state==='ready')invalidate();
      reviewDialog.replaceChildren();
      if(selected(view)&&!settingsDialog?.open)panel?.querySelector('[data-submit-prepare]')?.focus({preventScroll:true});
    });
    const observer=new MutationObserver(records=>{
      // Filter each self-update before testing draft mutations. A receipt update
      // and a panel hint can share one batch without changing the approved text.
      const changes=records.filter(r=>!r.target.closest?.('.ticket-submit-panel')
        &&!(r.addedNodes.length>0&&[...r.addedNodes].every(n=>n===panel)&&r.removedNodes.length===0));
      if(!changes.length)return;
      const old=card;attach();
      if(old===card&&changes.some(r=>[...output.querySelectorAll('.copy-card')].some(c=>c.contains(r.target))))invalidate();
    });
    root.addEventListener?.('focus',scheduleDeliveryCheck);
    document.addEventListener('visibilitychange',scheduleDeliveryCheck);
    observer.observe(output,{childList:true,subtree:true});attach();return {attach,invalidate,refreshStatus,refreshActions,openSettings,draftDeliveryState,reviewHandoff,mergeCompleted};
  }
  root.TicketSubmit={create,replyIntent,isNoReply:noReply};
})(typeof window==='undefined'?globalThis:window);
