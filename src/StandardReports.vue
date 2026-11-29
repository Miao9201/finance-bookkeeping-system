<script setup>
import {yuan,units} from './api.js';
const props=defineProps({report:Object,month:String,company:String});
const money=x=>x===null?'—':yuan(x);
function exportTable(kind){
 const rows=kind==='balance'?props.report.balance_sheet.rows:props.report.income_statement.rows;
 const headers=kind==='balance'?['行次','项目','期末余额(元)','年初余额(元)']:['行次','项目','本期金额(元)','本年累计金额(元)'];
 const data=[headers,...rows.map(r=>[r.line,r.name,...(kind==='balance'?[r.closing_cents,r.year_begin_cents]:[r.period_cents,r.ytd_cents]).map(x=>x===null?'待补历史或明细':units(x))])];
 const quote=x=>'"'+String(x).replace(/^[\s]*[=+@-]|^[\t\r]/,"'$&").replaceAll('"','""')+'"';
 const url=URL.createObjectURL(new Blob(['\uFEFF'+data.map(r=>r.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download=(kind==='balance'?'资产负债表':'利润表')+'_'+props.month+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
</script>
<template>
 <div class="notice">{{report.note}}</div>
 <div v-if="!report.balance_sheet.year_begin_available" class="notice warning">当前账套年中建账，缺少当年年初历史余额，年初列留空。</div>
 <div v-if="report.balance_sheet.unmapped_subjects.length" class="notice warning">以下自定义一级科目按默认类别临时归入其他项目，报送前需核对行次映射：{{report.balance_sheet.unmapped_subjects.join('、')}}。</div>
 <div v-if="report.income_statement.unmapped_subjects.length" class="notice error">以下自定义损益科目尚未映射至报表行次：{{report.income_statement.unmapped_subjects.join('、')}}。请先核对行次汇总与净利润差异。</div>
 <article class="card settings-card"><div class="table-meta"><div><h2>资产负债表</h2><p>{{company}} · {{month}} · 单位：元</p></div><button class="btn btn-secondary" @click="exportTable('balance')">导出完整资产负债表 CSV</button></div><p :class="report.balance_sheet.difference_cents===0?'success-text':'danger-text'">{{report.balance_sheet.difference_cents===0?'✓ 资产 = 负债 + 所有者权益':'资产负债差额 ¥'+yuan(report.balance_sheet.difference_cents)}}</p>
  <div class="financial-grid"><div v-for="side in [0,1]" :key="side" class="table-wrap"><table class="data-table standard-balance"><thead><tr><th>项目</th><th>行次</th><th>期末余额</th><th>年初余额</th></tr></thead><tbody><tr v-for="r in report.balance_sheet.rows.filter(x=>side===0?x.line<=30:x.line>30)" :key="r.line"><td>{{r.name}}</td><td>{{r.line}}</td><td class="money">{{money(r.closing_cents)}}</td><td class="money">{{money(r.year_begin_cents)}}</td></tr></tbody></table></div></div>
 </article>
 <article class="card settings-card standard-income"><div class="table-meta"><div><h2>利润表</h2><p>{{company}} · {{month}} · 单位：元</p></div><button class="btn btn-secondary" @click="exportTable('income')">导出完整利润表 CSV</button></div><p v-if="!report.income_statement.year_complete" class="text-muted">年中建账：累计列仅含建账后系统记录，不含建账前损益发生额。</p><div class="table-wrap"><table class="data-table"><thead><tr><th>项目</th><th>行次</th><th>本期金额</th><th>本年累计金额</th></tr></thead><tbody><tr v-for="r in report.income_statement.rows" :key="r.line"><td>{{r.name}}</td><td>{{r.line}}</td><td class="money">{{money(r.period_cents)}}</td><td class="money">{{money(r.ytd_cents)}}</td></tr></tbody></table></div></article>
</template>
