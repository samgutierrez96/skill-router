/* Suggest edits only. Do not infer assignments or send composer text to search. */
(function(root){
  'use strict';
  const reserved = new Set(('a an to at on or and for the this that it them us me my with from please '+
    'hsa ssa tpm cx xa fo coe iwt ops manager coordinator closing team title engineering product '+
    'security leadership agent seller buyer caller support advisor listing assigned now draft only '+
    'send post not no do issue call phone email about is has was needs help over there showami '+
    'opendoor opshub zendesk slack legal finance pricing hoa resale acquisition leadership').split(' '));

  function target(text, standalone=false) {
    const match=standalone ? null : /\bescalat(?:e|ed|ing)[ \t]+(to[ \t]+)?([^\r\n]{0,125})$/i.exec(text);
    if(!standalone && (!match || /(?:^|\s)(?:not|never|don't|dont|didn't|no)\s*$/i.test(text.slice(0,match.index))))return null;
    const raw=standalone?text:match[2], start=text.length-raw.length;
    const range={start,end:text.length,prefix:standalone||match[1]?'':'to '};
    const channel=/^(?:(?:channel[ \t]+#?|#)([a-z0-9_-]{0,80})|([a-z][a-z0-9]*[-_][a-z0-9_-]{0,78}))$/i.exec(raw);
    if(channel && raw.length<=90)return {...range,channel:(channel[1]??channel[2]).toLowerCase()};
    // Keep the typed name (or a legacy tag in an existing draft) intact.
    // Only the fragment after # goes to the channel directory.
    const afterMember=/^(?:\p{L}[\p{L}\p{M}\d .,’'()_-]{0,90}|<@[UW][A-Z0-9]{5,19}\|[^<>|]+>)[ \t]+(?:in[ \t]+)?#([a-z0-9_-]{0,80})$/iu.exec(raw);
    if(afterMember)return {...range,start:text.lastIndexOf('#'),prefix:'',channel:afterMember[1].toLowerCase()};
    const keyword=/^[a-z]{2,80}$/i.test(raw)?raw.toLowerCase():'';
    // A team or service is not an employee. Match destination words without
    // assuming a particular route or interpreting the rest of the call.
    if(keyword && reserved.has(keyword) && (/^(?:showami|opendoor|support|pricing|legal|finance|security|resale|listing|title|closing)$/.test(keyword)
        || (keyword.length>=3 && channelOptions({...range,channel:keyword}).length)))
      return {...range,channel:keyword};
    const name=raw.replace(/^@/,'').replace(/[ \t]+/g,' ').trimEnd().normalize('NFC');
    if(name.length>80 || !/^\p{L}+(?:[ ’'-]\p{L}+)*$/u.test(name)
        || name.split(' ').length>4 || (!raw.startsWith('@')&&name.toLowerCase().split(' ').some(word=>
          (reserved.has(word)&&word.length>1)||word==='channel')))return null;
    return {...range,name,...(keyword?{keyword}:{})};
  }

  const fixes = {
    'esca;la':'escalate','esca;late':'escalate',esclate:'escalate',escalte:'escalate',
    escalteed:'escalated',esclated:'escalated',escalaet:'escalate',escaltae:'escalate',
    escalatre:'escalate',escalatd:'escalated',escaltion:'escalation',seler:'seller',
    selller:'seller',sller:'seller',recieved:'received',recieve:'receive',recieving:'receiving',
    caled:'called',callled:'called',calller:'caller',custoemr:'customer',wouldd:'would',
    teh:'the',thier:'their',abotu:'about',discusss:'discuss',disucss:'discuss',
    apptointment:'appointment',appoitment:'appointment',assesment:'assessment',
    adress:'address',offfer:'offer',oferr:'offer',fianl:'final',quesiton:'question',
    scheudle:'schedule',rescheudle:'reschedule',contatc:'contact',clsoing:'closing',
    chekout:'checkout',verfication:'verification',adviosr:'advisor',agnt:'agent',
    opsuhb:'OpsHub',opendoro:'Opendoor',showmai:'Showami'
  };
  function correction(text) {
    const match=/(?:^|[ \t\n])([a-z;]{3,20})[,.!? \t]*$/i.exec(text);
    if(!match || !Object.hasOwn(fixes,match[1].toLowerCase()))return null;
    const word=match[1],start=match.index+match[0].indexOf(word);
    let replacement=fixes[word.toLowerCase()];
    if(/^[A-Z]/.test(word))replacement=replacement[0].toUpperCase()+replacement.slice(1);
    return {id:'spell',kind:'spelling',label:word+' → '+replacement,detail:'Spelling · Tab to correct · Esc to keep',
      start,end:start+word.length,replacement};
  }

  // Keep only recent selection counts, by Slack ID, for this page lifetime.
  const uses=new Map();
  function picked(id) { uses.set(id,(uses.get(id)||0)+1); }
  let memberships,expires=0,joined=new Set(),destinations=new Set(),channelLookup;
  const publicHits=new Map();
  function channelMatch(fragment){
    const words=fragment.split(/[-_]+/).filter(Boolean);
    return name=>{
      if(name.includes(fragment))return true;
      const compact=name.replace(/[-_]/g,'');
      return words.length>0 && words.every(word=>compact.includes(word));
    };
  }
  async function channelNames(channel){
    const response=await fetch('/api/channel-search',{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({channel})});
    if(!response.ok)throw Error('Channel search unavailable');
    const {channels}=await response.json();
    return channels.filter(name=>typeof name==='string'&&/^[a-z0-9_-]{1,80}$/.test(name)).filter(channelMatch(channel));
  }
  function channelOptions(target,others=[]){
    const fragment=target.channel??target.keyword;
    if(fragment===undefined)return [];
    const now=Date.now(), mine=now<expires?joined:new Set();
    const saved=now<directoryUntil?destinations:new Set();
    const pool=new Set([...mine,...saved,...others]);
    if(fragment)for(const [name,until] of publicHits){
      if(now<until)pool.add(name);else publicHits.delete(name);
    }
    const names=[...pool].filter(channelMatch(fragment));
    const rank=name=>name===fragment?-1:saved.has(name)?0:mine.has(name)?1:2;
    return names.sort((a,b)=>rank(a)-rank(b)||(uses.get('channel-'+b)||0)-(uses.get('channel-'+a)||0)
      ||a.localeCompare(b)).map(name=>({
        ...target,id:'channel-'+name,kind:'channel',label:'#'+name,
        detail:saved.has(name)?'Escalation directory':mine.has(name)?'Joined':'Public Slack channel',
        replacement:target.prefix+'#'+name
      }));
  }
  async function publicNames(fragment,signal){
    // The server serializes Slack reads even after a browser cancellation.
    // Reuse an in-flight read, then skip superseded keystrokes.
    while(channelLookup && channelLookup.fragment!==fragment){
      await channelLookup.promise.catch(()=>{});
      if(signal.aborted)return [];
    }
    if(!channelLookup)channelLookup={fragment,promise:channelNames(fragment).then(names=>{
      for(const name of names){
        publicHits.delete(name);publicHits.set(name,Date.now()+120000);
        if(publicHits.size>200)publicHits.delete(publicHits.keys().next().value);
      }
      return names;
    }).finally(()=>{channelLookup=null;})};
    return channelLookup.promise;
  }
  async function channels(target,signal,preview){
    // One short-lived, page-only list. Switching prefixes must not restart it.
    if(!memberships || Date.now()>=expires){
      expires=Date.now()+120000;
      joined=new Set();
      memberships=channelNames('').then(list=>{joined=new Set(list);}).catch(error=>{expires=0;throw error;});
    }
    const fragment=target.channel??target.keyword;
    const canSearch=fragment.length>=2&&/[a-z]/.test(fragment);
    const mineFirst=memberships.then(()=>{
      if(canSearch && !signal.aborted)preview?.(channelOptions(target));
    });
    const [mine,other]=await Promise.allSettled([mineFirst,canSearch?publicNames(fragment,signal):[]]);
    const results=channelOptions(target,other.value||[]);
    if(!results.length&&(mine.status==='rejected'||other.status==='rejected'))throw Error('Directory unavailable');
    return results;
  }
  // Local suggestions carry no case, assignment or send authority. Keep only
  // the verified directory and a small, short-lived set of Slack hits in RAM.
  let directory=[],directoryUntil=0,loading,lookup;
  const recent=new Map();
  function validPeople(people){
    if(!Array.isArray(people))throw Error('Invalid directory response');
    return people.filter(p=>p && /^[UW][A-Z0-9]{5,19}$/.test(p.id) && typeof p.name==='string'
      && p.name && p.name.length<=91 && !/[<>\r\n|]/.test(p.name));
  }
  function setDirectory(data){
    directory=[];destinations=new Set();
    if(data?.source_verified===true && data.source_revision){
      if(Array.isArray(data.people))directory=validPeople(data.people);
      if(Array.isArray(data.destinations))for(const name of data.destinations)
        if(typeof name==='string' && /^#[a-z0-9][a-z0-9_-]{0,79}$/.test(name))destinations.add(name.slice(1));
    }
    directoryUntil=Date.now()+((directory.length||destinations.size)?300000:15000);
  }
  function warmPeople(){
    if(Date.now()<directoryUntil)return null;
    if(!loading)loading=fetch('/api/escalation-destinations',{cache:'no-store'})
      .then(r=>r.ok?r.json():null).then(setDirectory).catch(()=>setDirectory(null))
      .finally(()=>{loading=null;});
    return loading;
  }
  const fold=s=>s.normalize('NFKD').toLowerCase().replace(/[^\p{L}\d]/gu,'');
  function peopleOptions(target,fresh=[]){
    const now=Date.now(), pool=new Map(), parts=target.name.split(' ').map(fold);
    if(now<directoryUntil)for(const p of directory)pool.set(p.id,p);
    for(const [id,entry] of recent){
      if(entry.until<=now)recent.delete(id);
      else pool.set(id,entry.person);
    }
    const matches=[];
    for(const p of pool.values()){
      const words=p.name.split(/\s+/).map(fold);
      if(p.handle)words.push(...p.handle.split(/[._-]/).map(fold));
      if(!parts.every(part=>words.some(word=>word.startsWith(part))))continue;
      matches.push(p);
    }
    const rank=p=>fold(p.name).startsWith(parts.join(''))?0:1;
    matches.sort((a,b)=>rank(a)-rank(b)||(uses.get(b.id)||0)-(uses.get(a.id)||0)||a.name.localeCompare(b.name));
    // Only the exact live query can add the server's fuzzy spelling results.
    for(const p of fresh)if(!matches.some(m=>m.id===p.id))matches.push(p);
    return matches.slice(0,8).map(p=>({
      ...target,id:p.id,kind:'employee',label:p.name,detail:[p.title,p.handle?'@'+p.handle:''].filter(Boolean).join(' · '),
      replacement:target.prefix+p.name
    }));
  }
  async function fetchPeople(name){
    const response=await fetch('/api/employee-search',{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({name})});
    if(!response.ok)throw Error('Directory unavailable');
    const people=validPeople((await response.json()).people);
    for(const person of people){
      recent.delete(person.id);
      recent.set(person.id,{person,until:Date.now()+300000});
      if(recent.size>80)recent.delete(recent.keys().next().value);
    }
    return people;
  }
  async function searchPeople(target,signal,preview) {
    if(target.name.length<2)return peopleOptions(target);
    // The service serializes Slack reads. Aborting the HTTP request does not
    // stop that read. Share it, then run only the latest still-active query.
    while(lookup && lookup.name!==target.name){
      await lookup.promise.catch(()=>{});
      if(signal.aborted)return [];
      preview?.(peopleOptions(target));
    }
    if(!lookup)lookup={name:target.name,promise:fetchPeople(target.name).finally(()=>{lookup=null;})};
    const people=await lookup.promise;
    return signal.aborted?[]:peopleOptions(target,people);
  }
  function localOptions(target){
    const people=target.name?peopleOptions(target):[];
    return [...people,...channelOptions(target)];
  }
  async function search(target,signal,preview) {
    if(target.channel!==undefined)return channels(target,signal,preview);
    if(!target.keyword)return searchPeople(target,signal,preview);
    // If the directory already knows this word, start with channels. A slow
    // employee lookup shouldn't delay obvious channel matches.
    if(channelOptions(target).length && !peopleOptions(target).length)
      return channels(target,signal,preview);
    // Bare words can be either a person or a channel. Do not send names to
    // channel search when there is a person match and no channel evidence.
    const people=await searchPeople(target,signal,()=>preview?.(localOptions(target)));
    if(signal.aborted || (people.length && !channelOptions(target).length))return people;
    const show=options=>preview?.([...people,...options]);
    show(channelOptions(target));
    const matches=await channels(target,signal,show);
    return [...people,...matches];
  }
  const api={target,correction,search,picked,warmPeople,peopleOptions,localOptions,setDirectory};
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.TypingAssist=api;
})(globalThis);
