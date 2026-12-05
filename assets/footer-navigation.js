(() => {
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let busy=false;
  document.querySelectorAll('.site-footer a').forEach(link=>link.addEventListener('click',event=>{
    if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    event.preventDefault();if(busy)return;busy=true;
    link.classList.add('footer-line-prep');getComputedStyle(link,'::after').right;
    link.classList.remove('footer-line-prep');link.classList.add('footer-line-in');
    window.setTimeout(()=>{if(link.classList.contains('footer-top')){window.scrollTo({top:0,behavior:reduced?'instant':'smooth'});link.classList.remove('footer-line-in');busy=false;}else{window.location.assign(link.href);}},reduced?0:440);
  }));
  window.addEventListener('pageshow',()=>{busy=false;document.querySelectorAll('.footer-line-in,.footer-line-prep').forEach(a=>a.classList.remove('footer-line-in','footer-line-prep'))});
})();