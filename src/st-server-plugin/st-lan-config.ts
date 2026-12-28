import fs from 'node:fs';
import path from 'node:path';
import {
  applyLanAccessToStConfig, collectLocalLanUrls, lanStatus, readPatchedConfig, writableConfig,
} from '../launcher/config-patcher.js';
import type { LanAccessUpdateRequest, LanAccessUpdateResponse } from '../shared/ui/acp-types.js';

type Launcher = {
  request(payload?: LanAccessUpdateRequest): Promise<{
    ok: boolean; status: number; body: Record<string, unknown> | null;
  }>;
  reload(): void;
};

export class LanConfigError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

function validate(body: Record<string, unknown>, remote: boolean): LanAccessUpdateRequest {
  if (remote && body.authMode === 'no_password') {
    throw new LanConfigError(400, 'NO_PASSWORD_FORBIDDEN', '远程开启必须设置访问密码。');
  }
  if (typeof body.enabled !== 'boolean') throw new LanConfigError(400, 'invalid_body', '请求参数非法。');
  if (!body.enabled) return { enabled: false };
  const authMode = body.authMode ?? (remote ? 'keep_password' : undefined);
  if (authMode === 'keep_password') return { enabled: true, authMode };
  if (authMode === 'no_password') {
    if (body.confirmNoPassword !== true) throw new LanConfigError(400, 'confirmation_required', '请确认无密码开启。');
    return { enabled: true, authMode, confirmNoPassword: true };
  }
  if (authMode !== 'password') throw new LanConfigError(400, 'invalid_auth_mode', '请选择认证方式。');
  const username = typeof body.username === 'string' && body.username.trim() || 'user';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!password.trim()) throw passwordRequired();
  if (username.length > 64 || password.length > 128 || /[\u0000-\u001f\u007f]/.test(username + password)) {
    throw new LanConfigError(400, 'invalid_credentials', '用户名或密码长度超限或含控制字符。');
  }
  return { enabled: true, authMode, username, password };
}

function passwordRequired() {
  return new LanConfigError(400, 'PASSWORD_REQUIRED', '请先设置访问密码。');
}

function localConfig(docker: boolean) {
  const args = (globalThis as { COMMAND_LINE_ARGS?: { configPath?: unknown } }).COMMAND_LINE_ARGS;
  const custom = args?.configPath;
  // Explicit paths are authoritative. Never edit an unrelated cwd file if the custom file disappears.
  const file = path.resolve(typeof custom === 'string' && custom.trim() ? custom : 'config.yaml');
  const exists = fs.existsSync(file);
  const parsed = exists ? readPatchedConfig(file) : null;
  const writable = !!parsed && !docker && writableConfig(file);
  const state = parsed ? lanStatus(parsed) : { enabled: false, hasPassword: false, username: 'user', host: '' };
  const port = parsed ? Number(parsed.port ?? 8000) : 0;
  const message = docker ? 'Docker 环境只读，请通过容器配置或环境变量调整。'
    : !exists ? '未定位到 config.yaml' : !parsed ? '无法读取或解析 config.yaml，请检查文件内容和权限。'
    : !writable ? 'config.yaml 只读，请检查文件和目录权限。' : undefined;
  const status: LanAccessUpdateResponse = {
    ok: true, supported: writable, readable: !!parsed, writable, ...state, port,
    managedBy: docker ? 'docker' : exists ? 'direct' : 'unknown',
    restartMode: docker || !exists ? 'external' : 'manual',
    loopbackClient: false, message,
    lanUrls: !state.enabled ? [] : state.host === '0.0.0.0' || state.host === '::'
      ? collectLocalLanUrls(port) : ['http://' + state.host + ':' + port + '/'],
  };
  return { file, status };
}

export function createHostLanAccess(options: {
  launcher?: () => Launcher | undefined;
  local?: boolean;
  docker?: boolean;
} = {}) {
  const remote = !options.local;
  type AfterResponse = (reload: () => void) => void;
  async function run(input?: LanAccessUpdateRequest, afterResponse?: AfterResponse): Promise<LanAccessUpdateResponse> {
    const launcher = options.launcher?.();
    const common = { allowNoPassword: !remote, loopbackClient: !remote };
    const result = await launcher?.request(input);
    // Only transport failures may bypass Launcher policy and use the local file.
    if (launcher && result && (result.ok || result.status !== 0)) {
      const body = result.body ?? {};
      const success = result.ok && body.ok === true;
      if (input && !success) {
        if (body.error === 'password_not_configured') throw passwordRequired();
        throw new LanConfigError(result.status >= 400 ? result.status : 502, 'lan_access_failed', 'Launcher 更新局域网配置失败。');
      }
      const supported = success && body.supported === true;
      if (input) {
        if (afterResponse) afterResponse(() => launcher.reload());
        else launcher.reload();
      }
      return {
        ...common, ok: true, supported, readable: supported, writable: supported,
        managedBy: 'launcher', restartMode: 'automatic', restarting: !!input,
        enabled: body.enabled === true, hasPassword: body.hasPassword === true,
        username: typeof body.username === 'string' ? body.username : 'user',
        host: typeof body.host === 'string' ? body.host : '', port: Number(body.port) || 0,
        lanUrls: Array.isArray(body.lanUrls) ? body.lanUrls.filter((v): v is string => typeof v === 'string') : [],
        message: supported ? undefined : 'Launcher 无法读取托管的 config.yaml。',
      };
    }
    const docker = options.docker ?? fs.existsSync('/.dockerenv');
    const { file, status } = localConfig(docker);
    if (!input) return { ...status, ...common };
    if (!status.writable) throw new LanConfigError(409, 'config_read_only', status.message!);
    const patch = applyLanAccessToStConfig(file, input);
    if (!patch.ok) {
      if (patch.error === 'password_not_configured') throw passwordRequired();
      throw new LanConfigError(500, 'config_write_failed', '写入 config.yaml 失败，请检查配置和文件权限。');
    }
    return { ...localConfig(docker).status, ...common, restarting: false, requiresManualRestart: true };
  }
  return {
    getStatus: () => run(),
    update: async (body: Record<string, unknown>, afterResponse?: AfterResponse) =>
      run(validate(body, remote), afterResponse),
  };
}
