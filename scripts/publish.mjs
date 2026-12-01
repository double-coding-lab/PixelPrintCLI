import { readFile, readdir, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { validateRelease } from './release.mjs';
const exec = promisify(execFile);
const registry = 'https://registry.npmjs.org';

/** 核对冻结安装包、包身份及远端完整性；允许原样重跑，不覆盖已发布版本。 */
export async function publishRelease({ tag, pkg, directory = '.runtime/download',
  fetchMetadata = async (url) => {
    const response = await fetch(url, { signal: AbortSignal.timeout(10000), redirect: 'error' });
    if (response.status === 404) return;
    if (!response.ok) throw new Error('npm版本查询失败');
    const text = await response.text();
    if (Buffer.byteLength(text) > 1024 * 1024) throw new Error('npm版本响应过大');
    return JSON.parse(text);
  },
  readArchivePackage = async (archive) => JSON.parse((await exec('tar',
    ['-xOf', archive, 'package/package.json'], { timeout: 15000, maxBuffer: 1024 * 1024 })).stdout),
  publish = async (archive) => {
    try {
      await exec('npm', ['publish', archive, '--access', 'public', '--provenance',
        '--ignore-scripts', `--registry=${registry}`], { timeout: 120000, maxBuffer: 1024 * 1024 });
    } catch (error) {
      const code = String(error.stderr ?? '').match(/npm error code (E[A-Z0-9_]+)/)?.[1];
      if (code === 'E409') return; // 同版本可能仍在扫描，继续核对公开包完整性。
      throw new Error(`npm发布失败${code ? `（${code}）` : ''}，请核对Trusted Publisher或NPM_TOKEN发布权限`);
    }
  }, wait = delay,
}) {
  validateRelease(tag, pkg);
  const filename = `double-coding-pixelprint-cli-${pkg.version}.tgz`;
  const files = await readdir(directory);
  if (files.length !== 2 || !files.includes(filename) || !files.includes('SHA256SUMS'))
    throw new Error('Release安装包清单不匹配');
  const archive = path.resolve(directory, filename);
  if ((await stat(archive)).size > 5 * 1024 * 1024) throw new Error('Release安装包过大');
  const bytes = await readFile(archive);
  const checksum = createHash('sha256').update(bytes).digest('hex');
  if ((await readFile(path.join(directory, 'SHA256SUMS'), 'utf8')).trim() !== `${checksum}  ${filename}`)
    throw new Error('Release安装包校验和不匹配');
  const embedded = await readArchivePackage(archive);
  validateRelease(tag, embedded);
  const integrity = `sha512-${createHash('sha512').update(bytes).digest('base64')}`;
  const url = `${registry}/${encodeURIComponent(pkg.name)}/${pkg.version}`;
  const verify = (remote) => {
    if (remote?.name !== pkg.name || remote?.version !== pkg.version || remote?.dist?.integrity !== integrity)
      throw new Error('npm已有版本与Release安装包不一致，禁止覆盖或假报成功');
  };
  const existing = await fetchMetadata(url);
  if (existing) {
    verify(existing);
    return { status: 'already-published', name: pkg.name, version: pkg.version };
  }
  await publish(archive);
  for (let attempt = 0; attempt < 61; attempt++) {
    const remote = await fetchMetadata(url);
    if (remote) {
      verify(remote);
      return { status: 'published', name: pkg.name, version: pkg.version };
    }
    if (attempt < 60) await wait(10000);
  }
  throw new Error('npm尚未确认发布结果，请查询版本后重跑失败任务');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(await publishRelease({ tag: process.env.RELEASE_TAG,
      pkg: JSON.parse(await readFile('package.json', 'utf8')) }));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
