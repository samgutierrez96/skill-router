/* Ticket-bound form options and exact-payload approval. No AI calls. */
(function(root){
  'use strict';
  const noReply=text=>/^\s*\[?(?:no (?:(?:customer )?(?:reply|response)|outbound(?: message| reply)?|need to (?:reply|respond))|do not (?:reply|send)|not applicable|n\/a)\b/i.test(text);
  function create({document,request,current,onConfirmed=()=>{},nextOpen=()=>{}}){
    const output=document.querySelector('#output');
    let card=null,panel=null,options=null,approval=null,version=0,busy=false,completed=false;
    let mode='internal_note',statusChoice='unchanged',edits={},assignmentEdit=null,assignmentPendingUser=null,choiceSequence=0,closeChoice=null;
    let attachments=[],attachmentBusy=false,attachmentGeneration=0;
    let optionsGeneration=0,optionsLoading=false,preparing=false;
    let savedActions=[],settingsDialog=null,boundView=null,actionRow=null;
    const dock=document.querySelector('.composer-area')||output.parentElement;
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
    const modeHint=()=>mode==='fields_only'?'Only disposition, assignment and status selections will be updated. Neither draft will be posted.':mode==='email_reply'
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
      const missing=options.context.schema.fields.filter(field=>{
        const id=String(field.id);if(!field.editable||!visible.has(id)||!required.has(id))return false;
        const value=values[id];
        if(value==null||value===false||typeof value==='string'&&!value.trim()||Array.isArray(value)&&!value.length)return true;
        if(field.type==='tagger')return !field.options.some(option=>option.value===value);
        if(field.type==='multiselect')return !Array.isArray(value)||value.some(v=>!field.options.some(option=>option.value===v));
        return false;
      });
      if(assignmentPendingUser!==null)missing.push({id:'assignment-team',title:'Team for selected assignee'});
      return missing;
    }
    function selection(){
      const {visible}=branch(),fields={};
      for(const [id,value] of Object.entries(edits))if(visible.has(id)&&JSON.stringify(value)!==JSON.stringify(options.values[id]))fields[id]=value;
      const chosen=status();
      return {mode,body:message(),status:chosen?.status_category||(statusChoice==='unchanged'?'unchanged':statusChoice),custom_status_id:chosen?.id??null,fields,
        ...(assignmentEdit?{assignment:{...assignmentEdit}}:{}),
        ...(attachments.length?{attachment_ids:attachments.map(v=>v.id)}:{})};
    }
    function closeReview(){if(reviewDialog.open)reviewDialog.close();reviewDialog.replaceChildren();reviewDialog.removeAttribute('aria-busy');}
    function closeSettings(focus=false){
      if(!settingsDialog)return;
      closeChoice?.();
      if(settingsDialog.open)settingsDialog.close();
      if(actionRow)panel?.querySelector('[data-ticket-dock-actions]')?.append(actionRow);
      const recovery=panel?.querySelector('[data-ticket-verify]');
      if(recovery)panel.querySelector('[data-ticket-dock-actions]').append(recovery);
      const line=panel?.querySelector('[data-submit-status]');
      if(line)panel.insertBefore(line,settingsDialog);
      if(focus&&selected(boundView))panel?.querySelector('[data-ticket-disposition]')?.focus({preventScroll:true});
    }
    function openSettings(){
      if(!panel||panel.hidden||!selected(boundView)||busy||completed)return;
      if(actionRow)settingsDialog.querySelector('.ticket-disposition-footer').append(actionRow);
      settingsDialog.querySelector('.ticket-disposition-footer').append(panel.querySelector('[data-ticket-verify]'));
      settingsDialog.querySelector('.ticket-disposition-scroll').prepend(panel.querySelector('[data-submit-status]'));
      if(!settingsDialog.open)settingsDialog.showModal();
      settingsDialog.querySelector('[data-disposition-close]')?.focus({preventScroll:true});
    }
    function completion(value,category='solved'){
      if(!panel)return;
      const wasCompleted=completed;completed=value;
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
      if(panel.hidden)closeSettings();
      const view=current(),blocked=Boolean(view.busy);
      const summary=panel.querySelector('.ticket-submit-header p');
      if(!completed)summary.textContent=options
        ?`${mode==='email_reply'?'Customer reply':mode==='fields_only'?'Disposition/status only':'Internal note'} · ${statusChoice==='unchanged'?'status stays '+options.context.ticket_status:'proposed status: '+(status()?.agent_label||statusChoice)}`
        :'Loading ticket details. Nothing sent or posted.';
      const recovery=panel.querySelector('[data-ticket-verify]');
      recovery.hidden=!pendingAction();recovery.disabled=busy||blocked;
      panel.querySelector('[data-ticket-disposition]').disabled=busy;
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
        const missing=missingFields();button.disabled=!options||completed||blocked||busy||optionsLoading||attachmentBusy||missing.length>0||Boolean(duplicate)||Boolean(pendingAction());
        button.hidden=Boolean(pendingAction());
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
      closeSettings();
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
      if(result.plan?.assignment)info.append(make('dt','Assignee'),make('dd',result.plan.assignment.assignee_name),make('dt','Team'),make('dd',result.plan.assignment.group_name));
      for(const item of result.plan?.review_fields||[])info.append(make('dt',item.field),make('dd',labelText(item.value)));
      if(result.mode==='email_reply')info.append(make('dt','Attachments'),make('dd',result.plan?.attachments?.length?result.plan.attachments.map(v=>`${v.name} (${fileSize(v.size)})`).join('\n'):'None'));
      scroll.append(info);
      if(result.body){const message=make('section');message.className='ticket-submit-modal-message';message.append(make('h3',result.mode==='email_reply'?'Exact reply':'Exact internal note'),make('pre',result.body));scroll.append(message);}
      const extra=make('details');extra.className='ticket-submit-modal-extra';extra.append(make('summary','More details'));
      extra.append(make('p',`Submitting as ${[result.context.actor?.name,result.context.actor?.email].filter(Boolean).join(' · ')}`));
      if(result.mode==='email_reply')extra.append(make('p','Internal followers: '+((result.context.email?.followers||[]).map(u=>`${u.name||''} <${u.email}>`).join(', ')||'None')));
      extra.append(make('p','Zendesk automations may notify participants. Review the exact text, recipients, disposition and status before approving.'));scroll.append(extra);
      const footer=make('footer');footer.className='ticket-submit-modal-footer';
      const back=make('button','Back to edit');back.type='button';back.className='secondary';back.addEventListener('click',()=>{closeReview();openSettings();});
      const prefix=result.mode==='email_reply'?'Send reply':result.mode==='fields_only'?'Save changes':'Post internal note';
      const button=make('button',prefix+(nextStatus!=='unchanged'?` & mark ${nextStatus}`:''));button.type='button';button.dataset.submitApprove='';button.addEventListener('click',submit);
      const progress=make('p');progress.dataset.submitProgress='';progress.setAttribute('role','status');progress.hidden=true;
      footer.append(progress,back,button);reviewDialog.append(header,scroll,footer);
      if(!reviewDialog.open)reviewDialog.showModal();
      scroll.scrollTop=0;close.focus({preventScroll:true});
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
      if(!data.available){host.append(make('p',data.reason||'Assignment choices are unavailable. Keep the current assignment or use Zendesk.'));return;}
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
      const userLabel=make('label','Assignee'),user=make('select');user.setAttribute('aria-label','Assignee');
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
      const assignment=make('details');assignment.dataset.submitAssignment='';assignment.className='ticket-assignment';area.append(assignment);renderAssignment();
      const choiceHint=make('p',modeHint());
      choiceHint.className='ticket-submit-mode-hint';area.append(choiceHint);
      const disposition=make('section');disposition.dataset.submitDisposition='';area.append(disposition);
      const heading=make('div');heading.className='ticket-submit-field-heading';heading.append(make('h4','Disposition'),make('span','Prefilled from Zendesk'));disposition.append(heading);
      const formInfo=make('p',`${options.context.schema.form_name} · Required fields are marked *.`);formInfo.className='ticket-submit-form-info';disposition.append(formInfo);
      if(!options.context.email.allowed){const extra=make('details');extra.className='ticket-submit-delivery-details';extra.append(make('summary','Why is customer reply unavailable?'),make('p',options.context.email.reason));area.append(extra);}
      const fields=make('div');fields.dataset.submitFields='';fields.className='ticket-submit-fields';disposition.append(fields);renderFields();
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
        if(options?.context.assignment&&result.plan?.assignment){
          options.context.assignment.current={group_id:result.plan.assignment.group_id,assignee_id:result.plan.assignment.assignee_id};assignmentEdit=null;assignmentPendingUser=null;renderAssignment();
        }
        attachments=[];renderAttachments();
        // A confirmed message must not remain the next sendable selection.
        // Keep the chosen disposition/status, but require a new approval.
        if(options&&mode!=='fields_only'&&sentAction(mode)){mode='fields_only';renderOptions();}
        if(live&&['solved','closed'].includes(result.plan?.status))completion(true,result.plan.status);
        statusLine.textContent=result.mode==='fields_only'?'Disposition/status update confirmed. No message was posted.':result.mode==='email_reply'?'Public reply recorded in Zendesk.':'Internal note confirmed in Zendesk.';
        if(result.status_change_requested)statusLine.textContent+=` Ticket submitted as ${result.plan.status}.`;
        if(result.plan?.assignment)statusLine.textContent+=` Assignment saved: ${result.plan.assignment.group_name} · ${result.plan.assignment.assignee_name}.`;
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
        approval={...result,view};
      }
    }
    async function load(){
      if(busy||attachmentBusy||completed||optionsLoading)return;
      const view=current(),target=panel,generation=++optionsGeneration;optionsLoading=true;
      invalidate();
      panel.querySelector('[data-submit-load]').disabled=true;refreshActions();
      panel.querySelector('[data-submit-status]').textContent='Loading this ticket’s Zendesk form, status and delivery details…';
      try{const data=await request({action:'options',ticket_id:view.ticket});if(!selected(view)||panel!==target||generation!==optionsGeneration)return;
        if(data.ticket_id!==view.ticket)throw Error('Ticket options did not match.');options=data;edits={};assignmentEdit=null;assignmentPendingUser=null;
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
      if(!selected(boundView)||busy||attachmentBusy||completed||optionsLoading||!options||externalReply()||pendingAction()||mode!=='fields_only'&&sentAction(mode))return;
      if(current().busy){panel.querySelector('[data-submit-status]').textContent='Wait for this ticket’s draft to finish before reviewing a submission.';return;}
      const missing=missingFields();if(missing.length){refreshActions();openSettings();panel.querySelector(`[data-field-id="${missing[0].id}"]`)?.focus();return;}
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
      if(busy||!approval||!selected(approval.view))return;const approved=approval;busy=true;refreshActions();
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
      ++version;++attachmentGeneration;++optionsGeneration;closeSettings();panel?.remove();settingsDialog=null;actionRow=null;optionsLoading=false;attachments=[];attachmentBusy=false;savedActions=[];card=next;panel=null;options=null;approval=null;edits={};assignmentEdit=null;assignmentPendingUser=null;completed=false;closeReview();boundView=view;if(!card)return;
      panel=make('section');panel.className='ticket-submit-panel ticket-submit-dock';panel.setAttribute('aria-label','Zendesk disposition and submission');
      const target=panel,guard=handler=>()=>{if(panel===target&&selected(view))return handler();};
      const header=make('div');header.className='ticket-submit-header';const intro=make('div');intro.append(make('h3','Disposition & submit'),make('p','Choose how to finish this ticket. You stay in control of the final action.'));header.append(intro);
      const loadButton=make('button','Refresh details');loadButton.type='button';loadButton.className='secondary';loadButton.dataset.submitLoad='';loadButton.addEventListener('click',guard(load));
      const more=make('details');more.className='ticket-submit-more';more.append(make('summary','More options'));
      const recover=make('button','Check saved submission');recover.type='button';recover.className='secondary';recover.addEventListener('click',guard(()=>receipts()));more.append(recover);
      const toolbar=make('div');toolbar.className='ticket-submit-toolbar';toolbar.append(loadButton,more);
      const statusLine=make('p','Loading ticket details automatically…');statusLine.dataset.submitStatus='';statusLine.setAttribute('role','status');
      const pending=make('p');pending.dataset.submitPending='';pending.hidden=true;pending.className='ticket-submit-hint';pending.setAttribute('role','status');
      const sent=make('p');sent.dataset.submitSent='';sent.hidden=true;sent.className='ticket-submit-sent';sent.setAttribute('role','status');
      const form=make('div');form.dataset.submitOptions='';const review=make('div');review.dataset.submitReview='';
      const nextButton=make('button','Next open ticket');nextButton.type='button';nextButton.dataset.nextOpen='';nextButton.hidden=true;
      nextButton.addEventListener('click',async()=>{if(panel!==target||!selected(view)||!completed||busy||nextButton.disabled)return;nextButton.disabled=true;try{await nextOpen(view);}catch(_){if(selected(view))statusLine.textContent='Could not open the next ticket. Your completed ticket has not been resubmitted.';}finally{nextButton.disabled=false;}});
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
      panel.append(header,statusLine,settingsDialog);dock.prepend(panel);refreshStatus();if(!completed)void load();else void receipts(true);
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
    observer.observe(output,{childList:true,subtree:true});attach();return {attach,invalidate,refreshStatus,refreshActions,openSettings};
  }
  root.TicketSubmit={create,isNoReply:noReply};
})(typeof window==='undefined'?globalThis:window);
