"use strict";
const mainStudyDesktop = document.documentElement.dataset.layout==='desktop' && !!document.getElementById('transcript');
const selectionHandlers=new WeakMap();
function previewWordNote(word, text, edit, restore){
 const panel=document.createElement('dialog');
 panel.className='word-editor word-preview';
 const title=document.createElement('h2'),body=document.createElement('div');
 title.textContent=word;body.textContent=text;
 const actions=document.createElement('footer'),change=document.createElement('button'),close=document.createElement('button');
 change.textContent='编辑';close.textContent='关闭';
 actions.append(change,close);panel.append(title,body,actions);
 panel.onclose=()=>{panel.remove();restore();if(panel.returnValue==='edit')edit();};
 close.onclick=()=>panel.close();change.onclick=()=>panel.close('edit');
 panel.onclick=e=>{if(e.target===panel)panel.close();};
 (document.fullscreenElement||document.body).append(panel);panel.showModal();
}

function renderStudyMarkdown(host, cue, save) {
 cue.cards ||= {};
 host.replaceChildren();
 let cardIndex=0;
 const offsets=new WeakMap();
 function appendText(target,text,start){const node=document.createTextNode(text);offsets.set(node,start);target.append(node);}
 function inline(target, text, sourceStart) {
  const pattern=/==([\s\S]+?)==|\*\*(.+?)\*\*|__(.+?)__|\*([^*\n]+)\*|`([^`]+)`/g;
  let last=0;
  for(const match of text.matchAll(pattern)) {
   appendText(target,text.slice(last,match.index),sourceStart+last);last=match.index+match[0].length;
   if(match[1]!==undefined) {
    const key=`${cardIndex++}:${match[1]}`, card=document.createElement('span');card.className='word-card';
    const face=document.createElement('button');face.type='button';face.className='word-face';face.textContent=match[1];face.title='点击翻面；背面双击编辑';
    const back=document.createElement('span');back.className='word-back';back.hidden=true;back.tabIndex=0;
    if(!cue.cards[key]) { const retained=cue.unhighlightedNotes?.filter(item=>item.word===match[1]).at(-1); if(retained)cue.cards[key]=retained.note; }
    const note=document.createElement('span');note.textContent=cue.cards[key] || '双击写笔记';
    back.append(note);card.append(face,back);
    for(const type of ['click','dblclick','keydown','pointerdown'])card.addEventListener(type,e=>e.stopPropagation());
    let returnTimer, clickTimer;
    function showFront(){clearTimeout(returnTimer);clearTimeout(clickTimer);back.hidden=true;face.hidden=false;}
    face.addEventListener('click',()=>{clearTimeout(returnTimer);face.hidden=true;back.hidden=false;back.focus({preventScroll:true});
     if(mainStudyDesktop && cue.cards[key] && (back.scrollHeight>back.clientHeight || back.scrollWidth>back.clientWidth || note.offsetHeight>back.clientHeight || note.offsetWidth>back.clientWidth)){
      previewWordNote(match[1],cue.cards[key],edit,showFront);return;
     }
     returnTimer=setTimeout(showFront,5000);});
    back.addEventListener('click',()=>{clearTimeout(clickTimer);clickTimer=setTimeout(showFront,350);});
    function edit(){clearTimeout(clickTimer);clearTimeout(returnTimer);openWordEditor(match[1],cue.cards[key] || '',value=>{cue.cards[key]=value;save();note.textContent=value || '双击写笔记';back.hidden=true;face.hidden=false;face.focus({preventScroll:true});});}
    back.addEventListener('dblclick',e=>{e.preventDefault();edit();});
    back.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();edit();}else if(e.key==='Escape'){back.hidden=true;face.hidden=false;}});
    card.addEventListener('contextmenu',event=>{
     event.preventDefault();event.stopPropagation();
     showWordContextMenu(event,face,()=>{
      if(!card.isConnected)return;
      clearTimeout(returnTimer);clearTimeout(clickTimer);
      if(cue.cards[key]) { cue.unhighlightedNotes ||= []; cue.unhighlightedNotes.push({word:match[1],note:cue.cards[key]}); }
      removeHighlightedWord(cue,Number(key.slice(0,key.indexOf(':'))));
      save();renderStudyMarkdown(host,cue,save);
     },()=>{if(card.isConnected)edit();});
    });
    target.append(card);
   } else {
    const node=document.createElement(match[2]||match[3]?'strong':match[4]?'em':'code');const content=match[2]||match[3]||match[4]||match[5];appendText(node,content,sourceStart+match.index+(match[2]||match[3]?2:1));target.append(node);
   }
  }
  appendText(target,text.slice(last),sourceStart+last);
 }
 let sourceOffset=0;
 for(const line of cue.text.split('\n')) {
  const heading=line.match(/^(#{1,6})\s+(.*)/), quote=line.match(/^>\s?(.*)/), list=line.match(/^\s*(?:[-*+] |\d+\. )(.*)/);
  const row=document.createElement(heading?'h'+heading[1].length:quote?'blockquote':'div');
  if(list)row.className='markdown-list-item';
  const content=heading?heading[2]:quote?quote[1]:list?list[1]:line;inline(row,content,sourceOffset+line.indexOf(content));sourceOffset+=line.length+1;if(!line)row.append(document.createElement('br'));host.append(row);
 }
 function prepareSelection(immediate=false){
  const selection=window.getSelection();if(!selection || selection.isCollapsed || !selection.rangeCount)return;
  const range=selection.getRangeAt(0);
  if(!host.contains(range.startContainer)||!host.contains(range.endContainer))return;
  if(!offsets.has(range.startContainer)||!offsets.has(range.endContainer))return;
  const start=offsets.get(range.startContainer)+range.startOffset,end=offsets.get(range.endContainer)+range.endOffset;
  const raw=cue.text.slice(start,end);if(!raw.trim()||raw.includes('==')||raw.includes('\n'))return;
  const apply=()=>{
   const before=[...cue.text.slice(0,start).matchAll(/==([\s\S]+?)==/g)].length;
   const shifted={};for(const [key,value] of Object.entries(cue.cards)){const colon=key.indexOf(':');const index=Number(key.slice(0,colon));shifted[`${index>=before?index+1:index}${key.slice(colon)}`]=value;}cue.cards=shifted;
   cue.text=cue.text.slice(0,start)+'=='+raw+'=='+cue.text.slice(end);save();selection.removeAllRanges();renderStudyMarkdown(host,cue,save);
   if(mainStudyDesktop)openWordEditor(raw,cue.cards[before+':'+raw]||'',value=>{
    cue.cards[before+':'+raw]=value;save();renderStudyMarkdown(host,cue,save);
   });
  };
  if(immediate){
   if(highlightAction)highlightAction.hidden=true;
   selectionGraceUntil=Date.now()+400;apply();
  }else showHighlightAction(range.getBoundingClientRect(),apply);
  return true;
 }
 selectionHandlers.set(host,prepareSelection);
 host.onpointerup=()=>setTimeout(()=>prepareSelection(),0);

}

let selectionGraceUntil=0;
function studySelectionActive(){const selected=!!window.getSelection()?.toString().trim();if(selected)selectionGraceUntil=Date.now()+400;return selected||Date.now()<selectionGraceUntil;}
let highlightAction;
function showHighlightAction(rect,apply){
 if(!highlightAction){highlightAction=document.createElement('button');highlightAction.className='highlight-action';highlightAction.textContent='高亮';document.body.append(highlightAction);highlightAction.onpointerdown=e=>e.preventDefault();}
 highlightAction.hidden=false;highlightAction.style.left=`${Math.max(8,Math.min(window.innerWidth-90,rect.left))}px`;highlightAction.style.top=`${Math.max(8,rect.top-42)}px`;
 highlightAction.onclick=e=>{e.stopPropagation();highlightAction.hidden=true;selectionGraceUntil=Date.now()+400;apply();};
}
document.addEventListener('pointerdown',event=>{if(highlightAction && event.target!==highlightAction)highlightAction.hidden=true;});
function openWordEditor(word,value,complete){
 const dialog=document.createElement('dialog');dialog.className='word-editor';
 const title=document.createElement('h2');title.textContent=word;
 const editor=document.createElement('textarea');editor.value=value;editor.setAttribute('aria-label','词义笔记');
 if(mainStudyDesktop)editor.style.resize='none';
 const footer=document.createElement('div');const done=document.createElement('button');done.textContent='完成';footer.append(done);dialog.append(title,editor,footer);
 (document.fullscreenElement||document.body).append(dialog);
 let finished=false;function finish(){if(finished)return;finished=true;complete(editor.value);dialog.close();dialog.remove();}
 dialog.addEventListener('keydown',event=>{event.stopPropagation();if((mainStudyDesktop ? !event.shiftKey : event.ctrlKey)&&event.key==='Enter'&&!event.isComposing&&event.keyCode!==229){event.preventDefault();finish();}});
 done.onclick=finish;dialog.ondblclick=event=>{event.preventDefault();finish();};dialog.oncancel=event=>{event.preventDefault();finish();};
 dialog.showModal();editor.focus({preventScroll:true});
}

function installStudyTools(config){
 const exportButton=document.createElement('button');exportButton.textContent='导出 Markdown';exportButton.type='button';config.tabs.append(exportButton);
 exportButton.onclick=()=>{const cues=config.cues();if(!cues.length)return;const text=cues.map(c=>{const timestamp=`${Math.floor(c.start/60)}:${String(Math.floor(c.start%60)).padStart(2,'0')}`;return (c.untimed?'':`**${timestamp}**\n\n`)+c.text;}).join('\n\n');const url=URL.createObjectURL(new Blob([text],{type:'text/markdown;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='Audyssie.md';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);};
 if(mainStudyDesktop){
  exportButton.textContent='导出';
  exportButton.onclick=()=>exportStudyDocument('Audyssie 字幕',[{name:element('filename').textContent,rows:config.cues().map(c=>({word:c.text,time:studyStamp(c)}))}],true);
 }
 const dictionary=document.createElement('button');dictionary.type='button';dictionary.id='dictionary-open';dictionary.title='辞书';dictionary.setAttribute('aria-label','打开辞书');
 dictionary.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h7l2 2 2-2h7v16h-7l-2 1-2-1H3zM12 6v15M6 8h3M15 8h3M6 12h3M15 12h3"/></svg>';
 config.toolbar.append(dictionary);
 const controls=document.createElement('details');controls.className='reading-size';
 const trigger=document.createElement('summary');trigger.textContent='字号';controls.append(trigger);
 const panel=document.createElement('div');panel.className='reading-size-panel';
 const size=document.createElement('input');size.type='range';size.min='16';size.max='56';size.step='1';size.setAttribute('aria-label','文字字号');
 let saved=28;try{saved=Number(localStorage.getItem('my-listening:reading-size'))||28;}catch{}size.value=Math.max(16,Math.min(56,saved));
 function resize(){document.documentElement.style.setProperty('--reading-size',size.value+'px');size.setAttribute('aria-valuetext',size.value+' 像素');try{localStorage.setItem('my-listening:reading-size',size.value);}catch{}}
 size.oninput=resize;panel.append(size);controls.append(panel);config.tabs.append(controls);resize();
 document.addEventListener('click',event=>{if(!controls.contains(event.target))controls.open=false;});
 controls.addEventListener('keydown',event=>{if(event.key==='Escape'){controls.open=false;trigger.focus();}});
 dictionary.onclick=()=>{
  const dialog=document.createElement('dialog');dialog.className='dictionary-dialog';const heading=document.createElement('header');const title=document.createElement('h2');title.textContent='辞书';const close=document.createElement('button');close.textContent='×';close.setAttribute('aria-label','关闭辞书');heading.append(title,close);dialog.append(heading);
  const list=document.createElement('div');list.className='dictionary-list';dialog.append(list);
  let count=0;
  function populate(){
   list.replaceChildren();count=0;
   config.cues().forEach((cue,ci)=>{let wi=0;for(const match of cue.text.matchAll(/==([^\n]+?)==/g)){
    const index=wi++,row=document.createElement('div');row.className='dictionary-entry';
    const jump=document.createElement('button');jump.className='dictionary-jump';
    const word=document.createElement('strong');word.textContent=match[1];const note=document.createElement('span');note.textContent=cue.cards?.[`${index}:${match[1]}`]||'未填写释义';jump.append(word,note);
    jump.onclick=()=>{dialog.close();config.locate(ci,index);};
    const remove=document.createElement('button');remove.className='dictionary-remove';remove.textContent='×';remove.setAttribute('aria-label',`删除词条 ${match[1]}`);remove.title='删除词条并取消这处高亮';
    remove.onclick=()=>{removeHighlightedWord(cue,index);config.changed();populate();};
    row.append(jump,remove);list.append(row);count++;
   }});
   if(!count)list.textContent='当前材料还没有高亮词。';
  }
  if(mainStudyDesktop)installVocabularyScope(heading,list,populate,config);
  populate();
  close.onclick=()=>dialog.close();dialog.addEventListener('close',()=>dialog.remove());(document.fullscreenElement||document.body).append(dialog);dialog.showModal();
 };
}

function removeHighlightedWord(cue,index){
 const match=[...cue.text.matchAll(/==([^\n]+?)==/g)][index];if(!match)return;
 cue.text=cue.text.slice(0,match.index)+match[1]+cue.text.slice(match.index+match[0].length);
 const notes={};for(const [key,value] of Object.entries(cue.cards||{})){const colon=key.indexOf(':');const n=Number(key.slice(0,colon));if(n===index)continue;notes[`${n>index?n-1:n}${key.slice(colon)}`]=value;}cue.cards=notes;
}

let wordContextMenu=null;
function closeWordContextMenu(){if(wordContextMenu){wordContextMenu.remove();wordContextMenu=null;}}
function showWordContextMenu(event,trigger,remove,edit){
 closeWordContextMenu();
 const menu=document.createElement('div');menu.className='word-context-menu';menu.setAttribute('role','menu');
 const action=document.createElement('button');action.type='button';action.textContent='取消高亮';action.setAttribute('role','menuitem');menu.append(action);
 action.onclick=e=>{e.preventDefault();e.stopPropagation();closeWordContextMenu();remove();};
 const noteAction=document.createElement('button');noteAction.type='button';noteAction.textContent='笔记';noteAction.setAttribute('role','menuitem');menu.append(noteAction);noteAction.onclick=e=>{e.preventDefault();e.stopPropagation();closeWordContextMenu();edit();};
 menu.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'){e.preventDefault();closeWordContextMenu();trigger.focus({preventScroll:true});}else if(e.key==='Tab')closeWordContextMenu();});
 (document.fullscreenElement||document.body).append(menu);wordContextMenu=menu;
 const anchor=trigger.getBoundingClientRect();const x=event.clientX||anchor.left,y=event.clientY||anchor.bottom;
 menu.style.left=`${Math.max(8,Math.min(x,window.innerWidth-menu.offsetWidth-8))}px`;
 menu.style.top=`${Math.max(8,Math.min(y,window.innerHeight-menu.offsetHeight-8))}px`;
 action.focus({preventScroll:true});
}
document.addEventListener('pointerdown',e=>{if(wordContextMenu&&!wordContextMenu.contains(e.target))closeWordContextMenu();});
window.addEventListener('scroll',closeWordContextMenu,true);
window.addEventListener('resize',closeWordContextMenu);
