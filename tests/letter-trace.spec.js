// Regression tests for Letter Tracing (letter-trace/index.html).
const { test, expect } = require('./fixtures');

const URL = '/letter-trace/';
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

/** Points along stroke k, in page coordinates (x,y) and letter units (ux,uy). */
async function stroke(page, k, n = 40) {
  return page.evaluate(([k, n]) => {
    const svg = document.getElementById('pad'), m = svg.getScreenCTM();
    const p = document.querySelectorAll('.prog')[k], L = p.getTotalLength(), pts = [];
    for (let i = 0; i <= n; i++) {
      const q = p.getPointAtLength((L * i) / n);
      pts.push({ x: q.x * m.a + m.e, y: q.y * m.d + m.f, ux: q.x, uy: q.y });
    }
    return { pts, scale: m.a };
  }, [k, n]);
}

/** Letter units → page coordinates. */
async function toPage(page, ux, uy) {
  return page.evaluate(([ux, uy]) => {
    const m = document.getElementById('pad').getScreenCTM();
    return { x: ux * m.a + m.e, y: uy * m.d + m.f };
  }, [ux, uy]);
}

async function trace(page, pts, dx = 0, dy = 0) {
  await page.mouse.move(pts[0].x + dx, pts[0].y + dy);
  await page.mouse.down();
  for (const p of pts.slice(1)) await page.mouse.move(p.x + dx, p.y + dy);
  await page.mouse.up();
}

/** How much of stroke k is filled in, 0..1. */
const filled = (page, k) =>
  page.evaluate((k) => {
    const p = document.querySelectorAll('.prog')[k];
    return 1 - parseFloat(p.style.strokeDashoffset) / parseFloat(p.style.strokeDasharray);
  }, k);

async function traceWholeLetter(page) {
  const n = await page.locator('.prog').count();
  for (let k = 0; k < n; k++) await trace(page, (await stroke(page, k)).pts);
}

/** Send stylus or finger input as real pointer events, so pointerType is set. */
async function pointerTrace(page, pts, type) {
  await page.evaluate(({ pts, type }) => {
    const pad = document.getElementById('pad');
    const fire = (t, p) =>
      pad.dispatchEvent(new PointerEvent(t, { pointerId: type === 'pen' ? 7 : 9, pointerType: type, isPrimary: true, clientX: p.x, clientY: p.y, bubbles: true, cancelable: true }));
    fire('pointerdown', pts[0]);
    for (const p of pts.slice(1)) fire('pointermove', p);
    fire('pointerup', pts[pts.length - 1]);
  }, { pts, type });
}

const letterDone = (page) => page.locator('#next.ready');
const currentStep = (page) => page.locator('#pad .num');

test.beforeEach(async ({ page }) => {
  await page.goto(URL);
  await expect(page.locator('.prog').first()).toBeAttached();
});

test('opens on uppercase A with the apple card', async ({ page }) => {
  await expect(page.locator('#abc .b')).toHaveCount(26);
  await expect(page.getByRole('button', { name: 'Both' })).toHaveClass(/on/);
  await expect(page.locator('.prog')).toHaveCount(3);
  await expect(page.locator('#phrase')).toHaveText('A is for');
  await expect(page.locator('#word')).toHaveText('Apple');
  await expect(page.locator('#word b')).toHaveText('A');
  await expect(currentStep(page)).toHaveText('1');
  await expect(letterDone(page)).toHaveCount(0);
});

for (const [mode, label] of [['U', 'Uppercase'], ['l', 'Lowercase']]) {
  test(`every ${label.toLowerCase()} letter can be traced from start to finish`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.getByRole('button', { name: label, exact: true }).click();
    for (let i = 0; i < 26; i++) {
      const ch = mode === 'U' ? ABC[i] : ABC[i].toLowerCase();
      await page.getByRole('button', { name: `Letter ${ABC[i]}` }).click();
      await expect(page.locator('#phrase'), ch).toContainText(ch);
      // Stroke guides stay on the page: inside the viewBox and on the ruled lines.
      const n = await page.locator('.prog').count();
      expect(n, `${ch} has strokes`).toBeGreaterThan(0);
      for (let k = 0; k < n; k++) {
        for (const p of (await stroke(page, k)).pts) {
          expect(p.ux, `${ch} stroke ${k + 1} x`).toBeGreaterThanOrEqual(0);
          expect(p.ux).toBeLessThanOrEqual(100);
          expect(p.uy, `${ch} stroke ${k + 1} y`).toBeGreaterThanOrEqual(-5);
          expect(p.uy).toBeLessThanOrEqual(146);
        }
      }
      await traceWholeLetter(page);
      await expect(letterDone(page), `${ch} should complete`).toHaveCount(1);
    }
    // Every letter in the strip shows progress.
    await expect(page.locator('#abc .b.half')).toHaveCount(26);
  });
}

test('tracing a little off-center still counts', async ({ page }) => {
  const { pts, scale } = await stroke(page, 0);
  await trace(page, pts, 7 * scale, 0); // 7 letter units right of the center line, inside the lane
  expect(await filled(page, 0)).toBe(1);
  await expect(currentStep(page)).toHaveText('2');
});

test('scribbling outside the lane does not count and fades away', async ({ page }) => {
  const scribble = [];
  for (let i = 0; i <= 20; i++) scribble.push(await toPage(page, 2 + i * 4, 135 + (i % 2) * 6));
  await trace(page, scribble);
  for (let k = 0; k < 3; k++) expect(await filled(page, k)).toBe(0);
  await expect(page.locator('.ink.off.fade').first()).toBeAttached();
  await expect(letterDone(page)).toHaveCount(0);
});

test('strokes must be traced in order', async ({ page }) => {
  await page.getByRole('button', { name: 'Letter H' }).click();
  await trace(page, (await stroke(page, 2)).pts); // the crossbar before the two downstrokes
  for (let k = 0; k < 3; k++) expect(await filled(page, k)).toBe(0);
  await expect(currentStep(page)).toHaveText('1');
});

test('tracing a stroke backwards does not complete it', async ({ page }) => {
  await page.getByRole('button', { name: 'Letter L' }).click();
  await trace(page, (await stroke(page, 0)).pts.reverse());
  expect(await filled(page, 0)).toBe(0);
  await expect(letterDone(page)).toHaveCount(0);
});

test('a partly traced stroke can be picked up where it left off', async ({ page }) => {
  await page.getByRole('button', { name: 'Letter I' }).click();
  const { pts } = await stroke(page, 0);
  await trace(page, pts.slice(0, 21));
  const half = await filled(page, 0);
  expect(half).toBeGreaterThan(0.35);
  expect(half).toBeLessThan(0.7);
  await trace(page, pts.slice(19));
  expect(await filled(page, 0)).toBe(1);
});

test('the dot on lowercase i is a single tap', async ({ page }) => {
  await page.getByRole('button', { name: 'Lowercase', exact: true }).click();
  await page.getByRole('button', { name: 'Letter I' }).click();
  await trace(page, (await stroke(page, 0)).pts);
  await expect(letterDone(page)).toHaveCount(0);
  const dot = (await stroke(page, 1)).pts[0];
  await page.mouse.click(dot.x, dot.y);
  await expect(letterDone(page)).toHaveCount(1);
});

test('"Both" mode goes A → a → B, and back from A wraps to z', async ({ page }) => {
  const next = page.getByRole('button', { name: 'Next letter' });
  await next.click();
  await expect(page.locator('#phrase')).toHaveText('a is for');
  await expect(page.locator('#word')).toHaveText('apple');
  await next.click();
  await expect(page.locator('#phrase')).toHaveText('B is for');
  await page.getByRole('button', { name: 'Previous letter' }).click();
  await page.getByRole('button', { name: 'Previous letter' }).click();
  await page.getByRole('button', { name: 'Previous letter' }).click();
  await expect(page.locator('#phrase')).toHaveText('z is for');
});

test('X uses "Fox" and highlights the x', async ({ page }) => {
  await page.getByRole('button', { name: 'Letter X' }).click();
  await expect(page.locator('#phrase')).toHaveText('X is in');
  await expect(page.locator('#word')).toHaveText('Fox');
  await expect(page.locator('#word b')).toHaveText('x');
  await page.getByRole('button', { name: 'Lowercase', exact: true }).click();
  await expect(page.locator('#phrase')).toHaveText('x is in');
  await expect(page.locator('#word')).toHaveText('fox');
});

test('a back-and-forth scrub along a stroke only counts the forward part', async ({ page }) => {
  await page.getByRole('button', { name: 'Letter L' }).click();
  const { pts } = await stroke(page, 0);
  await trace(page, [...pts.slice(0, 11), ...pts.slice(0, 11).reverse()]);
  const f = await filled(page, 0);
  expect(f).toBeGreaterThan(0.15);
  expect(f).toBeLessThan(0.35);
});

test('each letter shows its own sight words', async ({ page }) => {
  await page.getByRole('button', { name: 'Letter B' }).click();
  await expect(page.locator('#sight button')).toHaveText(['big', 'blue', 'be']);
  await page.getByRole('button', { name: 'Letter Z' }).click();
  await expect(page.locator('#sight button')).toHaveText(['zoo', 'zip']);
});

test('"Again" clears a finished letter', async ({ page }) => {
  await traceWholeLetter(page);
  await expect(letterDone(page)).toHaveCount(1);
  await page.getByRole('button', { name: 'Trace again' }).click();
  await expect(letterDone(page)).toHaveCount(0);
  expect(await filled(page, 0)).toBe(0);
  await expect(currentStep(page)).toHaveText('1');
});

test('once the stylus is used, finger and palm touches are ignored', async ({ page }) => {
  // Before any stylus input, a finger works.
  await pointerTrace(page, (await stroke(page, 0)).pts, 'touch');
  expect(await filled(page, 0)).toBe(1);
  await pointerTrace(page, (await stroke(page, 1)).pts, 'pen');
  expect(await filled(page, 1)).toBe(1);
  // Now a finger (or resting palm) does nothing...
  await pointerTrace(page, (await stroke(page, 2)).pts, 'touch');
  expect(await filled(page, 2)).toBe(0);
  // ...and the stylus still works.
  await pointerTrace(page, (await stroke(page, 2)).pts, 'pen');
  await expect(letterDone(page)).toHaveCount(1);
});

test('progress and mode survive a reload', async ({ page }) => {
  await traceWholeLetter(page);
  await page.getByRole('button', { name: 'Uppercase', exact: true }).click();
  await page.reload();
  await expect(page.locator('[data-i="0"]')).toHaveClass(/half/);
  await expect(page.locator('[data-i="1"]')).not.toHaveClass(/half|done/);
  await expect(page.getByRole('button', { name: 'Uppercase', exact: true })).toHaveClass(/on/);
});

test.describe('in iPad portrait', () => {
  test.use({ viewport: { width: 820, height: 1180 } });

  test('the letter and the word card both fit on screen', async ({ page }) => {
    const pad = await page.locator('#padwrap').boundingBox();
    const card = await page.locator('#card').boundingBox();
    expect(card.y).toBeGreaterThanOrEqual(pad.y + pad.height - 1);
    expect(card.y + card.height).toBeLessThanOrEqual(1180);
    await traceWholeLetter(page);
    await expect(letterDone(page)).toHaveCount(1);
  });
});
