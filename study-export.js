"use strict";
function studyStamp(cue){
 return cue.untimed?'':Math.floor(cue.start/60)+':'+String(Math.floor(cue.start%60)).padStart(2,'0');
}
function vocabularyGroup(name,cues){
 const rows=[];
 for(const cue of cues||[]){
  let i=0;
  for(const match of cue.text.matchAll(/==([^\n]+?)==/g)){
   rows.push({word:match[1],note:cue.cards?.[(i++)+':'+match[1]]||'未填写释义',time:studyStamp(cue)});
  }
 }
 return {name,rows};
}
async function allVocabulary(){
 const sessions=await collectBackupSessions(),groups=[];
 for(const [key,session] of sessions){
  if(!session?.transcriptCues?.length)continue;
  groups.push(vocabularyGroup(backupMaterial(key).name,session.transcriptCues));
 }
 const links=JSON.parse(localStorage.getItem('audyssie:youtube-links:v1')||'[]');
 for(const key of Object.keys(localStorage)){
  const id=/^my-listening:youtube:([\w-]{11})$/.exec(key)?.[1];
  if(!id)continue;
  const title=links.find(link=>link.id===id)?.name||'YouTube';
  const data=JSON.parse(localStorage.getItem(key));
  groups.push(vocabularyGroup(title+' · https://youtu.be/'+id,data?.cues));
 }
 return groups.filter(g=>g.rows.length);
}
function exportStudyDocument(name,groups,subtitles){
 if(!groups.some(g=>g.rows.length)){alert('暂无可导出的内容。');return;}
 const dialog=document.createElement('dialog');dialog.className='dictionary-dialog export-choice';
 const title=document.createElement('h2');title.textContent='导出'+(subtitles?'字幕':'辞书');dialog.append(title);
 function option(label,action){
  const button=document.createElement('button');button.textContent=label;
  button.onclick=()=>{dialog.close();action();};dialog.append(button);
 }
 option('Markdown',()=>{
  const text=groups.map(group=>{
   const lines=group.rows.map(row=>{
    const time=row.time?'**'+row.time+'**':'';
    return subtitles?(time?time+'\n\n':'')+row.word:
     '- '+(time?time+' ':'')+row.word+'\n  - '+row.note.replaceAll('\n','\n    ');
   });
   return (subtitles?'':'## '+group.name+'\n\n')+lines.join(subtitles?'\n\n':'\n');
  }).join('\n\n');
  const a=document.createElement('a');a.download=name+'.md';
  a.href=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'}));a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
 });
 option('PDF',()=>{
  const frame=document.createElement('iframe');
  frame.style.cssText='position:fixed;width:1px;height:1px;bottom:0;left:0;border:none';
  document.body.append(frame);
  const doc=frame.contentDocument;doc.title=name;
  const css=doc.createElement('style');
  css.textContent='@page{margin:16mm}body{font:12pt/1.65 sans-serif;color:#23362f;overflow-wrap:anywhere}h2{break-after:avoid;font-size:16pt}p{white-space:pre-wrap;break-inside:avoid;border-bottom:1px solid #ddd;padding-bottom:8px}small{color:#36725b}';
  doc.head.append(css);
  for(const group of groups){
   const h=doc.createElement('h2');h.textContent=group.name;doc.body.append(h);
   for(const row of group.rows){
    const p=doc.createElement('p'),time=doc.createElement('small');
    time.textContent=row.time?row.time+'  ':'';p.append(time);
    if(subtitles){
     row.word.split('==').forEach((part,i)=>{const span=doc.createElement(i%2?'mark':'span');span.textContent=part;p.append(span);});
    }else{
     const word=doc.createElement('strong');word.textContent=row.word;p.append(word,'\n'+row.note);
    }
    doc.body.append(p);
   }
  }
  frame.contentWindow.onafterprint=()=>setTimeout(()=>frame.remove(),500);
  frame.contentWindow.print();
 });
 option('取消',()=>{});
 const hint=document.createElement('small');hint.textContent='PDF 请在打印窗口选择「另存为 PDF」。';dialog.append(hint);
 document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();
}
function installVocabularyScope(heading,list,populate,config){
 const scope=document.createElement('select');scope.setAttribute('aria-label','辞书范围');
 scope.add(new Option('当前材料','current'));scope.add(new Option('全部材料','all'));
 const save=document.createElement('button');save.textContent='导出';
 heading.lastElementChild.before(scope,save);
 const current=()=>vocabularyGroup(element('filename').textContent,config.cues());
 let groups=[];
 scope.onchange=async()=>{
  if(scope.value==='current'){save.disabled=false;populate();return;}
  list.textContent='正在读取…';save.disabled=true;
  try{
   groups=await allVocabulary();
   if(scope.value!=='all')return;
   list.replaceChildren();
   for(const group of groups){
    const h=document.createElement('h3');h.textContent=group.name;list.append(h);
    for(const item of group.rows){
     const row=document.createElement('div'),word=document.createElement('strong'),note=document.createElement('span');
     row.className='vocab-line';word.textContent=[item.time,item.word].filter(Boolean).join('  ');
     note.textContent=item.note;row.append(word,note);list.append(row);
    }
   }
   if(!groups.length)list.textContent='暂无高亮词汇。';
   save.disabled=!groups.length;
  }catch{if(scope.value==='all')list.textContent='读取材料失败，请重新打开辞书。';}
 };
 save.onclick=()=>exportStudyDocument('Audyssie 辞书',scope.value==='all'?groups:[current()],false);
}
