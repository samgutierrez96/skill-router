/* Display-only history and source excerpts. No fetch, model calls or writes. */
(function (root) {
  function stamp(value) {
    const date = new Date(typeof value === 'number' ? value * 1000 : value);
    return Number.isFinite(date.getTime()) ? date.toLocaleString([], {month:'short', day:'numeric', hour:'numeric', minute:'2-digit', timeZoneName:'short'}) : 'Time unavailable';
  }
  function sourceURL(value) {
    if (typeof value !== 'string') return '';
    return /^https:\/\/opendoor\.zendesk\.com\/agent\/tickets\/\d{5,15}$/.test(value)
      || /^https:\/\/opshub\.apps\.opendoor\.com\/(?:customers|property)\/[a-zA-Z0-9-]+(?:\/flip\/[a-zA-Z0-9-]+)?$/.test(value) ? value : '';
  }
  function links(text) {
    return [...new Set((String(text || '').match(/https:\/\/opendoor\.zendesk\.com\/agent\/tickets\/\d{5,15}/g) || []).filter(sourceURL))];
  }
  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text != null) element.textContent = text;
    if (className) element.className = className;
    return element;
  }
  function sourceLink(url, label) {
    const link = node('a', label); link.href = url; link.target = '_blank'; link.rel = 'noopener noreferrer'; return link;
  }
  // Router highlights Expired consistently, including OpsHub's gray acquisition state.
  const EXPIRED_COLOR = 'red';
  // Presentation-only vocabulary verified from PropertiesPage-IfXZPR4u.js.
  // No customer cases or status inference: keys select an exact source/type.
  const PROPERTY_STAGE_PROFILES = Object.freeze(Object.fromEntries([
    ["Direct Offer", [
      ["PRELIM_OFFER_SENT","Prelim Offer Sent","sky",false],
      ["FINAL_OFFER_SENT","Final Offer Sent","amber",false],
      ["ENTERED_CONTRACT","Entered Contract","blue",false],
      ["LATE_CHECKOUT","Late Checkout","amber",false],
      ["CLOSED","Closed","emerald",false],
      ["EXPIRED","Expired",EXPIRED_COLOR,false],
      ["CUSTOMER_WITHDRAWN","Customer Withdrawn","red",false],
      ["OPENDOOR_WITHDRAWN","Opendoor Withdrawn","red",false],
      ["CREATED","Created","sky",true],
      ["RELEASED_CONTINGENCIES","Released Contingencies","emerald",true],
      ["WITHDRAWN","Withdrawn","red",true],
      ["FINAL_OFFER_VIEWED","Final Offer Viewed","amber",true],
    ]],
    ["Inventory", [
      ["ACQUIRING","Acquiring","amber",false],
      ["NOT_ACQUIRED","Not Acquired","red",false],
      ["RESERVED","Reserved","amber",false],
      ["PREP_FOR_RESALE","Prep for Resale","amber",false],
      ["SELLABLE","Sellable","orange",false],
      ["ON_THE_MARKET","On the Market","orange",false],
      ["SELLING","Selling","amber",false],
      ["SOLD","Sold","emerald",false],
    ]],
    ["Resale Buyer Offer", [
      ["ACTIVE","Active","amber",false],
      ["IN_NEGOTIATION","In Negotiation","amber",false],
      ["AWAITING_SIGNATURE","Awaiting Signature","amber",false],
      ["ATTORNEY_REVIEW","Attorney Review","amber",false],
      ["IN_CONTRACT","In Contract","emerald",false],
      ["REJECTED","Rejected","red",false],
      ["BUYER_WALKED","Buyer Walked","red",false],
      ["CONTINGENCIES_RELEASED","Contingencies Released","emerald",false],
      ["CONTRACT_FELLTHROUGH","Contract Fell Through","red",false],
      ["CLOSED","Closed","emerald",false],
      ["CANCELED","Canceled","red",false],
      ["COUNTERED","Countered","amber",false],
      ["BACKUP","Backup","amber",false],
    ]],
    ["Inventory Listing", [
      ["DRAFT","Draft","sky",false],
      ["ACTIVE","Active","amber",false],
      ["ATTORNEY_REVIEW","Attorney Review","amber",false],
      ["IN_CONTRACT","In Contract","emerald",false],
      ["CONTINGENCY_RELEASED","Contingency Released","emerald",false],
      ["SOLD","Sold","emerald",false],
      ["CANCELED","Canceled","red",false],
      ["UPCOMING","Upcoming","sky",false],
    ]],
    ["External Listing", [
      ["ACTIVE","Active","amber",false],
      ["ATTORNEY_REVIEW","Attorney Review","amber",false],
      ["IN_CONTRACT","In Contract","emerald",false],
      ["SOLD","Sold","emerald",false],
      ["INACTIVE","Inactive","gray",false],
      ["CONTINGENCY_RELEASED","Contingency Released","emerald",false],
      ["CANCELED","Canceled","red",false],
    ]],
    ["Assessment", [
      ["SCHEDULED","Scheduled","amber",false],
      ["COMPLETED","Completed","emerald",false],
      ["CANCELED","Canceled","red",false],
      ["ARTIFACTS_UPLOADED","Artifacts Uploaded","emerald",false],
    ]],
    ["Digital Checkout", [
      ["DRAFT","Draft","sky",false],
      ["SUBMITTED","Submitted","amber",false],
      ["APPROVED","Approved","emerald",false],
      ["CANCELED","Canceled","red",false],
    ]],
    ["Home Access Monitoring", [
      ["REQUESTED","Requested","amber",false],
      ["MONITORING_AVAILABLE","Monitoring Available","amber",false],
      ["ACCESS_AVAILABLE","Access Available","amber",false],
      ["ACCESS_MONITORING_AVAILABLE","Access & Monitoring Available","emerald",false],
      ["COMPLETED","Completed","emerald",false],
    ]],
  ].map(([label, rows]) => [label.toUpperCase().replace(/ /g, "_"), Object.freeze({
    label, states: Object.freeze(rows.map(([code, name, color, legacy]) => Object.freeze({code, label:name, color, legacy})))
  })])));
  const ACQUISITION_HEADER_STATES = Object.freeze([
    ["SENT","Sent","sky"],
    ["EXPIRED","Expired",EXPIRED_COLOR],
    ["WITHDRAWN","Withdrawn","gray"],
    ["IN_CONTRACT","In Contract","emerald"],
    ["CONTINGENCY_RELEASED","Contingency Released","emerald"],
    ["CLOSED","Closed","emerald"],
    ["ACCEPTED","Accepted","amber"],
    ["IN_NEGOTIATION","In Negotiation","amber"],
    ["AWAITING_SIGNATURE","Awaiting Signature","amber"],
    ["COUNTERED","Countered","amber"],
    ["ESTIMATED","Estimated","violet"],
    ["FINALIZING","Finalizing","amber"],
    ["FINAL","Final","emerald"],
    ["FINAL_OFFER_UNRELEASED","Final Offer Unreleased","gray"],
  ].map(([code, label, color]) => Object.freeze({code, label, color})));
  // These broad flip-header labels are NOT Direct Offer engagement states or
  // acquisition offer progress. Full enum (including deprecated states) verified
  // against OpsHub flipStatusDisplay.ts at 7990932d7ba72c459a46b8cbc424823f87477c15,
  // re-checked December 8, 2026: its label and color maps are side-independent,
  // so a Resale-side flip label uses the same source palette as Acquisition.
  const FLIP_HEADER_STATES = Object.freeze([
    ['OFFER_REQUESTED', 'Offer Requested', 'gray'],
    ['OFFERED', 'Offered', 'sky'],
    ['ACQ_ACCEPTED', 'Acq Accepted', 'sky'],
    ['IN_CONTRACT', 'In Contract', 'blue'],
    ['CONTINGENCIES_RELEASED', 'Contingencies Released', 'blue'],
    ['EARLY_ACCESS', 'Early Access', 'violet'],
    ['LATE_CHECKOUT', 'Late Checkout', 'violet'],
    ['PRE_RENOVATION', 'Pre-Renovation', 'amber'],
    ['IN_RENOVATION', 'In Renovation', 'amber'],
    ['PRE_LISTING', 'Pre-Listing', 'orange'],
    ['LISTED', 'Listed', 'orange'],
    ['RESALE_IN_CONTRACT', 'Resale In Contract', 'teal'],
    ['RESALE_CONTINGENCIES_RELEASED', 'Resale CR', 'teal'],
    ['SOLD', 'Sold', 'emerald'],
    ['RESALE_SOLD_BROKERAGE', 'Sold (Brokerage)', 'emerald'],
    ['EXPIRED', 'Expired', EXPIRED_COLOR],
    ['WITHDRAWN', 'Withdrawn', 'red'],
    ['DENIED', 'Denied', 'red'],
    ['UNQUALIFIED', 'Unqualified', 'gray'],
    ['UNDEFINED', 'Undefined', 'gray'],
    // Deprecated states the source keeps for backward compatibility.
    ['ACQ_ACCEPTED_LWOD', 'Acq Accepted (LWOD)', 'sky'],
    ['REFERRED_TO_MARKETPLACE', 'Referred to Marketplace', 'gray'],
    ['THIRD_PARTY_RESALE_IN_CONTRACT', '3P Resale In Contract', 'teal'],
    ['THIRD_PARTY_RESALE_CONTINGENCIES_RELEASED', '3P Resale CR', 'teal'],
    ['THIRD_PARTY_SOLD', '3P Sold', 'emerald'],
    ['THIRD_PARTY_SOLD_BACKED_OFFER', '3P Sold (Backed)', 'emerald'],
  ].map(([code, label, color]) => Object.freeze({code, label, color})));
  const paletteKey = value => typeof value === 'string' ? value.trim().toUpperCase().replace(/[\s_-]+/g, '_') : '';
  function propertyRecordURL(value) {
    return typeof value === 'string' && /^https:\/\/opshub\.apps\.opendoor\.com\/property\/[a-zA-Z0-9-]+(?:\/flip\/[a-zA-Z0-9-]+(?:\/(?:acquisition|resale|reno|hold|seller-listings))?)?$/.test(value);
  }
  function recordContext(text, previousTexts = [], fieldsOnly = false) {
    // Only this assistant draft or explicitly bound display-fields envelope:
    // never borrow another request's identity, parse reply content or infer stage.
    const fences = [...String(text || '').matchAll(/^```[^\r\n]*\r?\n([\s\S]*?)\r?\n```[ \t]*(?=\r?\n|$)/gm)];
    const context = fieldsOnly ? String(text || '') : fences.length >= 2
      ? fences[1][1] + '\n' + String(text).slice(fences[1].index + fences[1][0].length) : '';
    const records = [], facts = {}, labeled = new Set();
    for (const raw of context.split(/\r?\n/)) {
      const line = raw.replace(/^\s*[-*]\s+/, '').replace(/\*\*/g, '').trim();
      const field = line.match(/^(?:OpsHub\s+)?(Customer|Property):\s*(.+)$/i);
      if (field) {
        const kind = field[1].toLowerCase(), value = field[2];
        labeled.add(kind);
        const markdown = value.match(/^\[([^\]\r\n]+)\]\(([^\s)]+)\)$/);
        const plain = value.match(/^(.+?)\s+[—–-]\s+(https?:\/\/\S+)$/);
        const match = markdown || plain;
        // A missing/unsafe link is not a missing name or street address.
        // Keep supplied labels as inert text; never resolve identities here.
        const label = (match ? match[1] : value)
          .replace(/\s+per saved draft\s*;\s*record link unverified\.?$/i, '').trim();
        if (!label || /^(?:unknown|unverified|unavailable|not (?:provided|found|verified)|n\/a)[.!]?$/i.test(label)
            || !match && /https?:\/\/|javascript:|data:/i.test(label)) continue;
        const url = match?.[2] || '', route = kind === 'customer' ? 'customers' : 'property';
        const safeURL = (route === 'customers' ? /^https:\/\/opshub\.apps\.opendoor\.com\/customers\/[a-zA-Z0-9-]+$/.test(url) : propertyRecordURL(url)) ? url : '';
        const duplicate = records.find(row => row.kind === kind && row.label === label);
        if (duplicate && !duplicate.url && safeURL) duplicate.url = safeURL;
        else if (!duplicate && !(safeURL && records.some(row => row.url === safeURL))) records.push({kind, label, url:safeURL});
      }
      const fact = line.match(/^(Contact role|Caller role|Caller type|Customer role|Transaction side|Current stage|Stage checked|Stage evidence|Stage tag|Stage tag scope|Stage PE type):\s*(.{1,600})$/i);
      if (fact) {
        const key = fact[1].toLowerCase();
        if (/^(?:contact role|caller role|caller type|customer role)$/.test(key)
            && facts[key] && paletteKey(facts[key]) !== paletteKey(fact[2])) facts['contact role conflict'] = 'true';
        if (['stage tag scope','stage pe type'].includes(key) && facts[key] && paletteKey(facts[key]) !== paletteKey(fact[2])) facts['stage palette conflict'] = 'true';
        facts[key] = fact[2];
      }
    }
    // Older saved drafts predate labeled context. Extract only exact text from
    // their internal note, never the reply, inbound messages or another chat.
    // This is a retained display label, not verified identity or a guessed URL.
    const note = fieldsOnly ? '' : fences[1]?.[1] || '';
    // Pre-role-field drafts can still explicitly identify their requester in
    // the internal note: an opening caller subject or a directly named role
    // qualification, never a bare mention of another participant's role.
    if (!['contact role','caller role','caller type','customer role'].some(key => facts[key] !== undefined)) {
      const role = "(?:(?:seller|buyer)['’]?s?\\s+agent|listing agent|real estate agent|realtor|seller|buyer|agent|vendor)";
      const action = '(?:called|contacted|asked|asks|reported|reports|requested|requests|shared|sent|provided|submitted|wrote|inquired)\\b';
      const opening = note.trim().replace(/\*\*/g, '');
      let match = opening.match(new RegExp('^(?:The\\s+)?('+role+')\\s+'+action, 'i'));
      const customers = records.filter(row => row.kind === 'customer');
      if (!match && customers.length === 1) {
        const name = customers[0].label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        // The role can introduce the retained requester's name, not just the
        // verb: "Agent Alex Example reports ...". Require that exact name so
        // an opening reference to a different participant cannot label caller.
        match = opening.match(new RegExp('^(?:The\\s+)?('+role+')\\s+'+name+'\\s+'+action, 'i'))
          || opening.match(new RegExp('^'+name+'\\s*(?:\\(\\s*('+role+')\\s*\\)|,\\s*(?:the\\s+)?('+role+'),)\\s+'+action, 'i'));
        if (!match) {
          // Role evidence need not lead the note. A named caller's agent
          // authorization/verification is about that caller's role, not proof
          // of permission. Never treat "Alex's agent" alone as Alex's role.
          // Only this draft's note/evidence participates, not old revisions,
          // reply wording, a property process or another linked participant.
          const first = customers[0].label.trim().split(/\s+/)[0];
          const names = first.length >= 2 && first !== customers[0].label
            ? '(?:'+name+'|'+first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')+')' : name;
          const evidence = opening+'\n'+(facts['stage evidence'] || '');
          const associated = [...evidence.matchAll(new RegExp('(?:^|[^\\p{L}\\p{N}_])'+names+"['’]s\\s+("+role+')\\s+(?:authorization|verification|status)\\b', 'giu'))];
          const roles = [...new Set(associated.map(row => /agent$|^realtor$/i.test(row[1]) ? 'Agent' : row[1].toLowerCase()))];
          if (roles.length === 1) match = [null,roles[0]];
          else if (roles.length > 1) facts['contact role conflict'] = 'true';
        }
      }
      if (match) facts['caller role'] = match[1] || match[2];
    }
    if (!labeled.has('customer')) {
      const person = note.trim().match(/^([\p{L}][\p{L}.'’-]*(?:[ \t]+[\p{L}][\p{L}.'’-]*){0,4})[ \t]+(?:reported|reports|called|asked|asks|requested|requests|shared|sent|provided|states|says)\b/u);
      if (person && !/^(?:(?:the|a|an)\s+)?(?:customer|seller|buyer|agent|requester|caller|support|opendoor)$/i.test(person[1])) {
        records.push({kind:'customer',label:person[1],url:''});
      }
    }
    if (!labeled.has('property')) {
      const addresses = note.matchAll(/\b\d{1,7}[ \t]+[\p{L}\d.'’#-]+(?:[ \t]+[\p{L}\d.'’#-]+){0,7}[ \t]+(?:St(?:reet)?|Dr(?:ive)?|Ave(?:nue)?|R(?:oa)?d|L(?:a)?n(?:e)?|C(?:our)?t|Cir(?:cle)?|Blvd|Boulevard|Way|Pl(?:ace)?|Pkwy|Parkway|Ter(?:race)?|Tr(?:ai)?l|Loop|Cv|Cove|Pass|Sq(?:uare)?|Hwy|Highway)\.?(?:[ \t]+(?:Apt|Unit|#)\s*[\w-]+)?\s*,[ \t]*[\p{L}][\p{L} .’'-]{0,70},[ \t]*[A-Z]{2}[ \t]+\d{5}(?:-\d{4})?\b/giu);
      for (const address of addresses) if (!records.some(row=>row.kind==='property'&&row.label===address[0])) {
        records.push({kind:'property',label:address[0],url:''});
      }
    }
    // A wording revision may retain a previously supplied link, but only when
    // both exact case labels agree. The caller supplies same-inbound history;
    // never reuse a stage/check timestamp or resolve ambiguous link histories.
    const current = kind => records.filter(row=>row.kind===kind);
    if (current('customer').length===1 && current('property').length===1) {
      const key = value => value.trim().replace(/\s+/g,' ').toLocaleLowerCase();
      const prior = previousTexts.slice(-6).map(value=>recordContext(value));
      const matching = prior.filter(value=>['customer','property'].every(kind=>{
        const rows=value.records.filter(row=>row.kind===kind);
        return rows.length===1 && key(rows[0].label)===key(current(kind)[0].label);
      }));
      for (const row of records.filter(row=>!row.url)) {
        const urls=new Set(matching.flatMap(value=>value.records.filter(old=>old.kind===row.kind&&old.url).map(old=>old.url)));
        if (urls.size!==1) continue;
        const [url]=urls;
        // Same person and address can span two different transactions.
        // Don't reuse a prior tab link across a change in process side.
        const tab = url.match(/\/flip\/[^/]+\/(acquisition|resale)$/)?.[1];
        if (row.kind==='property' && tab && /\b(?:Acquisition|Resale)\b/i.test(facts['transaction side'] || '')
            && !transactionSide(facts).toLowerCase().endsWith(tab)) continue;
        row.url=url;
      }
    }
    return {records, facts};
  }
  function transactionSide(facts) {
    return (facts['transaction side'] || '').replace(/[,;]?\s*(?:confirmed|supplied) by operator\.?$/i, '').trim();
  }
  function acquisitionSide(facts) {
    return /^(?:Seller\s*\/\s*)?Acquisition$/i.test(transactionSide(facts));
  }
  // Only saved Acquisition drafts used this offer-only fallback. Preserve
  // other processes' own labels and evidence without reinterpreting them.
  function limitedStageSource(facts) {
    return acquisitionSide(facts)
      && /\([^()]*\b(?:offer|engagement|overview|history|search result)\s+only\s*\)\s*\.?$/i.test(facts['current stage'] || '');
  }
  function hasStageCheck(facts) {
    const stage = facts['current stage'], checked = facts['stage checked'];
    return typeof stage === 'string' && typeof checked === 'string' && Boolean(stage.trim() && checked.trim())
      && !limitedStageSource(facts) && !facts['stage palette conflict']
      && !/not (?:re)?checked|unverified|unknown|previously|unavailable|not provided|not verified|conflict|historical|stale/i.test(stage + ' ' + checked);
  }
  function checkedStageProperty({records = [], facts = {}} = {}) {
    if (!hasStageCheck(facts)) return null;
    const properties = records.filter(row => row.kind === 'property');
    return properties.length === 1 && propertyRecordURL(properties[0].url) ? properties[0] : null;
  }
  function stageTagStyle({records = [], facts = {}} = {}) {
    // Presentation only: arbitrary observed colors are never inferred from
    // wording, caller role or another saved revision. A supplied tag must
    // match this exact property's stage and original check time.
    const stage = facts['current stage'], checked = facts['stage checked'];
    const property = checkedStageProperty({records, facts});
    if (!property) return null;
    if (typeof facts['stage tag'] !== 'string' || facts['stage tag'].length > 600) return null;
    let tag;
    try { tag = JSON.parse(facts['stage tag']); } catch { return null; }
    if (!tag || Array.isArray(tag) || typeof tag !== 'object'
        || Object.keys(tag).some(key => !['label','property_url','checked_at','background','foreground','border'].includes(key))) return null;
    if (tag.property_url !== property.url
        || tag.label !== stage || tag.checked_at !== checked) return null;
    const hex = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
    if (!hex(tag.background) || !hex(tag.foreground) || tag.border !== undefined && !hex(tag.border)) return null;
    const luminance = color => {
      const rgb = [1,3,5].map(index => parseInt(color.slice(index,index + 2),16) / 255)
        .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
      return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
    };
    const fg = luminance(tag.foreground), bg = luminance(tag.background);
    if ((Math.max(fg,bg) + .05) / (Math.min(fg,bg) + .05) < 4.5) return null;
    return {background:tag.background, foreground:tag.foreground, ...(tag.border ? {border:tag.border} : {})};
  }
  function stageTagDescriptor({records = [], facts = {}} = {}) {
    const property = checkedStageProperty({records, facts});
    if (!property || facts['stage tag'] !== undefined) return null;
    const stage = facts['current stage'];
    if (['stage tag scope','stage pe type'].some(key => facts[key] !== undefined && (typeof facts[key] !== 'string' || !facts[key].trim()))) return null;
    let scope = paletteKey(facts['stage tag scope']);
    let peType = paletteKey(facts['stage pe type']);
    if (peType === 'ASSESSSMENT') peType = 'ASSESSMENT'; // OpsHub filter enum spelling.
    const acquisition = acquisitionSide(facts)
      && !/\/resale$/.test(property.url);
    const flipState = FLIP_HEADER_STATES.find(state => paletteKey(state.code) === paletteKey(stage));
    // Earlier drafts mislabeled these two *property header* values as Direct
    // Offer domain states. Recover only the source-evidenced exact combinations,
    // without rewriting saved facts, guessing offer progress or recoloring an
    // actual Resale Buyer Offer's identically named emerald status.
    const evidence = facts['stage evidence'] || '';
    const recordedFlipHeader = acquisition && flipState
      && /\bproperty(?:\s+page)?\s+header\b/i.test(evidence)
      && !/\b(?:not|no|unverified|unknown|unavailable|previous|historical|stale|conflict)\b/i.test(evidence)
      && (flipState.code === 'OFFERED' ? /\bOffered\b/i : /\bContingencies(?:[ _]+)Released\b/i).test(evidence);
    if (recordedFlipHeader && (!scope && !peType || scope === 'PROPERTIES' && peType === 'DIRECT_OFFER')) scope = 'FLIP';
    if (!scope) {
      if (peType) scope = 'PROPERTIES';
      else if (/\/acquisition$/.test(property.url)) scope = 'ACQUISITION_HEADER';
      else if (acquisition && /^(?:Expired|(?:Sent[\s·,/—-]+)?(?:Estimated|Finalizing|Final|Accepted))$/i.test(stage.trim())) scope = 'ACQUISITION_HEADER';
    }
    // OpsHub's Temp Off Market flag is a separate pill, not a listing state.
    // Saved drafts carry the listing profile; refreshes use the Resale header.
    const listingSource = scope === 'PROPERTIES' && ['INVENTORY_LISTING','EXTERNAL_LISTING'].includes(peType);
    const resaleHeader = !peType && (['RESALE_HEADER','FLIP'].includes(scope)
      || !scope && /\/resale$/.test(property.url));
    if ((listingSource || resaleHeader) && /^(?:Buyer\s*\/\s*)?Resale$/i.test(transactionSide(facts))
        && !/\/acquisition$/.test(property.url)
        && ['TEMP_OFF_MARKET','TEMPORARILY_OFF_MARKET'].includes(paletteKey(stage))) {
      return {key:'temp-off-market',code:'TEMPORARILY_OFF_MARKET',label:'Temp Off Market',
        color:'red',scope:'resale-header',profile:'RESALE_HEADER'};
    }
    const find = (states, label) => states.find(state => paletteKey(state.code) === paletteKey(label)
      || paletteKey(state.label) === paletteKey(label)
      || state.legacy && paletteKey(state.label + ' (legacy)') === paletteKey(label));
    if (scope === 'FLIP') {
      // The verified flip palette is side-independent (Resale In Contract is
      // teal for any transaction side). Only a conflicting PE type fails closed;
      // the legacy DIRECT_OFFER mislabel recovery above stays acquisition-bound.
      if (peType && !(peType === 'DIRECT_OFFER' && recordedFlipHeader)) return null;
      const state = find(FLIP_HEADER_STATES, stage);
      return state ? {...state, key:state.code.toLowerCase().replace(/_/g,'-'), scope:'flip', profile:'FLIP'} : null;
    }
    if (scope === 'PROPERTIES') {
      const profile = Object.hasOwn(PROPERTY_STAGE_PROFILES, peType) && PROPERTY_STAGE_PROFILES[peType];
      const state = profile && find(profile.states, stage);
      return state ? {...state, key:state.code.toLowerCase().replace(/_/g,'-'), scope:'properties', profile:peType, process:profile.label} : null;
    }
    if (scope !== 'ACQUISITION_HEADER' || peType && peType !== 'DIRECT_OFFER'
        || /\/resale$/.test(property.url) || /\bResale\b/i.test(facts['transaction side'] || '')) return null;
    const combined = stage.trim().match(/^(Sent|Expired|Final Offer Unreleased)(?:\s*[·,/—-]\s*|\s+)(Estimated|Finalizing|Final)$/i);
    const state = find(ACQUISITION_HEADER_STATES, combined ? combined[2] : stage);
    if (!state) return null;
    const transport = combined && find(ACQUISITION_HEADER_STATES, combined[1]);
    return {...state, key:state.code.toLowerCase().replace(/_/g,'-'), scope:'acquisition-header', profile:'ACQUISITION_HEADER',
      ...(transport ? {transport, displayLabel:combined[2]} : {})};
  }
  function stageTagTone(context) {
    return stageTagDescriptor(context)?.key || '';
  }
  function recordContactLabel({records = [], facts = {}} = {}) {
    // Use only the role explicitly retained with this draft. Acquisition/Resale,
    // property engagements, stage labels, reply prose and prior revisions are not roles.
    if (records.filter(row => row.kind === 'customer').length !== 1 || facts['contact role conflict']) return 'Contact';
    const explicit = ['contact role','caller role','caller type','customer role'].filter(key => facts[key] !== undefined);
    const values = explicit.length ? explicit.map(key => facts[key]) : [facts['transaction side']];
    const roles = values.map(value => {
      if (typeof value !== 'string') return '';
      const role = value.trim().replace(/[,;]?\s*(?:(?:confirmed|supplied) by operator|per (?:supplied|saved) context)\.?$/i, '')
        .trim().match(/^(Seller|Buyer|Agent|Vendor|Realtor|(?:(?:Seller|Buyer)['’]?s?|Listing|Real estate)\s+agent)(?:(?:\s*\/\s*|\s+)(?:Acquisition|Resale))?\.?$/i)?.[1];
      return !role ? '' : /agent$|^realtor$/i.test(role) ? 'Agent' : role[0].toUpperCase() + role.slice(1).toLowerCase();
    });
    return roles.length && roles.every(role => role && role === roles[0]) ? roles[0] : 'Contact';
  }
  function recordCopyButton(text, field) {
    const button = node('button', null, 'ticket-record-copy');
    button.type = 'button';
    function show(state, title) {
      button.dataset.state = state;
      button.title = title;
      button.setAttribute('aria-label', title);
    }
    const reset = () => show('idle', 'Copy ' + field);
    reset();
    let timer;
    button.onclick = async () => {
      try {
        await navigator.clipboard.writeText(text);
        show('copied', 'Copied');
      } catch {
        show('failed', 'Copy failed. Select and copy the text manually.');
      }
      clearTimeout(timer);
      timer = setTimeout(reset, 1600);
    };
    return button;
  }
  // Separate the live display from the saved context and any parallel link
  // enrichment. Neither a repaint nor copying the draft commits a new check.
  const stageViews = new WeakMap();
  function showPropertyStage(section, result) {
    if (!section?.dataset.recordContext || section.dataset.recordContextPreview) return;
    const context = JSON.parse(section.dataset.recordContext);
    // Keep the last successful live check during a retry instead of flashing
    // the old draft's stage. A failed check never advances its timestamp.
    const previous=stageViews.get(section)?.observation;
    stageViews.set(section, previous && !result.observation ? {...result,observation:previous} : result);
    paintRecordContext(section, context);
  }
  function paintRecordContext(section, {records, facts}) {
    const live = stageViews.get(section);
    const contactLabel=recordContactLabel({records,facts});
    const observed = live?.observation;
    const properties = records.filter(row=>row.kind==='property');
    const property = properties[0];
    const base = url=>url.split('/flip/')[0];
    const matched = observed && properties.length===1 && property.label===observed.property_label
      && propertyRecordURL(observed.url) && (!property.url || base(property.url)===base(observed.url))
      && typeof observed.stage==='string' && observed.stage && Number.isFinite(observed.checked_at);
    if (matched) {
      records = records.map(row=>row===property ? {...row,url:observed.url} : row);
      // Old colors, evidence, namespace and check time belong to the old label.
      facts = Object.fromEntries(Object.entries(facts).filter(([key])=>!key.startsWith('stage ')));
      Object.assign(facts, {'transaction side':observed.side, 'current stage':observed.stage,
        'stage tag scope':observed.scope, 'stage checked':new Date(observed.checked_at*1000)
          .toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})});
      if (observed.pe_type) facts['stage pe type']=observed.pe_type;
    }
    section.replaceChildren();
    // The banner always renders, even with no retained records or facts, so an
    // unretained draft ("Link not provided") is visibly distinct from a draft
    // whose lookup was skipped ("Link not checked") or failed verification.
    const header = node('div', null, 'ticket-record-heading');
    header.append(node('span', 'OpsHub', 'ticket-record-brand'));
    const status = node('div', null, 'ticket-record-stage');
    // Role and property stage are separate facts. Quiet the operator/process
    // attribution, not freshness qualifiers or real verification blockers.
    const side = transactionSide(facts);
    const limited = limitedStageSource(facts);
    const stage = limited ? 'Stage unverified' : facts['current stage'] || 'Stage not provided';
    if (side) status.append(node('span', side, 'ticket-record-role'));
    const badge = node('span', stage, 'ticket-record-stage-value');
    badge.dataset.recorded = String(hasStageCheck(facts));
    const tag = stageTagStyle({records, facts});
    if (tag && /^expired$/i.test(stage.trim())) {
      // Validate the bound tag as usual, but don't let saved gray inline colors win.
      badge.dataset.stageColor = EXPIRED_COLOR;
    } else if (tag) {
      badge.style.backgroundColor = tag.background;
      badge.style.color = tag.foreground;
      if (tag.border) badge.style.boxShadow = 'inset 0 0 0 1px ' + tag.border;
      badge.dataset.tagMatched = 'true';
    } else {
      const preset = stageTagDescriptor({records, facts});
      if (preset) {
        if (preset.process && paletteKey(preset.process) !== paletteKey(side)) status.append(node('span', preset.process, 'ticket-record-kind'));
        if (preset.transport) {
          const transport = node('span', preset.transport.label, 'ticket-record-transport');
          transport.dataset.stageColor = preset.transport.color;
          status.append(transport);
          badge.textContent = preset.displayLabel;
        }
        badge.dataset.stageTone = preset.key;
        badge.dataset.stageColor = preset.color;
        badge.dataset.stageProfile = preset.profile;
        if (!preset.transport && stage.trim() === preset.code) badge.textContent = preset.label;
        badge.title = preset.scope === 'properties' ? 'OpsHub Properties · ' + preset.process
          : preset.scope === 'resale-header' ? 'OpsHub Resale listing status.'
          : preset.scope === 'flip' ? 'OpsHub property flip status. Offer progress is not supplied by this label.'
          : 'OpsHub acquisition offer status.';
      } else if (/^expired$/i.test(stage.trim()) && acquisitionSide(facts)
          && hasStageCheck(facts) && facts['stage tag'] === undefined && facts['stage pe type'] === undefined
          && (facts['stage tag scope'] === undefined || paletteKey(facts['stage tag scope']) === 'ACQUISITION_HEADER')) {
        // A retained label can keep its Expired chip without claiming a
        // matched property, a verified palette profile or an observed tag.
        const properties = records.filter(row => row.kind === 'property');
        if (properties.length === 1 && !properties[0].url && properties[0].label) {
          badge.dataset.stageColor = EXPIRED_COLOR;
          badge.title = 'Recorded acquisition status. Property link not verified.';
        }
      }
    }
    status.append(badge);
    if (matched && observed.meaning) status.append(node('span',observed.meaning,'ticket-record-kind'));
    header.append(status);
    section.append(header);
    const links = node('div', null, 'ticket-record-links');
    for (const kind of ['customer', 'property']) {
      const group = node('div', null, 'ticket-record-link');
      group.dataset.recordKind = kind;
      const label = kind === 'customer' ? contactLabel : 'Property';
      // A missing role is a visible evidence gap, never a guessed Seller/Agent.
      // Buyer is a supported business role too; property stage remains separate.
      group.append(node('span', kind==='customer'&&label==='Contact'?'Role not confirmed':label, 'ticket-record-label'));
      const rows = records.filter(row => row.kind === kind);
      if (rows.length) for (const row of rows) {
        const line = node('div', null, 'ticket-record-line');
        const value = row.url ? sourceLink(row.url, row.label + ' ↗') : node('span', row.label, 'ticket-record-value');
        const field = kind === 'property' ? 'property address' : label.toLowerCase() + ' name';
        line.append(value, recordCopyButton(row.label, field));
        group.append(line);
        if (!row.url) group.append(node('span', facts['record lookup checked'] ? 'OpsHub link could not be verified' : 'Link not checked in this draft', 'ticket-record-missing'));
      }
      else group.append(node('span', 'Link not provided in this draft', 'ticket-record-missing'));
      links.append(group);
    }
    section.append(links);
    if (matched && observed.warning) section.append(node('p',observed.warning,'ticket-record-caption ticket-record-warning'));
    if (!matched && /^Property status only\./i.test(facts['stage evidence'] || '')) {
      section.append(node('p','Property status only. Requester not verified on this transaction.','ticket-record-caption ticket-record-warning'));
    }
    const notice = live?.blocker || (observed && !matched && 'The live result does not match this saved property.');
    if (notice) section.append(node('p',notice,'ticket-record-caption ticket-record-warning'));
    if (live?.pending) section.append(node('p','Checking current property status…','ticket-record-caption'));
    for (const blocker of Array.isArray(facts['record lookup blockers']) ? facts['record lookup blockers'] : []) {
      section.append(node('p', blocker, 'ticket-record-caption ticket-record-warning'));
    }
    // Evidence remains in the saved response/data, not repeated as banner prose.
    // A retained check time is never relabeled as a live/current verification.
    if (limited) {
      section.append(node('p', 'Limited evidence: ' + facts['current stage'], 'ticket-record-caption ticket-record-warning'));
    }
    if (facts['stage checked']) {
      const prefix = live && !matched ? 'Saved check: ' : limited ? 'Evidence checked: ' : 'Last checked: ';
      const checked = node('p', prefix + facts['stage checked'], 'ticket-record-caption ticket-record-checked');
      section.append(checked);
    }
    const evidence = facts['stage evidence'] || '';
    if (/unverified|unknown|not (?:re)?checked|unavailable|not provided|conflict/i.test(stage)
        && /failed|could not|cannot|blocked|denied|permission|unavailable|missing|conflict|ambiguous|no qualified|not (?:returned|exposed|available|verified)/i.test(evidence)) {
      section.append(node('p', evidence, 'ticket-record-caption ticket-record-warning'));
    }
  }
  function renderRecordContext(container, text, previousTexts = []) {
    if ((String(text || '').match(/^```[^\r\n]*\r?\n[\s\S]*?\r?\n```[ \t]*(?=\r?\n|$)/gm) || []).length < 2) return;
    const context = recordContext(text, previousTexts);
    return mountRecordContext(container, context);
  }
  function renderRecordContextPreview(container, text) {
    const context = recordContext(text, [], true);
    if (!context.records.length) return;
    container.querySelector('.ticket-record-context')?.remove();
    const section = mountRecordContext(container, context);
    section.dataset.recordContextPreview = 'true';
    section.append(node('p', 'Drafting continues. This is record context, not a completed draft.', 'ticket-record-caption ticket-record-checked'));
    return section;
  }
  function mountRecordContext(container, context) {
    const section = node('section', null, 'ticket-record-context');
    section.setAttribute('aria-label', 'OpsHub record context');
    section.dataset.recordContext = JSON.stringify(context);
    paintRecordContext(section, context);
    // Displayed facts are retained draft context, never a fresh verification or
    // authority to send/post. Links open only when the operator chooses them.
    container.prepend(section);
    return section;
  }
  function linkedText(element, value) {
    const text = String(value || '');
    let cursor = 0;
    for (const match of text.matchAll(/https:\/\/opendoor\.zendesk\.com\/agent\/tickets\/\d{5,15}/g)) {
      element.append(document.createTextNode(text.slice(cursor, match.index)), sourceLink(match[0], match[0]));
      cursor = match.index + match[0].length;
    }
    element.append(document.createTextNode(text.slice(cursor)));
  }
  function historyTurns(chat, runs = []) {
    const turns = (chat.turns || []).map((turn, index) => ({...turn, index}));
    for(const merged of chat.merged_chats||[])for(const [index,turn] of (merged.turns||[]).entries())
      turns.push({...turn,index:`merged-${merged.ticket_id}-${index}`,origin_ticket_id:merged.ticket_id});
    for (const run of runs.filter(run => String(run.ticketId) === String(chat.ticket_id)
        || String(run.ticketThreadId) === String(chat.ticket_id))) {
      const represented = turns.some(turn => turn.request_id === run.id) || turns.some(turn => turn.role === 'user'
        && turn.text === run.query && Math.abs((turn.at || 0) * 1000 - run.createdAt) < 10000);
      if (represented) continue;
      turns.push({role:'user', text:run.query, at:run.createdAt / 1000, request_id:run.id, workflow_route:run.route});
      if (run.data?.result || run.data?.message) turns.push({role:'assistant', text:run.data.result || run.data.message,
        at:(run.updatedAt || run.createdAt) / 1000, request_id:run.id, context_only:run.data.context_only,
        status:run.data.status, workflow_route:run.route});
    }
    return turns.sort((a,b) => (a.at || 0) - (b.at || 0));
  }
  function renderHistory(container, chat, runs, copy) {
    const turns = historyTurns(chat, runs);
    const scrollTop = container.scrollTop;
    const nearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 60;
    const expanded = new Set([...container.querySelectorAll('details[open]')].map(item => item.dataset.turnKey));
    container.replaceChildren();
    let revision = 0;
    for (const [index, turn] of turns.entries()) {
      const article = node('article', null, 'ticket-turn');
      if (turn.index != null) article.id = 'ticket-turn-' + turn.index;
      const isUser = turn.role === 'user';
      const draft = !isUser && (String(turn.text || '').match(/```[^\n]*\n[\s\S]*?```/g) || []).length >= 2;
      const baseTitle = isUser ? 'You' : draft ? `Draft revision ${++revision}` : turn.context_only ? 'Context answer' : 'Response';
      const title = baseTitle + (turn.workflow_route === 'xa-quick-slack' ? ' · Escalation' : '')
        +(turn.origin_ticket_id?' · Merged ticket #'+turn.origin_ticket_id:'');
      const heading = node('div', null, 'ticket-turn-heading');
      heading.append(node('strong', title), node('time', stamp(turn.at)));
      article.append(heading);
      const body = node('pre'); linkedText(body, turn.text);
      if (isUser) article.append(body);
      else {
        const details = node('details');
        details.dataset.turnKey = (turn.request_id || turn.index || index) + ':' + turn.role;
        details.open = expanded.has(details.dataset.turnKey);
        const preview = String(turn.text || '').replace(/```[^\n]*\n?/g, '').replace(/\s+/g, ' ').trim();
        details.append(node('summary', preview.slice(0, 150) + (preview.length > 150 ? '…' : '')), body);
        article.append(details);
        if (copy) {
          const button = node('button', 'Copy this result', 'secondary'); button.type = 'button';
          button.addEventListener('click', () => copy(turn.text, button)); article.append(button);
        }
      }
      const urls = links(turn.text);
      if (urls.length) {
        const refs = node('div', null, 'ticket-turn-links');
        for (const url of urls) refs.append(sourceLink(url, `Zendesk #${url.split('/').pop()}`));
        article.append(refs);
      }
      container.append(article);
    }
    container.scrollTop = nearBottom ? container.scrollHeight : scrollTop;
    return turns.length;
  }
  function runTurns(runs) {
    return [...runs].sort((a,b) => (a.createdAt || 0) - (b.createdAt || 0)).flatMap(run => {
      const turns = [{role:'user', text:run.query, at:run.createdAt / 1000, request_id:run.id}];
      const result = run.data?.result || run.data?.message || run.error;
      turns.push({role:'assistant', text:result || 'Working…',
        at:(run.updatedAt || run.createdAt) / 1000, request_id:run.id, status:run.data?.status});
      return turns;
    });
  }
  function renderSnapshot(container, snapshot, ticket) {
    const previous = container.querySelector('details');
    const expanded = container.dataset.ticket === String(ticket) && previous?.open;
    container.replaceChildren();
    container.dataset.ticket = String(ticket);
    // The selected ticket is already readable in Zendesk. Only surface context
    // from outside that thread; never infer reply relationships from proximity.
    const currentURL = `https://opendoor.zendesk.com/agent/tickets/${ticket}`;
    const messages = snapshot && String(snapshot.ticket_id) === String(ticket)
      ? (snapshot.messages || []).filter(message => sourceURL(message.url)
        && ((message.source === 'opshub' && message.url.startsWith('https://opshub.apps.opendoor.com/'))
          || (message.source === 'zendesk' && message.url.startsWith('https://opendoor.zendesk.com/') && message.url !== currentURL))) : [];
    container.hidden = !messages.length;
    if (container.hidden) return;
    const details = node('details'); details.open = Boolean(expanded);
    details.append(node('summary', `Context outside this Zendesk thread (${messages.length})`),
      node('p', `Retrieved excerpts · checked ${stamp(snapshot.checked_at)}`, 'save-help'));
    const list = node('div', null, 'snapshot-messages');
    function row(message) {
      const article = node('article', null, 'snapshot-message');
      const header = node('div', null, 'ticket-turn-heading');
      const direction = message.direction === 'unknown' ? 'Direction unknown' : message.direction;
      header.append(sourceLink(message.url, `${message.source === 'zendesk' ? 'Zendesk' : 'OpsHub'} · ${message.channel} · ${direction}`), node('time', stamp(message.at)));
      const body = node('pre', message.body);
      article.append(header, node('strong', message.actor), body);
      if (message.truncated) article.append(node('p', 'Excerpt clipped — open source for the full message.', 'save-help'));
      return article;
    }
    if (messages.length > 6) {
      const older = node('details'); older.append(node('summary', `Earlier retrieved messages (${messages.length - 6})`));
      for (const message of messages.slice(0,-6)) older.append(row(message));
      list.append(older);
    }
    for (const message of messages.slice(-6)) list.append(row(message));
    details.append(list);
    for (const gap of snapshot.gaps || []) details.append(node('p', gap, 'save-help'));
    details.append(node('p', 'Historical excerpts, not a complete live conversation. Order alone does not establish what a reply answered.', 'save-help'));
    container.append(details);
  }
  // Resolve each missing link independently. A customer-only/no-reply draft
  // must not skip its ticket-bound requester lookup for lack of an address.
  // No generation, posting, saved-history edits or stage inference.
  const recordLinkCache = new Map();
  const recordLinkPending = new Map();
  function upgradeRecordLinks(container, {ticket_id, requester_id, context_version = '', fetchImpl, onDone} = {}) {
    const section = container.querySelector('[data-record-context]');
    if (!section) return Promise.resolve(false);
    let parsed;
    try { parsed = JSON.parse(section.dataset.recordContext || ''); } catch { return Promise.resolve(false); }
    const records = (parsed && parsed.records) || [];
    const property = records.find(row => row.kind === 'property');
    const customer = records.find(row => row.kind === 'customer');
    if (!records.length || records.filter(row=>row.kind==='property').length > 1
        || records.filter(row=>row.kind==='customer').length > 1
        || property?.url && customer?.url || !ticket_id && !property?.label) return Promise.resolve(false);
    const doFetch = fetchImpl || root.fetch;
    if (typeof doFetch !== 'function') return Promise.resolve(false);
    if (section.dataset.recordContextFilled) return Promise.resolve(false);
    const original = section.dataset.recordContext;
    const cacheKey = JSON.stringify([String(ticket_id || ''), requester_id, context_version, records]);
    const cached = recordLinkCache.get(cacheKey);
    const fresh = cached && Date.now() - cached.at < 60000;
    const pending = recordLinkPending.get(cacheKey);
    const resolution = fresh
      ? Promise.resolve(cached.data) : pending
      || Promise.resolve().then(()=>doFetch('/api/opshub-links', {method:'POST', headers:{'Content-Type':'application/json'},
          body: JSON.stringify({address: property?.label || '', ...(ticket_id ? {ticket_id:String(ticket_id)} : {}),
            ...(Number.isInteger(requester_id) && requester_id > 0 ? {requester_id} : {})})}))
          .then(async response => {
            const data = await response.json();
            return response.ok ? data : {status:'lookup_failed', message:data?.message};
          })
          .catch(() => null)
          .then(data => {
            recordLinkPending.delete(cacheKey);
            if (data?.status === 'finished' && (!data.ticket_id || String(data.ticket_id) === String(ticket_id))) {
              if (data.customer || data.property) {
                if (recordLinkCache.size >= 100) recordLinkCache.delete(recordLinkCache.keys().next().value);
                recordLinkCache.set(cacheKey, {at:Date.now(), data});
              }
              return data;
            }
            if (data?.status === 'lookup_failed') return data;
            return null;
          });
    if (!fresh && !pending) recordLinkPending.set(cacheKey, resolution);
    section.dataset.recordContextFilled = '1';
    return resolution
      .then(data => {
        // A slow response belongs only to the original rendered case/version.
        if (container.querySelector('[data-record-context]') !== section
            || section.dataset.recordContext !== original) return false;
        if (!data || data.status !== 'finished') {
          delete section.dataset.recordContextFilled;
          const next = {...parsed, facts:{...parsed.facts,
            'record lookup checked':true,
            'record lookup blockers':[typeof data?.message === 'string' ? data.message.slice(0,500)
              : 'OpsHub record lookup did not complete. Nothing was changed.']}};
          section.dataset.recordContext = JSON.stringify(next);
          paintRecordContext(section, next);
          return false;
        }
        const next = {records: records.map(row => ({...row})), facts: {...(parsed.facts || {})}};
        const propertyBase = url => url?.match(/^https:\/\/opshub\.apps\.opendoor\.com\/property\/[a-zA-Z0-9-]+/)?.[0];
        const labelKey = value => String(value || '').trim().replace(/\s+/g,' ').toLocaleLowerCase();
        if (customer?.url && data.customer?.url && customer.url !== data.customer.url
            || property?.url && data.property?.url && propertyBase(property.url) !== propertyBase(data.property.url)
            || customer && !customer.url && data.customer?.url
              && labelKey(customer.label) !== labelKey(data.customer.label) && !requester_id) {
          next.facts['record lookup blockers'] = ['The current OpsHub match conflicts with this saved draft’s identity. Review the original requester/property; nothing was changed.'];
          section.dataset.recordContext = JSON.stringify(next);
          paintRecordContext(section, next);
          return false;
        }
        const apply = (kind, value) => {
          if (!value || typeof value.url !== 'string'
              || !(kind === 'property' ? propertyRecordURL(value.url)
                : /^https:\/\/opshub\.apps\.opendoor\.com\/customers\/[a-zA-Z0-9-]+$/.test(value.url))) return;
          let row = next.records.find(item => item.kind === kind);
          if (row?.url) return;
          if (!row) {
            if (typeof value.label !== 'string' || !value.label.trim()) return;
            row = {kind, label:value.label, url:''}; next.records.push(row);
          }
          row.url = value.url;
          // Keep the known label unless the resolver returned a real, different
          // name; never overwrite a known name with a generic placeholder.
          if (value.label && value.label !== 'Customer record' && value.label.length > row.label.length) row.label = value.label;
          // A property's past seller engagement does not identify this caller's
          // role or prove its current resale stage. Link enrichment supplies
          // links only; the owning workflow verifies transaction/stage facts.
        };
        apply('property', data.property); apply('customer', data.customer);
        next.facts['record lookup checked'] = true;
        next.facts['record lookup blockers'] = Array.isArray(data.blockers)
          ? data.blockers.filter(value=>typeof value==='string').slice(0,3) : [];
        section.dataset.recordContext = JSON.stringify(next);
        paintRecordContext(section, next);
        if (typeof onDone === 'function') onDone(next);
        return true;
      })
      .catch(() => { delete section.dataset.recordContextFilled; return false; });
  }
  const api = {stamp, sourceURL, links, historyTurns, runTurns, renderHistory, renderSnapshot, recordContext, recordContactLabel, stageTagStyle, stageTagTone, stageTagDescriptor,
    propertyStageProfiles:PROPERTY_STAGE_PROFILES, acquisitionHeaderStates:ACQUISITION_HEADER_STATES, renderRecordContext, renderRecordContextPreview, upgradeRecordLinks, showPropertyStage};
  if (typeof module !== 'undefined') module.exports = api;
  root.ConversationView = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
