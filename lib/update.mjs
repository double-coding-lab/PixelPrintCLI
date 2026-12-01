import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFile, realpath, lstat, open, unlink, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { ConfigStore } from './config.mjs';

const exec = promisify(execFile);
const packageName = '@double-coding-lab/pixelprint-cli';
const day = 24 * 60 * 60 * 1000;
const defaultRoot = fileURLToPath(new URL('..', import.meta.url));

/** 只接受稳定版本和安全整数；远端元数据不能成为任意安装参数。 */
function version(value) {
  if (typeof value !== 'string' || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(value))
    throw new Error('版本信息无效');
  const parts = value.split('.').map(Number);
  if (!parts.every(Number.isSafeInteger)) throw new Error('版本信息无效');
  return parts;
}
function newer(latest, current) {
  const a = version(latest),
    b = version(current);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

/** npm继承用户registry及认证配置；固定参数、无shell，不输出npm错误正文。 */
async function runNpm(args, options) {
  const windowsScript =
    process.env.npm_execpath ||
    path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
  if (process.platform === 'win32' && !windowsScript.endsWith('npm-cli.js'))
    throw new Error('npm入口不可用');
  const result = await exec(
    process.platform === 'win32' ? process.execPath : 'npm',
    process.platform === 'win32' ? [windowsScript, ...args] : args,
    { ...options, maxBuffer: 256 * 1024, windowsHide: true },
  );
  return result.stdout.trim();
}

/** 自动更新只在交互式成功退出后执行，不干扰JSON、CI、帮助及取消的命令。 */
export function shouldAutoUpdate(argv, exitCode, interactive, env = process.env) {
  return (
    exitCode === 0 &&
    interactive &&
    !env.CI &&
    env.PIXELPRINT_AUTO_UPDATE !== '0' &&
    argv.length > 0 &&
    !argv.some((arg) => ['--json', '--no-update', '--help', '-h', 'update', '--version'].includes(arg))
  );
}

/** 使用独立私有缓存；进程互斥，崩溃遗留锁仅在确认进程不存在后清理。 */
async function acquire(directory) {
  const filename = path.join(directory, 'update.lock');
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const handle = await open(filename, 'wx', 0o600);
      await handle.writeFile(JSON.stringify({ pid: process.pid }));
      return async () => {
        await handle.close();
        await unlink(filename).catch(() => {});
      };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const stat = await lstat(filename);
      if (stat.isSymbolicLink() || !stat.isFile()) return;
      let pid;
      try {
        pid = JSON.parse(await readFile(filename, 'utf8')).pid;
      } catch {
        return;
      }
      if (!Number.isSafeInteger(pid) || pid <= 0) return;
      try {
        process.kill(pid, 0);
        return;
      } catch (error) {
        if (error.code !== 'ESRCH') return;
      }
      const current = await lstat(filename);
      if (current.ino !== stat.ino) return;
      await unlink(filename);
    }
  }
}

/** 任务结束后有界检查并更新全局安装；仅更改npm包，登录配置与远程任务保持独立。 */
export async function updateCli(options = {}) {
  const {
    automatic = false,
    checkOnly = false,
    packageRoot = defaultRoot,
    signal,
    npm = runNpm,
    now = Date.now,
    emit = () => {},
    cacheDirectory,
  } = options;
  let root;
  const readPackage = async () => {
    const info = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
    if (info.name !== packageName) throw new Error('安装包身份无效');
    version(info.version);
    return info;
  };
  let release;
  let announced = false;
  try {
    root = await realpath(packageRoot);
    signal?.throwIfAborted();
    const info = await readPackage();
    // 源码运行不启动npm子进程，也不修改开发目录。
    if (automatic && !root.split(path.sep).includes('node_modules')) return { status: 'skipped' };
    const parent = new ConfigStore().directory;
    const store = new ConfigStore(
      cacheDirectory ||
        path.join(parent, 'updates', createHash('sha256').update(root).digest('hex').slice(0, 16)),
    );
    const recent = (state) =>
      Number.isSafeInteger(state.checkedAt) &&
      state.checkedAt <= now() &&
      now() - state.checkedAt < day;
    if (automatic && recent(await store.load())) return { status: 'skipped' };
    // 仅准备私有目录，取得锁后再写检查时间，避免并发覆盖新缓存。
    await mkdir(store.directory, { recursive: true, mode: 0o700 });
    const directory = await lstat(store.directory);
    if (
      directory.isSymbolicLink() ||
      !directory.isDirectory() ||
      (process.platform !== 'win32' && directory.mode & 0o077)
    )
      throw new Error('更新缓存目录无效');
    release = await acquire(store.directory);
    if (!release) return { status: 'busy', message: '另一个CLI正在检查或更新，请稍后重试' };
    const cached = await store.load();
    if (automatic && recent(cached)) return { status: 'skipped' };
    await store.save({ version: 1, profiles: {}, checkedAt: now() });
    const env = { ...process.env };
    delete env.PIXELPRINT_TOKEN;
    const commandOptions = { cwd: root, signal, env, timeout: 5000 };
    if (!checkOnly) {
      const globalRoot = await npm(['root', '--global'], commandOptions);
      const installed = path.join(globalRoot, '@double-coding-lab', 'pixelprint-cli');
      if ((await lstat(installed)).isSymbolicLink() || (await realpath(installed)) !== root)
        return { status: 'skipped', message: '当前不是npm全局安装；请通过原安装方式更新' };
    }
    const latest = JSON.parse(
      await npm(
        [
          'view',
          packageName,
          'dist-tags.latest',
          '--json',
          '--fetch-retries=0',
          '--fetch-timeout=3000',
        ],
        commandOptions,
      ),
    );
    const available = newer(latest, info.version);
    if (!available || checkOnly)
      return {
        status: available ? 'available' : 'current',
        current: info.version,
        latest,
        message: available
          ? `发现CLI新版本 ${latest}，运行 pixelprint update 更新`
          : `CLI ${info.version} 已是最新稳定版本`,
      };
    signal?.throwIfAborted();
    emit(`正在更新CLI：${info.version} → ${latest}`);
    announced = true;
    await npm(
      [
        'install',
        '--global',
        `${packageName}@${latest}`,
        '--ignore-scripts',
        '--no-audit',
        '--no-fund',
        '--fetch-retries=0',
        '--fetch-timeout=15000',
      ],
      { ...commandOptions, timeout: 60000 },
    );
    if ((await readPackage()).version !== latest) throw new Error('更新版本核验失败');
    const message = `CLI已更新到 ${latest}，下次运行生效`;
    emit(message);
    return { status: 'updated', current: info.version, latest, message };
  } catch {
    const message = 'CLI更新未完成，请检查npm仓库、网络或全局安装权限后运行 pixelprint update';
    if (automatic && announced) emit(message);
    return { status: 'failed', message };
  } finally {
    if (release) await release().catch(() => {});
  }
}
