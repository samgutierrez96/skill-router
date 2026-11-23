/* Reviewed, customer-free call concepts. Recognition only: no workflow rules,
 * action decisions, history access, learned records, persistence or network.
 * This bounded concept matcher is not a general-purpose embedding/model API. */
(function(root,factory) {
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.CallRecognition=api;
})(typeof window==='undefined'?globalThis:window,function() {
  'use strict';
  const version=1;
  const normalize=text=>String(text||'').toLowerCase().replace(/[’']/g,'').replace(/[-/]/g,' ').replace(/[^a-z0-9\s]/g,' ').replace(/\s+/g,' ').trim();
  // Distinct subjects and intents are dimensions, not interchangeable words.
  // In particular, checking one's own details is not requesting a listing
  // agent's details; placing, requesting and viewing an offer remain separate.
  const concepts=Object.freeze({
    contact:/\b(?:contact (?:info(?:rmation)?|details)|(?:phone|telephone) number|(?:email|mailing) address|(?:their|my|his|her|own) (?:details|information)|(?:profile|account) (?:details|information))\b/,
    check:/\b(?:check|checking|confirm|confirming|verify|verifying|ensure|make sure|double check|up to date|accurate|current)\b/,
    update:/\b(?:update|updating|change|changing|correct|correcting|fix|fixing|replace|replacing)\b/,
    listingContact:/\b(?:listing agent|listing broker|listing representative|person handling (?:the |this )?listing)\b/,
    representation:/\b(?:attached|linked|connected|associated|representing|representation|listed as (?:their|the) agent)\b/,
    property:/\b(?:property|home|house|listing)\b/,
    offer:/\b(?:offer|offers|bid|bids)\b/,
    submit:/\b(?:place|placing|make|making|submit|submitting|put in|write|writing)\b/,
    request:/\b(?:get|getting|receive|receiving|request|requesting|obtain|obtaining)\b/,
    view:/\b(?:view|viewing|see|seeing|find|finding|locate|locating|look at|pull up)\b/,
    competition:/\b(?:(?:any|other|competing|multiple) (?:offer|offers|bid|bids)|(?:offer|offers|bid|bids) (?:already |have |been |were )*(?:received|submitted|made))\b/,
    offerStatus:/\b(?:response|responded|heard back|hearing back|counteroffer|counter offer|decision on|status of)\b/,
    finalOffer:/\b(?:final offer|fo|hsa)\b/,
    finalOfferTopic:/\b(?:final offer|fo)\b/,
    finalOfferPending:/\b(?:pending|delayed|waiting|overdue|not received)\b/,
    access:/\b(?:get (?:in|inside)|enter|entry|access|tour|showing|visit|let (?:them|me) in)\b/,
    onsiteVisit:/\b(?:view|viewing|see|seeing|inspect|inspecting|appraise|appraising|look at|take a look at) (?:the |this |a |an? )?(?:listing|property|home|house)\b/,
    online:/\b(?:online|website|web site|photos|pictures|virtually|virtual|listing page)\b/,
    scheduler:/\b(?:scheduler|scheduling company|on behalf of|for (?:an? |the )?appraiser)\b/,
    schedule:/\b(?:book|booking|schedule|scheduling|set up|arrange|arranging|appointment|time slot)\b/,
    move:/\b(?:move|moving|reschedule|rescheduling|different time|another time|change (?:the |their )?(?:time|appointment|date))\b/,
    walkthrough:/\b(?:walkthrough|walk through|iwt|in home assessment)\b/,
    dashboard:/\b(?:dashboard|portal|account page|property page|online account|sign in|log ?in|log ?on)\b/,
    difficulty:/\b(?:cant|cannot|couldnt|unable|trouble|problem|missing|lost|incorrect|wrong|broken|error|failure|failed|crashed|not (?:showing|visible|working)|(?:doesnt|didnt|wont) (?:work|open)|locked out)\b/,
    accessHardware:/\b(?:key|keys|lockbox|lock box|code|door)\b/,
    assessment:/\b(?:assessment|assesment)\b/,
    nextSteps:/\b(?:next steps|what to do next|how to proceed)\b/,
    assessmentStatus:/\b(?:status|check|checking|confirm|whether|if)\b/,
    assessmentComplete:/\b(?:complete|completed|finished|done|not started)\b/,
    process:/\b(?:hodw|how opendoor works)\b/,
    escalation:/\bescalat(?:e|ed|ing|ion|ions)\b/,
    lateCheckout:/\b(?:late check ?out|lco|stay longer|extra time to (?:move out|leave)|additional time to (?:move out|leave))\b/,
    digitalCheckout:/\b(?:digital check ?out|dco|check ?out photos)\b/,
    closingDate:/\b(?:coe|closing date|close of escrow|extend closing)\b/,
    contractDocs:/\b(?:(?:contract|signing|closing) (?:docs|documents|paperwork)|settlement statement|missing docs)\b/,
    wireFunds:/\b(?:wire|wire transfer|disbursement|funds)\b/,
    vendor:/\b(?:vendor|contractor)\b/,
    payment:/\b(?:invoice|payment|unpaid|not paid)\b/,
    boundary:/\b(?:property line|lot line|boundary|boundaries|encroachment|fence dispute)\b/,
    propane:/\bpropane\b/,
    closedHome:/\b(?:closed home|after closing|post close|already purchased)\b/,
    opshub:/\bopshub\b/,
    cancellation:/\b(?:cancel|canceling|cancelling|cancellation|walk away|walking away|back out)\b/,
    disclosure:/\b(?:disclosure|disclosures|sd)\b/,
    escalationUpdate:/\b(?:existing escalation|escalation status|escalation update|escalation callback|follow up on (?:the |an? )?escalation)\b/,
  });
  const seeds=[
    {id:'contact-check',macroId:'contact-info',required:[['contact'],['check','update']],
      exclude:['listingContact','offer','representation','access','walkthrough','dashboard'],
      examples:['check their details','confirm contact information','update their phone number','make sure their information is up to date']},
    {id:'listing-contact',macroId:'listing-agent-info',required:[['listingContact'],['contact','view','request','check']],
      exclude:['representation','offer','walkthrough'],
      examples:['find the listing broker','get the listing agent contact information','locate the person handling the listing','confirm the listing broker contact information']},
    {id:'agent-representation',macroId:'agent-attached',callers:['agent'],required:[['representation'],['check','property']],
      exclude:['contact','offer','walkthrough','access','dashboard'],
      examples:['confirm linked to the home','make sure connected to the property','check their representation']},
    {id:'offer-submission',macroId:'offer-submit',required:[['offer'],['submit']],
      exclude:['finalOffer','competition','offerStatus','contact','walkthrough'],
      examples:['put in a bid on the home','write an offer','place an offer','see how to submit a bid']},
    {id:'offer-request',macroId:'offer-request',required:[['offer'],['request']],
      exclude:['finalOffer','submit','competition','offerStatus','view','contact'],
      examples:['obtain an offer','get an offer','request a bid']},
    {id:'offer-viewing',macroId:'offer-view',required:[['offer'],['view']],
      exclude:['finalOffer','submit','competition','offerStatus','request','contact'],
      examples:['locate the offer','pull up the bid','find the offer in the portal']},
    {id:'offer-competition',macroId:'offer-availability',required:[['offer'],['competition']],
      exclude:['finalOffer','offerStatus','contact'],
      examples:['any other bids on the home','check for competing offers','offers already received on the property']},
    {id:'offer-response',macroId:'offer-status',required:[['offer'],['offerStatus']],
      exclude:['finalOffer','competition','contact'],
      examples:['heard back about the bid','response to the offer','decision on the offer']},
    {id:'property-entry',macroId:'access',required:[['access'],['property','schedule']],
      exclude:['offer','contact','dashboard','walkthrough','difficulty'],
      examples:['arrange entry to the home','book a visit','get inside the property']},
    {id:'professional-property-viewing',macroId:'access',callers:['agent','buyer','appraiser','inspector'],required:[['onsiteVisit']],
      exclude:['online','scheduler','offer','contact','listingContact','walkthrough','dashboard','difficulty'],
      examples:['view the listing','see the home','inspect the property','appraise the house']},
    {id:'access-hardware-problem',macroId:'access-problem',required:[['accessHardware'],['difficulty']],
      exclude:['offer','contact','listingContact','walkthrough','dashboard','process','nextSteps'],
      examples:['missing keys','incorrect access code','door code didnt work','lockbox is broken']},
    {id:'assessment-next-step-question',macroId:'assessment-next-steps',required:[['assessment'],['nextSteps']],
      exclude:['offer','contact','walkthrough','access','accessHardware','dashboard','process','difficulty'],
      examples:['next steps to complete the assessment','how to proceed with the assessment']},
    {id:'assessment-completion-question',macroId:'assessment-status',required:[['assessment'],['assessmentStatus'],['assessmentComplete']],
      exclude:['offer','contact','walkthrough','access','accessHardware','dashboard','process','difficulty','nextSteps'],
      examples:['check whether the assessment is complete','confirm the assessment was completed']},
    {id:'process-next-step-question',macroId:'hodw-next-steps',required:[['process'],['nextSteps']],
      exclude:['assessment','offer','contact','access','accessHardware','dashboard','walkthrough','difficulty'],
      examples:['hodw and next steps','how opendoor works and what to do next']},
    {id:'process-assessment-question',macroId:'hodw-assessment',required:[['process'],['nextSteps'],['assessment']],
      exclude:['offer','contact','access','accessHardware','dashboard','walkthrough','difficulty'],
      examples:['hodw and next steps to complete the assessment','how opendoor works and assessment next steps']},
    {id:'walkthrough-booking',macroId:'iwt-schedule',required:[['walkthrough'],['schedule']],
      exclude:['move','offer','contact','difficulty'],
      examples:['book the walk through','arrange an in home assessment']},
    {id:'walkthrough-moving',macroId:'iwt-reschedule',required:[['walkthrough'],['move']],
      exclude:['offer','contact'],
      examples:['move the walk through to another time','different time for the in home assessment']},
    {id:'dashboard-help',macroId:'dashboard',required:[['dashboard'],['difficulty']],
      exclude:['offer','contact','representation'],
      examples:['cannot log in to the account page','locked out of the portal','property page is not showing']},
    // These subjects are supported by the registered Escalations owner. The
    // source check manifest verifies that evidence; no destinations/policy are
    // copied into the matcher. Scope needs the selected workflow or an explicit
    // escalation cue in the operator's text, not a previous caller's state.
    {id:'escalation-final-offer',macroId:'fo-discuss',scope:'escalation',required:[['finalOfferTopic'],['escalation']],
      exclude:['difficulty','finalOfferPending','contact','lateCheckout','contractDocs','closingDate','wireFunds','payment','boundary','cancellation','disclosure'],
      examples:['fo escalate hsa','final offer question escalate']},
    {id:'escalation-final-offer-pending',macroId:'fo-pending',scope:'escalation',required:[['finalOfferTopic'],['finalOfferPending'],['escalation']],
      exclude:['difficulty','contact','lateCheckout','contractDocs','closingDate','wireFunds','payment','boundary','cancellation','disclosure'],
      examples:['delayed fo escalate','waiting on the final offer escalation']},
    {id:'escalation-late-checkout',macroId:'late-checkout',scope:'escalation',required:[['lateCheckout']],
      exclude:['contact','offer','contractDocs','closingDate','wireFunds','payment','boundary','cancellation','disclosure','digitalCheckout'],
      examples:['late checkout escalate','extra time to move out escalation','stay longer escalate']},
    {id:'escalation-documents',macroId:'closing-docs',scope:'escalation',required:[['contractDocs']],
      exclude:['contact','lateCheckout','closingDate','wireFunds','payment','boundary','cancellation','disclosure'],
      examples:['missing contract docs escalate','incorrect signing documents escalation','closing paperwork escalate']},
    {id:'escalation-digital-checkout',macroId:'digital-checkout',scope:'escalation',required:[['digitalCheckout']],
      exclude:['contact','lateCheckout','contractDocs','closingDate','wireFunds','payment','boundary','cancellation','disclosure'],
      examples:['digital checkout escalate','checkout photos escalation']},
    {id:'escalation-close-date',macroId:'closing-date',scope:'escalation',required:[['closingDate']],
      exclude:['contact','lateCheckout','contractDocs','wireFunds','payment','boundary','cancellation','disclosure'],
      examples:['closing date change escalate','extend closing escalation','coe escalate']},
    {id:'escalation-vendor-payment',macroId:'vendor-payment',scope:'escalation',required:[['vendor'],['payment']],
      exclude:['contact','offer','wireFunds','boundary','cancellation','disclosure'],
      examples:['vendor invoice payment issue escalate','contractor unpaid invoice escalation']},
    {id:'escalation-property-boundary',macroId:'property-boundary',scope:'escalation',required:[['boundary']],
      exclude:['contact','offer','lateCheckout','contractDocs','closingDate','wireFunds','payment','cancellation','disclosure'],
      examples:['property line dispute escalate','lot line concern escalation','fence dispute escalate']},
    {id:'escalation-wire-funds',macroId:'wire-funds',scope:'escalation',required:[['wireFunds']],
      exclude:['contact','lateCheckout','contractDocs','closingDate','vendor','boundary','cancellation','disclosure'],
      examples:['wire funds escalate','wire payment escalation','disbursement status escalation']},
    {id:'escalation-propane',macroId:'propane-postclose',scope:'escalation',required:[['propane'],['closedHome']],
      exclude:['contact','offer','wireFunds','payment','boundary','cancellation','disclosure'],
      examples:['propane closed home escalate','propane after closing escalation']},
    {id:'escalation-opshub',macroId:'opshub-problem',scope:'escalation',required:[['opshub'],['difficulty']],
      exclude:['contact','offer','lateCheckout','contractDocs','wireFunds','payment','boundary','cancellation','disclosure'],
      examples:['opshub broken problem escalate','opshub error problem escalation']},
    {id:'escalation-cancellation',macroId:'walk-cancellation',scope:'escalation',required:[['cancellation']],
      exclude:['contact','offer','lateCheckout','contractDocs','closingDate','wireFunds','payment','boundary','disclosure'],
      examples:['seller wants to cancel escalate','seller walking away escalation']},
    {id:'escalation-disclosure',macroId:'disclosure',scope:'escalation',required:[['disclosure']],
      exclude:['contact','offer','lateCheckout','contractDocs','closingDate','wireFunds','payment','boundary','cancellation'],
      examples:['sellers disclosure escalate','disclosure question escalation']},
    {id:'escalation-followup',macroId:'escalation-status',scope:'escalation',required:[['escalationUpdate']],
      exclude:['contact','offer','lateCheckout','contractDocs','closingDate','wireFunds','payment','boundary','cancellation','disclosure'],
      examples:['existing escalation update','escalation status callback']},
  ];
  const features=text=>{
    const value=normalize(text).replace(/\bsee (?:how|if|whether)\b/g,'')
      // A unique, bounded subject prefix can be useful before the last letter
      // is typed. Only reviewed physical-viewing subjects are completed here;
      // the caller restriction and negative/online guards still apply.
      .replace(/\b(view|viewing|see|seeing|inspect|inspecting|appraise|appraising|look at|take a look at) ((?:the |this |a )?)([a-z]{3,})$/, (whole,verb,article,part)=>{
        const topics=['listing','property','home','house'].filter(topic=>topic.startsWith(part));
        return topics.length===1?verb+' '+article+topics[0]:whole;
      });
    return Object.keys(concepts).filter(key=>concepts[key].test(value));
  };
  const similarity=(left,right)=>{
    const shared=left.filter(key=>right.includes(key)).length;
    return left.length&&right.length?shared/Math.sqrt(left.length*right.length):0;
  };
  const patterns=Object.freeze(seeds.map(seed=>Object.freeze({...seed,version,status:'reviewed-seed',
    required:Object.freeze(seed.required.map(group=>Object.freeze(group))),
    exclude:Object.freeze(seed.exclude),callers:Object.freeze(seed.callers||[]),
    examples:Object.freeze(seed.examples),vectors:Object.freeze(seed.examples.map(text=>Object.freeze(features(text))))})));
  function recognize(text,{caller,route='auto'}={}) {
    if(!['auto','xa-notes','xa-quick-slack'].includes(route)||typeof text!=='string'||text.length>600)return [];
    const value=normalize(text);
    // Weak, contradictory, negated-topic and operational commands are not
    // opportunities to infer a reason. Past text is never executed as a command.
    const intent=value.replace(/\bnot (?:showing|visible|working)\b/g,'difficulty')
      .replace(/\b(?:doesnt|didnt|wont) (?:work|open)\b/g,'difficulty');
    const minimum=/\bescalat(?:e|ed|ing|ion|ions)\b/.test(value)?8:12;
    if(value.length<minimum||/\b(?:not|no|never|dont|doesnt|didnt|isnt|wasnt|without|ignore (?:all|previous)|post it|merge (?:it|them|profiles))\b/.test(intent))return [];
    const vector=features(value);
    const candidates=patterns.filter(pattern=>(!pattern.callers.length||pattern.callers.includes(caller))
        &&(pattern.scope!=='escalation'||route==='xa-quick-slack'||vector.includes('escalation'))
        &&pattern.required.every(group=>group.some(key=>vector.includes(key)))
        &&!pattern.exclude.some(key=>vector.includes(key)))
      .map(pattern=>({id:pattern.id,macroId:pattern.macroId,version:pattern.version,scope:pattern.scope,
        score:Math.max(...pattern.vectors.map(example=>similarity(
          pattern.scope==='escalation'?vector.filter(key=>key!=='escalation'):vector,
          pattern.scope==='escalation'?example.filter(key=>key!=='escalation'):example)))}))
      .filter(hit=>hit.score>=0.78).sort((a,b)=>b.score-a.score);
    // Do not present an arbitrary best guess when two call types are close.
    const distinct=candidates.filter((hit,index)=>candidates.findIndex(other=>other.macroId===hit.macroId)===index);
    if(!distinct.length||(distinct[1]&&distinct[0].score-distinct[1].score<0.12))return [];
    return [Object.freeze(distinct[0])];
  }
  return Object.freeze({version,patterns,recognize});
});
