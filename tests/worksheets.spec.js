// Regression tests for Worksheets (worksheets/index.html).
const { test, expect } = require('./fixtures');

const URL = '/worksheets/';

/** Open a given page with a clean slate: kind 'L' (letter index) or 'N' (number). */
async function open(page, kind, v) {
  await page.goto(URL);
  await page.evaluate(([kind, v]) => {
    localStorage.clear();
    localStorage.setItem('ws', JSON.stringify(kind === 'L' ? { kind, li: v } : { kind, ni: v }));
  }, [kind, v]);
  await page.reload();
  await expect(page.locator('#stars span')).toHaveCount(6);
}

/** Draw one marker stroke through sheet points [[x,y],...]. */
async function draw(page, pts) {
  const pp = await page.evaluate((pts) => pts.map(([x, y]) => window.__ws.toPage(x, y)), pts);
  await page.mouse.move(pp[0].x, pp[0].y);
  await page.mouse.down();
  for (const q of pp.slice(1)) await page.mouse.move(q.x, q.y);
  await page.mouse.up();
}

const section = (page, id) => page.evaluate((id) => JSON.parse(JSON.stringify(window.__ws.layout().secs.find((s) => s.id === id))), id);
const status = (page) => page.evaluate(() => window.__ws.status());
const loop = (x, y, r) => [...Array(24)].map((_, i) => [x + Math.cos(i / 22 * 2 * Math.PI) * r, y + Math.sin(i / 22 * 2 * Math.PI) * r]);
const scribble = (x, y, r) => { const p = []; for (let d = -r; d <= r; d += 5) p.push([x - r, y + d], [x + r, y + d + 2]); return p; };

/** Pixel of the ink layer at a sheet point: [r,g,b,a]. */
const inkAt = (page, x, y) =>
  page.evaluate(([x, y]) => {
    const c = document.getElementById('ink');
    return [...c.getContext('2d').getImageData(Math.round(x / 1400 * c.width), Math.round(y / 1000 * c.height), 1, 1).data];
  }, [x, y]);

/** Trace a set of sample points in chunks, like going over the glyph. */
async function traceSamples(page, samples) {
  for (let i = 0; i < samples.length; i += 120) await draw(page, samples.slice(i, i + 121).filter((_, k) => k % 4 === 0));
}

test('opens on the letter A worksheet', async ({ page }) => {
  await page.goto(URL);
  await expect(page.locator('#pick')).toHaveText('A a');
  await expect(page.getByRole('button', { name: 'Letters' })).toHaveClass(/on/);
  await expect(page.locator('#stars .on')).toHaveCount(0);
  await expect(page.locator('.sw')).toHaveCount(10);
  const ids = await page.evaluate(() => window.__ws.layout().secs.map((s) => s.id));
  expect(ids).toEqual(['big', 'find', 'color', 'trace', 'word', 'draw']);
});

test('number pages swap drawing for counting in ten-frames', async ({ page }) => {
  await open(page, 'N', 15);
  await expect(page.locator('#pick')).toHaveText('15');
  const count = await section(page, 'count');
  expect(count.cells).toHaveLength(20);
  expect(await page.evaluate(() => window.__ws.layout().word)).toBe('fifteen');
  await open(page, 'N', 7);
  expect((await section(page, 'count')).cells).toHaveLength(10);
});

test('the marker draws in the chosen color, and the color can change', async ({ page }) => {
  await open(page, 'L', 0);
  await draw(page, [[700, 470], [900, 470]]);
  expect((await inkAt(page, 800, 470)).slice(0, 3)).toEqual([0x7b, 0x4f, 0xd6]); // purple is the first marker
  await page.getByRole('button', { name: 'Red marker' }).click();
  await expect(page.getByRole('button', { name: 'Red marker' })).toHaveClass(/on/);
  await draw(page, [[700, 760], [900, 760]]);
  expect((await inkAt(page, 800, 760)).slice(0, 3)).toEqual([0xe5, 0x48, 0x4d]);
});

test('undo, eraser and clear', async ({ page }) => {
  await open(page, 'L', 0);
  await draw(page, [[700, 470], [900, 470]]);
  await draw(page, [[700, 760], [900, 760]]);
  await page.getByRole('button', { name: 'Undo' }).click();
  expect((await inkAt(page, 800, 760))[3]).toBe(0);
  expect((await inkAt(page, 800, 470))[3]).toBe(255);

  await page.getByRole('button', { name: 'Eraser' }).click();
  await draw(page, [[790, 470], [810, 470]]);
  expect((await inkAt(page, 800, 470))[3]).toBe(0);
  expect((await inkAt(page, 720, 470))[3]).toBe(255);

  // Clear asks twice.
  await page.getByRole('button', { name: 'Clear page' }).click();
  expect((await inkAt(page, 720, 470))[3]).toBe(255);
  await page.getByRole('button', { name: 'Clear page' }).click();
  expect((await inkAt(page, 720, 470))[3]).toBe(0);
  expect(await page.evaluate(() => window.__ws.strokes().length)).toBe(0);
});

test('circling every target in "find and circle" earns its star; decoys do not count', async ({ page }) => {
  await open(page, 'L', 8); // I i
  const find = await section(page, 'find');
  const decoy = find.items.find((i) => !i.target);
  await draw(page, loop(decoy.x, decoy.y, decoy.rad * 1.2));
  expect((await status(page)).find.text).toBe('0/5');
  for (const it of find.items.filter((i) => i.target)) await draw(page, loop(it.x, it.y, it.rad * 1.3));
  expect((await status(page)).find).toEqual({ done: true, text: '5/5' });
  await expect(page.locator('#stars .on')).toHaveCount(1);
});

test('"I" and "l" are never decoys for each other', async ({ page }) => {
  for (const i of [8, 11]) {
    await open(page, 'L', i);
    const texts = await page.evaluate(() => {
      const L = window.__ws.layout();
      return [...L.secs.find((s) => s.id === 'find').items, ...L.secs.find((s) => s.id === 'color').bubbles].filter((x) => !x.target).map((x) => x.t);
    });
    expect(texts).not.toContain('I');
    expect(texts).not.toContain('l');
  }
});

test('coloring the matching bubbles', async ({ page }) => {
  await open(page, 'N', 3);
  const { bubbles } = await section(page, 'color');
  for (const b of bubbles.filter((b) => !b.target)) await draw(page, scribble(b.x, b.y, 28));
  expect((await status(page)).color.text).toBe('0/3');
  for (const b of bubbles.filter((b) => b.target)) await draw(page, scribble(b.x, b.y, 28));
  expect((await status(page)).color).toEqual({ done: true, text: '3/3' });
});

test('ten-frame counts one mark per box', async ({ page }) => {
  await open(page, 'N', 3);
  const { cells } = await section(page, 'count');
  for (const c of cells.slice(0, 3)) await draw(page, loop(c.x + c.w / 2, c.y + c.w / 2, c.w / 3));
  expect((await status(page)).count).toEqual({ done: true, text: '3/3' });
  await draw(page, loop(cells[3].x + cells[3].w / 2, cells[3].y + cells[3].w / 2, cells[3].w / 3));
  expect((await status(page)).count).toEqual({ done: false, text: '4/3' });
  await page.getByRole('button', { name: 'Undo' }).click();
  expect((await status(page)).count.done).toBe(true);
});

test('a page full of tracing celebrates, and the picture is the whole sheet', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, 'N', 1);
  await page.getByRole('button', { name: 'Sound and voice' }).click(); // quiet
  const L = await page.evaluate(() => {
    const L = window.__ws.layout(), g = (id) => L.secs.find((s) => s.id === id);
    // dotted glyphs on the trace rows, as sheet points
    const dotted = [];
    for (const row of g('trace').rows) for (const gl of row.glyphs) if (gl.traced) dotted.push(gl);
    return { big: g('big').samples, word: g('word').samples, find: g('find').items, color: g('color').bubbles, count: g('count').cells, nDotted: dotted.length };
  });
  await traceSamples(page, L.big);
  await traceSamples(page, L.word);
  const dotted = await page.evaluate(() => {
    const t = window.__ws.layout().secs.find((s) => s.id === 'trace'), out = [];
    for (const row of t.rows) for (const gl of row.glyphs) if (gl.traced) out.push([gl.T.ox, gl.T.oy, gl.T.s, gl.R.g.map((q) => q.dx)]);
    return out;
  });
  // Number 1 is the single stroke M30 18 L50 0 L50 100
  for (const [ox, oy, s, [dx]] of dotted) await draw(page, [[30, 18], [50, 0], [50, 50], [50, 100]].map(([u, v]) => [ox + s * (dx + u), oy + s * v]));
  for (const it of L.find.filter((i) => i.target)) await draw(page, loop(it.x, it.y, it.rad * 1.3));
  for (const b of L.color.filter((b) => b.target)) await draw(page, scribble(b.x, b.y, 28));
  await draw(page, loop(L.count[0].x + 20, L.count[0].y + 20, 12));

  await expect(page.locator('#stars .on')).toHaveCount(6);
  await expect(page.locator('#photo')).toHaveClass(/ready/);

  await page.getByRole('button', { name: 'Take a picture' }).click();
  await expect(page.locator('#shot')).toHaveClass(/show/);
  await expect.poll(() => page.evaluate(() => [document.getElementById('shotimg').naturalWidth, document.getElementById('shotimg').naturalHeight])).toEqual([2800, 2000]);
  await page.getByRole('button', { name: 'Next worksheet' }).click();
  await expect(page.locator('#pick')).toHaveText('2');
  await page.locator('#pick').click();
  await expect(page.locator('#grid [data-p="1"]')).toHaveClass(/done/);
});

test('ink is kept per page across reloads', async ({ page }) => {
  await open(page, 'L', 0);
  await draw(page, [[700, 470], [900, 470]]);
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.locator('#pick')).toHaveText('B b');
  expect((await inkAt(page, 800, 470))[3]).toBe(0);
  await page.reload();
  await expect(page.locator('#pick')).toHaveText('B b');
  await page.getByRole('button', { name: 'Previous page' }).click();
  await expect(page.locator('#pick')).toHaveText('A a');
  expect((await inkAt(page, 800, 470))[3]).toBe(255);
});

test('navigation: wrap around, numbers, and the page picker', async ({ page }) => {
  await open(page, 'L', 0);
  await page.getByRole('button', { name: 'Previous page' }).click();
  await expect(page.locator('#pick')).toHaveText('Z z');
  await page.getByRole('button', { name: 'Numbers' }).click();
  await expect(page.locator('#pick')).toHaveText('1');
  await page.locator('#pick').click();
  await expect(page.locator('#grid .b')).toHaveCount(21);
  await page.getByRole('button', { name: 'Page 15' }).click();
  await expect(page.locator('#pick')).toHaveText('15');
  await page.getByRole('button', { name: 'Next page' }).click();
  await page.getByRole('button', { name: 'Next page' }).click();
  await page.getByRole('button', { name: 'Next page' }).click();
  await page.getByRole('button', { name: 'Next page' }).click();
  await page.getByRole('button', { name: 'Next page' }).click();
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.locator('#pick')).toHaveText('0');
});

test('after the Pencil is used, finger touches do not draw', async ({ page }) => {
  await open(page, 'L', 0);
  const send = (type, y) =>
    page.evaluate(([type, y]) => {
      const c = document.getElementById('ink');
      const pts = [700, 750, 800, 850, 900].map((x) => window.__ws.toPage(x, y));
      const fire = (t, p) => c.dispatchEvent(new PointerEvent(t, { pointerId: type === 'pen' ? 7 : 9, pointerType: type, isPrimary: true, clientX: p.x, clientY: p.y, bubbles: true, cancelable: true }));
      fire('pointerdown', pts[0]);
      for (const p of pts.slice(1)) fire('pointermove', p);
      fire('pointerup', pts[pts.length - 1]);
    }, [type, y]);
  await send('touch', 470);
  expect(await page.evaluate(() => window.__ws.strokes().length)).toBe(1);
  await send('pen', 760);
  await send('touch', 300);
  expect(await page.evaluate(() => window.__ws.strokes().length)).toBe(2);
});

test('portrait: markers move below the sheet, and the sheet fits', async ({ page }) => {
  await page.setViewportSize({ width: 834, height: 1194 });
  await open(page, 'L', 0);
  const rail = await page.locator('#rail').boundingBox();
  const sheet = await page.locator('#sheet').boundingBox();
  expect(rail.y).toBeGreaterThan(sheet.y + sheet.height - 1);
  expect(sheet.x).toBeGreaterThanOrEqual(0);
  expect(sheet.x + sheet.width).toBeLessThanOrEqual(834);
});
