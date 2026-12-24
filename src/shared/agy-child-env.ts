/** Only for direct agy children, never the launcher → SillyTavern environment. */
export function sanitizeAgyChildEnv(env: Record<string, string | undefined>): Record<string, string> {
  const secret = /^AGY_(?:STANDALONE_|(?:TAVERN_BRIDGE|REMOTE_NODE|BRIDGE|NODE)_SECRET$)/i;
  return Object.fromEntries(Object.entries(env).filter(
    (entry): entry is [string, string] => entry[1] !== undefined && !secret.test(entry[0]),
  ));
}
