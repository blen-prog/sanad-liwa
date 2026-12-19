// Explicit opt-in: creates two anonymous Auth users and a cancelled test booking.
// Never run against a production project without approval.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
if (process.env.SANAD_LIVE_TEST !== '1') throw Error('Set SANAD_LIVE_TEST=1 to opt in.');
const config = await readFile(new URL('../dist/config.js',import.meta.url),'utf8');
const url = config.match(/https:\/\/[a-z0-9]+\.supabase\.co/)[0];
const key = config.match(/sb_publishable_[A-Za-z0-9_-]+/)[0];
async function call(path,body,token) {
  const response=await fetch(url+path,{method:'POST',headers:{
    apikey:key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})
  },body:JSON.stringify(body),signal:AbortSignal.timeout(20000)});
  return {status:response.status,ok:response.ok,data:await response.json()};
}
async function rpc(name,body,token) {return call('/rest/v1/rpc/'+name,body,token);}
const a=await call('/auth/v1/signup',{});
const b=await call('/auth/v1/signup',{});
assert(a.ok && b.ok && a.data.access_token && b.data.access_token,'Anonymous sign-in failed');
const at=a.data.access_token,bt=b.data.access_token;
const snapshot=token=>rpc('sanad_snapshot',{p_desk:false},token);
const change=(action,data,token)=>rpc('sanad_change',{p_action:action,p_data:data},token);
const initial=await snapshot(at);
assert(initial.ok);
// Choose an unused window from the current inventory.
let slot;
for(const chair of initial.data.chairs.filter(c=>c.state==='ready')) {
  for(let start=540;start<1260;start+=15) {
    if(!initial.data.busy.some(x=>x.id===chair.id&&x.start<start+15&&x.end>start)) {
      slot={id:chair.id,start,end:start+15}; break;
    }
  }
  if(slot) break;
}
assert(slot,'No free test window');
const [first,second]=await Promise.all([change('book',slot,at),change('book',slot,bt)]);
assert.equal(Number(first.ok)+Number(second.ok),1,'Exactly one overlapping booking must succeed');
const winner=first.ok?at:bt, loser=first.ok?bt:at;
const reference=(first.ok?first:second).data.reference;
try {
  const other=await snapshot(loser);
  assert(!other.data.loans.some(x=>x.reference===reference),'Private booking leaked');
  assert(other.data.busy.some(x=>x.id===slot.id&&x.start===slot.start),'Busy interval missing');
  assert(!(await rpc('sanad_snapshot',{p_desk:true},loser)).ok,'Guest desk access');
  assert(!(await change('collected',{reference,before:'reserved'},loser)).ok,'Guest staff write');
  assert(!(await change('cancelled',{reference,before:'reserved'},loser)).ok,'Cross-user cancellation');
  assert.equal((await rpc('sanad_claim_staff',{},loser)).data,false,'Anonymous staff claim');
} finally {
  const cancelled=await change('cancelled',{reference,before:'reserved'},winner);
  assert(cancelled.ok,'Test booking cancellation failed');
}
console.log('Live anonymous sessions, booking conflict, privacy, staff denial and cancellation passed.');
