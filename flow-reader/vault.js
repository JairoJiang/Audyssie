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
function toolButton(label,run){
 const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=run;return b;
}
const folders=JSON.parse(localStorage.getItem('flow-vault-v1')||'{"paths":[],"files":{}}');
const trashFolder=Symbol('trash');
let folder=null;
const folderTree=document.createElement('aside');
folderTree.className='vault-tree';
const vaultGrid=document.createElement('div');vaultGrid.className='vault-grid';
$('history-list').before(vaultGrid);vaultGrid.append(folderTree,$('history-list'));
function saveFolders(){localStorage.setItem('flow-vault-v1',JSON.stringify(folders));}
function inFolder(id){
 const path=folders.files[id]||'';
 return folder===null||path===folder||!!folder&&path.startsWith(folder+'/');
}
// Legacy records had a content hash but no stable file identity.
function sameVaultText(a,b){
 const clean=t=>t.replace(/==|\*\*|\s+/g,'');
 a=clean(a);b=clean(b);
 if(a===b)return true;
 if(Math.min(a.length,b.length)<16)return false;
 if(a.startsWith(b)||b.startsWith(a))return true;
 if(a.length>b.length)[a,b]=[b,a];
 const size=Math.min(48,Math.floor(a.length/8));
 let hits=0;
 for(let i=0;i<size;i++){
  const start=Math.floor(i*a.length/size);
  if(b.includes(a.slice(start,start+8)))hits++;
 }
 return hits>=size*.8;
}
async function vaultFiles(all=false){
 const list=await library.list(all),groups=new Map(),links=[];
 const getPath=r=>folders.files[r.id]||'';
 const key=r=>(r.sourceName||r.title).replace(/==/g,'').trim().normalize().toLowerCase();
 const texts=new Map();
 function body(r){
  if(!texts.has(r.id))texts.set(r.id,library.get(r.id).then(d=>d.text));
  return texts.get(r.id);
 }
 for(const r of list){
  if(!r.fileId)continue;
  if(!groups.has(r.fileId))groups.set(r.fileId,[]);
  groups.get(r.fileId).push(r);
 }
 for(const r of list){
  if(r.fileId)continue;
  let fileId=r.id;
  for(const [id,[head]] of groups){
   if(getPath(head)!==getPath(r)||key(head)!==key(r))continue;
   const [first,second]=await Promise.all([body(head),body(r)]);
   if(first&&second&&sameVaultText(first,second)){
    fileId=id;break;
   }
  }
  links.push([r.id,fileId]);
  if(!groups.has(fileId))groups.set(fileId,[]);
  groups.get(fileId).push({...r,fileId});
 }
 if(links.length)await library.linkFiles(links);
 return [...groups.values()].map(rows=>{
  rows.sort((a,b)=>b.updatedAt-a.updatedAt);
  const [head,...versions]=rows;
  return {...head,versions};
 }).sort((a,b)=>b.updatedAt-a.updatedAt);
}
folders.tags??={};
let openTimer;
function materialTags(id){return folders.tags[id]||[];}
const fileFilter=document.createElement('select');
fileFilter.setAttribute('aria-label','按材料标签筛选');
historySearch.insertBefore(fileFilter,searchInput);
fileFilter.onchange=()=>void showHistory();
function refreshFileTags(records,inTrash){
 const old=fileFilter.value,tags=new Set(records.flatMap(r=>materialTags(r.id)));
 fileFilter.hidden=inTrash;
 fileFilter.replaceChildren(new Option('全部标签',''));
 for(const tag of [...tags].sort())fileFilter.add(new Option(tag,tag));
 if(tags.has(old))fileFilter.value=old;
}
function pickedFiles(){return visibleFiles.filter(r=>selectedFiles.has(r.id));}
function editFileTags(){
 trashMenu.hidden=true;
 const picked=pickedFiles();
 if(!picked.length)return;
 const common=materialTags(picked[0].id).filter(t=>picked.every(r=>materialTags(r.id).includes(t)));
 const value=prompt(picked.length===1?'编辑材料标签，逗号分隔，留空清除':'编辑所选材料的共有标签，逗号分隔。各自独有的标签会保留。',common.join('，'));
 if(value===null)return;
 const tags=value.split(/[,，、\n]/).map(t=>t.trim().replace(/^#/,'')).filter(Boolean);
 for(const r of picked){
  const next=[...new Set([...materialTags(r.id).filter(t=>!common.includes(t)),...tags])];
  for(const doc of [r,...r.versions])folders.tags[doc.id]=next;
 }
 saveFolders();void showHistory();
}
function ensureFolders(path){
 let parent='';
 for(const name of path.split('/').map(x=>x.trim()).filter(Boolean)){
  parent=parent?parent+'/'+name:name;
  if(!folders.paths.includes(parent))folders.paths.push(parent);
 }
 return parent;
}
function createFolder(parent){
 const name=prompt(parent?'新建子文件夹 · '+parent:'新建文件夹，可用 / 分层')?.trim();
 if(!name)return;
 folder=ensureFolders(parent?parent+'/'+name:name);
 saveFolders();void showHistory();
}
function drawFolders(records,trashCount){
 const scroll=folderTree.scrollTop;
 folderTree.replaceChildren();
 const choose=(path,label)=>{
  const button=toolButton(label,()=>{folder=path;void showHistory();});
  button.classList.toggle('chosen',path===folder);
  if(path===trashFolder||!path)folderTree.append(button);
  else{
   const line=document.createElement('div');line.className='folder-line';
   const plus=toolButton('＋',()=>createFolder(path));plus.title='新建子文件夹';
   button.title=path+' · 右键重命名';
   line.style.paddingLeft=Math.min(84,(path.split('/').length-1)*13)+'px';
   line.append(button,plus);folderTree.append(line);
  }
  if(path===trashFolder||path===null)return;
  if(path)button.oncontextmenu=e=>{
   e.preventDefault();
   const next=prompt('重命名文件夹或修改完整路径',path)?.split('/').map(x=>x.trim()).filter(Boolean).join('/');
   if(!next||next===path||folders.paths.includes(next)||next.startsWith(path+'/'))return;
   const change=x=>x===path||x.startsWith(path+'/')?next+x.slice(path.length):x;
   folders.paths=folders.paths.map(change);ensureFolders(next);
   for(const id in folders.files)folders.files[id]=change(folders.files[id]);
   folder=next;saveFolders();void showHistory();
  };
  button.ondragover=e=>{e.preventDefault();e.dataTransfer.dropEffect='move';button.classList.add('drop-folder');};
  button.ondragleave=()=>button.classList.remove('drop-folder');
  button.ondrop=e=>{
   e.preventDefault();button.classList.remove('drop-folder');
   const id=e.dataTransfer.getData('application/x-flow-id');
   const moved=selectedFiles.has(id)?pickedFiles():records.filter(r=>r.id===id);
   for(const r of moved)for(const doc of [r,...r.versions])folders.files[doc.id]=path;
   saveFolders();void showHistory();
  };
 };
 choose(null,'全部材料 · '+records.length);choose(trashFolder,'垃圾箱 · '+trashCount);choose('','未分类');
 folderTree.append(toolButton('＋ 文件夹',()=>createFolder('')));
 const children=new Map();
 for(const path of folders.paths){
  const parent=path.slice(0,Math.max(0,path.lastIndexOf('/')));
  if(!children.has(parent))children.set(parent,[]);
  children.get(parent).push(path);
 }
 const stack=(children.get('')||[]).sort().reverse();
 while(stack.length){
  const path=stack.pop();
  choose(path,'▸ '+path.split('/').pop());
  stack.push(...(children.get(path)||[]).sort().reverse());
 }
 folderTree.scrollTop=scroll;
}
let vaultTabs=[{}],tabIndex=0,switching=false;
const tabBar=document.createElement('div');tabBar.className='vault-tabs';
document.querySelector('header').append(tabBar);
let pendingTabClick;
async function renameVaultMaterial(id,value,target){
 if(id)await library.rename(id,value);
 if(id?activeMaterial===id:target===vaultTabs[tabIndex])materialTitle=value;
 vaultTabs.forEach((tab,index)=>{
  if(id?tab.id!==id:tab!==target)return;
  tab.title=value;
  const label=tabBar.children[index]?.firstElementChild;
  if(label)label.title=label.textContent=value;
 });
}
async function editTabTitle(index,button){
 if(switching||rendering)return;
 const field=document.createElement('input');
 field.value=button.textContent;
 field.setAttribute('aria-label','修改材料名称');
 field.style.cssText='width:15em;max-width:45vw;font:inherit;color:inherit;background:transparent;border:1px solid currentColor;border-radius:5px;padding:4px';
 button.replaceWith(field);
 field.onkeydown=e=>{
  e.stopPropagation();
  if(e.isComposing)return;
  if(e.key==='Escape'){field.value='';field.blur();}
  if(e.key==='Enter'){e.preventDefault();field.blur();}
 };
 field.onblur=async()=>{
  const value=field.value.trim();
  field.replaceWith(button);
  if(!value||value===button.textContent)return;
  try{
   const tab=vaultTabs[index];
   if(index===tabIndex&&!activeMaterial&&$('input').value.trim()){
    await archiveMaterial();
    if(index!==tabIndex||!activeMaterial)throw Error();
   }
   const id=index===tabIndex?activeMaterial:tab.id;
   if(id)tab.id=id;
   await renameVaultMaterial(id,value,tab);
  }catch{status('标题保存失败，请重试。');}
 };
 field.focus();field.select();
}
function drawTabs(){
 tabBar.replaceChildren();
 vaultTabs.forEach((tab,i)=>{
  const group=document.createElement('div');group.classList.toggle('chosen',i===tabIndex);
  const button=toolButton(tab.title||'未命名',e=>{
   clearTimeout(pendingTabClick);
   if(i===tabIndex)return;
   if(!e.detail)return switchTab(i);
   pendingTabClick=setTimeout(()=>{if(button.isConnected)switchTab(i);},320);
  });
  button.ondblclick=e=>{
   clearTimeout(pendingTabClick);e.preventDefault();editTabTitle(i,button);
  };
  button.title=button.textContent;
  const close=toolButton('×',async()=>{
   if(rendering||switching)return;
   if(i===tabIndex){
    if(vaultTabs.length===1)await openVaultTab();
    else await switchTab(i?i-1:1);
    if(tabIndex===i)return;
   }
   vaultTabs.splice(i,1);if(tabIndex>i)tabIndex--;drawTabs();
  });
  close.title='关闭标签页';group.append(button,close);tabBar.append(group);
 });
 const selected=tabBar.children[tabIndex];
 if(selected)tabBar.scrollLeft+=selected.getBoundingClientRect().left-tabBar.getBoundingClientRect().left-tabBar.clientWidth/2+selected.offsetWidth/2;
}
function rememberTab(){
 const text=$('input').value;
 vaultTabs[tabIndex]={id:activeMaterial,title:materialTitle||text.trim().split('\n')[0].slice(0,48),reading,position:reading?progress():0,caret:$('input').selectionStart,outline:$('outline').checked};
 drawTabs();
}
async function snapshotTab(){
 if(pdfState){clearTimeout(pdfState.saveTimer);await savePdfState(pdfState);persist();rememberTab();return;}
 clearTimeout(saveTimer);persist();
 const text=$('input').value;
 if(text.trim()){
  await syncEdits(text);await archiveMaterial();
  if(!activeMaterial||archivedText!==text)throw Error('保存失败，请先导出 Markdown。');
 }else activeMaterial=undefined;
 rememberTab();
}
async function openVaultTab(id){
 const found=id?vaultTabs.findIndex(t=>t.id===id):-1;
 return switchTab(found<0?vaultTabs.length:found,id);
}
async function switchTab(index,id){
 if(switching||rendering)return;
 switching=true;
 try{
  await snapshotTab();
  if(id===undefined&&index<vaultTabs.length)id=vaultTabs[index].id;
  if(id&&id===activeMaterial)index=tabIndex;
  const tab=vaultTabs[index]||{id,reading:!!id};
  const doc=id?await library.get(id):null;
  if(id&&(!doc?.text||doc.trashedAt))throw Error('找不到材料。');
  $('history-dialog').close();
  if(index===tabIndex){return;}
  if(pdfState)leavePdf();else if(reading)$('edit').click();
  tabIndex=index;vaultTabs[index]=tab;
  editingSource=doc?.text??null;current='';activeMaterial=id;materialTitle=doc?.title||tab.title||'';tab.title=materialTitle;
  archivedText=$('input').value=doc?.text||'';
  archivedLanguage=$('language').value=doc?.language||$('language').value;
  archivedMarkdown=$('markdown').checked=doc?.markdown??true;
  $('outline').checked=tab.outline??doc?.outline??true;
  $('article').replaceChildren();noteRecords=[];noteKey='';dirty=true;
  $('resume').hidden=!doc;status('');drawTabs();
  if(doc?.isPdf)await displayPdf(doc);
  else if(tab.reading&&doc)await start(tab.position??doc.progress??0);
  else{persist();focusSource(tab.caret||0);}
 }catch(error){alert(error.message);throw error;}
 finally{switching=false;}
}
$('history-open').onclick=async()=>{
 try{await snapshotTab();}catch(e){alert(e.message);return;}
 $('history-dialog').showModal();searchInput.value='';void showHistory();
};
drawTabs();
document.addEventListener('keydown',e=>{
 if(e.isComposing||e.ctrlKey||e.metaKey||e.altKey||e.shiftKey||e.key.toLowerCase()!=='h'||document.querySelector('dialog[open]'))return;
 if(reading&&!getSelection().isCollapsed&&$('article').contains(getSelection().anchorNode)){
  e.preventDefault();$('note-add').click();
 }else if(e.target===$('input')&&e.target.selectionStart!==e.target.selectionEnd){
  e.preventDefault();$('highlight-text').click();
 }
});
const vocabScope=document.createElement('select');
vocabScope.add(new Option('当前材料','current'));vocabScope.add(new Option('全部材料','all'));
vocabScope.onchange=()=>dictionaryButton.onclick();
const exportWords=toolButton('导出',()=>{
 const groups=new Map();
 for(const row of dictionaryList.querySelectorAll('.dictionary-edit-row:not(.deleted-highlight):not([hidden])')){
  const name=row.dataset.material||materialTitle||$('input').value.split('\n')[0]||'未命名';
  if(!groups.has(name))groups.set(name,[]);
  groups.get(name).push({word:row.querySelector('strong').textContent,note:row.querySelector('span').textContent,time:''});
 }
 exportStudyDocument('Flow Reader 辞书',Array.from(groups,([name,rows])=>({name,rows})),false);
});
dismiss.before(vocabScope,exportWords);
async function vaultWords(doc){
 const key=await materialKey(doc.text),prefs=JSON.parse(localStorage.getItem(key+':highlights')||'{}');
 const records=JSON.parse(localStorage.getItem(key)||'[]'),words=[];
 let m=0,c=0,p=0;
 const add=(word,note,lookup,id)=>{
  if(!prefs[lookup]?.removed)words.push({key,id,lookup,word,note:note||'',tags:materialTags(doc.id)});
 };
 const blocks=!doc.markdown?[{text:doc.text,tag:'div'}]:doc.outline===false?markdownBlocks(doc.text):outlineBlocks(doc.text);
 for(const block of blocks){
  if(block.back!==undefined){
   const parts=inlineMarkdown(block.text),word=parts.map(a=>a.text).join('');
   add(word,block.back,'outline:'+(c++)+':'+word);m+=parts.filter(a=>a.tag==='mark').length;continue;
  }
  for(const chunk of block.text.match(/[\s\S]{1,1800}(?:\s|$)|[\s\S]{1,1800}/g)||['']){
   if(doc.markdown&&block.tag!=='pre')for(const item of inlineMarkdown(chunk))if(item.tag==='mark'){
    const lookup='mark:'+(m++)+':'+item.text;add(item.text,prefs[lookup]?.note,lookup);
   }
   for(const r of records)if(!r.deletedAt&&r.index===p)add(r.expression,r.note,null,r.id);
   p++;
  }
 }
 return words;
}
async function showVaultWords(){
 dictionaryList.textContent='正在读取…';exportWords.disabled=true;
 if(!dictionaryDialog.open)dictionaryDialog.showModal();
 try{
  await archiveMaterial();
  if(pdfState)await pdfState.writing;
  const fragment=document.createDocumentFragment();
  for(const info of await library.list()){
   const doc=await library.get(info.id);
   if(doc.isPdf){appendPdfEntries(doc,fragment,true);continue;}
   for(const entry of await vaultWords(doc)){
    const row=document.createElement('div');row.className='dictionary-edit-row';row.dataset.material=doc.title;
    row.dataset.tags=JSON.stringify(entry.tags);
    const jump=toolButton('',async()=>{
     dictionaryDialog.close();await openVaultTab(info.id);
     if(!reading)await start();
     const target=[...$('article').querySelectorAll('.custom-note,mark,.outline-row')].find(el=>(el.querySelector('.outline-card,.note-front')?.textContent||cleanHighlightText(el))===entry.word&&highlightNoteValue(el)===entry.note);
     target?.scrollIntoView({block:'center'});
    });
    jump.className='flow-dictionary-entry';
    const front=document.createElement('strong'),back=document.createElement('span'),source=document.createElement('small');
    front.textContent=entry.word;back.textContent=entry.note||'暂无释义';source.textContent=doc.title;
    jump.append(front,back,source);row.append(jump);attachWordActions(row,entry);fragment.append(row);
   }
  }
  if(vocabScope.value!=='all')return;
  dictionaryList.replaceChildren(fragment);
  if(!dictionaryList.children.length)dictionaryList.textContent='暂无高亮词汇';
  refreshTagFilter(dictionaryFilter,dictionaryList);
 }catch{dictionaryList.textContent='材料库读取失败';}
 finally{exportWords.disabled=false;}
}
const preview=document.createElement('dialog');preview.className='highlight-note-editor';
const detail=document.createElement('div');detail.style.whiteSpace='pre-wrap';detail.style.overflowWrap='anywhere';
let previewTarget;
preview.append(detail,toolButton('编辑',()=>{preview.close();openHighlightNote(previewTarget);}),toolButton('关闭',()=>preview.close()));
document.body.append(preview);
new MutationObserver(changes=>{
 if(document.querySelector('dialog[open]'))return;
 for(const {target} of changes){
  if(!target.matches('.custom-note.note-open,mark.markdown-note-open,.inline-card-back:not([hidden])'))continue;
  const back=target.querySelector('.note-back,.markdown-note-back,.card-back-display');
  if(!back?.offsetWidth||back.scrollHeight<=back.clientHeight&&back.scrollWidth<=back.clientWidth)continue;
  const card=back.closest('.custom-note,mark,.outline-row');
  if(!card)continue;
  const value=highlightNoteValue(card);if(!value)continue;
  previewTarget=card;detail.textContent=value;preview.showModal();break;
 }
}).observe($('article'),{subtree:true,attributes:true,attributeFilter:['class','hidden']});
$('note-body').addEventListener('keydown',e=>{
 if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();$('note-save').click();}
});
$('input').addEventListener('input',()=>{
 const active=tabBar.children[tabIndex]?.firstElementChild;
 if(active&&!materialTitle)active.textContent=$('input').value.trim().split('\n')[0].slice(0,48)||'未命名';
});
/* A portable snapshot. File handles stay in IndexedDB, never inside the file. */
const backupBar=document.createElement('div'),backupMessage=document.createElement('small');
backupBar.className='vault-backup';backupMessage.setAttribute('role','status');
const restoreInput=document.createElement('input');
restoreInput.type='file';restoreInput.accept='.json';restoreInput.hidden=true;
const saveDisk=toolButton('保存到电脑',()=>runBackup(()=>writeVault(false)));
const updateDisk=toolButton('更新本地备份',()=>runBackup(()=>writeVault(true)));
const restoreDisk=toolButton('恢复备份',()=>restoreInput.click());
updateDisk.hidden=true;
backupBar.append(saveDisk,updateDisk,restoreDisk,restoreInput);
$('history-close').before(backupBar);
backupMessage.className='vault-status';
historySearch.before(backupMessage);
let diskTarget=null;
storageReady.then(()=>{
 if(!db)return;
 const read=db.transaction('reading').objectStore('reading').get('vaultTarget');
 read.onsuccess=()=>{
  if(!diskTarget&&read.result?.handle&&window.showSaveFilePicker){
   diskTarget=read.result;updateDisk.hidden=false;
   backupMessage.textContent='已关联 '+diskTarget.handle.name+' · 手动更新';
  }
 };
});
async function runBackup(action){
 const buttons=[saveDisk,updateDisk,restoreDisk];
 buttons.forEach(b=>b.disabled=true);
 try{await action();}
 catch(error){backupMessage.textContent=error.name==='AbortError'?'操作已取消。':'操作失败 · '+error.message;}
 finally{buttons.forEach(b=>b.disabled=false);}
}
async function buildVault(){
 await snapshotTab();purgeDeletedHighlights();
 const materials=[];
 for(const item of await library.list(true)){
  const doc=await library.get(item.id);
  if(typeof doc.text!=='string')throw Error('材料读取不完整，请检查 '+item.title);
  const key=await materialKey(doc.text);
  if(doc.isPdf){doc.pdfNotes=doc.pdfNotes.filter(n=>!highlightExpired(n.deletedAt));doc.pdfData=await pdfBackup(item.id);}
  materials.push({...doc,fileTags:materialTags(item.id),folder:folders.files[item.id]||'',
   notes:JSON.parse(localStorage.getItem(key)||'[]'),
   highlights:JSON.parse(localStorage.getItem(key+':highlights')||'{}')});
 }
 if(!materials.length&&!folders.paths.length)throw Error('当前材料库为空。');
 return {format:'FlowReaderVault',version:1,savedAt:new Date().toISOString(),paths:folders.paths,materials};
}
async function writeVault(update){
 let handle;
 if(update){
  handle=diskTarget.handle;
  if(await handle.requestPermission({mode:'readwrite'})!=='granted')throw Error('无法写入，请重新选择保存位置。');
  const previous=await handle.getFile();
  if(previous.lastModified!==diskTarget.modified||previous.size!==diskTarget.size)throw Error('备份文件已在外部修改，请另存一份。');
 }else if(window.showSaveFilePicker){
  handle=await window.showSaveFilePicker({suggestedName:'Flow-Reader-Vault.json',types:[{description:'Flow Reader 备份',accept:{'application/json':['.json']}}]});
 }
 backupMessage.textContent='正在整理材料…';
 const data=await buildVault();
 const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
 if(!handle){
  const a=document.createElement('a');a.download='Flow-Reader-Vault.json';a.href=URL.createObjectURL(blob);a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  backupMessage.textContent='已发起下载，共 '+data.materials.length+' 份材料。请保留最新文件。';return;
 }
 const stream=await handle.createWritable();
 try{await stream.write(blob);await stream.close();}catch(error){await stream.abort().catch(()=>{});throw error;}
 const file=await handle.getFile();
 if(file.size!==blob.size)throw Error('备份文件大小校验失败。');
 diskTarget={handle,size:file.size,modified:file.lastModified};
 updateDisk.hidden=false;
 backupMessage.textContent='已保存 '+data.materials.length+' 份材料到 '+file.name+' · '+new Date().toLocaleString();
 try{db.transaction('reading','readwrite').objectStore('reading').put(diskTarget,'vaultTarget');}catch{}
}
function validateVault(data){
 const strings=a=>Array.isArray(a)&&a.every(v=>typeof v==='string');
 if(data?.format!=='FlowReaderVault'||data.version!==1||!strings(data.paths)||!Array.isArray(data.materials))throw Error('请选择 Flow Reader 导出的 Vault 备份。');
 const ids=new Set();
 for(const d of data.materials){
  if(!d||typeof d.id!=='string'||!/^[a-f0-9]{64}$/.test(d.id)||ids.has(d.id)||!strings([d.title,d.text,d.folder,d.language])||typeof d.markdown!=='boolean'||!Array.isArray(d.notes)||!d.highlights||typeof d.highlights!=='object'||Array.isArray(d.highlights))throw Error('材料格式不完整。');
  if(d.fileTags!==undefined&&!strings(d.fileTags))throw Error('材料标签格式错误。');
  if(d.isPdf){validatePdfBackup(d);d.pdfNotes=d.pdfNotes.filter(n=>!highlightExpired(n.deletedAt));}
  ids.add(d.id);
  for(const n of d.notes)if(!n||!strings([n.id,n.note,n.expression,n.context])||![n.index,n.start,n.end].every(Number.isInteger))throw Error('笔记格式错误。');
  for(const [k,v] of Object.entries(d.highlights))if(!/^(section|mark|outline):/.test(k)||!v||typeof v!=='object'||(v.tags&&!strings(v.tags))||(v.note!=null&&typeof v.note!=='string'))throw Error('标签或释义格式错误。');
 }
}
async function restoreVault(data){
 validateVault(data);
 await snapshotTab();
 const existing=new Set((await library.list(true)).map(d=>d.id));
 const fresh=[],pdfMerges=[],updates=new Map();
 const next={paths:[...new Set([...folders.paths,...data.paths])],files:{...folders.files},tags:{...folders.tags}};
 let skipped=0;
 for(const doc of data.materials){
  const {notes,highlights,fileTags,folder:path,...material}=doc;
  if(existing.has(doc.id)){
   const local=await library.get(doc.id);
   if(local.text!==doc.text){skipped++;continue;}
  }else fresh.push(material);
  if(fileTags&&!next.tags[doc.id])next.tags[doc.id]=fileTags;
  if(path&&!next.files[doc.id])next.files[doc.id]=path;
  if(doc.isPdf){
   if(existing.has(doc.id)){
    const local=await library.get(doc.id);
    if(!local.isPdf)continue;
    const known=new Set(local.pdfNotes.map(n=>n.id));
    const extra=doc.pdfNotes.filter(n=>!known.has(n.id));
    const old=local.bookmarks||[],seen=new Set(old.map(b=>b.id));
    const added=(doc.bookmarks||[]).filter(b=>!seen.has(b.id));
    if(extra.length||added.length)pdfMerges.push({...local,pdfNotes:[...local.pdfNotes,...extra],bookmarks:[...old,...added]});
   }
   continue;
  }
  const key=await materialKey(doc.text);
  const records=JSON.parse(updates.get(key)||localStorage.getItem(key)||'[]');
  for(const n of notes)if(!highlightExpired(n.deletedAt)&&!records.some(r=>r.id===n.id||r.index===n.index&&r.start===n.start&&r.end===n.end))records.push(n);
  const prefs=JSON.parse(updates.get(key+':highlights')||localStorage.getItem(key+':highlights')||'{}');
  for(const [k,v] of Object.entries(highlights))if(!Object.hasOwn(prefs,k))prefs[k]=highlightExpired(v.deletedAt)?{removed:true}:v;
  updates.set(key,JSON.stringify(records));updates.set(key+':highlights',JSON.stringify(prefs));
 }
 updates.set('flow-vault-v1',JSON.stringify(next));
 const previous=new Map();
 try{
  for(const [k,v] of updates){previous.set(k,localStorage.getItem(k));localStorage.setItem(k,v);}
  await new Promise((resolve,reject)=>{
   const tx=db.transaction(['materials','catalog','reading'],'readwrite');
   tx.oncomplete=resolve;tx.onabort=()=>reject(Error('材料库写入失败。'));
   for(const doc of pdfMerges)tx.objectStore('materials').put(doc);
   for(const doc of fresh){
    const {text,pdfData,pdfNotes,bookmarks,...meta}=doc;
    if(doc.isPdf){
     tx.objectStore('reading').put(decodePdfBackup(pdfData),'pdf:'+doc.id);
     delete doc.pdfData;
    }
    tx.objectStore('materials').add(doc);tx.objectStore('catalog').add(meta);
   }
  });
 }catch(error){
  for(const [k,v] of previous)if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v);
  throw error;
 }
 Object.assign(folders,next);folder=null;searchInput.value='';
 if(pdfState){
  const updated=pdfMerges.find(doc=>doc.id===activeMaterial);
  if(updated){pdfState.notes=updated.pdfNotes;pdfState.bookmarks=updated.bookmarks;refreshPdfMarks();drawBookmarks();}
 }else if(reading)await start(progress());
 await showHistory();
 backupMessage.textContent='已新增 '+fresh.length+' 份材料，已有内容优先保留。'+(skipped?'跳过 '+skipped+' 份不同版本。':'');
}
restoreInput.onchange=()=>{
 const file=restoreInput.files[0];restoreInput.value='';
 if(file)void runBackup(async()=>{
  const data=JSON.parse(await file.text());validateVault(data);
  if(confirm('从 '+file.name+' 合并恢复 '+data.materials.length+' 份材料？已有内容优先保留。'))await restoreVault(data);
 });
};

const trashLife=30*86400000;
let cleanupPending,trashBusy=false;
async function cleanVaultTrash(){
 if(cleanupPending)return cleanupPending;
 cleanupPending=(async()=>{
  const cutoff=Date.now()-trashLife;
  const all=await library.list(true);
  if(!all.some(r=>r.trashedAt&&r.trashedAt<=cutoff))return;
  const expired=await library.purgeTrash(cutoff);
  if(!expired)return;
  for(const id of expired.ids){delete folders.files[id];delete folders.tags[id];}
  saveFolders();
  for(const text of expired.texts){
   const key=await materialKey(text);
   localStorage.removeItem(key);localStorage.removeItem(key+':highlights');
  }
 })();
 try{await cleanupPending;}finally{cleanupPending=null;}
}
function scheduledCleanup(){
 if(!library)return;
 if($('history-dialog').open)void showHistory();
 else cleanVaultTrash().catch(()=>status('垃圾箱清理失败，下次打开将重试。'));
}
storageReady.then(scheduledCleanup);
setInterval(()=>{
 if(!library||trashBusy)return;
 if($('history-dialog').open&&folder===trashFolder)void showHistory();
 else cleanVaultTrash().catch(()=>status('垃圾箱清理失败，下次打开将重试。'));
},3600000);

const selectLabel=document.createElement('label'),selectEvery=document.createElement('input');
selectEvery.type='checkbox';selectLabel.className='vault-select';
const selectCount=document.createElement('span');selectLabel.append(selectEvery,selectCount);
historySearch.prepend(selectLabel);
const selectedFiles=new Set();
let visibleFiles=[],viewTrash=false;
const trashMenu=document.createElement('div');
const tagAction=toolButton('编辑标签',editFileTags);
const trashAction=toolButton('',()=>changeVaultTrash(pickedFiles(),viewTrash));
trashMenu.append(tagAction,trashAction);
trashMenu.hidden=true;trashMenu.className='vault-context';$('history-dialog').append(trashMenu);
function refreshVaultSelection(){
 const n=selectedFiles.size;
 selectEvery.checked=n>0&&n===visibleFiles.length;
 selectEvery.indeterminate=n>0&&n<visibleFiles.length;
 selectEvery.disabled=!visibleFiles.length;
 selectCount.textContent=n?'全选 · '+n:'全选';
 for(const box of $('history-list').querySelectorAll('.vault-check')){
  box.checked=selectedFiles.has(box.value);
  box.parentElement.classList.toggle('vault-selected',box.checked);
 }
}
function resetVaultSelection(files,trash){
 visibleFiles=files;viewTrash=trash;selectedFiles.clear();refreshVaultSelection();
}
function selectVisible(on){
 selectedFiles.clear();
 if(on)for(const file of visibleFiles)selectedFiles.add(file.id);
 refreshVaultSelection();
}
selectEvery.onchange=()=>selectVisible(selectEvery.checked);
function bindVaultSelection(row,record,open){
 const box=document.createElement('input');box.type='checkbox';box.value=record.id;
 box.className='vault-check';box.setAttribute('aria-label','选择 '+record.title);
 box.onchange=()=>{
  if(box.checked)selectedFiles.add(record.id);else selectedFiles.delete(record.id);
  refreshVaultSelection();
 };
 open.onclick=e=>{
  clearTimeout(openTimer);
  if(viewTrash||e.ctrlKey||e.metaKey){box.click();return;}
  if(!e.detail)return void openVaultTab(record.id);
  if(e.detail===1)openTimer=setTimeout(()=>{
   if(!open.isConnected||!$('history-dialog').open)return;
   if(selectedFiles.size)box.click();else void openVaultTab(record.id);
  },420);
 };
 row.oncontextmenu=e=>{
  if(!row.contains(box)||trashBusy)return;
  e.preventDefault();
  if(!selectedFiles.has(record.id)){selectedFiles.clear();selectedFiles.add(record.id);refreshVaultSelection();}
  clearTimeout(openTimer);tagAction.hidden=viewTrash;
  trashAction.textContent=(viewTrash?'恢复':'删除')+' · '+selectedFiles.size+' 份材料';
  trashMenu.hidden=false;
  const rect=$('history-dialog').getBoundingClientRect();
  trashMenu.style.left=Math.max(rect.left+4,Math.min(e.clientX,rect.right-trashMenu.offsetWidth-5))+'px';
  trashMenu.style.top=Math.max(rect.top+4,Math.min(e.clientY,rect.bottom-trashMenu.offsetHeight-5))+'px';
  (viewTrash?trashAction:tagAction).focus({preventScroll:true});
 };
 return box;
}
$('history-dialog').addEventListener('pointerdown',e=>{if(!trashMenu.contains(e.target))trashMenu.hidden=true;});
$('history-dialog').addEventListener('close',()=>{trashMenu.hidden=true;});
$('history-list').addEventListener('scroll',()=>{trashMenu.hidden=true;});
$('history-dialog').addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!trashMenu.hidden){e.preventDefault();trashMenu.hidden=true;}
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'&&!e.target.matches('input:not([type=checkbox]),textarea')){
  e.preventDefault();selectVisible(true);
 }
});
function closeTrashedTabs(ids){
 if(ids.has(activeMaterial)){
  clearTimeout(saveTimer);
  if(pdfState)leavePdf();else if(reading)$('edit').click();
  activeMaterial=undefined;materialTitle='';editingSource=null;
  current=archivedText=$('input').value='';
  $('article').replaceChildren();noteRecords=[];noteKey='';saved=undefined;
  $('resume').hidden=true;dirty=false;renderEditor();
  vaultTabs[tabIndex]={};
 }
 const active=vaultTabs[tabIndex];
 vaultTabs=vaultTabs.filter(tab=>!ids.has(tab.id));
 tabIndex=vaultTabs.indexOf(active);drawTabs();
}
async function changeVaultTrash(files,restore){
 if(trashBusy||!files.length)return;
 trashBusy=true;trashMenu.hidden=true;
 const ids=new Set(files.flatMap(file=>[file.id,...file.versions.map(v=>v.id)]));
 try{
  await library.setTrash(ids,restore?null:Date.now(),Date.now()-trashLife);
  if(!restore)closeTrashedTabs(ids);
  backupMessage.textContent=restore?'已恢复 '+files.length+' 份材料':'已移入垃圾箱 · 30 天内可恢复';
  await showHistory();
 }catch{backupMessage.textContent='操作未完成，请重新打开材料库查看。';}
 finally{trashBusy=false;}
}
