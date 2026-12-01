import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { updateCli, shouldAutoUpdate } from '../lib/update.mjs';
import { main } from '../lib/main.mjs';

async function fixture(t, latest = '1.0.1') {
  const dir = await mkdtemp(path.join(tmpdir(), 'pixelprint-update-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const globalRoot = path.join(dir, 'node_modules');
  const root = path.join(globalRoot, '@double-coding-lab', 'pixelprint-cli');
  const cache = path.join(dir, 'cache');
  await mkdir(root, { recursive: true });
  const info = { name: '@double-coding-lab/pixelprint-cli', version: '1.0.0' };
  await writeFile(path.join(root, 'package.json'), JSON.stringify(info));
  const calls = [],
    events = [];
  let failure, held;
  const npm = async (args, options) => {
    calls.push({ args, options });
    if (failure) throw failure;
    if (args[0] === 'root') return globalRoot;
    if (args[0] === 'view') {
      if (held) await held;
      return JSON.stringify(latest);
    }
    assert.equal(args[0], 'install');
    info.version = latest;
    await writeFile(path.join(root, 'package.json'), JSON.stringify(info));
    return '';
  };
  const options = {
    packageRoot: root,
    cacheDirectory: cache,
    npm,
    now: () => 1796100000000,
    emit: (message) => events.push(message),
  };
  return {
    dir,
    root,
    cache,
    calls,
    events,
    options,
    fail: (error) => {
      failure = error;
    },
    hold: (promise) => {
      held = promise;
    },
  };
}

test('成功命令自动检查并精确更新全局包，缓存一天且不触碰登录配置', async (t) => {
  const f = await fixture(t);
  const credentials = path.join(f.dir, 'config.json');
  await writeFile(credentials, 'private-login-fixture');
  const result = await updateCli({ ...f.options, automatic: true });
  assert.equal(result.status, 'updated');
  assert.equal(result.latest, '1.0.1');
  const install = f.calls.find((call) => call.args[0] === 'install');
  assert.ok(install.args.includes('@double-coding-lab/pixelprint-cli@1.0.1'));
  assert.ok(install.args.includes('--ignore-scripts'));
  assert.equal(install.options.timeout, 60000);
  assert.equal(Object.hasOwn(install.options.env, 'PIXELPRINT_TOKEN'), false);
  assert.equal(f.calls.find((call) => call.args[0] === 'view').options.timeout, 5000);
  assert.equal(await readFile(credentials, 'utf8'), 'private-login-fixture');
  assert.equal((await updateCli({ ...f.options, automatic: true })).status, 'skipped');
  assert.equal(f.calls.length, 3);
});

test('只检查无需登录且不安装；更新到相同版本或回退版本均不执行安装', async (t) => {
  for (const latest of ['1.0.0', '0.9.9', '1.0.1', '1.10.0']) {
    const f = await fixture(t, latest);
    const result = await updateCli({ ...f.options, checkOnly: true });
    assert.equal(result.status, ['1.0.1', '1.10.0'].includes(latest) ? 'available' : 'current');
    assert.deepEqual(
      f.calls.map((call) => call.args[0]),
      ['view'],
    );
  }
  const emitted = [];
  assert.equal(
    await main(['update', '--check', '--json'], {
      store: {
        load: () => {
          throw new Error('must not load login');
        },
      },
      output: (line) => emitted.push(JSON.parse(line)),
      updateCli: async (options) => {
        assert.equal(options.checkOnly, true);
        return { status: 'available', current: '1.0.0', latest: '1.0.1' };
      },
    }),
    0,
  );
  assert.equal(emitted[0].latest, '1.0.1');
});

test('无效远端版本和仓库错误不执行任意安装，也不泄露错误正文', async (t) => {
  for (const latest of [
    '--registry=https://bad.test',
    '1.0.1;echo secret',
    '0.2.0-beta.1',
    null,
    ['1.0.0'],
  ]) {
    const f = await fixture(t, latest);
    assert.equal((await updateCli(f.options)).status, 'failed');
    assert.equal(
      f.calls.some((call) => call.args[0] === 'install'),
      false,
    );
  }
  const f = await fixture(t);
  f.fail(new Error('secret token https://private.test'));
  const result = await updateCli({ ...f.options, automatic: true });
  assert.equal(result.status, 'failed');
  assert.doesNotMatch(JSON.stringify(result) + f.events.join(), /secret|token|private\.test/);
  assert.equal((await updateCli({ ...f.options, automatic: true })).status, 'skipped');
});

test('并发更新只有一个安装；不安装本地项目或链接目录，取消保持有界退出', async (t) => {
  const f = await fixture(t);
  let release;
  f.hold(
    new Promise((resolve) => {
      release = resolve;
    }),
  );
  const first = updateCli(f.options);
  while (!f.calls.some((call) => call.args[0] === 'view'))
    await new Promise((resolve) => setImmediate(resolve));
  assert.equal((await updateCli(f.options)).status, 'busy');
  release();
  assert.equal((await first).status, 'updated');
  assert.equal(f.calls.filter((call) => call.args[0] === 'install').length, 1);
  const source = path.join(f.dir, 'source');
  await mkdir(source);
  await writeFile(
    path.join(source, 'package.json'),
    JSON.stringify({ name: '@double-coding-lab/pixelprint-cli', version: '1.0.0' }),
  );
  const before = f.calls.length;
  assert.equal(
    (await updateCli({ ...f.options, automatic: true, packageRoot: source })).status,
    'skipped',
  );
  assert.equal(f.calls.length, before);
  assert.equal((await updateCli({ ...f.options, packageRoot: source })).status, 'skipped');
  assert.equal((await updateCli({ ...f.options, signal: AbortSignal.abort() })).status, 'failed');
});

test('自动更新仅在交互终端任务成功后触发，机器输出、CI和显式禁用保持原流程', () => {
  assert.equal(shouldAutoUpdate(['generate', 'design'], 0, true, {}), true);
  assert.equal(shouldAutoUpdate(['generate'], 1, true, {}), false);
  assert.equal(shouldAutoUpdate(['generate'], 0, false, {}), false);
  for (const flags of [['--json'], ['--no-update'], ['--help'], ['-h'], ['update'], ['--version'], []])
    assert.equal(shouldAutoUpdate(flags, 0, true, {}), false);
  assert.equal(shouldAutoUpdate(['progress'], 0, true, { CI: 'true' }), false);
  assert.equal(shouldAutoUpdate(['progress'], 0, true, { PIXELPRINT_AUTO_UPDATE: '0' }), false);
});

test('安装失败保持固定提示并释放锁，下一次手动更新可以重试', async (t) => {
  const f = await fixture(t);
  const original = f.options.npm;
  const failed = await updateCli({
    ...f.options,
    automatic: true,
    npm: async (args, options) => {
      if (args[0] === 'install') throw new Error('EACCES private-token');
      return original(args, options);
    },
  });
  assert.equal(failed.status, 'failed');
  assert.ok(f.events.some((line) => line.includes('更新未完成')));
  assert.doesNotMatch(JSON.stringify(f.events), /EACCES|private-token/);
  assert.equal((await updateCli(f.options)).status, 'updated');
});

test('自动检查到期后重新查询，崩溃遗留锁不阻止后续检查', async (t) => {
  const f = await fixture(t, '1.0.0');
  await updateCli({ ...f.options, automatic: true });
  const count = f.calls.length;
  const later = () => f.options.now() + 86400001;
  await writeFile(path.join(f.cache, 'update.lock'), JSON.stringify({ pid: 9999999 }));
  assert.equal((await updateCli({ ...f.options, automatic: true, now: later })).status, 'current');
  assert.equal(f.calls.length, count + 2);
});

test('版本查询保持只读，不触发后台更新', () => {
  assert.equal(shouldAutoUpdate(['--version'], 0, true, {}), false);
});
