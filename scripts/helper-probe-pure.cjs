const fs = require('node:fs');
const path = require('node:path');
const changed = [];
for (const name of fs.readdirSync('es6', { recursive: true })) {
  if (!name.endsWith('.js')) continue;
  const file = path.join('es6', name);
  const original = fs.readFileSync(file, 'utf8');
  let count = 0;
  const text = original.replace(/(^|\n)((?:export )?(?:var|const|let) \w+ = )createSelector\(/g, (_, prefix, statement) => {
    count += 1;
    return `${prefix}${statement}/*#__PURE__*/createSelector(`;
  });
  if (count) {
    fs.writeFileSync(file, text);
    changed.push({ file: name, count });
  }
}
fs.writeFileSync('helper-probe-pure-calls.json', JSON.stringify(changed, null, 2));
console.log(changed);
