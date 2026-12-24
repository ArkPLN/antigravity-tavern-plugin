import fs from 'node:fs';
import path from 'node:path';

/** Keep shared rules at their original cascade positions, including mobile overrides. */
export function assembleUiCss(
  root,
  name,
  { shared = name === 'st-ui-extension' || name === 'tt-ui-extension' } = {},
) {
  const host = fs.readFileSync(path.join(root, 'src', name, 'style.css'), 'utf8');
  if (!shared) return host;
  const source = fs.readFileSync(path.join(root, 'src/shared/ui/acp.css'), 'utf8');
  const parts = source.split(/^\/\* @acp ([\w-]+) \*\/\r?\n/gm);
  const sections = new Map();
  if (parts[0].trim()) throw new Error('Unassigned shared CSS');
  for (let i = 1; i < parts.length; i += 2) {
    if (sections.has(parts[i])) throw new Error('Duplicate CSS section ' + parts[i]);
    sections.set(parts[i], parts[i + 1].trimEnd());
  }
  const css = host.replace(/\/\* @include-acp ([\w-]+) \*\//g, (_, key) => {
    const rules = sections.get(key);
    if (!rules) throw new Error('Unknown or empty CSS section ' + key);
    sections.delete(key);
    return rules;
  });
  if (sections.size) throw new Error('Missing CSS slots for ' + [...sections].join(', '));
  return css;
}
