const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = 'dist/apps/web';
const startup = JSON.parse(execFileSync(process.execPath, ['scripts/validate-startup-bundle.js'], {
  cwd: __dirname, encoding: 'utf8',
}));

// Rollup can split a feature into many chunks. Count each containing chunk
// once per feature, including any code shared with other consumers.
const report = fs.readFileSync(path.join(__dirname, root, 'stats.html'), 'utf8');
const data = report.split('const data = ')[1]?.split(';\n')[0];
if (!data) throw new Error('Missing Rollup visualizer module data. Rebuild Web.');
const modules = Object.values(JSON.parse(data).nodeMetas);

function featureChunks(pattern) {
  const files = new Set();
  for (const { id, moduleParts } of modules) {
    if (!pattern.test(id)) continue;
    for (const file of Object.keys(moduleParts)) {
      if (file.endsWith('.js')) files.add(file);
    }
  }
  if (!files.size) throw new Error('No JS chunks matched ' + pattern);
  return [...files].map(file => root + '/' + file);
}

function budget(name, files, limit) {
  return { name, path: files, limit, gzip: true, running: false };
}

module.exports = [
  budget('Startup App', startup.entryDependencyGraph.map(file => root + '/' + file), '820 kB'),
  budget('Startup Runtime', root + '/assets/startup-runtime-*.js', '5 kB'),
  budget('AI Chat', featureChunks(/\/(?:components\/chat-drawer\/|hooks\/useChatHandler|services\/chat-(?:storage-)?service)/), '1 MB'),
  budget('Diagram Engines', root + '/assets/diagram-engines-*.js', '950 kB'),
  budget('Office Data', root + '/assets/office-data-*.js', '300 kB'),
  budget('Editor Engines', featureChunks(/\/node_modules\/(?:@milkdown\/|@codemirror\/|@lezer\/|prosemirror-|katex\/)/), '870 kB'),
  budget('Media Viewer', root + '/assets/media-viewer-*.js', '20 kB'),
];
