// Material search and names are independent of the text hash and note IDs.
const historySearch=document.createElement('form');historySearch.className='history-search';
const searchInput=document.createElement('input');searchInput.type='search';searchInput.placeholder='搜索历史材料';searchInput.setAttribute('aria-label','搜索历史材料标题或正文');
const searchButton=document.createElement('button');searchButton.textContent='搜索';searchButton.type='submit';historySearch.append(searchInput,searchButton);
$('history-list').before(historySearch);
let historyGeneration=0;
async function showHistory(){
 trashMenu.hidden=true;
 const version=++historyGeneration;await storageReady;if(!library){$('history-list').textContent='本地存储不可用。';return;}
 try{
  await cleanVaultTrash();
  const files=await vaultFiles(true),query=searchInput.value.trim().toLocaleLowerCase();
  if(version!==historyGeneration)return;
  const inTrash=folder===trashFolder,live=files.filter(r=>!r.trashedAt);
  const records=inTrash?files.filter(r=>r.trashedAt).sort((a,b)=>b.trashedAt-a.trashedAt):live;
  drawFolders(live,files.length-live.length);
  refreshFileTags(live,inTrash);
  const matches=[];
  for(const record of records){
   const tags=materialTags(record.id);
   if(!inTrash&&(!inFolder(record.id)||(fileFilter.value&&!tags.includes(fileFilter.value))))continue;
   if(!query||record.title.toLocaleLowerCase().includes(query))matches.push(record);
   else {const material=await library.get(record.id);if(material.text?.toLocaleLowerCase().includes(query))matches.push(record);}
  }
  if(version!==historyGeneration)return;
  resetVaultSelection(matches,inTrash);
  $('history-list').replaceChildren();
  if(!matches.length)$('history-list').textContent=query?'没有找到匹配材料。':inTrash?'垃圾箱为空':'暂无历史材料。';
  for(const record of matches){
   const row=document.createElement('div');row.className='history-result';
   const open=document.createElement('button');open.className='history-item';
   const title=document.createElement('strong');title.textContent=record.title;
   const meta=document.createElement('small');meta.textContent=new Date(record.importedAt).toLocaleDateString();open.append(title,meta);
   const check=bindVaultSelection(row,record,open);
   row.append(check);
   if(inTrash){
    meta.textContent='剩余 '+Math.ceil((record.trashedAt+trashLife-Date.now())/86400000)+' 天 · 到期永久删除';
    row.append(open,toolButton('恢复',()=>changeVaultTrash([record],true)));
    $('history-list').append(row);continue;
   }
   if(materialTags(record.id).length)meta.textContent+=' · '+materialTags(record.id).map(t=>'#'+t).join(' ');
   open.title='单击打开，双击改名，拖到文件夹归类';
   open.draggable=true;
   open.ondragstart=e=>{
    clearTimeout(openTimer);
    e.dataTransfer.effectAllowed='move';
    e.dataTransfer.setData('application/x-flow-id',record.id);
   };
   open.ondblclick=e=>{
    clearTimeout(openTimer);e.preventDefault();
    const field=document.createElement('input');field.value=record.title;field.maxLength=200;field.setAttribute('aria-label','材料标题');
    const confirm=document.createElement('button'),cancel=document.createElement('button');confirm.textContent='保存';cancel.textContent='取消';
    row.replaceChildren(field,confirm,cancel);field.focus();field.select();
    const commit=async()=>{const value=field.value.trim();if(!value){field.setCustomValidity('请输入标题');field.reportValidity();return;}confirm.disabled=true;try{await renameVaultMaterial(record.id,value);await showHistory();}catch{confirm.disabled=false;status('标题保存失败，请重试。');}};
    confirm.onclick=commit;cancel.onclick=showHistory;field.oninput=()=>field.setCustomValidity('');field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();void commit();}if(e.key==='Escape')void showHistory();};
   };
   row.append(open);
   if(record.versions.length){
    const versions=document.createElement('select');
    versions.setAttribute('aria-label','查看历史版本');
    versions.add(new Option('旧版本 · '+record.versions.length,''));
    for(const old of record.versions)versions.add(new Option(new Date(old.updatedAt).toLocaleString()+' · '+old.title,old.id));
    versions.onchange=()=>{if(versions.value)void openVaultTab(versions.value);};
    row.append(versions);
   }
   $('history-list').append(row);
  }
 }catch{if(version===historyGeneration)$('history-list').textContent='历史读取失败，请重试。';}
}
$('history-open').onclick=()=>{$('history-dialog').showModal();searchInput.value='';void showHistory();};
historySearch.onsubmit=e=>{e.preventDefault();void showHistory();};
let searchDelay;searchInput.oninput=()=>{clearTimeout(searchDelay);searchDelay=setTimeout(showHistory,180);};

const dictionaryButton=document.createElement('button');dictionaryButton.id='flow-dictionary';dictionaryButton.title='辞书';dictionaryButton.setAttribute('aria-label','打开辞书');
dictionaryButton.innerHTML='<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12 5C8 3 5 3 2 4v15c4-1 7-1 10 1 3-2 6-2 10-1V4c-3-1-6-1-10 1v15M5 8h4M5 12h4M15 8h4M15 12h4"/></svg>';
$('flip').closest('label').before(dictionaryButton);
const dictionaryDialog=document.createElement('dialog');dictionaryDialog.className='flow-dictionary-dialog';dictionaryDialog.setAttribute('aria-label','辞书');
const heading=document.createElement('div');heading.className='history-heading';const caption=document.createElement('strong');caption.textContent='辞书';const dismiss=document.createElement('button');dismiss.textContent='×';dismiss.setAttribute('aria-label','关闭辞书');dismiss.onclick=()=>dictionaryDialog.close();heading.append(caption,dismiss);
const dictionaryList=document.createElement('div');dictionaryList.className='flow-dictionary-list';dictionaryDialog.append(heading,dictionaryList);document.body.append(dictionaryDialog);
dictionaryButton.onclick=async()=>{
 if(!reading&&$('input').value.trim())await start();
 if(vocabScope.value==="all")return showVaultWords();
 if(pdfState)return showPdfDictionary();
 purgeDeletedHighlights();
 dictionaryList.replaceChildren();
 renderDeletedHighlights();
 const article=$('article');
 for(const target of article.querySelectorAll('.outline-row,.custom-note,mark')){
  if(target.tagName==='MARK'&&target.closest('.outline-row,.custom-note'))continue;
  if(target.classList.contains('highlight-removed'))continue;
  let front,back;
  if(target.matches('.outline-row')){front=target.querySelector('.outline-card').textContent;back=target.querySelector('.inline-note-editor').value;}
  else if(target.matches('.custom-note')){const record=noteRecords.find(r=>r.id===target.dataset.noteId);front=record?.expression||target.querySelector('.note-front').textContent;back=record?.note||'';}
  else {front=cleanHighlightText(target);back=readHighlightPreferences()[highlightKey(target)]?.note||'';}
  const row=document.createElement('button');row.className='flow-dictionary-entry';
  const word=document.createElement('strong'),meaning=document.createElement('span');word.textContent=front;meaning.textContent=back||'暂无释义';row.append(word,meaning);
  row.onclick=()=>{dictionaryDialog.close();target.scrollIntoView({behavior:'smooth',block:'center'});const focus=target.matches('.outline-row')?target.querySelector('.outline-card'):target;focus.focus?.({preventScroll:true});target.classList.add('dictionary-located');setTimeout(()=>target.classList.remove('dictionary-located'),1800);};
  const wrapper=document.createElement('div');wrapper.className='dictionary-edit-row';
  const edit=document.createElement('button');edit.className='dictionary-note-edit';edit.textContent='✎';edit.setAttribute('aria-label','修改背面：'+front);edit.title='修改背面';
  edit.onclick=()=>openHighlightNote(target,()=>{meaning.textContent=highlightNoteValue(target)||'暂无释义';});
  wrapper.append(row,edit);
  attachWordActions(wrapper,{key:noteKey,id:target.dataset.noteId,lookup:target.matches('.custom-note')?null:highlightKey(target),word:front,note:back});
  dictionaryList.append(wrapper);wrapper.dataset.tags=JSON.stringify(materialTags(activeMaterial));
 }
 if(!dictionaryList.children.length)dictionaryList.textContent='当前材料还没有高亮词或列表卡片。';refreshTagFilter(dictionaryFilter,dictionaryList);dictionaryDialog.showModal();
};
// Dictionary words keep their existing preview; personal highlights stay in place.
function sizeInlineBacks(){
 for(const item of $('article').querySelectorAll('.word.flipped')){
  const paragraph=item.closest('.paragraph');if(!paragraph)continue;
  const bounds=paragraph.getBoundingClientRect(),own=item.getBoundingClientRect();
  item.style.setProperty('--back-left',(bounds.left-own.left)+'px');item.style.setProperty('--back-width',bounds.width+'px');
 }
}
new MutationObserver(sizeInlineBacks).observe($('article'),{subtree:true,attributes:true,attributeFilter:['class']});
window.addEventListener('resize',sizeInlineBacks);
// Per-material preferences keep text and source notes intact when removing a highlight.
function readHighlightPreferences(){try{return JSON.parse(localStorage.getItem(noteKey+':highlights')||'{}');}catch{return {};}}
function writeHighlightPreference(key,value){const records=readHighlightPreferences();records[key]={...records[key],...value};try{localStorage.setItem(noteKey+':highlights',JSON.stringify(records));return true;}catch{status('高亮设置保存失败，请重试。');return false;}}
function cleanHighlightText(target){const copy=target.cloneNode(true);copy.querySelectorAll('.meaning,.markdown-note-back').forEach(n=>n.remove());return copy.textContent;}
function highlightKey(target){
 if(target.matches('.outline-row'))return 'outline:'+Array.from($('article').querySelectorAll('.outline-row')).indexOf(target)+':'+target.querySelector('.outline-card').textContent;
 return 'mark:'+Array.from($('article').querySelectorAll('mark')).indexOf(target)+':'+cleanHighlightText(target);
}
function applyHighlightPreferences(){
 const records=readHighlightPreferences();
 for(const target of $('article').querySelectorAll('.outline-row,mark')){
  if(target.tagName==='MARK'&&target.closest('.outline-row,.custom-note'))continue;
  target.classList.toggle('highlight-removed',!!records[highlightKey(target)]?.removed);
  if(records[highlightKey(target)]?.removed){if(target.matches('.outline-row')){target.querySelector('.inline-card-back').hidden=true;const front=target.querySelector('.outline-card');front.style.visibility='';front.setAttribute('aria-expanded','false');}}
 }
}
function highlightNoteValue(target){
 if(target.matches('.outline-row'))return target.querySelector('.inline-note-editor').value;
 if(target.matches('.custom-note'))return noteRecords.find(r=>r.id===target.dataset.noteId)?.note||'';
 return readHighlightPreferences()[highlightKey(target)]?.note||'';
}
const highlightEditor=document.createElement('dialog');highlightEditor.className='highlight-note-editor';highlightEditor.setAttribute('aria-label','编辑背面笔记');
const highlightText=document.createElement('textarea');highlightText.setAttribute('aria-label','背面内容');
const noteActions=document.createElement('div');noteActions.className='highlight-note-actions';const cancelNote=document.createElement('button'),saveNote=document.createElement('button');cancelNote.textContent='取消';saveNote.textContent='完成';cancelNote.onclick=()=>highlightEditor.close();noteActions.append(cancelNote,saveNote);highlightEditor.append(highlightText,noteActions);document.body.append(highlightEditor);
let editingHighlight,afterHighlightSave;
function openHighlightNote(target,after){editingHighlight=target;afterHighlightSave=after;highlightText.value=highlightNoteValue(target);highlightEditor.showModal();highlightText.focus();}
saveNote.onclick=()=>{
 const target=editingHighlight;if(!target?.isConnected){highlightEditor.close();return;}
 if(target.matches('.outline-row')){const editor=target.querySelector('.inline-note-editor');editor.value=highlightText.value;editor.dispatchEvent(new Event('input',{bubbles:true}));}
 else if(target.matches('.custom-note')){const record=noteRecords.find(r=>r.id===target.dataset.noteId);if(!record)return;const previous=record.note;record.note=highlightText.value;if(!saveNotes()){record.note=previous;return;}target.querySelector('.note-back').textContent=record.note;}
 else if(!writeHighlightPreference(highlightKey(target),{note:highlightText.value}))return;
 highlightEditor.close();afterHighlightSave?.();
};
highlightText.onkeydown=e=>{if(!e.shiftKey&&!e.isComposing&&e.keyCode!==229&&e.key==='Enter'){e.preventDefault();saveNote.click();}};
const highlightMenu=document.createElement('div');highlightMenu.className='highlight-context-menu';highlightMenu.hidden=true;highlightMenu.setAttribute('role','menu');
const removeHighlight=document.createElement('button'),editHighlight=document.createElement('button');removeHighlight.textContent='删除高亮';editHighlight.textContent='笔记';for(const button of [removeHighlight,editHighlight])button.setAttribute('role','menuitem');highlightMenu.append(removeHighlight,editHighlight);document.body.append(highlightMenu);
let contextHighlight;
$('article').addEventListener('contextmenu',event=>{
 const target=event.target.closest('.custom-note,.outline-row,mark');
 if(!target||target.closest('.highlight-removed'))return;
 event.preventDefault();event.stopImmediatePropagation();contextHighlight=target.closest('.outline-row')||target;highlightMenu.hidden=false;
 highlightMenu.style.left=Math.max(8,Math.min(event.clientX,innerWidth-highlightMenu.offsetWidth-8))+'px';highlightMenu.style.top=Math.max(8,Math.min(event.clientY,innerHeight-highlightMenu.offsetHeight-8))+'px';removeHighlight.focus();
},true);
editHighlight.onclick=()=>{highlightMenu.hidden=true;openHighlightNote(contextHighlight);};
removeHighlight.onclick=()=>{
 highlightMenu.hidden=true;const target=contextHighlight;if(!target?.isConnected)return;
 if(target.matches('.custom-note')){const record=noteRecords.find(r=>r.id===target.dataset.noteId);if(!record)return;record.deletedAt=Date.now();if(!saveNotes()){delete record.deletedAt;return;}const paragraph=target.closest('.paragraph');if(paragraph)fillParagraph(paragraph,!!paragraph.dataset.active);}
 else if(writeHighlightPreference(highlightKey(target),{removed:true,deletedAt:Date.now(),front:target.matches('.outline-row')?target.querySelector('.outline-card').textContent:cleanHighlightText(target),note:highlightNoteValue(target)}))applyHighlightPreferences();
};
document.addEventListener('pointerdown',e=>{if(!highlightMenu.contains(e.target))highlightMenu.hidden=true;});
document.addEventListener('keydown',e=>{if(e.key==='Escape')highlightMenu.hidden=true;});window.addEventListener('scroll',()=>{highlightMenu.hidden=true;},true);
// Removed list highlights remain readable, but no longer flip or enter the dictionary.
$('article').addEventListener('click',e=>{if(e.target.closest('.highlight-removed')){e.stopImmediatePropagation();}},true);

async function migrateHighlightNotes(text){
 const oldKey=noteKey,preferences=readHighlightPreferences(),records=noteRecords.slice();
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
 const nextKey='flow-notes-'+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
 try{localStorage.setItem(nextKey+':highlights',JSON.stringify(preferences));localStorage.setItem(nextKey,JSON.stringify(records));if(current===text&&noteKey===oldKey)noteKey=nextKey;}catch{status('笔记关联保存失败，请保留原文。');}
}
const highlightRetentionMs=3*24*60*60*1000;
function highlightExpired(deletedAt,now=Date.now()){return Number.isFinite(deletedAt)&&now-deletedAt>=highlightRetentionMs;}
function purgeDeletedHighlights(){
 // Expiry is checked at startup/open and periodically while the page is running.
 try{
  for(const key of Object.keys(localStorage)){
   if(!key.startsWith('flow-notes-'))continue;
   const value=JSON.parse(localStorage.getItem(key)||'null');let changed=false;
   if(key.endsWith(':highlights')&&value&&!Array.isArray(value)){
    for(const [id,record] of Object.entries(value))if(highlightExpired(record?.deletedAt)){value[id]={removed:true};changed=true;}
    if(changed)localStorage.setItem(key,JSON.stringify(value));
   }else if(Array.isArray(value)){
    const kept=value.filter(r=>!highlightExpired(r.deletedAt));if(kept.length!==value.length)localStorage.setItem(key,JSON.stringify(kept));
   }
  }
  noteRecords=noteRecords.filter(r=>!highlightExpired(r.deletedAt));
 }catch{status('已删除高亮清理失败，请检查本地存储空间。');}
}
function redrawHighlightParagraphs(){for(const paragraph of $('article').querySelectorAll('.paragraph'))fillParagraph(paragraph,!!paragraph.dataset.active);}
function renderDeletedHighlights(){
 const preferences=readHighlightPreferences();
 const entries=[...noteRecords.filter(r=>r.deletedAt).map(r=>({kind:'custom',id:r.id,front:r.expression,note:r.note,deletedAt:r.deletedAt})),...Object.entries(preferences).filter(([,r])=>r.removed&&r.deletedAt).map(([id,r])=>({...r,id,kind:'source'}))].sort((a,b)=>b.deletedAt-a.deletedAt);
 for(const entry of entries){
  const row=document.createElement('div');row.className='dictionary-edit-row deleted-highlight';
  const body=document.createElement('button');body.className='flow-dictionary-entry';const front=document.createElement('strong'),back=document.createElement('span');front.textContent=entry.front;back.textContent=entry.note||'暂无释义';body.append(front,back);body.title='已删除，保留 3 天';
  body.onclick=()=>{const dialog=document.createElement('dialog');dialog.className='highlight-note-editor';const text=document.createElement('div'),close=document.createElement('button');text.style.whiteSpace='pre-wrap';text.textContent=entry.note||'暂无释义';close.textContent='关闭';close.onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();dialog.append(text,close);document.body.append(dialog);dialog.showModal();};
  const restore=document.createElement('button');restore.textContent='恢复';restore.setAttribute('aria-label','恢复高亮：'+entry.front);
  restore.onclick=()=>{
   if(highlightExpired(entry.deletedAt)){purgeDeletedHighlights();void dictionaryButton.onclick();return;}
   if(entry.kind==='custom'){
    const record=noteRecords.find(r=>r.id===entry.id);if(!record)return;
    if(noteRecords.some(r=>!r.deletedAt&&r.index===record.index&&r.context===record.context&&r.start<record.end&&r.end>record.start)){status('该位置已有新高亮，请先处理重叠标记再恢复。');return;}
    const removed=record.deletedAt;delete record.deletedAt;if(!saveNotes()){record.deletedAt=removed;return;}redrawHighlightParagraphs();
   }else {if(!writeHighlightPreference(entry.id,{removed:false,deletedAt:null}))return;applyHighlightPreferences();}
   void dictionaryButton.onclick();
  };
  row.append(body,restore);dictionaryList.append(row);
 }
}
purgeDeletedHighlights();
setInterval(()=>{purgeDeletedHighlights();if(dictionaryDialog.open&&!highlightEditor.open)void dictionaryButton.onclick();},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)purgeDeletedHighlights();});
// Markdown ==highlights== have their own saved note, rather than flipping a nested word.
const markdownFlipTimers=new WeakMap();
$('article').addEventListener('click',event=>{
 const mark=event.target.closest('mark');if(!mark||mark.closest('.outline-row,.custom-note,.highlight-removed')||getSelection().toString())return;
 event.stopImmediatePropagation();
 let back=mark.querySelector('.markdown-note-back');if(!back){back=document.createElement('span');back.className='markdown-note-back';mark.append(back);}
 back.textContent=highlightNoteValue(mark)||'暂无笔记';
 clearTimeout(markdownFlipTimers.get(mark));mark.classList.toggle('markdown-note-open');sizeInlineBacks();
 if(mark.classList.contains('markdown-note-open'))markdownFlipTimers.set(mark,setTimeout(()=>mark.classList.remove('markdown-note-open'),5000));
},true);
let editingSource=null;
const newPage=document.createElement('button');
newPage.textContent='＋ 新建';
$('start').before(newPage);
newPage.onclick=()=>openVaultTab();
function readingOffset(){
 const top=document.querySelector('header').getBoundingClientRect().bottom+2;
 const article=$('article'),input=$('input');
 const focused=document.activeElement?.closest('.outline-row,.paragraph');
 const block=focused||[...article.children].find(el=>el.getBoundingClientRect().bottom>top);
 if(!block)return 0;
 const index=Array.from(article.children).indexOf(block);
 const rect=block.getBoundingClientRect();
 const text=block.querySelector('.outline-card')?.textContent||noteParagraphs.get(block)||block.textContent;
 const fragment=text.trim().replace(/^• /,'').slice(0,36);
 let from=0;
 for(const el of Array.from(article.children).slice(0,index)){
  const t=(el.querySelector('.outline-card')?.textContent||noteParagraphs.get(el)||'').trim().replace(/^• /,'').slice(0,36);
  if(t){const found=input.value.indexOf(t,from);if(found>=0)from=found+t.length;}
 }
 let offset=fragment?input.value.indexOf(fragment,from):-1;
 if(offset<0)offset=from;
 if(rect.height>80 && rect.top<top){
  const caret=document.caretPositionFromPoint?.(rect.left+6,top+12);
  if(caret&&block.contains(caret.offsetNode)){
   const range=document.createRange();range.selectNodeContents(block);range.setEnd(caret.offsetNode,caret.offset);
   offset+=range.toString().length;
  }else offset+=Math.floor(text.length*(top-rect.top)/rect.height);
 }
 return Math.min(offset,input.value.length);
}
function focusSource(offset){
 renderEditor();inputAt(offset);if(sourceInput.value)openSourceAt(offset,true);else activeLine?.focus();
}
function tagFilter(container,label){
 const select=document.createElement('select');select.setAttribute('aria-label',label);
 select.className='section-filter';container.before(select);return select;
}

const dictionaryFilter=tagFilter(dictionaryList,'按标签筛选辞书');
function refreshTagFilter(select,container){
 const old=select.value,items=[...container.children];
 const tags=items.map(el=>JSON.parse(el.dataset.tags||'[]'));
 const all=new Set(tags.flat());
 select.replaceChildren(new Option('全部标签',''));
 for(const tag of all)select.add(new Option(tag,tag));
 select.value=all.has(old)?old:'';
 select.onchange=()=>{
  items.forEach((el,i)=>el.hidden=!!select.value&&!tags[i].includes(select.value));
  if(container===dictionaryList)resetWordChecks();
 };
 select.onchange();
}
function setupSections(){
 const links=$('toc-list').querySelectorAll('a');
 let i=0;
 for(const block of $('article').children){
  if(!/^H[1-6]$/.test(block.tagName))continue;
  const link=links[i++];
  if(!link)continue;
  link.textContent=noteParagraphs.get(block)||block.textContent;
  link.title='拖动调整顺序，拖到新建可拆分本节';
  bindSectionDrag(link,i-1);
 }
}
async function materialKey(text){
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
 return 'flow-notes-'+Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
}
async function syncEdits(text){
 if(editingSource===null||editingSource===text)return;
 const old=await materialKey(editingSource),key=await materialKey(text);
 const prefs=JSON.parse(localStorage.getItem(old+':highlights')||'{}');
 const marksByText=new Map();
 const occurrences=value=>[...value.matchAll(/==([^=\n]+)==/g)].map(m=>m[1]);
 occurrences(text).forEach((word,i)=>{
  if(!marksByText.has(word))marksByText.set(word,[]);
  marksByText.get(word).push(i);
 });
 const mapped={};
 occurrences(editingSource).forEach((word,i)=>{
  const index=marksByText.get(word)?.shift(),key='mark:'+i+':'+word;
  if(index!==undefined&&prefs[key])mapped['mark:'+index+':'+word]=prefs[key];
  delete prefs[key];
 });
 Object.assign(prefs,mapped);
 const records=JSON.parse(localStorage.getItem(old)||'[]');
 const prior=JSON.parse(localStorage.getItem(key)||'[]');
 const lines=($('outline').checked?outlineBlocks(text):markdownBlocks(text)).filter(b=>b.back===undefined).map(b=>inlineMarkdown(b.text).map(p=>p.text).join(''));
 for(const record of records){
  if(prior.some(r=>r.id===record.id))continue;
  if($('markdown').checked&&lines[record.index]!==record.context){
   const match=lines.indexOf(record.context);
   if(match>=0)record.index=match;
   else if(lines[record.index]?.includes(record.expression)){
    record.context=lines[record.index];record.start=record.context.indexOf(record.expression);record.end=record.start+record.expression.length;
   }
  }
  prior.push(record);
 }
 localStorage.setItem(key,JSON.stringify(prior));
 localStorage.setItem(key+':highlights',JSON.stringify({...prefs,...JSON.parse(localStorage.getItem(key+':highlights')||'{}')}));
 editingSource=text;
}
async function portableMarkdown(text){
 if(!text.trim())return text;
 await syncEdits(text);
 const key=await materialKey(text);
 const notes=JSON.parse(localStorage.getItem(key)||'[]').filter(n=>!n.deletedAt);
 const prefs=JSON.parse(localStorage.getItem(key+':highlights')||'{}');
 for(const k in prefs)if(prefs[k].removed)prefs[k]={removed:true};
 if(!notes.length&&!Object.keys(prefs).length)return text;
 const data={notes,prefs,markdown:$('markdown').checked,outline:$('outline').checked};
 return text+'\n\n<!-- FlowReader:v1 '+JSON.stringify(data).replaceAll('<','\\u003c').replaceAll('>','\\u003e').replaceAll('--','\\u002d\\u002d')+' -->\n';
}
async function unpackMarkdown(raw){
 const source=raw.replace(/\r\n?/g,'\n');
 const match=/\n\n<!-- FlowReader:v1 (.+) -->\s*$/.exec(source);
 if(!match)return {text:source};
 const text=source.slice(0,match.index),data=JSON.parse(match[1]),key=await materialKey(text);
 const notes=JSON.parse(localStorage.getItem(key)||'[]');
 for(const n of data.notes){
  if(typeof n.id==='string'&&typeof n.context==='string'&&typeof n.note==='string'&&typeof n.expression==='string'&&n.context.slice(n.start,n.end)===n.expression&&!notes.some(old=>old.id===n.id||old.index===n.index&&old.start===n.start))notes.push(n);
 }
 const prefs=JSON.parse(localStorage.getItem(key+':highlights')||'{}');
 for(const [k,v] of Object.entries(data.prefs)){
  if(!/^(section|mark|outline):/.test(k)||prefs[k]||!v)continue;
  prefs[k]={note:typeof v.note==='string'?v.note:'',removed:!!v.removed,tags:Array.isArray(v.tags)?v.tags.filter(t=>typeof t==='string'):[]};
 }
 localStorage.setItem(key,JSON.stringify(notes));localStorage.setItem(key+':highlights',JSON.stringify(prefs));
 $('outline').checked=!!data.outline;
 return {text,markdown:!!data.markdown};
}
const sourceNotes=new Map();
async function editSourceMeaning(start){
 const text=$('input').value;
 await syncEdits(text);
 editingSource=text;
 const key=await materialKey(text);
 const index=(text.slice(0,start).match(/==[^=\n]+==/g)||[]).length;
 const front=text.slice(start+2,text.indexOf('==',start+2));
 const dialog=document.createElement('dialog');dialog.className='highlight-note-editor';
 const area=document.createElement('textarea');area.placeholder='输入背面释义';
 const done=document.createElement('button');done.textContent='完成';
 const cancel=document.createElement('button');cancel.textContent='取消';cancel.onclick=()=>dialog.close();
 done.onclick=()=>{
  const prefs=JSON.parse(localStorage.getItem(key+':highlights')||'{}');
  prefs['mark:'+index+':'+front]={note:area.value};sourceNotes.clear();sourceNotes.set(text,prefs);
  localStorage.setItem(key+':highlights',JSON.stringify(prefs));dialog.close();
 };
 area.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();done.click();}};
 dialog.append(front,area,cancel,done);document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.showModal();area.focus();
}
function copyStudyText(event){
 if(event.target===$('input')&&!reading){
  const input=$('input'),a=input.selectionStart,b=input.selectionEnd;
  if(a===b)return;
  const text=input.value;
  const matches=[...text.matchAll(/==([^=\n]+)==/g)];
  const index=matches.findIndex(m=>a>=m.index&&b<=m.index+m[0].length&&a<=m.index+2&&b>=m.index+m[0].length-2);
  if(index<0)return;
  const front=matches[index][1];
  const note=(sourceNotes.get(text)||readHighlightPreferences())['mark:'+index+':'+front]?.note;
  if(!note)return;
  event.clipboardData.setData('text/plain','- '+front+'\n'+note.split('\n').map(t=>'  - '+t).join('\n'));
  event.preventDefault();
  if(event.type==='cut'){
   input.setRangeText('',matches[index].index,matches[index].index+matches[index][0].length,'start');
   input.dispatchEvent(new Event('input',{bubbles:true}));
  }
  return;
 }
 const selection=getSelection();
 if(!reading||!event.clipboardData||!selection.rangeCount||selection.isCollapsed||document.querySelector('dialog[open]'))return;
 const range=selection.getRangeAt(0);
 if(!$('article').contains(range.commonAncestorContainer)||event.target.closest('textarea,input'))return;
 const cards=[];
 for(const el of $('article').querySelectorAll('.outline-row,.custom-note,mark')){
  if(!range.intersectsNode(el)||el.closest('.highlight-removed')||el.matches('mark')&&el.closest('.outline-row,.custom-note'))continue;
  const front=el.querySelector('.outline-card,.note-front')?.textContent||cleanHighlightText(el);
  const note=highlightNoteValue(el);
  if(front&&selection.toString().includes(front))cards.push({front,note});
 }
 if(!cards.length)return;
 const clone=range.cloneContents();
 clone.querySelectorAll('.inline-card-back,.note-back,.note-return,.meaning,.markdown-note-back').forEach(n=>n.remove());
 const selected=clone.textContent.trim();
 const onlyCards=selected.replace(/\s/g,'')===cards.map(c=>c.front).join('').replace(/\s/g,'');
 const entries=cards.map(c=>'- '+c.front+'\n'+c.note.split('\n').map(line=>'  - '+line).join('\n')).join('\n');
 event.clipboardData.setData('text/plain',(onlyCards?'':selection.toString()+'\n\n')+entries);
 event.preventDefault();
}
for(const action of ['copy','cut'])document.addEventListener(action,copyStudyText);

let draggedSection=null, movingSection=false;
function clearSectionDrag(){
 draggedSection=null;
 document.body.classList.remove('moving-section');
 document.querySelectorAll('[data-drop-edge]').forEach(el=>delete el.dataset.dropEdge);
}
function bindSectionDrag(link,index){
 link.draggable=true;
 link.ondragstart=e=>{
  if(movingSection||rendering){e.preventDefault();return;}
  draggedSection=index;
  e.dataTransfer.effectAllowed='move';
  e.dataTransfer.setData('text/plain',link.textContent);
  document.body.classList.add('moving-section');
 };
 link.ondragend=clearSectionDrag;
 link.ondragover=e=>{
  if(draggedSection===null)return;
  e.preventDefault();e.dataTransfer.dropEffect='move';
  const list=$('toc-list'),rect=list.getBoundingClientRect();
  if(e.clientY<rect.top+22)list.scrollTop-=16;
  else if(e.clientY>rect.bottom-22)list.scrollTop+=16;
  link.dataset.dropEdge=e.clientY<link.getBoundingClientRect().top+link.offsetHeight/2?'before':'after';
 };
 link.ondragleave=()=>delete link.dataset.dropEdge;
 link.ondrop=e=>{
  if(draggedSection===null)return;
  e.preventDefault();e.stopPropagation();
  const from=draggedSection,after=link.dataset.dropEdge==='after';
  clearSectionDrag();void moveSection(from,index,after);
 };
}
newPage.ondragover=e=>{
 if(draggedSection===null)return;
 e.preventDefault();e.dataTransfer.dropEffect='move';newPage.dataset.dropEdge='new';
};
newPage.ondragleave=()=>delete newPage.dataset.dropEdge;
newPage.ondrop=e=>{
 if(draggedSection===null)return;
 e.preventDefault();const from=draggedSection;clearSectionDrag();void moveSection(from,null);
};
function planSections(levels,from,target,after){
 const order=levels.map((_,i)=>i);
 function end(i){
  let j=i+1;while(j<levels.length&&levels[j]>levels[i])j++;
  return j;
 }
 const stop=end(from),group=order.slice(from,stop);
 if(target!==null&&target>=from&&target<stop)return null;
 const remaining=order.filter(i=>i<from||i>=stop);
 if(target===null)return {remaining,group};
 const at=after?end(target):target;
 const slot=remaining.filter(i=>i<at).length;
 remaining.splice(slot,0,...group);
 if(remaining.every((n,i)=>n===i))return null;
 return {remaining,group:[]};
}
function collectSections(text){
 const chunks=[{lines:[],blocks:[]}];
 let fence='';
 for(const line of text.split('\n')){
  const boundary=line.match(/^ {0,3}(`{3,}|~{3,})/);
  if(boundary){
   if(!fence)fence=boundary[1];
   else if(fence[0]===boundary[1][0]&&boundary[1].length>=fence.length)fence='';
  }
  if(!fence&&/^ {0,3}#{1,6}\s+/.test(line))chunks.push({lines:[],blocks:[]});
  chunks.at(-1).lines.push(line);
 }
 let i=0;
 for(const block of $('article').children){
  if(/^H[1-6]$/.test(block.tagName))i++;
  if(!chunks[i])throw Error('请重新开始阅读后再拖动标题。');
  chunks[i].blocks.push(block);
 }
 if(i!==chunks.length-1)throw Error('标题与正文不匹配，请先检查 Markdown 标题格式。');
 return chunks;
}
function sectionDocument(chunks){
 const text=chunks.flatMap(c=>c.lines).join('\n');
 const prefs=readHighlightPreferences(),next={},notes=[];
 let heading=0,paragraph=0,card=0,mark=0;
 for(const block of chunks.flatMap(c=>c.blocks)){
  if(/^H[1-6]$/.test(block.tagName)){
   const old='section:'+block.id.slice(8);
   if(prefs[old])next['section:'+heading]=prefs[old];
   heading++;
  }
  if(block.matches('.paragraph')){
   for(const record of noteRecords)if(record.index===Number(block.dataset.noteIndex))notes.push({...record,index:paragraph});
   paragraph++;
  }else if(block.matches('.outline-row')){
   const key=highlightKey(block);
   if(prefs[key])next[key.replace(/^outline:\d+:/,'outline:'+card+':')]=prefs[key];
   card++;
  }
  for(const el of block.querySelectorAll('mark')){
   const key=highlightKey(el);
   if(prefs[key])next[key.replace(/^mark:\d+:/,'mark:'+mark+':')]=prefs[key];
   mark++;
  }
 }
 return {text,notes,prefs:next};
}
async function moveSection(from,target,after=false){
 if(movingSection||rendering||!reading)return;
 movingSection=true;
 const article=$('article'),source=$('input').value;
 try{
  const chunks=collectSections(source),intro=chunks.shift();
  const plan=planSections(chunks.map(c=>Number(c.blocks[0].tagName[1])),from,target,after);
  if(!plan)return;
  const original=sectionDocument([intro,...plan.remaining.map(i=>chunks[i])]);
  const split=target===null;
  if(split&&!original.text.trim()){
   await archiveMaterial();
   if(!activeMaterial||archivedText!==source)throw Error('原文尚未保存，未移动。');
   $('edit').click();focusSource(0);
   status('该节包含全部正文，已在编辑页打开。相同内容只保留一份历史记录。');return;
  }
  if(original.text===source)return;
  const moved=split?sectionDocument(plan.group.map(i=>chunks[i])):original;
  const label=noteParagraphs.get(chunks[from].blocks[0])||'新建材料';
  await archiveMaterial();
  if(!library||!activeMaterial||archivedText!==source)throw Error('原文尚未保存，未移动。');
  const previous=await library.get(activeMaterial);
  const docs=split?[original,moved]:[original];
  const language=$('language').value,markdown=$('markdown').checked;
  for(const doc of docs){
   doc.key=await materialKey(doc.text);
   doc.id=doc===original?previous.id:(await materialKey(JSON.stringify([doc.text,language,markdown]))).slice('flow-notes-'.length);
   doc.title=doc===original?previous.title:label;
   if(doc!==original&&(await library.get(doc.id))?.text)throw Error('历史材料中已有相同正文，已停止移动以免覆盖笔记。');
  }
  if(!reading||source!==$('input').value||previous.id!==activeMaterial)return;
  const undo=new Map();
  try{
   for(const doc of docs){
    for(const [key,value] of [[doc.key,doc.notes],[doc.key+':highlights',doc.prefs]]){
     undo.set(key,localStorage.getItem(key));
     localStorage.setItem(key,JSON.stringify(value));
    }
   }
   await new Promise((resolve,reject)=>{
    const tx=db.transaction(['catalog','materials'],'readwrite');
    tx.oncomplete=resolve;tx.onabort=()=>reject(Error('保存失败，原文已保留。'));
    for(const store of ['catalog','materials'])tx.objectStore(store).delete(previous.id);
    for(const doc of docs){
     const {id,title,text}=doc,now=Date.now();
     tx.objectStore('materials').add({id,title,text,language,markdown});
     tx.objectStore('catalog').add({id,title,language,markdown,progress:0,updatedAt:now,
      fileId:doc===original?previous.fileId:id,sourceName:doc===original?previous.sourceName:undefined,importedAt:doc===original?previous.importedAt:now,customTitle:doc===original?previous.customTitle:undefined});
    }
   });
  }catch(error){
   for(const [key,value] of undo)if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);
   throw error;
  }
  if(folders.files[previous.id]){folders.files[original.id]=folders.files[previous.id];saveFolders();}
  if(split){vaultTabs[tabIndex]={id:original.id,title:original.title,reading:true};tabIndex=vaultTabs.push({})-1;}
  editingSource=null;materialTitle=moved.title;activeMaterial=moved.id;
  archivedText=moved.text;archivedLanguage=language;archivedMarkdown=markdown;
  $('input').value=moved.text;dirty=true;
  await start();
  if(split){
   $('edit').click();focusSource(0);status('已移到新页面，原文已保存到历史材料。');
  }else{
   article.querySelector('#heading-'+plan.remaining.indexOf(from))?.scrollIntoView({block:'center'});
  }
 }catch(error){status(error.message||'移动失败');}
 finally{movingSection=false;}
}
