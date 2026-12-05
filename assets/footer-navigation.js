(() => {
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const root=document.documentElement;
  const links=[...document.querySelectorAll('.site-footer a')];
  let busy=false, timer=0;
  // Only a real mouse pointer can activate the optional desktop hover rule.
  const pointerMode=event=>{root.dataset.footerPointer=event.pointerType==='mouse'?'mouse':'touch';};
  document.addEventListener('pointerover',pointerMode,{passive:true});
  document.addEventListener('pointerdown',pointerMode,{passive:true});
  links.forEach(link=>link.addEventListener('click',event=>{
    if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    if(busy)return;
    busy=true;
    // Do not reset the pseudo-element. Existing mouse-hover progress continues.
    link.classList.add('footer-line-in');
    timer=window.setTimeout(()=>{
      if(link.classList.contains('footer-top')){
        window.scrollTo({top:0,behavior:reduced?'instant':'smooth'});
        link.classList.remove('footer-line-in');busy=false;
      }else{window.location.assign(link.href);}
    },reduced?0:440);
  }));
  window.addEventListener('pageshow',()=>{
    window.clearTimeout(timer);busy=false;
    links.forEach(a=>a.classList.remove('footer-line-in'));
  });
})();
