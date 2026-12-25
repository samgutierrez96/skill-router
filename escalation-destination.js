/* Destination review is local UI only. The owning workflow verifies routing,
   intake and authorization; opening this dialog never starts that workflow. */
(function(root) {
  'use strict';
  const storageKey='skill-router-escalation-channels-v1';
  const isChannel=value=>typeof value==='string' && /^#[a-z0-9][a-z0-9_-]{0,79}$/.test(value);
  // Personal shortcuts only. Never retain people, ticket numbers, or free text.
  const isShortcut=value=>isChannel(value) && /[a-z]/.test(value);
  function shortcuts() {
    try {
      const values=JSON.parse(root.localStorage.getItem(storageKey));
      return Array.isArray(values)?[...new Set(values.filter(isShortcut))]:[];
    } catch { return []; }
  }
  function remember(value) {
    const values=shortcuts();
    if(!isShortcut(value) || values.includes(value))return;
    try { root.localStorage.setItem(storageKey,JSON.stringify([value,...values])); }
    catch { /* Storage restrictions must never interrupt an escalation. */ }
  }
  function query({lead, destination = '', details = '', mode = 'draft'}) {
    destination = String(destination).trim();
    if (destination.length > 120 || /[\r\n<>]/.test(destination)) throw Error('Enter one channel, team or person.');
    if (!['draft','send_and_post'].includes(mode)) throw Error('Choose an escalation action.');
    return lead + (destination ? ` Escalate to ${destination}.` : ' Find the appropriate destination for this ticket.')
      + (details.trim() ? `\n\nAdditional operator details:\n${details.trim()}` : '')
      + (mode === 'draft' ? '\n\nDraft only; do not send or post.' : '\n\nSend and post it.');
  }
  function same(a,b) {
    return Boolean(a && b && ['ticket_id','context_version','view_version','composer','composer_key']
      .every(key=>a[key]===b[key]));
  }
  function create({document,load,current,start,lead,automaticReplies=()=>false}) {
    const dialog=document.createElement('dialog');
    dialog.id='escalation-destination'; dialog.className='escalation-destination';
    dialog.setAttribute('aria-labelledby','escalation-destination-title');
    dialog.setAttribute('aria-describedby','escalation-destination-description');
    dialog.innerHTML=`<form>
      <h2 id="escalation-destination-title">Where should this go?</h2>
      <p id="escalation-destination-description"></p>
      <label for="escalation-destination-choice">Destination</label>
      <select id="escalation-destination-choice">
        <option value="auto">Find from this ticket + current KB guidance</option>
        <option value="custom">Another channel, team or person…</option>
      </select>
      <div data-destination-custom hidden>
        <label for="escalation-destination-custom">Channel, team or person</label>
        <input id="escalation-destination-custom" type="text" maxlength="120" placeholder="#channel or full name" autocomplete="off">
        <section data-directory-options hidden></section>
        <div data-directory-status role="status"></div>
        <p class="destination-help">New #channels are saved in this browser when you prepare or send an escalation.</p>
      </div>
      <p class="destination-help" data-destination-help>Uses this ticket’s saved conversation. The escalation workflow verifies the route before acting.</p>
      <label for="escalation-destination-action">Action</label>
      <select id="escalation-destination-action">
        <option value="draft">Prepare draft only</option>
        <option value="send_and_post">Send escalation + post OpsHub note</option>
      </select>
      <p class="destination-help" data-destination-action-help></p>
      <p role="status" data-destination-status></p>
      <footer><button type="button" class="secondary" data-destination-cancel>Cancel</button>
        <button type="submit" data-destination-continue>Prepare escalation</button></footer>
    </form>`;
    document.body.append(dialog);
    const find=s=>dialog.querySelector(s), choice=find('#escalation-destination-choice'),
      custom=find('#escalation-destination-custom'), mode=find('#escalation-destination-action'),
      status=find('[data-destination-status]'), button=find('[data-destination-continue]');
    let retained=null, generation=0;
    const picker=root.TypingAssist && root.RequestMacros?.create({
      input:custom,panel:find('[data-directory-options]'),status:find('[data-directory-status]'),
      standalone:true,assist:root.TypingAssist,
      getContext:()=>({generation,enabled:dialog.open&&choice.value==='custom'&&same(retained,current())}),
      onEdit:()=>{}
    });
    function sync() {
      find('[data-destination-custom]').hidden=choice.value!=='custom';
      custom.required=choice.value==='custom';
      const draft=mode.value==='draft';
      button.textContent=draft?'Prepare escalation':'Send escalation + post note';
      find('[data-destination-action-help]').textContent=!automaticReplies()
        ? 'Automatic customer drafting needs the saved service update. You can still draft an email update afterward. Nothing is sent automatically.' : draft
        ? 'Nothing is sent or posted. Once the escalation is sent and confirmed, a customer reply will draft automatically.'
        : 'Runs only after the workflow’s routing and safety checks. Once sending is confirmed, the customer reply drafts automatically for review. It is never sent automatically.';
    }
    choice.addEventListener('change',()=>{sync();if(choice.value==='custom')custom.focus();});
    mode.addEventListener('change',sync);
    find('[data-destination-cancel]').addEventListener('click',()=>dialog.close());
    dialog.addEventListener('close',()=>{retained=null;generation++;picker?.close();});
    find('form').addEventListener('submit',event=>{
      event.preventDefault();
      if(!retained || !same(retained,current())) {
        status.textContent='This ticket or its draft changed. Cancel and reopen Escalate. Nothing was started.';button.disabled=true;return;
      }
      const destination=choice.value==='auto'?'':choice.value==='custom'?custom.value.trim():choice.value;
      if(choice.value==='custom'&&!destination){custom.focus();return;}
      try {
        const snapshot=retained, selectedMode=mode.value;
        const text=query({lead,destination,mode:selectedMode,details:snapshot.composer});
        button.disabled=true; dialog.close();
        const channel=destination.toLowerCase();
        const saveChannel=choice.value==='custom' && isShortcut(channel)
          && !Array.from(choice.options).some(option=>option.value===channel);
        start({query:text,mode:selectedMode,binding:snapshot,
          onEscalationAccepted:saveChannel?()=>remember(channel):null});
      } catch(error) {status.textContent=error.message;button.disabled=false;}
    });
    async function open(initialMode='draft') {
      const snapshot=current();if(!snapshot)return;
      retained={...snapshot};const version=++generation;
      choice.replaceChildren(...['Find from this ticket + current KB guidance','Another channel, team or person…'].map((text,i)=>{
        const option=document.createElement('option');option.value=i?'custom':'auto';option.textContent=text;return option;
      }));
      custom.value='';choice.value='auto';mode.value=initialMode==='send_and_post'?'send_and_post':'draft';
      status.textContent='Loading saved destination choices…';button.disabled=false;
      find('#escalation-destination-description').textContent=`Ticket #${snapshot.ticket_id} stays attached. Choose a destination or let the workflow research it.`;
      sync();dialog.showModal();choice.focus();
      try {
        const data=await load();
        if(version!==generation || !dialog.open)return;
        if(data.source_verified!==true || !Array.isArray(data.destinations)
            || !data.destinations.every(isChannel))throw Error('Unverified directory');
        root.TypingAssist?.setDirectory(data);
        const directory=new Set(data.destinations);
        const personal=shortcuts().filter(value=>!directory.has(value));
        function addGroup(label,values) {
          if(!values.length)return;
          const group=document.createElement('optgroup');group.label=label;
          for(const value of values) {
            const option=document.createElement('option');option.value=value;option.textContent=value;group.append(option);
          }
          choice.insertBefore(group,choice.lastElementChild);
        }
        addGroup('Saved in this browser',personal);
        addGroup('Escalation directory',[...directory]);
        status.textContent='Saved channels are choices, not case-specific recommendations. The workflow checks current routing and intake.';
      } catch {
        if(version===generation && dialog.open)status.textContent='Saved channel choices are unavailable. Use KB-guided routing or enter the destination; the workflow still verifies it.';
      }
    }
    return {open};
  }
  // This is an edit to one unsent draft, never a new ticket escalation.
  async function changeChannel({document,channelId,load,current,verify,start}) {
    if (!current() || document.getElementById('change-draft-channel')) return;
    const dialog=document.createElement('dialog');
    dialog.id='change-draft-channel';
    dialog.className='escalation-destination';
    dialog.setAttribute('aria-labelledby','change-draft-title');
    dialog.innerHTML=`<form>
      <h2 id="change-draft-title">Change Slack channel</h2>
      <p>Keep this case, recipient and message. The escalation will check for a matching thread in the new channel. Nothing will be sent or posted.</p>
      <label for="replacement-channel">New channel</label>
      <select id="replacement-channel" required><option value="">Choose a channel…</option></select>
      <label><input type="checkbox" required> I cleared the old draft in Slack without sending it.</label>
      <p role="status">Checking channel choices…</p>
      <footer><button type="button" class="secondary">Cancel</button>
      <button type="submit" disabled>Create unsent draft</button></footer>
    </form>`;
    const form=dialog.querySelector('form'), select=form.querySelector('select'),
      cleared=form.querySelector('input'), submit=form.querySelector('[type=submit]'),
      status=form.querySelector('[role=status]'), choices=new Set();
    let checking=false;
    const sync=()=>{submit.disabled=checking || !cleared.checked || !choices.has(select.value);};
    form.onchange=sync;
    dialog.onclose=()=>dialog.remove();
    form.querySelector('[type=button]').onclick=()=>dialog.close();
    form.onsubmit=async event=>{
      event.preventDefault();
      if (!dialog.open || checking || !cleared.checked || !choices.has(select.value)) return;
      const channel=select.value;
      checking=true;sync();
      status.textContent='Checking this saved draft…';
      try {
        if (!current() || !await verify() || !dialog.open || !current()
            || !cleared.checked || select.value!==channel) throw Error();
      } catch {
        status.textContent='Could not confirm the latest draft. Cancel and review the escalation and any unsaved edits. Nothing was started.';
        return;
      }
      dialog.close();
      return start('Revise this Slack draft. I cleared the old draft without sending it. '
        +'Create one unsent replacement in '+channel+'. Keep the same case, recipient and message. '
        +'Verify the destination and thread first. Draft only. Do not send or post.');
    };
    document.body.append(dialog);dialog.showModal();
    try {
      const directory=await load();
      if(!dialog.open || !current()) return dialog.close();
      if(directory.source_verified!==true || !directory.source_revision) throw Error();
      const labels=directory.channel_labels || {};
      for(const [id,name] of Object.entries(labels)) {
        if(!/^[CG][A-Z0-9]+$/.test(id) || name===labels[channelId] || !isChannel(name)
            || !directory.destinations?.includes(name) || directory.ticket_forms?.[name] || choices.has(name)) continue;
        choices.add(name);
        const option=document.createElement('option');
        option.value=option.textContent=name;select.append(option);
      }
      if(!choices.size) throw Error();
      status.textContent='';select.focus();
    } catch { status.textContent='No verified channel choices available. Nothing was started.'; }
  }
  const api={query,same,create,changeChannel};root.EscalationDestination=api;
  if(typeof module!=='undefined')module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
