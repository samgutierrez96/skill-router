/* Only local preferences and blind draft grading. Never launches a draft. */
(function(root) {
  const names = {agent360:'Agent 360',gumloop:'Gumloop',experiment:'Experiment'};
  let state, request, sampleFor, busy=false;
  const byId = id => document.getElementById('inbox-browser'+id);
  function describe() {
    const mode=byId('-mode').value;
    byId('-save').disabled = busy || !state || mode===state.mode;
    const active = state.paused ? 'Automatic drafts paused. Select Agent 360 to resume.'
      : names[state.mode]+' active for new automatic drafts.';
    byId('-help').textContent = active+' '+(!state.available
      ? 'Gumloop and Experiment require an automatic-read worker. Manual checks are separate.'
      : mode==='experiment'
      ? 'Alternate new tickets, starting with Agent 360. Follow-ups stay together. Gumloop can use credits.'+
        (state.mode==='experiment'?'':' Applying starts a new experiment.')
      : mode==='gumloop' ? 'When a browser is needed, use Gumloop. This can spend credits.'
      : 'Only use a browser when needed. Changing this setting does not rerun tickets.');
  }
  function results() {
    byId('-results').hidden=!state.cohort;
    const summary=byId('-summary');
    summary.replaceChildren();
    function line(text) {const p=document.createElement('p');p.textContent=text;summary.append(p);}
    for(const s of state.summary) {
      const seconds=s.median_ms==null?'No timing':(s.median_ms/1000).toFixed(1)+'s median';
      const quality=s.reviewed?s.accurate+'/'+s.reviewed+' rated accurate':'Not rated';
      const cost=s.provider!=='gumloop'?'':s.credits==null?' · Credits unknown':
        ' · '+s.credits+' credits reported ('+s.known_costs+'/'+s.observed+')';
      line((s.group==='initial'?'Initial':'Follow-up')+' · '+names[s.provider]+': '+s.assigned+' assigned · '+
        s.completed+'/'+s.observed+' browser drafts completed · '+seconds+' · '+quality+cost);
    }
    line(state.summary.length?'Timing includes only completed, unblocked drafts with observed browser calls. Unrated drafts are not scored. Different tickets, not matched pairs.':'Waiting for the first eligible automatic draft.');
  }
  async function update(payload) {
    if(busy) return;
    busy=true;
    const mode=byId('-mode');
    mode.disabled=byId('-save').disabled=true;
    byId('-help').textContent='Checking inbox preference…';
    try {
      state=await request(payload);
      mode.value=state.mode;
      for(const option of mode.options) option.disabled=option.value!=='agent360' && (!state.available || state.paused);
      results();
    } catch(error) {
      state=null;
      byId('-help').textContent=error.message+' Reopen the inbox to check the saved setting.';
    } finally {
      busy=false;
      mode.disabled=!state;
      if(state)describe();
      root.TicketReview?.instance?.refreshActions();
    }
  }
  function renderRow(row,number,show) {
    if(!request)return;
    const report=show && sampleFor(number);
    const old=row.querySelector('.inbox-browser-review');
    if(!report || !state || report.mode!=='experiment' || report.cohort!==state.cohort || !report.observed) {
      old?.remove();return;
    }
    if(old?.dataset.sample===report.sample) {
      const grade=old.querySelector('select');
      grade.disabled=busy;
      if(!busy)grade.value=state.scores[report.sample]||'unrated';
      return;
    }
    old?.remove();
    const label=document.createElement('label');
    label.className='inbox-browser-review';label.dataset.sample=report.sample;
    label.textContent='Review draft pair';
    const grade=document.createElement('select');
    grade.className='inbox-browser-grade';
    grade.setAttribute('aria-label','Rate both drafts for ticket '+number);
    for(const [key,text] of [['unrated','Not rated'],['accurate','Accurate'],['needs_correction','Needs correction']])
      grade.add(new Option(text,key));
    grade.value=state.scores[report.sample]||'unrated';grade.disabled=busy;
    grade.onchange=()=>{
      if(busy || sampleFor(number)?.sample!==report.sample)return;
      grade.disabled=true;
      void update({sample:report.sample,score:grade.value});
    };
    label.append(grade);row.querySelector('.ticket-inbox-statusline').append(label);
  }
  function init(send,read) {
    if(request)return;
    request=send;sampleFor=read;
    byId('').hidden=false;
    const load=()=>update({action:'status'});
    document.getElementById('ticket-inbox-open').addEventListener('click',load);
    byId('-mode').onchange=describe;
    byId('-save').onclick=()=>{
      if(!state||busy)return;
      const mode=byId('-mode').value;
      if(mode!==state.mode)void update({mode,revision:state.revision});
    };
    if(document.getElementById('ticket-inbox').open)void load();
  }
  root.InboxBrowser={init,renderRow};
})(window);
