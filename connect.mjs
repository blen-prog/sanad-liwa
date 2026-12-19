// Run from a terminal with Node 20 or later. Requires only the public browser key.
// Direct access to this one project. No personal access tokens or database passwords.
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export const project = 'https://vhjuoyfayibikpptbjgx.supabase.co';
const file = new URL('dist/config.js',import.meta.url);

export async function verify(key, fetchImpl=fetch) {
  if (!/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(key)) {
    throw Error('Enter only a Supabase publishable key beginning sb_publishable_.');
  }
  const snapshot = desk => fetchImpl(project+'/rest/v1/rpc/sanad_snapshot',{
    method:'POST', headers:{apikey:key,'Content-Type':'application/json'},
    body:JSON.stringify({p_desk:desk}),redirect:'error',signal:AbortSignal.timeout(12000)
  });
  const res = await snapshot(false);
  if (!res.ok) throw Error('Public inventory unavailable (HTTP '+res.status+'). Check the migration, project key and Data API.');
  const view = await res.json();
  if (view.desk !== false || !Array.isArray(view.chairs) || !view.chairs.length ||
      !Array.isArray(view.busy) || !Array.isArray(view.loans) || view.loans.length ||
      !Array.isArray(view.offers) || view.offers.length || !view.metrics) {
    throw Error('The public inventory did not pass its format or privacy checks.');
  }
  const denied = await snapshot(true);
  if (![401,403].includes(denied.status) || (await denied.json()).code !== '42501') {
    throw Error('Unable to verify that the staff dashboard rejects guest access.');
  }
  return view.chairs.length;
}

async function main() {
  const prompt = createInterface({input:stdin,output:stdout});
  let key;
  try { key=(await prompt.question('SANAD publishable key (sb_publishable_ only): ')).trim(); }
  finally { prompt.close(); }
  const n=await verify(key);
  const existing=await readFile(file,'utf8');
  if (!existing.includes('window.SANAD_CONFIG')) throw Error('Unrecognized configuration file.');
  const tmp = new URL('dist/config.js.new',import.meta.url);
  const config = JSON.stringify({url:project,publishableKey:key},null,2);
  await writeFile(tmp,'// Public browser configuration only.\nwindow.SANAD_CONFIG = '+config+';\n',{flag:'wx'});
  await rename(tmp,file);
  console.log('Connected to the SANAD API. '+n+' chairs found. Guest desk access denied. Refresh the site and test staff and guest sessions.');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(err=>{ console.error('No configuration change. '+err.message); process.exitCode=1; });
}
