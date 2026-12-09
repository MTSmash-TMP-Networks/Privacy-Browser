'use strict';
window.pbAddress=(()=>{
  function init({input,list,api,de,invalid}){
    let rows=[],selected=-1,typed='',inline=null,request=0,revision=-1,tab=null,panel=false,composing=false,timer=null,activeLookup=false,inlineAllowed=false;
    list.setAttribute('aria-label',de?'Vorschläge aus Chronik und Lesezeichen':'Suggestions from history and bookmarks');
    function restore(){
      if(inline&&input.value===inline.completion&&input.selectionStart===typed.length&&input.selectionEnd===input.value.length){
        input.value=typed;input.setSelectionRange(typed.length,typed.length);
      }
      inline=null;
    }
    function close(){
      clearTimeout(timer);timer=null;request++;activeLookup=false;restore();rows=[];selected=-1;
      list.hidden=true;list.replaceChildren();input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');
    }
    function highlight(index){
      selected=index;
      for(let i=0;i<list.children.length;i++)list.children[i].setAttribute('aria-selected',String(i===index));
      if(index<0)input.removeAttribute('aria-activedescendant');
      else{const node=list.children[index];input.setAttribute('aria-activedescendant',node.id);node.scrollIntoView({block:'nearest'});}
    }
    async function navigate(value){
      close();input.value=value;input.setCustomValidity('');
      try{if(await api.run('go',value))return;}catch{}
      input.setCustomValidity(invalid||'Invalid address');input.reportValidity();
    }
    function render(){
      const fragment=document.createDocumentFragment();
      for(const [i,row] of rows.entries()){
        const node=document.createElement('div');node.className='addressOption';node.id='addressOption'+i;node.setAttribute('role','option');node.setAttribute('aria-selected','false');
        const mark=document.createElement('span');mark.className='addressMark';mark.textContent=row.bookmark?'★':'◷';mark.title=row.bookmark?(de?'Lesezeichen':'Bookmark'):(de?'Chronik':'History');
        const words=document.createElement('span');words.className='addressWords';
        const title=document.createElement('strong');title.textContent=row.title;
        const url=document.createElement('small');url.textContent=row.url;url.dir='ltr';words.append(title,url);node.append(mark,words);
        node.addEventListener('pointerdown',e=>{if(e.button===0)e.preventDefault();});
        node.addEventListener('click',()=>{if(rows[i]===row)void navigate(row.url);});fragment.append(node);
      }
      list.replaceChildren(fragment);list.hidden=!rows.length;input.setAttribute('aria-expanded',String(!!rows.length));highlight(-1);
    }
    function lookup(allowInline){
      close();typed=input.value;const value=typed,id=request,rev=revision,activeTab=tab;
      if(composing||!value.trim()||value.length>512||document.activeElement!==input)return;
      activeLookup=true;inlineAllowed=allowInline;
      timer=setTimeout(async()=>{
        timer=null;
        try{
          const answer=await api.run('address.suggest',value);
          if(id!==request||rev!==revision||answer?.revision!==revision||activeTab!==tab||document.activeElement!==input||input.value!==value||composing)return;
          rows=Array.isArray(answer.rows)?answer.rows.slice(0,6):[];render();
          const first=rows[0];
          if(allowInline&&first?.completion&&first.completion.startsWith(value)&&first.completion.length>value.length&&input.selectionStart===value.length&&input.selectionEnd===value.length){
            inline=first;input.value=first.completion;input.setSelectionRange(value.length,input.value.length);
          }
        }catch{if(id===request)close();}
      },75);
    }
    input.addEventListener('input',event=>{
      inline=null;input.setCustomValidity('');
      if(event.isComposing||composing){close();return;}
      lookup(event.inputType==='insertText');
    });
    input.addEventListener('compositionstart',()=>{close();composing=true;});
    input.addEventListener('compositionend',()=>{composing=false;lookup(false);});
    input.addEventListener('blur',close);
    window.addEventListener('blur',close);
    document.addEventListener('pointerdown',e=>{if(e.target!==input&&!list.contains(e.target))close();},true);
    input.addEventListener('keydown',e=>{
      if(e.isComposing||composing)return;
      if(e.key==='Escape'){if(activeLookup||!list.hidden||inline){e.preventDefault();close();}return;}
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        if(!rows.length)return;
        e.preventDefault();restore();const next=e.key==='ArrowDown'?(selected+1)%rows.length:(selected<=0?rows.length-1:selected-1);highlight(next);return;
      }
      if((e.key==='Tab'&&!e.shiftKey||e.key==='ArrowRight')&&inline&&input.selectionStart===typed.length&&input.selectionEnd===input.value.length){
        e.preventDefault();const url=inline.url;close();input.value=url;input.setSelectionRange(url.length,url.length);
      }else if(e.key==='Backspace'||e.key==='Delete'){
        request++;clearTimeout(timer);timer=null;activeLookup=false;
      }
    });
    return {close,state(s){
      if(s.selected!==tab||s.panel!==panel||s.rotating){
        close();revision=s.addressRevision;tab=s.selected;panel=s.panel;
      }else if(s.addressRevision!==revision){
        // Background title/history updates must not discard an active edit.
        // Re-run the local query against the new revision, preserving the
        // user's typed prefix. Tab, panel, identity and blur still close it.
        const refresh=activeLookup&&!composing&&document.activeElement===input;
        const allow=inlineAllowed&&selected<0;
        close();revision=s.addressRevision;
        if(refresh)lookup(allow);
      }
      input.dataset.revision=String(revision);
    },submit(){
      if(composing)return;
      const row=rows[selected];
      const value=row?.url||(inline&&input.value===inline.completion?inline.url:input.value);
      return navigate(value);
    }};
  }
  return {init};
})();
