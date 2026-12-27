const { evidencePath } = require('./support/evidence_paths');
const { test, expect } = require('./support/test');
const { setup, open, ready, select, leave, refresh, byName, frame, session,  output } = require('./support/calculated_channels_context');
const fs = require('node:fs'), path = require('node:path');

test('L-L twelve sessions: bounded fixed resources, one real readiness request per open, local choices and explicit adoption timings', async ({page})=>{
    test.setTimeout(240000);await page.setViewportSize({width:1440,height:1000});
    await page.addInitScript(()=>{
        const callbacks=new Map();window.contextResources={active:0,adds:0,beforeUnload:0,mutation:0,resize:0};
        const owned=()=>{const stack=new Error().stack;return /calculated-channels-editor(?:-[a-z]+)?\.js/.test(stack)&&!/plotly/i.test(stack);}; // Plotly's own listeners are not the editor modules'
        const add=EventTarget.prototype.addEventListener,remove=EventTarget.prototype.removeEventListener;
        EventTarget.prototype.addEventListener=function(type,callback,...args){if(owned()&&!callbacks.has(callback)){callbacks.set(callback,type);contextResources.active++;contextResources.adds++;if(type==='beforeunload')contextResources.beforeUnload++;}return add.call(this,type,callback,...args);};
        EventTarget.prototype.removeEventListener=function(type,callback,...args){if(owned()&&callbacks.has(callback)){callbacks.delete(callback);contextResources.active--;if(type==='beforeunload')contextResources.beforeUnload--;}return remove.call(this,type,callback,...args);};
        for(const [name,key] of [['MutationObserver','mutation'],['ResizeObserver','resize']]){const Native=window[name];window[name]=class extends Native{constructor(callback){super(callback);if(owned())contextResources[key]++;}};}
    });
    const d=await setup(page),requests=[],durations=[],cycles=[],times={context:[],output:[],adoption:[]};
    page.on('request',r=>{if(r.url().includes('/api/')&&!/\/waveform(\?|$)/.test(r.url()))requests.push({url:r.url(),method:r.method()});});
    page.on('requestfinished',r=>{if(r.url().endsWith('/line-to-line-voltage/readiness')){const t=r.timing();durations.push({startTime:t.startTime,responseEndMs:t.responseEnd});}});
    const resource=()=>page.evaluate(()=>({...contextResources,subscribers:wwSignalCatalogue.listeners.size,contextConsumers:wwAnalysisContextConsumers.length}));
    const initial=await resource();
    await page.evaluate(()=>{window.contextScans={count:0,original:wwSignalCatalogueList};wwSignalCatalogueList=(...args)=>{if(/calculated-channels-editor-navigator\.js/.test(new Error().stack))contextScans.count++;return contextScans.original(...args);};});
    const timed=async(kind,action)=>{const before=performance.now();await action();await frame(page);times[kind].push(performance.now()-before);};
    for(let i=0;i<12;i++){
        await open(page);await ready(page);const scans=await page.evaluate(()=>contextScans.count);
        const empty=await resource();expect(empty.active).toBe(initial.active);expect(empty.beforeUnload).toBe(0);
        await timed('context',()=>select(page,byName(d,'KPDN1')));
        await timed('output',()=>page.locator(output).selectOption('AB'));
        await page.locator(output).selectOption('BC');await page.locator(output).selectOption('CA');await page.locator(output).selectOption('all_three');
        expect(await page.evaluate(()=>contextScans.count)).toBe(scans);
        const occupied=await resource();expect(occupied.active).toBe(initial.active+1);expect(occupied.beforeUnload).toBe(1);
        for(const key of ['mutation','resize','subscribers','contextConsumers'])expect(occupied[key]).toBe(initial[key]);
        await leave(page);const closed=await resource();expect(closed).toEqual({...initial,adds:closed.adds});cycles.push({empty,occupied,closed});
    }
    expect(requests).toHaveLength(12);expect(requests.every(r=>r.method==='GET'&&r.url.endsWith('/line-to-line-voltage/readiness'))).toBe(true);
    const actualRequests=[...requests],actualDurations=[...durations];
    // Explicit frontend-only evidence projection for adoption timing. Actual
    // backend request durations above are kept separate from these fulfilled DTOs.
    let dto=structuredClone(d.response);await page.route('**/line-to-line-voltage/readiness',route=>route.fulfill({json:dto}));
    await open(page);await ready(page);await select(page,byName(d,'KPDN1'));
    for(let i=0;i<12;i++){
        dto=structuredClone(dto);dto[0].roles.Va.message='Projected evidence generation '+i;await refresh(page);
        await timed('adoption',()=>page.locator('#wwCcContextAdopt').click());
        expect((await session(page)).context.requiresReview).toBe(false);
    }
    await leave(page);const final=await resource();expect(final).toEqual({...initial,adds:final.adds});
    const summary=Object.fromEntries(Object.entries(times).map(([key,values])=>{const sorted=[...values].sort((a,b)=>a-b);return[key,{samples:values,medianMs:(sorted[5]+sorted[6])/2,p95Ms:sorted[11]}];}));
    fs.writeFileSync(evidencePath('performance.json'),JSON.stringify({initial,cycles,final,summary,actualRequests,actualDurations,
        projectedAdoptionRequests:requests.slice(12),note:'Finite local Chromium click-to-two-frame timings include automation overhead. Actual backend request durations separate from projected lifecycle DTO adoption. Readiness may read native arrays/run form detection; no metadata-only or universal latency claim.'},null,2));
});
