import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const context=vm.createContext({TextEncoder});
for(const file of ['qrcode-generator.js','qr.js']) {
  vm.runInContext(await readFile(new URL('../dist/'+file,import.meta.url),'utf8'),context);
}
function canvas() {
  let draws=0;
  return {width:0,height:0,getContext:()=>({fillRect(){draws++;}}),draws:()=>draws};
}
test('short and long passport URLs produce QR canvases',()=>{
  const short=canvas(),long=canvas();
  assert(context.drawPassportQR(short,'https://example.com/#passport/LW-001'));
  assert(context.drawLongPassportQR(long,'https://example.com/'+('x'.repeat(150))+'#passport/LW-D123'));
  assert(short.draws()>0 && long.draws()>0);
  assert.equal(long.width,long.height);
});
