import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source=await readFile(new URL('../dist/sync.js',import.meta.url),'utf8');
async function setup({claim=true,signupSession=false}={}) {
  const elements=new Map(), calls=[];
  const element=id=>{
    if(!elements.has(id)) elements.set(id,{
      dataset:{},hidden:false,value:'',textContent:'',querySelectorAll:()=>[{},{}],
      reset(){},querySelector:()=>({})
    });
    return elements.get(id);
  };
  const client={
    auth:{
      getSession:async()=>({data:{session:null}}),
      signInWithPassword:async data=>{calls.push(['signin',data.email]);return {error:null};},
      signUp:async data=>{calls.push(['signup',data.email]);return {data:{session:signupSession},error:null};},
      signOut:async()=>({error:null})
    },
    rpc(name,params) {
      return {abortSignal:async()=>{
        calls.push([name,params]);
        if(name==='sanad_claim_staff') return {data:claim,error:null};
        return {data:{desk:params.p_desk,chairs:[],loans:[],offers:[],busy:[]},error:null};
      }};
    }
  };
  const context={
    window:{SANAD_CONFIG:{url:'https://vhjuoyfayibikpptbjgx.supabase.co',publishableKey:'sb_publishable_testkey'},
      supabase:{createClient:()=>client},addEventListener(){}},
    document:{querySelector:()=>({}),hidden:false},
    location:{hash:'#staff',origin:'http://localhost',pathname:'/',search:''},
    history:{replaceState(){}}, URL, URLSearchParams, AbortSignal, setInterval(){},
    $:element,t:(a)=>a,db:{},render(){},renderDonations(){},renderDonorReward(){},showPage(){},reserve:{}
  };
  vm.createContext(context);
  vm.runInContext(source+'\nattachBackend();',context);
  await new Promise(resolve=>setImmediate(resolve));
  element('staff-email').value='staff@example.com';
  element('staff-password').value='example-password';
  return {element,calls,submit:mode=>element('login-form').onsubmit({
    preventDefault(){},currentTarget:element('login-form'),submitter:{value:mode}
  })};
}
test('verified sign-in requires a successful server claim',async()=>{
  const app=await setup();
  await app.submit('signin');
  assert(app.calls.some(([name])=>name==='sanad_claim_staff'));
  assert(app.calls.some(([name,p])=>name==='sanad_snapshot'&&p?.p_desk===true));
});
test('failed claim keeps staff locked',async()=>{
  const app=await setup({claim:false});
  await app.submit('signin');
  assert.match(app.element('login-status').textContent,/Access denied/);
  assert(!app.calls.some(([name,p])=>name==='sanad_snapshot'&&p?.p_desk===true));
});
test('activation waits for verification when no session is returned',async()=>{
  const app=await setup();
  await app.submit('activate');
  assert(app.calls.some(([name])=>name==='signup'));
  assert.match(app.element('login-status').textContent,/verification/);
  assert(!app.calls.some(([name])=>name==='sanad_claim_staff'));
});
