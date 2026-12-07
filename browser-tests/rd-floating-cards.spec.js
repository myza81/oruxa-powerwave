// Recording Details floating cards (cosmetic): three independent rounded cards, 10px page padding,
// 10px gaps, 12px radius, 1px border, light shadow, in both themes. Guards presentation only.
const { test, expect } = require("./support/test");
const path = require("path");
const fs = require("fs");

async function openRecordingDetails(page) {
  await page.goto("/index.html");
  await page.locator("#mainNavRecordingDetailsBtn").click();
  await expect(page.locator("#pageRecordingDetails")).toBeVisible();
}

async function setTheme(page, theme) {
  await page.evaluate(t => document.documentElement.setAttribute("data-theme", t), theme);
}

// Boxes of the layout and its three cards, plus their computed card styling.
async function measure(page) {
  return page.evaluate(() => {
    const box = el => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, r: r.right, b: r.bottom }; };
    const layout = document.querySelector(".ww-rd-layout");
    const cards = ["wwRdBrowserPanel", "wwRdGroupsPanel", "wwRdDetailsPanel"].map(id => document.getElementById(id));
    const section = document.getElementById("pageRecordingDetails");
    return {
      section: box(section),
      layout: box(layout),
      cards: cards.map(box),
      style: cards.map(c => {
        const s = getComputedStyle(c);
        return {
          radius: [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius],
          border: [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth],
          borderColor: s.borderTopColor,
          background: s.backgroundColor,
          shadow: s.boxShadow,
          overflow: s.overflow,
          clipped: c.scrollWidth <= c.clientWidth,
        };
      }),
      pageBackground: getComputedStyle(document.body).backgroundColor,
      layoutOverflowX: layout.scrollWidth > layout.clientWidth,
    };
  });
}

for (const theme of ["light", "dark"]) {
  test(`RD floating cards (${theme}): padding, gaps, radius, border, shadow`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await openRecordingDetails(page);
    await setTheme(page, theme);
    const m = await measure(page);
    const [a, b, c] = m.cards;

    // 10px outer padding on every side of the card row.
    expect(a.x - m.section.x).toBeCloseTo(10, 0);
    expect(m.section.r - c.r).toBeCloseTo(10, 0);
    expect(a.y - m.section.y).toBeCloseTo(10, 0);
    expect(m.section.b - a.b).toBeCloseTo(10, 0);

    // 10px between adjacent cards; the original 260 / 300 columns are kept.
    expect(b.x - a.r).toBeCloseTo(10, 0);
    expect(c.x - b.r).toBeCloseTo(10, 0);
    expect(a.w).toBeCloseTo(260, 0);
    expect(b.w).toBeCloseTo(300, 0);

    // Consistent top and bottom alignment, filling the workspace height.
    for (const card of [b, c]) {
      expect(card.y).toBeCloseTo(a.y, 0);
      expect(card.b).toBeCloseTo(a.b, 0);
    }

    // Card chrome comes from theme tokens and is identical on all three cards.
    const expected = await page.evaluate(() => {
      const root = getComputedStyle(document.documentElement);
      const probe = document.createElement("div");
      document.body.appendChild(probe);
      probe.style.color = root.getPropertyValue("--panel-border");
      const border = getComputedStyle(probe).color;
      probe.style.color = root.getPropertyValue("--panel");
      const panel = getComputedStyle(probe).color;
      probe.style.color = root.getPropertyValue("--bg");
      const bg = getComputedStyle(probe).color;
      probe.remove();
      return { border, panel, bg };
    });
    expect(m.pageBackground).toBe(expected.bg);
    for (const s of m.style) {
      expect(s.radius).toEqual(["12px", "12px", "12px", "12px"]);
      expect(s.border).toEqual(["1px", "1px", "1px", "1px"]);
      expect(s.borderColor).toBe(expected.border);
      expect(s.background).toBe(expected.panel);
      expect(s.shadow).not.toBe("none");
      expect(s.overflow).toBe("hidden");
      expect(s.clipped).toBe(true);
    }
    expect(m.layoutOverflowX).toBe(false);
  });
}

test("RD floating cards: shadow is dark in Dark theme and soft in Light theme", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openRecordingDetails(page);
  await setTheme(page, "light");
  const light = (await measure(page)).style[0].shadow;
  await setTheme(page, "dark");
  const dark = (await measure(page)).style[0].shadow;
  expect(light).toContain("rgba(27, 35, 51");
  expect(dark).toContain("rgba(0, 0, 0");
});

test("RD floating cards: medium layout keeps 10px gaps between the card grid cells", async ({ page }) => {
  await page.setViewportSize({ width: 960, height: 768 });
  await openRecordingDetails(page);
  const m = await measure(page);
  const [browser, groups, details] = m.cards;
  expect(groups.x - browser.r).toBeCloseTo(10, 0);
  expect(details.y - Math.max(browser.b, groups.b)).toBeCloseTo(10, 0);
  expect(browser.x - m.section.x).toBeCloseTo(10, 0);
  expect(m.section.b - details.b).toBeCloseTo(10, 0);
  expect(m.layoutOverflowX).toBe(false);
});

// The wide layout has the least room just above the medium breakpoint (972px viewport): 260 + 300 + the
// 320px details minimum + 20px of gaps + 20px of padding. The cards must fit without being clipped.
for (const width of [973, 1024, 1280, 1366]) {
  test(`RD floating cards: wide layout at ${width}px fits without clipping`, async ({ page }) => {
    await page.setViewportSize({ width, height: 768 });
    await openRecordingDetails(page);
    const m = await measure(page);
    const [browser, groups, details] = m.cards;
    expect(details.r).toBeCloseTo(m.section.r - 10, 0);
    expect(groups.x - browser.r).toBeCloseTo(10, 0);
    expect(details.x - groups.r).toBeCloseTo(10, 0);
    expect(details.w).toBeGreaterThanOrEqual(320);
    expect(m.layoutOverflowX).toBe(false);
    // The primary action stays inside its card.
    const button = await page.evaluate(() => {
      const b = document.getElementById("wwRdViewWaveformBtn").getBoundingClientRect();
      const d = document.getElementById("wwRdDetailsPanel").getBoundingClientRect();
      return { insideRight: b.right <= d.right, insideLeft: b.left >= d.left };
    });
    expect(button).toEqual({ insideRight: true, insideLeft: true });
  });
}

// Fixed metadata badges (the COMTRADE format label in the details header) must stay fully readable while the
// variable-length recording name ellipsizes, and the Analyze Waveform action stays inside its card.
const FIXTURES = path.join(__dirname, "..", "backend", "tests", "fixtures", "comtrade");
const SHORT_NAME = "COMPLIANCESMOKE";
const LONG_NAME = "ABERDEEN_400KV_SUBSTATION_FEEDER_PROTECTION_EVENT_RECORD_2026_03_06_100000";

// Upload the compliance fixture under a given station name (the first CFG field is what the page shows as the name).
async function selectUploadedRecording(page, stationName) {
  const cfg = fs.readFileSync(path.join(FIXTURES, "compliance_smoke_three_phase.cfg"));
  const renamed = Buffer.from(cfg.toString("latin1").replace(/^[^,\r\n]*/, stationName), "latin1");
  await page.locator("#wwRdUploadBtn").click();
  await expect(page.locator("#uploadModalOverlay")).toBeVisible();
  await page.locator("#uploadModalFile_0").setInputFiles({ name: "compliance_smoke_three_phase.cfg", mimeType: "text/plain", buffer: renamed });
  await page.locator("#uploadModalFile_1").setInputFiles(path.join(FIXTURES, "compliance_smoke_three_phase.dat"));
  await page.locator("#uploadModalSubmitBtn").click();
  await page.locator("#uploadModalOverlay").waitFor({ state: "hidden" });
  await page.locator("#wwRdExpandAll").click();
  await page.locator("#wwRdRecordingList .ww-rd-recording-item").first().click();
  await expect(page.locator(".ww-rd-recording-context-name .ww-rd-group-badge")).toBeVisible();
}

async function headerGeometry(page) {
  return page.evaluate(() => {
    const name = document.querySelector(".ww-rd-recording-context-name");
    const title = name.querySelector(".ww-rd-recording-context-title");
    const badge = name.querySelector(".ww-rd-group-badge");
    const info = document.getElementById("wwRdRecordingContextInfo");
    const bar = document.getElementById("wwRdRecordingActionBar");
    const analyze = document.getElementById("wwRdViewWaveformBtn");
    const card = document.getElementById("wwRdDetailsPanel").getBoundingClientRect();
    const [nr, tr, br, ir, ar] = [name, title, badge, info, analyze].map(el => el.getBoundingClientRect());
    return {
      titleText: title.textContent,
      badgeText: badge.textContent,
      titleEllipsized: title.scrollWidth > title.clientWidth + 0.5,
      titleOverflowStyle: getComputedStyle(title).textOverflow,
      badgeInsideName: br.right <= nr.right + 0.5 && br.left >= nr.left,
      badgeNotShrunk: badge.scrollWidth <= badge.clientWidth + 0.5 && br.width > 40,
      titleClearOfBadge: tr.right <= br.left + 0.5,
      nameInsideInfo: nr.right <= ir.right + 0.5,
      analyzeInsideCard: ar.left >= card.left && ar.right <= card.right,
      analyzeClearOfInfo: ar.left >= ir.right - 0.5,
      analyzeNotShrunk: analyze.scrollWidth <= analyze.clientWidth + 0.5,
      barNotOverflowing: bar.scrollWidth <= bar.clientWidth + 0.5,
      singleLine: nr.height < 30,
    };
  });
}

for (const [label, stationName] of [["short", SHORT_NAME], ["very long", LONG_NAME]]) {
  for (const theme of ["light", "dark"]) {
    test(`RD floating cards: ${label} recording name ellipsizes and keeps the format badge readable (${theme})`, async ({ page }) => {
      await page.setViewportSize({ width: 1366, height: 768 });
      await openRecordingDetails(page);
      await selectUploadedRecording(page, stationName);
      await setTheme(page, theme);
      for (const width of [973, 1024, 1280, 1366, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(150);
        const g = await headerGeometry(page);
        const at = `at ${width}px`;
        expect(g.titleText, at).toBe(stationName);
        expect(g.badgeText, at).toBe("COMTRADE");
        expect(g.badgeInsideName, `badge fully inside the header ${at}`).toBe(true);
        expect(g.badgeNotShrunk, `badge not shrunk ${at}`).toBe(true);
        expect(g.titleClearOfBadge, `name does not run under the badge ${at}`).toBe(true);
        expect(g.nameInsideInfo, at).toBe(true);
        expect(g.titleOverflowStyle, at).toBe("ellipsis");
        expect(g.analyzeInsideCard, `Analyze Waveform inside its card ${at}`).toBe(true);
        expect(g.analyzeClearOfInfo, at).toBe(true);
        expect(g.analyzeNotShrunk, at).toBe(true);
        expect(g.barNotOverflowing, at).toBe(true);
        expect(g.singleLine, `no wrapping ${at}`).toBe(true);
        // Ellipsis happens when the name is long or the card is narrow, never for a short name with room.
        if (stationName === LONG_NAME && width <= 1366) expect(g.titleEllipsized, `long name ellipsized ${at}`).toBe(true);
        if (stationName === SHORT_NAME && width >= 1280) expect(g.titleEllipsized, `short name whole ${at}`).toBe(false);
        // The action is actually reachable (receives pointer events at its position) and the layout holds.
        await page.locator("#wwRdViewWaveformBtn").click({ trial: true });
        expect((await measure(page)).layoutOverflowX, `layout overflow ${at}`).toBe(false);
      }
    });
  }
}

// Recording Info body sits on its card's own surface in both themes (it used to show the page background).
for (const theme of ["light", "dark"]) {
  test(`RD floating cards: the Recording Info body uses the card surface (${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await openRecordingDetails(page);
    await selectUploadedRecording(page, SHORT_NAME);
    await setTheme(page, theme);
    await expect(page.locator("#wwRdDetailsBody")).toHaveClass(/ww-rd-details-body--info/);
    const surfaces = await page.evaluate(() => {
      const px = css => { const c = document.createElement("canvas"); c.width = c.height = 1; const x = c.getContext("2d", { willReadFrequently: true }); x.fillStyle = css; x.fillRect(0, 0, 1, 1); return Array.from(x.getImageData(0, 0, 1, 1).data).slice(0, 3); };
      const root = getComputedStyle(document.documentElement);
      return {
        body: px(getComputedStyle(document.getElementById("wwRdDetailsBody")).backgroundColor),
        card: px(getComputedStyle(document.getElementById("wwRdDetailsPanel")).backgroundColor),
        panelToken: px(root.getPropertyValue("--panel")),
        pageToken: px(root.getPropertyValue("--bg")),
      };
    });
    expect(surfaces.body).toEqual(surfaces.card);
    expect(surfaces.body).toEqual(surfaces.panelToken);
    expect(surfaces.body).not.toEqual(surfaces.pageToken);
  });
}

// Upload New: label and icon (currentColor) must be legible against the button fill in both themes, in every state.
// Colours are resolved through a canvas, so color-mix() and alpha are composited exactly as painted.
async function uploadButtonContrast(page, state) {
  const button = page.locator("#wwRdUploadBtn");
  await page.mouse.move(0, 0);
  await button.evaluate(el => el.blur());
  if (state === "hover") await button.hover();
  if (state === "active") { await button.hover(); await page.mouse.down(); }
  await page.waitForTimeout(300);   // the button fades its fill over 0.12s; measure the settled colours
  const result = await page.evaluate(() => {
    const btn = document.getElementById("wwRdUploadBtn");
    const card = document.getElementById("wwRdBrowserPanel");
    const px = (...fills) => {
      const c = document.createElement("canvas"); c.width = c.height = 1;
      const x = c.getContext("2d", { willReadFrequently: true });
      for (const f of fills) { x.fillStyle = f; x.fillRect(0, 0, 1, 1); }
      const d = x.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2]];
    };
    const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((m, n) => n - m); return (hi + 0.05) / (lo + 0.05); };
    const cs = getComputedStyle(btn);
    const cardBg = getComputedStyle(card).backgroundColor;
    const fill = px(cardBg, cs.backgroundColor);
    const text = px(cs.color);
    return { text: ratio(text, fill), fill: Array.from(fill), label: Array.from(text) };
  });
  if (state === "active") await page.mouse.up();
  return result;
}

for (const theme of ["light", "dark"]) {
  for (const state of ["rest", "hover", "active"]) {
    test(`RD floating cards: Upload New label contrast is at least 4.5:1 (${theme}, ${state})`, async ({ page }) => {
      await page.setViewportSize({ width: 1366, height: 768 });
      await openRecordingDetails(page);
      await setTheme(page, theme);
      const r = await uploadButtonContrast(page, state);
      expect(r.text, `label ${r.label} on fill ${r.fill}`).toBeGreaterThanOrEqual(4.5);
    });
  }

  test(`RD floating cards: Upload New keyboard focus ring is visible (${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await openRecordingDetails(page);
    await setTheme(page, theme);
    const button = page.locator("#wwRdUploadBtn");
    await button.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(button).toBeFocused();
    const ring = await button.evaluate(el => { const s = getComputedStyle(el); return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), color: s.outlineColor }; });
    expect(ring.style).toBe("solid");
    expect(ring.width).toBeGreaterThanOrEqual(2);
    expect(ring.color).not.toBe("rgba(0, 0, 0, 0)");
  });
}

// Light theme keeps its original fixed fill (preserved appearance).
test("RD floating cards: Upload New keeps its original light-theme fill", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openRecordingDetails(page);
  await setTheme(page, "light");
  expect(await page.locator("#wwRdUploadBtn").evaluate(el => getComputedStyle(el).backgroundColor)).toBe("rgb(211, 227, 255)");
});

test("RD floating cards: the recording list scrolls inside its card, not the page", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 600 });
  await openRecordingDetails(page);
  // Force a tall list without changing any application state.
  const scrolls = await page.evaluate(() => {
    const list = document.getElementById("wwRdRecordingList");
    const filler = document.createElement("div");
    filler.style.height = "3000px";
    list.appendChild(filler);
    const card = document.getElementById("wwRdBrowserPanel");
    const before = card.getBoundingClientRect();
    list.scrollTop = 500;
    const after = card.getBoundingClientRect();
    return {
      listScrolls: list.scrollHeight > list.clientHeight && list.scrollTop > 0,
      cardMoved: before.y !== after.y || before.height !== after.height,
      pageScrolls: document.scrollingElement.scrollHeight > document.scrollingElement.clientHeight,
    };
  });
  expect(scrolls.listScrolls).toBe(true);
  expect(scrolls.cardMoved).toBe(false);
  expect(scrolls.pageScrolls).toBe(false);
});
