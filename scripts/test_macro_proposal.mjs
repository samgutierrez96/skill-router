// Synthetic checks for the macro proposal builder. No sends, no state, no network.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const prop=createRequire(import.meta.url)('../macro-proposal.js');

const good={name:'Seller::appraisal access',channel:'SMS',category:'Seller::Appraisal',
  scenario:'Seller asks how the appraiser will get in',ticket:'12345678',
  text:'Hi {{ticket.requester.first_name}}, the appraiser will use the keypad code we send before the visit.',
  why:'Three sellers asked this week'};

const ok=prop.validate(good);
assert.equal(ok.ok,true,JSON.stringify(ok.errors));
assert.equal(prop.validate({}).ok,false);
assert.equal(prop.validate({}).errors.length,6,'Every missing field is named');
assert.match(prop.validate({...good,channel:'Carrier pigeon'}).errors.join(' '),/SMS, Email or Canned Response/);
assert.match(prop.validate({...good,text:'Pay [TBD] now'}).errors.join(' '),/Replace the placeholder/);
assert.match(prop.validate({...good,text:'x'.repeat(prop.MAX_TEXT+1)}).errors.join(' '),/long for a macro/);

// Duplicate guard --------------------------------------------------------
const idx={macros:[
  {name:'Closing Timeline',channel:'SMS',category:'Seller::Closing Timeline',text:'sellers choose their own closing date as soon as 14 days and as far out as 60 days'},
  {name:'Survey Not Available',channel:'SMS',category:'Buyer::Survey',text:'we do not have the property lines for this home'},
]};
assert.equal(prop.checkAgainst(idx,{name:'Closing Timeline',text:'anything'})[0].sameName,true);
assert.ok(prop.checkAgainst(idx,{name:'Something else',text:'sellers choose their own closing date as soon as 14 days'}).length>0,'Overlapping wording is caught');
assert.equal(prop.checkAgainst(idx,good).length,0,'A genuinely new proposal passes');
assert.equal(prop.checkAgainst({macros:[]},good).length,0);

// The proposal message is lead-ready and states the gate ------------------
const msg=prop.toProposalMessage(good);
assert.match(msg,/Macro proposal for review/);
assert.match(msg,/Name: Seller::appraisal access/);
assert.match(msg,/From ticket: 12345678/);
assert.match(msg,/nothing is available to agents until then\./i,'The message must not imply the macro is live');
assert.doesNotMatch(msg,/\[TBD\]/);

// Sheet row: tab separated, Create action, no stray tabs ------------------
const row=prop.toSheetRow({...good,text:'Line one\nLine two\twith tab'});
const [head,body]=row.split('\n');
assert.equal(head.split('\t').length,7);
assert.equal(body.split('\t').length,7,'Tabs inside the wording would break the row');
assert.equal(body.split('\t')[3],'Create');
assert.equal(body.split('\t')[4],'Seller::appraisal access');
assert.match(body,/Line one Line two with tab/);

// Mount is inert without the form ----------------------------------------
assert.equal(prop.mount({fetch(){throw new Error('no fetch expected');}},{getElementById(){return null;}}),null);
assert.deepEqual(Object.keys(prop).sort(),
  ['MAX_TEXT','checkAgainst','mount','similar','toProposalMessage','toSheetRow','validate'],
  'The proposal surface drafts text only - no send or approve entry point');
console.log('macro proposal checks passed');
