'use strict';
// Restricted text format. Never interpret user content as HTML or URLs.
// Existing plain text is compatible; only these explicit delimiters add formatting.
const atkTextEditor=(()=>{
  const length=value=>Array.from(value||'').length;
  const pairs=[['**','strong'],['__','u'],['*','em']];
  function inline(text,depth=0){
    if(depth>=6)return [{text}];
    const out=[];let plain='';
    const flush=()=>{if(plain){out.push({text:plain});plain='';}};
    for(let i=0;i<text.length;){
      let match=false;
      for(const [mark,tag] of pairs){
        if(!text.startsWith(mark,i))continue;
        // Do not consume half of a bold delimiter as italic.
        if(mark==='*'&&text.startsWith('**',i))continue;
        const start=i+mark.length;
        let end=text.indexOf(mark,start);
        while(mark==='*'&&end>=0&&(text[end-1]==='*'||text[end+1]==='*'))end=text.indexOf(mark,end+1);
        if(end<=start||!text.slice(start,end).trim())continue;
        flush();out.push({tag,children:inline(text.slice(start,end),depth+1)});
        i=end+mark.length;match=true;break;
      }
      if(!match){plain+=text[i];i++;}
    }
    flush();return out;
  }
  function blocks(value){
    const out=[];let list=null;
    for(const line of String(value||'').replace(/\r\n?/g,'\n').split('\n')){
      const m=line.match(/^(- |[1-9]\d{0,2}\. )(.+)$/);
      if(m){
        const type=m[1]==='- '?'ul':'ol';
        if(!list||list.tag!==type){list={tag:type,children:[]};out.push(list);}
        list.children.push({tag:'li',children:inline(m[2])});
      }else{list=null;out.push({tag:'div',children:inline(line),blank:line===''});}
    }
    return out;
  }
  function render(target,value,empty=''){
    target.replaceChildren();
    if(!String(value||'').trim()){target.textContent=empty;return;}
    const doc=target.ownerDocument;
    const append=(parent,items)=>{for(const item of items){
      if('text' in item){parent.append(doc.createTextNode(item.text));continue;}
      const node=doc.createElement(item.tag);
      if(item.blank)node.append(doc.createElement('br'));
      else append(node,item.children);
      parent.append(node);
    }};
    append(target,blocks(value));
  }
  function edit(value,start,end,command){
    const selected=value.slice(start,end);
    const mark={bold:'**',italic:'*',underline:'__'}[command];
    if(mark){
      if(start>=mark.length&&value.slice(start-mark.length,start)===mark&&value.slice(end,end+mark.length)===mark){
        return {value:value.slice(0,start-mark.length)+selected+value.slice(end+mark.length),start:start-mark.length,end:end-mark.length};
      }
      const next=value.slice(0,start)+mark+selected+mark+value.slice(end);
      return {value:next,start:start+mark.length,end:end+mark.length};
    }
    if(command!=='bullet'&&command!=='number')return {value,start,end};
    const a=value.lastIndexOf('\n',start-1)+1;
    const tail=value.indexOf('\n',end>start&&value[end-1]==='\n'?end-1:end);
    const b=tail<0?value.length:tail;
    const lines=value.slice(a,b).split('\n');
    const pattern=command==='bullet'?/^- /:/^[1-9]\d{0,2}\. /;
    const remove=lines.every(line=>pattern.test(line));
    const next=lines.map((line,i)=>{
      const content=line.replace(/^(?:- |[1-9]\d{0,2}\. )/,'');
      return remove?content:(command==='bullet'?'- ':(i+1)+'. ')+content;
    }).join('\n');
    return {value:value.slice(0,a)+next+value.slice(b),start:a,end:a+next.length};
  }
  function attach({input,toolbar,preview,count,limit}){
    const buttons=[...toolbar.querySelectorAll('[data-text-command]')];
    function refresh(){
      const n=length(input.value);
      count.textContent=n+' / '+limit+(n>limit?' — character limit exceeded':'');
      render(preview,input.value,'Your formatted text will appear here.');
    }
    function apply(command){
      if(input.disabled)return;
      const next=edit(input.value,input.selectionStart,input.selectionEnd,command);
      if(length(next.value)>limit){count.textContent='Formatting would exceed '+limit+' characters.';return;}
      input.value=next.value;input.focus();input.setSelectionRange(next.start,next.end);refresh();
    }
    for(const b of buttons){
      b.addEventListener('mousedown',e=>e.preventDefault());
      b.addEventListener('click',()=>apply(b.dataset.textCommand));
    }
    input.addEventListener('input',refresh);
    input.addEventListener('keydown',e=>{
      const command=(e.ctrlKey||e.metaKey)&&!e.altKey?{b:'bold',i:'italic',u:'underline'}[e.key.toLowerCase()]:null;
      if(command){e.preventDefault();apply(command);}
    });
    return {refresh,setDisabled(disabled){for(const b of buttons)b.disabled=disabled;}};
  }
  return {length,blocks,render,edit,attach};
})();
