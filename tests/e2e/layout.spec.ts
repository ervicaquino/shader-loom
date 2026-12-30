import { expect, test, type Page } from '@playwright/test';

async function checkControls(page: Page, selector: string, mobile: boolean) {
  const problems = await page.locator(selector).evaluateAll((elements, touch) => {
    const issues: string[] = [];
    const visible = elements.filter(el => el.getClientRects().length);
    for (const [index, el] of visible.entries()) {
      const box = el.getBoundingClientRect();
      const name = el.getAttribute('aria-label') || el.textContent?.trim();
      if (box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight) {
        issues.push(`${name} outside viewport`);
      }
      if (touch && (box.width < 44 || box.height < 44)) issues.push(`${name} too small`);
      // Sockets protrude past the card border by design. Check text within each card.
      const labels = el.matches('[data-node-card]')
        ? [...el.querySelectorAll('.sl-node-title, .sl-port-label, .sl-param-row, select')]
        : [el];
      if (labels.some(label => label.scrollWidth > label.clientWidth + 1)) issues.push(`${name} clipped`);
      for (const other of visible.slice(index + 1)) {
        const r = other.getBoundingClientRect();
        if (r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top) {
          issues.push(`${name} overlaps ${other.textContent}`);
        }
      }
    }
    if (document.documentElement.scrollWidth > innerWidth) issues.push('horizontal overflow');
    return issues;
  }, mobile);
  expect(problems).toEqual([]);
}

test('studio keeps the preview clear and all default nodes reachable', async ({ page, isMobile }) => {
  await page.setViewportSize(isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 });
  await page.goto('/');
  const preset = page.getByTestId('preset-select');
  await expect(preset).toHaveValue('bioluminescent-voronoi-reef');
  await expect(page.locator('a.sl-back-link')).toHaveCount(1);
  await expect(page.getByTestId('open-export-modal-btn')).toBeInViewport({ ratio: 1 });
  const controls = 'header button, header a, header select, .sl-viewport-pane button, canvas';
  await checkControls(page, controls, isMobile);
  await expect(page.getByTestId('copy-three-btn')).toHaveText('Copy Three.js');

  if (isMobile) {
    // Measure native select text rather than relying on document overflow.
    const fits = await preset.evaluate((select: HTMLSelectElement) => {
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.font = getComputedStyle(select).font;
      return [...select.options].every(o => ctx.measureText(o.text).width + 48 <= select.clientWidth);
    });
    expect(fits).toBe(true);
    await page.getByRole('button', { name: 'Nodes', exact: true }).click();
    await expect(page.locator('summary')).toHaveCount(9);
    const targets = await page.locator('summary').evaluateAll(items => items.map(item => {
      const box = item.getBoundingClientRect();
      return box.width >= 44 && box.height >= 44 && parseFloat(getComputedStyle(item).fontSize) >= 16;
    }));
    expect(targets.every(Boolean)).toBe(true);
    await expect(page.locator('canvas')).toBeInViewport({ ratio: 1 });
    await expect(page.getByTestId('node-graph-canvas')).toHaveCount(0);
    const slider = page.getByRole('slider').first();
    const previous = await slider.inputValue();
    await slider.press('ArrowRight');
    await expect(slider).not.toHaveValue(previous);
    await checkControls(page, 'header button, header a, header select, canvas, details[open] input[type=range]', true);
    const output = page.locator('details[data-node-kind="output"]');
    await output.locator('summary').click();
    const input = output.locator('select[data-port-id]').first();
    const connection = await input.inputValue();
    expect(connection).toBeTruthy();
    await input.selectOption('');
    await expect(input).toHaveValue('');
    await input.selectOption(connection);
    await expect(input).toHaveValue(connection);
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
  } else {
    const cards = page.locator('[data-node-card]');
    await expect(cards).toHaveCount(9);
    await expect.poll(() => cards.evaluateAll(nodes => {
      const canvas = document.querySelector('.sl-graph-canvas')!.getBoundingClientRect();
      return nodes.every(node => {
        const rect = node.getBoundingClientRect();
        const scale = rect.width / (node as HTMLElement).offsetWidth;
        const labels = node.querySelectorAll('.sl-node-title, .sl-port-label, .sl-param-row, code, select');
        return rect.left >= canvas.left && rect.top >= canvas.top && rect.right <= canvas.right &&
          rect.bottom <= canvas.bottom && [...labels].every(label =>
            parseFloat(getComputedStyle(label).fontSize) * scale >= 12);
      });
    })).toBe(true);
    await checkControls(page, '[data-node-card], .sl-zoom-controls, .sl-port-legend', false);
    await expect(page.locator('.sl-node-tag:visible, .sl-port-badge:visible')).toHaveCount(0);
  }

  await page.getByTestId('open-export-modal-btn').click();
  await expect(page.getByRole('button', { name: 'Copy to Clipboard' })).toBeInViewport();
  await checkControls(page, 'dialog button', isMobile);
  await page.getByRole('tab', { name: /JSON/ }).click();
  await checkControls(page, 'dialog button', isMobile);
  const draft = page.locator('textarea');
  const json = await draft.inputValue();
  await draft.fill('{');
  await page.locator('dialog .sl-modal-footer .is-primary').click();
  await expect(page.getByRole('alert')).toBeInViewport();
  await draft.fill(json);
  await page.locator('dialog .sl-modal-footer .is-primary').click();
  await expect(page.locator('dialog [role=status]')).toBeInViewport();
  await page.getByRole('button', { name: 'Close export dialog' }).click();
  await expect(preset).toHaveValue('');
  await preset.selectOption('iridescent-liquid-chrome');
  await expect(preset).toHaveValue('iridescent-liquid-chrome');
});
