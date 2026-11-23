/* Private macro review. Only this screen's explicit buttons mutate learning.
 * Typing/looking at suggestions never uploads a draft or approves a macro. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.MacroLearning=api;})(typeof window==='undefined'?globalThis:window,function(){
  'use strict';
  function mount({window:win,document:doc,input,composer,macros}){
    const opener=doc.querySelector('#macro-learning-open');if(!opener)return null;
    opener.hidden=false;
    const el=(tag,cls,text)=>{const node=doc.createElement(tag);if(cls)node.className=cls;if(text!=null)node.textContent=text;return node;};
    const panel=el('dialog','macro-learning-panel');panel.id='macro-learning-panel';panel.setAttribute('aria-labelledby','macro-learning-title');
    const header=el('header','macro-learning-header'),heading=el('div'),title=el('h2',null,'Your learned macros');title.id='macro-learning-title';
    heading.append(title,el('p',null,'Private, generalized writing patterns. Nothing becomes a macro until you approve it. This never posts, sends, verifies or schedules.'));
    const close=el('button',null,'Close');close.type='button';close.setAttribute('aria-label','Close macro review');header.append(heading,close);
    const controls=el('div','macro-learning-controls'),settings=el('label','macro-learning-toggle');
    const enabled=el('input');enabled.type='checkbox';enabled.id='macro-learning-enabled';settings.append(enabled,doc.createTextNode('Learn from new submitted Notes and Escalations'));
    const review=el('button',null,'Review saved work');review.type='button';review.id='macro-learning-review-saved';
    const reload=el('button',null,'Refresh');reload.type='button';reload.id='macro-learning-refresh';
    const filter=el('select');filter.id='macro-learning-filter';filter.setAttribute('aria-label','Filter learned macros');
    for(const [value,label] of [['pending','Needs approval'],['approved','Approved'],['collecting','Still finding repeats'],['disabled','Disabled'],['rejected','Rejected'],['covered','Already covered'],['all','All patterns']]){const option=el('option',null,label);option.value=value;filter.append(option);}
    const search=el('input');search.type='search';search.placeholder='Find a learned pattern…';search.setAttribute('aria-label','Search learned patterns');
    controls.append(settings,review,reload,filter,search);
    const summary=el('p','macro-learning-summary'),list=el('div','macro-learning-list');list.id='macro-learning-list';
    const status=el('p','macro-learning-status');status.id='macro-learning-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');
    const privacy=el('details','macro-learning-privacy');privacy.append(el('summary',null,'Privacy and forget controls'));
    privacy.append(el('p',null,'Only short phrases made from reviewed vocabulary are retained. Names, addresses, contacts, numbers, access values, policy rules and uncertain clauses are withheld. No keystroke collection or model training. Original chats are separate. Frequency and macro use are not action receipts.'));
    const confirmation=el('input');confirmation.type='text';confirmation.autocomplete='off';confirmation.placeholder='Type DELETE LEARNING DATA';confirmation.setAttribute('aria-label','Confirm deletion of learning data');
    const reset=el('button',null,'Delete learning data and pause');reset.type='button';reset.id='macro-learning-reset';
    privacy.append(el('p',null,'This removes learned proposals, approvals and feedback and pauses collection. It does not delete chats or edit built-in/team-approved macros.'),confirmation,reset);
    panel.append(header,controls,summary,list,privacy,status);doc.body.append(panel);
    let data=null,busy=false,loadVersion=0,failed=false,editing=null,feedbackWarning=false,approvedKey=null,limit=50;
    const editorDrafts=new Map();
    function syncApproved(){
      const key=JSON.stringify((data?.approved||[]).map(({id,version,label,body,phrase,kind,caller,approved_routes})=>({id,version,label,body,phrase,kind,caller,approved_routes})).sort((a,b)=>a.id.localeCompare(b.id)));
      if(key!==approvedKey){
        macros.setApproved(data?.approved||[]);approvedKey=key;
        composer?.close();
        if(!panel.open&&doc.activeElement===input)composer?.refresh();
      }
      opener.textContent=data?.pending_count?`Macro review (${data.pending_count})`:'Macro review';
      opener.title=failed?'The learning service needs an update or could not load. Open for details.':'Review private proposed macros';
    }
    function field(form,label,value,tag='input'){
      const wrapper=el('label',null,label),node=el(tag);node.value=value||'';
      if(tag==='input')node.type='text';if(tag==='textarea')node.rows=2;
      wrapper.append(node);form.append(wrapper);return node;
    }
    function render(){
      enabled.disabled=busy||!data;if(!busy)enabled.checked=Boolean(data?.enabled);review.disabled=busy||!data||!data.enabled;reload.disabled=busy;reset.disabled=busy||!data;
      list.replaceChildren();
      if(!data){summary.textContent='Learning is unavailable. Existing macros and your unsent work are unchanged.';return;}
      const counts={};for(const item of data.patterns)counts[item.state]=(counts[item.state]||0)+1;
      for(const option of filter.options){const base=option.textContent.replace(/ \(\d+\)$/,'');option.textContent=base+` (${option.value==='all'?data.patterns.length:counts[option.value]||0})`;}
      summary.textContent=`${data.enabled?'Collection on':'Collection paused'} · Proposed after ${data.threshold} separate callers/workflows. Review saved work scans up to 1,000 saved requests locally, not a replay. Unknown wording is skipped.${data.at_capacity?' Private collection is at its local limit; review/forget data or pause before collecting more.':''}${data.collection_warning?' Some recent phrases could not be collected; retry Review saved work after resolving storage/catalog issues.':''}${feedbackWarning?' Some usage feedback could not be saved. Your draft was not changed.':''}`;
      const needle=search.value.trim().toLowerCase();
      const rows=data.patterns.filter(item=>(filter.value==='all'||item.state===filter.value)&&(!needle||(item.label+' '+item.phrase+' '+item.body).toLowerCase().includes(needle)));
      if(!rows.length){list.append(el('p','macro-learning-empty',needle?'No patterns match this search.':filter.value==='pending'?'No repeated patterns need approval yet. New submitted calls are counted privately; use Review saved work to include earlier saved Notes and Escalations.':'No patterns in this view.'));return;}
      const shown=rows.slice(0,limit);
      for(const item of shown){
        const card=el('article','macro-learning-card');card.dataset.id=item.id;
        card.append(el('h3',null,item.label),el('p','macro-learning-count',`${item.count} separate callers/workflows · ${item.kind} · ${item.state} · ${item.routes.map(r=>r==='xa-notes'?'Notes':'Escalations').join(', ')}`),el('p','macro-learning-phrase',`Typed pattern: ${item.phrase}`));
        const body=el('p','macro-learning-body',item.body);card.append(body);
        if(item.state==='approved')card.append(el('p','macro-learning-count',`Enabled in: ${item.approved_routes.map(r=>r==='xa-notes'?'Notes':'Escalations').join(', ')}. Inserted ${item.accepted||0} times across approved versions · “Not this call type” ${item.not_this_call||0} times. These are writing feedback, not posted notes.`));
        const actions=el('div','macro-learning-actions');
        const button=(label,action)=>{const node=el('button',null,label);node.type='button';node.disabled=busy;node.addEventListener('click',action);actions.append(node);return node;};
        if(['pending','disabled','rejected','approved'].includes(item.state)&&item.count>=data.threshold){
          if(editing===item.id){
            const form=el('form','macro-learning-form');
            const saved=editorDrafts.get(item.id),draft=saved?.version===item.version?saved:item;
            if(saved&&saved.version!==item.version)form.append(el('p',null,'This proposal changed after an earlier unsaved edit. Review the current wording before approving; the old edit has not been applied.'));
            const name=field(form,'Macro name',draft.label);name.maxLength=90;
            const trigger=field(form,'Phrase that should suggest it',draft.phrase,'textarea');trigger.maxLength=400;
            const wording=field(form,'Reusable wording to insert',draft.body,'textarea');wording.maxLength=400;
            const kind=field(form,'Field',null,'select');for(const value of ['reason','concern','solution']){const opt=el('option',null,value);opt.value=value;kind.append(opt);}kind.value=draft.kind;
            form.addEventListener('input',()=>editorDrafts.set(item.id,{version:item.version,label:name.value,phrase:trigger.value,body:wording.value,kind:kind.value}));
            form.append(el('p',null,'Keep only general wording you want to reuse. No customer details, policy/timing rules or action commands. Existing source-derived identity and action wording stays in its owning workflow. Approval enables this writing in: '+item.routes.map(r=>r==='xa-notes'?'Notes':'Escalations').join(', ')+'.'));
            const approve=el('button',null,item.state==='approved'?'Save and re-approve':'Approve and enable');approve.type='submit';approve.disabled=busy;form.append(approve);
            form.addEventListener('submit',event=>{event.preventDefault();change({action:'approve',id:item.id,expected_version:item.version,label:name.value,phrase:trigger.value,body:wording.value,kind:kind.value},'Approved. Available only as optional wording; nothing was posted or sent.');});
            card.append(form);button('Cancel edit',()=>{editorDrafts.delete(item.id);editing=null;render();});
          }else button(item.state==='approved'?'Edit / re-approve':'Review wording',()=>{editing=item.id;render();list.querySelector(`[data-id="${item.id}"] input`)?.focus({preventScroll:true});});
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
          ||!value.patterns.every(item=>item&&/^learned-[a-f0-9]{24}$/.test(item.id)&&['reason','concern','solution'].includes(item.kind)
            &&['collecting','pending','approved','rejected','disabled','covered'].includes(item.state)
            &&['label','phrase','body'].every(key=>typeof item[key]==='string'&&item[key].length<=400)
            &&Number.isInteger(item.version)&&Number.isInteger(item.count)&&Array.isArray(item.routes)&&item.routes.every(r=>['xa-notes','xa-quick-slack'].includes(r))))throw Error('Invalid private learning response. No learned macros were loaded.');
      return value;
    }
    async function load(){
      const version=++loadVersion;
      try{const value=await request();if(version!==loadVersion)return;data=value;failed=false;syncApproved();status.textContent='';}
      catch(error){if(version!==loadVersion)return;data=null;failed=true;approvedKey=null;macros.setApproved([]);composer?.close();status.textContent=error.message;opener.title=error.message;}
      render();
    }
    async function change(payload,message){
      if(busy)return;busy=true;++loadVersion;render();status.textContent='Saving private learning changes…';
      try{data=await request(payload);failed=false;if(payload.id)editorDrafts.delete(payload.id);if(payload.action==='reset')editorDrafts.clear();editing=null;syncApproved();status.textContent=message;}
      catch(error){approvedKey=null;macros.setApproved([]);composer?.close();status.textContent=error.message;}
      finally{busy=false;render();}
    }
    async function feedback(item,event){
      if(item.origin!=='approved-learning'||!data?.enabled)return;
      try{await request({action:'feedback',id:item.id,expected_version:item.learningVersion,event,nonce:win.crypto.randomUUID()});}
      catch{feedbackWarning=true;}
    }
    opener.addEventListener('click',()=>{composer?.close();if(!panel.open)panel.showModal();load();});
    close.addEventListener('click',()=>panel.close());
    panel.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();panel.close();}event.stopPropagation();});
    panel.addEventListener('close',()=>{editing=null;opener.focus({preventScroll:true});});
    filter.addEventListener('change',()=>{editing=null;limit=50;render();});search.addEventListener('input',()=>{editing=null;limit=50;render();});reload.addEventListener('click',load);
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
    return {load,feedback,destroy(){win.clearInterval(timer);win.removeEventListener('focus',foreground);macros.setApproved([]);panel.remove();}};
  }
  return {mount};
});
