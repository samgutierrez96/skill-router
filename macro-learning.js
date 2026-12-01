/* Private macro review. Only this screen's explicit buttons mutate learning.
 * Typing/looking at suggestions never uploads a draft or approves a macro. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MacroLearning=api;})(typeof window==='undefined'?globalThis:window,function(){
  'use strict';
  function mount({window:win,document:doc,input,composer,macros}){
    const opener=doc.querySelector('#macro-learning-open');if(!opener)return null;
    opener.hidden=false;
    const el=(tag,cls,text)=>{const node=doc.createElement(tag);if(cls)node.className=cls;if(text!=null)node.textContent=text;return node;};
    const panel=el('dialog','macro-learning-panel');panel.id='macro-learning-panel';panel.setAttribute('aria-labelledby','macro-learning-title');
    const nudge=el('section','macro-learning-nudge');nudge.id='macro-learning-nudge';nudge.hidden=true;nudge.setAttribute('aria-label','Macro approval reminder');
    const nudgeIcon=doc.createElementNS('http://www.w3.org/2000/svg','svg');nudgeIcon.setAttribute('class','macro-learning-nudge-icon');nudgeIcon.setAttribute('viewBox','0 0 24 24');nudgeIcon.setAttribute('aria-hidden','true');
    const iconPath=doc.createElementNS('http://www.w3.org/2000/svg','path');iconPath.setAttribute('d','M12 3.5l1.9 4.7 4.7 1.9-4.7 1.9L12 16.7l-1.9-4.7L5.4 10l4.7-1.9zM18.5 15l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z');
    nudgeIcon.append(iconPath);
    const nudgeCopy=el('div','macro-learning-nudge-copy'),nudgeMessage=el('p','macro-learning-nudge-title');nudgeMessage.setAttribute('role','status');nudgeMessage.setAttribute('aria-live','polite');
    nudgeCopy.append(nudgeMessage,el('p','macro-learning-nudge-detail','Nothing is enabled until you approve the wording.'));
    const nudgeReview=el('button','primary','Review macros');nudgeReview.type='button';nudgeReview.setAttribute('aria-haspopup','dialog');nudgeReview.setAttribute('aria-controls',panel.id);
    const nudgeLater=el('button','ghost','Later');nudgeLater.type='button';nudgeLater.setAttribute('aria-label','Remind me about these macros later');
    nudge.append(nudgeIcon,nudgeCopy,nudgeReview,nudgeLater);opener.parentElement.prepend(nudge);
    const header=el('header','macro-learning-header'),heading=el('div'),title=el('h2',null,'Your learned macros');title.id='macro-learning-title';
    heading.append(title,el('p',null,'Private, generalized writing patterns. Nothing becomes a macro until you approve it. This never posts, sends, verifies or schedules.'));
    const close=el('button',null,'Close');close.type='button';close.setAttribute('aria-label','Close macro review');header.append(heading,close);
    const controls=el('div','macro-learning-controls'),settings=el('label','macro-learning-toggle');
    const enabled=el('input');enabled.type='checkbox';enabled.id='macro-learning-enabled';settings.append(enabled,doc.createTextNode('Learn from new submitted Notes and Escalations'));
    const review=el('button',null,'Review saved work');review.type='button';review.id='macro-learning-review-saved';
    const reload=el('button',null,'Refresh');reload.type='button';reload.id='macro-learning-refresh';
    const combine=el('button',null,'Combine selected fragments');combine.type='button';combine.id='macro-learning-combine';combine.disabled=true;
    const filter=el('select');filter.id='macro-learning-filter';filter.setAttribute('aria-label','Filter learned macros');
    for(const [value,label] of [['pending','Needs approval'],['approved','Approved'],['collecting','Still finding repeats'],['disabled','Disabled'],['rejected','Rejected'],['covered','Already covered'],['all','All patterns']]){const option=el('option',null,label);option.value=value;filter.append(option);}
    const search=el('input');search.type='search';search.placeholder='Find a learned pattern…';search.setAttribute('aria-label','Search learned patterns');
    controls.append(settings,review,reload,combine,filter,search);
    const summary=el('p','macro-learning-summary'),list=el('div','macro-learning-list');list.id='macro-learning-list';
    const combinationView=el('section','macro-learning-combination');combinationView.hidden=true;combinationView.setAttribute('aria-label','Combine fragments preview');
    const status=el('p','macro-learning-status');status.id='macro-learning-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    const privacy=el('details','macro-learning-privacy');privacy.append(el('summary',null,'Privacy and forget controls'));
    privacy.append(el('p',null,'Only short phrases made from reviewed vocabulary are retained. Names, addresses, contacts, numbers, access values, policy rules and uncertain clauses are withheld. No keystroke collection or model training. Original chats are separate. Frequency and macro use are not action receipts.'));
    const confirmation=el('input');confirmation.type='text';confirmation.autocomplete='off';confirmation.placeholder='Type DELETE LEARNING DATA';confirmation.setAttribute('aria-label','Confirm deletion of learning data');
    const reset=el('button',null,'Delete learning data and pause');reset.type='button';reset.id='macro-learning-reset';
    privacy.append(el('p',null,'This removes learned proposals, approvals and feedback and pauses collection. It does not delete chats or edit built-in/team-approved macros.'),confirmation,reset);
    panel.append(header,controls,summary,combinationView,list,privacy,status);doc.body.append(panel);
    let data=null,busy=false,loadVersion=0,failed=false,editing=null,feedbackWarning=false,approvedKey=null,limit=50;
    const editorDrafts=new Map();
    const selected=new Map();let combination=null;
    const dismissed=new Set();
    const pending=()=>data?.patterns.filter(item=>item.state==='pending')||[];
    const noticeKey=item=>item.id+':'+item.version;
    function syncNudge(){
      const items=pending();
      nudge.hidden=failed||panel.open||!items.some(item=>!dismissed.has(noticeKey(item)));
      const message=items.length===1?'1 macro candidate is ready for your approval.':`${items.length} macro candidates are ready for your approval.`;
      // Polling the same metadata must not repeat a live announcement or
      // rebuild controls, steal focus, touch a draft or open the dialog.
      if(nudgeMessage.textContent!==message)nudgeMessage.textContent=message;
    }
    function syncApproved(){
      const key=JSON.stringify((data?.approved||[]).map(({id,version,label,body,phrase,shortcut,kind,caller,approved_routes})=>({id,version,label,body,phrase,shortcut,kind,caller,approved_routes})).sort((a,b)=>a.id.localeCompare(b.id)));
      if(key!==approvedKey){
        macros.setApproved(data?.approved||[]);approvedKey=key;
        composer?.close();
        if(!panel.open&&doc.activeElement===input)composer?.refresh();
      }
      opener.textContent=data?.pending_count?`Macro review (${data.pending_count})`:'Macro review';
      opener.dataset.pending=String(Boolean(data?.pending_count));
      opener.title=failed?'The learning service needs an update or could not load. Open for details.':'Review private proposed macros';
    }
    function field(form,label,value,tag='input'){
      const wrapper=el('label',null,label),node=el(tag);node.value=value||'';
      if(tag==='input')node.type='text';if(tag==='textarea')node.rows=2;
      wrapper.append(node);form.append(wrapper);return node;
    }
    function editorForm(item,isCombination=false){
      const form=el('form','macro-learning-form'),key=isCombination?'combination':item.id;
      const saved=editorDrafts.get(key),draft=saved?.version===item.version?saved:item;
      if(saved&&saved.version!==item.version)form.append(el('p',null,'This proposal changed after an earlier unsaved edit. Review the current wording before approving; the old edit has not been applied.'));
      const name=field(form,'Macro name',draft.label);name.maxLength=90;
      const trigger=field(form,'Phrase that should suggest it',draft.phrase,'textarea');trigger.maxLength=400;
      const shortcut=field(form,'Optional short trigger',draft.shortcut);shortcut.maxLength=90;shortcut.placeholder='For example: agent viewing';
      shortcut.parentElement.hidden=data?.template_learning!==true;
      const wording=field(form,'Reusable wording to insert',draft.body,'textarea');wording.maxLength=400;
      const advanced=el('details','macro-learning-advanced');advanced.append(el('summary',null,'Advanced: writing field'));
      const kind=field(advanced,'Field',null,'select');
      for(const value of data?.template_learning?['template','reason','concern','solution']:['reason','concern','solution']){const opt=el('option',null,value==='template'?'Complete call template':value);opt.value=value;kind.append(opt);}
      kind.value=draft.kind;kind.disabled=isCombination||Boolean(item.combined_from);form.append(advanced);
      const preview=el('section','macro-learning-preview');preview.setAttribute('aria-label','Macro preview');
      const when=el('p'),short=el('p'),suggest=el('p','macro-learning-body');
      preview.append(el('h4',null,'Preview'),when,short,el('p',null,'Suggest this complete wording:'),suggest,
        el('p',null,'“Post it” stays separate for the current request. A template never posts, sends, verifies or schedules.'));
      const update=()=>{
        when.textContent='When I type: '+trigger.value;short.textContent=shortcut.value?'Or use: '+shortcut.value:'';short.hidden=!shortcut.value;
        suggest.textContent=wording.value;
        editorDrafts.set(key,{version:item.version,label:name.value,phrase:trigger.value,shortcut:shortcut.value,body:wording.value,kind:kind.value});
      };
      form.addEventListener('input',update);update();form.append(preview);
      form.append(el('p',null,'Keep only general wording—no customer details, policy/timing rules or action commands. Identity and action rules remain in the owning workflow. Enabled in: '+item.routes.map(r=>r==='xa-notes'?'Notes':'Escalations').join(', ')+'.'));
      const approve=el('button',null,isCombination?'Approve combined template':item.state==='approved'?'Save and re-approve':'Approve and enable');approve.type='submit';approve.disabled=busy;form.append(approve);
      form.addEventListener('submit',event=>{
        event.preventDefault();
        const definition={label:name.value,phrase:trigger.value,body:wording.value,...(data?.template_learning?{shortcut:shortcut.value}:{})};
        change(isCombination?{action:'combine',sources:item.sources,...definition}
          :{action:'approve',id:item.id,expected_version:item.version,kind:kind.value,...definition},
          isCombination?'Approved. One complete template is enabled; selected fragments were disabled, not deleted. Nothing was posted or sent.':'Approved. Available only as optional wording; nothing was posted or sent.');
      });
      return form;
    }
    function render(){
      syncNudge();
      enabled.disabled=busy||!data;if(!busy)enabled.checked=Boolean(data?.enabled);review.disabled=busy||!data||!data.enabled;reload.disabled=busy;reset.disabled=busy||!data;
      combine.disabled=busy||!data||selected.size<2||selected.size>8||Boolean(combination);
      combine.hidden=data?.template_learning!==true;
      combine.textContent='Combine selected fragments'+(selected.size?` (${selected.size})`:'');
      combinationView.replaceChildren();combinationView.hidden=!combination;
      if(combination){
        combinationView.append(el('h3',null,'Combine into one call template'),el('p',null,'Review the complete wording below. Only approving will disable these selected fragments; their wording and feedback are retained.'),
          el('p',null,combination.sourceLabels.join(' + ')),editorForm(combination,true));
        const cancel=el('button',null,'Cancel combination');cancel.type='button';cancel.disabled=busy;
        cancel.addEventListener('click',()=>{combination=null;editing=null;editorDrafts.delete('combination');render();});combinationView.append(cancel);
      }
      list.replaceChildren();
      if(!data){summary.textContent='Learning is unavailable. Existing macros and your unsent work are unchanged.';return;}
      const counts={};for(const item of data.patterns)counts[item.state]=(counts[item.state]||0)+1;
      for(const option of filter.options){const base=option.textContent.replace(/ \(\d+\)$/,'');option.textContent=base+` (${option.value==='all'?data.patterns.length:counts[option.value]||0})`;}
      summary.textContent=`${data.enabled?'Collection on':'Collection paused'} · ${data.template_learning?'Complete call patterns are proposed after '+data.threshold+' separate callers/workflows. Select existing fragments to combine with one approval.':'The complete-template update needs a safe service restart before it is active. Existing approvals still work; do not restart during active work.'} Review saved work scans up to 1,000 saved requests locally, not a replay. Unknown wording is skipped.${data.at_capacity?' Private collection is at its local limit; review/forget data or pause before collecting more.':''}${data.collection_warning?' Some recent phrases could not be collected; retry Review saved work after resolving storage/catalog issues.':''}${feedbackWarning?' Some usage feedback could not be saved. Your draft was not changed.':''}`;
      const needle=search.value.trim().toLowerCase();
      const rows=data.patterns.filter(item=>(filter.value==='all'||item.state===filter.value)&&(!needle||(item.label+' '+item.phrase+' '+item.body).toLowerCase().includes(needle)));
      if(!rows.length){list.append(el('p','macro-learning-empty',needle?'No patterns match this search.':filter.value==='pending'?'No repeated patterns need approval yet. New submitted calls are counted privately; use Review saved work to include earlier saved Notes and Escalations.':'No patterns in this view.'));return;}
      const shown=rows.slice(0,limit);
      for(const item of shown){
        const card=el('article','macro-learning-card');card.dataset.id=item.id;
        card.append(el('h3',null,item.label),el('p','macro-learning-count',`${item.combined_from?'Combined from reviewed fragments (not a new repetition count)':item.count+' separate callers/workflows'} · ${item.kind==='template'?'complete call template':item.kind} · ${item.state} · ${item.routes.map(r=>r==='xa-notes'?'Notes':'Escalations').join(', ')}`),el('p','macro-learning-phrase',`Typed pattern: ${item.phrase}`));
        if(item.shortcut)card.append(el('p','macro-learning-phrase','Short trigger: '+item.shortcut));
        if(data.template_learning&&item.kind!=='template'&&['approved','pending'].includes(item.state)&&item.count>=data.threshold){
          const label=el('label','macro-learning-select'),check=el('input');check.type='checkbox';check.checked=selected.has(item.id);check.disabled=busy||Boolean(combination);
          check.addEventListener('change',()=>{if(check.checked)selected.set(item.id,{...item});else selected.delete(item.id);render();});
          label.append(check,doc.createTextNode('Select '+item.label+' to combine'));card.append(label);
        }
        const body=el('p','macro-learning-body',item.body);card.append(body);
        if(item.state==='approved')card.append(el('p','macro-learning-count',`Enabled in: ${item.approved_routes.map(r=>r==='xa-notes'?'Notes':'Escalations').join(', ')}. Inserted ${item.accepted||0} times across approved versions · “Not this call type” ${item.not_this_call||0} times. These are writing feedback, not posted notes.`));
        const actions=el('div','macro-learning-actions');
        const button=(label,action)=>{const node=el('button',null,label);node.type='button';node.disabled=busy;node.addEventListener('click',action);actions.append(node);return node;};
        if(['pending','disabled','rejected','approved'].includes(item.state)&&item.count>=data.threshold){
          if(editing===item.id){
            card.append(editorForm(item));button('Cancel edit',()=>{editorDrafts.delete(item.id);editing=null;render();});
          }else button(item.state==='approved'?'Edit / re-approve':'Review wording',()=>{combination=null;editing=item.id;render();list.querySelector(`[data-id="${item.id}"] input[type="text"]`)?.focus({preventScroll:true});});
        }
        if(['pending','collecting','disabled'].includes(item.state))button('Reject',()=>change({action:'reject',id:item.id,expected_version:item.version},'Rejected. It will not be enabled or automatically promoted.'));
        if(item.state==='approved')button('Disable',()=>change({action:'disable',id:item.id,expected_version:item.version},'Disabled. It is no longer offered while composing.'));
        button('Forget',()=>change({action:'forget',id:item.id,expected_version:item.version},'Forgotten and suppressed from being learned again. Original chats are unchanged.'));
        if(item.state==='covered')card.append(el('p',null,'Existing wording already covers this. No duplicate private macro is needed.'));
        card.append(actions);list.append(card);
      }
      if(rows.length>limit){const more=el('button',null,'Show more patterns');more.type='button';more.addEventListener('click',()=>{limit+=50;render();});list.append(more);}
    }
    async function request(payload){
      const response=await win.fetch('/api/macro-learning',payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{cache:'no-store'});
      let value;try{value=await response.json();}catch{throw Error('The learning service needs a local update. Existing macros and drafts are unchanged.');}
      if(!response.ok)throw Error(response.status===404?'The learning backend update is not active yet. A safe service restart is needed; do not restart during active work.':value.message||'Private macro review could not load.');
      if(value.format!==1||!Array.isArray(value.patterns)||value.patterns.length>500||!Array.isArray(value.approved)||!Number.isInteger(value.settings_version)||typeof value.enabled!=='boolean'
          ||!value.patterns.every(item=>item&&/^learned-[a-f0-9]{24}$/.test(item.id)&&['reason','concern','solution','template'].includes(item.kind)
            &&['collecting','pending','approved','rejected','disabled','covered'].includes(item.state)
            &&['label','phrase','body'].every(key=>typeof item[key]==='string'&&item[key].length<=400)
            &&Number.isInteger(item.version)&&Number.isInteger(item.count)&&Array.isArray(item.routes)&&item.routes.every(r=>['xa-notes','xa-quick-slack'].includes(r))))throw Error('Invalid private learning response. No learned macros were loaded.');
      return value;
    }
    async function load(){
      const version=++loadVersion;
      try{
        const value=await request();if(version!==loadVersion)return;data=value;failed=false;
        if(!combination)for(const id of selected.keys()){
          const current=data.patterns.find(item=>item.id===id&&item.kind!=='template'&&['pending','approved'].includes(item.state)&&item.count>=data.threshold);
          if(current)selected.set(id,{...current});else selected.delete(id);
        }
        syncApproved();status.textContent='';
      }
      catch(error){if(version!==loadVersion)return;data=null;failed=true;approvedKey=null;macros.setApproved([]);composer?.close();status.textContent=error.message;opener.title=error.message;}
      render();
    }
    async function change(payload,message){
      if(busy)return;busy=true;++loadVersion;render();status.textContent='Saving private learning changes…';
      try{data=await request(payload);failed=false;if(payload.id)editorDrafts.delete(payload.id);if(['reset','combine'].includes(payload.action)){editorDrafts.clear();selected.clear();combination=null;}editing=null;syncApproved();status.textContent=message;}
      catch(error){approvedKey=null;macros.setApproved([]);composer?.close();status.textContent=error.message;}
      finally{busy=false;render();}
    }
    async function feedback(item,event){
      if(item.origin!=='approved-learning'||!data?.enabled)return;
      try{await request({action:'feedback',id:item.id,expected_version:item.learningVersion,event,nonce:win.crypto.randomUUID()});}
      catch{feedbackWarning=true;}
    }
    // Closing the suggestion reader on pointerdown/blur can move the review
    // button before pointerup, swallowing the click. Close only after click.
    opener.addEventListener('pointerdown',event=>{event.preventDefault();event.stopPropagation();});
    function openReview(pendingOnly=false){
      composer?.close();opener.focus({preventScroll:true});
      if(pendingOnly){filter.value='pending';search.value='';editing=null;limit=50;}
      if(!panel.open)panel.showModal();syncNudge();load();
    }
    opener.addEventListener('click',()=>openReview());
    // As with the toolbar opener, defer suggestion blur/layout changes until
    // after the click so an open suggestion tray cannot swallow either action.
    for(const button of [nudgeReview,nudgeLater])button.addEventListener('pointerdown',event=>{event.preventDefault();event.stopPropagation();});
    nudgeReview.addEventListener('click',()=>openReview(true));
    nudgeLater.addEventListener('click',()=>{for(const item of pending())dismissed.add(noticeKey(item));syncNudge();});
    close.addEventListener('click',()=>panel.close());
    panel.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();panel.close();}event.stopPropagation();});
    panel.addEventListener('close',()=>{
      editing=null;
      syncNudge();
      // A queued close event must not steal focus after the operator has
      // already returned to typing. Native dialog restoration handles opener.
      if(doc.activeElement===doc.body||panel.contains(doc.activeElement))opener.focus({preventScroll:true});
    });
    filter.addEventListener('change',()=>{editing=null;limit=50;render();});search.addEventListener('input',()=>{editing=null;limit=50;render();});reload.addEventListener('click',load);
    combine.addEventListener('click',()=>{
      if(busy||selected.size<2||selected.size>8)return;
      const rank={reason:0,concern:1,solution:2},items=[...selected.values()].sort((a,b)=>rank[a.kind]-rank[b.kind]);
      const scopes=items.map(item=>item.state==='approved'?item.approved_routes:item.routes);
      combination={version:1,label:items[0].label,phrase:items.map(item=>item.phrase).join(', '),body:items.map(item=>item.body).join(', '),shortcut:'',kind:'template',
        routes:scopes[0].filter(route=>scopes.every(routes=>routes.includes(route))),sources:items.map(item=>({id:item.id,expected_version:item.version})),sourceLabels:items.map(item=>item.label)};
      editing='combination';editorDrafts.delete('combination');render();combinationView.querySelector('input')?.focus({preventScroll:true});
    });
    enabled.addEventListener('change',()=>change({action:'settings',expected_version:data.settings_version,enabled:enabled.checked},enabled.checked?'Learning resumed for new submitted calls.':'Collection paused. Existing approvals remain available until disabled or forgotten.'));
    review.addEventListener('click',()=>change({action:'review_saved'},'Saved Notes and Escalations reviewed locally. Repeats from the same caller/workflow were counted once. No workflow was replayed.'));
    reset.addEventListener('click',()=>change({action:'reset',expected_version:data.settings_version,confirm:confirmation.value},'Learning data deleted and collection paused. Your chats and built-in/team macros are unchanged.'));
    const foreground=()=>{if(!busy&&!editing)load();};
    win.addEventListener('focus',foreground);
    const timer=win.setInterval(()=>{if(!doc.hidden&&!busy&&!panel.open)load();},60000);
    // Same-origin metadata installs only approved wording into the matcher;
    // pending patterns remain review data. No request is attached to typing
    // and no history scan occurs on open/load.
    load();
    return {load,feedback,destroy(){win.clearInterval(timer);win.removeEventListener('focus',foreground);macros.setApproved([]);panel.remove();nudge.remove();}};
  }
  return {mount};
});
