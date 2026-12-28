/**
 * esbuild 多入口构建脚本。
 *
 * 产物（7 类）：
 * 1. `dist/launcher/index.mjs` —— ESM，内联 `yaml`；
 * 2. `dist/hooks/{pre-invocation,stop,pre-tool-use}.mjs` —— ESM，**零第三方依赖**；
 * 3. `dist/st-server-plugin/index.mjs` —— ESM，SillyTavern Server Plugin；
 * 4. `dist/st-ui-extension/{manifest.json,index.js,style.css}` —— 浏览器 ESM。
 * 5. `dist/remote-node/index.mjs` —— 远端节点（同时支持原版 ST `/node/v1/*` 与 TauriTavern `/tt/*`）。
 * 6. `dist/tt-ui-extension/` —— TauriTavern 浏览器扩展。
 * 7. `dist/local-node/index.mjs` —— 独立本机节点及控制服务。
 *
 * 说明：安全模式路线 1 已于 2026-12-01 合规加固中永久退役，hooks 产物只剩上述
 * 三个入口（无头环境统一走 `--headless-acp`），不存在任何「辅助改名脚本」产物。
 *
 * 硬约束：
 * - hooks / server plugin 只允许 `node:*` 导入；
 * - UI 扩展不得引用任何 Node 模块；
 * - Launcher 允许内联唯一第三方运行时依赖 `yaml`；
 * - remote-node / local-node 只允许 `node:*` 外部依赖，禁止引入 secrets-writer / launcher / hooks /
 *   st-server-plugin/index.ts / st-ui-extension / tt-ui-extension / shared/ui / node_modules；
 * - st-ui-extension 不得引用 tt-ui-extension；
 * - tt-ui-extension 不得引用 st-ui-extension / st-server-plugin / node_modules 或 Node 模块。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function log(message) {
  console.log(`[build] ${message}`);
}

function fail(message) {
  console.error(`[build] ${message}`);
  process.exit(1);
}

/**
 * 以根目录 package.json#version 为唯一真相源读取插件版本号，并校验非空。
 */
function readPackageVersion() {
  const pkgPath = path.join(ROOT, 'package.json');
  if (!fs.existsSync(pkgPath)) {
    fail(`缺少根目录 package.json：${pkgPath}`);
  }
  const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const version = typeof parsed?.version === 'string' ? parsed.version.trim() : '';
  if (!version) {
    fail('根目录 package.json 缺少有效的 version 字段。');
  }
  return version;
}

/**
 * 同步 JSON 清单文件中的 version 字段，仅在值不一致时写回以避免无意义的 mtime 变动。
 */
function syncJsonManifestVersion(relativeFile, version) {
  const absolute = path.join(ROOT, relativeFile);
  if (!fs.existsSync(absolute)) {
    fail(`缺少清单文件：${relativeFile}`);
  }
  const raw = fs.readFileSync(absolute, 'utf8');
  const parsed = JSON.parse(raw);
  if (parsed?.version === version) {
    return false;
  }
  parsed.version = version;
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const next = JSON.stringify(parsed, null, 2).replace(/\n/g, eol) + eol;
  fs.writeFileSync(absolute, next, 'utf8');
  log(`同步清单版本：${relativeFile} -> ${version}`);
  return true;
}

const onlyRemoteNode = process.argv.includes('--only-remote-node');
const skipTypecheck = process.argv.includes('--skip-typecheck');
const PLUGIN_VERSION = readPackageVersion();
const gitHead = fs.existsSync(path.join(ROOT, '.git'))
  ? spawnSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    })
  : null;
const envCommitRaw = typeof process.env.AGY_PLUGIN_COMMIT === 'string'
  ? process.env.AGY_PLUGIN_COMMIT.trim()
  : '';
const envCommit = /^[0-9a-f]{7,40}$/i.test(envCommitRaw) ? envCommitRaw.slice(0, 7) : '';
const PLUGIN_COMMIT = (gitHead?.status === 0 ? gitHead.stdout.trim() : '') || envCommit;
log(`插件版本真相源（package.json）：v${PLUGIN_VERSION}`);
if (!onlyRemoteNode) {
  syncJsonManifestVersion('plugin.json', PLUGIN_VERSION);
  syncJsonManifestVersion('src/st-ui-extension/manifest.json', PLUGIN_VERSION);
  syncJsonManifestVersion('src/tt-ui-extension/manifest.json', PLUGIN_VERSION);
  for (const target of ['tt-ui-extension', 'shared/ui']) {
    const dir = path.join(ROOT, 'src', target);
    for (const file of fs.readdirSync(dir, { recursive: true })) {
      if (!file.endsWith('.ts')) continue;
      const source = fs.readFileSync(path.join(dir, file), 'utf8');
      const adapter = target === 'tt-ui-extension' && file === 'tt-host-adapter.ts';
      if (!adapter && /\/(?:script|scripts\/(?:secrets|openai))\.js\b/.test(source)) {
        fail(`TT 宿主导入越界：${target}/${file}`);
      }
      if (/['"`]node:/.test(source)) fail(`TT 禁止 Node 模块：${target}/${file}`);
    }
  }
  log('TT 宿主导入边界检查通过');
}

/* ------------------------------------------------------------------ *
 * 1. 类型检查
 * ------------------------------------------------------------------ */

if (!skipTypecheck) {
  const tscBin = path.join(ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
  if (!fs.existsSync(tscBin)) {
    fail(`未找到 TypeScript：${tscBin}，请先运行 npm install。`);
  }

  log('tsc --noEmit …');
  const tsc = spawnSync(process.execPath, [tscBin, '--noEmit'], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  if (tsc.status !== 0) {
    fail(`类型检查失败（exit ${String(tsc.status)}）。`);
  }
}

/* ------------------------------------------------------------------ *
 * 2. 入口表
 * ------------------------------------------------------------------ */

/**
 * @typedef {{
 *   name: string,
 *   entry: string,
 *   outfile: string,
 *   platform: 'node'|'browser',
 *   format: 'esm'|'iife',
 *   banner?: string,
 *   needsRequireShim?: boolean,
 * }} BuildEntry
 */

/** @type {BuildEntry[]} */
const ENTRIES = [
  {
    name: 'launcher',
    entry: 'src/launcher/index.ts',
    outfile: 'dist/launcher/index.mjs',
    platform: 'node',
    format: 'esm',
    // yaml 为 CJS 包；esbuild 打包进 ESM 时需注入 createRequire 以支持其内部 require。
    needsRequireShim: true,
  },
  {
    name: 'hooks/pre-invocation',
    entry: 'src/hooks/pre-invocation.ts',
    outfile: 'dist/hooks/pre-invocation.mjs',
    platform: 'node',
    format: 'esm',
  },
  {
    name: 'hooks/stop',
    entry: 'src/hooks/stop.ts',
    outfile: 'dist/hooks/stop.mjs',
    platform: 'node',
    format: 'esm',
  },
  {
    name: 'hooks/pre-tool-use',
    entry: 'src/hooks/pre-tool-use.ts',
    outfile: 'dist/hooks/pre-tool-use.mjs',
    platform: 'node',
    format: 'esm',
  },
  {
    name: 'st-server-plugin',
    needsRequireShim: true,
    entry: 'src/st-server-plugin/index.ts',
    outfile: 'dist/st-server-plugin/index.mjs',
    platform: 'node',
    format: 'esm',
  },
  {
    name: 'remote-node',
    entry: 'src/remote-node/index.ts',
    outfile: 'dist/remote-node/index.mjs',
    platform: 'node',
    format: 'esm',
  },
  {
    name: 'local-node',
    entry: 'src/local-node/index.ts',
    outfile: 'dist/local-node/index.mjs',
    platform: 'node',
    format: 'esm',
  },
  {
    name: 'st-ui-extension',
    entry: 'src/st-ui-extension/index.ts',
    outfile: 'dist/st-ui-extension/index.js',
    platform: 'browser',
    format: 'esm',
    banner: '/* Antigravity Tavern Bridge UI — 由 esbuild 打包，零外部依赖。 */',
  },
  {
    name: 'tt-ui-extension',
    entry: 'src/tt-ui-extension/index.ts',
    outfile: 'dist/tt-ui-extension/index.js',
    platform: 'browser',
    format: 'esm',
    banner: '/* Antigravity Tavern Bridge (TauriTavern) UI — 由 esbuild 打包，零外部依赖。 */',
  },
];

const selectedEntries = onlyRemoteNode ? ENTRIES.filter(entry => entry.name === 'remote-node') : ENTRIES;
for (const entry of selectedEntries) {
  if (!fs.existsSync(path.join(ROOT, entry.entry))) {
    fail(`必需入口缺失：${entry.entry}`);
  }
}

/* ------------------------------------------------------------------ *
 * 3. 打包
 * ------------------------------------------------------------------ */

if (!onlyRemoteNode) fs.rmSync(path.join(ROOT, 'dist'), { recursive: true, force: true });

for (const entry of selectedEntries) {
  const absoluteEntry = path.join(ROOT, entry.entry);
  const outfile = path.join(ROOT, entry.outfile);

  const bannerLines = [];
  if (entry.needsRequireShim) {
    bannerLines.push(
      "import { createRequire as __agyCreateRequire } from 'node:module';",
      'const require = __agyCreateRequire(import.meta.url);',
    );
  }
  if (entry.banner) bannerLines.push(entry.banner);

  const buildOptions = {
    metafile: true,
    entryPoints: [absoluteEntry],
    outfile,
    bundle: true,
    platform: entry.platform,
    target: entry.platform === 'browser' ? ['chrome120'] : ['node20'],
    format: entry.format,
    sourcemap: false,
    minify: false,
    legalComments: 'none',
    logLevel: 'warning',
    banner: bannerLines.length > 0 ? { js: bannerLines.join('\n') } : undefined,
    external: entry.platform === 'node' ? ['node:*'] : [],
    define: {
      'process.env.NODE_ENV': '"production"',
      __AGY_PLUGIN_VERSION__: JSON.stringify(PLUGIN_VERSION),
      __AGY_PLUGIN_COMMIT__: JSON.stringify(PLUGIN_COMMIT),
    },
  };
  const { metafile } = await esbuild.build(buildOptions);

  const isolatedNode = entry.name === 'remote-node' || entry.name === 'local-node';
  // Check all resolved inputs, including modules eliminated by tree shaking.
  for (const input of Object.keys(metafile.inputs)) {
    const file = '/' + input.replaceAll('\\', '/').toLowerCase();
    if (isolatedNode &&
        /\/(?:secrets-writer\.ts$|launcher\/|hooks\/|st-server-plugin\/index\.ts$|st-ui-extension\/|tt-ui-extension\/|shared\/ui\/|node_modules\/)/.test(file)) {
      fail(`${entry.name} 禁止依赖：${input}`);
    }
    if (entry.name === 'st-ui-extension' && file.includes('/tt-ui-extension/')) {
      fail(`st-ui-extension 禁止依赖：${input}`);
    }
    if (entry.name === 'tt-ui-extension' &&
        /\/(?:st-ui-extension\/|st-server-plugin\/|node_modules\/|node:)/.test(file)) {
      fail(`tt-ui-extension 禁止依赖：${input}`);
    }
  }
  if (isolatedNode) {
    for (const unit of [...Object.values(metafile.inputs), ...Object.values(metafile.outputs)]) {
      for (const dep of unit.imports) {
        if (dep.external && !dep.path.startsWith('node:')) {
          fail(`${entry.name} 含非 node:* 依赖（metafile 外部依赖）：${dep.path}`);
        }
      }
    }
    log(`${entry.name} 依赖隔离与 metafile 外部依赖门禁通过`);
  }
  if (entry.name === 'tt-ui-extension') {
    for (const unit of [...Object.values(metafile.inputs), ...Object.values(metafile.outputs)]) {
      for (const dep of unit.imports) {
        if (dep.path.startsWith('node:') || dep.external) fail(`TT 禁止外部依赖：${dep.path}`);
      }
    }
    await esbuild.build({ ...buildOptions, write: false, target: ['safari16'] });
    log('TT Safari 16 试编与双向隔离检查通过');

    // Wave 5A 的 TT 入口尚未消费共享 UI，单独试编以覆盖所有共享模块。
    const sharedUi = path.join(ROOT, 'src/shared/ui');
    const { metafile: sharedGraph } = await esbuild.build({
      entryPoints: fs.readdirSync(sharedUi).filter(file => file.endsWith('.ts'))
        .map(file => path.join(sharedUi, file)),
      outdir: path.join(ROOT, 'dist/shared-ui-check'),
      platform: 'browser', format: 'esm', target: ['safari16'], bundle: true,
      define: buildOptions.define, write: false, metafile: true,
    });
    const visiting = new Set();
    const visited = new Set();
    function checkSharedGraph(input) {
      if (visited.has(input)) return;
      if (visiting.has(input)) fail(`共享 UI 循环依赖：${input}`);
      const absolute = path.resolve(input);
      if (!absolute.startsWith(path.join(ROOT, 'src/shared') + path.sep)) {
        fail(`共享 UI 禁止依赖：${input}`);
      }
      visiting.add(input);
      for (const dep of sharedGraph.inputs[input].imports) {
        if (dep.external) fail(`共享 UI 禁止外部依赖：${dep.path}`);
        checkSharedGraph(dep.path);
      }
      visiting.delete(input);
      visited.add(input);
    }
    for (const input of Object.keys(sharedGraph.inputs)) checkSharedGraph(input);
    log('共享 UI Safari 16 试编与依赖检查通过');
  }
  const size = fs.statSync(outfile).size;
  log(`构建完成：${entry.outfile}（${(size / 1024).toFixed(1)} KB）`);
}

/* ------------------------------------------------------------------ *
 * 4. UI 扩展静态资产
 * ------------------------------------------------------------------ */

for (const { name } of selectedEntries.filter(entry => entry.platform === 'browser')) {
  const uiDistDir = path.join(ROOT, 'dist', name);
  const uiSourceDir = path.join(ROOT, 'src', name);
  for (const file of ['manifest.json', 'style.css']) {
    const source = path.join(uiSourceDir, file);
    if (!fs.existsSync(source)) fail(`缺少 UI 扩展静态资产：${source}`);
    const output = path.join(uiDistDir, file);
    if (file === 'style.css' && (name === 'st-ui-extension' || name === 'tt-ui-extension')) {
      const { assembleUiCss } = await import('./ui-css.mjs');
      fs.writeFileSync(output, assembleUiCss(ROOT, name));
    } else {
      fs.copyFileSync(source, output);
    }
    log(
      `复制 UI 资产：dist/${name}/${file}（${(fs.statSync(output).size / 1024).toFixed(1)} KB）`,
    );
  }
}

/* ------------------------------------------------------------------ *
 * 5. 依赖纯度检查（hooks / server plugin 只允许 node:*）
 * ------------------------------------------------------------------ */

function assertNodeOnlyImports(relativeFile) {
  const absolute = path.join(ROOT, relativeFile);
  const source = fs.readFileSync(absolute, 'utf8');
  const specifiers = new Set();
  const importRe = /\bimport\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g;
  const requireRe = /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
  let match;
  while ((match = importRe.exec(source))) specifiers.add(match[1]);
  while ((match = requireRe.exec(source))) specifiers.add(match[1]);
  const offending = [...specifiers].filter(
    (specifier) => !specifier.startsWith('node:'),
  );
  if (offending.length > 0) {
    fail(`${relativeFile} 含非 node:* 依赖：${offending.join(', ')}`);
  }
  log(
    `依赖纯度通过：${relativeFile}（导入：${[...specifiers].join(', ') || '无'}）`,
  );
}

if (!onlyRemoteNode) {
  assertNodeOnlyImports('dist/hooks/pre-invocation.mjs');
  assertNodeOnlyImports('dist/hooks/stop.mjs');
  assertNodeOnlyImports('dist/hooks/pre-tool-use.mjs');
  assertNodeOnlyImports('dist/local-node/index.mjs');
  assertNodeOnlyImports('dist/st-server-plugin/index.mjs');
}
assertNodeOnlyImports('dist/remote-node/index.mjs');

if (!onlyRemoteNode) {
  const metadata = {
    schemaVersion: 1,
    version: PLUGIN_VERSION,
    commit: PLUGIN_COMMIT,
    updatedAt: new Date().toISOString(),
    channel: 'release',
  };
  fs.writeFileSync(
    path.join(ROOT, 'dist', 'st-server-plugin', 'build-meta.json'),
    JSON.stringify(metadata, null, 2) + '\n',
  );
}

log('全部构建通过。');
