const { evidencePath } = require('./support/evidence_paths');
const {openOperation}=require('./support/calculated_channels_layer1');
const {test,expect}=require('./support/test');
const fs=require('node:fs'),path=require('node:path');

const horizontal=p=>p.locator('#wwCcEditorChannelsResize'),vertical=p=>p.locator('#wwCcEditorWaveformResize');
async function fresh(page,url='/index.html?ccEditor=foundation'){await page.goto(url);await page.locator('#mainNavCalculatedChannelsBtn').click();await page.waitForLoadState('networkidle');}
async function open(page,id='rms'){await openOperation(page, id);await expect(page.locator('#wwCcEditor')).toBeVisible();await expect(page.locator('#wwCcAvailableList')).toHaveAttribute('aria-busy','false');}
async function geometry(page){return page.evaluate(()=>{
 const rect=id=>document.getElementById(id).getBoundingClientRect().toJSON(),h=document.getElementById('wwCcEditorChannelsResize'),v=document.getElementById('wwCcEditorWaveformResize');
 return {grid:rect('wwCcEditorGrid'),left:rect('wwCcEditorChannelsCard'),middle:rect('wwCcEditorConfigurationCard'),right:rect('wwCcEditorInspection'),input:rect('wwCcEditorInputCard'),preview:rect('wwCcEditorPreviewCard'),
  width:+h.getAttribute('aria-valuenow'),widthMax:+h.getAttribute('aria-valuemax'),inputNow:+v.getAttribute('aria-valuenow'),inputMin:+v.getAttribute('aria-valuemin'),inputMax:+v.getAttribute('aria-valuemax'),
  stacked:document.getElementById('wwCcEditorGrid').dataset.stacked,split:document.getElementById('wwCcEditorInspection').dataset.split,
  layer1:[document.getElementById('wwCcNavigatorResize').getAttribute('aria-valuenow')],overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,zoom:visualViewport.scale};
});}
async function drag(page,handle,distance,axis){const b=await handle.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+(axis==='h'?distance:0),y+(axis==='v'?distance:0),{steps:12});await page.mouse.up();}
function separated(g){expect(g.left.right).toBeLessThanOrEqual(g.middle.left);expect(g.middle.right).toBeLessThanOrEqual(g.right.left);expect(g.input.bottom).toBeLessThan(g.preview.top);expect(g.overflow).toBe(0);}

test('both separators safely cancel/release capture, prevent simultaneous drags and stop on navigation',async({page})=>{
 test.setTimeout(90000);await page.setViewportSize({width:1280,height:800});await fresh(page);await open(page);
 for(const axis of ['h','v'])for(const ending of ['pointercancel','lost','Escape','navigation']){
  const handle=axis==='h'?horizontal(page):vertical(page),other=axis==='h'?vertical(page):horizontal(page),b=await handle.boundingBox(),before=+(await handle.getAttribute('aria-valuenow'));
  await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.mouse.move(b.x+b.width/2+(axis==='h'?25:0),b.y+b.height/2+(axis==='v'?15:0),{steps:6});
  if(ending==='pointercancel')await expect.poll(async()=>+(await handle.getAttribute('aria-valuenow'))).toBeGreaterThan(before);
  await expect(handle).toHaveAttribute('data-active','');expect(await handle.evaluate(e=>e.hasPointerCapture(1))).toBe(true);
  await other.dispatchEvent('pointerdown',{button:0,pointerId:2,clientX:0,clientY:0});await expect(other).not.toHaveAttribute('data-active');
  if(ending==='pointercancel')await handle.dispatchEvent('pointercancel',{pointerId:1});else if(ending==='lost')await handle.evaluate(e=>e.releasePointerCapture(1));else if(ending==='Escape')await page.keyboard.press('Escape');else await page.evaluate(()=>document.getElementById('mainNavRecordingDetailsBtn').click());
  await page.mouse.up();await expect(page.locator('#wwCcEditorGrid')).not.toHaveAttribute('data-resizing');expect(await handle.evaluate(e=>e.hasPointerCapture(1))).toBe(false);
  if(ending==='navigation'){expect(await page.evaluate(()=>wwCcDraftWorkspace.session)).toBe(null);await page.locator('#mainNavCalculatedChannelsBtn').click();await open(page);}
 }
});

async function resources(page){await page.addInitScript(()=>{
 window.editorResizeResources={listeners:0,mutationObservers:0,resizeObservers:0,targets:[]};const own=()=>/calculated-channels-editor(?:-layout|-navigator|-operands)?\.js/.test(new Error().stack.split('\n')[3]||'');
 const add=EventTarget.prototype.addEventListener;EventTarget.prototype.addEventListener=function(...args){if(own())editorResizeResources.listeners++;return add.apply(this,args);};
 for(const [name,key] of [['MutationObserver','mutationObservers'],['ResizeObserver','resizeObservers']]){const Native=window[name];window[name]=class extends Native{constructor(callback){super(callback);this.owned=own();if(this.owned)editorResizeResources[key]++;}observe(target,options){if(this.owned&&name==='ResizeObserver')editorResizeResources.targets.push(target.id);return super.observe(target,options);}};}
});}
// Owner UAT: verify visible container geometry through the near-zero height
// range, rather than treating a changed ARIA value or CSS variable as proof.
for(const theme of ['light','dark'])for(const width of [1440,1280]){
 test(`vertical real geometry ${theme} ${width}: height sweep, hit testing and empty-card independence`,async({page})=>{
  test.setTimeout(150000);
  await page.addInitScript(t=>localStorage.setItem('powerwave.theme',t),theme);
  const measurements=[];
  const settled=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  for(const height of [1000,900,800,768,720,714,713,600]){
   await page.setViewportSize({width,height});await fresh(page);await open(page);await settled();
   const before=await geometry(page),budget=before.right.height-10,maximum=budget-260,range=Math.max(0,maximum-260);
   const wave=vertical(page),requests=[];
   const observe=r=>{if(r.url().includes('/api/'))requests.push(r.url());};page.on('request',observe);
   await page.evaluate(()=>{window.verticalGeometryDraft=wwCcDraftWorkspace.session;});
   const cards=await page.locator('#wwCcEditorInspection').evaluate(e=>({
    charts:e.querySelectorAll('.js-plotly-plot,canvas,svg').length,
    minimum:parseFloat(getComputedStyle(e).getPropertyValue('--ww-cc-editor-wave-min')),
    gap:parseFloat(getComputedStyle(e).rowGap)
   }));
   expect(cards).toEqual({charts:0,minimum:260,gap:10});expect(before.zoom).toBe(1);expect(before.stacked).toBe('false');
   const record={height,budget,maximum,range,before};
   const unchangedColumns=after=>{expect(after.left).toEqual(before.left);expect(after.middle).toEqual(before.middle);expect(after.right).toEqual(before.right);};
   const allocation=(after,input)=>{
    unchangedColumns(after);separated(after);
    expect(after.input.height).toBeCloseTo(input,1);expect(after.preview.height).toBeCloseTo(budget-input,1);
    expect(after.input.height).toBeGreaterThanOrEqual(260);expect(after.preview.height).toBeGreaterThanOrEqual(260);
    expect(after.input.height+after.preview.height+10).toBeCloseTo(before.right.height,2);
    expect(after.preview.top-after.input.bottom).toBe(10);expect(after.preview.bottom).toBe(before.right.bottom);
   };
   if(range>0){
    await expect(wave).toBeVisible();expect(before.split).toBe('true');
    expect(before.input.height).toBeCloseTo(budget/2,1);expect(before.preview.height).toBeCloseTo(budget/2,1);
    const actualDrag=async(delta)=>{
     const b=await wave.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
     expect(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.id,{x,y})).toBe('wwCcEditorWaveformResize');
     await page.mouse.move(x,y);await page.mouse.down();expect(await wave.evaluate(e=>e.hasPointerCapture(1))).toBe(true);
     await page.mouse.move(x,y+delta,{steps:12});await settled();const during=await geometry(page);
     await page.mouse.up();expect(await wave.evaluate(e=>e.hasPointerCapture(1))).toBe(false);
     await settled();const after=await geometry(page);expect(after).toEqual(during);return after;
    };
    const up=await actualDrag(-120);allocation(up,Math.max(260,before.input.height-120));
    expect(up.input.height).toBeLessThan(before.input.height);expect(up.preview.height).toBeGreaterThan(before.preview.height);
    const down=await actualDrag(240);allocation(down,Math.min(maximum,up.input.height+240));
    expect(down.input.height).toBeGreaterThan(up.input.height);expect(down.preview.height).toBeLessThan(up.preview.height);
    await wave.press('Home');await settled();const home=await geometry(page);allocation(home,260);
    await wave.press('ArrowDown');await settled();const keyboardDown=await geometry(page);allocation(keyboardDown,Math.min(270,maximum));
    expect(keyboardDown.input.height).toBeGreaterThan(home.input.height);expect(keyboardDown.preview.height).toBeLessThan(home.preview.height);
    await wave.press('ArrowUp');await settled();const keyboardUp=await geometry(page);allocation(keyboardUp,260);
    await wave.press('End');await settled();const end=await geometry(page);allocation(end,maximum);
    expect(end.preview.height).toBe(260);
    Object.assign(record,{up,down,home,keyboardDown,keyboardUp,end});
   }else{
    await expect(wave).toBeHidden();expect(before.split).toBe('false');expect(before.input.height).toBe(260);expect(before.preview.height).toBe(260);expect(before.overflow).toBe(0);
    const right=page.locator('#wwCcEditorInspection');expect(await right.evaluate(e=>getComputedStyle(e).overflowY)).toBe('auto');
    // At 713px the fractional deficit is only 0.078px: integer DOM scroll
    // metrics round to equal heights, so there is no scrollable pixel yet.
    const scrolling=await right.evaluate(e=>({content:e.scrollHeight,viewport:e.clientHeight}));
    if(scrolling.content>scrolling.viewport){await right.hover();await page.mouse.wheel(0,300);await expect.poll(()=>right.evaluate(e=>e.scrollTop)).toBeGreaterThan(0);}
    const scrolled=await geometry(page);unchangedColumns(scrolled);expect(scrolled.preview.bottom).toBeLessThanOrEqual(before.right.bottom+1);
    record.scrolled=scrolled;
   }
   expect(await page.evaluate(()=>wwCcDraftWorkspace.session===verticalGeometryDraft)).toBe(true);expect(requests).toEqual([]);page.off('request',observe);
   measurements.push(record);
  }

  fs.writeFileSync(evidencePath(`${theme}-${width}.json`),JSON.stringify(measurements,null,2)+'\n');
 });
}
