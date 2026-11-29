import {transaction} from './db.js';

export function registerBusinessTools(app,db,{bad,month,date,steps,assertMoneyTotals,log}){
 const ok=(res,data)=>res.json({code:0,data,message:'操作成功'});
 const contract=id=>{const row=db.prepare('SELECT * FROM contracts WHERE id=?').get(Number(id));if(!row)bad('合同不存在',404);return row;};
 app.post('/api/tasks/batch',(req,res)=>{
  const b=req.body??{},m=month(b.month),due=date(b.due_date);
  if(!Array.isArray(b.customer_ids)||!b.customer_ids.length||b.customer_ids.length>5000||b.customer_ids.some(x=>!Number.isSafeInteger(x)||x<1))bad('请选择1至5000个服务中的客户');
  const ids=[...new Set(b.customer_ids)];
  const result=transaction(db,()=>{
   for(const id of ids)if(db.prepare('SELECT status FROM customers WHERE id=?').get(id)?.status!=='服务中')bad('批量任务仅支持服务中的客户，已全部取消本次操作');
   let created=0;
   for(const id of ids){if(db.prepare('SELECT id FROM tasks WHERE customer_id=? AND month=?').get(id,m))continue;
    db.prepare('INSERT INTO tasks(customer_id,month,due_date,steps) VALUES(?,?,?,?)').run(id,m,due,JSON.stringify(steps()));created++;}
   log(db,'批量建立月度任务','tasks',null,`${m} 新增${created}，跳过${ids.length-created}`);
   return {created,skipped:ids.length-created};
  });ok(res,result);
 });
 function plan(c){
  const months=({'按月':1,'月付':1,'按季':3,'季付':3,'半年':6,'半年付':6,'按年':12,'年付':12,'一次性':0})[c.cycle];
  if(months===undefined)bad('请先将合同收款周期设置为按月、按季、半年、按年或一次性');
  if(c.status!=='执行中')bad('仅执行中的合同可以生成分期应收');
  const starts=[],[y,m,d]=c.start_date.split('-').map(Number);
  for(let i=0;i<600;i++){
   const dt=new Date(Date.UTC(y,m-1+i*(months||1),1));
   const last=new Date(Date.UTC(dt.getUTCFullYear(),dt.getUTCMonth()+1,0)).getUTCDate();dt.setUTCDate(Math.min(d,last));
   const due=dt.toISOString().slice(0,10);if(due>c.end_date)break;starts.push(due);if(months===0)break;
   if(i===599)bad('分期数量超过600期，请缩短合同服务期限');
  }
  if(!starts.length||c.amount_cents<starts.length)bad('合同总费用不足以为每期分配至少1分');
  const amount=BigInt(c.amount_cents),n=BigInt(starts.length),part=amount/n,remainder=amount%n;
  const rows=starts.map((due_date,i)=>({due_date,amount_cents:Number(part+(BigInt(i)<remainder?1n:0n)),description:`合同分期 ${i+1}/${starts.length}（${c.cycle}）`,schedule_key:`${c.id}:${i+1}`}));
  const existing=db.prepare('SELECT * FROM receivables WHERE contract_id=?').all(c.id);
  if(existing.some(x=>!x.schedule_key))bad('该合同已有手工应收，请先核对已有计划，避免重复收费');
  for(const old of existing){const row=rows.find(x=>x.schedule_key===old.schedule_key);if(!row||row.amount_cents!==old.amount_cents||row.due_date!==old.due_date||row.description!==old.description)bad('合同条款与已生成应收不一致，请先核对已有应收；不会覆盖或重复生成');}
  return {contract_id:c.id,total_cents:c.amount_cents,rows:rows.map(x=>({...x,exists:existing.some(e=>e.schedule_key===x.schedule_key)})),note:'合同总费用按期数均分，余分分配至前几期；到期日为各期开始日，月末按当月最后一天调整。'};
 }
 app.get('/api/contracts/:id/receivables/plan',(req,res)=>ok(res,plan(contract(req.params.id))));
 app.post('/api/contracts/:id/receivables/generate',(req,res)=>{
  const result=transaction(db,()=>{
   const c=contract(req.params.id),p=plan(c);let created=0;
   for(const r of p.rows.filter(x=>!x.exists)){db.prepare('INSERT INTO receivables(contract_id,amount_cents,due_date,description,schedule_key) VALUES(?,?,?,?,?)').run(c.id,r.amount_cents,r.due_date,r.description,r.schedule_key);created++;}
   assertMoneyTotals(db);log(db,'生成合同分期应收','contracts',c.id,`新增${created}期`);return {created,skipped:p.rows.length-created};
  });ok(res,result);
 });
}
