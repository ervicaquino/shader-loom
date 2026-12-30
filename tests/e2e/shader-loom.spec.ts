import { expect, test } from '@playwright/test';

test.describe('ShaderLoom Studio E2E Verification', () => {
  test('renders live WebGL2 studio, presets, node editing, exports, and SEO with zero errors and zero overflow', async ({
    page,
    request,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.goto('/');

    // 1. SEO Hygiene & robots.txt
    const canonical = await page
      .locator('link[rel="canonical"]')
      .getAttribute('href');
    expect(canonical).toBe('https://shader-loom.erviclabs.com/');

    const ogTitle = await page
      .locator('meta[property="og:title"]')
      .getAttribute('content');
    expect(ogTitle).toContain('ShaderLoom');

    const ogDesc = await page
      .locator('meta[property="og:description"]')
      .getAttribute('content');
    expect(ogDesc?.length).toBeGreaterThan(30);

    const robotsRes = await request.get('/robots.txt');
    expect(robotsRes.status()).toBe(200);
    expect(await robotsRes.text()).toContain('Allow: /');

    // 2. Top bar Ervic Labs back link & distinct palette check (no #f7bd3e)
    const backLink = page.getByTestId('ervic-labs-link');
    await expect(backLink).toBeVisible();
    await expect(backLink).toHaveText('← Ervic Labs');
    await expect(backLink).toHaveAttribute('href', 'https://erviclabs.com');

    const hasForbiddenMustard = await page.evaluate(() => {
      const html = document.documentElement.outerHTML.toLowerCase();
      return html.includes('#f7bd3e') || html.includes('247, 189, 62');
    });
    expect(hasForbiddenMustard).toBe(false);

    // 3. Zero horizontal or page overflow check
    const checkNoOverflow = async () => {
      const metrics = await page.evaluate(() => ({
        innerW: window.innerWidth,
        innerH: window.innerHeight,
        docScrollW: document.documentElement.scrollWidth,
        bodyScrollW: document.body.scrollWidth,
        docScrollH: document.documentElement.scrollHeight,
      }));
      expect(metrics.docScrollW).toBeLessThanOrEqual(metrics.innerW);
      expect(metrics.bodyScrollW).toBeLessThanOrEqual(metrics.innerW);
      expect(metrics.docScrollH).toBeLessThanOrEqual(metrics.innerH + 1);
    };
    await checkNoOverflow();

    // 4. WebGL2 live viewport, mode switching, pause/play, and presets
    await expect(page.getByTestId('compiler-status')).toHaveText('Ready');
    const canvas = page.getByTestId('webgl2-canvas');
    await expect(canvas).toBeVisible();

    // Verify WebGL2 canvas produced a valid non-empty PNG image
    const snapshotLen = await page.evaluate(() => {
      const c = document.querySelector(
        '[data-testid="webgl2-canvas"]'
      ) as HTMLCanvasElement | null;
      return c ? c.toDataURL('image/png').length : 0;
    });
    expect(snapshotLen).toBeGreaterThan(200);

    // Switch 2D/3D modes
    await page.getByTestId('mode-2d-quad').click();
    await page.getByTestId('mode-3d-torus').click();
    await page.getByTestId('mode-3d-plane').click();
    await page.getByTestId('mode-3d-sphere').click();

    // Pause and resume time
    const playPause = page.getByTestId('play-pause-btn');
    await playPause.click();
    await expect(page.getByTestId('fps-readout')).toContainText('PAUSED');
    await playPause.click();

    // Cycle through curated presets + randomize seed
    const presetSelect = page.getByTestId('preset-select');
    for (const presetId of [
      'iridescent-liquid-chrome',
      'bioluminescent-voronoi-reef',
      'retro-crt-plasma-synth',
      'procedural-marble-gold-vein',
      'cosmic-nebula-warp',
    ]) {
      await presetSelect.selectOption(presetId);
      await expect(page.getByTestId('compiler-status')).toHaveText(
        'Ready'
      );
    }

    await page.getByTestId('randomize-seed-btn').click();
    await checkNoOverflow();

    // 5. Add a node from palette, wire it via tap-connect, and test live GLSL diagnostics
    const mobile = test.info().project.name === 'mobile';
    if (mobile) await page.getByRole('button', { name: 'Nodes', exact: true }).click();
    await page.getByTestId('toggle-palette-btn').click();
    await expect(page.getByTestId('node-palette-shelf')).toBeVisible();
    await page.getByRole('button', { name: 'Math & Ops' }).click();
    await page.getByTestId('add-node-custom_expr').click();

    const customNode = page.locator('[data-node-kind="custom_expr"]').first();
    await expect(customNode).toBeVisible();

    // Wire Custom GLSL Expr output -> Output node roughness input
    if (mobile) {
      const output = page.locator('details[data-node-kind="output"]');
      await output.locator('summary').click();
      const roughness = output.locator('select[data-port-id="roughness"]');
      const source = await customNode.getAttribute('data-node-id');
      await roughness.selectOption(JSON.stringify([source, 'outVal']));
    } else {
      await customNode.locator('[data-port-dir="output"][data-port-id="outVal"]').click({ force: true });
      await page
        .locator('[data-node-kind="output"] [data-port-dir="input"][data-port-id="roughness"]')
        .click({ force: true });
    }

    // Inject invalid GLSL syntax to confirm instant live diagnostics, then fix it
    const exprInput = customNode.locator('input.sl-code-input');
    await exprInput.fill('broken_glsl_symbol(x)');
    await expect(page.getByTestId('glsl-diagnostics')).toBeVisible();
    await expect(page.getByTestId('compiler-status')).toHaveText('GLSL ERR');

    await exprInput.fill('sin(x * 3.14159) * 0.5 + 0.5');
    await expect(page.getByTestId('compiler-status')).toHaveText('Ready');

    // 6. Export modal (Standalone GLSL, Three.js ShaderMaterial, JSON Graph)
    await page.getByTestId('open-export-modal-btn').click();
    const codeViewer = page.getByTestId('live-code-viewer');
    await expect(codeViewer).toBeVisible();
    await expect(codeViewer).toContainText('#version 300 es');

    await page.getByRole('tab', { name: 'Three.js ShaderMaterial' }).click();
    await expect(codeViewer).toContainText('new THREE.ShaderMaterial');

    await page.getByRole('tab', { name: 'Save / Load JSON Graph' }).click();
    await checkNoOverflow();

    await page.getByRole('button', { name: 'Close export dialog' }).click();

    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
