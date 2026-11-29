import {mkdirSync,readdirSync,readFileSync,writeFileSync,renameSync,statSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';

export function backupManager({db,dataDir,encode,restore,bad}){
 const folder=join(dataDir,'backups'),settingsPath=join(dataDir,'backup-settings.json');
 let settings={enabled:true,keep:14,last_backup_at:'',error:''};
 try{const s=JSON.parse(readFileSync(settingsPath,'utf8'));if(typeof s.enabled==='boolean'&&Number.isInteger(s.keep)&&s.keep>=3&&s.keep<=90)settings={...settings,...s};}catch{/* First run uses defaults. */}
 const persist=()=>{writeFileSync(settingsPath+'.tmp',JSON.stringify(settings,null,2));renameSync(settingsPath+'.tmp',settingsPath);};
 const filename=name=>{if(typeof name!=='string'||! /^(manual|auto|before-restore)-[0-9TZ.-]+-[a-z0-9]+\.json\.gz$/.test(name))bad('备份名称无效');return join(folder,name);};
 const list=()=>{
  let names=[];try{names=readdirSync(folder);}catch{return [];}
  return names.filter(n=>/^(manual|auto|before-restore)-[0-9TZ.-]+-[a-z0-9]+\.json\.gz$/.test(n)).map(name=>{
   const s=statSync(filename(name));return {name,size:s.size,created_at:s.mtime.toISOString(),kind:name.startsWith('auto-')?'自动备份':name.startsWith('manual-')?'手动备份':'恢复前副本'};
  }).sort((a,b)=>b.created_at.localeCompare(a.created_at));
 };
 const create=(kind='manual')=>{
  const bytes=encode();mkdirSync(folder,{recursive:true});
  const name=`${kind}-${new Date().toISOString().replace(/[:.]/g,'-')}-${Math.random().toString(36).slice(2,10)}.json.gz`;
  writeFileSync(filename(name),bytes,{flag:'wx'});
  return {name,size:bytes.length};
 };
 const tick=(now=new Date())=>{
  const day=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
  if(!settings.enabled||settings.last_backup_day===day||!db.prepare('SELECT 1 FROM customers LIMIT 1').get())return;
  try{
   create('auto');settings.last_backup_at=now.toISOString();settings.last_backup_day=day;settings.error='';persist();
   for(const old of list().filter(x=>x.name.startsWith('auto-')).slice(settings.keep))unlinkSync(filename(old.name));
  }catch(e){settings.error=e.message;try{persist();}catch{/* Keep the failure visible in this session. */}}
 };
 const timer=setInterval(tick,60000);timer.unref();
 return {list,create,tick,status:()=>({...settings}),close:()=>clearInterval(timer),
  configure(body){if(typeof body?.enabled!=='boolean'||!Number.isInteger(body.keep)||body.keep<3||body.keep>90)bad('自动备份须设置启用状态，保留数量为3至90份');settings={...settings,enabled:body.enabled,keep:body.keep};persist();return {...settings};},
  read(name){const path=filename(name);try{return readFileSync(path);}catch(e){if(e.code==='ENOENT')bad('备份不存在',404);throw e;}},
  restore(name){return restore(this.read(name));}
 };
}
