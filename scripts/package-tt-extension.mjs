// 只消费已构建的 dist/tt-ui-extension，产出 TauriTavern 独立扩展 ZIP 发行包，
// 并可选导出供独立分发仓库（agy-tavern-bridge-tt）直接提交的根目录产物。
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(process.argv[1]), '..');
const dist = path.join(root, 'dist');
const args = process.argv.slice(2);

let outDir = path.join(dist, 'release');
let repoDir = '';

for (let i = 0; i < args.length; i += 1) {
  const token = args[i];
  if (token === '--out-dir') {
    const value = args[i + 1];
    if (!value) throw new Error('缺少 --out-dir 参数值');
    outDir = path.resolve(value);
    i += 1;
  } else if (token === '--repo-dir') {
    const value = args[i + 1];
    if (!value) throw new Error('缺少 --repo-dir 参数值');
    repoDir = path.resolve(value);
    i += 1;
  } else {
    throw new Error('用法：node scripts/package-tt-extension.mjs [--out-dir <dir>] [--repo-dir <dir>]');
  }
}

const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
if (!/^\d+\.\d+\.\d+[-+.a-zA-Z0-9]*$/.test(version)) {
  throw new Error('无效的 package.json 版本');
}

const extensionDirName = 'agy-tavern-bridge-tt';
const assetNames = ['manifest.json', 'index.js', 'style.css'];
const distTtDir = path.join(dist, 'tt-ui-extension');

for (const name of assetNames) {
  const filePath = path.join(distTtDir, name);
  const stat = fs.lstatSync(filePath, { throwIfNoEntry: false });
  if (!stat?.isFile() || !stat.size) {
    throw new Error('构建产物缺失或为空：dist/tt-ui-extension/' + name);
  }
}

const manifest = JSON.parse(fs.readFileSync(path.join(distTtDir, 'manifest.json'), 'utf8'));
if (manifest.version !== version) {
  throw new Error('dist/tt-ui-extension/manifest.json 版本与 package.json 不一致，请先重新构建');
}

const windows = process.platform === 'win32';
const tar = windows ? 'tar.exe' : 'tar';
const sha256 = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

const installReadmeText = [
  'AGY Tavern Bridge (TauriTavern) v' + version,
  '',
  '推荐方式（手机 / 平板 / PC 通用）：',
  '  打开 TauriTavern -> 扩展 -> 安装扩展，粘贴仓库地址：',
  '  https://github.com/Stalker457/agy-tavern-bridge-tt',
  '',
  '离线 / 手动解压方式（本压缩包）：',
  '  1. 将压缩包内的 agy-tavern-bridge-tt 整个文件夹解压到 TauriTavern 扩展目录：',
  '     - Windows：%APPDATA%\\com.tauritavern.client\\data\\default-user\\extensions\\',
  '     - Linux：~/.local/share/com.tauritavern.client/data/default-user/extensions/',
  '     确认目录结构为 .../extensions/agy-tavern-bridge-tt/manifest.json。',
  '  2. 重启 TauriTavern。',
  '  3. 打开 AGY 控制台，粘贴运行节点生成的 agy-node://v1/... 配对串保存并启用。',
  '',
  '主仓库与文档：https://github.com/Stalker457/antigravity-tavern-plugin',
  '',
].join('\n');

const repoReadmeText = [
  '# AGY Tavern Bridge for TauriTavern',
  '',
  '本仓库为 [antigravity-tavern-plugin](https://github.com/Stalker457/antigravity-tavern-plugin) 的 **TauriTavern（TT 酒馆）前端扩展**专用分发仓库（自动同步构建产物，仅含静态前端扩展文件）。',
  '',
  '- 当前版本：`v' + version + '`',
  '- 适用平台：TauriTavern（Android / iOS / Windows / macOS / Linux）',
  '',
  '## 安装方式',
  '',
  '1. 打开 TauriTavern → **扩展** → **安装扩展**，粘贴本仓库 URL 直接安装：',
  '   ```text',
  '   https://github.com/Stalker457/agy-tavern-bridge-tt',
  '   ```',
  '2. 准备运行节点（`remote-node`）：在装有 Antigravity CLI 的电脑或服务器上部署节点并获取 `agy-node://v1/...` 配对串（详见主仓库说明）。',
  '3. 重启 TauriTavern，打开 AGY 控制台粘贴配对串并启用即可。',
  '',
  '## 源码与问题反馈',
  '',
  '全部源码、脚本与 Issue 请前往主仓库：[Stalker457/antigravity-tavern-plugin](https://github.com/Stalker457/antigravity-tavern-plugin)。',
  '',
].join('\n');

const zipName = 'agy-tavern-tt-extension-v' + version + '.zip';
const sumFile = 'SHA256SUMS-tt.txt';

function archiveAndCheck(work, stage, members) {
  const archive = path.join(work, zipName);
  const infoZip = !windows;
  if (infoZip) {
    execFileSync('zip', ['-q', '-X', archive, ...members], { cwd: stage });
  } else {
    execFileSync(tar, ['--format', 'zip', '-cf', archive, ...members], { cwd: stage });
  }

  const list = infoZip ? execFileSync('unzip', ['-Z1', archive]) : execFileSync(tar, ['-tf', archive]);
  const remaining = new Set(members);
  for (const entry of list.toString().trimEnd().split(/\r?\n/)) {
    if (path.win32.isAbsolute(entry) || entry.split(/[\\/]/).includes('..') || !remaining.delete(entry)) {
      throw new Error('归档成员非法或重复：' + entry);
    }
  }
  if (remaining.size) {
    throw new Error('归档缺失：' + [...remaining].join(', '));
  }

  const check = fs.mkdtempSync(path.join(work, 'check-'));
  if (infoZip) execFileSync('unzip', ['-q', archive, '-d', check]);
  else execFileSync(tar, ['-xf', archive, '-C', check]);
  for (const member of members) {
    const extracted = path.join(check, member);
    if (!fs.lstatSync(extracted).isFile() || sha256(extracted) !== sha256(path.join(stage, member))) {
      throw new Error('解压回读校验失败：' + member);
    }
  }
}

function checkDirectory(dir) {
  // Check the nearest existing ancestor before mkdir can follow a junction.
  let ancestor = dir;
  while (!fs.lstatSync(ancestor, { throwIfNoEntry: false })) {
    const parent = path.dirname(ancestor);
    if (parent === ancestor) throw new Error('无法解析目标目录：' + dir);
    ancestor = parent;
  }
  if (!fs.lstatSync(ancestor).isDirectory() || path.relative(ancestor, fs.realpathSync.native(ancestor))) {
    throw new Error('目标目录含符号链接或不是目录：' + dir);
  }
}

function checkFile(dest) {
  const stat = fs.lstatSync(dest, { throwIfNoEntry: false });
  if (stat && !stat.isFile()) throw new Error('拒绝覆盖符号链接或非普通文件：' + dest);
  return Boolean(stat);
}

const licensePath = path.join(root, 'LICENSE');
const repoFiles = [...assetNames, 'README.md'];
if (fs.existsSync(licensePath)) repoFiles.push('LICENSE');
const targets = [{ dir: outDir, files: [zipName, sumFile] }];
if (repoDir) {
  const relativeOut = path.relative(repoDir, outDir);
  if (!path.isAbsolute(relativeOut) && relativeOut.split(path.sep)[0] !== '..') {
    throw new Error('--out-dir 不能位于 --repo-dir 内');
  }
  checkDirectory(repoDir);
  const allowed = new Set([...repoFiles, 'LICENSE', '.git', '.github', '.gitignore', '.gitattributes']);
  if (fs.existsSync(repoDir)) {
    const unexpected = fs.readdirSync(repoDir).filter((entry) => !allowed.has(entry));
    if (unexpected.length) throw new Error('--repo-dir 存在非预期或旧版遗留文件：' + unexpected.join(', '));
  }
  targets.push({ dir: repoDir, files: repoFiles });
}
for (const { dir, files } of targets) {
  checkDirectory(dir);
  for (const name of files) checkFile(path.join(dir, name));
}

const RENAME_RETRY_CODES = new Set(['EBUSY', 'EPERM', 'EACCES']);
let renameSleepArray;
function sleepSyncMs(ms) {
  if (ms <= 0) return;
  try {
    if (renameSleepArray === undefined) {
      renameSleepArray = typeof SharedArrayBuffer === 'function'
        ? new Int32Array(new SharedArrayBuffer(4))
        : null;
    }
    if (renameSleepArray) {
      Atomics.wait(renameSleepArray, 0, 0, ms);
      return;
    }
  } catch {
    // Fallback below.
  }
  const deadline = Date.now() + Math.min(ms, 50);
  while (Date.now() < deadline) {
    // Bounded busy-wait fallback.
  }
}

function renameSyncWithRetry(src, dest, maxAttempts = 5, baseDelayMs = 20) {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      fs.renameSync(src, dest);
      return;
    } catch (error) {
      const code = error && typeof error === 'object' ? String(error.code ?? '') : '';
      if (!RENAME_RETRY_CODES.has(code) || attempt === maxAttempts) {
        throw error;
      }
      sleepSyncMs(baseDelayMs * attempt);
    }
  }
}

const published = [];
const retained = new Set();
try {
  // Keep each staging area on its destination filesystem for atomic rename.
  for (const target of targets) {
    fs.mkdirSync(target.dir, { recursive: true });
    checkDirectory(target.dir);
    target.work = fs.mkdtempSync(path.join(target.dir, '.package-tt-'));
    fs.mkdirSync(path.join(target.work, 'backup'));
  }
  const [{ work }, repo] = targets;
  const stage = path.join(work, 'stage');
  const members = [];
  for (const name of assetNames) {
    const rel = extensionDirName + '/' + name;
    const target = path.join(stage, rel);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(distTtDir, name), target);
    members.push(rel);
  }
  const readmeName = 'README_TAURITAVERN_INSTALL.txt';
  fs.writeFileSync(path.join(stage, readmeName), installReadmeText, 'utf8');
  members.push(readmeName);

  archiveAndCheck(work, stage, members);
  fs.writeFileSync(path.join(work, sumFile), sha256(path.join(work, zipName)) + '  ' + zipName + '\n', 'utf8');

  if (repo) {
    for (const name of assetNames) {
      fs.copyFileSync(path.join(stage, extensionDirName, name), path.join(repo.work, name));
    }
    fs.writeFileSync(path.join(repo.work, 'README.md'), repoReadmeText);
    if (repoFiles.includes('LICENSE')) fs.copyFileSync(licensePath, path.join(repo.work, 'LICENSE'));
  }

  const changes = [];
  for (const { dir, files, work } of targets) {
    checkDirectory(dir);
    for (const name of files) {
      const dest = path.join(dir, name);
      const backup = checkFile(dest) ? path.join(work, 'backup', name) : null;
      if (backup) fs.copyFileSync(dest, backup, fs.constants.COPYFILE_EXCL);
      changes.push({ work, dest, backup, src: path.join(work, name) });
    }
  }
  for (const change of changes) {
    checkDirectory(path.dirname(change.dest));
    checkFile(change.dest);
    renameSyncWithRetry(change.src, change.dest);
    published.push(change);
  }
} catch (error) {
  const failures = [];
  for (const { work, dest, backup } of published.reverse()) {
    try {
      checkDirectory(path.dirname(dest));
      if (backup) renameSyncWithRetry(backup, dest);
      else fs.unlinkSync(dest);
    } catch (restoreError) {
      retained.add(work);
      failures.push(`${dest}: ${restoreError.message} (备份目录 ${path.join(work, 'backup')})`);
    }
  }
  if (failures.length) throw new Error(`${error.message}\n回滚失败：${failures.join('\n')}`, { cause: error });
  throw error;
} finally {
  for (const { work } of targets) {
    if (work && !retained.has(work)) fs.rmSync(work, { recursive: true, force: true });
  }
}
for (const name of [zipName, sumFile]) console.log(path.join(outDir, name));
if (repoDir) {
  console.log(repoDir);
}
