const { test, expect } = require('./support/test');
const { allOperations } = require('./support/calculated_channels_information');
const root = `http://127.0.0.1:${process.env.PW_BACKEND_PORT || '31542'}/api/v1/workspaces/`;
async function select(page, c) { await page.locator(`.ww-cc-navigator-row[data-calculated-id="${c.id}"]`).click(); await expect(page.locator('#wwCcWaveformChart')).toHaveAttribute('data-calculated-id', c.id); }
const data = page => page.locator('#wwCcWaveformChart').evaluate(e => ({ x: Array.from(e.data[0].x), y: Array.from(e.data[0].y) }));
test('existing Cursor A event-origin command changes only presentation and retains saved values', async ({ page }) => {
  test.setTimeout(90000); const d = await allOperations(page); const c = d.created.rms;
  // Cursor A belongs to an existing active Waveform Analysis channel. Inspection
  // consumes that context; it creates no cursor or visibility control of its own.
  await page.locator('#mainNavWaveformBtn').click();
  // The pre-existing source-scoped event-origin command needs an original
  // source. Its calculated-only 404 is recorded as an out-of-scope finding.
  await page.locator(`tr.channel-row--toggle[data-source-id="${d.a}"][data-channel-name="KPDN1_VR"]`).evaluate(e => e.click());
  await expect.poll(() => page.evaluate(() => ww.displayed.size)).toBe(1); await page.locator('#mainNavCalculatedChannelsBtn').click();
  await select(page, c); const before = await data(page); const calls = [];
  page.on('request', r => { if (r.url().includes('/waveform')) calls.push(r.url()); });
  await page.evaluate(id => { const group = wwTimeGroupIdForDisplaySourceId(id), cursor = wwEnsureTimeGroupCursorStateEntry(group); cursor.enabled = true; cursor.a.visible = true; cursor.a.time = 0.25; void wwSetT0FromCursorAForGroup(group); }, c.id);
  await expect.poll(() => page.locator('#wwCcWaveformChart').evaluate(e => e.layout.xaxis.title.text)).toBe('Event Time (s)');
  const current = await data(page); expect(current.x).toEqual(before.x.map(t => t - 0.25)); expect(current.y).toEqual(before.y); expect(calls).toEqual([]);
  const result = await page.request.get(root + d.workspaceId + '/synchronization/t0?source_id=' + d.a); expect((await result.json()).t0_workspace_time).toBe(0.25);
  await expect(page.locator('#wwCcWaveformBody .ww-cursor-overlay')).toHaveCount(0);
});
test('existing source offset revalidates saved inspection and uses the shared native-to-workspace mapping', async ({ page }) => {
  test.setTimeout(90000); const d = await allOperations(page);
  // Identical authoritative starts break the origin tie by stable source ID,
  // not upload order. Ask the existing authority which member can be shifted.
  const placements = await (await page.request.get(root + d.workspaceId + '/synchronization/sources')).json();
  const member = placements.find(r => [d.a, d.b].includes(r.source_id) && !r.is_reference); expect(member, JSON.stringify(placements)).toBeTruthy();
  const response = await page.request.post(root + d.workspaceId + '/calculated-channels', { data: { name: 'Offset inspection', operation: 'reverse_polarity', inputs: [{ kind: 'source', source_id: member.source_id, channel_name: 'KPDN1_VR' }] } }); expect(response.status(), await response.text()).toBe(201); const c = await response.json();
  await page.evaluate(() => { void wwFetchCalculatedChannels(); }); await expect(page.locator(`.ww-cc-navigator-row[data-calculated-id="${c.id}"]`)).toBeVisible(); await select(page, c); const before = await data(page);
  const changed = await page.request.put(root + d.workspaceId + '/synchronization/sources/' + member.source_id, { data: { alignment_offset_s: 0.125 } }); expect(changed.status(), await changed.text()).toBe(200);
  await page.evaluate(() => { void wwFetchSynchronizationStateForWorkspace(); });
  await expect.poll(() => page.evaluate(id => wwAlignmentOffsetForDisplaySourceId(id), c.id)).toBe(0.125);
  await expect.poll(() => page.locator('#wwCcWaveformChart').evaluate(e => e.data?.[0]?.x?.[0])).toBe(0.125);
  expect((await data(page)).x).toEqual(before.x.map(t => t + 0.125)); expect((await data(page)).y).toEqual(before.y);
});
