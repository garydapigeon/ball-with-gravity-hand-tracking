// Keep value changes on the original form fields. Only the button and listbox are exposed.
export function choices(details) {
  const syncs=[];
  for(const select of document.querySelectorAll('select')) {
    select.hidden=true;
    const label=select.parentElement.firstChild.textContent.trim();
    const trigger=document.createElement('button');
    trigger.className='choice';
    trigger.setAttribute('aria-haspopup','listbox');
    trigger.setAttribute('aria-expanded','false');
    const list=document.createElement('div');
    list.id=select.id+'-list';
    list.className='options';
    list.setAttribute('role','listbox');
    list.setAttribute('aria-label',label);
    list.tabIndex=-1;
    list.popover='manual';
    list.hidden=true;
    trigger.setAttribute('aria-controls',list.id);
    select.after(trigger,list);
    let index=0, prefix='', typed=0;
    const items=Array.from(select.options,(option,i)=>{
      const row=document.createElement('div');
      row.id=list.id+i;
      row.setAttribute('role','option');
      const thumb=document.createElement('i');
      thumb.dataset.world=option.value;
      const name=document.createElement('div');
      name.textContent=option.text;
      if(details[option.value]){
        const hint=document.createElement('small');
        hint.textContent=details[option.value];
        name.append(hint);
      }
      if(select.id==='theme')row.append(thumb);
      row.append(name);
      row.onclick=()=>choose(i);
      list.append(row);
      return row;
    });
    function sync(){
      trigger.textContent=select.selectedOptions[0].text;
      trigger.setAttribute('aria-label',label+' · '+trigger.textContent);
      trigger.disabled=select.disabled;
      items.forEach((row,i)=>row.setAttribute('aria-selected',String(i===select.selectedIndex)));
    }
    syncs.push(sync);
    function place(){
      if(list.hidden)return;
      const r=trigger.getBoundingClientRect(), pad=10;
      const width=document.documentElement.clientWidth,height=innerHeight;
      list.style.width=Math.min(width-2*pad,Math.max(r.width,select.id==='course-select'?280:225))+'px';
      list.style.left=Math.max(pad,Math.min(width-list.offsetWidth-pad,r.right-list.offsetWidth))+'px';
      const above=r.top-16, below=height-r.bottom-16;
      const up=above>below && list.scrollHeight+6>below;
      const space=Math.max(above,below)<135 ? height-2*pad : up?above:below;
      list.style.maxHeight=Math.min(space,400)+'px';
      list.style.top=Math.max(pad,Math.min(height-list.offsetHeight-pad,up?r.top-list.offsetHeight-6:r.bottom+6))+'px';
    }
    function highlight(i){
      index=(i+items.length)%items.length;
      items.forEach((row,j)=>row.classList.toggle('current',index===j));
      list.setAttribute('aria-activedescendant',items[index].id);
      const top=items[index].offsetTop;
      list.scrollTop=Math.max(top+items[index].offsetHeight-list.clientHeight,Math.min(top,list.scrollTop));
    }
    function close(focus=true){
      if(list.hidden)return;
      list.hidePopover?.();
      list.hidden=true;
      trigger.setAttribute('aria-expanded','false');
      if(focus)trigger.focus({preventScroll:true});
    }
    function choose(i){
      select.selectedIndex=i;
      close();
      select.dispatchEvent(new Event('change',{bubbles:true}));
      sync();
    }
    function open(){
      list.hidden=false;
      list.showPopover?.();
      trigger.setAttribute('aria-expanded','true');
      place();
      list.focus({preventScroll:true});
      highlight(select.selectedIndex);
    }
    trigger.onclick=()=>list.hidden?open():close();
    trigger.onkeydown=e=>{
      if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();open();}
    };
    list.onkeydown=e=>{
      if(e.key==='Tab'){close();return;}
      if(e.ctrlKey||e.altKey||e.metaKey)return;
      e.preventDefault();
      e.stopPropagation();
      switch(e.key){
        case 'Escape':close();break;
        case 'Enter':case ' ':choose(index);break;
        case 'ArrowDown':highlight(index+1);break;
        case 'ArrowUp':highlight(index-1);break;
        case 'Home':highlight(0);break;
        case 'End':highlight(items.length-1);break;
        default:
          if(e.key.length!==1)return;
          prefix=(e.timeStamp-typed<500?prefix:'')+e.key.toLowerCase();
          typed=e.timeStamp;
          for(const opt of select.options)if(opt.text.toLowerCase().startsWith(prefix)){highlight(opt.index);break;}
      }
    };
    document.addEventListener('pointerdown',e=>{
      if(!list.contains(e.target)&&!trigger.contains(e.target))close();
    },true);
    select.closest('dialog')?.addEventListener('close',()=>close(false));
    window.addEventListener('resize',place);
    window.addEventListener('scroll',e=>{if(e.target!==list)place();},true);
    sync();
  }
  return ()=>syncs.forEach(sync=>sync());
}
