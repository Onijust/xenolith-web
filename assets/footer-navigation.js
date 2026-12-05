(() => {
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const links=[...document.querySelectorAll('.site-footer a')];
  let busy=false, timer=0;
  links.forEach(link=>link.addEventListener('click',event=>{
    if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    if(busy)return;
    busy=true;
    // Only activation starts the underline; never reset an in-flight transition.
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
