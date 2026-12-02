<!--AIGC: {"Label":"1","ContentProducer":"Alice-Miyang","ProduceID":"alice-doc-20261201125554-22f0644d","ReservedCode1":"null","ContentPropagator":"Alice-Miyang","PropagateID":"alice-doc-20261201125554-22f0644d","ReservedCode2":"null"}-->
（人工智能生成）

# ADR-004：单一模型出口与凭据边界

- 状态：accepted（2026-12-01 灰子审定，随 M1 契约 v0.2.0 冻结；2026-12-02 v1.2.0 按灰子 OAuth 批示修订措辞与事实；2026-12-02 v1.3.0 按灰子开放项清单批示落定 R3/R5/R6/E1，状态不变）
- 日期：2026-12-01（最近修订 2026-12-02）
- 修订：2026-12-01 v1.1.0（定稿：单一模型出口 + 凭据边界 + 错误语义，决策 1–11）；2026-12-02 v1.2.0（灰子批示 D-A~D-E：revoke 定为本地解绑、loopback 完成通知走轮询、手填入口原生、预填最小权限默认值、错误码口径收敛为「文档对齐、实现不动」；S256 措辞更正；OAuth 事实更正「无 client_id/state、交换响应仅 {key}、无远程吊销」）；2026-12-02 v1.3.0（灰子 to_be_answered 批示：新增决策 12–14（R3 authUrl 由 Kotlin Custom Tabs 打开 / R5 codeChallenge 保留仅调试 / R6 exchange 错误映射与 verifier 保留），D-D 预填数值落定（E1））
- 关联：ADR-001（适配器边界）、ADR-002（分层记忆，D1 降级）、ADR-003（人格与引擎解耦）

> | 版本 | 日期 | 变更 |
> |---|---|---|
> | v1.3.0 | 2026-12-02 | 按灰子对 [开放项清单](../to_be_answered.md) 的批示落定：新增决策 12–14（R3 Kotlin 内打开 authUrl / R5 codeChallenge 仅调试 / R6 exchange 错误映射与 verifier 保留）；D-D 预填数值落定（E1：limit 最小值不限、预填 <10 元，expiration=30-days、quota_period=total 按建议）。状态 accepted 不变 |
> | v1.2.0 | 2026-12-02 | 按灰子 2026-12-02 14:10 对 [OAuth 调研](../references/tokendance-oauth.md) 的批示修订：新增「2026-12-02 修订（灰子批示）」节（D-A~D-E + S256 措辞更正 + 决策 8 事实更正）；决策 10 措辞按 D-E 修订；决策 4 补「吊销 = 本地解绑」更正。状态 accepted 不变 |
> | v1.1.0 | 2026-12-01 | 定稿：单一模型出口、凭据边界、错误语义（决策 1–11），随 M1 契约 v0.2.0 冻结 |

## 背景

参考 RikkaHub 调研结论（[rikkahub.md](../references/rikkahub.md) §10），其 AI SDK 为支持多供应商付出了可观代价：一个 `Provider` 抽象接口、五家实现、基于 sealed class 的多态配置体系、多 key 轮换、按 host 字符串 switch 的厂商方言适配、以及每 4 小时同步的模型目录。

openPA 第一阶段的模型来源单一（TokenDance 网关），用户规模也不到需要考虑供应商冗余的阶段。同时出现两个必须一并回答的问题：

1. **模型从哪来**：是否保留多供应商抽象。
2. **密钥放哪里**：内核跑在 WebView 里，而 WebView 的持久化（localStorage / IndexedDB）是明文可读的，且其 origin 为本地资源，向外部域发带 `Authorization` 头的请求会触发 CORS 预检。

这两个问题不分开回答会做出错误决定：只砍多供应商而把密钥留在 WebView，等于用一个安全漏洞换一层抽象的删除。

## 决策

### 一、单一模型出口

1. 第一阶段只对接 TokenDance 网关（`https://tokendance.space/gateway/v1`），OpenAI Chat Completions 兼容协议。`ModelAdapter` 即标准 Chat Completions 客户端，工具调用走 function calling。
2. **不建**多供应商抽象、不建厂商方言适配、不建多 key 轮换、不建模型目录同步。
3. `baseUrl` 保持可配置（默认值为网关地址），使他人可指向自建代理；`modelId` 在 `EngineBinding` 中指定。
4. 保留凭据生命周期管理（绑定、状态查询、失效处置、~~吊销~~**本地解绑**）。砍掉的是供应商多样性，不是凭据管理。（2026-12-02 更正：平台无远程吊销 API，「吊销」只能指本地解绑，见下 D-A。）

### 二、凭据边界

5. **明文密钥只在 Kotlin 侧存在**，存于 `EncryptedSharedPreferences`（底层 Android Keystore）。
6. **网络请求从 Kotlin 侧发出**（OkHttp），TS 内核经 Bridge 调用 `net.complete` / `net.embed`。理由有二：规避 WebView 的 CORS 限制；让内核永不接触密钥。
7. 内核只见凭据影子：

```ts
interface Credential {
  source: 'manual' | 'oauth';
  label: string;          // 掩码显示的尾号或用户命名
  boundAt: EpochMs;
}
```

不含密钥、不含过期时间、不含刷新凭据。事件流与 `StorageAdapter` 中均不得出现密钥。

8. 两条绑定途径产出同一种东西（TokenDance 的 OAuth 式授权本质是换取一把 API Key，没有 access/refresh 之分）：

| 途径 | 流程 | 落地档位 |
|---|---|---|
| 手填 API Key | 输入框 → 加密存储 | M3 必做 |
| OAuth headless | S256 PKCE → 用户在浏览器确认 → 粘贴授权码 → `auth.exchange` 换 Key | M3 有余量则做 |
| OAuth 回环 | Kotlin 侧起 `127.0.0.1` 临时 HTTP 服务接收回调 | M4 |

（2026-12-02 事实更正，依据 tokendance-oauth.md §2.1 / §2.4 / §2.6 / §3 #11–#14：平台 **无 `client_id` / `client_secret` / `scope` / `state`，无应用注册流程**，应用身份只能靠 `key_name` 与 `app_url` 表达；授权参数仅 `callback_url` / `code_challenge` / `code_challenge_method` + 可选 `key_name` / `app_url` / `expiration` / `limit` / `quota_period`，且**用户在授权页可覆盖预填值**；交换响应**仅 `{"key": …}`**，无 key_id / name / expires_at，应用事后无从得知有效期与限额；**无远程吊销 API**，禁用 / 删除只能在控制台由用户操作。）

### 三、错误语义

9. 采用平台标准响应头 `TokenDance-Recovery-Action` 分流：

| 响应头值 | 内核处置 | 通道 |
|---|---|---|
| `top_up_balance` | 提示充值，原 Key 仍有效，充完可直接重试 | 状态消息（人格化回应） |
| `api_key_quota` | 提示等额度重置或重新授权 | 状态消息（人格化回应） |
| `reauthorize_api_key` | 引导重新授权 | 错误通道 |

10. ~~内核错误码收敛为两个：`auth_required`（未绑定）、`auth_invalid`（需重新授权）。~~ **（2026-12-02 修订，D-E）凭据状态码收敛为 `auth_required` / `auth_invalid` 两个；`model_unauthorized` 为传输层码保留。** 精确口径：`auth_required` = 本地未绑定；`auth_invalid` = 响应头 `TokenDance-Recovery-Action: reauthorize_api_key` 明示需重新授权；`model_unauthorized` = **无该响应头时的裸 401/403**（传输层码，保留）。「可恢复失败」不得进错误通道，否则壳侧会把充值提示渲染成红色故障。

11. 平台限流 500 RPM（用户维度与 Key 维度叠加）；429 按指数退避重试。第一阶段非流式，不涉及上游供应商限流透传问题。

## 2026-12-02 修订（灰子批示）

2026-12-02 14:10 灰子对 OAuth 调研（[tokendance-oauth.md](../references/tokendance-oauth.md) v0.1.0）的批示：采纳调研建议 D-A~D-E，并顺带收敛既有待决 D2（错误码口径）。版本动作 v1.2.0（MINOR：新增决策与语义澄清，决策编号与接口形状不变）。逐条依据如下（R/O 编号与来源页均指该调研）。

### D-A：`auth.revoke` = 本地解绑（R1 + O10）

依据：S2 §lifecycle、S5 开放平台接口清单、S7 文档索引——**平台无 Key 的远程吊销接口**，禁用 / 删除只能在控制台由用户操作（调研 §2.6、§3 #13）。

- 语义定为**本地解绑**：删本地密文 + 清内存引用 + 清 verifier。
- 服务端那把 Key **仍然有效**、仍可能继续扣费；API 与 UI 均不得暗示「已吊销」。
- UI 必须提示该事实，并深链 `https://tokendance.space/keys`，引导用户自行禁用 / 删除（调研 O10）。
- 落点：契约 v0.2.1 §6 `auth.revoke` 注（形状不变，仅注释级）；`packages/adapters/src/webview/auth.ts` 注释同步（签名与实现零改动）。

### D-B：M4 loopback 完成通知 = 轮询 `auth.status`（R2 选 b）

依据：契约 §6 无「回环收到 code 后如何告知内核」的路径；`evt` 在 §6 中仅「第一阶段预留」，命名属新增（调研 §5.3 R2）。

- **不新增 `evt`**，契约形状零改动。
- TS 轮询 `auth.status`（建议间隔 2–3s，上限 10min，与回环服务总超时一致），读到 `Credential` 即刷新绑定状态。
- 代价：轮询开销与最坏 2–3s 的感知延迟；换取零契约改动。

### D-C：手填 Key 入口 = 原生（O9）

依据：手填若在 WebView，明文会经过 DOM、Bridge JSON、V8 堆三处，且 `window.openpa` 暴露在全局，任何注入脚本可读（调研 §5.1、§6.1 #7、O9）。

- 入口为**原生**（Android Dialog / 原生设置页），明文不进 WebView；M3 实施。
- **Bridge 层 `auth.setApiKey` 的 `params` 视为敏感字段，禁止打日志**（含异常栈），契约无法约束，属壳侧硬要求（调研 §4.3、§6.1 #4）。
- 手填 Key 定位不变：过渡与兜底路径（官方推荐 OAuth，S2 §create-key / S6；调研 §7.6）。

### D-D：预填最小权限默认值（R7）

依据：S1 可选参数表支持 `expiration` / `limit` / `quota_period`，且「用户可以在授权页修改预填的密钥名称、有效期和消费限额」（调研 §2.2）；官方建议「为临时任务设置过期时间和额度上限」（S2 §key-security）。

- Kotlin 拼 `authUrl` 时**预填最小权限默认值**（`expiration` / `limit` 等；具体数值 M3 实施时定）。
- 用户可在授权页覆盖；交换响应仅 `{"key"}`，应用**事后无从得知**用户最终选择。
- 因此 **UI 不得承诺具体有效期 / 限额**，只作说明文案（调研 O8）。

### D-E：错误码口径收敛 = 文档对齐、实现不动（O13，即既有 D2）

依据：S1 §recover-key 明文——响应头缺失时须回落错误体；`reauthorize_api_key` 覆盖「缺失 / 无效 / 禁用 / 过期 / 总额度用尽」（调研 §2.5、§3 #8 / #10）。

- `auth_required` = 未绑定；`auth_invalid` = 响应头 `TokenDance-Recovery-Action: reauthorize_api_key` 明示；`model_unauthorized` = **无该响应头时的裸 401/403**（传输层码，保留）。
- 决策 10 措辞据此修订（原「收敛为两个」改为「凭据状态码收敛为两个，`model_unauthorized` 作为传输层码保留」）。
- 契约 §2 错误码表本就列 `model_unauthorized`，**形状不改**，仅补注三者精确语义。
- **实现不动**：现有实现（裸 401/403 → `model_unauthorized`；`reauthorize_api_key` → `auth_invalid`）即目标语义，本次只做文档对齐；既有待决 D2 由此收敛（Progress.md 回写由 lead 负责）。

### S256 措辞更正

依据：S1 §exchange 明文——headless「必须使用 S256 PKCE」，有回调应用「如果省略了 PKCE，交换时只需提交 `{"code":"授权码"}`」（调研 §3 #2、§7.4）。

- 平台**仅对 headless 强制** S256；有回调应用的 PKCE 是可选的推荐项。
- openPA **选择全程开启 S256**：回环模式的授权码经本机明文 HTTP 传输，PKCE 是唯一防截获手段。这是 openPA 的选择，不是平台对有回调应用的强制。
- 契约 §6 措辞同步更正。

## 2026-12-02 二次修订（开放项清单批示）

灰子 2026-12-02 下午对 [to_be_answered.md](../to_be_answered.md) v0.1.0 总览表的批示：R3/R5/R6 采纳调研建议方向；E1 预填数值落定；D 组实测授权（「随时可以测试」）；E2 定为每里程碑确认无误后 commit+push。版本动作 v1.3.0（MINOR：新增决策 12–14 与 D-D 数值，接口形状不变）。

### 决策 12（R3）：authUrl 由 Kotlin 侧打开

- `auth.beginOAuth` 由 **Kotlin 在方法内直接启动 Custom Tabs（外部浏览器）打开 authUrl**；返回内核的 `authUrl` 仅作调试 / 兜底字段，TS 侧不承担打开逻辑。
- 理由：应用内 WebView 打开会形成钓鱼面（用户无法核对地址栏）；Custom Tabs 提供可核对地址栏并共享浏览器登录态（调研 §6.1 #13、§5.3 R3）。
- 落点：契约 v0.2.2 §6 `auth.beginOAuth` 注（注释级）；Kotlin `OAuthClient` / Custom Tabs 启动（M3-B headless / M4 loopback，依赖 androidx.browser）。

### 决策 13（R5）：codeChallenge 保留，标注仅调试

- `auth.beginOAuth` 返回的 `codeChallenge` **保留**（形状不变），标注**仅调试用**：公开值，内核不做任何 PKCE 计算，verifier 留在 Kotlin 侧。
- M4 前随下一次 MINOR 再评估是否删除；本次不做形状动作。
- 落点：契约 v0.2.2 §6 注；TS `auth.ts` 返回类型不动。

### 决策 14（R6）：auth.exchange 错误映射与 verifier 保留

- **超时（30s）** → `bridge_timeout`（§6 既有总则）。
- **其它网络失败**（连接 / DNS / TLS 等，未获得 HTTP 响应）→ 复用 `model_unavailable`，`retryable=true`（语义：上游暂不可达；**不新增错误码**）。
- **HTTP 403**（授权码无效 / 过期 / 已使用 / verifier 不匹配）→ `auth_invalid`；**verifier 保留至 10min TTL**，TTL 到期清除、需重新发起授权。
- **HTTP 400**（回调地址 / PKCE 参数拼错，实现缺陷）→ 复用 `auth_invalid`，但 **message 必须带「HTTP 400」与归因文案**（实现 / 参数缺陷，非用户凭据问题；UI 文案与 403 区分，避免把实现 bug 伪装成「请重新授权」，承 R4 已定口径）；**verifier 清除**。
- verifier 缺失 / TTL 过期 → 直接 `auth_invalid`，不发请求（既有流程，调研 §4.1）。
- 落点：契约 v0.2.2 §6 `auth.exchange` 注（注释级，无新码）；Kotlin `OAuthClient` 错误分类与 verifier TTL 管理（M3-B）；TS 设置页重试文案。
- 备注：网络失败与 400 的**具体复用码**为 lead 在「避免加码」约束下的具体化（调研列候选 `model_unavailable` / `bridge_timeout` 未定其一），记此备查；灰子可否决改派。

### D-D 数值落定（E1）

- 预填默认值：`expiration=30-days`、`quota_period=total`（按调研建议方向，灰子未另行批示）；**`limit` 金额最小值不限（平台下限 0.01 元）、预填最大值小于 10 元**（灰子批示「limit最小值不限，最大值小于10」；如 9.99，实施可在 <10 内微调）。
- 用户可在授权页覆盖、应用事后无从得知 → UI 不得承诺具体有效期 / 限额（D-D 既有约束不变）。
- 落点：契约 v0.2.2 §6 `auth.beginOAuth` 注；Kotlin `OAuthClient` authUrl 构造（M3-B）。

## 后果

- 得到：
  - `ModelAdapter` 退化为标准协议客户端，无方言分支，可单测。
  - 密钥不出 Kotlin 侧，WebView 泄露不波及凭据；符合 TokenDance 官方「移动应用使用系统密钥链、勿存 Web 存储」的要求。
  - CORS 问题整体消解，无需第三方服务配合。
  - 中继组件不需要：没有服务端运维、没有额外信任方、没有限流记账。
- 付出：
  - Kotlin 侧新增一次性硬成本：凭据加密存储 + 网络桥（`net.complete` / `net.embed`）。
  - 内核无法直接 `fetch`，所有模型调用经一次 Bridge 往返。
  - 换模型能力受限于网关支持的模型集合（对第一阶段无影响；`EngineBinding` 机制保证换模型仍是配置操作）。
- 放弃：
  - 多供应商冗余与自动降级（网关侧有 `model-fallbacks` 能力，需要时在请求参数层使用，不引入抽象）。
  - 作者集中 token 与公共演示版（如后续需要，再以 ADR 追加中继方案）。
