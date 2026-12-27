const { evidencePath } = require('./support/evidence_paths');
const { expandAllRecordings } = require('./support/rd_list');
﻿const { test, expect } = require('./support/test');
const { routeConfig } = require('./support/relay_import_helpers');
const { openOperation, showSaved } = require('./support/calculated_channels_layer1');
for (const theme of ['light', 'dark']) for (const size of [{width:1440,height:1000},{width:1280,height:800}]) {
  test(`Slice 1A ${theme} ${size.width}: geometry, scrolling and passive navigation`, async ({page}, info) => {
    await page.setViewportSize(size);
    await routeConfig(page);
    await page.addInitScript(theme => localStorage.setItem('powerwave.theme', theme), theme);
    await page.goto('/index.html');
    const calculations = [];
    page.on('request', r => { if (r.method() === 'POST' && r.url().includes('/calculated-channels')) calculations.push(r.url()); });
    await page.locator('#mainNavCalculatedChannelsBtn').click();
    await expect(page.locator('#wwCcFoundation')).toBeVisible();
    const geometry = await page.evaluate(() => {
      const elements = [...document.querySelectorAll('#wwCcNewView > .ww-cc-foundation-panel')].map(e=>e.getBoundingClientRect().toJSON());
      return {elements, width: document.documentElement.clientWidth, scrollWidth:document.documentElement.scrollWidth};
    });
    expect(geometry.elements).toHaveLength(2);
    expect(geometry.elements[0].right).toBeLessThanOrEqual(geometry.elements[1].left + 1);
    expect(geometry.elements[0].top).toBe(geometry.elements[1].top); expect(geometry.elements[0].bottom).toBe(geometry.elements[1].bottom);
    expect(geometry.elements[1].width).toBeGreaterThan(300);
    expect(geometry.scrollWidth).toBeLessThanOrEqual(geometry.width);
    await expect(page.locator('#wwCcViewTabs [role="tab"]')).toHaveText(['New Calculation', 'Saved Channels (0)']);
    await expect(page.locator('#wwCcSavedView > .ww-cc-foundation-panel')).toHaveCount(2);
    await page.screenshot({path:info.outputPath(`foundation-${theme}-${size.width}.png`)});
    await page.evaluate(() => {
      for (const e of document.querySelectorAll('.ww-cc-foundation-body')) {
        const filler=document.createElement('div'); filler.style.height='1800px';filler.style.flexShrink='0';e.appendChild(filler);
      }
    });
    const informationTop=await page.locator('#wwCcOperationsHeading').evaluate(e=>e.getBoundingClientRect().top);
    const positions=await page.locator('.ww-cc-foundation-heading').evaluateAll(es=>es.map(e=>e.getBoundingClientRect().top));
    for(const selector of ['#wwCcCategoryList','#wwCcOperationsList']) {
      const target=page.locator(selector);
      await target.evaluate(e=>e.scrollTop=150);
      expect(await target.evaluate(e=>e.scrollTop)).toBe(150);
    }
    expect(await page.locator('.ww-cc-foundation-heading').evaluateAll(es=>es.map(e=>e.getBoundingClientRect().top))).toEqual(positions);
    expect(await page.locator('#wwCcOperationsHeading').evaluate(e=>e.getBoundingClientRect().top)).toBe(informationTop);
    expect(await page.evaluate(()=>document.scrollingElement.scrollTop)).toBe(0);
    await page.locator('#mainNavWaveformBtn').click();
    await expect(page.locator('#pageCalculatedChannels')).toBeHidden();
    await page.locator('#mainNavRecordingDetailsBtn').click();
    await expect(page.locator('#pageRecordingDetails')).toBeVisible();
    expect(calculations).toEqual([]);
  });
}
const path = require('node:path');
const fs = require('node:fs');
const styleProps = ['fontFamily','fontSize','fontWeight','lineHeight','padding','margin','gap','borderRadius','borderTopWidth','borderTopStyle','borderTopColor','borderBottomWidth','backgroundColor','color','scrollbarWidth','scrollbarColor'];
async function styles(page, selectors) {
  return page.evaluate(({selectors,props}) => Object.fromEntries(Object.entries(selectors).map(([name,selector]) => {
    const el=document.querySelector(selector);
    if(!el) throw new Error('Missing comparison surface: '+selector);
    return [name,Object.fromEntries(props.map(prop=>[prop,getComputedStyle(el)[prop]]).concat([['height',el.getBoundingClientRect().height]]))];
  })), {selectors,props:styleProps});
}
async function actionStates(page, selector) {
  const el=page.locator(selector);
  const read=()=>el.evaluate(e=>Object.fromEntries(['backgroundColor','color','opacity','outlineStyle','outlineWidth','outlineColor','outlineOffset'].map(p=>[p,getComputedStyle(e)[p]])));
  await el.hover();const hover=await read();
  await el.focus();await page.mouse.move(0,0);const focus=await read();
  await el.evaluate(e=>e.blur());return {hover,focus};
}
