// Synthetic checks for the approved Zendesk macro panel. No state, model,
// connector or browser imports: the panel must stay a read-only look-up.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const lib=createRequire(import.meta.url)('../macro-library.js');

const library={
  available:true,generated:'2026-11-20',
  counts:{SMS:2,Email:1,total:3},
  macros:[
    {id:'sms-closing-timeline',channel:'SMS',category:'Seller::Closing Timeline',name:'Closing Timeline',
     action:'Update',text:'Hello {{ticket.requester.first_name}}, sellers choose a closing date 14 to 60 days out.\n\nRight now, due to the holidays, the earliest closing date we can offer is in January.',
     flags:[],temporary:true,expires_note:'Holiday closing window'},
    {id:'sms-lockbox',channel:'SMS',category:'Access::Agent',name:'Lockbox Code/Agent Access Issue',
     action:'Update',text:'Use the code in the lockbox, [lockbox code], to access the keys.',flags:['needs a value before use: [lockbox code]']},
    {id:'email-fees',channel:'Email',category:'Support::Seller ::Fees',name:'Seller::Fees',
     action:'Update',text:'Our service charge is variable.',flags:[]},
    {id:'empty-one',channel:'SMS',category:'',name:'Blank',action:'Create',text:'   ',flags:[]},
  ],
};

// Build -----------------------------------------------------------------
const idx=lib.index(library);
assert.equal(idx.available,true);
assert.equal(idx.macros.length,3,'Blank text is not a usable macro');
assert.equal(idx.generated,'2026-11-20');
assert.deepEqual(lib.index({available:false,reason:'none yet',macros:[]}),{available:false,reason:'none yet',generated:'',counts:{},macros:[]});

// The input is reference data and must not be mutated -------------------
const snapshot=JSON.stringify(library);
lib.index(library);lib.search(idx,'lockbox');lib.categories(idx);
assert.equal(JSON.stringify(library),snapshot,'Lookups never write to the library');

// Search ranking --------------------------------------------------------
assert.equal(lib.search(idx,'closing timeline')[0].name,'Closing Timeline','A name match leads');
assert.equal(lib.search(idx,'lockbox')[0].name,'Lockbox Code/Agent Access Issue');
assert.deepEqual(lib.search(idx,'seller fees').map(m=>m.name),['Seller::Fees'],'Every term must match somewhere');
assert.equal(lib.search(idx,'a phrase nobody wrote').length,0);
assert.equal(lib.search(idx,'').length,3);
assert.equal(lib.search(idx,'',{channel:'Email'}).length,1);
assert.equal(lib.search(idx,'',{category:'Seller::Closing Timeline'}).length,1);
assert.equal(lib.search(idx,'',{channel:'Canned Response'}).length,0);

// Surfacing what needs a human ------------------------------------------
const lockbox=lib.search(idx,'lockbox')[0];
assert.equal(lib.needsValue(lockbox),true,'A macro with a fill-in must say so');
assert.equal(lib.needsValue(lib.search(idx,'closing timeline')[0]),false);
assert.match(lib.flagLabel('needs a value before use: [lockbox code]'),/^Needs a value: \[lockbox code\]$/);
assert.equal(lib.flagLabel('long for SMS (483 chars)'),'Long for SMS (483 chars)');

const temporary=lib.search(idx,'closing timeline')[0];
assert.equal(temporary.temporary,true);
assert.equal(temporary.expiresNote,'Holiday closing window','A seasonal macro carries its removal note');

// Verbatim copy: the panel never rewrites approved wording --------------
const approved=lockbox.text;
assert.equal(lib.copyPayload(lockbox),approved);
assert.equal(lib.copyPayload({text:'  spaced  '}),'  spaced  ');
assert.match(lib.preview(lockbox),/\[lockbox code\]/,'Placeholders stay visible in the preview');
assert.ok(lib.preview({text:'x'.repeat(400)}).length<=140);

// Categories -------------------------------------------------------------
assert.deepEqual(lib.categories(idx).map(c=>c.path),['Access::Agent','Seller::Closing Timeline','Support::Seller ::Fees']);

// No action surface ------------------------------------------------------
assert.deepEqual(Object.keys(lib).sort(),
  ['CHANNELS','categories','copyPayload','flagLabel','index','mount','needsValue','preview','search'],
  'The macro panel exposes lookups only - no send, post or submit entry point');
assert.deepEqual([...lib.CHANNELS],['All','SMS','Email','Canned Response']);

// Mount is inert without a host element ---------------------------------
assert.equal(lib.mount({fetch(){throw new Error('no fetch expected');}},{getElementById(){return null;}}),null,
  'No host element means no work and no network call');
console.log('macro library checks passed');
