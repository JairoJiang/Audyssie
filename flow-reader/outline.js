export function outlineBlocks(text){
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
