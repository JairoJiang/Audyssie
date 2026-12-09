"use strict";
function patchLinkedMarkdown(raw, before, after) {
 if(before.length!==after.length)throw Error('字幕结构已改变，请重新关联 Markdown。');
 const newline=raw.includes('\r\n')?'\r\n':'\n';
 const patches=[];
 before.forEach((cue,i)=>{
  if(cue.start!==after[i].start)throw Error('时间轴已改变，请重新关联。');
  if(cue.text===after[i].text)return;
  const old=cue.text.trim().replace(/\r?\n/g,newline), replacement=after[i].text.trim().replace(/\r?\n/g,newline);
  const at=raw.indexOf(old);
  if(!old||at<0||raw.indexOf(old,at+old.length)>=0)throw Error('原文有重复或无法准确匹配的段落，已停止写回以保护文件。');
  patches.push({at,end:at+old.length,replacement});
 });
 patches.sort((a,b)=>b.at-a.at);
 for(let i=1;i<patches.length;i++)if(patches[i].end>patches[i-1].at)throw Error('段落重叠，已停止写回。');
 for(const patch of patches)raw=raw.slice(0,patch.at)+patch.replacement+raw.slice(patch.end);
 return raw;
}
function installMarkdownSync(config){
 const button=document.createElement('button');button.textContent='关联 Markdown';button.type='button';config.tabs.append(button);
 let link=null,busy=false;
 const snapshot=()=>config.cues().map(c=>({...c,cards:{...c.cards}}));
 const content=cues=>JSON.stringify(cues.map(c=>[c.start,c.end,c.text]));
 function disconnect(){link=null;button.textContent='关联 Markdown';}
 button.onclick=async()=>{
  if(link){disconnect();config.status('已断开 Markdown 同步，文件与已导入文字保留。');return;}
  if(!config.key()){config.status('请先打开媒体材料。');return;}
  if(!window.showOpenFilePicker){config.status('此浏览器不支持本地文件双向同步，请使用桌面 Chrome / Edge，并通过 HTTPS 或 localhost 打开。');return;}
  const key=config.key();
  try{
   const [handle]=await window.showOpenFilePicker({types:[{description:'Markdown',accept:{'text/markdown':['.md','.markdown']}}],multiple:false});
   if(await handle.requestPermission({mode:'readwrite'})!=='granted')throw Error('未获得写入权限，未启用双向同步。');
   const file=await handle.getFile();if(file.size>5*1024*1024)throw Error('请选择小于 5 MB 的文件。');
   const raw=await file.text(),parsed=parseSubtitles(raw);if(key!==config.key())return;
   config.apply(parsed);link={handle,key,raw,before:snapshot()};button.textContent='断开 Markdown';config.status('已关联，每秒检查修改；高亮会写回原文件。词义笔记保存在应用内。');
  }catch(error){if(error.name!=='AbortError')config.status(error.message);}
 };
 async function sync(){
  if(!link||busy)return;
  if(config.key()!==link.key){disconnect();return;}
  if(document.querySelector('dialog[open]')||window.getSelection()?.toString().trim())return;
  const current=link;busy=true;
  try{
   const file=await current.handle.getFile();if(file.size>5*1024*1024)throw Error('文件超过 5 MB，已停止同步。');
   const disk=await file.text();if(link!==current||config.key()!==current.key)return;
   const local=snapshot(),dirty=content(local)!==content(current.before);
   if(disk!==current.raw){
    if(dirty)throw Error('Obsidian 与网页同时修改了文字，已停止同步，未覆盖文件。网页修改仍保留，请处理后重新关联。');
    const parsed=parseSubtitles(disk);
    for(const cue of parsed){const old=local.find(c=>c.start===cue.start&&c.text===cue.text);if(old)cue.cards=old.cards;}
    config.apply(parsed);current.raw=disk;current.before=snapshot();
   }else if(dirty){
    const next=patchLinkedMarkdown(disk,current.before,local);
    const writer=await current.handle.createWritable();
    try{if(link!==current||config.key()!==current.key||(await (await current.handle.getFile()).text())!==disk){await writer.abort();throw Error('写入前发现文件变化，已取消同步，请重新关联。');}await writer.write(next);await writer.close();}catch(error){try{await writer.abort();}catch{}throw error;}
    current.raw=next;current.before=local;
   }
  }catch(error){if(link===current){disconnect();config.status(error.message||'同步失败，请重新关联文件。');}}
  finally{busy=false;}
 }
 setInterval(sync,1000);window.addEventListener('focus',sync);
}
