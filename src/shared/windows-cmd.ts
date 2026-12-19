/** 将单个参数安全转义为 Windows `cmd.exe` 可识别的字面量（防空格拆参、防 `%VAR%` 展开与元字符注入）。 */
function quoteWindowsCmdToken(token: string): string {
  if (/["\r\n\0]/.test(token)) throw new Error('Invalid Windows cmd argument');
  if (token.length === 0) return '""';
  if (/^[A-Za-z0-9._:/\\-]+$/.test(token)) return token;
  const escaped = token
    .replace(/(\\+)$/, '$1$1')
    .replace(/%/g, '"^%"');
  return `"${escaped}"`;
}

/** 为 Windows `.cmd` / `.bat` 构造 `cmd.exe /d /v:off /s /c` 安全命令行。 */
export function buildWindowsCmdInvocation(
  bin: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv,
): { command: string; args: string[] } {
  const comspecRaw = env.ComSpec ?? env.COMSPEC ?? 'cmd.exe';
  const command = typeof comspecRaw === 'string' && comspecRaw.trim() ? comspecRaw.trim() : 'cmd.exe';
  const inner = [quoteWindowsCmdToken(bin), ...args.map(quoteWindowsCmdToken)].join(' ');
  return {
    command,
    args: ['/d', '/v:off', '/s', '/c', `"${inner}"`],
  };
}
