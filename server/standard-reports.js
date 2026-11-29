// Format and default mappings: MOF SME standard appendix, tables 01 and 02.
import {SME_SUBJECTS} from './subjects.js';
export const REPORT_SOURCE='https://kjs.mof.gov.cn/zhengcefabu/201111/P020111118325852734144.pdf';
const add=values=>{const n=values.reduce((s,x)=>s+BigInt(x),0n);if(n>BigInt(Number.MAX_SAFE_INTEGER)||n< -BigInt(Number.MAX_SAFE_INTEGER))throw Object.assign(new Error('报表金额超出安全范围'),{status:400});return Number(n);};
const matches=(code,prefix)=>code===prefix||code.startsWith(prefix+'.');

function balanceValues(rows,field){
 const value=(codes,mode='net')=>add(rows.filter(r=>codes.some(c=>matches(r.code,c))).map(r=>mode==='debit'?Math.max(r[field],0):mode==='credit'?Math.max(-r[field],0):r[field]));
 const x={};
 x[1]=value(['1001','1002','1012']);x[2]=value(['1101']);x[3]=value(['1121']);
 x[4]=value(['1122','2203'],'debit');x[5]=value(['1123','2202'],'debit');x[6]=value(['1131']);x[7]=value(['1132']);x[8]=value(['1221']);
 const inventory=['1401','1402','1403','1404','1405','1407','1408','1411','1421','4001','4101','4401','4403'];
 x[9]=value(inventory);x[10]=value(['1403']);x[11]=value(['4001','4101']);x[12]=value(['1405']);x[13]=value(['1411']);
 x[16]=value(['1501']);x[17]=value(['1511']);x[18]=value(['1601']);x[19]=-value(['1602']);x[20]=add([x[18],-x[19]]);
 x[21]=value(['1604']);x[22]=value(['1605']);x[23]=value(['1606']);x[24]=value(['1621','1622']);x[25]=value(['1701','1702']);x[26]=value(['4301']);x[27]=value(['1801']);
 const mappedAssets=['1001','1002','1012','1101','1121','1122','1123','1131','1132','1221',...inventory,'1501','1511','1601','1602','1604','1605','1606','1621','1622','1701','1702','4301','1801','1901'];
 x[14]=add([value(['1901.01']),...rows.filter(r=>['资产','成本'].includes(r.type)&&!mappedAssets.includes(r.code.slice(0,4))).map(r=>r[field])]);
 x[28]=value(['1901.02']);
 x[15]=add([1,2,3,4,5,6,7,8,9,14].map(i=>x[i]));x[29]=add([16,17,20,21,22,23,24,25,26,27,28].map(i=>x[i]));x[30]=add([x[15],x[29]]);
 x[31]=-value(['2001']);x[32]=-value(['2201']);x[33]=value(['2202','1123'],'credit');x[34]=value(['2203','1122'],'credit');
 x[35]=-value(['2211']);x[36]=-value(['2221']);x[37]=-value(['2231']);x[38]=-value(['2232']);x[39]=-value(['2241']);
 const knownLiabilities=['2001','2201','2202','2203','2211','2221','2231','2232','2241','2501','2701','2401'];
 x[40]=-add(rows.filter(r=>r.type==='负债'&&!knownLiabilities.includes(r.code.slice(0,4))).map(r=>r[field]));
 x[41]=add([31,32,33,34,35,36,37,38,39,40].map(i=>x[i]));x[42]=-value(['2501']);x[43]=-value(['2701']);x[44]=-value(['2401']);x[45]=0;
 x[46]=add([x[42],x[43],x[44],x[45]]);x[47]=add([x[41],x[46]]);
 x[48]=-value(['3001']);x[49]=-value(['3002']);x[50]=-value(['3101']);
 x[51]=-add(rows.filter(r=>r.type==='损益'||(r.type==='权益'&&!['3001','3002','3101'].includes(r.code.slice(0,4)))).map(r=>r[field]));
 x[52]=add([x[48],x[49],x[50],x[51]]);x[53]=add([x[47],x[52]]);
 return x;
}
const balanceLabels=['货币资金','短期投资','应收票据','应收账款','预付账款','应收股利','应收利息','其他应收款','存货','其中：原材料','在产品','库存商品','周转材料','其他流动资产','流动资产合计','长期债券投资','长期股权投资','固定资产原价','减：累计折旧','固定资产账面价值','在建工程','工程物资','固定资产清理','生产性生物资产','无形资产','开发支出','长期待摊费用','其他非流动资产','非流动资产合计','资产总计','短期借款','应付票据','应付账款','预收账款','应付职工薪酬','应交税费','应付利息','应付利润','其他应付款','其他流动负债','流动负债合计','长期借款','长期应付款','递延收益','其他非流动负债','非流动负债合计','负债合计','实收资本（或股本）','资本公积','盈余公积','未分配利润','所有者权益合计','负债和所有者权益总计'];
const incomeLabels=['营业收入','减：营业成本','税金及附加','其中：消费税','营业税','城市维护建设税','资源税','土地增值税','城镇土地使用税、房产税、车船税、印花税','教育费附加等','销售费用','其中：商品维修费','广告费和业务宣传费','管理费用','其中：开办费','业务招待费','研究费用','财务费用','其中：利息费用（收入以负数列示）','加：投资收益','营业利润','加：营业外收入','其中：政府补助','减：营业外支出','其中：坏账损失','长期债券投资损失','长期股权投资损失','不可抗力造成的损失','税收滞纳金','利润总额','减：所得税费用','净利润'];
function incomeValues(entries){
 const net=(codes,credit=false)=>add(entries.filter(e=>codes.some(c=>matches(e.subject_code,c))).map(e=>credit?e.credit_cents-e.debit_cents:e.debit_cents-e.credit_cents));
 const x=Object.fromEntries(Array.from({length:32},(_,i)=>[i+1,null]));
 x[1]=net(['5001','5051'],true);x[2]=net(['5401','5402']);x[3]=net(['5403']);x[11]=net(['5601']);x[13]=net(['5601.02']);x[14]=net(['5602']);x[15]=net(['5602.11']);x[16]=net(['5602.04']);x[17]=net(['5602.10']);x[18]=net(['5603']);x[19]=net(['5603.01','5603.02']);x[20]=net(['5111'],true);
 x[21]=add([x[1],-x[2],-x[3],-x[11],-x[14],-x[18],x[20]]);x[22]=net(['5301'],true);x[24]=net(['5711']);x[30]=add([x[21],x[22],-x[24]]);x[31]=net(['5801']);x[32]=add([x[30],-x[31]]);
 return x;
}
export function standardReports({balances,yearOpening,entries,month,startMonth}){
 const closing=balanceValues(balances,'closing_net_cents'),begin=yearOpening?balanceValues(yearOpening,'opening_net_cents'):null;
 const period=incomeValues(entries.filter(x=>x.month===month)),ytd=incomeValues(entries);
 const mappedLoss=new Set(['5001','5051','5111','5301','5401','5402','5403','5601','5602','5603','5711','5801']);
 const unmapped=[...new Set(entries.filter(e=>!mappedLoss.has(e.subject_code.slice(0,4))).map(e=>e.subject_code))];
 return {source:REPORT_SOURCE,
  balance_sheet:{rows:balanceLabels.map((name,i)=>({line:i+1,name,closing_cents:closing[i+1],year_begin_cents:begin?begin[i+1]:null})),difference_cents:add([closing[30],-closing[53]]),assets_cents:closing[30],liabilities_cents:closing[47],equity_cents:closing[52],year_begin_available:!!begin,unmapped_subjects:[...new Set(balances.filter(r=>(r.closing_net_cents||r.opening_net_cents)&&!SME_SUBJECTS.some(s=>s.code===r.code.slice(0,4))).map(r=>r.code.slice(0,4)))]},
  income_statement:{rows:incomeLabels.map((name,i)=>({line:i+1,name,period_cents:period[i+1],ytd_cents:ytd[i+1]})),unmapped_subjects:unmapped,year_complete:startMonth<=month.slice(0,4)+'-01'},
  note:'按小企业会计准则行次列示，使用预置科目映射；应收/预收、预付/应付按末级余额重分类。无独立明细映射的“其中”项留空待核对；一年内到期、超过一年预付/预收等到期分析未自动分类。年中建账且缺少年初历史时，年初数留空；年累计只含系统中已有凭证。自定义损益科目未映射时须先核对，不能直接用于对外报送。'};
}
