const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const { execFileSync } = require('node:child_process');
const { build } = require('esbuild');
const acorn = require('acorn');
const { chromium, expect } = require('@playwright/test');

(async () => {
  const root = path.join(process.env.RUNNER_TEMP, 'helper-production-fixture');
  fs.mkdirSync(root, { recursive: true });
  const candidate = path.resolve('.candidate/recharts-3.11.3.tgz');
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({
    name: 'helper-production-fixture', private: true,
    dependencies: { recharts: `file:${candidate}`, react: '18.3.1', 'react-dom': '18.3.1',
      'react-is': '18.3.1', '@babel/runtime': '7.26.10' },
  }, null, 2));
  execFileSync('npm', ['install', '--omit=dev', '--ignore-scripts'], { cwd: root, stdio: 'inherit' });
  const fixtureRequire = createRequire(path.join(root, 'package.json'));
  assert.equal(fixtureRequire('@babel/runtime/package.json').version, '7.26.10');
  const api = fixtureRequire('recharts');
  const imported = await import(pathToFileURL(fixtureRequire.resolve('recharts')).href);
  for (const name of ['ComposedChart', 'Bar', 'Line', 'Area', 'Tooltip', 'Legend', 'usePlotArea', 'ResponsiveContainer']) {
    if (name === 'usePlotArea') assert.equal(typeof api[name], 'function', name);
    else assert.ok(fixtureRequire('react-is').isValidElementType(api[name]), name);
    assert.equal(imported[name], api[name], `${name} canonical Node identity`);
  }
  const React = fixtureRequire('react');
  const server = fixtureRequire('react-dom/server');
  const markup = server.renderToString(React.createElement(api.ComposedChart, {
    width: 640, height: 360, data: [{ name: 'A', uv: 2, pv: 3 }],
  }, React.createElement(api.XAxis, { dataKey: 'name' }), React.createElement(api.YAxis),
  React.createElement(api.Bar, { dataKey: 'pv', isAnimationActive: false }),
  React.createElement(api.Line, { dataKey: 'uv', isAnimationActive: false })));
  assert.match(markup, /recharts-wrapper/);

  const packageRoot = path.dirname(fixtureRequire.resolve('recharts/package.json'));
  const runtimeRoot = path.dirname(fixtureRequire.resolve('@babel/runtime/package.json'));
  const helpers = new Set();
  for (const folder of ['es6', 'lib']) {
    for (const file of fs.readdirSync(path.join(packageRoot, folder), { recursive: true })) {
      if (!file.endsWith('.js')) continue;
      const text = fs.readFileSync(path.join(packageRoot, folder, file), 'utf8');
      for (const match of text.matchAll(/['"](@babel\/runtime\/helpers\/[^'"]+)['"]/g)) helpers.add(match[1]);
    }
  }
  assert.ok(helpers.size > 0);
  for (const helper of helpers) {
    const cjs = fixtureRequire.resolve(helper);
    acorn.parse(fs.readFileSync(cjs, 'utf8'), { ecmaVersion: 2015, sourceType: 'script' });
    const esm = path.join(runtimeRoot, 'helpers/esm', `${path.basename(helper)}.js`);
    assert.ok(fs.existsSync(esm), helper);
    acorn.parse(fs.readFileSync(esm, 'utf8'), { ecmaVersion: 2015, sourceType: 'module' });
  }
  fs.copyFileSync(path.join(__dirname, 'helper-fixture-app.jsx'), path.join(root, 'app.jsx'));
  fs.writeFileSync(path.join(root, 'esm.jsx'), `
    import React from 'react'; import {createRoot} from 'react-dom/client';
    import * as api from 'recharts'; import {createApp} from './app.jsx';
    globalThis.fixtureApi = api;
    createRoot(document.getElementById('root')).render(React.createElement(createApp(React, api)));
  `);
  fs.writeFileSync(path.join(root, 'globals.js'), `
    import React from 'react'; import * as ReactDOM from 'react-dom'; import * as ReactIs from 'react-is';
    Object.assign(globalThis, {React, ReactDOM, ReactIs});
  `);
  fs.writeFileSync(path.join(root, 'umd.jsx'), `
    import {createApp} from './app.jsx';
    const {React,ReactDOM,Recharts} = globalThis;
    globalThis.fixtureApi = Recharts;
    ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(createApp(React,Recharts)));
  `);
  const graph = await build({ absWorkingDir: root, entryPoints: ['esm.jsx'], outfile: 'esm.js', bundle: true,
    minify: true, metafile: true, define: { 'process.env.NODE_ENV': '"production"' } });
  const libraryInputs = Object.keys(graph.metafile.inputs).filter(name => name.includes('node_modules/recharts/'));
  assert.ok(libraryInputs.length > 0);
  assert.ok(libraryInputs.every(name => name.startsWith('node_modules/recharts/es6/')));
  assert.equal(libraryInputs.filter(name => name.endsWith('/context/chartLayoutContext.js')).length, 1);
  for (const entry of ['globals.js', 'umd.jsx']) {
    await build({ absWorkingDir: root, entryPoints: [entry], outfile: `${entry}.bundle.js`, bundle: true,
      minify: true, define: { 'process.env.NODE_ENV': '"production"' } });
  }
  const result = { runtime: '7.26.10', node: process.version, helpers: helpers.size,
    canonicalNodeIdentity: true, helperSyntax: 'ES2015', ssr: true, browser: [] };
  const browser = await chromium.launch();
  try {
    for (const mode of ['esm', 'umd']) {
      const html = path.join(root, `${mode}.html`);
      const scripts = mode === 'esm' ? ['esm.js'] : ['globals.js.bundle.js',
        pathToFileURL(path.join(packageRoot, 'umd/Recharts.js')).href, 'umd.jsx.bundle.js'];
      fs.writeFileSync(html, `<html><body><div id="root"></div>${scripts.map(src => `<script src="${src}"></script>`).join('')}</body></html>`);
      const page = await browser.newPage({ viewport: { width: 1000, height: 700 } });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(pathToFileURL(html).href);
      await expect(page.locator('[data-testid="plot-probe"]')).toHaveAttribute('data-ready', 'yes');
      await expect(page.locator('.recharts-line-curve')).toBeVisible();
      await expect(page.locator('.recharts-area-area')).toBeVisible();
      const bars = page.locator('.recharts-bar-rectangle');
      assert.ok(await bars.count() > 0);
      const box = await bars.first().boundingBox();
      assert.ok(box);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await expect(page.locator('.recharts-tooltip-wrapper')).toBeVisible();
      const legend = page.locator('.recharts-legend-item').filter({ hasText: 'pv' });
      await legend.click();
      await expect(bars).toHaveCount(0);
      await legend.click();
      await expect(bars.first()).toBeVisible();
      const names = await page.evaluate(() => Object.keys(globalThis.fixtureApi).sort());
      assert.deepEqual(names, Object.keys(api).sort(), `${mode} public exports`);
      if (mode === 'umd') assert.equal(await page.evaluate(() => typeof globalThis.babelRuntime), 'undefined');
      assert.deepEqual(errors, [], `${mode} browser errors`);
      result.browser.push({ mode, composition: true, plotContext: true, tooltip: true, legendToggle: true });
      await page.close();
    }
  } finally { await browser.close(); }
  fs.writeFileSync(path.join(process.env.RUNNER_TEMP, 'production-smoke.json'), JSON.stringify(result, null, 2));
  console.log(result);
})().catch(error => { console.error(error); process.exitCode = 1; });
