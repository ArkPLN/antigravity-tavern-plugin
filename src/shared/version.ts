/**
 * 插件版本号单点读取模块（零第三方依赖、Node 与浏览器通用）。
 *
 * 唯一真相源为仓库根目录 `package.json` 的 `version` 字段，由构建脚本
 * （`scripts/build.mjs`）、测试脚本（`scripts/test.mjs`）及 `vitest.config.mts`
 * 在编译期通过 `define.__AGY_PLUGIN_VERSION__` 静态注入。
 */

declare const __AGY_PLUGIN_VERSION__: string | undefined;
declare const __AGY_PLUGIN_COMMIT__: string | undefined;

export const AGY_PLUGIN_VERSION: string =
  typeof __AGY_PLUGIN_VERSION__ === 'string' && __AGY_PLUGIN_VERSION__
    ? __AGY_PLUGIN_VERSION__
    : '0.0.0-dev';

export const PLUGIN_VERSION = AGY_PLUGIN_VERSION;
export const PLUGIN_COMMIT: string =
  typeof __AGY_PLUGIN_COMMIT__ === 'string' ? __AGY_PLUGIN_COMMIT__.trim() : '';
export const MIN_RECOMMENDED_AGY_VERSION: string = '';
export const OFFICIAL_PLUGIN_REPO_URL = 'https://github.com/Stalker457/antigravity-tavern-plugin.git';
export const OFFICIAL_AGY_INSTALL_SH_URL = 'https://antigravity.google/cli/install.sh';
export const OFFICIAL_AGY_INSTALL_PS1_URL = 'https://antigravity.google/cli/install.ps1';

const semver = /^v?((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))(?:-([\da-z-]+(?:\.[\da-z-]+)*))?(?:\+[\da-z-]+(?:\.[\da-z-]+)*)?$/i;

function parseVersion(value: string) {
  const match = semver.exec(value.trim());
  if (!match) return;
  const pre = match[2]?.split('.') ?? [];
  if (pre.some(part => /^0\d+$/.test(part))) return;
  return { core: match[1]!.split('.'), pre };
}

export function parseAgyVersionOutput(raw: string): string {
  for (const token of raw.split(/[^\w.+-]+/)) {
    if (parseVersion(token)) return token.replace(/^v/i, '').split('+')[0]!;
  }
  return '';
}

export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return 0;
  const x = left.core.concat(left.pre);
  const y = right.core.concat(right.pre);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const l = x[i], r = y[i];
    if (l === r) continue;
    if (l === undefined) return i === 3 ? 1 : -1;
    if (r === undefined) return i === 3 ? -1 : 1;
    const numeric = /^\d+$/.test(l);
    if (numeric !== /^\d+$/.test(r)) return numeric ? -1 : 1;
    if (numeric && l.length !== r.length) return l.length < r.length ? -1 : 1;
    return l < r ? -1 : 1;
  }
  return 0;
}

export function isAgyVersionOutdated(current: string, minRequired = MIN_RECOMMENDED_AGY_VERSION): boolean {
  return !!current && !!minRequired && compareSemver(current, minRequired) < 0;
}
