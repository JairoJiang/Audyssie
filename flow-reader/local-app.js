(()=>{
function tokenize(text, language='en') {
  const pattern=language==='fr'?/([\p{Script=Latin}\p{M}]+(?:-[\p{Script=Latin}\p{M}]+)*)/gu:/([\p{Script=Latin}\p{M}]+(?:['’\-][\p{Script=Latin}\p{M}]+)*)/gu;
  return text.split(pattern).filter(Boolean).map(value=>({value,word:/^[\p{Script=Latin}\p{M}]+(?:['’\-][\p{Script=Latin}\p{M}]+)*$/u.test(value)}));
}
function chineseMeaning(value) {
  if(!value)return null;
  const meanings=value.replaceAll('\\n','；').split(/[\n；;]/).map(part=>part
    .replace(/\[[^\]]*\]/g,'')
    .replace(/\b(?:n|v|vt|vi|adj|adv|a|ad|prep|pron|conj|interj|art|aux|num|pl|sing)\./gi,'')
    .replace(/\([^)]*[A-Za-z][^)]*\)|（[^）]*[A-Za-z][^）]*）/g,'')
    .replace(/[\p{Script=Latin}\p{M}]+(?:['’-][\p{Script=Latin}\p{M}]+)*\.?/gu,'')
    .replace(/^[\s\d.,，:：、()（）\-]+|[\s.,，:：、()（）\-]+$/g,'').trim())
    .filter(part=>/\p{Script=Han}/u.test(part));
  return [...new Set(meanings)].join('；')||null;
}
function lookup(dictionary, word, language='en', forms={}) {
  const key = word.normalize('NFC').toLowerCase().replaceAll('’', "'");
  if (Object.hasOwn(dictionary, key)) return dictionary[key];
  if (language==='en' && key.endsWith("'s") && Object.hasOwn(dictionary,key.slice(0,-2))) return dictionary[key.slice(0,-2)];
  if(language==='es'||language==='fr'){
    const candidates=Object.hasOwn(forms,key)?[...forms[key]]:[];
    if(key.endsWith('s'))candidates.push(key.slice(0,-1));
    if(language==='es'&&key.endsWith('es'))candidates.push(key.slice(0,-2));
    const meanings=[...new Set(candidates.filter(candidate=>Object.hasOwn(dictionary,candidate)).map(candidate=>dictionary[candidate]))];
    if(meanings.length)return meanings.join('；');
  }
  return null;
}
class Flips {
  constructor(restore, schedule = (callback,delay)=>globalThis.setTimeout(callback,delay), cancel = timer=>globalThis.clearTimeout(timer)) {this.items = new Map(); this.restore = restore; this.schedule = schedule; this.cancel = cancel;}
  toggle(key, show) {if(this.items.has(key)){this.clear(key);return;} show();this.items.set(key,this.schedule(()=>this.clear(key),5000));}
  clear(key) {if(!this.items.has(key))return;this.cancel(this.items.get(key));this.items.delete(key);this.restore(key);}
  reset() {for(const key of this.items.keys())this.clear(key);}
}

function markdownBlocks(text) {
  const blocks=[];let fence=null;
  for(const line of text.replace(/\r\n?/g,'\n').split('\n')) {
    const marker=line.match(/^\s{0,3}(`{3,}|~{3,})/);
    if(marker){if(!fence){fence=marker[1];blocks.push({tag:'pre',text:''});}else if(marker[1][0]===fence[0]&&marker[1].length>=fence.length)fence=null;else blocks.at(-1).text+=line+'\n';continue;}
    if(fence){blocks.at(-1).text+=line+'\n';continue;}
    const heading=line.match(/^ {0,3}(#{1,6})\s+(.*)$/);
    if(heading){blocks.push({tag:'h'+heading[1].length,text:heading[2].replace(/\s+#+\s*$/,'')});continue;}
    if(/^\s*([-*_])(?:\s*\1){2,}\s*$/.test(line)){blocks.push({tag:'hr',text:''});continue;}
    const quote=line.match(/^\s*>\s?(.*)$/);
    const list=line.match(/^\s*(?:[-+*]|\d+[.)])\s+(.*)$/);
    blocks.push({tag:quote?'blockquote':'div',text:quote?quote[1]:list?'• '+list[1]:line||'\n'});
  }
  return blocks;
}
function inlineMarkdown(text) {
  return text.split(/(`[^`]+`|==[^=\n]+==|!\[[^\]]*\]\([^)]*\)|\[[^\]]+\]\([^)]*\)|\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_)/g).filter(Boolean).map(part=>{
    if(part.startsWith('==')&&part.endsWith('=='))return {tag:'mark',text:part.slice(2,-2)};
    if(part.startsWith('`')&&part.endsWith('`'))return {tag:'code',text:part.slice(1,-1)};
    if(/^!?\[/.test(part)&&part.includes(']('))return {tag:'span',text:part.slice(part.indexOf('[')+1,part.indexOf(']('))};
    if(/^(\*\*|__)/.test(part))return {tag:'strong',text:part.slice(2,-2)};
    if(/^[*_]/.test(part)&&part.length>2)return {tag:'em',text:part.slice(1,-1)};
    return {tag:'span',text:part};
  });
}

function outlineBlocks(text){
 const lines=text.replace(/\r\n?/g,'\n').split('\n'),blocks=[];let plain=[];
 const flush=()=>{if(plain.length){blocks.push(...markdownBlocks(plain.join('\n')));plain=[];}};
 let fence=false;
 for(let index=0;index<lines.length;index++){
   const line=lines[index];if(/^\s*(```|~~~)/.test(line))fence=!fence;
   const match=!fence&&line.match(/^[-+*]\s+(.+)$/);
   if(!match){plain.push(line);continue;}
   const children=[];let end=index+1;
   while(end<lines.length&&(/^[ \t\u00a0]+\S?/.test(lines[end])||(!lines[end].trim()&&/^[ \t\u00a0]+/.test(lines[end+1]||'')))){children.push(lines[end].replace(/^[ \t\u00a0]+/,'').replace(/^[-+*]\s+/,''));end++;}
   flush();blocks.push({tag:'div',text:match[1],back:children.join('\n'),sourceStart:index,sourceEnd:end});index=end-1;
 }
 flush();return blocks;
}

function historyStore(db){
  function transaction(names,mode,operation){return new Promise((resolve,reject)=>{const tx=db.transaction(names,mode);let result;operation(tx,value=>{result=value;});tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('storage aborted'));});}
  return {
    async save(material){
      const bytes=new TextEncoder().encode(JSON.stringify([material.text,material.language,material.markdown]));
      const hash=await crypto.subtle.digest('SHA-256',bytes);
      const id=Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
      return transaction(['materials','catalog'],'readwrite',(tx,done)=>{
        const catalog=tx.objectStore('catalog'),get=catalog.get(id);
        get.onsuccess=()=>{const previous=get.result;const meta={id,title:previous?.customTitle||material.title||previous?.title||material.text.trim().split('\n')[0].slice(0,70)||'未命名材料',customTitle:previous?.customTitle,language:material.language,markdown:material.markdown,updatedAt:Date.now(),importedAt:previous?.importedAt||Date.now(),progress:previous?.progress||0};tx.objectStore('materials').put({...material,id});catalog.put(meta);done(meta);};
      });
    },
    rename(id,title){return transaction(['catalog','materials'],'readwrite',(tx,done)=>{
      const catalog=tx.objectStore('catalog'),request=catalog.get(id);
      request.onsuccess=()=>{if(!request.result){tx.abort();return;}catalog.put({...request.result,title,customTitle:title,updatedAt:Date.now()});
        const materials=tx.objectStore('materials'),body=materials.get(id);body.onsuccess=()=>{if(body.result)materials.put({...body.result,title});done(title);};};
    });},
    list(){return transaction(['catalog'],'readonly',(tx,done)=>{const request=tx.objectStore('catalog').getAll();request.onsuccess=()=>done(request.result.sort((left,right)=>right.updatedAt-left.updatedAt));});},
    get(id){return transaction(['materials','catalog'],'readonly',(tx,done)=>{let material,meta;const body=tx.objectStore('materials').get(id),record=tx.objectStore('catalog').get(id);body.onsuccess=()=>{material=body.result;done({...material,...meta});};record.onsuccess=()=>{meta=record.result;done({...material,...meta});};});},
    position(id,progress){return transaction(['catalog'],'readwrite',tx=>{const catalog=tx.objectStore('catalog'),request=catalog.get(id);request.onsuccess=()=>{if(request.result)catalog.put({...request.result,progress,updatedAt:Date.now()});};});}
  };
}

let noteRecords=[],noteKey='',noteParagraphs=new WeakMap();
async function prepareNotes(text){
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  noteKey='flow-notes-'+Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
  try{noteRecords=JSON.parse(localStorage.getItem(noteKey)||'[]');}catch{noteRecords=[];}
  noteParagraphs=new WeakMap();
}
function saveNotes(){try{localStorage.setItem(noteKey,JSON.stringify(noteRecords));return true;}catch{alert('笔记保存失败，请保留笔记副本。');return false;}}
function decorateNotes(paragraph){
  const index=Number(paragraph.dataset.noteIndex),text=paragraph.textContent;
  noteParagraphs.set(paragraph,text);
  const records=noteRecords.filter(record=>!record.deletedAt&&record.index===index&&record.context===text).sort((left,right)=>right.start-left.start);
  if(!records.length)return;
  for(const button of paragraph.querySelectorAll('.word'))button.replaceWith(document.createTextNode(button.dataset.word));
  for(const record of records){
    const walker=document.createTreeWalker(paragraph,NodeFilter.SHOW_TEXT);let offset=0,node,startNode,endNode,startOffset,endOffset;
    while(node=walker.nextNode()){const end=offset+node.length;if(startNode===undefined&&record.start>=offset&&record.start<end){startNode=node;startOffset=record.start-offset;}if(record.end>offset&&record.end<=end){endNode=node;endOffset=record.end-offset;break;}offset=end;}
    if(!startNode||!endNode)continue;
    const range=document.createRange();range.setStart(startNode,startOffset);range.setEnd(endNode,endOffset);
    const mark=document.createElement('span');mark.className='custom-note';mark.tabIndex=0;mark.setAttribute('role','button');mark.dataset.noteId=record.id;mark.title='点击翻牌；双击编辑笔记';
    const front=document.createElement('span');front.className='note-front';front.append(range.extractContents());mark.append(front);range.insertNode(mark);
    const back=document.createElement('span');back.className='note-back';back.contentEditable='false';back.dataset.placeholder='空白笔记';back.textContent=record.note;mark.append(back);
    const close=document.createElement('button');close.type='button';close.className='note-return';close.textContent='返回正面';close.onclick=event=>{event.stopPropagation();mark.classList.remove('note-open');};mark.append(close);
  }
}
function initNotes(){
 const article=document.getElementById('article'),dialog=document.getElementById('note-dialog');let pending;
 function edit(record){pending=record;document.getElementById('note-expression').textContent=record.expression;document.getElementById('note-body').value=record.note;document.getElementById('note-delete').hidden=!noteRecords.some(item=>item.id===record.id);dialog.showModal();}
 document.getElementById('note-add').onmousedown=event=>event.preventDefault();
 document.getElementById('note-add').onclick=()=>{
   const selection=getSelection();if(!selection.rangeCount||selection.isCollapsed){alert('请先在正文中选中要标注的短语。');return;}
   const range=selection.getRangeAt(0),element=node=>node.nodeType===1?node:node.parentElement;
   const paragraph=element(range.startContainer).closest('.paragraph');
   if(!paragraph||!article.contains(paragraph)||paragraph!==element(range.endContainer).closest('.paragraph')||paragraph.querySelector('.flipped,.note-open')){alert('请在同一段内选择短语，并先恢复已翻开的内容。');return;}
   const prefix=document.createRange();prefix.selectNodeContents(paragraph);prefix.setEnd(range.startContainer,range.startOffset);
   const prefixContent=prefix.cloneContents();for(const back of prefixContent.querySelectorAll('.note-back,.note-return'))back.remove();
   const start=prefixContent.textContent.length,end=start+range.toString().length,index=Number(paragraph.dataset.noteIndex);
   if(noteRecords.some(record=>!record.deletedAt&&record.index===index&&start<record.end&&end>record.start)){alert('该位置已有标注，双击标注可编辑。');return;}
   noteRecords.push({id:crypto.randomUUID(),index,start,end,expression:range.toString(),context:noteParagraphs.get(paragraph)||paragraph.textContent,note:''});if(saveNotes()){selection.removeAllRanges();redraw();}
 };
 function redraw(){for(const paragraph of article.children){const text=noteParagraphs.get(paragraph);if(text!==undefined&&paragraph.querySelector('.custom-note'))paragraph.textContent=text;decorateNotes(paragraph);}}
 document.getElementById('note-save').onclick=()=>{pending.note=document.getElementById('note-body').value;const previous=noteRecords.findIndex(record=>record.id===pending.id);if(previous<0)noteRecords.push(pending);else noteRecords[previous]=pending;if(saveNotes()){dialog.close();redraw();}};
 document.getElementById('note-delete').onclick=()=>{const record=noteRecords.find(record=>record.id===pending.id);if(record)record.deletedAt=Date.now();if(saveNotes()){dialog.close();redraw();}};
 document.getElementById('note-close').onclick=()=>dialog.close();
 document.getElementById('note-highlight').onchange=event=>article.classList.toggle('notes-highlight',event.target.checked);
 document.getElementById('note-blank').onchange=event=>article.classList.toggle('notes-blank',event.target.checked);
 article.classList.add('notes-highlight');
 document.getElementById('reset').addEventListener('click',()=>{for(const mark of article.querySelectorAll('.note-open'))mark.classList.remove('note-open');});
 let flipTimer;const noteTimers=new WeakMap();
 function toggleNote(mark){clearTimeout(noteTimers.get(mark));mark.classList.toggle('note-open');if(mark.classList.contains('note-open'))noteTimers.set(mark,setTimeout(()=>mark.classList.remove('note-open'),5000));}
 article.addEventListener('click',event=>{if(event.target.closest('.note-return'))return;const mark=event.target.closest('.custom-note');if(mark&&!getSelection().toString()){clearTimeout(flipTimer);if(event.detail<2)flipTimer=setTimeout(()=>toggleNote(mark),350);}});
 article.addEventListener('dblclick',event=>{if(event.target.closest('.note-return'))return;const mark=event.target.closest('.custom-note');if(mark){clearTimeout(flipTimer);clearTimeout(noteTimers.get(mark));edit({...noteRecords.find(record=>record.id===mark.dataset.noteId)});}});
 const popup=document.createElement('div');popup.id='selection-actions';popup.hidden=true;popup.setAttribute('role','toolbar');popup.setAttribute('aria-label','选中文字操作');
 const add=document.createElement('button'),remove=document.createElement('button');add.textContent='标注短语';remove.textContent='取消标注短语';popup.append(add,remove);document.body.append(popup);let selectedRange;
 popup.onmousedown=event=>event.preventDefault();
 function selectedMarks(){return selectedRange?[...article.querySelectorAll('.custom-note')].filter(mark=>selectedRange.intersectsNode(mark)):[];}
 function showSelection(){const selection=getSelection();popup.hidden=true;selectedRange=undefined;if(!selection.rangeCount||selection.isCollapsed||!selection.toString().trim())return;const range=selection.getRangeAt(0);const element=node=>node.nodeType===1?node:node.parentElement;const start=element(range.startContainer),end=element(range.endContainer);if(!article.contains(start)||!article.contains(end)||start.closest('textarea,[contenteditable=true],.note-back,.outline-row'))return;const paragraph=start.closest('.paragraph');if(!paragraph||paragraph!==end.closest('.paragraph'))return;selectedRange=range.cloneRange();const marks=selectedMarks();add.disabled=marks.length>0;remove.disabled=!marks.length;const bounds=range.getBoundingClientRect();popup.hidden=false;popup.style.left=Math.max(8,Math.min(bounds.left,innerWidth-popup.offsetWidth-8))+'px';popup.style.top=Math.max(document.querySelector('header').getBoundingClientRect().bottom+4,Math.min(bounds.bottom+6,innerHeight-popup.offsetHeight-8))+'px';}
 let selectionTimer;document.addEventListener('selectionchange',()=>{clearTimeout(selectionTimer);selectionTimer=setTimeout(showSelection,100);});
 add.onclick=()=>{if(!selectedRange)return;const selection=getSelection();selection.removeAllRanges();selection.addRange(selectedRange);document.getElementById('note-add').click();popup.hidden=true;};
 remove.onclick=()=>{const ids=new Set(selectedMarks().map(mark=>mark.dataset.noteId));for(const record of noteRecords)if(ids.has(record.id))record.deletedAt=Date.now();if(saveNotes()){getSelection().removeAllRanges();redraw();}popup.hidden=true;};
 document.addEventListener('keydown',event=>{if(event.key==='Escape')popup.hidden=true;});window.addEventListener('scroll',()=>{popup.hidden=true;},{passive:true});
 article.addEventListener('keydown',event=>{if(event.target.matches('.custom-note')&&['Enter',' '].includes(event.key)){event.preventDefault();toggleNote(event.target);}});
}

function renderInline(target,text){target.replaceChildren();for(const part of inlineMarkdown(text)){const element=document.createElement(part.tag);element.textContent=part.text;target.append(element);}}
function updateToc(){
 const panel=document.getElementById('document-outline'),list=document.getElementById('toc-list');list.replaceChildren();panel.hidden=document.getElementById('reader').hidden;
 const headings=document.querySelectorAll('#article h1,#article h2,#article h3,#article h4,#article h5,#article h6');
 for(const [index,heading] of [...headings].entries()){heading.id='heading-'+index;const link=document.createElement('a');link.href='#'+heading.id;link.textContent=heading.textContent;link.onclick=event=>{event.preventDefault();for(const item of list.children)item.classList.remove('toc-active');link.classList.add('toc-active');heading.scrollIntoView({block:'start'});};list.append(link);}
 if(!headings.length)list.textContent='暂无标题（使用 #、##、###）';
}
function initEditorTools(){
 const input=document.getElementById('input'),hint=document.getElementById('line-role'),preview=document.getElementById('card-preview');let timer;
 function role(){const line=input.value.slice(0,input.selectionStart).split('\n').at(-1);hint.textContent=/^\s{2,}|^\t/.test(line)?'当前行：背面笔记':/^[-+*]\s/.test(line)?'当前行：正面短语':/^#{1,6}\s/.test(line)?'当前行：标题':'当前行：普通 Markdown';}
 function refresh(){role();preview.replaceChildren();let count=0;for(const block of outlineBlocks(input.value)){if(block.back===undefined)continue;if(++count>100)break;const row=document.createElement('div');row.className='card-preview-row';for(const [label,text] of [['正面',block.text],['背面',block.back]]){const cell=document.createElement('div'),title=document.createElement('small'),body=document.createElement('div');title.textContent=label;body.textContent=text;cell.append(title,body);row.append(cell);}preview.append(row);}if(!count)preview.textContent='一级列表写短语，下一行缩进两个空格后写笔记。';}
 input.addEventListener('input',()=>{role();clearTimeout(timer);if(document.getElementById('preview-toggle').open)timer=setTimeout(refresh,200);});for(const event of ['click','keyup','select'])input.addEventListener(event,role);
 document.getElementById('preview-toggle').addEventListener('toggle',refresh);
 function highlight(){const start=input.selectionStart,end=input.selectionEnd;if(start===end){hint.textContent='先选中要高亮的文字，再按 Ctrl + Shift + H';return;}const selection=input.value.slice(start,end);input.setRangeText('=='+selection+'==',start,end,'select');document.getElementById('markdown').checked=true;input.dispatchEvent(new Event('input',{bubbles:true}));input.focus();}
 input.addEventListener('keydown',event=>{if((event.ctrlKey||event.metaKey)&&event.shiftKey&&event.code==='KeyH'){event.preventDefault();highlight();}});
 document.getElementById('highlight-text').onmousedown=event=>event.preventDefault();document.getElementById('highlight-text').onclick=highlight;
 refresh();
}

function createOutlineCard(block,ordinal){
 const row=document.createElement('div');row.className='outline-row';
 const front=document.createElement('button');front.type='button';front.className='outline-card';renderInline(front,block.text);front.setAttribute('aria-expanded','false');
 const back=document.createElement('div');back.className='inline-card-back';back.hidden=true;
 const editor=document.createElement('textarea');editor.className='inline-note-editor';editor.setAttribute('aria-label','编辑背面：'+block.text);editor.placeholder='在这里填写中文意思或笔记…';editor.value=block.back;
 const close=document.createElement('button');close.type='button';close.textContent='返回正面';close.className='card-return';
 const display=document.createElement('button');display.type='button';display.className='card-back-display';display.textContent=block.back||'空白笔记';display.title=block.back||'点击返回正面';
 const pencil=document.createElement('button');pencil.type='button';pencil.className='card-pencil';pencil.textContent='✎';pencil.setAttribute('aria-label','编辑背面');pencil.title='编辑背面';
 editor.hidden=true;close.hidden=true;
 let autoRestore;
 front.onclick=()=>{clearTimeout(autoRestore);autoRestore=setTimeout(restore,5000);front.style.visibility='hidden';back.hidden=false;front.setAttribute('aria-expanded','true');};
 function restore(){clearTimeout(autoRestore);clearTimeout(returnTimer);back.hidden=true;front.style.visibility='';front.setAttribute('aria-expanded','false');editor.hidden=true;close.hidden=true;display.hidden=false;pencil.hidden=false;}
 let returnTimer;
 close.onclick=restore;display.onclick=event=>{clearTimeout(returnTimer);if(event.detail<2)returnTimer=setTimeout(restore,350);};
 function beginEdit(){clearTimeout(autoRestore);clearTimeout(returnTimer);display.hidden=true;pencil.hidden=true;editor.hidden=false;close.hidden=false;editor.focus();}
 display.ondblclick=event=>{event.preventDefault();beginEdit();};
 pencil.onclick=beginEdit;
 editor.onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();restore();}};
 editor.oninput=()=>{
   display.textContent=editor.value||'空白笔记';display.title=editor.value;
   const blocks=outlineBlocks(document.getElementById('input').value).filter(item=>item.back!==undefined),target=blocks[ordinal];if(!target)return;
   const lines=document.getElementById('input').value.replace(/\r\n?/g,'\n').split('\n');
   const replacement=editor.value.split('\n').map(line=>'  - '+line);
   lines.splice(target.sourceStart+1,target.sourceEnd-target.sourceStart-1,...replacement);
   document.getElementById('input').value=lines.join('\n');current=document.getElementById('input').value;dirty=true;queueSave();
   void migrateHighlightNotes(current);
   clearTimeout(row.saveTimer);row.saveTimer=setTimeout(()=>void archiveMaterial(),800);
 };
 back.append(display,pencil,editor,close);row.append(front,back);return row;
}

const $=id=>document.getElementById(id);
let dictionary,db,current='',saved,reading=false,rendering=false,saveTimer,dirty=false,revision=0;
let library,activeMaterial,materialTitle='',archivedText='',archivedLanguage='',archivedMarkdown=false,resolveStorage;
const storageReady=new Promise(resolve=>{resolveStorage=resolve;});
const status=message=>{$('status').textContent=message;};
const flips=new Flips(button=>{button.classList.remove('flipped');button.querySelector('.meaning')?.remove();button.removeAttribute('title');button.removeAttribute('aria-label');button.setAttribute('aria-pressed','false');});
const dictionaries=new Map();
const sources={ja:['',''],en:['FLOW_DICTIONARY','dictionary-local.js'],es:['FLOW_ES','dictionary-es.js'],fr:['FLOW_FR','dictionary-fr.js']};
function settings(){try{localStorage.setItem('flow-settings',JSON.stringify({flip:$('flip').checked,language:$('language').value,size:$('size').value,dark:document.body.classList.contains('dark')}));}catch{}}
try{const value=JSON.parse(localStorage.getItem('flow-settings')||'{}');$('size').value=Math.min(32,Math.max(16,Number(value.size)||22));$('language').value=sources[value.language]?value.language:'en';$('flip').checked=value.flip!==false;document.body.classList.toggle('dark',!!value.dark);}catch{}
function applySize(){document.documentElement.style.setProperty('--reading-size',$('size').value+'px');}
function themeLabel(){$('theme').textContent=document.body.classList.contains('dark')?'浅色':'深色';}
applySize();themeLabel();
$('size').oninput=()=>{applySize();settings();};
$('theme').onclick=()=>{document.body.classList.toggle('dark');themeLabel();settings();};
new ResizeObserver(entries=>document.documentElement.style.setProperty('--toolbar-height',entries[0].target.offsetHeight+12+'px')).observe(document.querySelector('header'));
async function selectDictionary(){
  const language=$('language').value;
  dictionary=undefined;$('article').lang=language;
  if(!$('flip').checked||language==='ja'){$('dict-info').textContent='纯文本模式';return;}
  if(!dictionaries.has(language)){
    const [name,path]=sources[language];
    dictionaries.set(language,new Promise((resolve,reject)=>{
      if(window[name]){resolve(window[name]);return;}
      const script=document.createElement('script');script.src=path;
      script.onload=()=>window[name]?resolve(window[name]):reject(Error('missing dictionary'));
      script.onerror=()=>{script.remove();reject(Error('dictionary load failed'));};
      document.head.append(script);
    }));
  }
  $('dict-info').textContent='正在加载本地词典…';
  try{const value=await dictionaries.get(language);if($('language').value===language&&$('flip').checked){dictionary=value;$('dict-info').textContent='本地词典已就绪';}}
  catch{dictionaries.delete(language);if($('language').value===language)status('词典加载失败，请保留完整文件夹后重试。');}
}
try{
  const request=indexedDB.open('flow-reader',2);
  request.onupgradeneeded=()=>{for(const name of ['reading','materials','catalog'])if(!request.result.objectStoreNames.contains(name))request.result.createObjectStore(name,name==='reading'?undefined:{keyPath:'id'});};
  request.onerror=()=>{status('无法保存到本地，仍可阅读。');resolveStorage();};
  request.onblocked=()=>{status('请关闭其他旧版阅读页面以启用历史保存。');resolveStorage();};
  request.onsuccess=()=>{
    db=request.result;
    library=historyStore(db);resolveStorage();
    db.onversionchange=()=>{db.close();library=undefined;db=undefined;};
    const transaction=db.transaction('reading'),record=transaction.objectStore('reading').get('latest'),position=transaction.objectStore('reading').get('position');
    transaction.oncomplete=()=>{if(!reading&&!dirty&&!$('input').value&&record.result){saved=record.result;if(position.result?.revision===saved.revision)saved.progress=position.result.progress;$('input').value=saved.text;$('markdown').checked=!!saved.markdown;revision=saved.revision||0;$('resume').hidden=false;}};
    if(dirty)persist();
  };
}catch{status('无法保存到本地，仍可阅读。');resolveStorage();}
async function archiveMaterial(){
  const text=$('input').value,language=$('language').value,markdown=$('markdown').checked,title=materialTitle;
  if(!text.trim())return;
  await storageReady;if(!library)return;
  if(activeMaterial&&text===archivedText&&language===archivedLanguage&&markdown===archivedMarkdown)return;
  try{const meta=await library.save({text,language,markdown,title});if($('input').value===text&&$('language').value===language){activeMaterial=meta.id;archivedText=text;archivedLanguage=language;archivedMarkdown=markdown;}}
  catch{status('材料历史保存失败，请保留原文件。');}
}
$('history-open').onclick=async()=>{
  $('history-dialog').showModal();$('history-list').textContent='正在读取…';await storageReady;
  if(!library){$('history-list').textContent='本地存储不可用。';return;}
  try{const records=await library.list();$('history-list').replaceChildren();if(!records.length)$('history-list').textContent='暂无历史材料。';
    for(const record of records){const button=document.createElement('button');button.className='history-item';const title=document.createElement('strong');title.textContent=record.title;const meta=document.createElement('small');meta.textContent=({en:'英语',es:'西班牙语',fr:'法语'}[record.language]||'英语')+' · '+new Date(record.importedAt).toLocaleDateString()+' · '+Math.round(record.progress*100)+'%';button.append(title,meta);button.onclick=async()=>{if(rendering)return;persist();const material=await library.get(record.id);if(!material.text){status('材料不存在。');return;}materialTitle=material.title;activeMaterial=material.id;archivedText=material.text;archivedLanguage=material.language;archivedMarkdown=material.markdown;$('input').value=material.text;$('language').value=material.language;$('markdown').checked=material.markdown;dirty=true;$('history-dialog').close();await start(material.progress||0);};$('history-list').append(button);}
  }catch{$('history-list').textContent='历史读取失败，请重试。';}
};
$('history-close').onclick=()=>$('history-dialog').close();
function progress(){return reading?Math.min(1,scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight)):saved?.progress||0;}
function persist(){
  if(!db||rendering)return;
  try{
    const transaction=db.transaction('reading','readwrite'),store=transaction.objectStore('reading');
    if(dirty){
      revision++;saved={text:reading?current:$('input').value,markdown:$('markdown').checked,revision,progress:reading?progress():0};
      store.put(saved,'latest');dirty=false;
    }
    store.put({revision,progress:reading?progress():saved?.progress||0},'position');
    if(reading&&activeMaterial&&current===archivedText)void library?.position(activeMaterial,progress()).catch(()=>status('历史进度保存失败。'));
    transaction.onerror=()=>{dirty=true;status('保存失败，请保留原文。');};
  }catch{dirty=true;status('保存失败，请保留原文。');}
}
function queueSave(){clearTimeout(saveTimer);saveTimer=setTimeout(persist,800);}
$('input').oninput=()=>{dirty=true;materialTitle='';activeMaterial=undefined;queueSave();};
$('markdown').onchange=()=>{dirty=true;queueSave();};
window.addEventListener('scroll',()=>{if(reading&&!rendering)queueSave();},{passive:true});
document.addEventListener('visibilitychange',()=>{if(document.hidden)persist();});
window.addEventListener('pagehide',persist);
let observer,partsByParagraph=new WeakMap();
function wordNodes(text){
  const fragment=document.createDocumentFragment();
  for(const token of tokenize(text,$('language').value)){
    if(!token.word){fragment.append(document.createTextNode(token.value));continue;}
    const button=document.createElement('button');button.className='word';button.type='button';button.dataset.word=token.value;button.setAttribute('aria-pressed','false');
    const original=document.createElement('span');original.className='original';original.textContent=token.value;button.append(original);fragment.append(button);
  }
  return fragment;
}
function fillParagraph(paragraph,interactive){
  const parts=partsByParagraph.get(paragraph);
  if(!parts)return;
  const fragment=document.createDocumentFragment();
  for(const part of parts){const span=document.createElement(part.tag);if(interactive)span.append(wordNodes(part.text));else span.textContent=part.text;fragment.append(span);}
  paragraph.replaceChildren(fragment);decorateNotes(paragraph);applyHighlightPreferences();
}
function observeParagraphs(){
  observer?.disconnect();
  if(!$('flip').checked)return;
  observer=new IntersectionObserver(entries=>{
    for(const entry of entries){
      const paragraph=entry.target;
      if(entry.isIntersecting&&!paragraph.dataset.active){fillParagraph(paragraph,true);paragraph.dataset.active='1';}
      else if(!entry.isIntersecting&&paragraph.dataset.active&&!paragraph.contains(document.activeElement)&&!paragraph.querySelector('.flipped,.custom-note')){
        fillParagraph(paragraph,false);delete paragraph.dataset.active;
      }
    }
  },{rootMargin:'600px 0px'});
  for(const paragraph of $('article').children)observer.observe(paragraph);
}
async function start(position=0){
  if(rendering)return;
  const text=$('input').value;if(!text.trim()){status('请先粘贴文章。');return;}
  rendering=true;await prepareNotes(text);clearTimeout(saveTimer);observer?.disconnect();flips.reset();
  dirty=dirty||text!==current;current=text;reading=true;document.body.classList.add('reading-mode');
  $('editor').hidden=true;$('reader').hidden=false;$('reading-tools').hidden=false;$('edit').hidden=false;
  $('language').disabled=true;$('flip').disabled=true;$('start').disabled=true;
  $('reset').disabled=!$('flip').checked;$('article').replaceChildren();partsByParagraph=new WeakMap();
  status('正在排版…');
  let count=0,fragment=document.createDocumentFragment(),batch=0,noteIndex=0,cardIndex=0;
  const listCards=$('outline').checked && /^[-+*]\s+.+\r?\n[ \t\u00a0]+[-+*]\s+/m.test(text);
  if(listCards)$('markdown').checked=true;
  const blocks=$('markdown').checked?($('outline').checked?outlineBlocks(text):markdownBlocks(text)):[{tag:'div',text}];
  for(const block of blocks){
    if(block.back!==undefined){$('article').append(fragment);fragment=document.createDocumentFragment();$('article').append(createOutlineCard(block,cardIndex++));continue;}
    const chunks=block.text.match(/[\s\S]{1,1800}(?:\s|$)|[\s\S]{1,1800}/g)||[''];
    for(const chunk of chunks){
      const paragraph=document.createElement(block.tag);paragraph.className='paragraph';paragraph.dataset.noteIndex=noteIndex++;
      const parts=$('markdown').checked&&block.tag!=='pre'?inlineMarkdown(chunk):[{tag:'span',text:chunk}];
      partsByParagraph.set(paragraph,parts);fillParagraph(paragraph,false);fragment.append(paragraph);
      for(const part of parts)count+=(part.text.match(/[\p{Script=Latin}\p{M}]+(?:['’\-][\p{Script=Latin}\p{M}]+)*/gu)||[]).length;
      if(++batch%100===0){$('article').append(fragment);fragment=document.createDocumentFragment();await new Promise(requestAnimationFrame);}
    }
  }
  $('article').append(fragment);$('count').textContent=count.toLocaleString()+' 词';status('');
  $('language').disabled=false;$('flip').disabled=false;$('start').disabled=false;
  await new Promise(requestAnimationFrame);scrollTo(0,position*Math.max(0,document.documentElement.scrollHeight-innerHeight));
  applyHighlightPreferences();rendering=false;updateToc();observeParagraphs();persist();void archiveMaterial();void selectDictionary();
}
function rerender(){
  flips.reset();settings();
  if(reading)void start(progress());else if(!$('flip').checked){dictionary=undefined;$('dict-info').textContent='纯文本模式';}
}
$('flip').onchange=rerender;
$('language').onchange=rerender;
$('start').onclick=()=>start();
$('resume').onclick=()=>start(saved?.progress||0);
$('edit').onclick=()=>{if(rendering)return;persist();reading=false;document.body.classList.remove('reading-mode');observer?.disconnect();flips.reset();$('reader').hidden=true;$('document-outline').hidden=true;$('reading-tools').hidden=true;$('edit').hidden=true;$('editor').hidden=false;$('resume').hidden=false;scrollTo(0,0);};
$('reset').onclick=()=>flips.reset();
$('file').onchange=async()=>{const file=$('file').files[0];if(!file)return;if(reading)$('edit').click();try{$('input').value=await file.text();materialTitle=file.name;activeMaterial=undefined;$('markdown').checked=/\.(md|markdown)$/i.test(file.name);dirty=true;queueSave();await archiveMaterial();status('已导入 '+file.name);}catch{status('无法读取此文件。');}finally{$('file').value='';}};
function toggle(event){
  if(!$('flip').checked||rendering)return;
  const button=event.target.closest('.word');if(!button||button.closest('.custom-note'))return;
  if(event.type==='contextmenu')event.preventDefault();
  if(!dictionary){status('词典正在加载，请稍后再点。');return;}
  if(event.type==='click'&&window.getSelection()?.toString())return;
  const meaning=chineseMeaning(lookup(dictionary,button.dataset.word,$('language').value,window['FORMS_'+$('language').value.toUpperCase()]||{}));
  flips.toggle(button,()=>{button.classList.add('flipped');button.setAttribute('aria-pressed','true');const label=document.createElement('span');label.className='meaning';label.textContent=meaning||'未收录';button.title=label.textContent;button.setAttribute('aria-label',label.textContent+'，再次点击恢复');button.append(label);});
}
$('article').addEventListener('click',toggle);$('article').addEventListener('contextmenu',toggle);
initNotes();initEditorTools();
$('outline').onchange=()=>{if(reading)void start(progress());};
$('save-markdown').onclick=async()=>{const text=$('input').value;if(!text.trim()){status('没有可保存的内容。');return;}const name=(materialTitle||'学习笔记').replace(/\.(txt|markdown|md)$/i,'')+'.md';try{if(window.showSaveFilePicker){const handle=await showSaveFilePicker({suggestedName:name,types:[{description:'Markdown',accept:{'text/markdown':['.md']}}]});const stream=await handle.createWritable();await stream.write(text);await stream.close();status('Markdown 已保存。');}else{const url=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),10000);status('已下载 Markdown，请保存到项目 materials 文件夹。');}}catch(error){if(error.name!=='AbortError')status('保存失败：'+error.message);}};


// Material search and names are independent of the text hash and note IDs.
const historySearch=document.createElement('form');historySearch.className='history-search';
const searchInput=document.createElement('input');searchInput.type='search';searchInput.placeholder='搜索历史材料';searchInput.setAttribute('aria-label','搜索历史材料标题或正文');
const searchButton=document.createElement('button');searchButton.textContent='搜索';searchButton.type='submit';historySearch.append(searchInput,searchButton);
$('history-list').before(historySearch);
let historyGeneration=0;
async function showHistory(){
 const version=++historyGeneration;await storageReady;if(!library){$('history-list').textContent='本地存储不可用。';return;}
 try{
  const records=await library.list(),query=searchInput.value.trim().toLocaleLowerCase();
  const matches=[];
  for(const record of records){
   if(!query||record.title.toLocaleLowerCase().includes(query))matches.push(record);
   else {const material=await library.get(record.id);if(material.text?.toLocaleLowerCase().includes(query))matches.push(record);}
  }
  if(version!==historyGeneration)return;
  $('history-list').replaceChildren();
  if(!matches.length)$('history-list').textContent=query?'没有找到匹配材料。':'暂无历史材料。';
  for(const record of matches){
   const row=document.createElement('div');row.className='history-result';
   const open=document.createElement('button');open.className='history-item';
   const title=document.createElement('strong');title.textContent=record.title;
   const meta=document.createElement('small');meta.textContent=new Date(record.importedAt).toLocaleDateString();open.append(title,meta);
   open.onclick=async()=>{if(rendering)return;try{persist();const material=await library.get(record.id);if(!material.text)throw Error('材料不存在。');materialTitle=material.title;activeMaterial=material.id;archivedText=material.text;archivedLanguage=material.language;archivedMarkdown=material.markdown;$('input').value=material.text;$('language').value=material.language;$('markdown').checked=material.markdown;dirty=true;$('history-dialog').close();await start(material.progress||0);}catch(error){status(error.message||'材料打开失败。');}};
   const edit=document.createElement('button');edit.textContent='✎';edit.title='修改标题';edit.setAttribute('aria-label','修改标题：'+record.title);
   edit.onclick=()=>{
    const field=document.createElement('input');field.value=record.title;field.maxLength=200;field.setAttribute('aria-label','材料标题');
    const confirm=document.createElement('button'),cancel=document.createElement('button');confirm.textContent='保存';cancel.textContent='取消';
    row.replaceChildren(field,confirm,cancel);field.focus();field.select();
    const commit=async()=>{const value=field.value.trim();if(!value){field.setCustomValidity('请输入标题');field.reportValidity();return;}confirm.disabled=true;try{await library.rename(record.id,value);if(activeMaterial===record.id)materialTitle=value;await showHistory();}catch{confirm.disabled=false;status('标题保存失败，请重试。');}};
    confirm.onclick=commit;cancel.onclick=showHistory;field.oninput=()=>field.setCustomValidity('');field.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();void commit();}if(e.key==='Escape')void showHistory();};
   };
   row.append(open,edit);$('history-list').append(row);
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
  wrapper.append(row,edit);dictionaryList.append(wrapper);
 }
 if(!dictionaryList.children.length)dictionaryList.textContent='当前材料还没有高亮词或列表卡片。';dictionaryDialog.showModal();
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
highlightText.onkeydown=e=>{if((e.ctrlKey||e.metaKey)&&e.key==='Enter'){e.preventDefault();saveNote.click();}};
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
const highlightRetentionMs=2*24*60*60*1000;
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
  const body=document.createElement('button');body.className='flow-dictionary-entry';const front=document.createElement('strong'),back=document.createElement('span');front.textContent=entry.front;back.textContent=entry.note||'暂无释义';body.append(front,back);body.title='已删除，保留两天';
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

})();