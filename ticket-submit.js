/* Ticket-bound form options and exact-payload approval. No AI calls. */
(function(root){
  'use strict';
  function create({document,request,current,onConfirmed=()=>{},nextOpen=()=>{}}){
    const output=document.querySelector('#output');
    let card=null,panel=null,options=null,approval=null,version=0,busy=false,completed=false;
    let mode='internal_note',statusChoice='unchanged',edits={};
    let attachments=[],attachmentBusy=false,attachmentGeneration=0;
    let optionsGeneration=0,optionsLoading=false,preparing=false;
    let savedActions=[];
    const uncertainStates=['checking','submitting','unconfirmed'];
    const pendingAction=()=>savedActions.find(row=>uncertainStates.includes(row.state));
    const sentAction=kind=>savedActions.find(row=>row.state==='confirmed'&&row.mode===kind
      &&row.body===draftText(kind==='email_reply'?0:1)
      &&(kind!=='email_reply'||row.context?.incoming_id===options?.context.incoming_id));
    const fileSize=n=>n<1048576?`${Math.ceil(n/1024)} KiB`:`${(n/1048576).toFixed(1)} MiB`;
    const make=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
    const reviewDialog=make('dialog');reviewDialog.id='ticket-submit-review';reviewDialog.className='ticket-submit-modal';
    reviewDialog.setAttribute('aria-labelledby','ticket-submit-review-title');reviewDialog.setAttribute('aria-describedby','ticket-submit-review-description');
    document.body.append(reviewDialog);let reviewView=null;
    const noReply=text=>/^\s*\[?(?:no (?:(?:customer )?(?:reply|response)|outbound(?: message| reply)?|need to (?:reply|respond))|do not (?:reply|send)|not applicable|n\/a)\b/i.test(text);
    const labelText=text=>String(text??'').replace(/\s*::\s*/g,' › ');
    const selected=view=>{const now=current();return Boolean(view)&&now.route==='zendesk'&&now.ticket===view.ticket&&now.renderedTicket===view.ticket&&now.version===view.version;};
    const draftText=index=>{
      const target=output.querySelectorAll('.copy-card')[index],editor=target?.querySelector('textarea');
      return (editor&&!editor.hidden?editor.value:target?.querySelector('pre')?.textContent||'').replace(/\r\n/g,'\n');
    };
    const usableReply=()=>Boolean(draftText(0).trim())&&!noReply(draftText(0));
    // A private note must not stand in for a public reply that still needs to
    // be copied into Zendesk (including SMS/phone-number conversations).
    const externalReply=()=>Boolean(options&&!options.context.email.allowed&&usableReply()&&!sentAction('email_reply')&&!pendingAction());
    const message=()=>{
      if(mode==='fields_only')return '';
      return draftText(mode==='email_reply'?0:1);
    };
    const modeHint=()=>mode==='fields_only'?'Only disposition and status will be updated. Neither draft will be posted.':mode==='email_reply'
      ? noReply(draftText(0))||!draftText(0).trim()?'This draft has no sendable customer reply. Choose internal note or disposition/status only.':'Customer reply selected. You’ll review the recipients before sending.'
      : noReply(draftText(0))?'No customer reply is needed for this draft. Internal note is selected.'
      : !draftText(0).trim()?'No customer reply draft is available. Internal note is selected.'
      : !options?.context.email.allowed?'Email delivery could not be verified. Internal note is selected; no customer reply can be sent from here.'
      :'Only the internal note will be posted. The customer reply will not be sent.';
    const status=()=>options?.context.schema.statuses.find(s=>String(s.id)===statusChoice);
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
      return options.context.schema.fields.filter(field=>{
        const id=String(field.id);if(!field.editable||!visible.has(id)||!required.has(id))return false;
        const value=values[id];
        if(value==null||value===false||typeof value==='string'&&!value.trim()||Array.isArray(value)&&!value.length)return true;
        if(field.type==='tagger')return !field.options.some(option=>option.value===value);
        if(field.type==='multiselect')return !Array.isArray(value)||value.some(v=>!field.options.some(option=>option.value===v));
        return false;
      });
    }
    function selection(){
      const {visible}=branch(),fields={};
      for(const [id,value] of Object.entries(edits))if(visible.has(id)&&JSON.stringify(value)!==JSON.stringify(options.values[id]))fields[id]=value;
      const chosen=status();
      return {mode,body:message(),status:chosen?.status_category||(statusChoice==='unchanged'?'unchanged':statusChoice),custom_status_id:chosen?.id??null,fields,
        ...(attachments.length?{attachment_ids:attachments.map(v=>v.id)}:{})};
    }
    function closeReview(){if(reviewDialog.open)reviewDialog.close();reviewDialog.replaceChildren();reviewDialog.removeAttribute('aria-busy');}
    function completion(value,category='solved'){
      if(!panel)return;
      const wasCompleted=completed;completed=value;
      panel.classList.toggle('ticket-submit-completed',value);
      panel.querySelector('h3').textContent=value?'✓ Done':'Disposition & submit';
      panel.querySelector('.ticket-submit-header p').textContent=value?`${category==='closed'?'Closed':'Solved'} in Zendesk. This ticket is complete.`:'Choose how to finish this ticket. You stay in control of the final action.';
      panel.querySelector('[data-submit-options]').hidden=value;
      panel.querySelector('[data-submit-load]').hidden=value;
      panel.querySelector('[data-next-open]').hidden=!value;
      if(value){
        approval=null;closeReview();
        if(!wasCompleted)panel.querySelector('[data-submit-status]').textContent='No further submission is needed. You can move on to an open ticket.';
      }else if(wasCompleted){
        options=null;edits={};panel.querySelector('[data-submit-options]').replaceChildren();
        panel.querySelector('[data-submit-status]').textContent='Load the current ticket details before making any further changes.';
      }
    }
    function refreshStatus(){
      // Live ticket status is not proof that an uncertain write succeeded.
      if(!panel||busy||pendingAction()||uncertainStates.includes(approval?.state))return;
      const ticket=current().ticketStatus;
      completion(Boolean(ticket&&!ticket.stale&&!ticket.unavailable&&['solved','closed'].includes(ticket.status)),ticket?.status);
      refreshActions();
    }
    function refreshActions(){
      if(!panel)return;
      const sent=options&&sentAction('email_reply'),duplicate=options&&mode!=='fields_only'&&sentAction(mode);
      const notice=panel.querySelector('[data-submit-sent]');
      notice.hidden=!sent||completed;
      notice.textContent=sent?'✓ Reply already sent — recorded in Zendesk. This does not mean the ticket is solved. Finish with disposition/status only; the reply will not be sent again.':'';
      const modeSelect=panel.querySelector('[aria-label="What to submit"]');
      if(modeSelect)for(const choice of modeSelect.options){
        if(choice.value==='email_reply')choice.disabled=!options.context.email.allowed||!usableReply()||Boolean(sentAction('email_reply'));
        if(choice.value==='internal_note')choice.disabled=Boolean(sentAction('internal_note'));
      }
      panel.hidden=!completed&&externalReply();
      const view=current(),blocked=Boolean(view.busy);
      const hint=panel.querySelector('[data-submit-pending]');
      hint.hidden=completed||(!blocked&&!view.sourceSaving);
      hint.textContent=blocked?'Your draft is still being updated. You can choose ticket options now; review becomes available when the draft is ready.'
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
        const missing=missingFields();button.disabled=completed||blocked||busy||optionsLoading||attachmentBusy||missing.length>0||Boolean(duplicate)||Boolean(pendingAction());
        button.textContent=preparing?'Preparing review…':'Review submission';
        const hint=panel.querySelector('[data-submit-review-hint]');
        if(hint)hint.textContent=pendingAction()?'Verify the saved attempt before making another submission.':duplicate?'Already recorded. Choose disposition/status only; do not resend.':missing.length?`Complete before review: ${missing.map(field=>field.title).join(', ')}.`:'Review first. Nothing changes yet.';
      }
    }
    function confirmed(result,view){
      if(result.state!=='confirmed'||!selected(view))return;
      // Navigation is separate from the write result; a navigation failure must
      // never turn a confirmed submission into an uncertain/retryable action.
      Promise.resolve().then(()=>onConfirmed(result,view)).catch(()=>{});
    }
    function reviewBusy(value){for(const button of reviewDialog.querySelectorAll('button'))button.disabled=value;}
    function invalidate(){++version;if(!pendingAction())approval=null;closeReview();if(panel&&!busy&&!completed&&!pendingAction()){panel.querySelector('[data-submit-review]').replaceChildren();panel.querySelector('[data-submit-status]').textContent='Review the latest text and selections before submitting.';const hint=panel.querySelector('.ticket-submit-mode-hint');if(hint)hint.textContent=modeHint();}refreshActions();}
    function openPreparing(view){
      reviewView=view;reviewDialog.replaceChildren();reviewDialog.setAttribute('aria-busy','true');
      const header=make('header');header.className='ticket-submit-modal-header';const titles=make('div');
      const title=make('h2','Preparing submission review…');title.id='ticket-submit-review-title';
      const description=make('p',`Ticket #${view.ticket} · Checking current Zendesk details. Nothing has been sent.`);description.id='ticket-submit-review-description';
      titles.append(title,description);const close=make('button','Back to edit');close.type='button';close.className='secondary';close.addEventListener('click',invalidate);header.append(titles,close);
      const progress=make('p','Verifying the ticket, recipients and exact submission before approval…');progress.className='ticket-submit-modal-scroll';progress.setAttribute('role','status');
      reviewDialog.append(header,progress);if(!reviewDialog.open)reviewDialog.showModal();close.focus({preventScroll:true});
    }
    function openReview(result,view){
      reviewView=view;reviewDialog.replaceChildren();reviewDialog.removeAttribute('aria-busy');
      const header=make('header');header.className='ticket-submit-modal-header';const titles=make('div');
      const title=make('h2',result.mode==='email_reply'?'Review customer reply':result.mode==='fields_only'?'Review ticket changes':'Review internal note');title.id='ticket-submit-review-title';
      const description=make('p',`Ticket #${result.ticket_id} · ${result.context.subject}`);description.id='ticket-submit-review-description';
      description.title=description.textContent;
      titles.append(title,description);const close=make('button','Close');close.type='button';close.className='secondary';close.autofocus=true;close.setAttribute('aria-label','Close submission review');close.addEventListener('click',closeReview);header.append(titles,close);
      const scroll=make('div');scroll.className='ticket-submit-modal-scroll';scroll.tabIndex=0;
      const info=make('dl');info.className='ticket-submit-modal-summary';
      if(result.mode==='email_reply')for(const [label,items] of [['To',result.context.email?.to],['CC',result.context.email?.cc]])info.append(make('dt',label),make('dd',(items||[]).map(u=>`${u.name||''} <${u.email}>`).join(', ')||'None'));
      else info.append(make('dt','Action'),make('dd',result.mode==='fields_only'?'Disposition/status only · no message':'Private internal note · no customer reply'));
      const nextStatus=result.plan?.status;
      info.append(make('dt','Ticket status'),make('dd',nextStatus==='unchanged'?`Keep current (${result.context.ticket_status})`:nextStatus?.replace(/^./,s=>s.toUpperCase())||'Keep current'));
      for(const item of result.plan?.review_fields||[])info.append(make('dt',item.field),make('dd',labelText(item.value)));
      if(result.mode==='email_reply')info.append(make('dt','Attachments'),make('dd',result.plan?.attachments?.length?result.plan.attachments.map(v=>`${v.name} (${fileSize(v.size)})`).join('\n'):'None'));
      scroll.append(info);
      if(result.body){const message=make('section');message.className='ticket-submit-modal-message';message.append(make('h3',result.mode==='email_reply'?'Exact reply':'Exact internal note'),make('pre',result.body));scroll.append(message);}
      const extra=make('details');extra.className='ticket-submit-modal-extra';extra.append(make('summary','More details'));
      extra.append(make('p',`Submitting as ${[result.context.actor?.name,result.context.actor?.email].filter(Boolean).join(' · ')}`));
      if(result.mode==='email_reply')extra.append(make('p','Internal followers: '+((result.context.email?.followers||[]).map(u=>`${u.name||''} <${u.email}>`).join(', ')||'None')));
      extra.append(make('p','Zendesk automations may notify participants. Review the exact text, recipients, disposition and status before approving.'));scroll.append(extra);
      const footer=make('footer');footer.className='ticket-submit-modal-footer';
      const back=make('button','Back to edit');back.type='button';back.className='secondary';back.addEventListener('click',closeReview);
      const prefix=result.mode==='email_reply'?'Send reply':result.mode==='fields_only'?'Save changes':'Post internal note';
      const button=make('button',prefix+(nextStatus!=='unchanged'?` & mark ${nextStatus}`:''));button.type='button';button.dataset.submitApprove='';button.addEventListener('click',submit);
      const progress=make('p');progress.dataset.submitProgress='';progress.setAttribute('role','status');progress.hidden=true;
      footer.append(progress,back,button);reviewDialog.append(header,scroll,footer);
      if(!reviewDialog.open)reviewDialog.showModal();
      scroll.scrollTop=0;close.focus({preventScroll:true});
    }
    function renderFields(){
      const area=panel.querySelector('[data-submit-fields]');area.replaceChildren();
      const {values,visible,required}=branch();
      for(const field of options.context.schema.fields){
        const id=String(field.id);if(!visible.has(id)||!field.editable)continue;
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
          invalidate();if(options.context.schema.conditions.some(c=>String(c.parent_field_id)===id))renderFields();
        };
        input.addEventListener(['tagger','multiselect','checkbox'].includes(field.type)?'change':'input',update);
        label.append(input);area.append(label);
      }
      area.closest('[data-submit-disposition]').hidden=!area.childElementCount;refreshActions();
    }
    function renderAttachments(){
      const host=panel?.querySelector('[data-submit-attachments]');if(!host)return;
      host.hidden=mode!=='email_reply';host.replaceChildren();
      const details=make('details');details.open=attachments.length>0;details.className='ticket-submit-attachments';
      details.append(make('summary',attachments.length?`Attachments (${attachments.length})`:'Attach files (optional)'));
      const drop=make('div');drop.className='ticket-submit-drop';drop.dataset.attachmentDrop='';
      const label=make('label','Choose files or drop them here');const input=make('input');input.type='file';input.multiple=true;
      input.accept='.pdf,.png,.jpg,.jpeg,.docx,.xlsx,.txt,.csv';input.setAttribute('aria-label','Attach files to customer reply');input.disabled=attachmentBusy||busy;
      input.addEventListener('change',()=>addFiles([...input.files]));label.append(input);drop.append(label);
      drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('drag-over');});
      drop.addEventListener('dragleave',()=>drop.classList.remove('drag-over'));
      drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('drag-over');void addFiles([...e.dataTransfer.files]);});details.append(drop);
      const hint=make('p','PDF, PNG, JPG, DOCX, XLSX, TXT or CSV. Up to 5 files · 10 MiB each · 20 MiB total. Files expire after one hour; uploaded to Zendesk only after you approve sending.');hint.className='ticket-submit-attachment-hint';details.append(hint);
      const list=make('ul');list.className='ticket-submit-attachment-list';
      for(const item of attachments){
        const row=make('li');row.append(make('span',`${item.name} · ${fileSize(item.size)}`));
        const remove=make('button','Remove');remove.type='button';remove.className='secondary';remove.setAttribute('aria-label',`Remove ${item.name}`);remove.disabled=attachmentBusy||busy;
        remove.addEventListener('click',async()=>{
          if(busy||attachmentBusy)return;const view=current(),generation=attachmentGeneration;attachmentBusy=true;invalidate();renderAttachments();
          try{await request({action:'remove_attachment',ticket_id:view.ticket,attachment_id:item.id});
            if(selected(view)&&generation===attachmentGeneration)attachments=attachments.filter(v=>v.id!==item.id);
          }catch(error){if(selected(view)&&generation===attachmentGeneration)panel.querySelector('[data-submit-status]').textContent=error.message;}
          finally{if(generation===attachmentGeneration){attachmentBusy=false;renderAttachments();}}
        });row.append(remove);list.append(row);
      }
      details.append(list);if(attachmentBusy)details.append(make('p','Updating local attachments…'));host.append(details);
    }
    async function addFiles(files){
      if(busy||attachmentBusy||completed||mode!=='email_reply'||!files.length)return;
      if(attachments.length+files.length>5||files.some(f=>!f.size||f.size>10*1048576)||attachments.reduce((n,f)=>n+f.size,0)+files.reduce((n,f)=>n+f.size,0)>20*1048576){
        panel.querySelector('[data-submit-status]').textContent='Choose up to 5 nonempty files, at most 10 MiB each and 20 MiB total.';return;
      }
      const view=current(),generation=attachmentGeneration;attachmentBusy=true;invalidate();renderAttachments();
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
        panel.querySelector('[data-submit-status]').textContent='Files added locally. Review the reply and attachments before sending.';
      }catch(error){if(selected(view)&&generation===attachmentGeneration)panel.querySelector('[data-submit-status]').textContent=error.message;}
      finally{if(generation===attachmentGeneration){attachmentBusy=false;renderAttachments();}}
    }
    function renderOptions(){
      const area=panel.querySelector('[data-submit-options]');area.replaceChildren();
      const layout=make('div');layout.className='ticket-submit-choices';
      const modeLabel=make('label','What to submit');const modeSelect=make('select');modeSelect.setAttribute('aria-label','What to submit');
      const usableReply=Boolean(draftText(0).trim())&&!noReply(draftText(0));
      for(const [value,title] of [['email_reply','Customer reply'],['internal_note','Internal note · no customer reply'],['fields_only','Disposition/status only · no message']]){
        const option=make('option',title);option.value=value;option.disabled=value==='email_reply'&&(!options.context.email.allowed||!usableReply);modeSelect.append(option);
      }
      modeSelect.value=mode;modeSelect.addEventListener('change',()=>{
        if((attachments.length||attachmentBusy)&&modeSelect.value!=='email_reply'){modeSelect.value=mode;panel.querySelector('[data-submit-status]').textContent='Remove customer attachments before choosing a different action.';return;}
        mode=modeSelect.value;invalidate();renderAttachments();
      });modeLabel.append(modeSelect);
      const statusLabel=make('label','Ticket status');const statusSelect=make('select');statusSelect.setAttribute('aria-label','Ticket status');
      const keep=make('option',`Keep current (${options.context.ticket_status})`);keep.value='unchanged';statusSelect.append(keep);
      const statuses=options.context.schema.statuses.filter(s=>['open','pending','solved'].includes(s.status_category)&&s.active);
      for(const item of statuses.length?statuses:[{id:'open',agent_label:'Open'},{id:'pending',agent_label:'Pending'},{id:'solved',agent_label:'Solved'}]){
        const option=make('option',item.agent_label||item.status_category);option.value=String(item.id);statusSelect.append(option);
      }
      statusSelect.value=statusChoice;statusSelect.addEventListener('change',()=>{statusChoice=statusSelect.value;invalidate();renderFields();});statusLabel.append(statusSelect);
      const statusHint=make('small','Stays unchanged unless you choose a new status and approve it.');statusHint.className='ticket-submit-status-hint';statusLabel.append(statusHint);
      layout.append(modeLabel,statusLabel);area.append(layout);
      const choiceHint=make('p',modeHint());
      choiceHint.className='ticket-submit-mode-hint';area.append(choiceHint);
      const disposition=make('section');disposition.dataset.submitDisposition='';area.append(disposition);
      const heading=make('div');heading.className='ticket-submit-field-heading';heading.append(make('h4','Disposition'),make('span','Prefilled from Zendesk'));disposition.append(heading);
      const formInfo=make('p',`${options.context.schema.form_name} · Required fields are marked *.`);formInfo.className='ticket-submit-form-info';disposition.append(formInfo);
      if(!options.context.email.allowed){const extra=make('details');extra.className='ticket-submit-delivery-details';extra.append(make('summary','Why is customer reply unavailable?'),make('p',options.context.email.reason));area.append(extra);}
      const fields=make('div');fields.dataset.submitFields='';fields.className='ticket-submit-fields';disposition.append(fields);renderFields();
      const actions=make('div');actions.className='ticket-submit-review-action';const button=make('button','Review submission');button.type='button';button.dataset.submitPrepare='';button.setAttribute('aria-describedby','ticket-submit-review-hint');button.addEventListener('click',prepare);const reviewHint=make('span','Review first. Nothing changes yet.');reviewHint.dataset.submitReviewHint='';reviewHint.id='ticket-submit-review-hint';reviewHint.setAttribute('role','status');actions.append(button,reviewHint);area.append(actions);
      const files=make('div');files.dataset.submitAttachments='';area.append(files);renderAttachments();
      refreshActions();
    }
    function show(result,view,live=false){
      if(!panel||!selected(view)||result.ticket_id!==view.ticket)return;
      if(result.state==='resolved'){
        if(pendingAction())return;
        completion(true,result.ticket_status);refreshActions();return;
      }
      if(result.approval_id&&result.state!=='ready')savedActions=[result,...savedActions.filter(row=>row.approval_id!==result.approval_id)];
      const area=panel.querySelector('[data-submit-review]');area.replaceChildren();
      const statusLine=panel.querySelector('[data-submit-status]');
      if(result.state==='ready'){
        approval={...result,view};statusLine.textContent='Review the exact submission in the review window. Nothing has been sent.';
        const text=make('p','Your selections are ready for review. Use Back to edit to make changes.');text.className='ticket-submit-review-ready';area.append(text);
        openReview(result,view);return;
      }
      if(['checking','submitting','unconfirmed'].includes(result.state))completion(false);
      approval=['checking','submitting','unconfirmed'].includes(result.state)?{...result,view}:null;closeReview();
      if(result.state==='confirmed'){
        attachments=[];renderAttachments();
        // A confirmed message must not remain the next sendable selection.
        // Keep the chosen disposition/status, but require a new approval.
        if(options&&mode!=='fields_only'&&sentAction(mode)){mode='fields_only';renderOptions();}
        if(live&&['solved','closed'].includes(result.plan?.status))completion(true,result.plan.status);
        statusLine.textContent=result.mode==='fields_only'?'Disposition/status update confirmed. No message was posted.':result.mode==='email_reply'?'Public reply recorded in Zendesk.':'Internal note confirmed in Zendesk.';
        if(result.status_change_requested)statusLine.textContent+=` Ticket submitted as ${result.plan.status}.`;
        if(result.mode==='email_reply')statusLine.textContent+=result.delivery_state==='notification_recorded'?' Email notification recorded; delivery is not yet verified.':' Email notification is not verified. Check Zendesk before any resend.';
        if(!completed&&result.mode==='email_reply'&&result.plan?.status==='unchanged')statusLine.textContent+=' Ticket status was left unchanged. Review disposition/status only to finish without resending.';
        approval=null;
      }else if(result.state==='stale'){
        statusLine.textContent='The ticket, form, account or approval changed/expired. Refresh details and review again.';approval=null;return;
      }else statusLine.textContent=result.state==='ready'?'Check this exact submission. Nothing is sent by reviewing it.':'Outcome uncertain. Verify this attempt; do not submit again.';
      const info=make('dl');
      for(const [label,value] of [['Ticket',`#${result.ticket_id} · ${result.context.subject}`],['Submitting as',[result.context.actor?.name,result.context.actor?.email].filter(Boolean).join(' · ')],['Action',result.mode==='email_reply'?'Public customer reply':result.mode==='fields_only'?'Disposition/status only · no message':'Private internal note'],['Status',result.plan?.status==='unchanged'?'Keep current':result.plan?.status||'No change']])info.append(make('dt',label),make('dd',value));
      if(result.mode==='email_reply'){
        for(const [label,items] of [['To',result.context.email?.to],['CC',result.context.email?.cc],['Internal followers',result.context.email?.followers]])info.append(make('dt',label),make('dd',(items||[]).map(u=>`${u.name||''} <${u.email}>`).join(', ')||'None'));
        info.append(make('dt','Attachments'),make('dd',result.plan?.attachments?.map(v=>`${v.name} (${fileSize(v.size)})`).join(', ')||'None'));
      }
      for(const item of result.plan?.review_fields||[])info.append(make('dt',item.field),make('dd',labelText(item.value)));
      const details=make('details');details.open=false;const summary=make('summary',result.state==='confirmed'?'Submission details':'Exact submission');details.append(summary,info);
      if(result.body)details.append(make('pre',result.body));
      const link=make('a','Open ticket in Zendesk');link.href=`https://opendoor.zendesk.com/agent/tickets/${result.ticket_id}`;link.target='_blank';link.rel='noopener noreferrer';details.append(link);area.append(details);
      if(['checking','submitting','unconfirmed'].includes(result.state)){
        approval={...result,view};const button=make('button','Verify submission outcome');button.type='button';button.addEventListener('click',verify);area.append(button);
      }
    }
    async function load(){
      if(busy||attachmentBusy||completed||optionsLoading)return;
      const view=current(),target=panel,generation=++optionsGeneration;optionsLoading=true;
      invalidate();
      panel.querySelector('[data-submit-load]').disabled=true;refreshActions();
      panel.querySelector('[data-submit-status]').textContent='Loading this ticket’s Zendesk form, status and delivery details…';
      try{const data=await request({action:'options',ticket_id:view.ticket});if(!selected(view)||panel!==target||generation!==optionsGeneration)return;
        if(data.ticket_id!==view.ticket)throw Error('Ticket options did not match.');options=data;edits={};
        savedActions=(data.saved_actions||[]).filter(row=>row.ticket_id===view.ticket);
        mode=data.context.email.allowed&&draftText(0).trim()&&!noReply(draftText(0))?'email_reply':'internal_note';statusChoice='unchanged';approval=null;
        if(sentAction(mode))mode='fields_only';
        panel.querySelector('[data-submit-review]').replaceChildren();renderOptions();
        panel.querySelector('[data-submit-status]').textContent='Ticket details loaded. Check your selections, then review.';
        panel.querySelector('[data-submit-load]').textContent='Refresh details';
        const pending=pendingAction();
        if(pending)show(pending,view);
        else if(['solved','closed'].includes(data.context.ticket_status))completion(true,data.context.ticket_status);
      }catch(error){if(selected(view)&&panel===target){
        panel.querySelector('[data-submit-status]').textContent=`Could not load ticket details: ${error.message}`;
        panel.querySelector('[data-submit-load]').textContent='Retry ticket details';
      }}finally{if(generation===optionsGeneration){optionsLoading=false;if(panel===target){panel.querySelector('[data-submit-load]').disabled=false;refreshActions();}}}
    }
    async function prepare(){
      if(busy||attachmentBusy||completed||optionsLoading||!options||externalReply()||pendingAction()||mode!=='fields_only'&&sentAction(mode))return;
      if(current().busy){panel.querySelector('[data-submit-status]').textContent='Wait for this ticket’s draft to finish before reviewing a submission.';return;}
      const missing=missingFields();if(missing.length){refreshActions();panel.querySelector(`[data-field-id="${missing[0].id}"]`)?.focus();return;}
      const view=current(),value=selection(),revision=++version;busy=true;preparing=true;refreshActions();openPreparing(view);
      panel.querySelector('[data-submit-review]').replaceChildren();panel.querySelector('[data-submit-status]').textContent='Preparing a read-only approval…';
      try{const data=await request({action:'prepare',ticket_id:view.ticket,selection:value});
        if(selected(view)&&revision===version&&JSON.stringify(selection())===JSON.stringify(value))show(data,view);
      }catch(error){if(selected(view)&&revision===version){closeReview();panel.querySelector('[data-submit-status]').textContent=error.message;await receipts(true,true);}}finally{busy=false;preparing=false;if(!completed)refreshStatus();refreshActions();}
    }
    async function submit(){
      if(busy||!approval||approval.state!=='ready')return;
      if(externalReply()){invalidate();return;}
      if(current().busy){invalidate();refreshActions();return;}
      const approved=approval;if(!selected(approved.view)||JSON.stringify(selection())!==JSON.stringify(approved.selection)||Date.now()/1000>approved.expires_at){invalidate();return;}
      busy=true;reviewBusy(true);reviewDialog.setAttribute('aria-busy','true');
      const button=reviewDialog.querySelector('[data-submit-approve]');if(button)button.textContent=approved.mode==='email_reply'?'Sending…':approved.mode==='fields_only'?'Saving…':'Posting…';
      const progress=reviewDialog.querySelector('[data-submit-progress]');if(progress){progress.hidden=false;progress.textContent='Submitting once and waiting for Zendesk confirmation. Please don’t retry.';}
      for(const n of panel.querySelectorAll('button,select,input,textarea'))n.disabled=true;
      const editors=[...output.querySelectorAll('.copy-card > textarea')];for(const n of editors)n.disabled=true;
      panel.querySelector('[data-submit-status]').textContent='Submitting this approved action once…';
      try{const data=await request({action:'submit',ticket_id:approved.ticket_id,approval_id:approved.approval_id,selection:approved.selection});if(selected(approved.view)){show(data,approved.view,true);confirmed(data,approved.view);}
      }catch(error){if(selected(approved.view))show({...approved,state:'unconfirmed'},approved.view);}finally{busy=false;reviewBusy(false);reviewDialog.removeAttribute('aria-busy');for(const n of editors)n.disabled=false;if(panel&&selected(approved.view))for(const n of panel.querySelectorAll('button,select,input,textarea'))n.disabled=false;if(!completed)refreshStatus();refreshActions();}
    }
    async function verify(){
      if(busy||!approval||!selected(approval.view))return;const approved=approval;busy=true;
      try{const data=await request({action:'verify',ticket_id:approved.ticket_id,approval_id:approved.approval_id});if(selected(approved.view)){show(data,approved.view,true);confirmed(data,approved.view);}
      }catch(error){if(selected(approved.view))panel.querySelector('[data-submit-status]').textContent='Verification is unavailable. Check Zendesk; do not submit again.';}finally{busy=false;if(!completed)refreshStatus();refreshActions();}
    }
    async function receipts(passive=false,preparingRecovery=false){
      if(busy&&!preparingRecovery)return;const view=current(),revision=++version;
      try{const data=await request({action:'receipts',ticket_id:view.ticket});if(!selected(view)||revision!==version)return;
        const row=(data.actions||[]).find(r=>['checking','submitting','unconfirmed'].includes(r.state))||(data.actions||[]).find(r=>r.state==='confirmed');
        if(row)show(row,view);else if(!passive)panel.querySelector('[data-submit-status]').textContent='No saved submission attempt for this ticket.';
        refreshStatus();refreshActions();
      }catch(error){if(selected(view))panel.querySelector('[data-submit-status]').textContent=error.message;}
    }
    function attach(){
      const view=current(),cards=output.querySelectorAll('.copy-card');
      const next=view.route==='zendesk'&&view.ticket&&view.renderedTicket===view.ticket
        &&cards[0]?.dataset.deliverable==='customer-reply'&&cards[1]?.dataset.deliverable==='internal-note'?cards[1]:null;
      if(next===card&&panel?.isConnected)return;
      ++version;++attachmentGeneration;++optionsGeneration;optionsLoading=false;attachments=[];attachmentBusy=false;savedActions=[];card=next;panel=null;options=null;approval=null;edits={};completed=false;closeReview();if(!card)return;
      panel=make('section');panel.className='ticket-submit-panel';panel.setAttribute('aria-label','Zendesk disposition and submission');
      const header=make('div');header.className='ticket-submit-header';const intro=make('div');intro.append(make('h3','Disposition & submit'),make('p','Choose how to finish this ticket. You stay in control of the final action.'));header.append(intro);
      const loadButton=make('button','Refresh details');loadButton.type='button';loadButton.className='secondary';loadButton.dataset.submitLoad='';loadButton.addEventListener('click',load);
      const more=make('details');more.className='ticket-submit-more';more.append(make('summary','More options'));
      const recover=make('button','Check saved submission');recover.type='button';recover.className='secondary';recover.addEventListener('click',()=>receipts());more.append(recover);
      const toolbar=make('div');toolbar.className='ticket-submit-toolbar';toolbar.append(loadButton,more);header.append(toolbar);
      const statusLine=make('p','Loading ticket details automatically…');statusLine.dataset.submitStatus='';statusLine.setAttribute('role','status');
      const pending=make('p');pending.dataset.submitPending='';pending.hidden=true;pending.className='ticket-submit-hint';pending.setAttribute('role','status');
      const sent=make('p');sent.dataset.submitSent='';sent.hidden=true;sent.className='ticket-submit-sent';sent.setAttribute('role','status');
      const form=make('div');form.dataset.submitOptions='';const review=make('div');review.dataset.submitReview='';
      const nextButton=make('button','Next open ticket');nextButton.type='button';nextButton.dataset.nextOpen='';nextButton.hidden=true;
      nextButton.addEventListener('click',async()=>{const view=current();nextButton.disabled=true;try{await nextOpen(view);}catch(_){if(selected(view))statusLine.textContent='Could not open the next ticket. Your completed ticket has not been resubmitted.';}finally{nextButton.disabled=false;}});
      // Feedback belongs beside Review, not above a potentially long form.
      panel.append(header,pending,sent,form,statusLine,nextButton,review);card.append(panel);refreshStatus();if(!completed)void load();else void receipts(true);
    }
    output.addEventListener('input',event=>{if(!event.target.closest('.ticket-submit-panel'))invalidate();});
    reviewDialog.addEventListener('keydown',event=>event.stopPropagation());
    reviewDialog.addEventListener('cancel',event=>{if(busy){event.preventDefault();if(preparing)invalidate();}});
    reviewDialog.addEventListener('close',()=>{
      if(reviewDialog.open)return;
      const view=reviewView;reviewView=null;
      if(approval?.state==='ready')invalidate();
      reviewDialog.replaceChildren();
      if(selected(view))panel?.querySelector('[data-submit-prepare]')?.focus({preventScroll:true});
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
    observer.observe(output,{childList:true,subtree:true});attach();return {attach,invalidate,refreshStatus,refreshActions};
  }
  root.TicketSubmit={create};
})(typeof window==='undefined'?globalThis:window);
