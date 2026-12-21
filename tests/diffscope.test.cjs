const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync(require('node:path').join(__dirname, '../index.html'), 'utf8');
const script = html.split('<script>')[1].split('</script>')[0];

function setup() {
  const nodes = new Map();
  function node() {
    return {
      classList: { toggle() {}, add() {}, remove() {} },
      style: {}, dataset: {}, children: [], addEventListener() {},
      appendChild(child) { this.children.push(child); }
    };
  }
  const context = vm.createContext({
    URL, AbortSignal, setTimeout() {}, console: { warn() {}, log() {} },
    document: {
      getElementById(id) {
        if (!nodes.has(id)) nodes.set(id, node());
        return nodes.get(id);
      },
      createElement: node, createDocumentFragment: node,
      querySelector: node
    }
  });
  vm.runInContext(script, context);
  const run = code => vm.runInContext(code, context);
  return { context, run };
}
const sample = [
  'diff --git a/src/test.txt b/src/test.txt',
  '--- a/src/test.txt',
  '+++ b/src/test.txt',
  '@@ -1,4 +1,4 @@',
  '-  hello',
  '+ hello',
  '---actual source',
  '+++actual source',
  ' context',
  ' last',
  ''
].join('\n');

test('normalizes GitHub URLs and shorthands; rejects other hosts and pages', () => {
  const { context } = setup();
  const expected = 'https://github.com/o/r/compare/v1...v2.diff';
  for (const value of [expected, 'o/r/v1...v2', 'o/r/compare/v1...v2', 'https://github.com/o/r/compare/v1...v2?x=1#files', 'https://github.com/o/r/compare/v1...v2.patch']) {
    assert.equal(context.normaliseUrl(value), expected);
  }
  for (const value of ['https://example.com/o/r/compare/v1...v2', 'https://github.com/o/r/issues/1', 'https://user@github.com/o/r/compare/v1...v2', 'o/r/v1...', '']) {
    assert.equal(context.normaliseUrl(value), null);
  }
});

test('falls back past successful HTTP responses containing errors', async () => {
  const { context } = setup();
  const requests = [];
  const responses = [
    '{"message":"API rate limit exceeded"}',
    '<html>KillCORS unavailable</html>',
    JSON.stringify({contents: '<html>Bad gateway</html>', status: {http_code: 200}}),
    '<html>Blocked</html>',
    sample
  ];
  context.fetch = async (url, options) => {
    requests.push({url, options});
    return {ok: true, text: async () => responses.shift()};
  };
  assert.equal(await context.fetchWithProxyFallback('https://github.com/o/r/compare/v1...v2.diff'), sample);
  assert.equal(requests.length, 5);
  assert.equal(requests[0].url, 'https://api.github.com/repos/o/r/compare/v1...v2');
  assert.equal(requests[0].options.headers.Accept, 'application/vnd.github.diff');
  assert.equal(requests[1].url, 'https://proxy.killcors.com/?url=' + encodeURIComponent('https://github.com/o/r/compare/v1...v2.diff'));
  assert.equal(requests[1].options.headers, undefined);
  assert.match(requests[2].url, /allorigins/);
});

test('counts header-like lines inside hunks and does not render a phantom trailing line', () => {
  const { context, run } = setup();
  context.parseDiff(sample);
  assert.equal(run('parsedFiles[0].addCount'), 2);
  assert.equal(run('parsedFiles[0].delCount'), 2);
  assert.equal(run('parsedFiles[0].rawLines.at(-1)'), ' last');
  const rendered = run('buildFileBlock(parsedFiles[0]).children[1].children');
  assert.equal(rendered.length, 7);
  assert.match(rendered[3].innerHTML, />2<\/span>/);
});

test('whitespace hiding preserves original hunk line numbers and copied patches', async () => {
  const { context, run } = setup();
  context.parseDiff(sample);
  run('ignoreWhitespace = true');
  const rendered = run('buildFileBlock(parsedFiles[0]).children[1].children');
  assert.equal(rendered.length, 5);
  assert.match(rendered[1].innerHTML, />2<\/span>/);
  assert.match(rendered[2].innerHTML, />2<\/span>/);
  let copied;
  context.navigator = { clipboard: {writeText: async value => {copied = value;}} };
  await context.copyFilteredDiff();
  assert.equal(copied, sample);
});

test('invalid regex matches no files, and globstar matches only whole directories', () => {
  const { context, run } = setup();
  context.parseDiff(sample);
  run('regexMode = true; filterText = "["; selectNoneVisible()');
  assert.equal(run('selected.size'), 1);
  run('selected.clear(); selectAllVisible()');
  assert.equal(run('selected.size'), 0);
  const glob = context.globToRegex('src/**/test.txt');
  assert.equal(glob.test('src/test.txt'), true);
  assert.equal(glob.test('src/a/test.txt'), true);
  assert.equal(glob.test('src/atest.txt'), false);
});

test('returns a valid KillCORS diff after the GitHub API fails', async () => {
  const { context } = setup();
  const requests = [];
  context.fetch = async (url) => {
    requests.push(url);
    if (requests.length === 1) throw new Error('Failed to fetch');
    return {ok: true, text: async () => sample};
  };
  assert.equal(await context.fetchWithProxyFallback('https://github.com/o/r/compare/v1...v2.diff'), sample);
  assert.equal(requests.length, 2);
  assert.match(requests[1], /^https:\/\/proxy\.killcors\.com\//);
});

test('reports individual failures and suggests local import when every source fails', async () => {
  const { context } = setup();
  context.fetch = async () => { throw new Error('Failed to fetch'); };
  await assert.rejects(context.fetchWithProxyFallback('https://github.com/o/r/compare/v1...v2.diff'), error => {
    for (const source of ['GitHub API', 'killcors.com', 'allorigins/get', 'corsproxy.io', 'codetabs', 'Open diff']) assert.ok(error.message.includes(source));
    return true;
  });
});
