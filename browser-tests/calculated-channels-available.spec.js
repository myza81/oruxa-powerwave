const { evidencePath } = require('./support/evidence_paths');
const { installRecordingDetailsStyleProbe } = require('./support/recording_details_style_probe');
const { setTimeReference } = require('./support/timestamp_modal');
const { expandAllRecordings } = require('./support/rd_list');
const {test,expect}=require('./support/test');
const {populateAvailable,openAvailable,protectedState}=require('./support/calculated_channels_available');
const {clockFixture}=require('./support/ben5k_clock');
const {expectTrueSubscripts}=require('./support/electrical_notation_helpers');
const fs=require('node:fs'),path=require('node:path');

const rows=page=>page.locator('#wwCcAvailableList [data-channel-key]');
async function settled(page){await expect(page.locator('#wwCcAvailableList')).toHaveAttribute('aria-busy','false');}
async function keyRow(page,key){return page.locator('#wwCcAvailableList [data-channel-key]').evaluateAll((nodes,key)=>nodes.find(n=>n.dataset.channelKey===key)?.getAttribute('aria-label'),key);}
function sourceKey(id,name){return 'raw:analog:'+id+'::'+name;}
async function clickKey(page,key){await page.locator('#wwCcAvailableList [data-channel-key]').evaluateAll((nodes,key)=>nodes.find(n=>n.dataset.channelKey===key).click(),key);}
async function browserState(page){return page.evaluate(()=>({selected:wwCcAvailableNavigator.selectedKey,search:document.getElementById('wwCcAvailableSearch').value,origin:document.getElementById('wwCcAvailableOrigin').value,quantity:document.getElementById('wwCcAvailableQuantity').value,sort:document.getElementById('wwCcAvailableSort').value,expansion:[...document.querySelectorAll('#wwCcAvailableList [data-group-key]')].map(e=>[e.dataset.groupKey,e.getAttribute('aria-expanded')])}));}

test('catalogue hierarchy, immutable identities, aliases, search/filter/sort and independent selection',async({page})=>{
 test.setTimeout(150000);const d=await populateAvailable(page);await openAvailable(page);
 await expect(rows(page)).toHaveCount(37);await expect(page.locator('#wwCcAvailableCount')).toHaveText('37 / 37');
 expect(await page.evaluate(()=>ww.displayed.size)).toBe(0);
 async function assertNameOrder(descending){
  const groups=await page.locator('#wwCcAvailableList [role=group]').evaluateAll(nodes=>nodes.map(n=>[...n.children].filter(c=>c.dataset.channelKey).map(c=>({name:c.querySelector('.ww-rd-recording-item-name').textContent,key:c.dataset.channelKey}))));
  const compare=new Intl.Collator(undefined,{sensitivity:'base',numeric:true});
  for(const entries of groups)expect(entries).toEqual([...entries].sort((a,b)=>(descending?-1:1)*compare.compare(a.name,b.name)||a.key.localeCompare(b.key)));
 }
 await assertNameOrder(false);
 const headings=await page.locator('#wwCcAvailableList > [data-group-key] > .ww-rd-group-item .ww-rd-group-name').allTextContents();
 expect(headings).toEqual(['2026-03-07','2026-03-06','Unknown Event Date','Multiple Sources','Unresolved Sources']);
 const date=page.locator('#wwCcAvailableList > [data-group-key]').filter({has:page.locator(':scope > .ww-rd-group-item .ww-rd-group-name',{hasText:'2026-03-06'})});
 expect(await date.locator(':scope > [role=group] > [data-group-key] > .ww-rd-group-item .ww-rd-group-name').allTextContents()).toEqual(['ALPHA','BETA']);
 expect(await keyRow(page,sourceKey(d.a,'VA'))).toContain('midnight-one.cfg');expect(await keyRow(page,sourceKey(d.b,'VA'))).toContain('midnight-two.cfg');
 expect(await keyRow(page,'calculated:'+d.chain.id)).toContain('midnight-one.cfg');expect(await keyRow(page,'calculated:'+d.mixed.id)).toContain('Multiple Sources');
 const baseline=await protectedState(page);await page.evaluate(()=>window.availableDraft=wwCcDraftWorkspace.session);
 const requests=[];const listener=r=>{if(r.url().includes('/api/'))requests.push(r.url());};page.on('request',listener);
 await clickKey(page,sourceKey(d.a,'VA'));expect(await page.evaluate(()=>wwCcAvailableNavigator.selectedKey)).toBe(sourceKey(d.a,'VA'));
 await page.locator('#wwCcAvailableOrigin').selectOption('calculated');await settled(page);await expect(rows(page)).toHaveCount(12);
 expect(await page.evaluate(()=>wwCcAvailableNavigator.selectedKey)).toBe(sourceKey(d.a,'VA'));
 await page.locator('#wwCcAvailableSearch').fill('chained voltage calculated ALPHA');await settled(page);await expect(rows(page)).toHaveCount(1);
 await page.locator('#wwCcAvailableSearch').fill('MULTIPLE addition');await settled(page);await expect(rows(page)).toHaveCount(1);
 await page.locator('#wwCcAvailableSearch').fill('');await page.locator('#wwCcAvailableOrigin').selectOption('all');await page.locator('#wwCcAvailableQuantity').selectOption('Frequency');await settled(page);await expect(rows(page)).toHaveCount(5);
 await page.locator('#wwCcAvailableQuantity').selectOption('');await page.locator('#wwCcAvailableSort').selectOption('desc');await settled(page);
 await assertNameOrder(true);await expect(page.locator('#wwCcAvailableList .ww-rd-group-name',{hasText:'Unknown Substation'})).toHaveCount(1);
 await page.locator('#wwCcAvailableCollapse').click();await settled(page);expect(await page.locator('#wwCcAvailableList > [aria-expanded=false]').count()).toBe(5);
 const collapsed=await browserState(page);await page.locator('#wwCcAvailableSearch').fill('alpha va');await settled(page);
 expect(await page.locator('#wwCcAvailableList > [aria-expanded=true]').count()).toBeGreaterThan(0);
 await page.locator('#wwCcAvailableSearch').fill('');await settled(page);expect((await browserState(page)).expansion).toEqual(collapsed.expansion);
 await page.locator('#wwCcAvailableExpand').click();await settled(page);
 await page.evaluate(id=>wwSetChannelDisplayName(id,'VA','Feeder alias'),d.a);await settled(page);await page.locator('#wwCcAvailableSearch').fill('Feeder alias');await settled(page);await expect(rows(page)).toHaveCount(1);
 expect(await page.evaluate(()=>wwCcAvailableNavigator.selectedKey)).toBe(sourceKey(d.a,'VA'));expect(await page.evaluate(()=>wwCcDraftWorkspace.session===availableDraft)).toBe(true);
 expect(await protectedState(page)).toEqual(baseline);expect(requests).toEqual([]);page.off('request',listener);
 // Identical filenames and trigger labels still need distinct recording disambiguators.
 await page.evaluate(({a,b})=>{const first=ww.sourceChannelsData.get(a).source,second=ww.sourceChannelsData.get(b).source;second.original_filenames=[...first.original_filenames];second.trigger_time_utc=first.trigger_time_utc;wwSignalCataloguePublish({type:'updated',origin:'raw',keys:wwSignalCatalogueRawKeysForSource(b)});},{a:d.a,b:d.b});
 await page.locator('#wwCcAvailableSearch').fill('');await settled(page);
 expect(await keyRow(page,sourceKey(d.a,'VA'))).toContain('Recording 1');expect(await keyRow(page,sourceKey(d.b,'VA'))).toContain('Recording 2');
 expect(await page.evaluate(()=>wwCcAvailableNavigator.selectedKey)).toBe(sourceKey(d.a,'VA'));
 await page.locator('#wwCcAvailableSearch').fill('');await settled(page);await page.evaluate(id=>wwCalculatedChannelsRemove(id),d.chain.id);await settled(page);
 expect(await page.evaluate(()=>wwCcAvailableNavigator.selectedKey)).toBe(sourceKey(d.a,'VA'));
 await clickKey(page,'calculated:'+d.reverse.id);await page.evaluate(id=>wwCalculatedChannelsRemove(id),d.reverse.id);await settled(page);expect(await page.evaluate(()=>wwCcAvailableNavigator.selectedKey)).toBe(null);
});

test('browsing retention, keyboard tree, catalogue-only known states and genuine reset',async({page})=>{
 test.setTimeout(150000);const d=await populateAvailable(page);await openAvailable(page);
 const top=page.locator('#wwCcAvailableList > [role=treeitem]').first();await top.focus();await top.press('ArrowLeft');await settled(page);await expect(top).toHaveAttribute('aria-expanded','false');await top.press('ArrowRight');await settled(page);await top.press('ArrowDown');
 expect(await page.evaluate(()=>document.activeElement.getAttribute('aria-level'))).toBe('2');await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');expect(await page.evaluate(()=>wwCcAvailableNavigator.selectedKey)).not.toBe(null);
 await page.keyboard.press('End');expect(await page.evaluate(()=>document.activeElement.dataset.channelKey)).toBeTruthy();await page.keyboard.press('Home');expect(await page.evaluate(()=>document.activeElement.getAttribute('aria-level'))).toBe('1');
 // Known DTO states are presentation contract fixtures; no calculation eligibility verdict is manufactured.
 await page.evaluate(id=>{const c=ww.calculatedChannels.get(id);wwCalculatedChannelsUpsert([{...c,frequency_staleness:{state:'stale',causes:[]},timing_status:'incompatible'}]);},d.rms.id);await settled(page);
 expect(await keyRow(page,'calculated:'+d.rms.id)).toContain('Frequency-stale historical');expect(await keyRow(page,'calculated:'+d.rms.id)).toContain('Timing-incompatible');
 await clickKey(page,'calculated:'+d.rms.id);await page.locator('#wwCcAvailableOrigin').selectOption('calculated');await page.locator('#wwCcAvailableSort').selectOption('desc');await page.locator('#wwCcAvailableSearch').fill('voltage');await settled(page);const before=await browserState(page);
 await page.locator('#wwCcEditorCancel').click();await openAvailable(page,'absolute_value');expect(await browserState(page)).toEqual(before);
 await page.evaluate(()=>PowerwaveTheme.setTheme('dark'));expect(await browserState(page)).toEqual(before);
 await page.locator('#mainNavRecordingDetailsBtn').click();await page.locator('#mainNavCalculatedChannelsBtn').click();await openAvailable(page);expect(await browserState(page)).toEqual(before);
 await page.evaluate(()=>startNewWorkspace());await page.locator('#newWorkspaceConfirmStartBtn').click();await expect(page.locator('#newWorkspaceConfirmOverlay')).toBeHidden();await page.locator('#mainNavCalculatedChannelsBtn').click();await openAvailable(page);await expect(page.locator('#wwCcAvailableCount')).toHaveText('0 / 0');
 expect(await browserState(page)).toMatchObject({selected:null,search:'',origin:'all',quantity:'',sort:'asc'});
});

for(const timezoneId of ['UTC','America/New_York'])test.describe(timezoneId,()=>{
 test.use({timezoneId});
 test('effective trigger date follows existing session interpretation, not browser timezone or start date',async({page})=>{
  test.setTimeout(120000);await page.goto('/index.html?ccEditor=foundation');await page.locator('#wwRdUploadBtn').click();await page.locator('#uploadModalFormatSelect').selectOption('ben');
  await page.locator('#uploadModalFile_0').setInputFiles({name:'clock.ben',mimeType:'application/octet-stream',buffer:clockFixture()});await page.locator('#uploadModalSubmitBtn').click();await expect(page.locator('#uploadModalOverlay')).toBeHidden();
  const id=await page.evaluate(()=>[...ww.sourceChannelsData.keys()][0]);await page.locator('#mainNavCalculatedChannelsBtn').click();await openAvailable(page);
  await expect(page.locator('#wwCcAvailableList > [role=treeitem]').first()).toHaveAttribute('aria-label',/2026-10-16/);
  const inventory=await page.evaluate(()=>wwSignalCatalogueList(s=>s.signalType==='analog').map(s=>s.key));await expect(rows(page)).toHaveCount(inventory.length);
  expect(await page.evaluate(()=>[...ww.sourceChannelsData.values()].some(s=>s.digital_channels.length>0))).toBe(true);
  await clickKey(page,inventory[0]);
  async function interpret(value,date){
   await page.locator('#mainNavRecordingDetailsBtn').click();await expandAllRecordings(page);await page.locator(`#wwRdRecordingList [data-source-id="${id}"]`).click();await setTimeReference(page,id,value);
   await page.locator('#mainNavCalculatedChannelsBtn').click();await openAvailable(page);
   await expect(page.locator('#wwCcAvailableList > [role=treeitem]').first()).toHaveAttribute('aria-label',new RegExp(date));
   expect(await page.evaluate(()=>wwCcAvailableNavigator.selectedKey)).toBe(inventory[0]);
  }
  await interpret('0','2026-10-17');await interpret('480','2026-10-16');await interpret('raw','2026-10-16');
 });
});

test('empty, scheduled loading and unavailable inventory have honest non-engineering states',async({page})=>{
 await page.goto('/index.html?ccEditor=foundation');await page.locator('#mainNavCalculatedChannelsBtn').click();await openAvailable(page);
 await expect(page.locator('#wwCcAvailableStatus')).toContainText('No analog channels');
 const busy=await page.evaluate(()=>{ww.workspaceRecordings=[{source_id:'missing-inventory'}];wwSignalCataloguePublish({type:'updated',origin:'raw',keys:[]});return document.getElementById('wwCcAvailableList').getAttribute('aria-busy');});expect(busy).toBe('true');
 await settled(page);await expect(page.locator('#wwCcAvailableStatus')).toContainText('Channel inventory unavailable');await expect(rows(page)).toHaveCount(0);
});

test('small/large metadata projection, keyed rows and bounded resources; browsing and resizing do no engineering work',async({page})=>{
 test.setTimeout(180000);
 await page.addInitScript(()=>{
  window.availableResources={listeners:0,mutationObservers:0,resizeObservers:0};
  const owned=()=>/calculated-channels-editor-navigator\.js/.test(new Error().stack.split('\n')[3]||'');
  const add=EventTarget.prototype.addEventListener;EventTarget.prototype.addEventListener=function(...args){if(owned())availableResources.listeners++;return add.apply(this,args);};
  for(const [name,key] of [['MutationObserver','mutationObservers'],['ResizeObserver','resizeObservers']]){const Native=window[name];window[name]=class extends Native{constructor(callback){super(callback);if(owned())availableResources[key]++;}};}
 });
 const d=await populateAvailable(page);await openAvailable(page);
 const initial=await page.evaluate(()=>({resources:availableResources,subscribers:wwSignalCatalogue.listeners.size,project:performance.getEntriesByName('ww-cc-editor-catalogue:project').at(-1).duration,render:performance.getEntriesByName('ww-cc-editor-catalogue:render').at(-1).duration}));
 expect(initial.resources).toEqual({listeners:8,mutationObservers:1,resizeObservers:0});
 await page.evaluate(()=>{
  window.availableProbe={scans:0,original:wwSignalCatalogueList,times:[],first:document.querySelector('#wwCcAvailableList [data-channel-key]')};
  wwSignalCatalogueList=(...args)=>{if(/calculated-channels-editor-navigator\.js/.test(new Error().stack))availableProbe.scans++;return availableProbe.original(...args);};
  availableProbe.observer=new PerformanceObserver(items=>availableProbe.times.push(...items.getEntries().filter(e=>e.name.startsWith('ww-cc-editor-catalogue:')).map(e=>({name:e.name,ms:e.duration}))));availableProbe.observer.observe({entryTypes:['measure']});
 });
 const requests=[];page.on('request',r=>{if(r.url().includes('/api/'))requests.push(r.url());});
 await page.evaluate(({id,calc})=>{
  // Scale benchmark: metadata-only DTOs, no backend arrays/results or saved registration.
  const data=ww.sourceChannelsData.get(id),base=data.analog_channels[0];
  data.analog_channels.push(...Array.from({length:2500},(_,i)=>({...base,name:'Catalogue Load '+String(i).padStart(4,'0')})));
  const definition=ww.calculatedChannels.get(calc);
  wwCalculatedChannelsUpsert(Array.from({length:500},(_,i)=>({...definition,id:'available-chain-'+i,name:'Presentation Chain '+i,inputs:i?[{kind:'calculated',calculated_channel_id:'available-chain-'+(i-1)}]:definition.inputs})));
  wwSignalCataloguePublish({type:'added',origin:'raw',keys:wwSignalCatalogueRawKeysForSource(id)});
 },{id:d.a,calc:d.reverse.id});
 await settled(page);await expect(page.locator('#wwCcAvailableCount')).toHaveText('3037 / 3037');
 expect(await page.evaluate(()=>availableProbe.scans)).toBe(1);expect(await page.evaluate(()=>availableProbe.first===document.querySelector('#wwCcAvailableList [data-channel-key]'))).toBe(true);
 const large=await page.evaluate(()=>({project:performance.getEntriesByName('ww-cc-editor-catalogue:project').at(-1).duration,render:performance.getEntriesByName('ww-cc-editor-catalogue:render').at(-1).duration}));
 const protectedBefore=await protectedState(page);await page.evaluate(()=>{availableProbe.draft=wwCcDraftWorkspace.session;availableProbe.scans=0;});
 const searches=[];
 for(const query of ['Catalogue Load 024','Presentation Chain 49','ALPHA Voltage original','midnight-two VA','does-not-match','']){
  const start=performance.now();await page.locator('#wwCcAvailableSearch').fill(query);await settled(page);searches.push({query,interactionMs:performance.now()-start,count:await page.locator('#wwCcAvailableCount').textContent()});
 }
 await page.locator('#wwCcAvailableOrigin').selectOption('raw');await page.locator('#wwCcAvailableOrigin').selectOption('all');await page.locator('#wwCcAvailableSort').selectOption('desc');await settled(page);
 for(let i=0;i<4;i++){await page.locator('#wwCcEditorChannelsResize').press(i%2?'Home':'End');await page.locator('#wwCcEditorWaveformResize').press(i%2?'Home':'End');}
 await page.evaluate(()=>PowerwaveTheme.setTheme('dark'));await settled(page);
 expect(await page.evaluate(()=>availableProbe.scans)).toBe(0);expect(await protectedState(page)).toEqual(protectedBefore);expect(await page.evaluate(()=>wwCcDraftWorkspace.session===availableProbe.draft)).toBe(true);expect(requests).toEqual([]);
 const before=await browserState(page);
 for(let i=0;i<12;i++){await page.locator('#wwCcEditorCancel').click();await openAvailable(page,i%2?'rms':'absolute_value');expect(await browserState(page)).toEqual(before);expect(await page.evaluate(()=>({resources:availableResources,subscribers:wwSignalCatalogue.listeners.size}))).toEqual({resources:initial.resources,subscribers:initial.subscribers});}
 await page.addScriptTag({url:'/calculated-channels-editor-navigator.js'});expect(await page.evaluate(()=>availableResources)).toEqual(initial.resources);expect(await page.evaluate(()=>availableProbe.scans)).toBe(0);expect(requests).toEqual([]);
 const result=await page.evaluate(()=>{availableProbe.observer.disconnect();wwSignalCatalogueList=availableProbe.original;return {times:availableProbe.times,retained:performance.getEntriesByType('measure').filter(e=>e.name.startsWith('ww-cc-editor-catalogue:')).length,resources:availableResources,rows:document.querySelectorAll('#wwCcAvailableList [data-channel-key]').length};});expect(result.retained).toBe(2);
 fs.writeFileSync(evidencePath('performance.json'),JSON.stringify({small:{channels:37,...initial},large:{channels:3037,...large},searches,result,requests,reopenCycles:12,note:'Finite local metadata-only UI measurements; not waveform/calculation performance or a universal latency/leak guarantee.'},null,2)+'\n');
});

for(const theme of ['light','dark'])for(const size of [{width:1440,height:1000},{width:1280,height:800}])test(`visual ${theme} ${size.width}: shared computed styles, hierarchy and widened/fallback layouts`,async({page})=>{
 test.setTimeout(150000);await page.setViewportSize(size);await page.addInitScript(t=>localStorage.setItem('powerwave.theme',t),theme);const d=await populateAvailable(page);
 await page.locator('#mainNavRecordingDetailsBtn').click();await expandAllRecordings(page);await page.locator(`#wwRdRecordingList [data-source-id="${d.a}"]`).click();await page.mouse.move(1,1);await page.screenshot({path:evidencePath(`recording-details-${theme}-${size.width}.png`)});
 await page.locator('#mainNavCalculatedChannelsBtn').click();await openAvailable(page);
 await installRecordingDetailsStyleProbe(page);
 const styles=await page.evaluate(()=>{const read=id=>{const s=getComputedStyle(document.getElementById(id));return Object.fromEntries(['fontFamily','fontSize','fontWeight','lineHeight','padding','borderRadius','borderTopWidth','backgroundColor','color'].map(k=>[k,s[k]]));};const row=e=>{const css=getComputedStyle(e);return Object.fromEntries(['fontFamily','fontSize','fontWeight','lineHeight','padding','borderTopWidth'].map(k=>[k,css[k]]));};return {search:read('wwCcAvailableSearch'),rdSearch:read('wwRdSearch'),sort:read('wwCcAvailableSort'),rdSort:read('wwCcNavigatorSort'),row:row(document.querySelector('#wwCcAvailableList [data-channel-key]')),rdRow:row(document.querySelector('#ic03RdRowProbe')),name:row(document.querySelector('#wwCcAvailableList .ww-rd-recording-item-name')),rdName:row(document.querySelector('#wwRdRecordingList .ww-rd-recording-item-name')),meta:row(document.querySelector('#wwCcAvailableList .ww-rd-recording-item-meta')),rdMeta:row(document.querySelector('#wwRdRecordingList .ww-rd-recording-item-meta')),zoom:visualViewport.scale};});
 expect(styles.zoom).toBe(1);expect(styles.search).toEqual(styles.rdSearch);expect(styles.sort).toEqual(styles.rdSort);
 expect(styles.row).toEqual(styles.rdRow);expect(styles.name).toEqual(styles.rdName);expect(styles.meta).toEqual(styles.rdMeta);
 const heading=page.locator('#wwCcAvailableList .ww-rd-group-item').first();await page.mouse.move(1,1);const normal=await heading.evaluate(e=>getComputedStyle(e).backgroundColor);await heading.hover();expect(await heading.evaluate(e=>getComputedStyle(e).backgroundColor)).not.toBe(normal);
 const capture=async(state)=>{await settled(page);await page.mouse.move(1,1);await page.screenshot({path:evidencePath(`${state}-${theme}-${size.width}.png`)});};
 await capture('hierarchy');await page.locator('#wwCcEditorChannelsResize').press('End');await capture('widened');
 await page.locator('#wwCcAvailableSearch').fill('calculated line_to_line_voltage');await capture('electrical-search');await expectTrueSubscripts(page.locator('#wwCcAvailableList .ww-electrical-symbol'));
 await page.locator('#wwCcAvailableSearch').fill('');await page.locator('#wwCcAvailableOrigin').selectOption('raw');await page.locator('#wwCcAvailableQuantity').selectOption('Voltage');await capture('filtered');
 await page.locator('#wwCcAvailableOrigin').selectOption('all');await page.locator('#wwCcAvailableQuantity').selectOption('');await page.locator('#wwCcAvailableSearch').fill('Multiple');await capture('multiple');await page.locator('#wwCcAvailableSearch').fill('Unresolved');await capture('unresolved');
 await page.locator('#wwCcAvailableSearch').fill('Unknown');await capture('unknown');await page.locator('#wwCcAvailableSearch').fill('');await page.locator('#wwCcAvailableCollapse').click();await capture('collapsed');
 await page.locator('#wwCcAvailableExpand').click();await page.setViewportSize({width:640,height:800});await capture('stacked');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBe(0);
 fs.writeFileSync(evidencePath(`computed-${theme}-${size.width}.json`),JSON.stringify(styles,null,2)+'\n');
});
