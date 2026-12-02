# TokenDance OAuth 式授权调研（openPA 接入用）

> 版本 v0.1.0 ｜ 2026-12-02（UTC+8）｜ 作者：Alice（调研）
>
> **调研对象**：TokenDance 官方公开文档站 https://tokendance.space/docs 的 OAuth 式 API Key 授权专题及其直接相关页。
> **用途**：为 openPA（安卓 app，TS 内核 + Kotlin/WebView 壳）的「用户绑定自己的 TokenDance 账号」提供接入事实依据，并核对 2026-12-01 架构讨论与 ADR-004 中记录的假设。
> **性质**：只读公开文档 + 只读本地代码/契约。**未发起任何真实 OAuth 授权，未调用任何需凭据的接口，文档中不含任何真实密钥。** 本文不构成决策；任何契约/ADR 改动须走既有评审流程（灰子拍板）。
>
> **证据标记**：以下每条事实标注来源页与证据等级。
> - **【明文】**文档直接写出的原文事实（含原文引用）；
> - **【推断】**由多条明文合并推导，或工程常识外推，未在文档中直接出现；
> - **【未提及】**本次阅读范围内文档未覆盖，需实测或向官方确认，不得当作已知事实使用。

| 版本 | 日期 | 作者 | 变更内容 |
|------|------|------|---------|
| v0.1.0 | 2026-12-02 | Alice | 初版：OAuth 全流程事实、与 ADR-004/讨论纪要假设的核对、契约 §6 `auth.*` 接入映射、分档落地建议、安全边界清单与开放问题 |

## 1. 来源与访问日期

全部页面于 **2026-12-02（UTC+8）** 访问，HTTP 200。

| # | 页面 | URL | 本文用途 |
|---|---|---|---|
| S1 | OAuth 式 API Key 授权（主文档，Markdown 原文） | https://tokendance.space/docs/api-key-oauth.md | 授权/交换/恢复/错误全流程 |
| S2 | API 密钥 | https://tokendance.space/docs/api-keys.md | Key 生命周期、创建一次可见、额度/RPM、过期 |
| S3 | 应用归因 | https://tokendance.space/docs/app-attribution.md | `app_url` / `X-App-URL` 两个归因维度 |
| S4 | 请求限流 | https://tokendance.space/docs/rate-limits.md | 用户 500 RPM × Key 500 RPM、429 |
| S5 | 开放平台 API | https://tokendance.space/docs/open-api.md | 账户类接口清单（用于判断有无吊销接口） |
| S6 | 用 AI 接入 | https://tokendance.space/docs/ai-integration.md | 官方对「产品形态 → 取 Key 方式」的指引 |
| S7 | 文档索引 | https://tokendance.space/llms.txt | 文档全集，用于确认无独立 OAuth 错误页/吊销页 |

**访问方式说明**：S1 直接取 `.md` 原文，无渲染层歧义。S7 索引中与授权相关的条目只有「API 密钥」「OAuth 式 API Key 授权」两篇；**不存在**独立的 Recovery-Action 专页、OAuth 错误码专页或密钥吊销 API 页。

## 2. OAuth 全流程精确事实

### 2.1 总体形状

- **【明文】**「用户登录 TokenDance 并确认授权后，你的应用就能获得该用户的 API Key。模型调用费用从用户的账户余额中扣除。用户可以随时在 API 密钥页面禁用或删除这把密钥。」（S1 首段）
- **【明文】**授权链接的参数名是 **`callback_url`**（不是 `redirect_uri`），端点路径是 **`/auth`**（不是 `/oauth/authorize`），且**没有** `client_id` / `client_secret` / `scope`（S1 §authorize 的完整 URL 只有三个参数）。
- **【推断】**因此平台**没有应用注册流程**：不存在 client 凭据，应用身份只能靠 `key_name`（显示名）与 `app_url`（归因）两个自由参数表达，二者都不是经过验证的标识。任何一方都能构造同样的授权链接，平台侧无法区分「是 openPA 发起的」与「冒充 openPA 的客户端」。
- **【推断】**协议是 Authorization Code + PKCE 的裁剪版：无 client 认证、无 `state`、无 token 端点、无 refresh。产物直接是 API Key。

### 2.2 授权端点与参数（S1 §authorize / §pkce）

**基础 URL（【明文】，原样）**

```text
https://tokendance.space/auth?callback_url=<CALLBACK_URL>&code_challenge=<CODE_CHALLENGE>&code_challenge_method=S256
```

| 参数 | 必填性 | 说明 | 证据 |
|---|---|---|---|
| `callback_url` | 有回调时必填；headless **必须省略** | 应用接收授权结果的地址 | 【明文】S1 §authorize、§headless |
| `code_challenge` | 使用 PKCE 时必填 | S256 challenge（base64url） | 【明文】S1 §authorize |
| `code_challenge_method` | 使用 PKCE 时取值 `S256` | 文档只出现 `S256` 一种；未提供 `plain` | 【明文】S1 §authorize、§errors |
| `key_name` | 可选 | 「授权页显示的应用名称，也是新密钥的默认名称」 | 【明文】S1 可选参数表 |
| `expiration` | 可选 | 「从用户确认授权时起算」；`1-hour` / `1-day` / `7-days` / `30-days` / `90-days` / `180-days` / `1-year` / `never`（默认长期有效） | 【明文】S1 可选参数表 |
| `limit` | 可选 | 消费限额，单位**元**，范围 `0.01`–`999,999.99`，最多两位小数；留空 = 不限额 | 【明文】S1 可选参数表 |
| `quota_period` | 可选 | `total`（默认）/ `day` / `week` / `month`；「额度在每周一零点（北京时间）重置」 | 【明文】S1 可选参数表 |
| `app_url` | 可选 | 「用于应用归因的固定网址，后续使用该密钥的请求会继承这个地址」 | 【明文】S1 可选参数表；S3 §dimensions |
| `state` | — | **OAuth 专题页（S1）全文未出现该参数** | 【未提及】 |

- **【明文】**「用户可以在授权页修改预填的密钥名称、有效期和消费限额。」→ 应用预填的 `key_name` / `expiration` / `limit` **不具约束力**，用户可改。
- **【推断】**因交换响应不含任何 Key 元数据（见 §2.4），应用**无法事后得知**用户最终选了哪个名称、有效期和限额。UI 不能承诺「已设置 30 天有效期」。

**PKCE 要求（S1 §pkce、§errors）**

- **【明文】**「每次授权都要生成新的 `code_verifier`」；「请勿将它放入 URL」；「推荐使用 S256 PKCE」。
- **【明文】**`code_verifier`「须由 43 至 128 个字母、数字或 `-._~` 字符组成」（S1 §errors 的 400 说明）。
- **【明文】**官方示例：`crypto.getRandomValues(new Uint8Array(32))` → base64url（去 padding），即 **43 字符** verifier；`challenge = base64url(SHA-256(verifier))`。
- **【明文】**headless 模式「**必须使用 S256 PKCE**」；有回调的应用「如果省略了 PKCE，交换时只需提交 `{"code":"授权码"}`」→ 有回调时 PKCE 是**可选且推荐**。
- **【推断】**openPA 应**永远开启 S256**（两种模式都开），既满足 headless 的强制要求，也让回环模式的授权码即使被第三方截获也无法兑换（需 verifier）。这与 ADR-004 的取向一致，但措辞需精确：**S256 是 openPA 的选择，不是平台对有回调应用的强制**。

### 2.3 两种回调模式的具体要求

**模式 A：回环回调（loopback）**

- **【明文】**「线上应用的回调地址须使用 HTTPS。**本地应用也可以使用 HTTP 回环地址，端口不限**，例如 `http://127.0.0.1:51423/callback`。」（S1「本地应用」段）
- **【明文】**回调地址「不能包含用户名、密码或片段（`#`）」（S1 §errors 400）。
- **【明文】**用户拒绝授权时，回调带 `error=access_denied`（S1 §exchange）。
- **【推断】**「端口不限」意味着可以让系统分配临时端口（bind port 0），无需硬编码 51423；示例路径 `/callback` 只是示例，**路径约束文档未明确**（【未提及】路径是否必须为 `/callback`）。
- **【未提及】**是否允许 `http://localhost:...`（文档示例只用 `127.0.0.1`）、是否允许自定义 scheme（如 `openpa://oauth`）。按「线上 HTTPS / 本地 HTTP 回环」的二分表述，**自定义 scheme 没有文档支持**，不应采用。

**模式 B：Headless（无回调，粘贴授权码）**

- **【明文】**「如果应用无法接收回调，请省略 `callback_url`。这种模式必须使用 S256 PKCE。」授权链接为 `https://tokendance.space/auth?code_challenge=...&code_challenge_method=S256`。
- **【明文】**「用户在浏览器中确认授权后，将**页面显示的授权码**粘贴回应用，再按第二步换取密钥。」→ 授权码展示在**授权结果页**上，不是回调参数，用户需手工搬运。
- **【未提及】**授权码的字符形态与长度（纯数字？大小写？分组显示？）→ 影响粘贴输入框设计（是否需要去空格/连字符）。

### 2.4 交换端点（S1 §exchange）

| 项 | 内容 | 证据 |
|---|---|---|
| 方法与 URL | `POST https://tokendance.space/portal/api/v1/auth/keys` | 【明文】 |
| 请求头 | `Content-Type: application/json`（示例仅此一个） | 【明文】 |
| 请求体（PKCE） | `{"code":"…","code_verifier":"…","code_challenge_method":"S256"}` | 【明文】 |
| 请求体（无 PKCE，仅回调模式） | `{"code":"…"}` | 【明文】 |
| 成功响应 | `{"key":"新创建的 TokenDance API Key"}` | 【明文】 |
| 授权码有效期 | **10 分钟** | 【明文】「授权码的有效期为 10 分钟。」 |
| 授权码复用 | **只能成功交换一次** | 【明文】「授权码只能成功交换一次。如果丢失了成功响应，请重新授权并删除旧密钥。」 |
| 响应中的 Key 元数据 | **只有 `key` 一个字段**（无 key_id / name / expires_at / 额度） | 【明文】（示例 JSON 仅 `key`） |
| refresh_token | 无。文档无 token 端点、无刷新流程；持有物即 API Key，用法为 `Authorization: Bearer <key>` | 【明文】间接确证（S1 §use-key + S2 §use-key） |
| 端点是否可跨域直连（CORS） | — | 【未提及】 |
| 交换端点自身限流 | — | 【未提及】（S4 只给模型调用/开放平台侧口径） |
| 失败响应体形状 | — | 【未提及】（S5 的开放平台错误格式 `{"error":{"code","message"}}` 是否同构于本端点，文档未写） |

### 2.5 错误语义（S1 §errors、§recover-key）

**授权/交换阶段（S1 §errors，【明文】）**

| 状态码 | 文档归因 | 文档建议动作 |
|---|---|---|
| `400` | 「检查回调地址和 PKCE 参数。回调地址不能包含用户名、密码或片段（`#`）。使用 PKCE 时，`code_challenge_method` 应为 `S256`，`code_verifier` 须由 43 至 128 个字母、数字或 `-._~` 字符组成。」 | 修参数（多为实现问题，不是用户可修复） |
| `403` | 「授权码无效、已过期、已使用，或 `code_verifier` 不匹配。…如果授权码已过期或已使用，请重新发起授权。」 | 重新授权 |

- **【推断】**400 与 403 对用户的含义完全不同：400 更像**客户端实现缺陷**（回调地址/PKCE 拼错），403 才是**用户侧需重来**。若二者都映射到同一个内核错误码，会把实现 bug 伪装成「请重新授权」，排障成本上升。见 §5.3 的契约修订建议。

**调用模型阶段（S1 §recover-key，【明文】）**

触发条件原文：「调用模型失败时，可以通过响应头 `TokenDance-Recovery-Action` 判断如何处理。如果没有该响应头，请查看接口返回的错误信息。」

| 响应头值 | 含义（原文） | 处理方式（原文） |
|---|---|---|
| `top_up_balance` | 用户账户余额不足 | 提示用户充值，**原密钥仍然有效** |
| `reauthorize_api_key` | 「密钥缺失、无效、已禁用、已过期，或已用完总额度」 | 重新发起授权 |
| `api_key_quota` | 「已用完本日、本周或本月的额度」 | 提示用户等待额度重置，或重新授权 |

- **【明文】**响应头**缺失时**必须回落到错误体判断（S1 该节明示）。→ 实现不能只依赖响应头。

### 2.6 吊销 / 失效（S2 §lifecycle、S5、S7）

- **【明文】**「禁用后 Key 会立即失效，但可以重新启用。删除后 Key 立即失效并从控制台隐藏，且不可恢复。设置过期时间后，Key 会在到期时自动停止工作。」（S2 §lifecycle）
- **【明文】**用户可「随时在 API 密钥页面禁用或删除这把密钥」（S1 首段）。
- **【明文】**控制台创建 Key 时「完整 Key 只显示一次…遗失后无法找回，只能删除旧 Key 并重新创建」（S2 §create-key）。
- **【明文】**开放平台 API 只列出三类接口：余额查询、兑换码、用量记录（S5 全文），**没有** Key 的列举/禁用/删除接口。
- **【推断】**因此**应用侧不存在「远程吊销」能力**：`auth.revoke` 最多只能删除本地密文并清空内存引用，服务端那把 Key 仍然有效，直到用户在控制台手动删除或到期。这是必须写进产品文案与契约语义的事实（见 §5.3、§6.1）。
- **【未提及】**是否存在「删除 Key」的隐藏/未公开接口。不应假设存在。

### 2.7 密钥存储与归属（S1 §use-key、S2 §key-security）

- **【明文】**「请在服务端加密保存密钥，或在**桌面和移动应用中使用系统密钥链**。」
- **【明文】**「同源脚本可以读取 `localStorage`、`sessionStorage`、IndexedDB 和未设置 `HttpOnly` 的 Cookie。**请勿在这些位置保存密钥，也不要将密钥写入 URL 或日志。**」
- **【明文】**「不要把 Key 硬编码到源码、日志、聊天记录或浏览器前端代码中」「为不同产品、环境和用途创建不同 Key」「为临时任务设置过期时间和额度上限」（S2 §key-security）。
- **【明文】**「如果 CLI、桌面客户端或第三方产品需要在用户确认后自动创建 Key，请使用独立的 OAuth 式 API Key 授权，**不要要求用户复制控制台中的长期密钥**。」（S2 §create-key；S6 §api-key 同义）
- **【推断】**官方明确把「OAuth 换取新 Key」定位为**优于**「让用户去控制台复制长期 Key」。openPA 的 M3「手填 Key 必做」是过渡方案（用户仍可从控制台复制），不违背文档，但不是官方推荐路径；文档层面的理想路径是 OAuth。

### 2.8 应用归因（S3）

- **【明文】**「TokenDance 仅使用 App URL 进行应用归因，App URL 是应用归因的唯一要素。」两个维度：OAuth 参数 `app_url` 写入 Key（Key 维度）；请求头 `X-App-URL` 声明单次调用（请求维度）。「请求维度存在时优先使用 `X-App-URL`；请求维度缺失时，调用会继承 API Key 上的 App URL。」
- **【明文】**`X-Site-URL` 是旧客户端兼容头，「仅在没有 `X-App-URL` 时读取」，「新接入只应使用 `X-App-URL`」。
- **【明文】**「App URL 不要求是应用的官方网站，也不要求能够被访问。」桌面/CLI 可自约定 `app://example-desktop`。「不要把用户 ID、API Key 或其他敏感信息放入 App URL。」
- **【推断】**openPA 可用 `app://openpa` 之类的稳定自约定值，无需备案域名；同一值同时用于 OAuth `app_url` 与请求头 `X-App-URL` 即可（文档「最佳实践」明确要求两者一致且不随意变更）。

### 2.9 限流（S4）

- **【明文】**两个维度**同时生效**：用户 500 RPM（同一用户所有 Key 总和）+ API Key 500 RPM（单个 Key）。触发返回 `429`，建议客户端指数退避。供应商侧限流只在流式模式下可能透传，与平台限流无关。

## 3. 与 openPA 既有假设的核对表

基准：`docs/references/2026-12-01-architecture-discussion.md`（下称「纪要」）与 `docs/decisions/ADR-004-single-model-egress-and-credential-boundary.md`（下称「ADR-004」）。本次逐条深读结论：

| # | 既有假设（出处） | 本次结论 | 依据与说明 |
|---|---|---|---|
| 1 | OAuth 产物**就是一把 API Key**，没有 access/refresh 之分（纪要 §3、ADR-004 决策 8） | **证实** | 交换响应仅 `{"key": …}`；使用方式为 `Authorization: Bearer`（S1 §exchange/§use-key、S2 §use-key）。文档**没有**出现 refresh_token 字样，也没有 token 端点。 |
| 2 | 有回调应用**必须** S256 PKCE（纪要 §3 的表述） | **部分证伪（措辞）** | 平台强制 S256 的只有 headless 模式；有回调应用可以省略 PKCE（S1 §exchange）。openPA 选择全程 S256 仍成立，但「必须」应改为「我们强制」。 |
| 3 | 授权码 **10 分钟有效、一次性**（纪要 §3、契约 §6） | **证实** | S1 §exchange 原文明示两条。补充：**丢失成功响应 = 重新授权 + 删除旧密钥**，没有幂等重放。 |
| 4 | 支持 **headless 粘贴**与 **HTTP 回环**双模式（纪要 §3、ADR-004 决策 8 表） | **证实** | S1 §headless、S1「本地应用」段。补充：headless 的授权码是**显示在页面上**供用户手抄；回环**端口不限**，但回调地址不得含 userinfo / `#`。 |
| 5 | 本地应用回环示例 `http://127.0.0.1:51423/callback`（纪要 §3） | **证实** | S1 原文示例与纪要一致。**新增事实**：线上应用必须 HTTPS；端口不限。 |
| 6 | 授权链接可带 `key_name=openPA` / `app_url` 做归因（契约 §6 注） | **证实** | S1 可选参数表（`key_name`、`app_url`），S3 §dimensions。**新增事实**：还有 `expiration` / `limit` / `quota_period` 三个可选参数；且**用户在授权页可覆盖**。 |
| 7 | 移动端密钥进**系统密钥链**，不进 Web 存储（纪要 §4、ADR-004 后果） | **证实** | S1 §use-key 原文要求「桌面和移动应用中使用系统密钥链」并点名禁止 localStorage/sessionStorage/IndexedDB/非 HttpOnly Cookie、URL、日志。 |
| 8 | 错误按 `TokenDance-Recovery-Action` 三个值分流（ADR-004 决策 9、契约 §2） | **证实** | S1 §recover-key 三值表与 ADR 表逐字对应（含 `top_up_balance` 时「原密钥仍然有效」）。**补充**：响应头可能缺失，缺失时须回落错误体（S1 明文）。 |
| 9 | 限流 500 RPM（用户 + Key 双维度叠加）（ADR-004 决策 11） | **证实** | S4 明示两维度同时生效，各 500 RPM。 |
| 10 | `reauthorize_api_key` 覆盖「缺失/无效/禁用/过期/总额度用尽」（ADR-004 决策 9） | **证实** | S1 §recover-key 原文即此五项。 |
| 11 | 无 `client_id` / 应用注册（昨晚未记录） | **新增事实** | S1 授权 URL 只有 `callback_url` / `code_challenge` / `code_challenge_method` + 五个可选参数。→ 应用身份不可验证，只能靠 `key_name` 文案 + `app_url` 归因。 |
| 12 | 存在 `state` 参数用于 CSRF 防护（本次任务提问自带） | **证伪** | OAuth 专题页（S1）全文无 `state`。回环模式的防护只能靠 PKCE 绑定（code 绑定 challenge）+ 一次性交换 + 本地服务单次消费。 |
| 13 | `auth.revoke` = 吊销（契约 §6 字面联想） | **证伪（能力不存在）** | S2 §lifecycle + S5 接口清单：无远程吊销接口；禁用/删除只能在控制台由用户操作。`auth.revoke` 只能是**本地解绑**。 |
| 14 | 交换后可获得 Key 的元数据用于展示（本报告新增核查） | **证伪** | 响应仅 `key`；无 key_id / name / expires_at。`Credential.label` 只能本地生成（掩码尾号），`boundAt` 只能用本地时钟。 |
| 15 | 400 与 403 可直接合并为一个「重新授权」错误（契约未细分） | **需修订** | S1 §errors 二者归因不同：400 偏参数/实现缺陷，403 才是码失效。合并会掩盖实现 bug（见 §5.3 R4）。 |

**与昨晚纪要的整体出入**：无方向性冲突。需要更正的只有 **#2 的措辞**（S256 强制仅限 headless）与 **#13 的 `auth.revoke` 语义**（平台无远程吊销）；其余假设均被文档证实。**新增可用事实**：`expiration`/`limit`/`quota_period` 三个授权参数、用户可覆盖预填值、交换响应无元数据、400/403 语义区分、`X-App-URL` 请求头。

## 4. 接入映射：契约 §6 `auth.*` 五个方法

### 4.1 逐方法映射（现状 → 需要什么）

| 方法 | 契约形状（v0.2.0 冻结） | Kotlin 侧要做什么 | TS 侧现状 | 缺口 |
|---|---|---|---|---|
| `auth.status` | `—` → `Credential \| null`，5s | 读 `EncryptedSharedPreferences` 中的元数据（`source` / `label` / `boundAt`）；**纯本地，不发网络请求**；解密失败或 Keystore 失效 → 清空并返回 `null` | `auth.ts::authStatus` 已实现（纯 Bridge 转发） | 无代码缺口；需明确「status 不做存活探测」（否则 5s 超时且引入需凭据请求） |
| `auth.setApiKey` | `{ key, label? }` → `Credential`，5s | 校验非空/无空白 → 生成 `label`（缺省掩码尾号）→ 加密写入（key 单独字段，元数据另一字段）→ 返回不含 key 的 `Credential` | `auth.ts::authSetApiKey` 已实现 | ① **明文经 WebView**：若输入框在 WebView 设置页，key 会经过 DOM 与 Bridge JSON；建议原生输入（见 §4.3）② Kotlin 侧禁止记录 `params` 原文 ③ 不做服务端校验（文档未提供校验接口，且属凭据请求） |
| `auth.beginOAuth` | `{ mode }` → `{ authUrl, codeChallenge }`，10s | 生成 32B 随机 verifier（base64url，43 字符）→ `challenge = base64url(SHA-256(verifier))` → 加密暂存 verifier + `createdAt` → 拼 `authUrl`（headless 无 `callback_url`；loopback 先起回环服务拿端口）→ **在方法内直接启动 Custom Tabs 打开 authUrl** → 返回 | `auth.ts::authBeginOAuth` 已实现 | ① 契约未写「谁打开 URL」→ 歧义 ② `codeChallenge` 回传内核无用途（公开值，无害）③ verifier 需 10 分钟 TTL 自动清理（契约无 `auth.cancelOAuth`） |
| `auth.exchange` | `{ code }` → `Credential`，30s | 取 verifier（检查 TTL ≤10min，缺失/过期 → 直接 `auth_invalid`，**不发请求**）→ `POST https://tokendance.space/portal/api/v1/auth/keys`，body `{code, code_verifier, code_challenge_method:"S256"}` → 200 取 `key` → 加密存 + `source='oauth'` + `label` → 清 verifier → 返回 `Credential` | `auth.ts::authExchange` 已实现 | ① 400/403 需区分处置（见 §5.3 R4）② 网络失败映射（`model_unavailable` retryable? / `bridge_timeout`）契约未写 ③ 失败后 verifier 是否保留（建议：403 保留至 TTL，400 清掉——需定） |
| `auth.revoke` | `—` → `{ ok: true }` | **仅**删除本地密文与元数据（+ 清内存引用 + 清 verifier） | `auth.ts::authRevoke` 已实现 | **语义缺口**：平台无远程吊销；UI 必须提示「去 tokendance.space/keys 删除该 Key」，否则用户以为已吊销（Key 仍可用，费用仍可扣） |

### 4.2 Kotlin 侧组件清单（M2 壳之上增量）

| 组件 | 职责 | 依赖（建议，非项目事实） |
|---|---|---|
| `CredentialStore` | `EncryptedSharedPreferences` 封装：`key`（密文）、`source`、`label`、`boundAt`、`verifier`+`verifierCreatedAt`；解密失败 → 清空 | androidx.security-crypto（`EncryptedSharedPreferences`，底层 Android Keystore）；minSdk 23+ |
| `Pkce` | secure random 32B → base64url（无 padding）；SHA-256 → base64url；verifier 合法性断言（43–128、`A-Za-z0-9-._~`） | JDK `SecureRandom` / `MessageDigest` / `android.util.Base64`（`URL_SAFE or NO_WRAP or NO_PADDING`） |
| `OAuthClient` | 拼接授权 URL（含 `key_name=openPA`、可选 `app_url`、可选 `expiration`/`limit`/`quota_period`）；调交换端点；400/403/网络错误分类 | OkHttp（复用 `net.*` 同一个 client 与超时策略） |
| `BrowserLauncher` | 用 **Custom Tabs**（外部浏览器）打开授权页，**不要**在应用内 WebView 打开 | androidx.browser |
| `LoopbackServer`（M4） | `ServerSocket` 绑 `127.0.0.1:0`；单次接收 `/callback?code=`；成功/失败均返回最小 HTML 且**立即关闭**；整体超时（≤10 min） | 纯 JDK Socket 或 NanoHTTPD 类小库；Android 侧需为 `127.0.0.1` 放行明文 HTTP（见 §6.1 第 12 条） |
| `HttpLogger` 策略 | OkHttp 日志级别对 `Authorization` 打码或整体关闭；Bridge 原始 JSON 不打日志 | OkHttp interceptor 配置 |

### 4.3 TS 侧现状与缺口

- **已实现**：`packages/adapters/src/webview/auth.ts` 五个方法均为薄封装（`client.call`），签名与契约 §6 一致；`BridgeClient.ts` 的 `METHOD_TIMEOUTS` 与契约表逐项相等（已由 `tests/contract/bridge.test.ts` 断言）；`BridgeModel` 走 `net.complete` / `net.embed`。
- **留位/未实现**：`entry.ts` 只导出 `auth.*`，**没有任何设置页或 UI 调用它们**；无 OAuth 状态机（无「授权中/已粘贴/失败」状态）；`Credential` 无 UI 渲染；loopback 回调到达后 TS 无通知通道（见 §5.3 R2）。
- **明确的实现注意**：`auth.setApiKey` 的 `params.key` 会出现在 `JSON.stringify` 结果里。若 Kotlin 侧开启 Bridge 调试日志、或在异常时把 `params` 打进 logcat，密钥即泄露。**必须在壳侧把该方法的 params 视为敏感字段**。

### 4.4 WebView ↔ Kotlin 消息时序（文字版）

**M3 手填 Key**

```
[设置页 UI] --auth.setApiKey{key,label?}--> [BridgeClient] --postMessage(JSON)--> [Kotlin Bridge]
  Kotlin: 校验 → CredentialStore.save(key 加密) → 返回 Credential{source:'manual',label,boundAt}
[设置页 UI] <--res ok:true, Credential(无 key)-- [BridgeClient] <--evaluateJavascript-- [Kotlin Bridge]
[对话] kernel → BridgeModel.complete → net.complete → Kotlin: 读 key → OkHttp POST /gateway/v1/chat/completions
       200 → ModelResponse 回内核
       失败头 reauthorize_api_key → error{auth_invalid} → 内核 error 事件 → 设置页引导重新绑定
```

**M3 headless 授权**

```
[设置页] --auth.beginOAuth{headless}--> Kotlin
  Kotlin: 生成 verifier(32B→base64url) → challenge=SHA256→base64url
          暂存 verifier + createdAt（加密）
          authUrl = /auth?code_challenge=..&code_challenge_method=S256&key_name=openPA&app_url=app://openpa
          启动 Custom Tabs 打开 authUrl
          返回 {authUrl, codeChallenge}
[浏览器] 用户登录并确认（可选改 key_name/expiration/limit）→ 结果页显示授权码
[设置页] 用户粘贴授权码 --auth.exchange{code}--> Kotlin
  Kotlin: 取 verifier（TTL ≤10min，过期/缺失 → auth_invalid，不发请求）
          POST /portal/api/v1/auth/keys {code, code_verifier, code_challenge_method:"S256"}
          200 {key} → 加密存 + source='oauth' + label → 清 verifier → 返回 Credential
[设置页] <--Credential-- 刷新为「已绑定」
失败：403 → auth_invalid（提示重新授权，可保留 verifier 至 TTL）；400 → 实现缺陷（见 §5.3 R4）；网络 → 可重试错误
```

**M4 loopback 授权**

```
[设置页] --auth.beginOAuth{loopback}--> Kotlin
  Kotlin: 起 ServerSocket 绑 127.0.0.1:0（系统分配端口，文档「端口不限」）
          生成 verifier → challenge → 暂存
          authUrl = /auth?callback_url=http://127.0.0.1:<port>/callback&code_challenge=..&code_challenge_method=S256&key_name=openPA
          启动 Custom Tabs → 返回 {authUrl, codeChallenge}
[浏览器] 用户确认 → 302 到 127.0.0.1:<port>/callback?code=...（拒绝时 ?error=access_denied）
[Kotlin LoopbackServer] 收到 code → 自动交换（同上）→ 加密存 → 立即关闭服务
          → 通知 TS（**契约缺口**：需 evt 或轮询 auth.status，见 §5.3 R2）
[设置页] 刷新 auth.status → Credential
超时（10 min）→ 关闭服务 + 清 verifier → 状态回到未绑定（需给用户可读提示）
```

## 5. 分档落地建议

档位沿用开放问题 8 的定案（`Progress.md` 2026-12-01 22:08 / 2026-12-02 收尾条目）：**M3 手填必做；headless 有余量再做；loopback 推 M4**。

### 5.1 三档工作量与依赖

| 档位 | 内容 | 新增依赖 | 粗略工作量（单人，含自测） | 前置 |
|---|---|---|---|---|
| **M3-A 手填 Key（必做）** | `CredentialStore`、`auth.status/setApiKey/revoke` 落地、原生输入框（或 WebView 输入 + 严格禁日志）、掩码显示、`auth_required` 引导 | androidx.security-crypto | 4–6 h | M2 的 Bridge 骨架 + OkHttp client |
| **M3-B headless（有余量）** | `Pkce`、`auth.beginOAuth`（含 Custom Tabs）、verifier TTL 暂存、`auth.exchange`、400/403 分类、粘贴 UI | androidx.browser | 4–8 h | M3-A 的存储与状态链路 |
| **M4 回环** | `LoopbackServer`（绑 127.0.0.1:0、单次消费、10min 超时、最小 HTML）、自动交换、回调完成通知、明文放行配置、生命周期（切后台/杀进程） | 无新库（JDK Socket 足够） | 6–12 h + 契约改动 | M3-B 的 PKCE/交换代码复用 |

- **【推断】**headless 与 loopback 的**交换代码完全相同**，差异只在「code 从哪来」。因此 M3-B 若做了，M4 的增量集中在本地 HTTP 服务与通知通道，工作量可控。
- **【推断】**M3-A 的真正硬成本不是加密存储（那是模板代码），而是**明文不落 WebView** 的入口设计：若坚持「内核永不见明文」，手填输入必须做成原生（Android Dialog / 原生设置 Activity），否则一旦用户粘贴进 WebView 输入框，明文已经过 DOM、Bridge JSON、V8 堆三处。这一条建议在 M3 开工前先定（见 §6.2 O9）。

### 5.2 与 M2 壳的接口前置

M2 需要先具备（否则 M3 无落点）：`net.complete` / `net.embed` 的 OkHttp 通路（含 Recovery-Action 分流与 429 退避）、`window.OpenPABridge` 注入与 `__openpaOnBridgeMessage` 回调、`evaluateJavascript` 线程约束（主线程）、以及一个能承载设置页的 Activity 结构。

### 5.3 契约修订建议（**须走 ADR + 契约版本动作，待灰子拍板；本文不改冻结契约**）

| 编号 | 建议 | 理由 | 影响面 |
|---|---|---|---|
| **R1** | `auth.revoke` 语义写明为「**本地解绑**」，并在 UI/文案标注「服务端 Key 需用户到 tokendance.space/keys 删除」 | 平台无远程吊销接口（S2/S5） | 契约定性文字；产品文案；无形状变化 |
| **R2** | 为 loopback 增加回调完成通知：二选一 —— (a) 新增 Bridge `evt` 名（如 `auth.changed`，payload `Credential \| null`），由 Kotlin 在自动交换后推送；(b) 冻结不改，TS 轮询 `auth.status`（间隔 2–3 s，上限 10 min） | 契约 §6 无「回环收到 code 后如何告知内核」的路径；`evt` 在 §6 中仅「第一阶段预留」，命名属新增 | (a) 需契约 MINOR + ADR；(b) 无契约改动但有轮询开销与体验差 |
| **R3** | 明确 `auth.beginOAuth` 内部**由 Kotlin 打开授权页**（Custom Tabs）；返回的 `authUrl` 仅供调试/兜底 | 当前契约只写返回 `authUrl`，未定谁打开 | 契约注释级；无形状变化 |
| **R4** | 区分交换失败：`403` → `auth_invalid`；`400` → 新增或复用「实现/参数错误」码（若不加码，至少在 `message` 里带 HTTP 400 与文档归因文案） | 400 多为回调地址/PKCE 拼错，映射成「请重新授权」会掩盖 bug | 若新增码 → 契约 MINOR + ADR；若只改 message → 无契约改动 |
| **R5** | 删除或标注 `auth.beginOAuth` 返回的 `codeChallenge`（内核不需要，公开值，无害但无用途） | 减少无意义字段 | 契约 MINOR（低优先，可留到 M4） |
| **R6** | 定义 `auth.exchange` 的网络失败映射（`model_unavailable` retryable=true？`bridge_timeout`？）与「失败后 verifier 是否保留」 | 契约只写了超时值，未写错误语义 | 契约注释级 |
| **R7** | 可选：授权 URL 带上 `expiration`（如 `30-days`）与 `limit`，把「最小权限」做成产品默认值 | S1 支持且用户可改；官方建议「为临时任务设置过期时间和额度上限」（S2） | 纯实现参数；但需产品决定是否预填 |

**不建议做的事**：不要让 TS 侧直接 `fetch` 交换端点（CORS 未明示开放 + 违反 ADR-004 的凭据边界）；不要为 `auth.revoke` 造一个「远程吊销」接口（平台没有）；不要引入自定义 scheme 回调（文档未支持）。

## 6. 安全边界核查清单与开放问题

### 6.1 核查清单（密钥不进内核 / 存储 / 事件 / 日志 / URL）

| # | 检查项 | 现状 / 要求 | 判定 |
|---|---|---|---|
| 1 | 内核不接触密钥 | `Credential` 影子仅 `source/label/boundAt`；`auth.*` 返回值均不含 key | ✅ 契约已保证（§2 类型、§6 表注） |
| 2 | 不进 `StorageAdapter` / IndexedDB | 密钥只存 `EncryptedSharedPreferences`；`IndexedDbStorage` 只放记忆/会话 | ✅ 设计满足；需在 M3 代码评审确认设置项未混入存储适配器 |
| 3 | 不进事件流 | `notice` / `error` payload 只带 `kind` 与错误码；`auth_invalid` 不带 key 片段 | ✅ 契约 §4 已禁；建议再加一条「`auth.*` 相关事件 payload 仅含 `source`/`label`」 |
| 4 | 不进日志 | ① OkHttp `HttpLoggingInterceptor` 对 `Authorization` 打码或整体关闭 ② **Bridge 层不打印 `params` 原文**（`auth.setApiKey` 的 params 含 key）③ 异常栈不打 key | ⚠️ 需在壳侧显式实现，契约无法约束 |
| 5 | 不进 URL | 授权 URL 只带 `code_challenge`（公开值）；verifier 与 key 均不得出现在 URL/深链 | ✅ 文档明文「请勿将 verifier 放入 URL」；实现需守 |
| 6 | 不进前端代码/源码 | 无私钥硬编码；`persona.example.json` 等示例文件不得含 key | ✅ 现状无 |
| 7 | WebView 明文面 | 手填输入若在 WebView：明文经 DOM + `JSON.stringify` + V8 堆；且 `window.openpa` 暴露在全局，任何注入脚本可读 | ⚠️ **最大结构性风险**，建议原生输入（O9） |
| 8 | 剪贴板 | headless 场景用户从浏览器复制授权码；**授权码不是密钥**，风险低。禁止把 **Key** 写剪贴板 | ✅ 建议：粘贴后清空输入框；不主动读剪贴板 |
| 9 | Android 备份 | `EncryptedSharedPreferences` 文件不应被 Auto Backup 带到新设备（Keystore 密钥不随备份迁移，恢复后必解密失败） | ⚠️ 建议 `android:allowBackup="false"` 或 backup rules 排除该 prefs |
| 10 | Keystore 失效 | 换锁屏/恢复出厂/密钥轮换后解密失败 | 建议：捕获 → 清空 → 返回 `null` → `auth_required` 引导重绑（不崩） |
| 11 | 回环服务加固（M4） | 只绑 `127.0.0.1`（**不要** `0.0.0.0`）；单次消费后立即关闭；总超时 ≤10 min；返回固定最小 HTML（无脚本、无回显 code）；不在日志打印 code | ⚠️ 需实现时逐条对照 |
| 12 | 回环明文 HTTP | Android 9+ 默认禁止明文；`127.0.0.1` 是否豁免**未见权威依据**，建议在 `network_security_config` 为 `127.0.0.1` 显式放行 | ⚠️【推断】需实测（见 O11） |
| 13 | 授权页可信性 | 授权页必须在**外部浏览器/Custom Tabs** 打开，禁止在应用内 WebView 让用户输入 TokenDance 密码（否则是钓鱼面，用户也无法核对地址栏） | ⚠️ 建议写入壳侧规范 |
| 14 | 卸载残留 | 卸载/清数据后本地密文消失，**服务端 Key 仍在**并可能继续计费 | ⚠️ 需产品文案（配合 R1） |
| 15 | 归因字段 | `app_url` / `X-App-URL` 不夹带用户 ID 或 Key | ✅ 文档明文要求（S3） |

### 6.2 开放问题清单

| # | 问题 | 类型 | 处置建议 |
|---|---|---|---|
| **O1** | 交换端点是否允许浏览器跨域（CORS）？ | 【未提及】 | 本设计不需要（Kotlin 发请求）；仅为将来 Web 版留档，不必实测 |
| **O2** | 授权页是否支持 `state`、自定义 scheme、`http://localhost`（非 127.0.0.1）？ | 【未提及】 | 按文档保守实现（不用 state、不用自定义 scheme、用 `127.0.0.1`）；实测需真实授权 → **受红线限制，须灰子授权后单独做** |
| **O3** | 交换响应是否还有额外字段（key_id / name / expires_at）？ | 【未提及】示例只有 `key` | 代码按「只读 `key`，忽略其他字段」写，天然兼容 |
| **O4** | TokenDance API Key 的字符形态（前缀/长度）？影响掩码显示 | 【未提及】 | 掩码用「后 4 位」通用策略，不假设前缀 |
| **O5** | 交换失败的响应体形状（是否有 `error.code`）？ | 【未提及】 | 只按 HTTP 状态码分类，不解析 body 结构 |
| **O6** | 交换端点是否有独立限流（429）？ | 【未提及】 | 实现按「最多 1 次/授权」使用，不会触发；不做退避 |
| **O7** | headless 授权码的字符形态与长度？ | 【未提及】 | 输入框按「任意字符串 + 去首尾空白」处理；实测确认后再优化（如自动去连字符） |
| **O8** | 用户在授权页覆盖 `expiration`/`limit` 后，应用无从得知 → 是否需要在设置页显示「有效期由用户在授权页决定」？ | 产品决策 | 建议显示为说明文案，不伪造状态（配合 §2.2 结论） |
| **O9** | 手填 Key 的输入入口：原生 vs WebView？ | **架构决策（影响 §6.1 第 7 条）** | 建议原生；若为省工做在 WebView，须书面接受「明文经过 WebView」的风险 |
| **O10** | 是否在设置页提供「打开 TokenDance 密钥页」深链（用于用户自行删除 Key）？ | 产品决策 | 建议提供（配合 R1，弥补无远程吊销） |
| **O11** | Android 9+ 对 `127.0.0.1` 明文 HTTP 的默认策略 | 【推断】需实测 | M4 开工时先做 10 行 spike 验证，再决定 `network_security_config` 写法 |
| **O12** | 是否在绑定后做一次存活探测（如 `GET /portal/api/v1/user/balance`）？ | 需凭据请求 → **红线内不做** | 第一阶段不做；密钥失效靠首次模型调用的 `reauthorize_api_key` 暴露（契约已覆盖） |
| **O13** | M1 契约 §2 的 `model_unauthorized` 与 ADR-004 口径差（`Progress.md` 待拍板 D2）在 OAuth 语境下如何收敛？ | 既有待拍板项 | 建议：`reauthorize_api_key` → `auth_invalid`；无该头且 401/403 → `model_unauthorized`（现状实现即如此），M3 前由灰子一并定 |

## 7. openPA 视角的观察

1. **这个协议的「身份」很薄**：没有 client 注册、没有 client_secret、没有 `state`（专题页未列）、没有 scope。安全性几乎全部落在 PKCE 与「用户看清授权页」上。对 openPA 的含义是：**不要把它当成账号体系**，它只是「一次性换取一把可撤销的 Key」的通道；`Credential` 不含过期与刷新字段是正确的建模。
2. **交换结果是不可再查询的**：拿不到 key_id、名称、到期时间，也拿不到「这把 Key 是否还活着」。因此内核侧的状态机只能有「已绑定/未绑定」，活性只能在真实调用失败时由 `TokenDance-Recovery-Action` 告知——这正好与 ADR-004 决策 10 收敛出的两个错误码吻合，**不需要额外状态**。
3. **`auth.revoke` 是个善意的谎言**：用户点「解除绑定」后 Key 仍在服务端有效、仍可能被扣费。这是本次调研最需要灰子拍板的产品语义（R1 + O10）；技术上无解，只能靠文案与深链引导。
4. **S256 全程开启是对的，但理由要换**：不是「平台强制」（除 headless），而是「回环模式下 code 会在本机 HTTP 上明文传输，PKCE 是唯一防截获手段」。这个理由比「文档要求」更能讲给面试官听。
5. **headless 模式体验较差**（用户要在浏览器与 app 之间手工搬码，且码 10 分钟过期），但它的实现成本远低于回环服务，且不引入本地监听端口。作为 M3 的「有余量」档，性价比合理；回环推到 M4 也是对的——它带来的增量主要是**契约缺口 R2**，而不是协议难度。
6. **官方明确不鼓励让用户复制控制台长期 Key**（S2 §create-key、S6）。所以 M3 的「手填 Key 必做」应表述为**过渡与兜底路径**（用户也可从控制台取 Key），而不是终点；文档里这句话可以直接用来支撑「为什么后面要做 OAuth」。
