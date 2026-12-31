// Run at the project root. Only --build replaces the portable artifacts.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import {
  copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';

const queries = [
  { slug: 'epoch', text: 'revisit epoch', marker: 'ABA-FENCE' },
  { slug: 'overlay', text: 'pending overlay', marker: 'DRAFT-GUARD' },
];
const build = process.argv[2] === '--build';
assert.deepEqual(process.argv.slice(2), build ? ['--build'] : [], 'Usage: node src/proof.mjs [--build]');
const root = process.cwd();
const work = mkdtempSync(join(tmpdir(), 'restore-lab-'));
const home = join(work, 'home');
const config = join(work, 'mcp.json');
const fresh = join(work, 'artifacts');
const agentId = 'inspector';
const principal = 'box:reader';

// Use the locked local executables, never a shell or npx. Do not inherit host
// credentials, Knolo configuration, a real user profile or Node preload flags.
const env = { HOME: home, USERPROFILE: home, TMPDIR: work, TMP: work, TEMP: work };
if (process.env.SystemRoot) env.SystemRoot = process.env.SystemRoot;
const options = { env, cwd: work, timeout: 30_000, windowsHide: true };
const bin = (name, file) => resolve('node_modules', '@knolo', name, 'bin', file + '.mjs');
const box = bin('box', 'knolo-box');
const cli = bin('cli', 'knolo');
const mcp = bin('mcp', 'knolo-mcp');
const run = (file, ...args) => execFileSync(process.execPath, [file, ...args], {
  ...options, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
});
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const write = (path, object) => writeFileSync(path, JSON.stringify(object, null, 2) + '\n');
const digest = path => createHash('sha256').update(readFileSync(path)).digest('hex');

function buildPack() {
  const source = join(root, 'knowledge');
  const skills = join(work, 'skills');
  const empty = join(work, 'empty');
  const boxConfig = join(work, 'box.json');
  const exported = join(work, 'export');
  const pack = join(fresh, 'pack');
  mkdirSync(empty);
  mkdirSync(pack, { recursive: true });
  mkdirSync(join(fresh, 'proof'));

  // Keep unmanaged files and symlink targets out of the build.
  assert(lstatSync(source).isDirectory());
  const slugs = readdirSync(source).filter(s => /^[a-z0-9-]+$/.test(s)).sort();
  assert.equal(slugs.length, 5, 'Expected five skill folders in knowledge/');
  for (const slug of slugs) {
    const skill = join(source, slug, 'SKILL.md');
    assert(lstatSync(join(source, slug)).isDirectory() && lstatSync(skill).isFile(), slug);
    mkdirSync(join(skills, slug), { recursive: true });
    copyFileSync(skill, join(skills, slug, 'SKILL.md'));
  }
  run(box, 'init', '--config', boxConfig, '--skills', skills, '--managed-skills', empty, '--agent', agentId);
  run(box, 'build', '--config', boxConfig);
  run(box, 'export', '--config', boxConfig, '--out', exported, '--scope', 'skills', '--license', 'Apache-2.0');

  const report = read(join(exported, 'export-report.json'));
  assert.equal(report.ok, true);
  assert.equal(report.license, 'Apache-2.0');
  for (const key of ['overrides', 'confirmations', 'findings']) assert.deepEqual(report[key], []);
  assert.deepEqual(report.images.map(image => image.scope), ['skills']);
  const { sha256, stateRoot } = report.images[0];
  copyFileSync(join(exported, 'skills.v5'), join(pack, 'skills.v5'));
  copyFileSync(join(read(boxConfig).output, 'policy.json'), join(pack, 'policy.json'));
  write(join(pack, 'pins.json'), { sha256, stateRoot });
}

function checkPack(dir) {
  const path = join(dir, 'pack', 'skills.v5');
  const policyPath = join(dir, 'pack', 'policy.json');
  const pins = read(join(dir, 'pack', 'pins.json'));
  assert.deepEqual(pins, { sha256: digest(path), stateRoot: pins.stateRoot }, 'Pack byte pin mismatch');
  assert.match(pins.stateRoot, /^sha256-[0-9a-f]{64}$/);
  assert.deepEqual(read(policyPath), {
    version: 1, default: 'deny',
    rules: ['query', 'read'].map(action => ({ effect: 'allow', action, principal, kind: 'chunk' })),
  }, 'Only box:reader may query and read chunks');
  return { path, policyPath, ...pins };
}

// Perform a sequential JSON-RPC handshake and two read-only searches. Keep
// stdin open until the last result, including its audited receipt id, arrives.
async function search(mount) {
  write(config, {
    agentId, auditDir: join(work, 'audit'),
    mounts: [{ id: 'skills', ...mount, agents: [agentId], principal }],
  });
  const child = spawn(process.execPath, [mcp, '--config', config], {
    ...options, stdio: ['pipe', 'pipe', 'inherit'],
  });
  const closed = once(child, 'close');
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })[Symbol.asyncIterator]();
  const send = rpc => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...rpc }) + '\n');
  async function call(id, method, params) {
    send({ id, method, params });
    const line = await lines.next();
    assert(!line.done, 'MCP server stopped before answering ' + method);
    const message = JSON.parse(line.value);
    assert.equal(message.id, id);
    assert(!message.error && !message.result?.isError, line.value);
    return message.result;
  }

  const hits = [];
  try {
    await call(1, 'initialize', {
      protocolVersion: '2025-03-26', capabilities: {},
      clientInfo: { name: 'restore-lab', version: '1.0.0' },
    });
    send({ method: 'notifications/initialized' });
    for (const { text, marker } of queries) {
      const result = await call(2 + hits.length, 'tools/call', {
        name: 'knolo_search', arguments: { query: text, limit: 1 },
      });
      const found = result.structuredContent.hits;
      assert.equal(found.length, 1, text);
      assert.equal(found[0].match, 'all');
      assert(found[0].excerpt.includes(marker), 'Expected ' + marker + ' for ' + text);
      hits.push(found[0]);
    }
  } finally {
    child.stdin.end();
    const [status] = await closed;
    assert.equal(status, 0, 'MCP server did not close cleanly');
  }
  return hits;
}

function checkReceipt(dir, mount, query, liveHit) {
  const prefix = join(dir, 'proof', query.slug);
  const file = prefix + '.receipt.json';
  if (liveHit) {
    run(cli, 'receipt', 'export', liveHit.receiptId, '--config', config, '--out', file, '--redact');
  }
  const bundle = read(file);
  const { receipt } = bundle;
  assert.deepEqual(bundle.pack, { byteSha256: mount.sha256, stateRoot: mount.stateRoot });
  assert.deepEqual(bundle.policy, read(mount.policyPath));
  assert.equal(bundle.principal, principal);
  assert.equal(bundle.redacted.caller, true);
  assert(!Object.hasOwn(receipt, 'caller'));
  assert.equal(receipt.imageId, 'skills');
  assert.equal(receipt.query, query.text);
  assert.equal(receipt.match, 'all');
  assert.equal(receipt.hitCount, 1);
  assert.equal(receipt.queryResult.plan.limit, 1);
  assert.equal(receipt.returned.length, 1);
  const hit = receipt.returned[0];
  assert.deepEqual(receipt.queryResult.hits, [{ objectId: hit.objectId, kind: 'chunk' }]);
  if (liveHit) assert.equal(hit.objectId, liveHit.objectId);

  // Compare committed CLI outputs with a new replay. Fresh receipts have their
  // own timestamps and ids, so compare the returned chunks across runs instead.
  for (const action of ['verify', 'cite']) {
    const output = JSON.parse(run(cli, 'receipt', action, file, '--pack', mount.path));
    if (action === 'verify') {
      assert.equal(output.ok, true);
      assert.equal(output.decision, 'allow');
      assert.equal(output.integrity, 'record-and-replay');
    } else {
      assert.equal(output.bundleSha256, 'sha256-' + digest(file));
      assert.deepEqual(output.pack, bundle.pack);
    }
    const saved = prefix + '.' + action + '.json';
    if (liveHit) write(saved, output);
    else assert.deepEqual(read(saved), output, 'Stale CLI output for ' + query.text + ' ' + action);
  }
  console.log((liveHit ? 'live' : 'committed') + ' verify + cite OK | ' + query.text + ' | ' + hit.objectId);
  return hit;
}

function saveArtifacts() {
  const names = ['pack/skills.v5', 'pack/pins.json', 'pack/policy.json'];
  for (const { slug } of queries) {
    for (const kind of ['receipt', 'verify', 'cite']) names.push('proof/' + slug + '.' + kind + '.json');
  }
  for (const dir of ['pack', 'proof']) mkdirSync(join(root, dir), { recursive: true });
  for (const name of names) copyFileSync(join(fresh, name), join(root, name));
}

try {
  mkdirSync(home);
  const committed = build ? null : checkPack(root);
  const previous = committed && queries.map(q => checkReceipt(root, committed, q));
  buildPack();
  const rebuilt = checkPack(fresh);
  if (committed) {
    assert.equal(rebuilt.sha256, committed.sha256, 'Source rebuild changed the image');
    assert.equal(rebuilt.stateRoot, committed.stateRoot, 'Source rebuild changed the state root');
  }
  const hits = await search(rebuilt);
  const checked = queries.map((q, i) => checkReceipt(fresh, rebuilt, q, hits[i]));
  if (build) saveArtifacts();
  else assert.deepEqual(checked, previous, 'Live and committed hits differ');
  console.log('sha256    ' + rebuilt.sha256 + '\nstateRoot ' + rebuilt.stateRoot);
} finally {
  rmSync(work, { recursive: true, force: true, maxRetries: 3 });
}
