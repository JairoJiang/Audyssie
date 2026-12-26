import {tokenize,lookup,chineseMeaning,Flips} from './core.js';
import {markdownBlocks,inlineMarkdown} from './markdown.js';
import {historyStore} from './history.js';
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
    transaction.oncomplete=()=>{if(!reading&&!dirty&&!$('input').value&&record.result){saved=record.result;activeMaterial=saved.vaultId;if(position.result?.revision===saved.revision)saved.progress=position.result.progress;$('input').value=saved.text;$('markdown').checked=!!saved.markdown;revision=saved.revision||0;$('resume').hidden=false;
      if(activeMaterial)library.get(activeMaterial).then(doc=>{if(doc?.id===activeMaterial&&doc.title){materialTitle=doc.title;editingSource=doc.text;if(doc.isPdf)void displayPdf(doc);rememberTab();}});
      rememberTab();renderEditor();}};
    if(dirty)persist();
  };
}catch{status('无法保存到本地，仍可阅读。');resolveStorage();}
function newVaultId(){
 return Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
}
async function archiveMaterial(source={}){
  if(pdfState)return;
  const text=$('input').value,language=$('language').value,markdown=$('markdown').checked,title=materialTitle;
  if(!text.trim())return;
  await storageReady;if(!library)return;
  if(activeMaterial&&text===archivedText&&language===archivedLanguage&&markdown===archivedMarkdown)return;
  const tab=vaultTabs[tabIndex];
  const id=activeMaterial||(tab.draftId??=newVaultId());
  try{const meta=await library.save({text,language,markdown,title,outline:$('outline').checked,id,...source,...(!activeMaterial?{fileId:source.fileId||id}:{})});if(tab===vaultTabs[tabIndex]&&$('input').value===text&&$('language').value===language){activeMaterial=meta.id;
    if(saved?.vaultId!==meta.id){dirty=true;persist();}
    archivedText=text;archivedLanguage=language;archivedMarkdown=markdown;}}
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
      revision++;saved={vaultId:activeMaterial,text:reading?current:$('input').value,markdown:$('markdown').checked,revision,progress:reading?progress():0};
      store.put(saved,'latest');dirty=false;
    }
    store.put({revision,progress:reading?progress():saved?.progress||0},'position');
    if(reading&&!pdfState&&activeMaterial&&current===archivedText)void library?.position(activeMaterial,progress()).catch(()=>status('历史进度保存失败。'));
    transaction.onerror=()=>{dirty=true;status('保存失败，请保留原文。');};
  }catch{dirty=true;status('保存失败，请保留原文。');}
}
function queueSave(){clearTimeout(saveTimer);saveTimer=setTimeout(persist,800);}
$('input').oninput=()=>{dirty=true;queueSave();};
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
async function start(position=0,caret=null){
  if(pdfState)return;
  if(rendering)return;
  const text=$('input').value;if(!text.trim()){status('请先粘贴文章。');return;}
  rendering=true;await syncEdits(text);await prepareNotes(text);clearTimeout(saveTimer);observer?.disconnect();flips.reset();
  dirty=dirty||text!==current;current=text;reading=true;document.body.classList.add('reading-mode');
  $('editor').hidden=true;$('reader').hidden=false;$('reading-tools').hidden=false;$('edit').hidden=false;
  $('language').disabled=true;$('flip').disabled=true;$('start').disabled=true;
  $('article').replaceChildren();partsByParagraph=new WeakMap();
  status('正在排版…');
  let count=0,fragment=document.createDocumentFragment(),batch=0,noteIndex=0,cardIndex=0;
  const listCards=$('outline').checked && /^[-+*]\s+.+\r?\n[ \t\u00a0]+[-+*]\s+/m.test(text);
  if(listCards)$('markdown').checked=true;
  const blocks=$('markdown').checked?($('outline').checked?outlineBlocks(text):markdownBlocks(text)):[{tag:'div',text}];
  const offsets=[0];
  for(const match of text.matchAll(/\n/g))offsets.push(match.index+1);
  let sourceLine=0;
  for(const block of blocks){
    const line=block.sourceStart??sourceLine;
    let sourceOffset=offsets[line]??text.length;
    let blockStart=sourceOffset;
    sourceLine=block.sourceEnd??(line+1);
    if(block.tag==='pre')sourceLine+=block.text.split('\n').length;
    if($('markdown').checked && block.tag!=='pre' && block.text.trim()){
      const prefix=text.slice(sourceOffset,offsets[line+1]).indexOf(block.text);
      if(prefix>0)sourceOffset+=prefix;
    }
    if(block.back!==undefined){$('article').append(fragment);fragment=document.createDocumentFragment();const card=createOutlineCard(block,cardIndex++);card.dataset.sourceOffset=sourceOffset;card.dataset.blockStart=blockStart;$('article').append(card);continue;}
    const chunks=block.text.match(/[\s\S]{1,1800}(?:\s|$)|[\s\S]{1,1800}/g)||[''];
    for(const chunk of chunks){
      const paragraph=document.createElement(block.tag);paragraph.className='paragraph';paragraph.dataset.noteIndex=noteIndex++;
      paragraph.dataset.blockStart=blockStart;paragraph.dataset.sourceOffset=sourceOffset;sourceOffset+=chunk.length;blockStart=sourceOffset;
      const parts=$('markdown').checked&&block.tag!=='pre'?inlineMarkdown(chunk):[{tag:'span',text:chunk}];
      partsByParagraph.set(paragraph,parts);fillParagraph(paragraph,false);fragment.append(paragraph);
      for(const part of parts)count+=(part.text.match(/[\p{Script=Latin}\p{M}]+(?:['’\-][\p{Script=Latin}\p{M}]+)*/gu)||[]).length;
      if(++batch%100===0){$('article').append(fragment);fragment=document.createDocumentFragment();await new Promise(requestAnimationFrame);}
    }
  }
  $('article').append(fragment);$('count').textContent=count.toLocaleString()+' 词';status('');
  $('language').disabled=false;$('flip').disabled=false;$('start').disabled=false;
  await new Promise(requestAnimationFrame);if(caret===null||caret===0)scrollTo(0,position*Math.max(0,document.documentElement.scrollHeight-innerHeight));
  else locateEditorCaret(caret);
  applyHighlightPreferences();rendering=false;updateToc();setupSections();observeParagraphs();persist();void archiveMaterial().then(rememberTab);void selectDictionary();
}
function rerender(){
  flips.reset();settings();
  if(reading)void start(progress());else if(!$('flip').checked){dictionary=undefined;$('dict-info').textContent='纯文本模式';}
}
$('flip').onchange=rerender;
$('language').onchange=rerender;
function locateEditorCaret(caret){
  const blocks=[...$('article').children];
  const target=blocks.reverse().find(el=>Number(el.dataset.blockStart)<=caret)||blocks.at(-1);
  if(!target)return;
  target.scrollIntoView({block:'center',behavior:'instant'});
  if(target.offsetHeight<100||target.matches('.outline-row'))return;
  let remaining=Math.max(0,caret-Number(target.dataset.sourceOffset));
  const walker=document.createTreeWalker(target,NodeFilter.SHOW_TEXT);
  for(let node;node=walker.nextNode();){
    if(node.parentElement.closest('.note-back,.note-return,.meaning,.markdown-note-back'))continue;
    if(remaining>node.length){remaining-=node.length;continue;}
    const range=document.createRange();
    range.setStart(node,remaining);range.collapse(true);
    const rect=range.getBoundingClientRect();
    if(rect.height)window.scrollBy(0,rect.top-innerHeight*.4);
    break;
  }
}
$('start').onclick=()=>{
  const input=$('input');
  readFromEditor();
};
$('resume').onclick=()=>start(saved?.progress||0);
$('edit').onclick=()=>{if(rendering)return;const anchor=editorAnchor($('article'));const offset=readingOffset();editingSource=current;persist();reading=false;document.body.classList.remove('reading-mode');observer?.disconnect();flips.reset();$('reader').hidden=true;$('document-outline').hidden=true;$('reading-tools').hidden=true;$('edit').hidden=true;$('editor').hidden=false;$('resume').hidden=false;renderEditor();inputAt(offset);restoreEditorAnchor(editorView,anchor);};

$('file').onchange=async()=>{
 const file=$('file').files[0];if(!file)return;
 try{
  if(file.type==="application/pdf"||/\.pdf$/i.test(file.name))return await importPdf(file);
  const imported=await unpackMarkdown(await file.text());
  await snapshotTab();
  const candidates=(await vaultFiles()).filter(r=>(r.sourceName||r.title)===file.name);
  let prior;
  for(const r of candidates){
   const doc=await library.get(r.id);
   if(doc.text===imported.text){await openVaultTab(r.id);return;}
   if(candidates.length===1&&sameVaultText(doc.text,imported.text))prior=r;
  }
  await openVaultTab();editingSource=null;
  $('input').value=imported.text;materialTitle=prior?.title||file.name;activeMaterial=undefined;
  $('markdown').checked=imported.markdown??/\.(md|markdown)$/i.test(file.name);
  dirty=true;queueSave();
  await archiveMaterial({sourceName:file.name,fileId:prior?.fileId});
  if(activeMaterial&&prior){
   folders.files[activeMaterial]=folders.files[prior.id]||'';
   folders.tags[activeMaterial]=materialTags(prior.id);
   saveFolders();
  }
  rememberTab();renderEditor();scrollTo(0,0);status('已导入 '+file.name);
 }catch{status('无法读取此文件。');}finally{$('file').value='';}
};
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
$('outline').onchange=()=>{if(reading)void start(progress());else renderEditor();};
$('save-markdown').onclick=async()=>{const text=await portableMarkdown($('input').value);if(!text.trim()){status('没有可保存的内容。');return;}const name=(materialTitle||'学习笔记').replace(/\.(txt|markdown|md)$/i,'')+'.md';try{if(window.showSaveFilePicker){const handle=await showSaveFilePicker({suggestedName:name,types:[{description:'Markdown',accept:{'text/markdown':['.md']}}]});const stream=await handle.createWritable();await stream.write(text);await stream.close();status('Markdown 已保存。');}else{const url=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'}));const link=document.createElement('a');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),10000);status('已下载 Markdown，请保存到项目 materials 文件夹。');}}catch(error){if(error.name!=='AbortError')status('保存失败：'+error.message);}};

