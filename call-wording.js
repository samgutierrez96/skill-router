/* Read-only, source-derived Notes reference. No customer text leaves the page.
 * A match opens saved wording; it never inserts text, changes a caller, runs a
 * workflow or establishes a completed action/current business-policy check. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.CallWording=api;
})(typeof window==='undefined'?globalThis:window,function(){
  'use strict';
  const normalize=value=>String(value||'').toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim();
  const words=value=>[...new Set(normalize(value).split(' ').filter(Boolean))];
  const generic=new Set('a an and the to for of in on with or at their they call called calling caller about help need needs needed info information access appointment referral seller agent buyer property home i we me you us them this that it is was were be been have has had do does did didnt dont cannot cant no not already only from into out up than then if when so how what which who want wants wanted let told know directly said trying tried'.split(' '));
  const displayText=value=>value.replace(/\[([^\]]+)\]\(([^)]+)\)/g,'$1 ($2)').replace(/\*\*([^*]+)\*\*/g,'$1').replace(/`([^`]+)`/g,'$1');
  function search(entries,query,{suggest=false}={}){
    if(suggest)query=String(query||'').split('\n').filter(line=>!/^(?:\s*\+?[\d(][\d().\s-]{5,}\s*$|\s*\d+\s+\S+|\s*https?:\/\/|\s*\S+@\S+\s*$)/i.test(line)).join('\n');
    const call=normalize(query);
    const tokens=words(query).filter(word=>!generic.has(word)&&!/^\d/.test(word));
    if(!tokens.length)return suggest?[]:entries;
    const ranked=entries.filter(entry=>{
      if(!suggest)return true;
      const scope=normalize(entry.title+' '+(entry.aliases||[]).join(' '));
      if(/\b(?:no show|did not show|didnt show)\b/.test(scope)) {
        // A service name is not evidence of a missed visit. Retain the named
        // absent participant: an agent no-show is not a seller no-show.
        const absent='(?:no show|did not show|didnt show|failed to (?:show|attend)|was not (?:home|there)|wasnt (?:home|there))';
        const sellerMissing=new RegExp('\\b(?:seller|owner|homeowner) (?:(?:was|is) (?:a )?)?'+absent+'\\b').test(call)
          ||new RegExp('\\b'+absent+' (?:from|by) (?:the )?(?:seller|owner|homeowner)\\b').test(call);
        return /\bseller\b/.test(scope)?sellerMissing:new RegExp('\\b'+absent+'\\b').test(call);
      }
      return true;
    }).map((entry,order)=>{
      const title=words(entry.title),aliases=words((entry.aliases||[]).join(' '));
      const full=words(entry.context),identity=[...title,...aliases].filter(word=>!generic.has(word));
      const hits=tokens.filter(word=>identity.includes(word));
      const exactAlias=(entry.aliases||[]).some(alias=>{
        const terms=words(alias).filter(word=>!generic.has(word));
        return terms.length&&terms.every(word=>tokens.includes(word));
      });
      const score=hits.length*8+tokens.filter(word=>title.includes(word)).length*4
        +tokens.filter(word=>full.includes(word)).length+(exactAlias?8:0);
      return {entry,order,score,hits};
    }).filter(item=>suggest?item.hits.length>0:item.score>0)
      .sort((a,b)=>b.score-a.score||a.order-b.order);
    if(suggest){
      // A long call description still finds its saved topic. Competing subjects
      // abstain instead of picking an arbitrary action/verification expansion.
      if(!ranked.length||(ranked[1]&&ranked[0].score-ranked[1].score<4))return [];
      return [ranked[0].entry];
    }
    return ranked.map(item=>item.entry);
  }
  function mount({window:win,document:doc,input,getContext}){
    const opener=doc.querySelector('#call-wording-open'),panel=doc.querySelector('#call-wording-panel');
    if(!opener||!panel)return null;
    opener.title='Existing XA Notes reference wording. Typing does not save or learn new phrases.';
    const list=doc.querySelector('#call-wording-list'),field=doc.querySelector('#call-wording-search');
    const hint=doc.querySelector('#call-wording-hint'),status=doc.querySelector('#call-wording-status');
    let bundle=null,loading=null,failed=false,focusedId=null,returnFocus=opener,loadVersion=0,snapshotOnly=false,refreshVersion=0,hintOwner=null;
    const el=(tag,cls,text)=>{const node=doc.createElement(tag);if(cls)node.className=cls;if(text!=null)node.textContent=text;return node;};
    const eligible=()=>{
      const c=getContext();
      return c.enabled&&!input.disabled&&!input.readOnly;
    };
    const binding=()=>JSON.stringify({...getContext(),text:input.value});
    function render(){
      list.replaceChildren();status.textContent='';
      if(!bundle){list.append(el('p',null,failed?'Saved wording could not be loaded. Your notes are unchanged. Close and reopen to retry.':'Loading saved wording…'));return;}
      let matches=focusedId?bundle.entries.filter(entry=>entry.id===focusedId):search(bundle.entries,field.value);
      if(!matches.length){list.append(el('p',null,'No saved wording matches. Try a caller type or a shorter phrase.'));return;}
      const count=matches.length;matches=matches.slice(0,20);
      status.textContent=`${count} saved section${count===1?'':'s'}${count>20?' · Showing the first 20; narrow your search':''}. Source: ${bundle.source.label}. Typing does not save or learn new phrases.${snapshotOnly?' Saved display snapshot; live local-source checking is not available in this running version.':''}`;
      for(const entry of matches){
        const card=el('article','call-wording-card');
        card.append(el('h3',null,entry.title),el('p','call-wording-source',entry.section));
        // Show scope and exceptions with the wording, not in a hidden appendix.
        const context=el('div','call-wording-context');
        for(const block of entry.context.split(/(```[^\n]*\n[\s\S]*?\n```)/g)){
          if(block.startsWith('```'))context.append(el('pre','call-wording-example',block.replace(/^```[^\n]*\n|\n```$/g,'')));
          else for(const paragraph of block.trim().split(/\n\s*\n/).filter(Boolean)){
            const quoted=paragraph.startsWith('>');
            context.append(el(quoted?'blockquote':'p',null,displayText(paragraph.replace(/^> ?/gm,''))));
          }
        }
        card.append(context);
        entry.wording.forEach((text,index)=>{
          const copy=el('button',null,entry.wording.length===1?'Copy saved wording':`Copy wording ${index+1}`);
          copy.type='button';copy.title=text;
          copy.addEventListener('click',async()=>{
            try{await win.navigator.clipboard.writeText(text);status.textContent='Saved wording copied. Keep only what you actually said or did. Nothing was run or posted.';}
            catch{status.textContent='Could not copy automatically. Select the wording above to copy it. Your notes are unchanged.';}
          });
          card.append(copy);
        });
        list.append(card);
      }
    }
    async function load({fresh=false}={}){
      if(bundle&&!fresh)return bundle;
      if(loading)return loading;
      if(fresh)bundle=null;
      const version=++loadVersion;failed=false;
      loading=(async()=>{
        try{
          let response=await win.fetch('/api/call-wording',{cache:'no-store'});
          snapshotOnly=response.status===404;
          // Existing running versions can serve the reviewed static display
          // without a restart. Never fall back after a provenance conflict,
          // access failure or uncertain server error on a newer runtime.
          if(snapshotOnly)response=await win.fetch('/call-wording.json',{cache:'no-store'});
          if(!response.ok)throw new Error('Unavailable saved source');
          const data=await response.json();
          if(data.format!==1||data.source?.route!=='xa-notes'||typeof data.source.label!=='string'||!Array.isArray(data.entries)||!data.entries.length
              ||!data.entries.every(entry=>typeof entry.id==='string'&&typeof entry.title==='string'
                &&typeof entry.section==='string'&&typeof entry.context==='string'
                &&Array.isArray(entry.aliases)&&entry.aliases.every(text=>typeof text==='string')
                &&Array.isArray(entry.wording)&&entry.wording.length&&entry.wording.every(text=>typeof text==='string')))
            throw new Error('Invalid saved source');
          if(version===loadVersion)bundle=data;
        }catch{bundle=null;failed=true;hint.hidden=true;hint.replaceChildren();}
        finally{loading=null;}
        return bundle;
      })();
      return loading;
    }
    async function refresh(){
      const version=++refreshVersion;
      const owner=binding();hintOwner=owner;
      const clear=()=>{hint.hidden=true;hint.replaceChildren();delete hint.dataset.entry;};
      if(!eligible()||!input.value.trim()){clear();return;}
      // Only same-origin reference data is fetched. The query never goes into
      // a URL, request body, log, history store or source-generation prompt.
      if(!bundle&&!failed){clear();await load();}
      if(version!==refreshVersion||owner!==binding()||!bundle||!eligible()||!input.value.trim())return;
      const [match]=search(bundle.entries,input.value,{suggest:true});
      if(!match){clear();return;}
      if(!hint.hidden&&hint.dataset.entry===match.id)return;
      const button=el('button',null,`Reference wording: ${match.title}`);button.type='button';
      button.title='Suggested from existing XA Notes wording, not learned or saved from this draft. Check that the scenario matches.';
      button.addEventListener('click',()=>{if(hintOwner!==binding()){refresh();return;}open(match.id,button);});
      hint.replaceChildren(button);hint.dataset.entry=match.id;hint.hidden=false;
    }
    async function open(id=null,from=opener){
      returnFocus=from;focusedId=id;field.value='';
      if(!panel.open)panel.showModal();
      const pending=load({fresh:true});render();
      await pending;if(!panel.open)return;
      render();field.focus({preventScroll:true});
    }
    opener.addEventListener('click',()=>open());
    field.addEventListener('input',()=>{focusedId=null;render();});
    doc.querySelector('#call-wording-close').addEventListener('click',()=>panel.close());
    panel.addEventListener('keydown',event=>{
      if(event.key==='Escape'){event.preventDefault();panel.close();}
      event.stopPropagation();
    });
    panel.addEventListener('close',()=>{(returnFocus?.isConnected&&!returnFocus.hidden?returnFocus:opener).focus({preventScroll:true});});
    input.addEventListener('input',refresh);input.addEventListener('focus',refresh);
    // Navigation can change context without an input event; never retain an old
    // caller hint across a ticket switch, pending reply, correction or busy run.
    const observer=new win.MutationObserver(records=>{
      if(records.every(record=>record.target===hint||hint.contains(record.target)||panel.contains(record.target)))return;
      if(!eligible()){hintOwner=null;if(!hint.hidden){hint.hidden=true;hint.replaceChildren();}return;}
      if(hintOwner!==binding()&&bundle&&input.value.trim())refresh();
    });
    observer.observe(doc.querySelector('main')||doc.body,{subtree:true,attributes:true,attributeFilter:['hidden','disabled']});
    return {open,refresh,destroy(){observer.disconnect();hint.hidden=true;}};
  }
  return {search,mount};
});
