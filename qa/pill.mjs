import { chromium } from 'playwright';
const b=await chromium.launch();
for (const w of [320,375,390]) {
  const ctx=await b.newContext({viewport:{width:w,height:844}});
  const p=await ctx.newPage();
  await p.addInitScript((s)=>{try{localStorage.setItem('ppl_ab_recomp_state_v8',JSON.stringify(s));}catch(e){}}, {onboardingSeen:true, appearance:'unified'});
  await p.goto('http://127.0.0.1:8811/index.html',{waitUntil:'load'});
  await p.waitForTimeout(2100);
  await p.evaluate(()=>{const s=document.getElementById('welcome-splash'); if(s)s.remove();});
  await p.click('#train-start-btn'); await p.waitForTimeout(700);
  await p.evaluate(()=>{const x=document.querySelector('[data-action="toggle-set"]'); if(x)x.click();});
  await p.waitForTimeout(800);
  await p.screenshot({path:`/workspace/shots/unified-rest-${w}.png`,animations:'disabled'});
  console.log(w, JSON.stringify(await p.evaluate(()=>{
    const d=document.getElementById('rest-dock'); const dr=d.getBoundingClientRect();
    const bar=document.getElementById('bottom-bar').getBoundingClientRect();
    const lbl=d.querySelector('.rest-next-line');
    return {restH:Math.round(dr.height),gap:Math.round(bar.top-dr.bottom),clipped: lbl.scrollWidth>lbl.clientWidth+1||lbl.scrollHeight>lbl.clientHeight+1, text:lbl.textContent,
      toast: !!document.querySelector('.toast, [class*="toast"]') };
  })));
  await ctx.close();
}
await b.close();
