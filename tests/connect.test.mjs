import {verify,project} from '../connect.mjs';
import assert from 'node:assert/strict';
const key='sb_publishable_exampleTestValue';
let requests=0;
function api(opts={}) {
  return async(url,init)=>{
    requests++;
    assert.equal(url,project+'/rest/v1/rpc/sanad_snapshot');
    assert.equal(init.method,'POST');
    assert.equal(init.headers.apikey,key);
    const desk=JSON.parse(init.body).p_desk;
    if(opts.failure) return new Response('unavailable',{status:503});
    if(desk && !opts.open) return Response.json({code:'42501'},{status:403});
    return Response.json({desk,chairs:[{id:'LW-001'}],loans:opts.leak?[{}]:[],busy:[],offers:[],metrics:{}});
  };
}
await assert.rejects(verify('sb_secret_never-use-this',api()),/publishable/);
assert.equal(requests,0);
assert.equal(await verify(key,api()),1);
await assert.rejects(verify(key,api({open:true})),/rejects/);
await assert.rejects(verify(key,api({leak:true})),/privacy/);
await assert.rejects(verify(key,api({failure:true})),/503/);
console.log('PASS: 5 offline API preflight tests with synthetic responses');
