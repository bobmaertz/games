// Regression tests for Jelly Puzzles (jelly-puzzles/index.html).
const { test, expect } = require('./fixtures');

const URL = '/jelly-puzzles/';
const LEVELS = [
  { label: '6 pieces', n: 6, cols: 3 },
  { label: '12 pieces', n: 12, cols: 4 },
  { label: '20 pieces', n: 20, cols: 5 },
  { label: '40 pieces', n: 40, cols: 8 },
];

const piece = (page, c, r) => page.locator(`.pc[data-c="${c}"][data-r="${r}"]`);
const lockedCount = (page) => page.locator('.pc.lock').count();

/** Center of a board slot, in page coordinates. */
async function slotCenter(page, c, r) {
  const cols = await page.evaluate(() => Math.max(...[...document.querySelectorAll('.pc')].map((p) => +p.dataset.c)) + 1);
  const box = await page.locator('#well .cell').nth(r * cols + c).boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** A point on the piece that is not covered by another piece, so a press really grabs it. */
async function grabPoint(loc) {
  return loc.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const fr = [0.5, 0.3, 0.7, 0.15, 0.85, 0.05, 0.95];
    for (const fy of fr) for (const fx of fr) {
      const x = r.left + r.width * fx, y = r.top + r.height * fy;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      if (document.elementFromPoint(x, y) === el) return { x, y, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
    }
    return null;
  });
}

/** Drag a piece so that its center lands on `to`. Returns false if the piece is fully covered. */
async function dragCenterTo(page, loc, to) {
  const g = await grabPoint(loc);
  if (!g) return false;
  await page.mouse.move(g.x, g.y);
  await page.mouse.down();
  await page.mouse.move(g.x + (to.x - g.cx), g.y + (to.y - g.cy), { steps: 12 });
  await page.mouse.up();
  return true;
}

/** Wait until the jelly wobble has settled, then return the piece box. */
async function settledBox(loc) {
  let prev = null;
  await expect
    .poll(async () => {
      const b = await loc.boundingBox();
      const still = prev && Math.abs(b.x - prev.x) < 0.3 && Math.abs(b.width - prev.width) < 0.3;
      prev = b;
      return still;
    }, { intervals: [120], timeout: 4000 })
    .toBe(true);
  return prev;
}

async function solveAll(page) {
  for (let pass = 0; pass < 6; pass++) {
    // Read coordinates up front: locators for `.pc:not(.lock)` shift as pieces lock.
    const loose = await page.locator('.pc:not(.lock)').evaluateAll((els) => els.map((e) => [+e.dataset.c, +e.dataset.r]));
    if (!loose.length) return;
    for (const [c, r] of loose) {
      const p = piece(page, c, r);
      if (await dragCenterTo(page, p, await slotCenter(page, c, r))) await expect(p).toHaveClass(/lock/);
    }
  }
  expect(await page.locator('.pc:not(.lock)').count(), 'every piece should be placeable').toBe(0);
}

test.beforeEach(async ({ page }) => {
  await page.goto(URL);
  await expect(page.locator('.pc')).toHaveCount(6);
});

test('starts on the easy level with every piece loose and on screen', async ({ page }) => {
  await expect(page.locator('#well .cell')).toHaveCount(6);
  expect(await lockedCount(page)).toBe(0);
  await expect(page.locator('#ghost')).toHaveAttribute('src', /^data:image\//);
  const vp = page.viewportSize();
  for (const p of await page.locator('.pc').all()) {
    const b = await p.boundingBox();
    expect(b.x).toBeGreaterThanOrEqual(-2);
    expect(b.y).toBeGreaterThanOrEqual(-2);
    expect(b.x + b.width).toBeLessThanOrEqual(vp.width + 2);
    expect(b.y + b.height).toBeLessThanOrEqual(vp.height + 2);
  }
});

for (const L of LEVELS) {
  test(`level "${L.label}" builds ${L.n} pieces and slots`, async ({ page }) => {
    await page.getByRole('button', { name: L.label }).click();
    await expect(page.locator('.pc')).toHaveCount(L.n);
    await expect(page.locator('#well .cell')).toHaveCount(L.n);
    await expect(page.locator(`.pc[data-c="${L.cols - 1}"]`)).toHaveCount(L.n / L.cols);
  });
}

test('a piece dropped on its own slot locks and lines up exactly', async ({ page }) => {
  const p = piece(page, 1, 1);
  await dragCenterTo(page, p, await slotCenter(page, 1, 1));
  await expect(p).toHaveClass(/lock/);
  const b = await settledBox(p);
  const cell = await page.locator('#well .cell').nth(4).boundingBox();
  expect(Math.abs(b.x - cell.x)).toBeLessThan(2);
  expect(Math.abs(b.y - cell.y)).toBeLessThan(2);
});

test('a piece dropped near (not exactly on) its slot still snaps in', async ({ page }) => {
  const p = piece(page, 0, 0);
  const s = await slotCenter(page, 0, 0);
  const cell = await page.locator('#well .cell').first().boundingBox();
  await dragCenterTo(page, p, { x: s.x + cell.width * 0.25, y: s.y + cell.height * 0.2 });
  await expect(p).toHaveClass(/lock/);
});

test('a piece dropped on the wrong slot jiggles and stays loose', async ({ page }) => {
  const p = piece(page, 0, 0);
  await dragCenterTo(page, p, await slotCenter(page, 2, 1));
  await page.waitForTimeout(700);
  await expect(p).not.toHaveClass(/lock/);
  expect(await lockedCount(page)).toBe(0);
});

test('a piece dropped off the board stays loose', async ({ page }) => {
  const p = piece(page, 2, 0);
  const vp = page.viewportSize();
  await dragCenterTo(page, p, { x: vp.width - 120, y: vp.height - 120 });
  await page.waitForTimeout(400);
  await expect(p).not.toHaveClass(/lock/);
});

test('a locked piece cannot be dragged back out', async ({ page }) => {
  const p = piece(page, 0, 1);
  await dragCenterTo(page, p, await slotCenter(page, 0, 1));
  await expect(p).toHaveClass(/lock/);
  const before = await settledBox(p);
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  await page.mouse.down();
  await page.mouse.move(before.x + 300, before.y + 200, { steps: 8 });
  await page.mouse.up();
  const after = await settledBox(p);
  expect(Math.abs(after.x - before.x)).toBeLessThan(2);
  expect(Math.abs(after.y - before.y)).toBeLessThan(2);
});

test('finishing the puzzle celebrates, and "Next puzzle" moves to the next picture', async ({ page }) => {
  test.setTimeout(120_000); // full solve; slow when the suite runs in parallel
  await solveAll(page);
  await expect(page.locator('#win')).toHaveClass(/show/, { timeout: 5000 });
  await expect(page.locator('[data-p="0"]')).toHaveClass(/on/);
  await page.getByRole('button', { name: /Next puzzle/ }).click();
  await expect(page.locator('#win')).not.toHaveClass(/show/);
  await expect(page.locator('[data-p="1"]')).toHaveClass(/on/);
  await expect(page.locator('.pc')).toHaveCount(6);
  expect(await lockedCount(page)).toBe(0);
});

test('the hardest level can be fully solved', async ({ page }) => {
  test.setTimeout(120_000); // dozens of real drags; slow when the suite runs in parallel
  await page.getByRole('button', { name: '20 pieces' }).click();
  await solveAll(page);
  await expect(page.locator('#win')).toHaveClass(/show/, { timeout: 5000 });
});

test('picking a picture changes the image and restarts', async ({ page }) => {
  const first = await page.locator('#ghost').getAttribute('src');
  await dragCenterTo(page, piece(page, 0, 0), await slotCenter(page, 0, 0));
  await expect(page.locator('.pc.lock')).toHaveCount(1);
  await page.getByRole('button', { name: 'Picture 3' }).click();
  await expect(page.locator('#ghost')).not.toHaveAttribute('src', first);
  expect(await lockedCount(page)).toBe(0);
});

test('"Start over" unlocks every piece', async ({ page }) => {
  await dragCenterTo(page, piece(page, 1, 0), await slotCenter(page, 1, 0));
  await expect(page.locator('.pc.lock')).toHaveCount(1);
  await page.getByRole('button', { name: 'Start over' }).click();
  expect(await lockedCount(page)).toBe(0);
});

test('hint, sound, level and picture choices survive a reload', async ({ page }) => {
  await page.getByRole('button', { name: '12 pieces' }).click();
  await page.getByRole('button', { name: 'Picture 2' }).click();
  await page.getByRole('button', { name: 'Show picture hint' }).click();
  await page.getByRole('button', { name: 'Sound' }).click();
  await expect(page.locator('#well')).toHaveClass(/nopeek/);
  await page.reload();
  await expect(page.locator('.pc')).toHaveCount(12);
  await expect(page.locator('[data-p="1"]')).toHaveClass(/on/);
  await expect(page.locator('#well')).toHaveClass(/nopeek/);
  await expect(page.getByRole('button', { name: 'Sound' })).toHaveAttribute('aria-pressed', 'false');
});

test('locked pieces stay lined up after the screen rotates', async ({ page }) => {
  const p = piece(page, 2, 1);
  await dragCenterTo(page, p, await slotCenter(page, 2, 1));
  await expect(p).toHaveClass(/lock/);
  const vp = page.viewportSize();
  await page.setViewportSize({ width: vp.height, height: vp.width });
  const b = await settledBox(p);
  const cell = await page.locator('#well .cell').nth(5).boundingBox();
  expect(Math.abs(b.x - cell.x)).toBeLessThan(2);
  expect(Math.abs(b.y - cell.y)).toBeLessThan(2);
});

test('the 40-piece level can be fully solved', async ({ page }) => {
  test.setTimeout(120_000); // dozens of real drags; slow when the suite runs in parallel
  await page.getByRole('button', { name: '40 pieces' }).click();
  await solveAll(page);
  await expect(page.locator('#win')).toHaveClass(/show/, { timeout: 5000 });
});

test('"Start over" sits well away from the hint button', async ({ page }) => {
  const reset = await page.getByRole('button', { name: 'Start over' }).boundingBox();
  const peek = await page.getByRole('button', { name: 'Show picture hint' }).boundingBox();
  const gap = reset.x - (peek.x + peek.width);
  expect(gap).toBeGreaterThan(48);
});

test('pinch and ctrl-wheel zoom are blocked', async ({ page }) => {
  const blocked = await page.evaluate(() => {
    const w = new WheelEvent('wheel', { ctrlKey: true, deltaY: -50, cancelable: true, bubbles: true });
    document.body.dispatchEvent(w);
    const g = new Event('gesturestart', { cancelable: true, bubbles: true });
    document.body.dispatchEvent(g);
    return w.defaultPrevented && g.defaultPrevented;
  });
  expect(blocked).toBe(true);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 760 } });

  test('all 20 pieces and the whole board fit on screen', async ({ page }) => {
    await page.getByRole('button', { name: '20 pieces' }).click();
    const vp = page.viewportSize();
    const frame = await page.locator('#frame').boundingBox();
    expect(frame.x).toBeGreaterThanOrEqual(0);
    expect(frame.x + frame.width).toBeLessThanOrEqual(vp.width);
    for (const p of await page.locator('.pc').all()) {
      const b = await p.boundingBox();
      expect(b.x + b.width / 2).toBeGreaterThan(0);
      expect(b.x + b.width / 2).toBeLessThan(vp.width);
      expect(b.y + b.height / 2).toBeLessThan(vp.height);
    }
  });
});
