/* =====================================================================
   Sanskrit Unveiled — which layout to show: mobile, tablet or desktop.
   Loaded in <head>, so the page never paints in the wrong layout first.

   Automatic by default: the layout follows the size of the screen or window.
   The switch at the top right overrides that, and the choice is saved as
   'samskritam-view'. Choosing the layout the device would get anyway clears the
   override, so rotating a tablet or resizing a window works again.

   The result is <html data-view="…">. views.css holds the mobile and tablet
   layouts; the desktop layout is styles.css.
   ===================================================================== */
(function(){
  "use strict";
  var KEY = 'samskritam-view', WIDTH = { mobile: 0, tablet: 820, desktop: 1280 };
  var root = document.documentElement, meta = document.querySelector('meta[name="viewport"]');
  var auto = meta.content, memory = null;

  function saved(){
    var v = memory; try{ v = localStorage.getItem(KEY); }catch(e){}
    return WIDTH.hasOwnProperty(v) ? v : null;
  }
  function natural(){
    var w = window.innerWidth;
    if(window.matchMedia('(pointer: coarse)').matches){
      var a = screen.width, b = screen.height;
      if(Math.min(a, b) <= 640) return 'mobile';   /* a phone, whichever way it is held */
      if(meta.content !== auto) w = window.matchMedia('(orientation: landscape)').matches ? Math.max(a, b) : Math.min(a, b);
    }
    return w <= 640 ? 'mobile' : w <= 1024 ? 'tablet' : 'desktop';
  }
  function apply(){
    var nat = natural(), v = saved() || nat;
    /* A wider layout than the device has: lay the page out at that width and let the browser scale it to fit. */
    var vp = WIDTH[v] > WIDTH[nat] ? 'width=' + WIDTH[v] : auto;
    if(meta.content !== vp) meta.content = vp;
    if(root.getAttribute('data-view') === v) return;
    root.setAttribute('data-view', v);
    document.dispatchEvent(new CustomEvent('samskritam:view'));
  }
  function set(v){
    memory = v === natural() ? null : v;
    try{ if(memory) localStorage.setItem(KEY, memory); else localStorage.removeItem(KEY); }catch(e){}
    apply();
  }
  window.SAMSKRITAM_VIEW = { set: set };
  window.addEventListener('resize', apply);
  window.addEventListener('pageshow', function(e){ if(e.persisted) apply(); });   /* Back button after switching */
  apply();
})();
