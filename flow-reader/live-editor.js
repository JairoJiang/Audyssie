// The full Markdown stays in #input. Only the paragraph being typed in needs a textarea.
const editorView=$('live-editor'),sourceInput=$('input');
let activeLine=null,outlineTimer,updatingSource=false;
function inputAt(offset,end=offset){sourceInput.setSelectionRange(offset,end);}
function editorAnchor(container){
 const top=document.querySelector('header').getBoundingClientRect().bottom;
 for(const el of container.children){
  const rect=el.getBoundingClientRect();
  if(rect.bottom>top)return {offset:Number(el.dataset.blockStart),top:rect.top};
 }
}
function blockAt(container,offset){
 let result=container.firstElementChild;
 for(const el of container.children){
  if(Number(el.dataset.blockStart)>offset)break;
  result=el;
 }
 return result;
}
function restoreEditorAnchor(container,anchor){
 if(!anchor)return;
 const el=blockAt(container,anchor.offset);
 if(el)window.scrollBy({top:el.getBoundingClientRect().top-anchor.top,behavior:'instant'});
}
async function readFromEditor(){
 const anchor=editorAnchor(editorView);
 const caret=sourceInput.selectionStart;
 clearTimeout(outlineTimer);
 await start(0,anchor?null:caret);
 if(reading)restoreEditorAnchor($('article'),anchor);
}
function editorSections(){
 const text=sourceInput.value,lines=text.split('\n'),items=[];
 const md=$('markdown').checked;
 let off=0;
 for(let n=0;n<lines.length;){
  const first=n,line=lines[n++],start=off;
  const fence=md&&line.match(/^ {0,3}(`{3,}|~{3,})/);
  if(fence){
   while(n<lines.length){
    const end=lines[n++].match(/^ {0,3}(`{3,}|~{3,})/);
    if(end&&end[1][0]===fence[1][0])break;
   }
  }else if(md&&$('outline').checked&&/^[-+*]\s+.+/.test(line)){
   while(n<lines.length&&(/^[ \t\u00a0]/.test(lines[n])||(!lines[n].trim()&&/^[ \t\u00a0]/.test(lines[n+1]||''))))n++;
  }
  const raw=lines.slice(first,n).join('\n');
  off+=raw.length+1;
  const block=md?($('outline').checked?outlineBlocks(raw):markdownBlocks(raw))[0]:{tag:'div',text:line||'\n'};
  items.push({start,end:off-1,raw,block});
 }
 return items;
}
function editorOutline(items=editorSections()){
 if(reading||pdfState||$('editor').hidden)return;
 const toc=$('toc-list');toc.replaceChildren();
 const headings=items.filter(x=>/^h[1-6]$/.test(x.block.tag));
 $('document-outline').hidden=!headings.length;
 for(const {start,block} of headings){
  const link=document.createElement('a');link.href='#editor-'+start;
  link.textContent=inlineMarkdown(block.text).map(p=>p.text).join('');
  link.onclick=e=>{
   e.preventDefault();
   renderEditor();
   const el=blockAt(editorView,start);
   if(!el)return;
   inputAt(start);
   for(const item of toc.children)item.classList.toggle('toc-active',item.hash===link.hash);
   window.scrollBy({top:el.getBoundingClientRect().top-document.querySelector('header').getBoundingClientRect().bottom-16,behavior:'instant'});
  };
  toc.append(link);
 }
}
function showEditorNotes(){
 const original=sourceInput.value;
 const blocks=[...editorView.children];
 const md=$('markdown').checked;
 const apply=(notes,prefs)=>{
  if(reading||pdfState||sourceInput.value!==original||!blocks[0]?.isConnected)return;
  let index=0,card=0,m=0;
  for(const el of blocks){
   if(el.classList.contains('outline-row')){
    if(prefs['outline:'+(card++)+':'+el.textContent]?.removed)el.classList.add('highlight-removed');
    m+=el.querySelectorAll('mark').length;
    continue;
   }
   for(const mark of el.querySelectorAll('mark')){
    if(prefs['mark:'+(m++)+':'+mark.textContent]?.removed)mark.classList.add('highlight-removed');
   }
   if(el.querySelector('textarea')){index++;continue;}
   const text=el.textContent;
   for(const r of notes.get(index)||[]){
    if(text!==r.context||!r.expression||r.start<0||r.end>text.length)continue;
    const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),range=document.createRange();
    let at=0,found=false;
    for(let n;n=walker.nextNode();){
     if(!found&&at+n.length>r.start){range.setStart(n,r.start-at);found=true;}
     if(found&&at+n.length>=r.end){
      range.setEnd(n,r.end-at);
      const mark=document.createElement('mark');mark.append(range.extractContents());range.insertNode(mark);break;
     }
     at+=n.length;
    }
   }
   index++;
  }
 };
 if(!original||!md)return;
 const load=key=>{
  const byIndex=new Map();
  for(const r of JSON.parse(localStorage.getItem(key)||'[]')){
   if(r.deletedAt)continue;
   if(!byIndex.has(r.index))byIndex.set(r.index,[]);
   byIndex.get(r.index).push(r);
  }
  apply(byIndex,JSON.parse(localStorage.getItem(key+':highlights')||'{}'));
 };
 if(noteKey&&editingSource===current&&current===original)load(noteKey);
 else void materialKey(original).then(load).catch(()=>{});
}
function renderEditor(){
 clearTimeout(outlineTimer);
 if(reading||pdfState)return;
 activeLine=null;
 const items=editorSections(),frag=document.createDocumentFragment();
 const md=$('markdown').checked;
 for(const item of items){
  const {start,end,raw,block}=item;
  const el=document.createElement(block.tag==='hr'?'div':block.tag);
  el.dataset.blockStart=start;el.dataset.end=end;el.className='paragraph';
  if(block.back!==undefined){
   el.className='outline-row';
   const card=document.createElement('span');card.className='outline-card';renderInline(card,block.text);el.append(card);
  }else if(block.tag==='hr')el.append(document.createElement('hr'));
  else if(md&&block.tag!=='pre')renderInline(el,block.text);
  else el.textContent=block.text;
  frag.append(el);
 }
 editorView.replaceChildren(frag);editorOutline(items);showEditorNotes();
 if(!sourceInput.value)openSourceAt(0,false,false);
}
function fitLine(){
 const area=activeLine;if(!area?.isConnected)return;
 area.style.height='auto';area.style.height=area.scrollHeight+'px';
}
function openSourceAt(offset,scroll=false,focus=true){
 const el=blockAt(editorView,offset);if(!el)return;
 const from=Number(el.dataset.blockStart),to=Number(el.dataset.end);
 if(activeLine?.isConnected&&el.contains(activeLine)){if(focus)activeLine.focus();return;}
 const area=document.createElement('textarea');
 area.className='live-line';area.setAttribute('aria-label','编辑当前段落');area.spellcheck=false;
 area.value=sourceInput.value.slice(from,to);
 const prefix=sourceInput.value.slice(0,from),suffix=sourceInput.value.slice(to);
 let priorLength=area.value.length;
 activeLine=area;el.replaceChildren(area);el.classList.add('editing-line');
 const syncCaret=()=>{if(activeLine===area)inputAt(from+area.selectionStart,from+area.selectionEnd);};
 area.onselect=area.onclick=area.onkeyup=syncCaret;
 area.oninput=event=>{
  const delta=area.value.length-priorLength;
  if(delta){
   priorLength=area.value.length;el.dataset.end=from+priorLength;
   for(let next=el.nextElementSibling;next;next=next.nextElementSibling){
    next.dataset.blockStart=Number(next.dataset.blockStart)+delta;
    next.dataset.end=Number(next.dataset.end)+delta;
   }
  }
  updatingSource=true;sourceInput.value=prefix+area.value+suffix;syncCaret();
  sourceInput.dispatchEvent(new Event('input',{bubbles:true}));updatingSource=false;
  fitLine();clearTimeout(outlineTimer);outlineTimer=setTimeout(editorOutline,100);
  if(event?.inputType==='insertFromPaste'&&area.value.includes('\n')){
   const caret=sourceInput.selectionStart;
   requestAnimationFrame(()=>{if(activeLine===area&&!reading&&!pdfState){renderEditor();openSourceAt(caret,true);}});
  }
 };
 area.onkeydown=e=>{
  if(e.isComposing)return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='a'){
   e.preventDefault();selectEditorSource();return;
  }
  const a=area.selectionStart,b=area.selectionEnd;
  if(e.code==='KeyH'&&a!==b&&(!e.ctrlKey||e.shiftKey)){
   e.preventDefault();e.stopPropagation();
   area.setRangeText('=='+area.value.slice(a,b)+'==',a,b,'select');
   $('markdown').checked=true;area.oninput();void editSourceMeaning(from+a);return;
  }
  if(a!==b)return;
  const left=a===0&&prefix&&(e.key==='ArrowUp'||e.key==='ArrowLeft'||e.key==='Backspace');
  const right=b===area.value.length&&suffix&&(e.key==='ArrowDown'||e.key==='ArrowRight'||e.key==='Delete');
  if(left||right){
   e.preventDefault();
   const at=from+a,join=e.key==='Backspace'||e.key==='Delete';
   if(join){
    const cut=left?at-1:at;sourceInput.setRangeText('',cut,cut+1,'start');
    sourceInput.dispatchEvent(new Event('input',{bubbles:true}));
   }
   renderEditor();openSourceAt(left?at-1:at+(join?0:1),true);
  }
 };
 fitLine();
 if(scroll)el.scrollIntoView({block:'nearest'});
 if(focus)area.focus({preventScroll:true});
 area.setSelectionRange(offset-from,offset-from);syncCaret();
}
editorView.addEventListener('click',e=>{
 if(e.target===activeLine||!getSelection().isCollapsed)return;
 const el=e.target.closest('#live-editor > *');
 if(!el)return;
 const start=Number(el.dataset.blockStart),end=Number(el.dataset.end);
 const caret=document.caretPositionFromPoint?.(e.clientX,e.clientY);
 let pos=0;
 if(caret&&el.contains(caret.offsetNode)){
  const range=document.createRange();range.selectNodeContents(el);range.setEnd(caret.offsetNode,caret.offset);
  pos=range.toString().length;
 }
 const raw=sourceInput.value.slice(start,end);
 let shift=0;
 const plain=el.textContent;
 for(let i=0,j=0;i<plain.length&&i<=pos;i++){
  const hit=raw.indexOf(plain[i],j);
  if(hit>=0){shift=hit-i;j=hit+1;}
 }
 const anchor={offset:start,top:el.getBoundingClientRect().top};
 renderEditor();openSourceAt(Math.min(end,start+shift+pos));restoreEditorAnchor(editorView,anchor);
});
sourceInput.addEventListener('input',()=>{if(!updatingSource)renderEditor();});
$('markdown').addEventListener('change',renderEditor);
$('size').addEventListener('input',fitLine);
window.addEventListener('resize',fitLine);
$('markdown').checked=true;
renderEditor();

function selectEditorSource(){
 const whole=document.createElement('div');
 whole.dataset.blockStart=0;whole.dataset.end=sourceInput.value.length;
 editorView.replaceChildren(whole);openSourceAt(0);activeLine.select();
}
