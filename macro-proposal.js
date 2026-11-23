/* Proposing a new Zendesk macro.
 *
 * An XA drafts wording that a call needed and the library does not cover. This
 * module turns that into two ready-to-send things: a proposal for the team leads
 * and a row for the approved sheet. It never sends and it never adds anything to
 * the approved library - a team lead approving it in the sheet is what makes a
 * macro available, and the refresh script is what carries it into the panel. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.MacroProposal=api;
})(typeof window==='undefined'?globalThis:window,function(){
  'use strict';
  const MAX_TEXT=1200;

  function similar(a,b){
    const words=s=>String(s||'').toLowerCase().replace(/[^a-z0-9\s]/g,' ').split(/\s+/).filter(w=>w.length>3);
    const A=words(a),B=words(b);
    if(!A.length||!B.length)return 0;
    const setB=new Set(B);
    const shared=A.filter(w=>setB.has(w)).length;
    return shared/Math.max(A.length,B.length);
  }

  /* Duplicate guard: proposing something the library already covers is the most
   * common waste, so check names and wording before anything is drafted. */
  function checkAgainst(idx,proposal){
    const macros=(idx&&idx.macros)||[];
    const name=String(proposal&&proposal.name||'').trim().toLowerCase();
    const text=proposal&&proposal.text;
    const hits=[];
    for(const m of macros){
      const sameName=name&&m.name.trim().toLowerCase()===name;
      const score=similar(m.text,text);
      if(sameName||score>=0.6)hits.push({name:m.name,channel:m.channel,category:m.category,sameName,score:Math.round(score*100)/100});
    }
    hits.sort((a,b)=>(b.sameName-a.sameName)||(b.score-a.score));
    return hits.slice(0,4);
  }

  function validate(proposal){
    const errors=[];
    const p=proposal||{};
    if(!String(p.name||'').trim())errors.push('Give the macro a name.');
    if(!String(p.text||'').trim())errors.push('The macro needs wording.');
    if(String(p.text||'').length>MAX_TEXT)errors.push('That wording is long for a macro.');
    if(!String(p.category||'').trim())errors.push('Say which category it belongs in.');
    if(!String(p.scenario||'').trim())errors.push('Say what call or question it answers.');
    const channel=String(p.channel||'').trim();
    if(!['SMS','Email','Canned Response'].includes(channel))errors.push('Choose SMS, Email or Canned Response.');
    if(!String(p.ticket||'').trim())errors.push('Note which ticket prompted it.');
    if(/\[\s*(?:insert|tbd|xxx|todo)\b/i.test(String(p.text||'')))errors.push('Replace the placeholder before proposing it.');
    return {ok:!errors.length,errors};
  }

  /* The lead-facing proposal. Keep it short: what it says, when to use it, and
   * where it came from, so a lead can decide without opening anything. */
  function toProposalMessage(proposal){
    const p=proposal||{};
    const lines=[
      'Macro proposal for review',
      '',
      'Name: '+(String(p.name||'').trim()||'(unnamed)'),
      'Channel: '+String(p.channel||'').trim(),
      'Category: '+String(p.category||'').trim(),
      'Answers: '+String(p.scenario||'').trim(),
      'From ticket: '+String(p.ticket||'').trim(),
      '',
      'Proposed wording:',
      String(p.text||'').trim(),
    ];
    if(p.why)lines.push('','Why this is needed: '+String(p.why).trim());
    lines.push('','If you approve it, add the row to the approved macro sheet and it will show up in the macro panel after the next refresh. Nothing is available to agents until then.');
    return lines.join('\n');
  }

  /* A row for the approved sheet, tab separated. New macros are added with the
   * "Create" action, which the refresh script treats as approved new wording. */
  function toSheetRow(proposal){
    const p=proposal||{};
    const clean=v=>String(v==null?'':v).replace(/[\t\r\n]+/g,' ').trim();
    return ['Notes','Original Template Title','Original Template Text','Action','Updated Template Title','Updated Template Text','Updated in ZD']
      .join('\t')+'\n'+
      [clean(p.scenario),'', '', 'Create', clean(p.name), clean(p.text), 'FALSE'].join('\t');
  }

  function mount(win,doc){
    const form=doc.getElementById('macro-proposal-form');
    if(!form)return null;
    let index=null;
    const out=doc.getElementById('macro-proposal-output');
    const status=doc.getElementById('macro-proposal-status');
    const field=id=>doc.getElementById(id);
    const say=text=>{if(status)status.textContent=text||'';};
    function read(){
      return {name:field('mp-name')&&field('mp-name').value,channel:field('mp-channel')&&field('mp-channel').value,
              category:field('mp-category')&&field('mp-category').value,scenario:field('mp-scenario')&&field('mp-scenario').value,
              ticket:field('mp-ticket')&&field('mp-ticket').value,text:field('mp-text')&&field('mp-text').value,
              why:field('mp-why')&&field('mp-why').value};
    }
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      const proposal=read();
      const check=validate(proposal);
      if(!check.ok){say(check.errors[0]);return;}
      if(!index){
        try{index=(await win.fetch('/api/macro-library').then(r=>r.json()));}catch(error){index=null;}
      }
      const hits=index?checkAgainst({macros:(index.macros||[]).map(m=>({name:m.name,text:m.text,channel:m.channel,category:m.category}))},proposal):[];
      if(hits.length){
        say('This may already be covered by "'+hits[0].name+'" ('+hits[0].channel+'). Nothing was changed - review it before proposing.');
      }else{
        say('Ready to send. Nothing has been added to the approved library.');
      }
      if(out)out.textContent=toProposalMessage(proposal);
    });
    return {read};
  }

  if(typeof document!=='undefined'){
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>mount(window,document));
    else mount(window,document);
  }

  return {MAX_TEXT,validate,checkAgainst,similar,toProposalMessage,toSheetRow,mount};
});
