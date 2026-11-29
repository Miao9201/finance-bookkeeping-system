import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve,sep} from 'node:path';
import {chromium} from 'playwright';
import {createApp} from '../server/index.js';
const data=await mkdtemp(join(tmpdir(),'finance-optimization-ui-')),instance=createApp({dataDir:data});
const server=instance.app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base=`http://127.0.0.1:${server.address().port}`;
const api=async(path,body,method=body===undefined?'GET':'POST')=>{const res=await fetch(base+'/api'+path,{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});const r=await res.json();assert.equal(res.status,200,r.message);return r.data;};
const browser=await chromium.launch({executablePath:process.env.BROWSER_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
try{
 const a=await api('/customers',{name:'优化甲'}),b=await api('/customers',{name:'优化乙'});
 const books=[];for(const c of [a,b]){const book=await api('/accounts',{customer_id:c.id,start_month:'2026-01'});await api(`/accounts/${book.id}/enable`,{});books.push(book);}
 const c=await api('/contracts',{customer_id:a.id,title:'分期测试合同',start_date:'2027-01-31',end_date:'2027-04-30',amount_cents:10003,cycle:'按月'});
 const page=await browser.newPage({viewport:{width:1440,height:1000}});page.setDefaultTimeout(10000);const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());
 await page.clock.install({time:new Date('2026-11-29T10:00:00+08:00')});await page.goto(base);await page.getByRole('heading',{name:'工作台.'}).waitFor();
 const nav=async name=>page.getByRole('navigation').getByRole('button',{name,exact:true}).click();
 await nav('凭证管理');await page.getByLabel('客户账套',{exact:true}).selectOption(String(books[1].id));await page.getByLabel('会计月份',{exact:true}).fill('2026-02');
 await nav('客户管理');await nav('凭证管理');assert.equal(await page.getByLabel('客户账套',{exact:true}).inputValue(),String(books[1].id));assert.equal(await page.getByLabel('会计月份',{exact:true}).inputValue(),'2026-02');
 await page.reload();await page.getByLabel('客户账套',{exact:true}).waitFor();assert.equal(await page.getByLabel('客户账套',{exact:true}).inputValue(),String(books[1].id));
 console.log('PASS optimization UI: account and month survive module changes and page reload');
 await nav('月度任务');await page.getByRole('button',{name:'批量建立月度任务',exact:true}).click();await page.getByRole('button',{name:'建立所选客户任务',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});assert.equal((await api('/state')).tasks.length,2);
 await page.getByRole('button',{name:'批量建立月度任务',exact:true}).click();await page.getByRole('button',{name:'建立所选客户任务',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});assert.equal((await api('/state')).tasks.length,2);
 await nav('代账合同');await page.getByLabel('生成应收的合同').selectOption(String(c.id));await page.getByRole('button',{name:'预览分期应收'}).click();await page.getByRole('dialog').getByText('2027-02-28').waitFor();await page.getByRole('button',{name:'确认生成应收'}).click();await page.getByRole('dialog').waitFor({state:'hidden'});assert.equal((await api('/state')).receivables.length,4);
 console.log('PASS optimization UI: batch tasks skip duplicates; contract preview generates exact installments');
 for(let i=0;i<2;i++)await api('/vouchers',{account_id:books[0].id,date:'2026-01-10',summary:'批量审核测试',entries:[{subject_code:'1002.01',debit_cents:10000},{subject_code:'5001',credit_cents:10000}]});
 await nav('凭证管理');await page.getByLabel('客户账套',{exact:true}).selectOption(String(books[0].id));await page.getByLabel('会计月份',{exact:true}).fill('2026-01');await page.reload();await page.getByLabel('选择本页未审核凭证').check();await page.getByRole('button',{name:'审核所选凭证（2）',exact:true}).click();
 await page.waitForFunction(()=>document.querySelectorAll('tbody .badge.success').length===2);assert.equal((await api('/state')).accounting.vouchers.filter(v=>v.status==='已完成').length,2);
 await nav('财务报表');await page.getByRole('heading',{name:'利润表',exact:true}).waitFor();assert.equal(await page.locator('.standard-balance tbody tr').count(),53);
 const download=page.waitForEvent('download');await page.getByRole('button',{name:'导出完整利润表 CSV'}).click();const file=await download;const csv=await readFile(await file.path(),'utf8');assert.match(csv,/净利润/);assert.match(csv,/200\.00/);
 console.log('PASS optimization UI: scoped batch audit and full report rows/CSV');
 await nav('数据维护');await page.getByRole('button',{name:'立即创建本机备份'}).click();await page.locator('.backup-history').getByRole('button',{name:'恢复此副本'}).waitFor();
 await page.getByLabel('启用每日自动备份').uncheck();await page.getByRole('button',{name:'保存备份设置'}).click();await page.getByText('自动备份设置已保存',{exact:true}).first().waitFor();
 await api('/customers',{name:'恢复时移除的虚构客户'});await page.locator('.backup-history').getByRole('button',{name:'恢复此副本'}).first().click();
 await page.getByText('历史备份已恢复，恢复前数据已另存副本',{exact:true}).first().waitFor();assert.equal((await api('/state')).customers.length,2);
 console.log('PASS optimization UI: local backup creation, settings persistence and history restore');
 const overdueContract=await api('/contracts',{customer_id:b.id,title:'跨日测试合同',start_date:'2026-01-01',end_date:'2026-12-31',amount_cents:5000,cycle:'一次性'});
 await api('/receivables',{contract_id:overdueContract.id,due_date:'2026-11-29',amount_cents:5000});await page.reload();await nav('工作台');assert.match(await page.locator('.trend-bottom').innerText(),/其中逾期\s*¥0\.00/);
 await page.clock.fastForward(86400000+31000);await page.getByText('¥50.00',{exact:true}).first().waitFor();assert.match(await page.locator('.trend-bottom').innerText(),/其中逾期\s*¥50\.00/);
 console.log('PASS optimization UI: overdue totals refresh after midnight without navigation');
 for(let i=0;i<55;i++)await api('/customers',{name:'分页虚构'+i});await page.reload();await nav('客户管理');assert.equal(await page.locator('.business-view .data-table tbody tr').count(),50);await page.getByRole('button',{name:'下一页',exact:true}).click();assert.equal(await page.locator('.business-view .data-table tbody tr').count(),7);
 assert.deepEqual(errors,[]);await mkdir('artifacts/optimization',{recursive:true});await page.screenshot({path:'artifacts/optimization/customers-page2.png'});
 console.log('PASS optimization UI: 50-row pagination, no page errors; fictional data only');
}finally{
 await browser.close();await new Promise(r=>server.close(r));instance.close();assert.ok(resolve(data).startsWith(resolve(tmpdir())+sep));await rm(data,{recursive:true,force:true});
}
