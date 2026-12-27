const { evidencePath } = require('./support/evidence_paths');
const {openOperation}=require('./support/calculated_channels_layer1');
const {test,expect}=require('./support/test');
const {setup,open,ready,select,leave,byName,frame,session}=require('./support/calculated_channels_context');
const {recordingFixture}=require('./support/calculated_channels_navigator');
const fs=require('node:fs'),path=require('node:path');


async function visibility(page){return page.evaluate(()=>{
 const s=wwCcDraftWorkspace.session,expected=s.operationId==='line_to_line_voltage'?'wwCcContextEditor':'wwCcOperandEditor';
 const heading=document.getElementById('wwCcEditorConfigurationHeading'),h=heading.getBoundingClientRect(),card=getComputedStyle(heading.parentElement);
 const presenters=['wwCcOperandFoundation','wwCcOperandEditor','wwCcContextEditor'].map(id=>{
  const e=document.getElementById(id),r=e.getBoundingClientRect(),css=getComputedStyle(e);
  const candidates=[...e.querySelectorAll('button,input,select,textarea,a[href],[tabindex]')].filter(n=>n.tabIndex>=0&&!n.disabled);
  const focusable=candidates.filter(n=>n.getClientRects().length&&getComputedStyle(n).visibility!=='hidden').length;
  const before=document.activeElement;let focusAccepted=false;
  if(id!==expected){for(const n of candidates){n.focus({preventScroll:true});if(document.activeElement===n)focusAccepted=true;}if(document.activeElement!==before)before?.focus({preventScroll:true});}
  return{id,hidden:e.hidden,display:css.display,rect:r.toJSON(),clientRects:e.getClientRects().length,focusable,focusAccepted,
   title:e.querySelector('h3')?.textContent||'',powerClass:e.classList.contains('ww-cc-power-editor')};
 });
 const active=presenters.find(p=>p.id===expected),e=document.getElementById(expected),css=getComputedStyle(e);
 return{operation:s.operationId,sessionId:s.sessionId,expected,expectedLabel:WW_CC_OPERATIONS[s.operationId].label,presenters,
  expectedTop:h.bottom+(parseFloat(getComputedStyle(heading).marginBottom)||0)+(parseFloat(card.rowGap)||0)+(parseFloat(css.marginTop)||0),
  actualTop:active.rect.top,titleTop:e.querySelector('h3').getBoundingClientRect().top};
});}
async function check(page){const v=await visibility(page);
 for(const p of v.presenters){if(p.id!==v.expected){expect(p.display,p.id).toBe('none');expect(p.rect.width,p.id).toBe(0);expect(p.rect.height,p.id).toBe(0);expect(p.clientRects,p.id).toBe(0);expect(p.focusable,p.id).toBe(0);expect(p.focusAccepted,p.id).toBe(false);}
  else{expect(p.display).not.toBe('none');expect(p.rect.height).toBeGreaterThan(0);expect(p.title).toBe(v.expectedLabel);}}
 expect(Math.abs(v.actualTop-v.expectedTop)).toBeLessThan(1);expect(Math.abs(v.titleTop-v.actualTop)).toBeLessThan(1);
 if(v.expected==='wwCcContextEditor')expect(v.presenters.find(p=>p.id==='wwCcOperandEditor').powerClass).toBe(false);
 return v;
}
async function openOther(page,id){await openOperation(page, id);await frame(page);}
async function populate(page,id,d){
 const arity=await page.evaluate(id=>WW_CC_OPERATIONS[id].arity,id);
 if(arity==='context'){await ready(page);await select(page,byName(d,'KPDN1'));return;}
 if(arity==='power'||arity==='three_phase_power'){
  const dto=await page.evaluate(async()=>{const r=await fetch(apiBaseUrl()+'/api/v1/workspaces/'+currentWorkspaceId()+'/vi-pairs');if(!r.ok)throw new Error(await r.text());return r.json();});
  await page.locator('#wwCcPowerChoose').click();
  const value=arity==='power'?dto.automatic_pairs[0]?.pair_id:dto.three_phase_complete_sets[0]?.set_id;
  expect(value,'Real fixture must offer the requested automatic pair/set').toBeTruthy();
  await page.locator('#wwCcPowerPair').selectOption(value);await frame(page);
  expect((await session(page)).occurrences).toHaveLength(arity==='power'?2:6);return;
 }
 await expect(page.locator('#wwCcAvailableList')).toHaveAttribute('aria-busy','false');
 const choice=id==='rocof'?page.locator('#wwCcAvailableList [data-channel-key]').filter({has:page.locator('.ww-rd-recording-item-name',{hasText:'FREQ'})}).first():page.locator('#wwCcAvailableList [data-channel-key]').first();
 await choice.click();await frame(page);
 await page.locator('#wwCcOperandAssign').click();await frame(page);expect((await session(page)).occurrences).toHaveLength(1);
}
async function exit(page,populated,index){
 const before=await session(page);await page.locator(index%2?'#wwCcEditorBack':'#wwCcEditorCancel').click();
 if(populated){await expect(page.locator('#wwCcDraftDiscardOverlay')).toBeVisible();await page.locator('#wwCcDraftKeep').click();expect(await session(page)).toEqual(before);await check(page);
  await page.locator(index%2?'#wwCcEditorCancel':'#wwCcEditorBack').click();await page.locator('#wwCcDraftDiscard').click();}
 else await expect(page.locator('#wwCcDraftDiscardOverlay')).toBeHidden();
 expect(await session(page)).toBeNull();
 expect(await page.locator('#wwCcOperandEditor').evaluate(e=>e.classList.contains('ww-cc-power-editor'))).toBe(false);
 return before;
}
for(const theme of ['light','dark'])for(const filled of [false,true])test(`presenter transitions ${theme} ${filled?'populated Keep/Discard':'empty'}: all 14 identities, both directions, real zero-footprint geometry`,async({page})=>{
 test.setTimeout(240000);await page.setViewportSize({width:1440,height:1000});await page.addInitScript(t=>localStorage.setItem('powerwave.theme',t),theme);
 const d=await setup(page);const ids=await page.evaluate(()=>Object.keys(WW_CC_OPERATIONS));expect(ids).toHaveLength(14);
 if(filled){
  // Supplement the actual L-L/power recording with an imported frequency
  // channel for ROCOF; no quantity projection or assignment bypass.
  const f=recordingFixture();await page.locator('#mainNavRecordingDetailsBtn').click();await page.locator('#wwRdUploadBtn').click();
  for(const [i,ext,buffer] of [[0,'cfg',f.cfg],[1,'dat',f.dat]])await page.locator('#uploadModalFile_'+i).setInputFiles({name:'presenter-frequency.'+ext,mimeType:'application/octet-stream',buffer});
  await page.locator('#uploadModalSubmitBtn').click();await expect(page.locator('#uploadModalOverlay')).toBeHidden();await page.locator('#mainNavCalculatedChannelsBtn').click();
 }
 // Wrap back to Active Power explicitly, exercising L-L -> Active Power as
 // well as the first Active Power -> L-L transition that exposed the defect.
 const others=['active_power','three_phase_active_power',...ids.filter(id=>!['line_to_line_voltage','active_power','three_phase_active_power'].includes(id)),'active_power'];
 const measurements=[],visited=new Set();let retired=null,index=0;
 for(const id of others){
  for(const next of [id,'line_to_line_voltage']){
   if(next==='line_to_line_voltage'){await open(page);await ready(page);}else await openOther(page,next);
   const fresh=await session(page);expect(fresh.operationId).toBe(next);expect(fresh.occurrences).toEqual([]);expect(fresh.editVersion).toBe(0);
   if(next==='line_to_line_voltage'){expect(fresh.context.applied).toBeNull();expect(fresh.context.engineeringContextId).toBeNull();}
   else if('pairing' in fresh)expect(fresh.pairing).toBeNull();
   if(retired){expect(fresh.sessionId).not.toBe(retired.sessionId);expect(await page.evaluate(id=>wwCcDraftWorkspace.commands.assignSelected(id),retired.sessionId)).toBe(false);}
   measurements.push(await check(page));visited.add(next);
   if(filled){await populate(page,next,d);measurements.push(await check(page));}
   // Include the accepted stacked card/scroll policy after a real power -> L-L transition.
   if(next==='line_to_line_voltage'&&index<4){await page.setViewportSize({width:640,height:800});await frame(page);measurements.push(await check(page));await page.setViewportSize({width:1440,height:1000});await frame(page);}
   retired=await exit(page,filled,index++);
  }
 }
 expect([...visited].sort()).toEqual(ids.sort());
 fs.writeFileSync(evidencePath(`transitions-${theme}-${filled?'populated':'empty'}.json`),JSON.stringify({ids,measurements},null,2));
});
