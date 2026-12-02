import type { Credential } from '@openpa/core';
import type { BridgeClient } from './BridgeClient.js';

/**
 * auth.*（ADR-004）：凭据只经 Bridge 进出 Kotlin 侧加密存储（EncryptedSharedPreferences）。
 * 内核只持 Credential 影子；key 参数只进 Kotlin，不回传内核。
 * 这些函数由壳 / 设置页调用，不属于 ModelAdapter。
 *
 * 语义约定（2026-12-02 灰子批示 D-A~D-E，见 ADR-004 v1.2.0 / 契约 v0.2.1）：
 * - auth.revoke = 本地解绑（删本地密文 + 清内存引用 + 清 verifier）。平台无远程吊销 API，
 *   服务端 Key 仍有效、仍可能扣费；UI 必须提示并深链 https://tokendance.space/keys。
 * - auth.status 纯本地读元数据，不做存活探测（不引入需凭据的请求）。
 * - 手填 Key 的输入入口为原生（Android Dialog / 原生设置页），明文不经 WebView DOM /
 *   Bridge JSON / V8；壳侧须把 auth.setApiKey 的 params 视为敏感字段，禁止打日志。
 * - auth.beginOAuth 由 Kotlin 预填最小权限默认值（expiration / limit，数值 M3 定）；
 *   用户在授权页可覆盖且应用事后无从得知 → UI 不承诺具体有效期 / 限额。
 * - S256 全程开启是 openPA 的选择（回环授权码经本机明文 HTTP，PKCE 防截获）；
 *   平台仅对 headless 强制 S256。
 * - loopback 完成通知 = TS 轮询 auth.status（2–3s，上限 10min），不新增 evt。
 */

/** 纯本地读元数据（source / label / boundAt），不做存活探测。 */
export function authStatus(client: BridgeClient): Promise<Credential | null> {
  return client.call<Credential | null>('auth.status');
}

/** key 只进 Kotlin 加密存储；params 含明文，Bridge 层禁打日志（输入入口为原生，M3）。 */
export function authSetApiKey(client: BridgeClient, key: string, label?: string): Promise<Credential> {
  return client.call<Credential>('auth.setApiKey', { key, label });
}

/**
 * OAuth：S256 PKCE（openPA 两种模式全程开启；平台仅对 headless 强制）；verifier 留在 Kotlin 侧。
 * headless 用户粘贴授权码；loopback Kotlin 起回环服务（M4），完成通知走轮询 auth.status。
 */
export function authBeginOAuth(
  client: BridgeClient,
  mode: 'headless' | 'loopback',
): Promise<{ authUrl: string; codeChallenge: string }> {
  return client.call<{ authUrl: string; codeChallenge: string }>('auth.beginOAuth', { mode });
}

export function authExchange(client: BridgeClient, code: string): Promise<Credential> {
  return client.call<Credential>('auth.exchange', { code });
}

/**
 * 本地解绑：删本地密文 + 清内存引用 + 清 verifier。
 * 平台无远程吊销 API——服务端 Key 仍有效、仍可能扣费（UI 需提示并深链 https://tokendance.space/keys）。
 */
export function authRevoke(client: BridgeClient): Promise<{ ok: true }> {
  return client.call<{ ok: true }>('auth.revoke');
}
