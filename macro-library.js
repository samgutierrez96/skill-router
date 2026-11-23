/* Approved Zendesk macro look-up.
 *
 * Read-only reference surface. Choosing a macro COPIES its approved wording;
 * nothing here sends, posts, schedules, escalates or edits a record, and nothing
 * here calls a model. Wording is emitted verbatim - never summarised or improved.
 * The library is local reference data (see LIBRARY_CONTRACT.md in the macro
 * project); a missing file simply leaves the panel closed. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.MacroLibrary=api;
})(typeof window==='undefined'?globalThis:window,function(){
  'use strict';
  const CHANNELS=Object.freeze(['All','SMS','Email','Canned Response']);

  function index(library){
    const raw=(library&&Array.isArray(library.macros))?library.macros:[];
    const macros=raw.filter(m=>m&&typeof m.text==='string'&&m.text.trim()).map(m=>({
      id:String(m.id||''),channel:String(m.channel||''),category:String(m.category||''),
      name:String(m.name||'(untitled)'),action:String(m.action||''),text:m.text,
      flags:Array.isArray(m.flags)?m.flags.slice():[],temporary:!!m.temporary,
      expiresNote:String(m.expires_note||''),
    }));
    return {
      available:!!(library&&library.available!==false&&macros.length),
      reason:(library&&library.reason)||'',
      generated:(library&&library.generated)||'',
      counts:(library&&library.counts)||{},
      macros,
    };
  }

  function search(idx,query,opts){
    const q=String(query||'').trim().toLowerCase();
    const channel=opts&&opts.channel;
    const category=opts&&opts.category;
    let rows=(idx&&idx.macros)||[];
    if(channel&&channel!=='All')rows=rows.filter(m=>m.channel===channel);
    if(category)rows=rows.filter(m=>m.category===category);
    if(!q)return rows.slice();
    const terms=q.split(/\s+/).filter(Boolean);
    const scored=[];
    for(const m of rows){
      const name=m.name.toLowerCase(),cat=m.category.toLowerCase(),text=m.text.toLowerCase();
      let score=0,matched=true;
      for(const term of terms){
        if(name.includes(term))score+=6;
        else if(cat.includes(term))score+=4;
        else if(text.includes(term))score+=1;
        else{matched=false;break;}
      }
      if(matched)scored.push([score,m]);
    }
    scored.sort((a,b)=>b[0]-a[0]||a[1].name.localeCompare(b[1].name));
    return scored.map(pair=>pair[1]);
  }

  function categories(idx){
    const seen=new Map();
    for(const m of ((idx&&idx.macros)||[]))if(m.category)seen.set(m.category,(seen.get(m.category)||0)+1);
    return [...seen.entries()].map(([path,count])=>({path,count})).sort((a,b)=>a.path.localeCompare(b.path));
  }

  function needsValue(macro){return (macro.flags||[]).some(f=>/^needs a value before use/i.test(f));}
  function flagLabel(flag){
    return String(flag||'')
      .replace(/^needs a value before use:\s*/i,'Needs a value: ')
      .replace(/^long for SMS\b/i,'Long for SMS')
      .replace(/^STILL QUOTES A PERCENTAGE FEE$/,'Check the fee wording');
  }
  function preview(macro,limit){
    const flat=String(macro.text||'').replace(/\s+/g,' ').trim();
    const max=limit||140;
    return flat.length>max?flat.slice(0,max-1)+'…':flat;
  }
  /* The copy payload is the approved wording, unchanged. */
  function copyPayload(macro){return String(macro&&macro.text||'');}

  function mount(win,doc){
    const host=doc&&doc.getElementById('macro-library-body');
    if(!host)return null;
    const state={idx:null,loaded:false,loading:false,channel:'All',category:'',query:''};
    const el=(tag,cls,text)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};

    function renderStatus(text){const s=doc.getElementById('macro-library-status');if(s)s.textContent=text||'';}
    function controlRow(){
      const wrap=el('div','macro-library-controls');
      const search=el('input');
      search.type='search';search.id='macro-library-search';
      search.placeholder='Search approved macros…';search.setAttribute('aria-label','Search approved macros');
      search.value=state.query;
      search.addEventListener('input',()=>{state.query=search.value;renderList();});
      const channel=el('select');
      channel.id='macro-library-channel';channel.setAttribute('aria-label','Filter by channel');
      for(const name of CHANNELS){const o=el('option',null,name);o.value=name;channel.appendChild(o);}
      channel.value=state.channel;
      channel.addEventListener('change',()=>{state.channel=channel.value;renderList();});
      const cat=el('select');
      cat.id='macro-library-category';cat.setAttribute('aria-label','Filter by category');
      const all=el('option',null,'All categories');all.value='';cat.appendChild(all);
      for(const c of categories(state.idx)){const o=el('option',null,c.path+' ('+c.count+')');o.value=c.path;cat.appendChild(o);}
      cat.value=state.category;
      cat.addEventListener('change',()=>{state.category=cat.value;renderList();});
      wrap.append(search,channel,cat);
      return wrap;
    }
    function renderList(){
      const list=doc.getElementById('macro-library-list');
      if(!list)return;
      const rows=search(state.idx,state.query,{channel:state.channel,category:state.category});
      list.replaceChildren();
      if(!rows.length){
        list.appendChild(el('p','macro-library-empty','No approved macro matches that.'));
        renderStatus('');
        return;
      }
      const shown=rows.slice(0,40);
      for(const macro of shown)list.appendChild(card(macro));
      renderStatus(rows.length>shown.length?
        'Showing '+shown.length+' of '+rows.length+' matches - narrow the search to see more.':
        rows.length+' match'+(rows.length===1?'':'es')+(state.idx.generated?' · library built '+state.idx.generated:''));
    }
    function card(macro){
      const wrap=el('div','macro-library-card');
      const head=el('div','macro-library-card-head');
      head.appendChild(el('span','macro-library-name',macro.name));
      head.appendChild(el('span','macro-library-meta',macro.channel+(macro.category?' · '+macro.category:'')));
      wrap.appendChild(head);
      for(const flag of macro.flags){
        const label=needsValue(macro)&&/^needs a value/i.test(flag)?flagLabel(flag):flagLabel(flag);
        const chip=el('span',/^needs a value/i.test(flag)?'macro-library-flag needs-value':'macro-library-flag',label);
        wrap.appendChild(chip);
      }
      if(macro.temporary){
        const chip=el('span','macro-library-flag temporary','Temporary'+(macro.expiresNote?' · '+macro.expiresNote:''));
        wrap.appendChild(chip);
      }
      wrap.appendChild(el('p','macro-library-preview',preview(macro)));
      const copy=el('button',null,'Copy');
      copy.type='button';
      copy.addEventListener('click',async()=>{
        const text=copyPayload(macro);
        try{
          await win.navigator.clipboard.writeText(text);
          copy.textContent='Copied';renderStatus('Copied "'+macro.name+'". Paste it where you need it - nothing was sent.');
          win.setTimeout(()=>{copy.textContent='Copy';},1600);
        }catch(error){
          renderStatus('Could not copy automatically. The wording is unchanged and can be selected manually.');
        }
      });
      wrap.appendChild(copy);
      return wrap;
    }
    function render(){
      host.replaceChildren();
      host.appendChild(controlRow());
      const list=el('div','macro-library-list');list.id='macro-library-list';list.setAttribute('role','list');
      host.appendChild(list);
      if(state.loading){host.appendChild(el('p','macro-library-empty','Loading approved macros…'));renderStatus('');return;}
      if(!state.idx||!state.idx.available){
        host.appendChild(el('p','macro-library-empty',state.idx&&state.idx.reason?state.idx.reason:'No macro library is available on this machine yet.'));
        renderStatus('');return;
      }
      renderList();
    }
    async function load(){
      if(state.loaded||state.loading)return;
      state.loading=true;render();
      try{
        const response=await win.fetch('/api/macro-library',{headers:{'Accept':'application/json'}});
        state.idx=index(await response.json());
      }catch(error){
        state.idx=index({available:false,reason:'The macro library could not be loaded.'});
      }
      state.loading=false;state.loaded=true;
      const panel=doc.getElementById('macro-library-panel');
      const generated=state.idx&&state.idx.generated;
      if(panel&&generated)panel.dataset.libraryGenerated=generated;
      render();
    }
    const panel=doc.getElementById('macro-library-panel');
    const opener=doc.getElementById('macro-library-open');
    if(panel&&opener){
      opener.addEventListener('click',async()=>{
        if(!panel.open)panel.showModal();
        await load();
        if(panel.open)doc.getElementById('macro-library-search')?.focus({preventScroll:true});
      });
      doc.getElementById('macro-library-close')?.addEventListener('click',()=>panel.close());
      // Escape belongs to this dialog, not to the unsent composer underneath.
      panel.addEventListener('keydown',event=>event.stopPropagation());
      panel.addEventListener('close',()=>opener.focus({preventScroll:true}));
    }
    return {load,render,state};
  }

  if(typeof document!=='undefined'){
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>mount(window,document));
    else mount(window,document);
  }

  return {CHANNELS,index,search,categories,needsValue,flagLabel,preview,copyPayload,mount};
});
