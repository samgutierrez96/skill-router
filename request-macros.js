/* Selectable call-writing fragments, not workflow rules or executable actions.
 * Past-tense solutions describe only what the operator explicitly selects;
 * nothing here proves a completion or authorizes a send, post or record edit. */
(function(root,factory) {
  // Missing optional recognition must leave the keyword/slash menu functional.
  const recognition=typeof module==='object'&&module.exports?require('./call-recognition.js'):root.CallRecognition;
  const api=factory(recognition);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.RequestMacros=api;
})(typeof window==='undefined'?globalThis:window,function(recognition) {
  'use strict';
  let approvedMacros=[];
  const learnedRoles=new Set(['caller','seller','agent','buyer','appraiser','inspector','vendor','neighbor']);
  function setApproved(rows) {
    approvedMacros=[];
    if(!Array.isArray(rows)||rows.length>500)throw new Error('Invalid approved macro collection');
    const ids=new Set();
    const parsed=rows.map(row=>{
      if(!row||!/^learned-[a-f0-9]{24}$/.test(row.id)||ids.has(row.id)||row.state!=='approved'
          ||!Number.isInteger(row.version)||row.version<1||!['reason','concern','solution','template'].includes(row.kind)
          ||!Number.isInteger(row.count)||row.count<2
          ||typeof row.label!=='string'||!(/^[a-zA-Z][a-zA-Z ,'’-]{4,89}$/).test(row.label)
          ||!['body','phrase'].every(key=>typeof row[key]==='string'&&/^[a-zA-Z][a-zA-Z ,.?!;:'’()-]{4,399}$/.test(row[key]))
          ||row.shortcut!=null&&(typeof row.shortcut!=='string'||row.shortcut!==''&&!/^[a-zA-Z][a-zA-Z ,.?!;:'’()-]{4,399}$/.test(row.shortcut))
          ||/\b(?:post(?![-\s]+(?:sale|close|closing)\b)|send (?:it|(?:the )?(?:note|escalation|message))|merge|always|must|policy|guarantee|mandatory)\b/i.test(row.body+' '+row.phrase+' '+(row.shortcut||''))
          ||row.caller!=null&&!learnedRoles.has(row.caller)
          ||!Array.isArray(row.approved_routes)||!row.approved_routes.length
          ||row.approved_routes.some(route=>!['xa-notes','xa-quick-slack'].includes(route)))throw new Error('Invalid approved macro');
      ids.add(row.id);
      return Object.freeze({id:row.id,label:row.label,starter:row.body,aliases:row.phrase,shortcut:row.shortcut||'',
        kind:row.kind,caller:row.caller||undefined,routes:Object.freeze([...row.approved_routes]),
        origin:'approved-learning',learningVersion:row.version,matchType:'similar',family:'approved-learning',
        patternId:row.id,patternVersion:row.version});
    });
    approvedMacros=Object.freeze(parsed);
  }
  const starters=Object.freeze({
    'fo-discuss':'seller called to discuss their final offer',
    'fo-pending':'seller called to check on their final offer',
    'assessment-seller':'seller called about assessment next steps',
    'assessment-agent':'agent called about assessment next steps',
    'assessment-next-steps':'caller called for next steps to complete the assessment',
    'assessment-status':'caller called to check whether the assessment is complete',
    'hodw-next-steps':'caller called to ask how Opendoor works and about next steps',
    'hodw-assessment':'caller called to ask how Opendoor works and about assessment next steps',
    'offer-check-in':'caller called to check on their offer',
    'iwt-schedule':'seller called to schedule a walkthrough',
    'iwt-reschedule':'seller called to reschedule their walkthrough',
    'showami-no-show':'caller reported a Showami visit was not completed',
    'showami-appointment':'caller called about the Showami appointment',
    'agent-attached':'agent called to confirm they are attached to the property',
    'agent-add':'caller asked about adding an agent or a listing agreement',
    'dashboard':'caller needs help with their dashboard or property link',
    'access':'caller requested property access',
    'access-problem':'caller reported a key, code or door problem',
    'property-info':'caller requested property information',
    'offer-submit':'caller asked how to place an offer on the property',
    'offer-request':'caller asked how to get an offer',
    'offer-view':'caller asked where to view an offer',
    'offer-availability':'caller asked whether there are any offers on the property',
    'listing-agent-info':'caller requested listing agent contact information',
    'contact-info':'caller asked to check or update their contact information',
    'offer-status':'caller asked about their submitted offer or counteroffer',
    'inspection-results':'caller asked about inspection or diligence results and next steps',
    'disclosure':'caller requested disclosures or property documents',
    'closing-date':'caller asked about changing or confirming their closing date',
    'closing-docs':'caller reported missing or incorrect signing documents',
    'rental-scam':'caller reported a possible rental scam',
    'thread-followup':'update the selected existing escalation thread',
    'hodw':'caller asked how Opendoor works',
    'listing-agreement-received':'agent called about the listing agreement',
    'checkout':'agent called for the code to return the keys',
    'digital-checkout':'seller called about their digital checkout photos',
    'incident':'caller reported an incident at the property',
    'home-issue':'caller reported a home issue',
    'commission':'agent called about commission',
    'cnml-second-half':'seller called about the Cash Now, More Later second half',
    'vendor-work':'vendor called about working with Opendoor',
    'lennar-trade-in':'agent called about the Lennar trade in program',
    'hoa-documents':'caller requested HOA documents',
    'tenant-vacancy':'seller asked about selling with tenants in the home',
    'walk-cancellation':'seller called about cancelling their contract',
    'offer-withdrawn':'seller called about their withdrawn offer',
    'offer-expired':'seller called about their expired offer',
    'walkthrough-existing':'seller called about an already-scheduled walkthrough',
    'late-checkout':'caller asked about late checkout',
    'vendor-payment':'caller asked about a vendor invoice or payment issue',
    'property-boundary':'caller reported a property line or boundary concern',
    'wire-funds':'caller asked about wire transfer or disbursement status',
    'propane-postclose':'caller asked about propane at a home after closing',
    'opshub-problem':'caller reported an OpsHub or tool problem',
    'escalation-status':'caller asked for an update on an existing escalation',
    'hoa-concern':'caller called with concerns about homeowners association issues',
    'resale-use-concern':'caller asked how the home would be used after the sale',
    'offer-clarification':'caller asked for clarification on the current offer status',
  });
  const reasons=[
    ['fo-discuss','Discuss Final Offer','final offer fo seller agent offer questions','Discussion of an issued Final Offer'],
    ['fo-pending','Final Offer pending','seller agent fo final offer pending waiting assessment complete','Final Offer status after assessment'],
    ['assessment-seller','Seller assessment next steps','seller assessment next steps complete completing key app','Seller assessment next steps'],
    ['assessment-agent','Agent assessment next steps','agent assessment next steps complete completing key app','Agent assessment next steps'],
    ['assessment-next-steps','Assessment next steps','caller assessment next steps complete completing help','Assessment next-step question'],
    ['assessment-status','Assessment completion status','caller seller agent assessment complete completed finished status check','Assessment completion-status question'],
    ['hodw-next-steps','How Opendoor works and next steps','caller seller agent buyer hodw how opendoor works next steps assessment complete completing','How Opendoor works and next-step questions'],
    ['hodw-assessment','How Opendoor works and assessment next steps','caller seller agent buyer hodw how opendoor works assessment next steps complete completing','How Opendoor works and assessment next-step questions'],
    ['offer-check-in','Check on an offer','caller seller agent buyer offer check checking status update in','Offer status question without an assumed offer type'],
    ['iwt-schedule','Schedule walkthrough','iwt schedule walkthrough appointment','Walkthrough scheduling request'],
    ['iwt-reschedule','Reschedule walkthrough','iwt reschedule walkthrough change appointment','Walkthrough rescheduling request'],
    ['showami-no-show','Showami visit not completed','showami no show denied entry compensation','Showami visit could not be completed'],
    ['showami-appointment','Showami appointment information','caller seller agent showami appt appointment visit instructions information escalation','Showami appointment information'],
    ['agent-attached','Confirm agent attachment','agent attached confirm property link','Agent attachment confirmation request'],
    ['agent-add','Agent or listing-agreement request','add agent listing agreement primary contact','Agent addition or listing-agreement question'],
    ['dashboard','Dashboard or property-link help','dashboard login link cant see access','Dashboard or property-link question'],
    ['access','Property access request','access appraiser inspector buyer agent vendor viewing showing','Property access request'],
    ['access-problem','Key, code or door problem','key lockbox code failed missing not working door remote unlock','Access problem for an existing appointment'],
    ['property-info','Property information','buyer agent property information info listing details place offer','Property-information inquiry'],
    ['offer-submit','How to place an offer','caller agent buyer place make submit offer property submission instructions','Offer-submission question'],
    ['offer-request','How to get an offer','caller agent seller buyer get request receive offer','Offer-request question'],
    ['offer-view','Where to view an offer','caller agent seller buyer where view find locate offer dashboard portal','Offer-viewing question'],
    ['offer-availability','Any offers on the property?','caller agent buyer seller any offer offers property available availability received competing multiple','Offer-availability question'],
    ['listing-agent-info','Listing agent contact information','agent buyer caller requested listing agent information info contact details phone number email','Listing-agent contact request'],
    ['contact-info','Check or update caller contact information','caller agent seller buyer contact information profile account phone email check update','Contact-information question'],
    ['offer-status','Offer or counteroffer status','agent offer status counteroffer response submitted','Submitted offer or counteroffer status'],
    ['inspection-results','Inspection or diligence results','agent seller inspection diligence dv results next steps','Inspection or diligence results and next steps'],
    ['disclosure','Disclosure or property documents','seller disclosure sd property documents systems age','Disclosure or property-document request'],
    ['closing-date','Closing date change or confirmation','coe closing date change extend move confirm','Closing date change or confirmation'],
    ['closing-docs','Missing or incorrect signing documents','missing signing email closing documents docs name correction amendment','Missing signing documents or paperwork correction'],
    ['rental-scam','Possible rental scam','rental scam rsv facebook money sent','Possible rental scam report'],
    ['thread-followup','Existing escalation thread update','thread follow up continue update escalation post','Update to the selected existing escalation thread'],
    ['hodw','How Opendoor works','hodw how opendoor works process seller agent caller','How Opendoor works question'],
    ['listing-agreement-received','Listing agreement received','listing agreement received attached agent not yet added','Listing-agreement receipt'],
    ['checkout','Code to return keys','checkout returning return keys agent code','Returning keys at checkout'],
    ['digital-checkout','Digital checkout photos','dco digital checkout photos received uploaded seller','Digital checkout photo question'],
    ['incident','Property incident','incident report break in broken lock damage locksmith patrol','Property incident report'],
    ['home-issue','Home issue','home issue hqi ticket mold damage neighbor property','Home issue report'],
    ['commission','Agent commission question','agent buyer seller commission concession compensation','Agent commission question'],
    ['cnml-second-half','Cash Now, More Later second half','cnml second half 2nd cash now more later cash plus seller','Cash Now, More Later second-half question'],
    ['vendor-work','Vendor wants to work with Opendoor','vendor contractor partnership work opendoor services provider','Vendor solicitation'],
    ['lennar-trade-in','Lennar trade in question','lennar trade in program agent buying partner','Lennar trade in question'],
    ['hoa-documents','HOA document request','hoa documents contact information resale package','HOA document request'],
    ['tenant-vacancy','Selling with tenants','tenants tenant occupied renters vacancy selling seller','Tenant/vacancy question'],
    ['walk-cancellation','Contract cancellation question','seller walk cancel cancellation contract','Contract cancellation question'],
    ['offer-withdrawn','Withdrawn offer question','withdrawn offer refresh seller','Withdrawn offer question'],
    ['offer-expired','Expired offer question','expired offer refresh seller','Expired offer question'],
    ['walkthrough-existing','Already-scheduled walkthrough','already scheduled existing walkthrough iwt vacant seller appointment','Existing walkthrough appointment question'],
    ['late-checkout','Late checkout request','caller seller agent late checkout lco request extra time move out','Late checkout question'],
    ['vendor-payment','Vendor invoice or payment issue','caller vendor contractor invoice payment unpaid status issue','Vendor invoice or payment question'],
    ['property-boundary','Property line or boundary concern','caller seller buyer agent neighbor property line boundary lot fence dispute encroachment','Property line or boundary concern'],
    ['wire-funds','Wire transfer or disbursement status','caller seller wire transfer funds disbursement payment status','Wire transfer or disbursement question'],
    ['propane-postclose','Propane question after closing','caller seller buyer propane closed home after closing post close','Propane question after closing'],
    ['opshub-problem','OpsHub or tool problem','caller opshub tool system broken failure error issue problem','OpsHub or tool problem'],
    ['escalation-status','Existing escalation update, status or callback','caller seller agent existing escalation update status callback follow up','Existing escalation status question'],
    ['hoa-concern','HOA concerns (not a document request)','caller seller hoa homeowners association issues concerns problems','Homeowners association concerns'],
    ['resale-use-concern','Home use after sale','caller seller home use rent renting rental after sale sold concerns','Question about home use after sale'],
    ['offer-clarification','Clarify where the offer stands','caller seller agent offer status clarity clarification where stand stands','Current offer-status clarification'],
  ].map(([id,label,aliases,topic])=>Object.freeze({id,label,aliases,topic,starter:starters[id],kind:'reason',
    caller:id==='assessment-seller'?'seller':id==='assessment-agent'?'agent':undefined}));
  // Generalized action patterns cross-checked against Obsidian's historical
  // correction record and the active Notes source, not just draft frequency. No
  // customer text, names, contacts, policy timelines or action receipts belong
  // in this catalog. These remain optional wording, never inferred outcomes.
  const solutions=[
    ['fo-scheduled','Scheduled final offer call','scheduled scheduling booked set up seller agent final offer fo hsa advisor appt appointment','scheduled a final offer call with their HSA','final-offer'],
    ['fo-refreshed','Refreshed seller’s offer','refreshed refresh seller offer final fo','refreshed the seller’s offer','final-offer'],
    ['iwt-scheduled','Scheduled walkthrough','scheduled scheduling booked set up iwt walkthrough assessment appointment appt','scheduled the in-home walkthrough','walkthrough'],
    ['iwt-rescheduled','Rescheduled walkthrough','rescheduled rescheduling moved changed iwt walkthrough assessment appointment appt','rescheduled the in-home walkthrough','walkthrough'],
    ['assessment-canceled','Canceled assessment','canceled cancelled cancel assessment walkthrough iwt','canceled the assessment as requested','assessment'],
    ['hodw-explained','Explained how Opendoor works','explained hodw how opendoor works process','explained how Opendoor works','process'],
    ['assessment-next-steps-reviewed','Reviewed assessment next steps','reviewed explained went over assessment next steps complete completing','went over the next steps to complete the assessment','assessment'],
    ['hodw-next-steps-reviewed','Explained how Opendoor works and next steps','explained reviewed went over hodw how opendoor works next steps','explained how Opendoor works and went over the next steps','process'],
    ['key-app-explained','Explained assessment in the Key app','explained reviewed showed complete completing assessment opendoor key app process','explained how to complete the assessment in the Opendoor Key app','assessment'],
    ['agreement-received','Received listing agreement (no add claim)','received listing agreement from agent on file','received the listing agreement from the agent','agent'],
    ['agreement-received-agent-added','Received agreement and added agent','received listing agreement added agent property account','received the listing agreement from the agent and added them to the property','agent'],
    ['appointment-confirmed','Confirmed existing appointment (not a new booking)','confirmed existing already scheduled access appointment appt showing','confirmed the existing appointment','access'],
    ['remote-unlock-failed','Remote unlock did not work','remote remotely unlock unlocked door failed not working didnt work unable','the remote unlock did not work','access'],
    ['access-code-failed','Access code did not work','access code failed incorrect wrong not working didnt work unable','the provided access code did not work','access'],
    ['appointment-scheduled','Scheduled access appointment','scheduled scheduling booked set up access appointment appt showing visit buyer agent appraiser inspector','scheduled the appointment','access'],
    ['access-code-provided','Provided lockbox code','provided gave shared lockbox code access key','provided the lockbox code','access'],
    ['access-code-confirmed','Confirmed lockbox code','confirmed verified lockbox code access key','confirmed the lockbox code','access'],
    ['identity-verified','Verified identity only','verified verify caller identity only seller buyer agent inspector appraiser','verified identity','access'],
    ['license-verified','Verified agent identity and license only','verified verify agent identity license only','verified identity and license','access','agent'],
    ['agent-verified-scheduled','Agent: verified and scheduled (no code claim)','agent verified info identity license scheduled appointment','Verified identity and license, and scheduled the appointment.','access','agent'],
    ['buyer-verified-scheduled','Buyer: verified and scheduled','buyer verified info identity scheduled appointment','Verified identity and scheduled the appointment.','access','buyer'],
    ['appraiser-verified-scheduled','Appraiser: verified, participants, code and appointment','appraiser verified info identity participants lockbox code scheduled appointment','Verified identity, confirmed participants, provided the lockbox code, and scheduled the appointment.','access','appraiser'],
    ['inspector-verified-scheduled','Inspector: verified, participants, code and appointment','inspector verified info identity participants lockbox code scheduled appointment','Verified identity, confirmed participants, provided the lockbox code, and scheduled the appointment.','access','inspector'],
    ['access-verified-scheduled','Agent: verified, scheduled and provided lockbox code','verified identity license agent scheduled appointment appt provided lockbox code','Verified identity and license, scheduled the appointment, and provided the lockbox code.','access','agent'],
    ['access-not-granted','Could not verify · Access not granted','unable could not verify unverified denied access info identity','unable to verify the caller; access was not granted','access'],
    ['key-app-escalated','Escalated Key app issue','escalated key app assessment issue status completed not started','escalated the Key app issue','assessment'],
    ['agent-attachment-confirmed','Confirmed agent attachment','confirmed verified agent attached attachment property','confirmed the agent is attached to the property','agent'],
    ['agreement-instructions','Provided listing-agreement instructions','provided advised explained listing agreement submission agent instructions','provided listing-agreement submission instructions','agent'],
    ['seller-agent-directed','Directed seller to their agent','advised directed seller contact their agent','advised the seller to contact their agent','agent'],
    ['buyer-listing-directed','Directed buyer to listing agent','advised directed buyer contact listing agent property information','directed the buyer to the listing agent','property'],
    ['property-info-provided','Provided property information','provided answered property information info listing questions details','provided the requested property information','property'],
    ['offer-submission-explained','Explained how to place an offer','explained place make submit offer property submission instructions','explained how to place an offer','offer-submit'],
    ['offer-request-explained','Explained how to get an offer','explained get request receive offer','explained how to get an offer','offer-request'],
    ['offer-view-explained','Explained where to view an offer','explained where view find locate offer dashboard portal','explained where to view an offer','offer-view'],
    ['offer-availability-reviewed','Discussed offer availability','discussed reviewed any offer offers property available availability competing multiple','discussed the caller’s question about offer availability','offer-availability'],
    ['listing-agent-info-provided','Provided listing agent contact information','provided gave shared listing agent contact information info details phone number email','provided the listing agent’s contact information','listing-agent'],
    ['contact-info-confirmed','Confirmed caller contact information','confirmed verified caller contact information phone email profile','confirmed the caller’s contact information','contact-info'],
    ['contact-info-updated','Updated caller contact information','updated changed corrected caller contact information phone email profile','updated the caller’s contact information','contact-info'],
    ['dashboard-link-sent','Sent agent’s property/dashboard link','sent shared agent property dashboard link','sent the agent the link to view the property in their dashboard','dashboard','agent'],
    ['issue-escalated','Escalated the issue','escalated routed forwarded issue team','escalated the issue','escalation'],
    ['thread-updated','Updated existing escalation thread','updated added update existing escalation slack thread follow up','added an update to the existing escalation thread','escalation'],
    ['ticket-submitted','Submitted support ticket','submitted filed created support ticket escalation','submitted a support ticket','escalation'],
    ['callback-requested','Caller requested a callback','requested caller callback call back','the caller requested a callback','followup'],
    ['caller-will-call-back','Seller will call back to schedule','caller seller will call back ready schedule renters time','the seller will call back once they know a time to schedule','walkthrough','seller'],
    ['access-code-generic','Provided access code (not specified as lockbox)','provided gave shared access code generic','provided the access code','access'],
    ['gate-code-provided','Provided gate code','provided gave shared gate code vendor','provided the gate code','access'],
    ['door-remotely-unlocked','Unlocked door remotely','unlocked unlock remote remotely door gave access','unlocked the door remotely to give access','access'],
    ['agent-added','Added agent to property','added agent account property listing agreement','added the agent to the property','agent'],
    ['agreement-shared-thread','Shared agreement in property thread (agent not added)','shared listing agreement slack thread property not added','Shared the listing agreement in the Slack thread on the property.','agent'],
    ['attachment-link-sent','Confirmed attachment and sent property link','confirmed agent attached attachment sent dashboard property link','Confirmed the agent is attached to the property and sent them the link to view it in their dashboard.','agent','agent'],
    ['digital-photos-confirmed','Confirmed digital checkout photos received','confirmed received digital checkout dco photos uploaded seller','confirmed receipt of the seller’s digital checkout photos','checkout'],
    ['results-review-explained','Explained results are being reviewed','explained reviewing results inspection diligence pending','let the caller know we are reviewing the results','results'],
    ['incident-filed','Filed incident report','filed submitted created incident report break in property','filed an incident report','incident'],
    ['home-issue-filed','Filed home issue ticket','filed submitted created home issue hqi ticket report neighbor damage','filed a home issue ticket','incident'],
    ['disclosure-requested','Requested seller’s disclosure (not yet sent)','requested seller disclosure sd documents not yet sent','requested the seller’s disclosure','documents'],
    ['disclosure-sent','Sent seller’s disclosure','sent shared emailed seller disclosure sd documents','sent the seller’s disclosure','documents'],
    ['closing-change-requested','Requested closing-date change (not confirmed)','requested coe closing date change not confirmed','requested a closing-date change','closing'],
    ['closing-date-confirmed','Confirmed closing date','confirmed coe closing date','confirmed the closing date','closing'],
    ['signing-docs-requested','Requested missing signing documents','requested missing signing closing documents paperwork','requested the missing signing documents','documents'],
    ['signing-docs-correction-requested','Requested corrected signing documents','requested corrected correction signing closing documents amendment paperwork','requested corrected signing documents','documents'],
    ['scam-transfer-completed','Transferred caller for rental-scam report','transferred caller rental scam rsv report completed','transferred the caller to report the rental scam','scam'],
    ['scam-transfer-incomplete','Caller hung up before scam-report transfer','caller hung up rental scam rsv transfer incomplete','the caller hung up before the rental-scam transfer was completed','scam'],
    ['cancellation-discussed','Discussed cancellation process (not canceled)','discussed explained cancellation cancel contract process not canceled','went over the cancellation process with the seller','cancellation'],
    // Descriptive status only, never executable escalation commands. No target,
    // channel, note-post outcome or action receipt is supplied by these entries.
    ['escalation-requested','Escalation requested (sending unconfirmed)','escalation requested request pending sending unconfirmed','an escalation was requested; sending is unconfirmed','escalation',undefined,'requested'],
    ['escalation-drafted','Escalation draft prepared (not sent)','escalation draft drafted prepared not sent','prepared an escalation draft; it has not been sent','escalation',undefined,'drafted'],
    ['escalation-sent','Escalation sent (no note-post claim)','escalation sent sending completed','sent the escalation','escalation',undefined,'sent'],
  ].map(([id,label,aliases,starter,family,caller,stage])=>Object.freeze({id,label,aliases,topic:label,starter,family,caller,
    stage:stage||(id==='thread-updated'?'follow-up':undefined),kind:'solution'}));
  const concerns=[
    ['viewing-scheduling-blocked','Unable to schedule another viewing','caller buyer agent unable cannot cant book schedule another viewing appointment appt',
      'caller could not schedule another viewing','access'],
    ['hoa-issues-concern','Concern about HOA issues','caller seller hoa homeowners association issues concerns problems',
      'caller was concerned about homeowners association issues','property'],
    ['post-sale-use-concern','Concern about home use after sale','caller seller worried afraid concerned rent renting rental home use after sale sold',
      'caller was concerned about how the home would be used after the sale','property'],
  ].map(([id,label,aliases,starter,family])=>Object.freeze({id,label,aliases,starter,family,topic:label,kind:'concern'}));
  const catalog=Object.freeze([...reasons,...solutions,...concerns]);
  const normalize=text=>String(text||'').toLowerCase().replace(/[’']/g,'').replace(/[-/]/g,' ').replace(/[^a-z0-9\s]/g,' ').replace(/\s+/g,' ').trim();
  // Conversational scaffolding must not hide the subject being typed. Keep
  // intent words (get/where/any) and negations; they distinguish different facts.
  const ignored=new Set(['a','an','the','i','we','he','she','they','their','his','her','my','our','called','calling','call','wants','wanted','want','to','for','about','with','and','of','on','please','go','over','know','check','checking','in','see','how','asked','ask','asking','if','whether','there','are','is','can','could','would']);
  // Bounded spelling/word-form aliases, not fuzzy action guessing. Negations
  // (including unverified) are deliberately never rewritten or discarded.
  const vocabulary=text=>normalize(text).split(' ').map(word=>({offers:'offer',placing:'place',submitting:'submit',
    assessments:'assessment',assesment:'assessment',information:'info',infomation:'info',
    verfied:'verified',verifed:'verified',recieved:'received'})[word]||word);
  const searchWords=term=>vocabulary(term).filter(w=>w&&!ignored.has(w));
  const directMatch=(m,words)=>words.every(word=>vocabulary(m.id+' '+m.label+' '+m.aliases).some(token=>token.startsWith(word)));
  const statedCaller=text=>[...String(text).matchAll(/(?:^|\n|[.!?]\s+)(?:(?:an?|the)\s+)?(seller|agent|buyer|appraiser|inspector|vendor|neighbor|caller)\b/gi)].at(-1)?.[1];
  const starterFor=(macro,text)=>macro.origin!=='approved-learning'&&['reason','concern'].includes(macro.kind)&&!macro.caller
    ?macro.starter.replace(/^(seller|agent|caller)\b/i,statedCaller(text)||'caller'):macro.starter;
  function fragment(text) {
    const value=String(text||'');
    // A new clause can describe the solution without replacing the preceding
    // reason, another solution, or identifying lines. Do not split email dots.
    const boundaries=[...value.matchAll(/\n|[,;]\s*|[.!?]\s+(?=[A-Za-z])|\s+(?:and|then)\s+(?=(?:I|we)\s)/gi)];
    // A common call reason followed by an explicit reported action does not
    // require a comma. Keep the entire reason; only complete the action clause.
    // Do not split off a negation, future/requested action or a failed attempt.
    const actions=[...value.matchAll(/\s+(?=(?:(?:I|we)\s+(?:have\s+)?)?(?:ver(?:ified|fied|ifed)\s+(?:inf(?:o(?:rmation)?)?|identity|license)\b|(?:received|recieved)\s+(?:the\s+)?listing agreement\b|(?:filed|submitted)\s+(?:(?:a|the)\s+)?home issue\s+(?:report|ticket)\b))/gi)]
      .filter(match=>!(/\b(?:not|never|no|dont|didnt|wasnt|isnt|cant|cannot|unable to|need to|want to|wants to|will|to)\s*$/i.test(value.slice(0,match.index))));
    boundaries.push(...actions);boundaries.sort((a,b)=>a.index-b.index);
    const last=boundaries.at(-1),start=last?last.index+last[0].length:0;
    const leading=value.slice(start).match(/^\s*/)[0].length;
    return {text:value.slice(start+leading),start:start+leading};
  }
  function family(text) {
    const value=normalize(text);
    const hints=[['final-offer',/\b(?:final offer|fo|hsa)\b/g],['walkthrough',/\b(?:walkthrough|iwt)\b/g],
      ['assessment',/\bassessment\b/g],['access',/\b(?:access|lockbox|code|showing|appraiser|inspector)\b/g],
      ['agent',/\b(?:listing agreement|attached|attachment)\b/g],['dashboard',/\bdashboard\b/g],
      ['property',/\b(?:property information|listing agent)\b/g],['escalation',/\b(?:escalat\w*|thread)\b/g],
      ['incident',/\b(?:incident|home issue|hqi)\b/g],['documents',/\b(?:disclosure|documents|paperwork|signing)\b/g],
      ['closing',/\b(?:closing date|coe)\b/g],['checkout',/\b(?:(?<!late )checkout|dco|return keys)\b/g],
      ['late-checkout',/\blate checkout\b/g],
      ['scam',/\b(?:rental scam|rsv)\b/g],['results',/\b(?:inspection results|diligence results)\b/g],
      ['process',/\b(?:hodw|how opendoor works)\b/g],['cancellation',/\b(?:cancellation|cancel contract)\b/g]];
    // Specific contact wording wins a tie with the general listing-agent hint.
    hints.unshift(['listing-agent',/\blisting agent (?:contact\b|information\b)/g]);
    hints.push(['contact-info',/\b(?:their|caller) contact information\b/g]);
    hints.push(['offer-submit',/\b(?:place|make|submit) (?:an? |the )?offer\b/g],
      ['offer-request',/\b(?:get|request|receive) (?:an? |the )?offer\b/g],
      ['offer-view',/\b(?:view|find|locate) (?:an? |the )?offer\b/g],
      ['offer-availability',/\b(?:any offers|offer availability)\b/g]);
    return hints.map(([name,pattern])=>({name,at:[...value.matchAll(pattern)].at(-1)?.index??-1}))
      .filter(hint=>hint.at>=0).sort((a,b)=>b.at-a.at)[0]?.name||'';
  }
  function stageAllowed(m,line,slash) {
    if(!m.stage||slash)return true;
    if(m.stage==='follow-up')return /\b(?:updated|added|posted|replied)\b/i.test(line)&&/\b(?:thread|escalation)\b/i.test(line)
      &&!/\b(?:not|never|dont|didnt|do not|did not|unconfirmed|uncertain|pending|failed)\b/i.test(line);
    // The new status entries need an explicit matching report or a slash
    // selection. They are never paired automatically with a call reason.
    if(!/\bescalation\b/i.test(line))return false;
    if(m.stage==='requested')return /\brequest(?:ed)?\b/i.test(line)&&!/\b(?:not|never|dont|didnt|do not|did not)\b/i.test(line);
    if(m.stage==='drafted')return /\b(?:draft(?:ed)?|prepared)\b/i.test(line)
      &&!/\b(?:not prepared|not drafted|no draft|never|dont|didnt|do not|did not|sent)\b/i.test(line.replace(/\bnot sent\b/gi,''));
    return /\bsent\b/i.test(line)&&!/\b(?:not|never|dont|didnt|do not|did not|unsent|unconfirmed|uncertain|pending|failed|draft)\b/i.test(line);
  }
  function keywordMatches(text,{route='auto',retained=false}={}) {
    const line=fragment(text).text.trim();
    const slash=line.match(/(?:^|\s)\/([a-z-]*)$/i);
    const term=normalize(slash?slash[1]:line);
    if(!slash&&term.length<3)return [];
    const words=searchWords(term);
    if(slash&&!term)return ['access','hodw-next-steps','assessment-next-steps','offer-check-in','access-problem']
      .map(id=>catalog.find(m=>m.id===id));
    if(!slash&&(!words.length||words.length>10))return [];
    const callerOnly=!slash&&words.every(word=>['caller','seller','agent','buyer','appraiser','inspector','vendor','neighbor'].some(role=>role.startsWith(word)));
    const topic=vocabulary(line).join(' '),processCue=/\b(?:hodw|how opendoor works)\b/.test(topic),nextStepsCue=/\bnext steps\b/.test(topic),assessmentCue=/\bassessment\b/.test(topic);
    const callTopic=vocabulary(String(text).split('\n').filter(part=>!/^\s*(?:\+?[\d(]|https?:\/\/|\S+@\S+\s*$)/i.test(part)).join(' ')).join(' ');
    const entryAllowed=m=>{
      if(slash)return true;
      if(['agent-verified-scheduled','buyer-verified-scheduled','appraiser-verified-scheduled','inspector-verified-scheduled','access-verified-scheduled'].includes(m.id)){
        const physical=/\b(?:access|showing|tour|entry|lockbox|door|view(?:ing)? (?:the |this )?(?:listing|property|home|house))\b/.test(callTopic);
        if(!physical&&/\b(?:dashboard|portal|commission|assessment|final offer|contact info|listing agent info)\b/.test(callTopic))return false;
        if(/\b(?:online|website|photos|scheduler|scheduling company)\b/.test(callTopic))return false;
        if(/\balready\b.{0,35}\b(?:appointment|appt)\b|\b(?:appointment|appt)\b.{0,35}\balready\b/.test(callTopic))return false;
      }
      if(m.id==='hodw-next-steps')return processCue&&nextStepsCue&&!assessmentCue;
      if(m.id==='hodw-assessment')return processCue&&nextStepsCue&&assessmentCue;
      if(m.id==='assessment-next-steps')return assessmentCue&&nextStepsCue&&!processCue;
      if(m.id==='assessment-status')return assessmentCue&&/\b(?:status|check|checking|whether|if|confirm)\b/.test(topic)&&/\b(?:complete|completed|finished|done)\b/.test(topic)&&!nextStepsCue;
      if(m.id==='showami-no-show')return /\b(?:no show|did not show|didnt show|not completed|denied (?:entry|access)|compensat\w*)\b/.test(topic);
      if(m.id==='hodw-next-steps-reviewed')return processCue&&nextStepsCue&&/\b(?:explained|reviewed|went over)\b/.test(topic);
      if(m.id==='assessment-canceled')return /\bcancel/.test(topic);
      if(m.id==='key-app-escalated')return /\bescal/.test(topic);
      if(['remote-unlock-failed','access-code-failed'].includes(m.id))return /\b(?:failed|not work(?:ing)?|didnt work|doesnt work|wont open|unable|incorrect|wrong)\b/.test(topic);
      if(m.id==='agreement-received-agent-added')return /\badded\b/.test(topic)&&!(/\b(?:not|never|didnt|dont|no|yet)\b/.test(topic));
      return true;
    };
    // Match literal sentence prefixes against the actual insertion too, not
    // just a bag of label/alias words. Do not use this broader search to decide
    // that an existing reason can be replaced by a solution.
    const wordingPrefix=m=>!slash&&!callerOnly&&term.length>=8&&normalize(m.kind==='reason'&&!m.caller
      ?m.starter.replace(/^(seller|agent|caller)\b/i,statedCaller(text)||'caller'):m.starter).startsWith(term);
    const labelAffinity=m=>searchWords(m.label).filter(token=>words.some(word=>token.startsWith(word))).length;
    const contextFamily=family(text),matchedReasons=reasons.filter(m=>entryAllowed(m)&&words.length&&directMatch(m,words))
      .sort((a,b)=>labelAffinity(b)-labelAffinity(a));
    const pairedFamily=matchedReasons.length&&(matchedReasons.length===1||labelAffinity(matchedReasons[0])>labelAffinity(matchedReasons[1]))
      ?family(matchedReasons[0].starter):'';
    const actionWords=['received','shared','gave','sent','filed','submitted','requested','confirmed','scheduled','rescheduled','canceled','cancelled','explained','reviewed','refreshed','transferred','added','unlocked','provided','verified'];
    const actionOf=value=>{
      const word=searchWords(value).find(word=>word.length>=3&&actionWords.some(action=>action.startsWith(word)));
      const action=word&&actionWords.find(action=>action.startsWith(word));
      return ({gave:'provided',shared:'sent',filed:'submitted',cancelled:'canceled'})[action]||action;
    };
    const typedAction=actionOf(line);
    const solutionCue=!slash&&words.some(word=>word.length>=3&&(actionWords.some(action=>action.startsWith(word))
      ||solutions.some(m=>normalize(m.starter).split(' ')[0].startsWith(word))));
    // Caller-specific labels are not interchangeable. Scope them only from an
    // explicit caller phrase in this draft, never from an old customer's state.
    const namedCaller=statedCaller(text)?.toLowerCase();
    const caller=namedCaller==='caller'?undefined:namedCaller;
    const specificReason=!slash&&!solutionCue&&/\b(?:hodw|how opendoor works)\b/.test(topic)&&/\bnext steps\b/.test(topic)?(/\bassessment\b/.test(topic)?'hodw-assessment':'hodw-next-steps')
      :!slash&&!solutionCue&&/\boffer\b/.test(topic)&&/\b(?:check(?:ing)? (?:in )?on|status (?:of|on)|update on)\b/.test(topic)
        &&!(/\b(?:final|fo|submitted|counteroffer|any|other|competing)\b/.test(topic))?'offer-check-in':null;
    const result=catalog.filter(m=>(m.id!=='thread-followup'||(route==='xa-quick-slack'&&retained))
        &&entryAllowed(m)&&(!m.caller||!caller||m.caller===caller)&&(!callerOnly||m.kind==='reason')&&stageAllowed(m,line,slash))
      .map((m,index)=>{
        const id=normalize(m.id);
        const hit=directMatch(m,words)||wordingPrefix(m);
        const paired=!slash&&m.kind==='solution'&&m.family===pairedFamily;
        const score=(term===id?1000:id.startsWith(term)?500:normalize(m.label).startsWith(term)?300:100)
          +(!slash&&m.kind==='solution'&&m.family===contextFamily?30:0)+(hit?100:0)
          +(!slash?labelAffinity(m)*5:0)
          +(!slash&&m.kind==='solution'&&typedAction&&actionOf(m.starter)===typedAction?60:0)
          +(m.id===specificReason?250:0)
          +(!slash&&m.id==='access-code-generic'&&!/\b(?:lockbox|gate)\b/i.test(text)?40:0);
        return {m,index,score:score+(!slash&&m.kind===(solutionCue?'solution':'reason')?40:0),hit:hit||paired};
      }).filter(x=>x.hit).sort((a,b)=>b.score-a.score||a.index-b.index).slice(0,5).map(x=>x.m);
    const exact=slash&&result.find(m=>normalize(m.id)===term);
    return exact?[exact]:result;
  }
  // Meaning-level additions for multi-part, already-written calls. Read only
  // this composer's current text; no model, history, storage or policy lookup.
  // Broader matches ADD wording, never replace the facts qualifying the call.
  const reportedAction=line=>/^(?:(?:i|we)\s+)?(?:explained|reviewed|advised|provided|gave|sent|confirmed|verified|scheduled|rescheduled|received|filed|submitted|transferred|added|unlocked)\b/i.test(line.trim());
  function contextualMatches(text,{route='auto'}={}) {
    if(!['auto','xa-notes','xa-quick-slack'].includes(route)||typeof text!=='string'||text.length>6000)return [];
    const part=fragment(text).text.trim(),line=normalize(part),whole=normalize(text);
    if(!line||/(?:^|\s)\//.test(part)||/\b(?:ignore (?:all|previous)|post it|merge (?:it|them|profiles))\b/.test(line)
        ||/\b(?:not|never|no longer) (?:afraid|worried|concerned)\b/.test(line))return [];
    const ids=[];
    if(reportedAction(part)) {
      // A stated explanation is a solution, not a new reason. Extra scheduling
      // facts remain intact when this optional completion is accepted.
      if(/\bexplained (?:how to |the (?:steps|process) to )?(?:place|make|submit|put in|write) (?:an? |the )?(?:offer|bid)\b/.test(line))ids.push('offer-submission-explained');
      if(/\bexplained (?:how to )?(?:get|request|obtain|receive) (?:an? |the )?offer\b/.test(line))ids.push('offer-request-explained');
      if(/\bexplained (?:where|how) to (?:view|find|locate|see) (?:an? |the )?offer\b/.test(line))ids.push('offer-view-explained');
      if(/\b(?:explained|reviewed) how opendoor works\b/.test(line))ids.push('hodw-explained');
    } else {
      const viewing=/\b(?:view|viewing|showing|saw|see)\b/.test(whole)&&! /\b(?:walkthrough|iwt|assessment)\b/.test(whole);
      if(viewing&&/\b(?:unable to|cannot|cant|could not|couldnt) (?:book|schedule|arrange)\b/.test(line))ids.push('viewing-scheduling-blocked');
      if(/\b(?:hoa|homeowners association)\b/.test(line)&&/\b(?:issues?|problems?|concern\w*|afraid|worried)\b/.test(line))ids.push('hoa-issues-concern','hoa-concern');
      if(/\b(?:rent|renting|rented|rental|use|used)\b/.test(line)&&/\b(?:after (?:the )?sale|when sold|once sold|after (?:it (?:is|was) )?sold)\b/.test(line)) {
        if(/\b(?:afraid|worried|concern\w*)\b/.test(line))ids.unshift('post-sale-use-concern');
        ids.push('resale-use-concern');
      }
      if(/\boffer\b/.test(line)&&/\b(?:where .{0,55}stands?|clarity|clarification)\b/.test(line)
          &&! /\b(?:submitted|counteroffer|final offer)\b/.test(line))ids.unshift('offer-clarification');
      // Preserve the operator's exact named target in the original text. This
      // reports requested/unconfirmed status only; it neither sends nor routes.
      if(/^escalate (?:this |it )?to \S+/.test(line)&&whole.length>line.length+20
          &&/\b(?:hoa|rent|renting|offer|concern)\b/.test(whole))ids.push('escalation-requested');
      if(/\bshowami\b/.test(whole)&&/\b(?:appt|appointment|walkthrough|iwt|visit)\b/.test(whole)
          &&/\bescalat(?:e|ion|ed)\b/.test(line)&&!/\b(?:no show|did not show|didnt show|not completed)\b/.test(whole))ids.push('showami-appointment');
    }
    return [...new Set(ids)].map(id=>catalog.find(m=>m.id===id)).filter(Boolean)
      .map(m=>Object.freeze({...m,matchType:'similar',patternId:'current-call-'+m.id,patternVersion:1}));
  }
  function callFragment(text) {
    const value=String(text||'');
    const role=[...value.matchAll(/(^|\n|[.!?]\s+)(?:(?:an?|the)\s+)?(?:seller|agent|buyer|appraiser|inspector|vendor|neighbor|caller)\b/gi)].at(-1);
    const start=role?role.index+role[1].length:value.lastIndexOf('\n')+1;
    return {text:value.slice(start),start};
  }
  // An authorization is not a call topic. In particular, "post i" must not
  // fall back to propane/post-sale keywords while the operator finishes it.
  const authorizationTail=text=>/(?:^|[\s,;.!?])(?:post(?:\s+(?:i(?:t)?|t(?:h(?:e)?)?(?:\s+n(?:o(?:t(?:e)?)?)?)?))?|send\s+i(?:t)?)[\s.!?]*$/i.test(text);
  function matches(text,context={}) {
    if(authorizationTail(String(text||'')))return [];
    if(['auto','xa-notes','xa-quick-slack'].includes(context.route||'auto')&&typeof text==='string'&&text.length<=12000){
      const part=fragment(text).text,slash=part.match(/(?:^|\s)\/([a-z0-9-]+)$/i),caller=statedCaller(text)?.toLowerCase();
      const scoped=approvedMacros.filter(m=>(!m.caller||m.caller===caller)
        &&((context.route||'auto')==='auto'||m.routes.includes(context.route)));
      const canonical=value=>normalize(value).replace(/\b(?:i|we)\b/g,'').replace(/\s+/g,' ').trim();
      const whole=canonical(callFragment(text).text);
      // Do not re-offer wording already present, or let its smaller fragments
      // take over after the complete template has been typed/inserted.
      if(!slash&&scoped.some(m=>m.kind==='template'&&(' '+whole+' ').includes(' '+canonical(m.starter)+' ')))return [];
      const personal=scoped.map(m=>{
          const query=m.kind==='template'?whole:normalize(part);
          const signal=searchWords(query).filter(word=>word.length>=3&&!learnedRoles.has(word));
          const alias=m.kind==='template'?canonical(m.aliases):normalize(m.aliases),shortcut=normalize(m.shortcut);
          const wording=m.kind==='template'?canonical(m.starter):normalize(m.starter);
          const score=slash?(m.id===slash[1]?1000:m.id.startsWith(slash[1])?500:0)
            :query.length>=8&&signal.length>=1&&shortcut&&shortcut.startsWith(query)?850
            :signal.length>=2&&query.length>=8&&(alias.startsWith(query)||wording.startsWith(query))?(m.kind==='template'?800:700):0;
          return {m,score};
        })
        .filter(hit=>hit.score).sort((a,b)=>b.score-a.score);
      if(personal.length&&(!personal[1]||personal[0].score>personal[1].score))return [personal[0].m];
      if(personal.some(hit=>hit.m.kind==='template'))return []; // Ambiguous complete templates do not pick a fragment instead.
    }
    const direct=keywordMatches(text,context),line=fragment(text).text.trim();
    const contextual=contextualMatches(text,context);
    if(contextual.length)return contextual;
    if(reportedAction(line))return direct.filter(m=>m.kind==='solution');
    // Explicit slash selections and ordinary keywords retain their order.
    // A clear escalation topic outranks accidental solution-prefix hits (e.g.
    // "fo" matching "forwarded"), but never overrides an explicit status report.
    const escalationCue=/\bescalat(?:e|ed|ing|ion|ions)\b/i.test(line);
    if(!recognition||line.includes('/')||(direct.length&&!escalationCue))return direct;
    const caller=statedCaller(text)?.toLowerCase();
    const hits=recognition.recognize(line,{route:context.route,caller});
    if(direct.length&&(!hits.some(hit=>hit.scope==='escalation')||direct.some(m=>m.stage)))return direct;
    return hits.flatMap(hit=>{
      const macro=reasons.find(item=>item.id===hit.macroId&&(!item.caller||item.caller===caller));
      return macro?[Object.freeze({...macro,matchType:'similar',patternId:hit.id,patternVersion:hit.version})]:[];
    });
  }
  function insert(value,start,end,macro,route) {
    // Explicit acceptance changes only the current slash token or shorthand
    // clause. Selections, identifying details and earlier clauses are retained.
    const left=value.slice(0,start);
    const starter=starterFor(macro,left);
    const privateSlash=macro.origin==='approved-learning'&&left.match(/(?:^|\s)(\/[a-z0-9-]*)$/i);
    if(privateSlash){
      const before=value.slice(0,start-privateSlash[1].length),after=value.slice(start);
      return {value:before+starter+after,cursor:before.length+starter.length,effect:'replace'};
    }
    const atEnd=start===end&&start===value.length;
    if(macro.origin==='approved-learning'&&atEnd){
      const part=macro.kind==='template'?callFragment(value):fragment(value),query=normalize(part.text);
      // All approved kinds can finish their literal wording/trigger prefix.
      // Replace only that matched span; keep earlier clauses and identifying
      // lines. Copy approved text verbatim, including case and punctuation.
      if(query&&(normalize(starter).startsWith(query)||normalize(macro.aliases).startsWith(query)
          ||normalize(macro.shortcut).startsWith(query))){
        const next=value.slice(0,part.start)+starter;
        return {value:next,cursor:next.length,effect:'complete'};
      }
    }
    const part=fragment(value),line=part.text;
    const candidates=[starter,starter.replace('their final offer','the final offer')];
    const completion=atEnd&&line.trim()&&!macro.stage
      ? candidates.find(text=>text.toLowerCase().startsWith(line.toLowerCase()+' '))
        ||candidates.find(text=>text.toLowerCase().startsWith(line.toLowerCase())) : null;
    if(completion){
      const next=value+completion.slice(line.length);
      return {value:next,cursor:next.length,effect:'complete'};
    }
    // A meaning-level match need not account for every fact in the clause.
    // Explicit selection therefore ADDS wording; it never rewrites those facts.
    if(macro.matchType==='similar') {
      const next=value+(value&&!/\n$/.test(value)?'\n':'')+starter;
      return {value:next,cursor:next.length,effect:'add'};
    }
    const slash=left.match(/(?:^|\s)(\/[a-z-]*)$/i);
    if(slash) {
      const before=value.slice(0,start-slash[1].length),after=value.slice(start);
      return {value:before+starter+after,cursor:before.length+starter.length,effect:'replace'};
    }
    if(macro.stage&&macro.stage!=='follow-up') {
      const next=value+(value&&!/\n$/.test(value)?'\n':'')+starter;
      return {value:next,cursor:next.length,effect:'add'};
    }
    // Shorthand can replace only its current clause; a paired solution adds
    // to the reason. Selection never infers or runs an external action.
    const shorthand=start===end&&start===value.length&&searchWords(line).length&&directMatch(macro,searchWords(line))
      &&matches(line,{route,retained:true}).some(item=>item.id===macro.id);
    const join=macro.kind==='solution'&&family(line)===macro.family?', ':'\n';
    const next=shorthand?value.slice(0,part.start)+starter
      :value+(value&&!/\n$/.test(value)?join:'')+starter;
    return {value:next,cursor:next.length,effect:shorthand?'replace':'add'};
  }
  function create({input,panel,status,getContext,onEdit,onAvailabilityChange,onMacroUse,onMacroReject,assist,standalone=false}) {
    const doc=input.ownerDocument;
    const anchor=panel.closest('.macro-anchor');
    const idPrefix=standalone?'destination-option-':'request-macro-';
    let items=[],active=-1,snapshot=null,owner=null,dismissed=null,undo=null,rejectedOwner=null;
    const rejected=new Set();
    const binding=c=>JSON.stringify(c);
    let pending=null, directoryStatus='';
    function showDirectoryStatus(message) {
      if(message || status.textContent===directoryStatus)status.textContent=message;
      directoryStatus=message;
    }
    function close() {
      if(pending){clearTimeout(pending.timer);pending.controller.abort();pending=null;}
      if(items[0]?.kind==='employee'||items[0]?.kind==='channel')panel.replaceChildren();
      showDirectoryStatus('');
      if(!panel.hidden)panel.hidden=true;
      items=[];active=-1;snapshot=null;owner=null;
      input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');
    }
    function allowed(c) {return c.enabled&&!input.disabled&&!input.readOnly;}
    function syncAvailability() {
      const enabled=allowed(getContext());
      if(anchor&&anchor.dataset.enabled!==String(enabled)){
        anchor.dataset.enabled=String(enabled);onAvailabilityChange?.();
      }
      if(!enabled){close();status.textContent='';}
      return enabled;
    }
    function rejectSimilar() {
      const c=getContext();
      if(!snapshot||!allowed(c)||owner!==binding(c)||snapshot.value!==input.value
          ||snapshot.start!==input.selectionStart||snapshot.end!==input.selectionEnd){close();return;}
      items.filter(item=>item.matchType==='similar').forEach(item=>rejected.add(item.id));
      items.filter(item=>item.origin==='approved-learning').forEach(item=>onMacroReject?.(item));
      rejectedOwner=owner;close();input.focus({preventScroll:true});
      status.textContent='Hidden for this draft. Your text is unchanged.';
    }
    function paint() {
      panel.replaceChildren();
      const kind=items[0]?.kind, editing=['employee','spelling','channel'].includes(kind);
      panel.dataset.kind=kind||'';
      const category=editing && items.some(item=>item.kind!==kind)?'People and Slack channels':
        {employee:'Opendoor employees',spelling:'Spelling',channel:'Slack channels'}[kind]||'Call macros';
      panel.setAttribute('aria-label',category);
      const similar=items.some(item=>item.matchType==='similar');
      panel.dataset.similar=String(similar);
      const heading=doc.createElement('p');heading.className='macro-heading';heading.textContent=editing
        ?category+' · Tab to insert · Esc to dismiss':similar
        ?items.every(m=>m.kind==='template')?'Complete call template · Tab to insert · Nothing runs · Shift+Esc hides this type'
        :(items.every(m=>m.kind==='reason')?'Similar call type':'Suggested call wording')+' · Tab inserts wording; extra facts are kept · Shift+Esc hides this type'
        :'Suggested wording · Tab to insert · Esc to dismiss';panel.append(heading);
      const list=doc.createElement('div');list.id=idPrefix+'list';list.setAttribute('role','listbox');list.setAttribute('aria-label',category);list.setAttribute('aria-orientation','vertical');
      items.forEach((m,i)=>{
        const button=doc.createElement('button');button.type='button';button.id=idPrefix+m.id;button.setAttribute('role','option');button.setAttribute('aria-selected',String(i===active));button.tabIndex=-1;
        const label=doc.createElement('span');label.textContent=m.label;
        button.addEventListener('pointerdown',e=>e.preventDefault());
        button.addEventListener('click',()=>{if(items[i]===m)accept(i);});list.append(button);
        if(editing){
          const detail=doc.createElement('small');detail.textContent=m.detail;
          button.append(label,detail);return;
        }
        const wording=doc.createElement('span');wording.className='macro-wording';
        // Show the actual insertion, with the current clause's words highlighted.
        // Text nodes only: dictated text is never interpreted as HTML.
        const words=searchWords(fragment(input.value).text);
        const preview=starterFor(m,input.value);
        for(const part of preview.split(/(\s+)/)) {
          const node=doc.createElement(words.some(word=>normalize(part).startsWith(word))?'mark':'span');
          node.textContent=part;wording.append(node);
        }
        button.title=preview;button.setAttribute('aria-label',m.label);
        const field={reason:'Reason',concern:'Concern',solution:'Solution',template:'Complete call'}[m.kind];
        const effect=insert(input.value,input.selectionStart,input.selectionEnd,m,getContext().route).effect;
        const editLabel=effect==='add'?'add wording':'complete typed wording';
        const shortcut=doc.createElement('small');shortcut.textContent=m.origin==='approved-learning'
          ?field+' · approved by you · '+editLabel:m.matchType==='similar'
          ?field+' · reviewed pattern · '+editLabel:m.stage
          ?'Status · '+m.stage+' · /'+m.id:field+' · /'+m.id;button.append(label,wording,shortcut);
      });
      panel.append(list);panel.hidden=false;input.setAttribute('aria-expanded','true');
      if(similar) {
        const dismiss=doc.createElement('button');dismiss.type='button';dismiss.className='macro-dismiss';dismiss.textContent='Not this call type';
        dismiss.title='Shift+Esc: hide this suggestion for the current draft. Does not train or change a workflow.';
        dismiss.setAttribute('aria-keyshortcuts','Shift+Escape');
        dismiss.addEventListener('pointerdown',event=>event.preventDefault());
        dismiss.addEventListener('click',rejectSimilar);
        panel.append(dismiss);
      }
      if(active>=0)input.setAttribute('aria-activedescendant',idPrefix+items[active].id);
      else input.removeAttribute('aria-activedescendant');
    }
    function findDestination(target) {
      const channel=target.channel!==undefined;
      const label=channel?'Slack channels':'Opendoor employees';
      const job={controller:new AbortController()};
      pending=job;
      const current=()=>pending===job && owner===binding(getContext()) && allowed(getContext())
        && doc.activeElement===input && input.value===snapshot.value
        && input.selectionStart===snapshot.start && input.selectionEnd===snapshot.end;
      const hint=()=>items.length+(items.length===1?' match':' matches')+' · ↑↓ to choose · Tab to insert · Esc to dismiss';
      function preview(results){
        if(!current()||!results.length)return;
        if(active>=0){
          // Keep keyboard selection stable as additional channels arrive.
          const ids=new Set(items.map(item=>item.id));
          const extra=results.filter(item=>item.kind==='channel'&&!ids.has(item.id));
          if(!extra.length)return;
          items.push(...extra);
        }else items=results;
        const scroll=panel.querySelector('[role=listbox]')?.scrollTop||0;
        paint();panel.querySelector('[role=listbox]').scrollTop=scroll;
        showDirectoryStatus(hint());
      }
      const warming=assist.warmPeople();
      preview(assist.localOptions(target));
      if(!channel && target.name.length===1){
        const finish=()=>{
          if(!current())return;
          if(warming)preview(assist.localOptions(target));
          if(!items.length)showDirectoryStatus('Type another letter to search Slack.');
          pending=null;
        };
        if(warming)warming.then(finish);else finish();
        return;
      }
      warming?.then(()=>preview(assist.localOptions(target)));
      job.timer=setTimeout(async()=>{
        if(!current()){if(pending===job)close();return;}
        if(!items.length)showDirectoryStatus('Searching '+label+'…');
        try {
          const results=await assist.search(target,job.controller.signal,preview);
          if(warming)await warming;
          if(!current())return;
          const seen=new Set(results.map(m=>m.id));
          preview([...results,...assist.localOptions(target).filter(m=>!seen.has(m.id))]);
          if(!items.length)showDirectoryStatus(channel?'No matching channels. Check the channel name.':'No employee match. Try more of the name or check the spelling.');
        }catch{
          if(current())showDirectoryStatus(items.length?'Showing local matches. Slack search unavailable.':
            (channel?'Channel':'Employee')+' search unavailable. You can still type the full name.');
        }finally{
          if(pending===job){if(!current())close();else pending=null;}
        }
      },channel?230:items.length?180:75);
    }
    function refresh() {
      const c=getContext();
      if(!syncAvailability()||input.selectionStart!==input.selectionEnd||input.selectionStart!==input.value.length){close();return;}
      if(dismissed===binding(c)+'\n'+input.value){close();return;}
      close();
      if(assist){
        if(!standalone && /\bescalat(?:e|ed|ing)?[ \t]*(?:to[ \t]*)?$/i.test(input.value))assist.warmPeople();
        const target=assist.target(input.value,standalone);
        const correction=!target && !standalone && !c.ticket && assist.correction(input.value);
        if(target || correction){
          snapshot={value:input.value,start:input.selectionStart,end:input.selectionEnd};owner=binding(c);
          if(target)findDestination(target);
          else {items=[correction];paint();}
          return;
        }
      }
      if(c.ticket||standalone)return;
      if(rejectedOwner!==binding(c)){rejected.clear();rejectedOwner=binding(c);}
      const slash=/(?:^|\s)\/[a-z0-9-]*$/i.test(input.value);
      items=matches(input.value,c).filter(item=>slash||!rejected.has(item.id)).slice(0,slash?5:3);
      if(!items.length){close();return;}
      active=-1;snapshot={value:input.value,start:input.selectionStart,end:input.selectionEnd};owner=binding(c);paint();
    }
    function accept(i) {
      const c=getContext(),m=items[i];
      if(!m||!snapshot||!allowed(c)||owner!==binding(c)||snapshot.value!==input.value||snapshot.start!==input.selectionStart||snapshot.end!==input.selectionEnd
          ||m.origin==='approved-learning'&&!approvedMacros.some(current=>current.id===m.id&&current.learningVersion===m.learningVersion&&current.starter===m.starter)){close();return;}
      const prior={...snapshot,owner};
      if(['employee','spelling','channel'].includes(m.kind)){
        if(m.kind!=='spelling')assist.picked(m.id);
        const value=input.value.slice(0,m.start)+m.replacement+input.value.slice(m.end);
        const cursor=prior.start+m.replacement.length-(m.end-m.start);
        close();input.value=value;input.focus({preventScroll:true});input.setSelectionRange(cursor,cursor);
        undo={...prior,inserted:value};onEdit(m);
        if(m.kind==='employee')dismissed=binding(c)+'\n'+value;
        status.textContent=({employee:'Name inserted. Nothing sent.',channel:'Channel inserted. Nothing sent.',
          spelling:'Spelling corrected.'}[m.kind])+' Ctrl/⌘+Z to undo.';
        return;
      }
      const next=insert(input.value,snapshot.start,snapshot.end,m,c.route);
      close();input.value=next.value;input.focus({preventScroll:true});input.setSelectionRange(next.cursor,next.cursor);
      undo={...prior,inserted:next.value};onEdit();status.textContent=m.kind==='template'
        ?'Complete call template inserted. Earlier context is kept. Nothing has run. Ctrl/⌘+Z to undo.':next.effect==='complete'
        ?'Call wording completed in place. Earlier context is kept. Nothing has run. Ctrl/⌘+Z to undo.':m.matchType==='similar'
        ?'Call wording added; your original text is kept. Nothing has run. Ctrl/⌘+Z to undo.'
        :m.kind==='solution'
        ?'Solution wording inserted. Keep it only if that is what you did. Nothing has run. Ctrl/⌘+Z to undo.'
        :'Reason inserted. Keep typing what you did, or choose a solution macro. Nothing has run. Ctrl/⌘+Z to undo.';
      if(m.origin==='approved-learning')onMacroUse?.(m);
    }
    input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-controls',idPrefix+'list');input.setAttribute('aria-expanded','false');
    input.addEventListener('input',event=>{undo=null;dismissed=null;status.textContent='';if(!event.isComposing)refresh();else close();});
    input.addEventListener('focus',refresh);
    input.addEventListener('click',refresh);
    input.addEventListener('compositionstart',close);
    input.addEventListener('keydown',event=>{
      if(event.isComposing||event.keyCode===229)return;
      if((event.ctrlKey||event.metaKey)&&!event.shiftKey&&event.key.toLowerCase()==='z'&&undo&&undo.inserted===input.value){
        event.preventDefault();event.stopImmediatePropagation();
        if(undo.owner!==binding(getContext())){undo=null;close();status.textContent='The original macro draft is no longer active. Your text is unchanged.';return;}
        input.value=undo.value;input.setSelectionRange(undo.start,undo.end);undo=null;close();onEdit();status.textContent=standalone?'Selection undone.':'Macro insertion undone.';return;
      }
      if(pending && panel.hidden && event.key==='Tab'&&!event.shiftKey){
        event.preventDefault();event.stopImmediatePropagation();return;
      }
      if(panel.hidden && (pending||directoryStatus) && event.key==='Escape'){
        event.preventDefault();event.stopImmediatePropagation();dismissed=binding(getContext())+'\n'+input.value;close();return;
      }
      if(panel.hidden)return;
      if(!allowed(getContext())||owner!==binding(getContext())){close();if(['Enter','Tab'].includes(event.key)){event.preventDefault();event.stopImmediatePropagation();}return;}
      if(event.key==='Escape'){
        event.preventDefault();event.stopImmediatePropagation();
        if(event.shiftKey&&items.some(item=>item.matchType==='similar')){rejectSimilar();return;}
        dismissed=binding(getContext())+'\n'+input.value;close();return;
      }
      if(event.key==='ArrowDown'||event.key==='ArrowUp'){
        event.preventDefault();event.stopImmediatePropagation();active=(active+(event.key==='ArrowDown'?1:items.length-1)+items.length)%items.length;paint();
        // Scroll only the suggestion reader, never the page or the text box.
        const selected=panel.querySelector('[aria-selected="true"]'),list=selected.parentElement;
        if(selected.offsetHeight>=list.clientHeight||selected.offsetTop<list.scrollTop)list.scrollTop=selected.offsetTop;
        else if(selected.offsetTop+selected.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=selected.offsetTop+selected.offsetHeight-list.clientHeight;
        return;
      }
      if(event.key==='Tab'&&!event.shiftKey){event.preventDefault();event.stopImmediatePropagation();accept(active<0?0:active);return;}
      if(event.key==='Enter'&&!event.shiftKey){
        // Passive predictions must not consume Run. Only an explicitly
        // arrow-selected option turns Enter into an insertion.
        if(active>=0){event.preventDefault();event.stopImmediatePropagation();accept(active);}else close();
      }
    },true);
    doc.addEventListener('pointerdown',event=>{if(!panel.contains(event.target)&&event.target!==input)close();});
    input.addEventListener('blur',close);
    const observer=new MutationObserver(()=>{if(!syncAvailability()||(snapshot&&(owner!==binding(getContext())||input.value!==snapshot.value)))close();});
    observer.observe(doc.querySelector('main')||doc.body,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','disabled']});
    syncAvailability();
    return {close,refresh,destroy(){observer.disconnect();close();}};
  }
  return {catalog,matches,insert,create,setApproved};
});
