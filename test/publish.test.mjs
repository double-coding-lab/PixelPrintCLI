import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { publishRelease } from '../scripts/publish.mjs';

async function fixture(t) {
  const directory = await mkdtemp(path.join(tmpdir(), 'pixelprint-publish-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const pkg = { name: '@double-coding/pixelprint-cli', version: '1.0.0',
    repository: { url: 'https://github.com/double-coding-lab/PixelPrintCLI.git' } };
  const filename = 'double-coding-pixelprint-cli-1.0.0.tgz';
  const bytes = Buffer.from('offline fixture; no npm publish');
  await writeFile(path.join(directory, filename), bytes);
  await writeFile(path.join(directory, 'SHA256SUMS'), `${createHash('sha256').update(bytes).digest('hex')}  ${filename}\n`);
  const remote = { ...pkg, dist: { integrity: `sha512-${createHash('sha512').update(bytes).digest('base64')}` } };
  let publishes = 0;
  return { directory, pkg, remote, filename, publishes: () => publishes,
    options: { directory, pkg, tag: 'v1.0.0', readArchivePackage: async () => pkg,
      publish: async () => { publishes++; }, wait: async () => {} } };
}

test('发布冻结安装包后核对npm完整性，重跑同一版本不重复发布', async (t) => {
  const f = await fixture(t);
  let reads = 0;
  assert.equal((await publishRelease({ ...f.options, fetchMetadata: async () => reads++ ? f.remote : undefined })).status, 'published');
  assert.equal(f.publishes(), 1);
  assert.equal((await publishRelease({ ...f.options, fetchMetadata: async () => f.remote })).status, 'already-published');
  assert.equal(f.publishes(), 1);
});

test('拒绝已有不同内容、错误包身份、额外文件或校验损坏，不执行发布', async (t) => {
  const f = await fixture(t);
  await assert.rejects(publishRelease({ ...f.options, fetchMetadata: async () => ({ ...f.remote, dist: { integrity: 'wrong' } }) }), /不一致/);
  await assert.rejects(publishRelease({ ...f.options, readArchivePackage: async () => ({ ...f.pkg, name: '@other/pkg' }) }), /不匹配/);
  await writeFile(path.join(f.directory, 'SHA256SUMS'), 'invalid\n');
  await assert.rejects(publishRelease(f.options), /校验和不匹配/);
  await writeFile(path.join(f.directory, 'other.tgz'), 'unexpected');
  await assert.rejects(publishRelease(f.options), /清单不匹配/);
  assert.equal(f.publishes(), 0);
});

test('npm响应延迟时有界等待，未确认不得假报成功', async (t) => {
  const f = await fixture(t);
  let reads = 0, waits = 0;
  await assert.rejects(publishRelease({ ...f.options, fetchMetadata: async () => { reads++; },
    wait: async () => { waits++; } }), /尚未确认发布结果/);
  assert.equal(reads, 62);
  assert.equal(waits, 60);
  assert.equal(f.publishes(), 1);
});


test('扫描延迟超过旧等待窗口后仍核对完整性且只发布一次', async (t) => {
  const f = await fixture(t);
  let reads = 0;
  const waits = [];
  const result = await publishRelease({ ...f.options,
    fetchMetadata: async () => ++reads > 35 ? f.remote : undefined,
    wait: async (ms) => { waits.push(ms); } });
  assert.equal(result.status, 'published');
  assert.equal(f.publishes(), 1);
  assert.ok(waits.length > 6);
  assert.ok(waits.every((ms) => ms === 10000));
});
