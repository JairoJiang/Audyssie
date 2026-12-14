export function markdownBlocks(text) {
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
export function inlineMarkdown(text) {
  return text.split(/(`[^`]+`|==[^=\n]+==|!\[[^\]]*\]\([^)]*\)|\[[^\]]+\]\([^)]*\)|\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_)/g).filter(Boolean).map(part=>{
    if(part.startsWith('==')&&part.endsWith('=='))return {tag:'mark',text:part.slice(2,-2)};
    if(part.startsWith('`')&&part.endsWith('`'))return {tag:'code',text:part.slice(1,-1)};
    if(/^!?\[/.test(part)&&part.includes(']('))return {tag:'span',text:part.slice(part.indexOf('[')+1,part.indexOf(']('))};
    if(/^(\*\*|__)/.test(part))return {tag:'strong',text:part.slice(2,-2)};
    if(/^[*_]/.test(part)&&part.length>2)return {tag:'em',text:part.slice(1,-1)};
    return {tag:'span',text:part};
  });
}
