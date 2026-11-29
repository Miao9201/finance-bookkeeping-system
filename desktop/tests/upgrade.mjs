import assert from 'node:assert/strict';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
const old=process.env.YUNDAIZHANG_PREVIOUS_EXE_PATH;
assert.ok(old,'Set YUNDAIZHANG_PREVIOUS_EXE_PATH to the v1.0.5 EXE');
const current=process.env.YUNDAIZHANG_EXE_PATH||fileURLToPath(new URL('../../release/财务代账系统.exe',import.meta.url));
const data=await mkdtemp(join(tmpdir(),'finance-upgrade-'));let child,base;
async function launch(exe){
 child=spawn(exe,['--data-dir',data,'--debug-port','32993','--test-mode'],{stdio:'ignore'});
 for(let i=0;i<240;i++){
  if(child.exitCode!==null)throw new Error('Desktop exited during upgrade check');
  try{const list=await(await fetch('http://127.0.0.1:32993/json/list')).json();const page=list.find(t=>/^http:\/\/127\.0\.0\.1:\d+\//.test(t.url));if(page){base=new URL(page.url).origin;const res=await fetch(base+'/api/state');if(res.ok)return;}}catch{}
  await new Promise(r=>setTimeout(r,250));
 }throw new Error('Desktop upgrade check startup timeout');
}
async function api(path,body){const res=await fetch(base+'/api'+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});const r=await res.json();assert.equal(res.status,200,r.message);return r.data;}
async function stop(){
 if(!child||child.exitCode!==null)return;
 execFileSync('powershell.exe',['-NoProfile','-Command',`if(!(Get-Process -Id ${child.pid}).CloseMainWindow()){throw 'No window'}`],{windowsHide:true});
 await new Promise((resolve,reject)=>{if(child.exitCode!==null)return resolve();const timer=setTimeout(()=>reject(new Error('Close timeout')),15000);child.once('exit',code=>{clearTimeout(timer);code===0?resolve():reject(new Error('Exit '+code));});});
}
try{
 await launch(old);const c=await api('/customers',{name:'升级验证虚构客户'});
 const contract=await api('/contracts',{customer_id:c.id,title:'原版合同',start_date:'2026-01-01',end_date:'2026-12-31',amount_cents:10000,cycle:'按年'});
 const ar=await api('/receivables',{contract_id:contract.id,amount_cents:10000,due_date:'2026-12-31'});
 await api('/payments',{receivable_id:ar.id,date:'2026-01-01',amount_cents:5000});
 const bill=await api('/bills',{customer_id:c.id,date:'2026-01-01',amount_cents:100,type:'收据'}),bytes=Buffer.from('旧版附件字节\0\u0001');
 const attachment=await api(`/bills/${bill.id}/attachments`,{name:'旧附件.txt',mime:'text/plain',content:bytes.toString('base64')});
 const backup=Buffer.from(await(await fetch(base+'/api/backup')).arrayBuffer());await stop();
 await launch(current);let state=await api('/state');assert.equal(state.customers[0].name,'升级验证虚构客户');assert.equal(state.receivables[0].balance_cents,5000);assert.equal(state.receivables[0].schedule_key,null);
 assert.deepEqual(Buffer.from(await(await fetch(base+'/api/attachments/'+attachment.id)).arrayBuffer()),bytes);
 await api('/customers',{name:'还原时应移除的虚构客户'});await api('/restore',{content:backup.toString('base64')});state=await api('/state');assert.equal(state.customers.length,1);assert.equal(state.receivables[0].received_cents,5000);
 const account=await api('/accounts',{customer_id:c.id,start_month:'2026-01'});
 const response=await fetch(base+'/api/preferences',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({account_id:account.id,month:'2026-02'})});assert.equal(response.status,200);
 await stop();await launch(current);assert.deepEqual((await api('/state')).system.accounting_context,{account_id:account.id,month:'2026-02'});await stop();
 console.log('PASS actual v1.0.5 EXE → updated EXE: existing SQLite rows, payments and exact attachment bytes preserved; original v1.0.5 backup restores successfully.');
}finally{await stop();assert.ok(resolve(data).startsWith(resolve(tmpdir())+sep));await rm(data,{recursive:true,force:true,maxRetries:50,retryDelay:250});}
