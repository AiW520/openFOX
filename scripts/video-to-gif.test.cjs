const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadConverter(failAt = -1) {
  const calls = [];
  const removed = [];
  const processMock = {
    execSync() { throw new Error('Shell execution is forbidden'); },
    execFileSync(file, args, options) {
      calls.push({ file, args: Array.from(args), options });
      if (calls.length === failAt) throw new Error('Simulated converter failure');
    },
  };
  const fsMock = { existsSync: () => true, mkdirSync() {}, unlinkSync: p => removed.push(p) };
  const context = vm.createContext({
    require(name) {
      if (name === 'child_process') return processMock;
      if (name === 'fs') return fsMock;
      if (name === 'path') return path;
      throw new Error(`Unexpected import: ${name}`);
    },
    console: { log() {}, error() {} },
  });
  const source = fs.readFileSync(path.join(__dirname, 'video-to-gif.js'), 'utf8');
  assert.match(source, /main\(\)\.catch\(console\.error\);\s*$/);
  vm.runInContext(source.replace(/main\(\)\.catch\(console\.error\);\s*$/, ''), context);
  return { context, calls, removed };
}

test('ffmpeg availability uses a direct executable call', () => {
  const { context, calls } = loadConverter();
  assert.equal(context.checkFfmpeg(), true);
  assert.equal(calls[0].file, 'ffmpeg');
  assert.deepEqual(calls[0].args, ['-version']);
});

test('paths and trim values remain arguments in both conversion passes', () => {
  const { context, calls, removed } = loadConverter();
  const input = 'input name $(marker) `marker` & %PATH% "quote".webm';
  const output = 'output name & %PATH%.gif';
  assert.equal(context.convertToGif(input, output, { start: 2, duration: 30 }), true);
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.equal(call.file, 'ffmpeg');
    assert.notEqual(call.options.shell, true);
    assert.deepEqual(call.args.slice(0, 7), ['-y', '-ss', '2', '-t', '30', '-i', input]);
  }
  assert.equal(calls[0].args.at(-1), output.replace('.gif', '-palette.png'));
  assert.equal(calls[1].args.at(-1), output);
  assert.deepEqual(removed, [output.replace('.gif', '-palette.png')]);
});

test('untrimmed conversion omits timing options', () => {
  const { context, calls } = loadConverter();
  assert.equal(context.convertToGif('input.webm', 'output.gif'), true);
  for (const call of calls) {
    assert.equal(call.args.includes('-ss'), false);
    assert.equal(call.args.includes('-t'), false);
  }
});

test('converter failure returns false and leaves evidence for inspection', () => {
  const { context, removed } = loadConverter(2);
  assert.equal(context.convertToGif('input.webm', 'output.gif'), false);
  assert.equal(removed.length, 0);
});
