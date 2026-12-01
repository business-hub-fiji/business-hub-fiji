const {test}=require('node:test'),a=require('node:assert/strict'),c=require('../lib/bookings.cjs');let ids=0;const now='2026-11-28T00:00:00.000Z',ctx={now,id:()=> 'booking-'+(++ids)},base={action:'booking_create',requestId:'request-000000000001',contactPermission:true,customer:'Test',email:'test@example.test',service:'Consultation',resource:'Main',start:'2026-11-30T00:00:00.000Z',end:'2026-11-30T01:00:00.000Z'};
function create(raw={}){return c.execute(c.empty(),{...base,...raw},ctx)}
test('booking creation needs permission, safe email and future dates; replay cannot change input',()=>{for(const raw of [{contactPermission:false},{email:'x\nBcc:x@test.com'},{start:'2026-11-27T00:00:00.000Z'},{end:base.start}])a.throws(()=>create(raw));let r=create();a.equal(r.result.booking.status,'Awaiting customer verification');a.equal(r.result.booking.nonce,undefined);a.equal(c.execute(r.state,base,ctx).result.repeated,true);a.throws(()=>c.execute(r.state,{...base,customer:'Other'},ctx),/already used/);a.equal(c.due(r.state.bookings[0],now)[0].kind,'invitation');});
test('customer verification, owner confirmation and reminders have separate states',()=>{let r=create(),b=r.state.bookings[0];a.throws(()=>c.execute(r.state,{action:'booking_confirm',id:b.id,version:1,requestId:'confirm-0000000001'},ctx),/verify/);r=c.verify(r.state,b.id,true,now,true);b=r.state.bookings[0];a.equal(b.status,'Requested');r=c.execute(r.state,{action:'booking_confirm',id:b.id,version:b.version,requestId:'confirm-0000000002'},ctx);b=r.state.bookings[0];a.equal(b.status,'Confirmed');a.equal(b.events.filter(e=>e.kind.startsWith('reminder')).length,2);a.deepEqual(c.due(b,now).map(e=>e.kind),['confirmation']);a.deepEqual(c.due(b,'2026-11-29T00:00:00.000Z').map(e=>e.kind),['confirmation','reminder-24']);});
test('reminders are optional and stale or overlapping confirmations fail',()=>{let r=create(),id=r.state.bookings[0].id;r=c.verify(r.state,id,true,now,false);r=c.execute(r.state,{action:'booking_confirm',id,version:2,requestId:'confirm-0000000003'},ctx);a.equal(r.state.bookings[0].events.filter(e=>e.kind.startsWith('reminder')).length,0);a.throws(()=>c.execute(r.state,{action:'booking_cancel',id,version:1,requestId:'cancel-00000000001'},ctx),/changed/);let second=c.execute(r.state,{...base,requestId:'request-000000000002'},ctx),id2=second.result.booking.id;second=c.verify(second.state,id2,true,now,true);a.throws(()=>c.execute(second.state,{action:'booking_confirm',id:id2,version:2,requestId:'confirm-0000000004'},ctx),/already booked/);});
test('cancellation suppresses reminders and sends only eligible cancellation notice',()=>{let r=create(),id=r.result.booking.id;r=c.verify(r.state,id,true,now,true);r=c.execute(r.state,{action:'booking_confirm',id,version:2,requestId:'confirm-0000000005'},ctx);r=c.execute(r.state,{action:'booking_cancel',id,version:3,requestId:'cancel-00000000002'},ctx);a.deepEqual(c.due(r.state.bookings[0],'2026-11-29T23:00:00.000Z').map(e=>e.kind),['cancellation']);});
test('uncertain sends are not requeued and invitations stop after requested start',()=>{const r=create(),b=r.state.bookings[0];b.events[0].state='uncertain';a.equal(c.due(b,now).length,0);b.events[0].state='queued';a.equal(c.due(b,'2026-12-01T00:00:00.000Z').length,0);a.throws(()=>c.verify(r.state,b.id,true,'2026-12-01T00:00:00.000Z'),/expired/);});
const vm=require('node:vm'),fs=require('node:fs'),crypto=require('node:crypto');
function backend(){const state=create().state,db={sheet:{},rows:[{row:2,ref:'A',state}]};let sends=0,fail=false;const sandbox={BookingCore:c,Date:class extends Date{constructor(...args){super(...(args.length?args:[now]));}},console,EMAIL_RE:/^[^\s@]+@[^\s@]+\.[^\s@]+$/,PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==='BHF_BOOKING_ENABLED'?'1':'test-secret'})},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},Utilities:{base64Encode:v=>Buffer.from(v,'utf8').toString('base64'),base64EncodeWebSafe:b=>Buffer.from(b).toString('base64url'),computeHmacSha256Signature:(v,k)=>crypto.createHmac('sha256',k).update(v).digest()},session_:t=>t==='owner-a'?'A':t==='owner-b'?'B':'',findShop_:ref=>({ref}),cell_:(shop,key)=>key==='Email'?'owner@example.test':'Test Business',MailApp:{getRemainingDailyQuota:()=>20,sendEmail:()=>{sends++;if(fail)throw Error('Unknown send outcome')}}};vm.createContext(sandbox);vm.runInContext(fs.readFileSync('apps-script/Bookings.gs','utf8'),sandbox);db.sheet={getLastColumn:()=>101,getMaxColumns:()=>101,getRange:(row,col,height,width)=>({setValues:values=>{db.rows.find(x=>x.row===row).state=JSON.parse(Buffer.from(values[0].join(''),'base64').toString('utf8'));}})};sandbox.bookingRows_=()=>({sheet:db.sheet,rows:JSON.parse(JSON.stringify(db.rows))});sandbox.bookingMail_=()=>sandbox.MailApp.sendEmail();return {sandbox,db,get sends(){return sends},set fail(v){fail=v}}}
test('backend owner authentication isolates businesses and rejects invalid private links',()=>{const h=backend(),s=h.sandbox;a.equal(s.bookingDispatch_({action:'booking_list',token:'bad'}).expired,true);a.equal(s.bookingDispatch_({action:'booking_list',token:'owner-b'}).bookings.length,0);a.equal(s.bookingDispatch_({action:'booking_list',token:'owner-a'}).bookings.length,1);const b=h.db.rows[0].state.bookings[0];a.equal(s.bookingDispatch_({action:'booking_customer_get',id:b.id,key:'wrong'}).ok,false);const r=s.bookingDispatch_({action:'booking_customer_get',id:b.id,key:s.bookingKey_(b,'A')});a.equal(r.ok,true);a.equal(r.booking.email,undefined);a.equal(r.booking.customer,undefined);a.equal(r.booking.nonce,undefined);});
test('mail worker never automatically duplicates an accepted or uncertain email',()=>{for(const fail of [false,true]){const h=backend();h.fail=fail;h.sandbox.processBookingEmails();h.sandbox.processBookingEmails();a.equal(h.sends,1);a.equal(h.db.rows[0].state.bookings[0].events[0].state,fail?'uncertain':'sent');}});

// Exercise UTF-8/base64 storage, rather than a character-count approximation.
function encodedSize(state){return Buffer.from(JSON.stringify(state),'utf8').toString('base64').length;}
function fillRow(state,target){state.requests[0].signature='';const size=Buffer.from(JSON.stringify(state),'utf8').toString('base64').length;const bytes=Math.max(0,Math.floor((target-size)*3/4));state.requests[0].signature='界'.repeat(Math.floor(bytes/3))+'x'.repeat(bytes%3);return state;}
function addTenant(h,ref,state=create().state){h.db.rows.push({row:h.db.rows.length+2,ref,state});}
test('replay signatures retain only bounded booking fields and ignore padding and key order',()=>{
 const padded={...base,padding:'界'.repeat(5000)},r=create(padded);
 a.ok(r.state.requests[0].signature.length<1000);
 a.equal(r.state.requests[0].signature.includes('界'),false);
 a.equal(c.execute(r.state,Object.fromEntries(Object.entries(base).reverse()),ctx).result.repeated,true);
 a.throws(()=>c.execute(r.state,{...base,service:'Changed'},ctx),/already used/);
});
test('legacy padded replay signatures remain usable and still reject changed booking details',()=>{
 const r=create();r.state.requests[0].signature=JSON.stringify({...base,padding:'界'.repeat(5000)});
 a.equal(c.execute(r.state,base,ctx).result.repeated,true);
 a.throws(()=>c.execute(r.state,{...base,email:'other@example.test'},ctx),/already used/);
});
test('new writes reserve encoded space for every pending email transition',()=>{
 const h=backend(),s=h.sandbox,state=fillRow(create().state,4000000);
 a.ok(encodedSize(state)<=4000000);
 a.throws(()=>s.bookingWrite_(h.db.sheet,2,'A',state),/storage is full/);
 const roomy=fillRow(create().state,3999000);
 s.bookingWrite_(h.db.sheet,2,'A',roomy);
 h.fail=true;s.processBookingEmails();s.processBookingEmails();
 a.equal(h.sends,1);a.equal(h.db.rows[0].state.bookings[0].events[0].state,'uncertain');
});
test('a legacy full tenant cannot block later invitations, confirmations or reminders on any run',()=>{
 const h=backend();h.db.rows[0].state=fillRow(create().state,4000000);
 for(const kind of ['invitation','confirmation','reminder-24']){
  const state=create().state,b=state.bookings[0];b.events[0].kind=kind;
  if(kind!=='invitation'){b.status='Confirmed';b.verified=true;b.reminders=true;}
  addTenant(h,kind,state);
 }
 a.doesNotThrow(()=>h.sandbox.processBookingEmails());
 a.equal(h.sends,3);a.equal(h.db.rows[0].state.bookings[0].events[0].state,'queued');
 a.doesNotThrow(()=>h.sandbox.processBookingEmails());a.equal(h.sends,3);
});
test('post-send persistence failures do not block later tenants or resend claimed jobs',()=>{
 const h=backend();addTenant(h,'B');const write=h.sandbox.bookingWrite_;
 h.sandbox.bookingWrite_=(sh,row,ref,state,...rest)=>{if(ref==='A'&&state.bookings[0].events[0].state==='sent')throw Error('Storage unavailable');return write(sh,row,ref,state,...rest);};
 a.doesNotThrow(()=>h.sandbox.processBookingEmails());a.equal(h.sends,2);
 a.equal(h.db.rows[0].state.bookings[0].events[0].state,'sending');
 h.sandbox.processBookingEmails();a.equal(h.sends,2);
});

test('reservation covers all future jobs as well as the next due job',()=>{
 const h=backend(),state=create().state,b=state.bookings[0];
 b.events=Array.from({length:20},(_,i)=>({...b.events[0],id:'event-'+i,due:base.start}));
 fillRow(state,3999000);
 // The real row fits and any single transition fits, but the complete queue needs more room.
 a.ok(encodedSize(state)<4000000);
 a.throws(()=>h.sandbox.bookingWrite_(h.db.sheet,2,'A',state),/storage is full/);
});
test('a claim committed before a storage exception is not automatically retried',()=>{
 const h=backend();addTenant(h,'B');const write=h.sandbox.bookingWrite_;
 h.sandbox.bookingWrite_=(sh,row,ref,state,...rest)=>{write(sh,row,ref,state,...rest);if(ref==='A')throw Error('Response lost after commit');};
 h.sandbox.processBookingEmails();a.equal(h.sends,1);
 a.equal(h.db.rows[0].state.bookings[0].events[0].state,'sending');
 h.sandbox.processBookingEmails();a.equal(h.sends,1);
});
test('the Apps Script and Node booking cores stay identical',()=>{
 a.equal(fs.readFileSync('apps-script/BookingCore.gs','utf8'),fs.readFileSync('lib/bookings.cjs','utf8'));
});
