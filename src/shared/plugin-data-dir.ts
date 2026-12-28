import os from 'node:os';
import path from 'node:path';

/** Hosts can supply a runtime-file probe to discover legacy CLI installations. */
export function resolvePluginDataDir(
  home = os.homedir(), env = process.env, hasRuntime?: (dir: string) => boolean,
): string {
  const injected = env.AGY_TAVERN_PLUGIN_DATA?.trim() || env.PLUGIN_DATA?.trim();
  if (injected) return path.resolve(injected);
  const root = (name: string) => path.join(home, '.gemini', name, 'plugin_data', 'antigravity-tavern-plugin');
  const desktop = root('antigravity');
  const cli = root('antigravity-cli');
  return hasRuntime && !hasRuntime(desktop) && hasRuntime(cli) ? cli : desktop;
}
