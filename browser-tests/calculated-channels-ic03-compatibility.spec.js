const { enableNfProfile } = require('./support/frontend_feature_profile');
const { evidencePath } = require('./support/evidence_paths');
// IC03-B bounded integration evidence. Imported BEN cases use the real backend.
// The explicit metadata matrix is presentation-only; no engineering verdict is projected.
const { test, expect } = require('./support/test');
const { clockFixture } = require('./support/ben5k_clock');
const { openAvailable, populateAvailable } = require('./support/calculated_channels_available');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path');


const frame = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
const state = page => page.evaluate(() => ({ draft: wwCcDraftWorkspace.session, selected: wwCcAvailableNavigator.selectedKey,
  saved: JSON.stringify([...ww.calculatedChannels]), keys: wwSignalCatalogueList(s => s.signalType === 'analog').map(s => s.key) }));

for (const theme of ['light', 'dark']) for (const stage of ['before', 'after']) test(`IC03 D-01 ${theme} ${stage}: imported raw clock, shared date labels, assignment identity and actual interpretation`, async ({ page }) => {
  await enableNfProfile(page);test.setTimeout(150000); await page.setViewportSize({ width: 1440, height: 1000 });
  await page.addInitScript(t => localStorage.setItem('powerwave.theme', t), theme);
  if (stage === 'before') {
    // Baseline screenshot replay: accepted parent modules over the SAME isolated
    // integrated backend, not a claim of a separate pre-integration runtime.
    // The historical navigator below reads the legacy Table View's source list (`wwTable.availableSources`), which the DEV line retired (LTR-2). Give the replay
    // exactly that read, backed by the workspace recordings the integrated page now keeps; nothing else of the retired object is provided.
    await page.addInitScript(() => { window.wwTable = { get availableSources() { return typeof ww !== 'undefined' && ww.workspaceRecordings || []; } }; });
    for (const file of ['calculated-channels-editor-navigator.js', 'calculated-channels-editor-operands.js', 'calculated-channels-editor-context.js']) {
      const body = execFileSync('git', ['show', '1d57d634e3cdbb0f2a42befba98c55466b3703e6:frontend/' + file], { cwd: path.resolve(__dirname, '..') });
      await page.route('**/' + file, route => route.fulfill({ contentType: 'application/javascript', body }));
    }
  }
  await page.goto('/index.html?ccEditor=foundation');
  expect(await page.evaluate(() => POWERWAVE_CONFIG.featureFlags)).toMatchObject({ nominalFrequencyOverride: true, rmsDisplay: true });
  await page.locator('#wwRdUploadBtn').click(); await page.locator('#uploadModalFormatSelect').selectOption('ben');
  await page.locator('#uploadModalFile_0').setInputFiles({ name: 'clock.ben', mimeType: 'application/octet-stream', buffer: clockFixture() });
  await page.locator('#uploadModalSubmitBtn').click(); await expect(page.locator('#uploadModalOverlay')).toBeHidden();
  const id = await page.evaluate(() => [...ww.sourceChannelsData.keys()][0]);
  const initial = await page.evaluate(id => {
    const s = ww.sourceChannelsData.get(id).source;
    return { source: s, shared: wwHcgTrigger(s), rd: document.querySelector('#wwRdRecordingList .ww-hcg-group--date > summary .ww-hcg-label')?.textContent,
      waveform: document.querySelector('#channelGroups .ww-hcg-group--date > summary .ww-hcg-label')?.textContent };
  }, id);
  expect(initial.source.time_basis).toBe('unknown'); expect(initial.shared.full).toContain('(timezone unverified)');
  expect(initial.rd).toBe('2026-10-16'); expect(initial.waveform).toBe(initial.rd);
  await page.locator('#mainNavCalculatedChannelsBtn').click(); await openAvailable(page, 'addition');
  await expect(page.locator('#wwCcAvailableList > [role=treeitem]').first()).toHaveAttribute('aria-label', new RegExp(stage === 'before' ? 'Unknown Event Date' : '2026-10-16'));
  await page.locator('#wwCcAvailableList [data-channel-key]').first().click(); await frame(page);
  await page.locator('#wwCcOperandAssign').click(); await frame(page);
  const before = await state(page); expect(before.draft.occurrences).toHaveLength(1);
  if (stage === 'after') {
    await expect(page.locator('#wwCcAvailableList [data-channel-key]').first()).toContainText('timezone unverified');
    await expect(page.locator('#wwCcOperandSelection')).toContainText('timezone unverified');
  }
  await page.mouse.move(1,1); await page.screenshot({ path: evidencePath(`d01-${stage}-${theme}-1440.png`) });
  const history = [{ kind: 'raw imported', initial, state: before }];
  if (stage === 'after') {
    for (const [offset, date, clock] of [[0, '2026-10-17', '02:03:14'], [480, '2026-10-16', '18:03:14'], [null, '2026-10-16', '18:03:14']]) {
      // Existing shared mutation authority: real PUT and normal timing invalidation,
      // invoked while a draft is open so retention can be observed without discarding it.
      await page.evaluate(async ({ id, offset }) => wwApplyTimeReference(id, offset), { id, offset });
      await expect(page.locator('#wwCcAvailableList')).toHaveAttribute('aria-busy', 'false'); await frame(page);
      await expect(page.locator('#wwCcAvailableList > [role=treeitem]').first()).toHaveAttribute('aria-label', new RegExp(date));
      const next = await state(page); expect(next.draft).toEqual(before.draft); expect(next.selected).toBe(before.selected); expect(next.keys).toEqual(before.keys);
      const labels = await page.evaluate(id => { const s=ww.sourceChannelsData.get(id).source; return { trigger:wwHcgTrigger(s), timing:wwTimingCatalogueGeneration,
        // Hidden RD DOM can retain its last rendered snapshot until navigation.
        // Compare its shared model here; the upstream real-modal tests separately
        // measure visible RD/Waveform regrouping through the same offsets.
        hierarchy:wwHcgBuildHierarchy([s])[0].label }; }, id);
      expect(labels.trigger.date).toBe(date); expect(labels.trigger.full).toContain(clock); expect(labels.hierarchy).toBe(date);
      expect(labels.trigger.full.includes('timezone unverified')).toBe(offset === null);
      history.push({ offset, labels, state: next });
    }
    expect(history.at(-1).labels.timing).toBeGreaterThan(history[1].labels.timing);
    await page.setViewportSize({width:720,height:800}); await frame(page);
    const g=await page.evaluate(()=>({card:document.getElementById('wwCcEditorChannelsCard').getBoundingClientRect().height,
      input:document.getElementById('wwCcEditorInputCard').getBoundingClientRect().height, preview:document.getElementById('wwCcEditorPreviewCard').getBoundingClientRect().height,
      overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth}));
    expect(g.card).toBeGreaterThanOrEqual(400); expect(g.input).toBe(400); expect(g.preview).toBe(400); expect(g.overflow).toBe(0);
    history.push({stacked:g}); await page.screenshot({path:evidencePath(`d01-after-${theme}-720.png`)});
  }
  fs.writeFileSync(evidencePath(`d01-${stage}-${theme}.json`), JSON.stringify(history,null,2));
});

test.describe('configured application zone differs from browser zone', () => {
  test.use({ timezoneId: 'America/New_York' });
  test('IC03 projected metadata: verified/interpreted/raw/missing/unusable Trigger; provenance and stable immutable draft', async ({ page }) => {
    await enableNfProfile(page);test.setTimeout(150000); const d=await populateAvailable(page); await openAvailable(page,'addition');
    await page.locator('#wwCcAvailableList [data-channel-key]').filter({hasText:'midnight-one.cfg'}).first().click(); await frame(page);
    await page.locator('#wwCcOperandAssign').click(); await frame(page); const before=await state(page);
    // Explicit projected verified neighbour: raw and verified clocks sharing a
    // calendar group must retain their individual qualification, not a group badge.
    await page.evaluate(id=>{Object.assign(ww.sourceChannelsData.get(id).source,{
      time_basis:'verified_utc',time_reference_interpretation:null,
      trigger_time:'2026-03-05T17:00:00Z',trigger_time_utc:'2026-03-05T17:00:00Z'
    });wwSignalCataloguePublish({type:'updated',origin:'raw',keys:wwSignalCatalogueRawKeysForSource(id)});},d.b);
    await frame(page);
    const cases=[
      {name:'verified UTC midnight rollover',time_basis:'verified_utc',trigger_time:'2026-03-05T20:30:00.125Z',trigger_time_utc:'2026-03-05T20:30:00.125Z',date:'2026-03-06',qualified:false},
      {name:'interpreted raw UTC rollover',time_basis:'unknown',time_reference_interpretation:{offset_minutes:0},trigger_time:'2026-03-05T20:30:00.125',trigger_time_utc:'2026-03-05T20:30:00.125Z',date:'2026-03-06',qualified:false},
      {name:'uninterpreted raw date ignores effective field',time_basis:'unknown',trigger_time:'2026-03-05T20:30:00.125',trigger_time_utc:null,date:'2026-03-05',qualified:true},
      {name:'mixed verified/unverified displayed-date group',time_basis:'unknown',trigger_time:'2026-03-06T20:30:00.125',trigger_time_utc:null,date:'2026-03-06',qualified:true},
      {name:'declared-offset simulation only',time_basis:'verified_local',trigger_time:'2026-03-05T20:30:00.125+05:30',trigger_time_utc:'2026-03-05T15:00:00.125Z',date:'2026-03-05',qualified:false},
      {name:'missing Trigger never substitutes Start',time_basis:'unknown',trigger_time:null,trigger_time_utc:null,date:null},
      {name:'unusable Trigger never substitutes Start',time_basis:'unknown',trigger_time:'not-a-trigger',trigger_time_utc:null,date:null}
    ];
    const evidence=[], requests=[];
    const listener=r=>{if(r.url().includes('/api/')&&!/\/waveform(\?|$)/.test(r.url()))requests.push(r.url());};
    page.on('request',listener);
    for(const c of cases){
      const actual=await page.evaluate(({id,c})=>{const s=ww.sourceChannelsData.get(id).source;Object.assign(s,{time_reference_interpretation:null,start_time:'1999-01-01T00:00:00',...c});wwSignalCataloguePublish({type:'updated',origin:'raw',keys:wwSignalCatalogueRawKeysForSource(id)});return {shared:wwHcgTrigger(s),rd:wwHcgBuildHierarchy([s])[0].label,shown:wwFormatSourceTimestamp(s,'trigger_time')};},{id:d.a,c});
      await expect(page.locator('#wwCcAvailableList')).toHaveAttribute('aria-busy','false');await frame(page);
      const original=page.locator(`#wwCcAvailableList [data-channel-key="raw:analog:${d.a}::VA"]`);
      const parents=await original.evaluate(e=>{const result=[];while(e){if(e.dataset.groupKey)result.push(e.getAttribute('aria-label'));e=e.parentElement;}return result;});
      expect(parents.some(v=>v.includes(c.date||'Unknown Event Date'))).toBe(true);
      expect(actual.shared?.date||null).toBe(c.date);expect(actual.rd).toBe(c.date||'Unknown event date');
      if(c.qualified)expect(await original.textContent()).toContain('timezone unverified');
      if(c.name.startsWith('mixed')){
        const neighbour=page.locator(`#wwCcAvailableList [data-channel-key="raw:analog:${d.b}::VA"]`);
        expect(await neighbour.textContent()).not.toContain('timezone unverified');
        expect(await neighbour.evaluate(e=>e.closest('#wwCcAvailableList > [data-group-key]').getAttribute('aria-label'))).toContain(c.date);
      }
      const after=await state(page);expect(after.draft).toEqual(before.draft);expect(after.selected).toBe(before.selected);expect(after.keys).toEqual(before.keys);
      const chain=page.locator(`#wwCcAvailableList [data-channel-key="calculated:${d.chain.id}"]`);expect(await chain.textContent()).toContain('midnight-one.cfg');
      if(c.qualified)expect(await chain.textContent()).toContain('timezone unverified');
      expect(await page.locator(`#wwCcAvailableList [data-channel-key="calculated:${d.mixed.id}"]`).getAttribute('aria-label')).toContain('Multiple Sources');
      evidence.push({case:c,actual,parents,draft:after.draft});
    }
    page.off('request',listener); expect(requests).toEqual([]);
    fs.writeFileSync(evidencePath('d01-metadata-matrix.json'),JSON.stringify({cases:evidence,requests},null,2));
  });
});
