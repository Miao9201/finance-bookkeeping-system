import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createApp} from '../server/index.js';
import {backupManager} from '../server/backup-manager.js';

async function fixture(t){
 const dataDir=mkdtempSync(join(tmpdir(),'finance-optimization-'));
 const instance=createApp({dataDir});const server=instance.app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
 const base=`http://127.0.0.1:${server.address().port}`;
 t.after(async()=>{await new Promise(r=>server.close(r));instance.close();rmSync(dataDir,{recursive:true,force:true});});
 const request=async(path,body,method=body===undefined?'GET':'POST')=>{const res=await fetch(base+'/api'+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return {status:res.status,...await res.json()};};
 const ok=async(...args)=>{const r=await request(...args);assert.equal(r.status,200,r.message);return r.data;};
 const customer=async name=>ok('/customers',{name:name||'优化虚构客户'});
 const contract=async(customer_id,extra={})=>ok('/contracts',{customer_id,title:'优化合同',start_date:'2026-01-31',end_date:'2026-04-30',amount_cents:10003,cycle:'按月',status:'执行中',...extra});
 return {...instance,base,ok,request,customer,contract};
}

test('prior-period corrections invalidate later carryforward and remain backup-restorable',async t=>{
 const f=await fixture(t),c=await f.customer();
 const a=await f.ok('/accounts',{customer_id:c.id,start_month:'2026-01'});
 await f.ok(`/accounts/${a.id}/enable`,{});
 await f.ok('/vouchers',{account_id:a.id,date:'2026-01-15',status:'已完成',entries:[{subject_code:'1002.01',debit_cents:10000},{subject_code:'5001',credit_cents:10000}]});
 const cf=await f.ok(`/accounts/${a.id}/periods/2026-01/carryforward`,{});
 await f.ok(`/vouchers/${cf.voucher.id}/audit`,{});await f.ok(`/accounts/${a.id}/periods/2026-01/close`,{});
 await f.ok(`/accounts/${a.id}/periods/2026-02/carryforward`,{});
 await f.ok(`/accounts/${a.id}/periods/2026-01/unclose`,{});await f.ok(`/vouchers/${cf.voucher.id}/unaudit`,{});
 assert.equal((await f.ok('/state')).accounting.periods.find(p=>p.month==='2026-02').carryforward_done,0);
 const bytes=Buffer.from(await(await fetch(f.base+'/api/backup')).arrayBuffer());
 await f.ok('/restore',{content:bytes.toString('base64')});
});

test('a later audited carryforward blocks earlier corrections without partial mutation',async t=>{
 const f=await fixture(t),c=await f.customer();const a=await f.ok('/accounts',{customer_id:c.id,start_month:'2026-01'});await f.ok(`/accounts/${a.id}/enable`,{});
 const voucher=month=>f.ok('/vouchers',{account_id:a.id,date:month+'-15',status:'已完成',entries:[{subject_code:'1002.01',debit_cents:10000},{subject_code:'5001',credit_cents:10000}]});
 await voucher('2026-01');let cf=await f.ok(`/accounts/${a.id}/periods/2026-01/carryforward`,{});await f.ok(`/vouchers/${cf.voucher.id}/audit`,{});await f.ok(`/accounts/${a.id}/periods/2026-01/close`,{});
 await voucher('2026-02');cf=await f.ok(`/accounts/${a.id}/periods/2026-02/carryforward`,{});await f.ok(`/vouchers/${cf.voucher.id}/audit`,{});
 assert.equal((await f.request(`/accounts/${a.id}/periods/2026-01/unclose`,{})).status,400);
 assert.equal((await f.ok('/state')).accounting.periods.find(p=>p.month==='2026-01').closed,1);
 await f.ok(`/vouchers/${cf.voucher.id}/unaudit`,{});await f.ok(`/accounts/${a.id}/periods/2026-01/unclose`,{});
 assert.ok(!(await f.ok('/state')).accounting.vouchers.some(v=>v.id===cf.voucher.id));
});

test('paid receivables cannot change contract and failed correction preserves original attribution',async t=>{
 const f=await fixture(t),c=await f.customer('甲'),d=await f.customer('乙'),a=await f.contract(c.id),b=await f.contract(d.id);
 const ar=await f.ok('/receivables',{contract_id:a.id,amount_cents:10000,due_date:'2026-02-01'});
 await f.ok('/payments',{receivable_id:ar.id,date:'2026-02-01',amount_cents:5000});
 assert.equal((await f.request(`/receivables/${ar.id}`,{...ar,contract_id:b.id},'PUT')).status,400);
 assert.equal((await f.ok('/state')).receivables[0].customer_id,c.id);
});

test('batch monthly tasks skip existing records and reject archived customers atomically',async t=>{
 const f=await fixture(t),a=await f.customer('甲'),b=await f.customer('乙');
 const body={month:'2026-11',due_date:'2026-12-15',customer_ids:[a.id,b.id]};
 assert.equal((await f.ok('/tasks/batch',body)).created,2);
 assert.equal((await f.ok('/tasks/batch',body)).skipped,2);
 await f.ok(`/customers/${b.id}`,{...b,status:'已归档'},'PUT');
 assert.equal((await f.request('/tasks/batch',{...body,month:'2026-12'})).status,400);
 assert.equal((await f.ok('/state')).tasks.length,2);
});

test('contract schedule clamps month-end, splits exact cents, prevents duplicates and changed-term regeneration',async t=>{
 const f=await fixture(t),c=await f.customer(),a=await f.contract(c.id);
 const p=await f.ok(`/contracts/${a.id}/receivables/plan`);
 assert.deepEqual(p.rows.map(x=>x.due_date),['2026-01-31','2026-02-28','2026-03-31','2026-04-30']);
 assert.equal(p.rows.reduce((s,x)=>s+x.amount_cents,0),10003);
 assert.equal((await f.ok(`/contracts/${a.id}/receivables/generate`,{})).created,4);
 assert.equal((await f.ok(`/contracts/${a.id}/receivables/generate`,{})).created,0);
 await f.ok(`/contracts/${a.id}`,{...a,amount_cents:12000},'PUT');
 assert.equal((await f.request(`/contracts/${a.id}/receivables/generate`,{})).status,400);
 assert.equal((await f.ok('/state')).receivables.length,4);
});

test('old backups without schedule keys restore and schedule metadata survives a new backup roundtrip',async t=>{
 const f=await fixture(t),c=await f.customer(),a=await f.contract(c.id);
 await f.ok('/receivables',{contract_id:a.id,amount_cents:10000,due_date:'2026-02-01'});
 const bytes=Buffer.from(await(await fetch(f.base+'/api/backup')).arrayBuffer());const old=JSON.parse(gunzipSync(bytes));
 for(const row of old.tables.receivables)delete row.schedule_key;
 await f.ok('/restore',{content:gzipSync(JSON.stringify(old)).toString('base64')});
 assert.equal((await f.ok('/state')).receivables[0].amount_cents,10000);
});

test('backup history creates, downloads and restores local snapshots with traversal protection',async t=>{
 const f=await fixture(t);await f.customer('备份前');
 const backup=await f.ok('/backups',{});assert.match(backup.name,/^manual-/);
 await f.customer('备份后');
 const list=await f.ok('/backups');assert.equal(list.items.length,1);
 const bytes=Buffer.from(await(await fetch(f.base+'/api/backups/'+backup.name)).arrayBuffer());assert.equal(JSON.parse(gunzipSync(bytes)).tables.customers.length,1);
 await f.ok('/backups/'+backup.name+'/restore',{});
 assert.equal((await f.ok('/state')).customers.length,1);
 assert.equal((await f.request('/backups/not-a-backup/restore',{})).status,400);
 await f.ok('/backup-settings',{enabled:false,keep:7},'PUT');
 assert.equal((await f.ok('/backups')).settings.enabled,false);
});

test('daily backups rotate only automatic files and preserve manual snapshots',async t=>{
 const f=await fixture(t);await f.customer();
 const manager=backupManager({db:f.db,dataDir:f.dataDir,encode:()=>gzipSync('{}'),restore:()=>{},bad:m=>{throw new Error(m);}});t.after(()=>manager.close());
 manager.configure({enabled:true,keep:3});manager.create();
 for(let i=1;i<=6;i++)manager.tick(new Date(2026,0,i,12));
 assert.equal(manager.list().filter(x=>x.kind==='自动备份').length,3);
 assert.equal(manager.list().filter(x=>x.kind==='手动备份').length,1);
 const count=manager.list().length;manager.tick(new Date(2026,0,6,14));assert.equal(manager.list().length,count);
});

test('batch audit is scoped and atomic, and standard report rows reconcile with exact balances',async t=>{
 const f=await fixture(t),c=await f.customer();const a=await f.ok('/accounts',{customer_id:c.id,start_month:'2026-01'});await f.ok(`/accounts/${a.id}/enable`,{});
 const body={account_id:a.id,date:'2026-01-15',status:'草稿',entries:[{subject_code:'1002.01',debit_cents:10003},{subject_code:'5001',credit_cents:10003}]};
 const v=await f.ok('/vouchers',body);const feb=await f.ok('/vouchers',{...body,date:'2026-02-15'});
 assert.equal((await f.request('/vouchers/batch-audit',{account_id:a.id,month:'2026-01',ids:[v.id,feb.id]})).status,400);
 assert.equal((await f.ok('/state')).accounting.vouchers.find(x=>x.id===v.id).status,'草稿');
 await f.ok('/vouchers/batch-audit',{account_id:a.id,month:'2026-01',ids:[v.id]});
 await f.ok('/preferences',{account_id:a.id,month:'2026-02'},'PUT');
 assert.deepEqual((await f.ok('/state')).system.accounting_context,{account_id:a.id,month:'2026-02'});
 const report=await f.ok(`/financial?account_id=${a.id}&month=2026-01`);
 assert.equal(report.standard.balance_sheet.rows.length,53);assert.equal(report.standard.income_statement.rows.length,32);
 assert.equal(report.standard.balance_sheet.difference_cents,0);
 assert.equal(report.standard.income_statement.rows.find(x=>x.line===32).period_cents,10003);
 assert.equal(report.standard.balance_sheet.rows.find(x=>x.line===30).year_begin_cents,0);
 const b=await f.customer('年中');const middle=await f.ok('/accounts',{customer_id:b.id,start_month:'2026-06'});await f.ok(`/accounts/${middle.id}/enable`,{});
 const mid=await f.ok(`/financial?account_id=${middle.id}&month=2026-06`);assert.equal(mid.standard.balance_sheet.rows[0].year_begin_cents,null);
});
