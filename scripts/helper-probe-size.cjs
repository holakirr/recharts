const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { brotliCompressSync } = require('node:zlib');
const consumer = path.join(process.env.RUNNER_TEMP, 'consumer');
const requireConsumer = createRequire(path.join(consumer, 'node_modules/@size-limit/esbuild/package.json'));
const { build } = requireConsumer('esbuild');
const mode = process.argv[2];
const charts = path.join(consumer, 'packages/charts/dist/index.js');
const upstream = path.join(consumer, 'node_modules/recharts');
if (mode !== 'published') {
  fs.rmSync(path.join(upstream, 'es6'), { recursive: true, force: true });
  fs.cpSync('es6', path.join(upstream, 'es6'), { recursive: true });
}
if (mode === 'candidate') {
  fs.cpSync('node_modules/@babel/runtime', path.join(consumer, 'node_modules/@babel/runtime'), { recursive: true });
}
(async () => {
  const result = {};
  const temp = path.join(consumer, '.tmp/helper-probe');
  fs.mkdirSync(temp, { recursive: true });
  for (const [name, selection, expression] of [['full', '* as all', 'all'], ['bar', '{ BarChart }', 'BarChart']]) {
    const entry = path.join(temp, `${name}.js`);
    fs.writeFileSync(entry, `import ${selection} from ${JSON.stringify(charts)}; console.log(${expression});`);
    const output = await build({ entryPoints: [entry], bundle: true, minify: true, treeShaking: true,
      external: ['react', 'react-dom', '@holakirr/snow-ui'], write: false, metafile: true });
    const bytes = output.outputFiles[0].contents;
    result[name] = { raw: bytes.length, brotli: brotliCompressSync(bytes).length };
    fs.writeFileSync(`helper-probe-${mode}-${name}-meta.json`, JSON.stringify(output.metafile));
  }
  fs.writeFileSync(`helper-probe-${mode}.json`, JSON.stringify(result, null, 2));
  console.log(mode, result);
})().catch(error => { console.error(error); process.exitCode = 1; });
