/**
 * 节点级官方提示词与 Agent 档位（`nodePromptProfile`）共享契约与纯函数校验。
 *
 * 依赖纯度：零第三方依赖、零 `node:*` 依赖，驱动层 / 节点服务端 / ST 服务端 / 浏览器前端均可直接复用。
 * 日志红线：本模块绝不涉及任何提示词正文或凭据，仅处理枚举、版本号与确认状态。
 */

export const NODE_PROMPT_PROFILE_VERSION = 1 as const;
export const NODE_PROMPT_PROFILE_CAPABILITY_VERSION = 1 as const;
/** 会话创建期提示词绑定契约版本（v2：第一档 official_default 彻底省略内置 systemPrompt.append，旧 v1 会话自动重建）。 */
export const SESSION_PROMPT_BINDING_VERSION = 2 as const;
export const NODE_PROMPT_PROFILE_FILE_NAME = 'node-prompt-profile.json';

/** 官方 Agent 提示词档位（单一状态字段，杜绝双字段非法组合）。 */
export type AcpPromptProfileTier =
  | 'official_default'
  | 'narrative'
  | 'exclude_default';

/** 底层 ACP 进程启动模式（第一档不传 --agent；第二/三档传 --agent agy-tavern-narrative）。 */
export type AcpPromptAgentMode = 'official_default' | 'custom_agent';

/** 档位未按目标生效时的脱敏降级原因。 */
export type AcpPromptProfileDegradedReason =
  | 'custom_args'
  | 'agent_flag_unsupported'
  | 'legacy_node'
  | 'direct_manager';

/** 与 `NarrativeToolGuardrailMode` 同构的只读字面量联合（避免反向依赖 node:* 模块）。 */
export type PromptBindingGuardrailMode = 'none' | 'always' | 'on_demand';

/** 持久化于 `<nodeDataDir>/node-prompt-profile.json` 的节点档位记录。 */
export interface NodePromptProfileRecord {
  version: 1;
  tier: AcpPromptProfileTier;
  /** 高风险档是否已解锁（持久记住，直到点击「恢复默认并重新锁定」）。 */
  riskUnlocked: boolean;
  /** 仅针对第三档当前启用态：离开第三档即清为 false，下次再开须重新二次确认。 */
  excludeDefaultConfirmed: boolean;
  riskAcknowledgedAt: string | null;
  /** 单调递增修订号（每次成功写入 +1，用于多客户端同步与并发防覆盖）。 */
  revision: number;
  updatedAt: number;
}

/** 对外暴露给 ST / TT / 控制台的节点档位只读快照。 */
export interface NodePromptProfileSnapshot {
  supported: boolean;
  writable: boolean;
  nodeId?: string;
  tier: AcpPromptProfileTier;
  effectiveTier: AcpPromptProfileTier;
  riskUnlocked: boolean;
  excludeDefaultConfirmed: boolean;
  riskAcknowledgedAt: string | null;
  revision: number;
  updatedAt: number;
  degradedReason?: AcpPromptProfileDegradedReason | null;
}

/** 节点档位修改请求载荷（强制带 `expectedRevision` 防多端覆盖）。 */
export interface NodePromptProfileUpdateRequest {
  nodeId?: string;
  expectedRevision: number;
  tier?: AcpPromptProfileTier;
  riskUnlocked?: boolean;
  excludeDefaultConfirmed?: boolean;
  restoreDefault?: boolean;
}

/** 节点与会话存储共同持久化的创建期档位绑定（老会话无此字段时反序列化为 `unknown`）。 */
export interface SessionPromptBinding {
  tier: AcpPromptProfileTier | 'unknown';
  toolGuardrailMode: PromptBindingGuardrailMode;
  promptConfigVersion: number;
  /** 会话级允许读取的 prompt-library 作用域目录名（`none` 或 native_skill 时恒为 `null`）。 */
  allowedReadScopeDir?: string | null;
  /** 会话级是否允许读取 `.agents/skills/agy-tp-*` 托管 Skill。 */
  allowManagedSkills?: boolean;
  /** 可选：该会话绑定的对话作用域标识（例如 `chat-<hash>`），用于防止重复 ensure 跨聊天改绑。 */
  chatScopeKey?: string | null;
}

export type NodePromptProfileUpdateResult =
  | {
      ok: true;
      next: NodePromptProfileRecord;
      changed: boolean;
      processRestartRequired: boolean;
      sessionResetRequired: boolean;
    }
  | {
      ok: false;
      status: 400 | 409;
      code: 'INVALID_PROMPT_PROFILE' | 'REVISION_CONFLICT' | 'RISK_NOT_CONFIRMED';
      message: string;
    };

export function isAcpPromptProfileTier(raw: unknown): raw is AcpPromptProfileTier {
  return raw === 'official_default' || raw === 'narrative' || raw === 'exclude_default';
}

export function isPromptBindingGuardrailMode(raw: unknown): raw is PromptBindingGuardrailMode {
  return raw === 'none' || raw === 'always' || raw === 'on_demand';
}

export function isPromptProfileDegradedReason(
  raw: unknown,
): raw is AcpPromptProfileDegradedReason {
  return (
    raw === 'custom_args' ||
    raw === 'agent_flag_unsupported' ||
    raw === 'legacy_node' ||
    raw === 'direct_manager'
  );
}

/** 当前档位是否需要向 `agy acp` 传递 `--agent agy-tavern-narrative`。 */
export function usesCustomNarrativeAgent(tier: AcpPromptProfileTier): boolean {
  return tier === 'narrative' || tier === 'exclude_default';
}

/**
 * 当前档位与工具提示词组合下，是否应省略内置 `systemPrompt.append` 叙事护栏。
 *
 * - 第一档 `official_default`：一律省略（最贴近官方原生 `session/new` 协议帧，
 *   工具仍由工作区 `PreToolUse` Hook 物理兜底，按需工具提示词通过 `AGENTS.md` / 原生 Skill 生效）；
 * - 第二档 `narrative`：保留内置叙事护栏；
 * - 第三档 `exclude_default`：未开工具提示词（`none`）时省略，开启工具提示词时保留读取引导护栏。
 */
export function shouldOmitBuiltinSystemPromptGuardrail(
  tier: AcpPromptProfileTier,
  toolGuardrailMode: PromptBindingGuardrailMode = 'none',
): boolean {
  if (tier === 'official_default') return true;
  if (tier === 'exclude_default') return toolGuardrailMode === 'none';
  return false;
}

export function getPromptAgentMode(tier: AcpPromptProfileTier): AcpPromptAgentMode {
  return usesCustomNarrativeAgent(tier) ? 'custom_agent' : 'official_default';
}

export function defaultNodePromptProfileRecord(now = 0): NodePromptProfileRecord {
  return {
    version: NODE_PROMPT_PROFILE_VERSION,
    tier: 'official_default',
    riskUnlocked: false,
    excludeDefaultConfirmed: false,
    riskAcknowledgedAt: null,
    revision: 0,
    updatedAt: Number.isFinite(now) && now > 0 ? Math.trunc(now) : 0,
  };
}

/** 严格归一化磁盘/网络记录：任何非法或缺失组合一律安全回落至 `official_default`。 */
export function normalizeNodePromptProfileRecord(raw: unknown): NodePromptProfileRecord {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return defaultNodePromptProfileRecord();
  }
  const obj = raw as Record<string, unknown>;
  const rawTier: AcpPromptProfileTier = isAcpPromptProfileTier(obj.tier)
    ? obj.tier
    : 'official_default';
  const riskUnlocked = obj.riskUnlocked === true;
  const excludeDefaultConfirmed =
    rawTier === 'exclude_default' && riskUnlocked && obj.excludeDefaultConfirmed === true;
  const tier: AcpPromptProfileTier =
    rawTier === 'exclude_default' && !excludeDefaultConfirmed ? 'official_default' : rawTier;
  const riskAcknowledgedAt =
    riskUnlocked && typeof obj.riskAcknowledgedAt === 'string' && obj.riskAcknowledgedAt.trim()
      ? obj.riskAcknowledgedAt.trim().slice(0, 64)
      : null;
  const revNum = Number(obj.revision);
  const revision = Number.isSafeInteger(revNum) && revNum >= 0 ? revNum : 0;
  const updatedNum = Number(obj.updatedAt);
  const updatedAt = Number.isFinite(updatedNum) && updatedNum > 0 ? Math.trunc(updatedNum) : 0;
  return {
    version: NODE_PROMPT_PROFILE_VERSION,
    tier,
    riskUnlocked,
    excludeDefaultConfirmed,
    riskAcknowledgedAt,
    revision,
    updatedAt,
  };
}

export function buildNodePromptProfileSnapshot(
  record: NodePromptProfileRecord,
  options: {
    supported?: boolean;
    writable?: boolean;
    nodeId?: string;
    effectiveTier?: AcpPromptProfileTier;
    degradedReason?: AcpPromptProfileDegradedReason | null;
  } = {},
): NodePromptProfileSnapshot {
  const normalized = normalizeNodePromptProfileRecord(record);
  const degradedReason = isPromptProfileDegradedReason(options.degradedReason)
    ? options.degradedReason
    : null;
  const effectiveTier: AcpPromptProfileTier = isAcpPromptProfileTier(options.effectiveTier)
    ? options.effectiveTier
    : degradedReason === 'agent_flag_unsupported' ||
        degradedReason === 'custom_args' ||
        degradedReason === 'direct_manager'
      ? 'official_default'
      : normalized.tier;
  return {
    supported: options.supported !== false,
    writable: options.writable !== false && options.supported !== false,
    ...(typeof options.nodeId === 'string' && options.nodeId.trim()
      ? { nodeId: options.nodeId.trim() }
      : {}),
    tier: normalized.tier,
    effectiveTier,
    riskUnlocked: normalized.riskUnlocked,
    excludeDefaultConfirmed: normalized.excludeDefaultConfirmed,
    riskAcknowledgedAt: normalized.riskAcknowledgedAt,
    revision: normalized.revision,
    updatedAt: normalized.updatedAt,
    degradedReason,
  };
}

/** 旧版远端节点（缺少 `promptProfileVersion` 能力）的保守只读降级快照。 */
export function buildLegacyNodePromptProfileSnapshot(nodeId?: string): NodePromptProfileSnapshot {
  return {
    supported: false,
    writable: false,
    ...(nodeId ? { nodeId } : {}),
    tier: 'official_default',
    effectiveTier: 'narrative',
    riskUnlocked: false,
    excludeDefaultConfirmed: false,
    riskAcknowledgedAt: null,
    revision: 0,
    updatedAt: 0,
    degradedReason: 'legacy_node',
  };
}

/** 归一化直连/未知外部输入快照（前端与桥接通用）。 */
export function normalizeNodePromptProfileSnapshot(
  raw: unknown,
): NodePromptProfileSnapshot | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const supported = obj.supported === true;
  const writable = supported && obj.writable !== false;
  const record = normalizeNodePromptProfileRecord(obj);
  const degradedReason = isPromptProfileDegradedReason(obj.degradedReason)
    ? obj.degradedReason
    : null;
  const effectiveTier: AcpPromptProfileTier = isAcpPromptProfileTier(obj.effectiveTier)
    ? obj.effectiveTier
    : supported
      ? record.tier
      : 'narrative';
  return {
    supported,
    writable,
    ...(typeof obj.nodeId === 'string' && obj.nodeId.trim() ? { nodeId: obj.nodeId.trim() } : {}),
    tier: record.tier,
    effectiveTier,
    riskUnlocked: record.riskUnlocked,
    excludeDefaultConfirmed: record.excludeDefaultConfirmed,
    riskAcknowledgedAt: record.riskAcknowledgedAt,
    revision: record.revision,
    updatedAt: record.updatedAt,
    degradedReason,
  };
}

/**
 * 节点写接口强校验与状态转移（Fail-Closed）。
 *
 * 规则：
 * 1. 强制校验 `expectedRevision === current.revision`，不匹配回 409 `REVISION_CONFLICT`；
 * 2. `restoreDefault: true` 原子清回第一档并重新锁定风险档；
 * 3. 目标为 `exclude_default` 时强制要求 `riskUnlocked === true && excludeDefaultConfirmed === true`；
 * 4. 离开 `exclude_default` 自动清 `excludeDefaultConfirmed = false`（下次再开仍需二次确认）；
 * 5. 重新锁定（`riskUnlocked: false`）不得停留在 `exclude_default` 且清空确认时间。
 */
export function validateAndApplyNodePromptProfileUpdate(
  currentRaw: NodePromptProfileRecord,
  body: unknown,
  now = Date.now(),
): NodePromptProfileUpdateResult {
  const current = normalizeNodePromptProfileRecord(currentRaw);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_PROMPT_PROFILE',
      message: '请求体必须为 JSON 对象。',
    };
  }
  const source = body as Record<string, unknown>;
  const expectedRevision = source.expectedRevision;
  if (
    typeof expectedRevision !== 'number' ||
    !Number.isSafeInteger(expectedRevision) ||
    expectedRevision < 0
  ) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_PROMPT_PROFILE',
      message: '必须提供合法的非负整数 expectedRevision。',
    };
  }
  if (expectedRevision !== current.revision) {
    return {
      ok: false,
      status: 409,
      code: 'REVISION_CONFLICT',
      message: '节点提示词档位已被其他客户端更新，请刷新最新状态后重试。',
    };
  }

  const ts = Number.isFinite(now) && now > 0 ? Math.trunc(now) : Date.now();
  if (source.restoreDefault === true) {
    const changed =
      current.tier !== 'official_default' ||
      current.riskUnlocked !== false ||
      current.excludeDefaultConfirmed !== false ||
      current.riskAcknowledgedAt !== null;
    const next: NodePromptProfileRecord = {
      version: NODE_PROMPT_PROFILE_VERSION,
      tier: 'official_default',
      riskUnlocked: false,
      excludeDefaultConfirmed: false,
      riskAcknowledgedAt: null,
      revision: changed ? current.revision + 1 : current.revision,
      updatedAt: changed ? ts : current.updatedAt,
    };
    return {
      ok: true,
      next,
      changed,
      processRestartRequired: usesCustomNarrativeAgent(current.tier),
      sessionResetRequired: current.tier !== 'official_default',
    };
  }

  const hasTier = Object.prototype.hasOwnProperty.call(source, 'tier');
  const hasUnlock = Object.prototype.hasOwnProperty.call(source, 'riskUnlocked');
  const hasConfirm = Object.prototype.hasOwnProperty.call(source, 'excludeDefaultConfirmed');
  if (!hasTier && !hasUnlock && !hasConfirm) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_PROMPT_PROFILE',
      message: '至少需要提供 tier、riskUnlocked、excludeDefaultConfirmed 或 restoreDefault 之一。',
    };
  }

  let nextTier: AcpPromptProfileTier = current.tier;
  if (hasTier) {
    if (!isAcpPromptProfileTier(source.tier)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_PROMPT_PROFILE',
        message: '不支持的提示词档位。',
      };
    }
    nextTier = source.tier;
  }

  let nextRiskUnlocked = current.riskUnlocked;
  if (hasUnlock) {
    if (typeof source.riskUnlocked !== 'boolean') {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_PROMPT_PROFILE',
        message: 'riskUnlocked 必须为布尔值。',
      };
    }
    nextRiskUnlocked = source.riskUnlocked;
  }

  let nextExcludeConfirmed =
    nextTier === 'exclude_default' ? current.excludeDefaultConfirmed : false;
  if (hasConfirm) {
    if (typeof source.excludeDefaultConfirmed !== 'boolean') {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_PROMPT_PROFILE',
        message: 'excludeDefaultConfirmed 必须为布尔值。',
      };
    }
    nextExcludeConfirmed = source.excludeDefaultConfirmed;
  }

  if (nextTier === 'exclude_default') {
    if (!nextRiskUnlocked || !nextExcludeConfirmed) {
      return {
        ok: false,
        status: 400,
        code: 'RISK_NOT_CONFIRMED',
        message: '启用第三档（excludeDefaultComponents）前必须先解锁高风险档并完成二次确认。',
      };
    }
  } else {
    // 离开第三档立即清除本次开启确认态，保证下次再开仍须重新二次确认。
    nextExcludeConfirmed = false;
  }

  const nextAcknowledgedAt = nextRiskUnlocked
    ? current.riskAcknowledgedAt || new Date(ts).toISOString()
    : null;

  const changed =
    nextTier !== current.tier ||
    nextRiskUnlocked !== current.riskUnlocked ||
    nextExcludeConfirmed !== current.excludeDefaultConfirmed ||
    nextAcknowledgedAt !== current.riskAcknowledgedAt;

  const next: NodePromptProfileRecord = {
    version: NODE_PROMPT_PROFILE_VERSION,
    tier: nextTier,
    riskUnlocked: nextRiskUnlocked,
    excludeDefaultConfirmed: nextExcludeConfirmed,
    riskAcknowledgedAt: nextAcknowledgedAt,
    revision: changed ? current.revision + 1 : current.revision,
    updatedAt: changed ? ts : current.updatedAt,
  };

  return {
    ok: true,
    next,
    changed,
    processRestartRequired:
      usesCustomNarrativeAgent(current.tier) !== usesCustomNarrativeAgent(nextTier),
    sessionResetRequired: current.tier !== nextTier,
  };
}

const SAFE_SCOPE_DIR_RE = /^(?:global|chat-[0-9a-f]{16})$/;

export function normalizeSessionPromptBinding(raw: unknown): SessionPromptBinding {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      tier: 'unknown',
      toolGuardrailMode: 'none',
      promptConfigVersion: 0,
      allowedReadScopeDir: null,
      allowManagedSkills: false,
    };
  }
  const obj = raw as Record<string, unknown>;
  const tier: AcpPromptProfileTier | 'unknown' = isAcpPromptProfileTier(obj.tier)
    ? obj.tier
    : 'unknown';
  const toolGuardrailMode: PromptBindingGuardrailMode = isPromptBindingGuardrailMode(
    obj.toolGuardrailMode,
  )
    ? obj.toolGuardrailMode
    : 'none';
  const ver = Number(obj.promptConfigVersion);
  const promptConfigVersion = Number.isSafeInteger(ver) && ver > 0 ? ver : 0;
  const rawScope = typeof obj.allowedReadScopeDir === 'string' ? obj.allowedReadScopeDir.trim() : '';
  const allowedReadScopeDir =
    toolGuardrailMode !== 'none' && SAFE_SCOPE_DIR_RE.test(rawScope) ? rawScope : null;
  const allowManagedSkills =
    toolGuardrailMode !== 'none' && obj.allowManagedSkills === true;
  const rawChatScope = typeof obj.chatScopeKey === 'string' ? obj.chatScopeKey.trim() : '';
  const chatScopeKey = SAFE_SCOPE_DIR_RE.test(rawChatScope) ? rawChatScope : null;
  return {
    tier,
    toolGuardrailMode,
    promptConfigVersion,
    allowedReadScopeDir,
    allowManagedSkills,
    ...(chatScopeKey ? { chatScopeKey } : {}),
  };
}

export function createSessionPromptBinding(
  tier: AcpPromptProfileTier,
  toolGuardrailMode: PromptBindingGuardrailMode,
  readPolicy?: {
    allowedReadScopeDir?: string | null;
    allowManagedSkills?: boolean;
    chatScopeKey?: string | null;
  },
): SessionPromptBinding {
  const rawScope =
    typeof readPolicy?.allowedReadScopeDir === 'string'
      ? readPolicy.allowedReadScopeDir.trim()
      : '';
  const allowedReadScopeDir =
    toolGuardrailMode !== 'none' && SAFE_SCOPE_DIR_RE.test(rawScope) ? rawScope : null;
  const allowManagedSkills =
    toolGuardrailMode !== 'none' && readPolicy?.allowManagedSkills === true;
  const rawChatScope =
    typeof readPolicy?.chatScopeKey === 'string' ? readPolicy.chatScopeKey.trim() : '';
  const chatScopeKey = SAFE_SCOPE_DIR_RE.test(rawChatScope) ? rawChatScope : null;
  return {
    tier,
    toolGuardrailMode,
    promptConfigVersion: SESSION_PROMPT_BINDING_VERSION,
    allowedReadScopeDir,
    allowManagedSkills,
    ...(chatScopeKey ? { chatScopeKey } : {}),
  };
}

export function doesSessionReadPolicyMatch(
  binding: SessionPromptBinding | null | undefined,
  expected: {
    allowedReadScopeDir: string | null;
    allowManagedSkills: boolean;
    chatScopeKey?: string | null;
  },
): boolean {
  if (!binding) return false;
  const boundScope = binding.allowedReadScopeDir ?? null;
  const boundSkills = binding.allowManagedSkills === true;
  if (boundScope !== (expected.allowedReadScopeDir ?? null)) return false;
  if (boundSkills !== (expected.allowManagedSkills === true)) return false;
  return !expected.chatScopeKey || binding.chatScopeKey === expected.chatScopeKey;
}

export function doesSessionPromptBindingMatch(
  binding: SessionPromptBinding | null | undefined,
  expectedTier: AcpPromptProfileTier,
  expectedGuardrailMode: PromptBindingGuardrailMode,
): boolean {
  if (!binding) return false;
  if (binding.tier === 'unknown') return false;
  if (binding.promptConfigVersion < SESSION_PROMPT_BINDING_VERSION) return false;
  return (
    binding.tier === expectedTier &&
    binding.toolGuardrailMode === expectedGuardrailMode
  );
}
