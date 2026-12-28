// 只消费已构建的 dist，绝不在打包阶段重写版本或提交信息。
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';

const root = path.resolve(path.dirname(process.argv[1]), '..');
const dist = path.join(root, 'dist');
const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--out-dir' || !args[1])) {
  throw new Error('用法：node scripts/package-st-bundle.mjs [--out-dir <dir>]');
}
const out = path.resolve(args[1] ?? path.join(dist, 'release'));
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
if (!/^\d+\.\d+\.\d+[-+.a-zA-Z0-9]*$/.test(version)) throw new Error('无效的 package.json 版本');

const server = 'plugins/agy-tavern-bridge/';
const ui = 'public/scripts/extensions/third-party/agy-tavern-bridge-ui/';
const files = new Map([
  [server + 'index.mjs', 'st-server-plugin/index.mjs'],
  [server + 'build-meta.json', 'st-server-plugin/build-meta.json'],
  [ui + 'index.js', 'st-ui-extension/index.js'],
  [ui + 'style.css', 'st-ui-extension/style.css'],
  [ui + 'manifest.json', 'st-ui-extension/manifest.json'],
]);
const readme = 'README_AGY_TAVERN_INSTALL.txt';
const winBat = 'enable-agy-plugin.bat';
const baseMembers = [...files.keys(), readme];
const membersFor = ext => (ext === '.zip' ? [...baseMembers, winBat] : baseMembers);
const windows = process.platform === 'win32';
const tar = windows ? 'tar.exe' : 'tar';
const sha256 = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function buildEnablePluginBat() {
  const b64 = text => Buffer.from(text, 'utf8').toString('base64');
  const msgMissing = b64('未在当前目录检测到 SillyTavern（缺少 config.yaml 或 server.js）。请将插件包解压合并到 SillyTavern 根目录后再双击运行本脚本。');
  const msgConfirmEnable = b64('检测到 SillyTavern 目录：{0}，是否开启 Antigravity 插件开关（enableServerPlugins: true）？[Y/n]');
  const msgCancelled = b64('已取消操作，未修改 config.yaml。');
  const msgAlready = b64('检测到 config.yaml 已开启 enableServerPlugins: true，无需重复修改。');
  const msgDone = b64('已开启服务端插件开关（enableServerPlugins: true）。');
  const msgVerifyFailed = b64('写入前安全校验失败：未修改 config.yaml，请手动将 enableServerPlugins 设为 true。');
  const msgConfirmRestart = b64('是否由脚本帮您自动重启当前目录的 SillyTavern？[Y/n]');
  const msgManualRestart = b64('请手动重启 SillyTavern 并刷新浏览器。');
  const msgRestarted = b64('已为您重启 SillyTavern（http://127.0.0.1:{0}/），请刷新浏览器。');
  const psLines = [
    "$ErrorActionPreference = 'Stop'",
    "[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)",
    "function Dec([string]$b) { [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b)) }",
    "function Show-Utf8([string]$b, [object[]]$a = @()) { $s = Dec $b; if ($a.Count -gt 0) { $s = [string]::Format($s, $a) }; Write-Host $s }",
    "$dir = $env:AGY_ST_ROOT",
    "if ([string]::IsNullOrWhiteSpace($dir)) { $dir = (Get-Location).Path }",
    "$dir = [System.IO.Path]::GetFullPath($dir).TrimEnd('\\')",
    "$cfg = Join-Path $dir 'config.yaml'",
    "$srv = Join-Path $dir 'server.js'",
    "if (-not (Test-Path -LiteralPath $cfg -PathType Leaf) -or -not (Test-Path -LiteralPath $srv -PathType Leaf)) { Show-Utf8 '" + msgMissing + "'; exit 1 }",
    "$nonInt = $env:AGY_ENABLE_BAT_NONINTERACTIVE -eq '1'",
    "if (-not $nonInt) { $a1 = (Read-Host ([string]::Format((Dec '" + msgConfirmEnable + "'), $dir))).Trim(); if ($a1 -and $a1 -notmatch '^(?i)y(es)?$') { Show-Utf8 '" + msgCancelled + "'; exit 0 } }",
    "$rawBytes = [System.IO.File]::ReadAllBytes($cfg)",
    "$hasBom = $rawBytes.Length -ge 3 -and $rawBytes[0] -eq 0xEF -and $rawBytes[1] -eq 0xBB -and $rawBytes[2] -eq 0xBF",
    "$enc = New-Object System.Text.UTF8Encoding($hasBom)",
    "$text = [System.IO.File]::ReadAllText($cfg, $enc)",
    "$truePattern = '(?im)^enableServerPlugins[ \\t]*:[ \\t]*true([ \\t]*(#[^\\r\\n]*)?)?\\r?$'",
    "if ([regex]::IsMatch($text, $truePattern)) { Show-Utf8 '" + msgAlready + "' } else { $nl = if ($text.Contains([string][char]13 + [char]10)) { [string][char]13 + [char]10 } else { [string][char]10 }; $falsePattern = '(?im)^(enableServerPlugins[ \\t]*:[ \\t]*)(?<q>[\\x22\\x27]?)[ \\t]*(?:false|0|no|off)(?:[ \\t]*?\\k<q>)([ \\t]*(?:#[^\\r\\n]*)?)(\\r?)$'; if ([regex]::IsMatch($text, $falsePattern)) { $updated = [regex]::Replace($text, $falsePattern, '${1}true${2}${3}', 1) } else { $prefix = if ($text.Length -gt 0 -and -not $text.EndsWith([string][char]10)) { $nl } else { '' }; $updated = $text + $prefix + 'enableServerPlugins: true' + $nl }; if (-not [regex]::IsMatch($updated, $truePattern)) { Show-Utf8 '" + msgVerifyFailed + "'; exit 2 };" +
      " $backup = $cfg + '.agy-bak'; if (-not [System.IO.File]::Exists($backup)) { [System.IO.File]::Copy($cfg, $backup) };" +
      " [System.IO.File]::WriteAllText($cfg, $updated, $enc); Show-Utf8 '" + msgDone + "' }",
    "if ($nonInt) { exit 0 }",
    "$a2 = (Read-Host (Dec '" + msgConfirmRestart + "')).Trim()",
    "if ($a2 -and $a2 -notmatch '^(?i)y(es)?$') { Show-Utf8 '" + msgManualRestart + "'; exit 0 }",
    "$port = 8000",
    "if ($text -match '(?m)^port[ \\t]*:[ \\t]*(\\d+)\\b') { $port = [int]$Matches[1] }",
    "$lpids = @()",
    "try { $lpids = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | ForEach-Object { [int]$_.OwningProcess }) } catch {}",
    "$dirPat = '(?i)(?:^|[\\s\\x22''=])' + [regex]::Escape($dir) + '(?:[\\\\/]|\\x22|''|\\s|$)'",
    "$procs = @(Get-CimInstance -ClassName Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.Name -ieq 'node.exe' -and $_.CommandLine -match 'server\\.js' -and (($_.CommandLine -match $dirPat) -or ($lpids -contains [int]$_.ProcessId)) })",
    "foreach ($p in $procs) { Stop-Process -Id $p.ProcessId -ErrorAction SilentlyContinue }",
    "if ($procs.Count -gt 0) { Start-Sleep -Milliseconds 800; foreach ($p in $procs) { if (Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue } }; for ($w = 0; $w -lt 25; $w++) { $still = @(); try { $still = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) } catch {}; if ($still.Count -eq 0) { break }; Start-Sleep -Milliseconds 200 } }",
    "if (Test-Path -LiteralPath (Join-Path $dir 'Start.bat') -PathType Leaf) { Start-Process -FilePath 'cmd.exe' -ArgumentList @('/c','Start.bat') -WorkingDirectory $dir } else { Start-Process -FilePath 'cmd.exe' -ArgumentList @('/k','node server.js') -WorkingDirectory $dir }",
    "Show-Utf8 '" + msgRestarted + "' @($port)",
    "exit 0",
  ];
  const psScript = psLines.join('; ');
  return [
    '@echo off',
    'setlocal',
    'chcp 65001 >nul',
    'set "AGY_ST_ROOT=%~dp0"',
    'powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "' + psScript + '"',
    'set "AGY_EXIT=%ERRORLEVEL%"',
    'if not "%AGY_ENABLE_BAT_NONINTERACTIVE%"=="1" (',
    '  echo.',
    '  pause',
    ')',
    'exit /b %AGY_EXIT%',
    '',
  ].join('\r\n');
}

function archiveAndCheck(work, stage, ext) {
  const members = membersFor(ext);
  const name = 'agy-tavern-st-plugin-bundle-v' + version + ext;
  const archive = path.join(work, name);
  const zip = ext === '.zip';
  const infoZip = zip && !windows;
  // Windows 内置 bsdtar 原生支持 ZIP，显式传入相对路径以统一归档内的分隔符。
  if (infoZip) {
    execFileSync('zip', ['-q', '-X', archive, ...members], { cwd: stage });
  } else {
    const flags = zip ? ['--format', 'zip', '-cf'] : ['--format=ustar', '-czf'];
    execFileSync(tar, [...flags, archive, ...members], { cwd: stage });
  }

  if (!zip) {
    const tarBuf = gunzipSync(fs.readFileSync(archive));
    if (tarBuf.length < 1024 || tarBuf.length % 512 !== 0) {
      throw new Error('tar.gz 归档长度不符合 ustar 512 字节对齐契约');
    }
    let offset = 0;
    let sawEnd = false;
    while (offset < tarBuf.length) {
      const header = tarBuf.subarray(offset, offset + 512);
      if (header.every(b => b === 0)) {
        if (tarBuf.length - offset < 1024 || !tarBuf.subarray(offset).every(b => b === 0)) {
          throw new Error('tar.gz 归档尾部零块不符合 ustar 契约');
        }
        sawEnd = true;
        break;
      }
      const magic = header.subarray(257, 263).toString('latin1');
      const ver = header.subarray(263, 265).toString('latin1');
      const typeflag = header[156];
      if (magic !== 'ustar\x00' || ver !== '00' || (typeflag !== 0x30 && typeflag !== 0)) {
        throw new Error('tar.gz 归档头不符合纯普通文件 ustar 契约');
      }
      const sizeStr = header.subarray(124, 136).toString('latin1').replace(/[\0 ]+$/g, '').trim();
      const size = Number.parseInt(sizeStr, 8);
      if (!Number.isSafeInteger(size) || size < 0) {
        throw new Error('tar.gz 归档文件大小头无效');
      }
      offset += 512 + Math.ceil(size / 512) * 512;
    }
    if (!sawEnd) throw new Error('tar.gz 归档缺少 ustar 终止零块');
  }

  const list = infoZip ? execFileSync('unzip', ['-Z1', archive]) : execFileSync(tar, ['-tf', archive]);
  const remaining = new Set(members);
  for (const entry of list.toString().trimEnd().split(/\r?\n/)) {
    if (path.win32.isAbsolute(entry) || entry.split(/[\\/]/).includes('..') || !remaining.delete(entry)) {
      throw new Error('归档成员非法或重复：' + entry);
    }
  }
  if (remaining.size) throw new Error('归档缺失：' + [...remaining].join(', '));

  const check = fs.mkdtempSync(path.join(work, 'check-'));
  if (infoZip) execFileSync('unzip', ['-q', archive, '-d', check]);
  else execFileSync(tar, ['-xf', archive, '-C', check]);
  for (const member of members) {
    const extracted = path.join(check, member);
    if (!fs.lstatSync(extracted).isFile() || sha256(extracted) !== sha256(path.join(stage, member))) {
      throw new Error('解压回读校验失败：' + member);
    }
  }
  return name;
}

for (const source of files.values()) {
  const stat = fs.lstatSync(path.join(dist, source), { throwIfNoEntry: false });
  if (!stat?.isFile() || !stat.size) throw new Error('构建产物缺失或为空：dist/' + source);
}
const meta = JSON.parse(fs.readFileSync(path.join(dist, 'st-server-plugin/build-meta.json'), 'utf8'));
if (meta.version !== version || !/^[a-f0-9]{4,64}$/i.test(meta.commit ?? '')) {
  throw new Error('build-meta.json 版本不符或缺少有效提交，请重新构建');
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

fs.mkdirSync(out, { recursive: true });
const work = fs.mkdtempSync(path.join(out, '.package-'));
try {
  const stage = path.join(work, 'stage');
  for (const [member, source] of files) {
    const target = path.join(stage, member);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(dist, source), target);
  }
  fs.writeFileSync(path.join(stage, readme), [
    'Antigravity Tavern Bridge  v' + version,
    '1. 直接解压合并到 SillyTavern 根目录（首次安装无覆盖提示属正常，升级时选择覆盖同名文件），合并 plugins 和 public 目录。',
    '2. 开启服务端插件：Windows 用户可直接双击 SillyTavern 根目录中的 enable-agy-plugin.bat 引导开启 enableServerPlugins: true 并可选自动重启当前酒馆；或在 config.yaml 中设置 enableServerPlugins: true（Docker 注入 SILLYTAVERN_ENABLESERVERPLUGINS=true）。',
    '3. 重启 SillyTavern。',
    '4. 打开桥接控制台，粘贴 agy-node://v1/... 配对串，选择「保存并启用」。',
    '无需安装本机 agy，无需关闭 CSRF。请妥善保管配对串。',
    '',
  ].join('\n'));
  fs.writeFileSync(path.join(stage, winBat), buildEnablePluginBat(), 'ascii');
  const names = ['.zip', '.tar.gz'].map(ext => archiveAndCheck(work, stage, ext));
  const sums = names.map(name => sha256(path.join(work, name)) + '  ' + name + '\n');
  fs.writeFileSync(path.join(work, 'SHA256SUMS.txt'), sums.join(''));
  for (const name of [...names, 'SHA256SUMS.txt']) {
    renameSyncWithRetry(path.join(work, name), path.join(out, name));
    console.log(path.join(out, name));
  }
} finally {
  fs.rmSync(work, { recursive: true, force: true });
}
