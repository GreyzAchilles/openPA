# openPA OAuth D 组实测报告（O2a / O2b / O7 / O11）

> 版本 v0.1.1 ｜ 2026-12-02（UTC+8）｜ 作者：oauth-live-tests
>
> **任务**：执行 [to_be_answered.md](../to_be_answered.md) D 组四项（O2a/O2b/O7/O11），核对 [tokendance-oauth.md](tokendance-oauth.md) §6.2 的【未提及】/【推断】项，给出对现行保守实现的影响。
> **授权依据**：灰子 2026-12-02「随时可以测试」批示，原「D 组不得实测」红线解除；**凭据与登录红线仍在**。
> **性质**：只读公开文档 + 对公开授权端点的无凭据参数校验探测 + 公开前端静态资源只读检查 + 权威外部文档核实。**未登录、未发起真实授权、未调用交换端点、未调用任何需凭据接口、未读任何 secrets、未做 git 操作。本报告是唯一写入的文件。**
>
> **证据标记**（沿用调研口径，新增【实测】）：
> - **【实测】**本次对公开端点/资源的直接观察（HTTP 状态、响应体、公开前端代码静态检查）；
> - **【明文】**官方文档/权威来源直接写出的原文事实（含引用与 URL）；
> - **【推断】**由多条明文/实测合并推导，或第三方佐证、工程常识外推；
> - **【未提及】**本次范围内无覆盖，不得当作已知事实；
> - **【需灰子配合】**校验/格式必须登录或真实授权才可见，本会话无法观察，附操作步骤清单（§6）。

| 版本 | 日期 | 作者 | 变更内容 |
|------|------|------|---------|
| v0.1.0 | 2026-12-02 | oauth-live-tests | 初版：O2a/O2b 无凭据探测（6 变体）+ 前端资源检查 + 第三方佐证；O7 公开检索无果转灰子配合清单；O11 权威文档结论 + M4 spike 方案 |
| v0.1.1 | 2026-12-02 | lead | §6 闭合注记：两项灰子配合实验经 tabbit 浏览器实测完成（[oauth-live-tests-browser.md](oauth-live-tests-browser.md)），O2a/O2b/O7 推断升实测、保守值全维持；正文探测结论未动 |

## 0. 请求账本与红线遵守

对 `tokendance.space` 共 **15 次 GET**，全部无凭据、无 Cookie、不跟随重定向（`MaximumRedirection 0`）、无 POST：

| 类别 | 次数 | 明细 |
|---|---|---|
| 公开文档 | 1 | `GET /docs/api-key-oauth.md`（刷新调研 S1，核对授权码格式与校验规则原文） |
| `/auth` 变体探测 | 6 | P1–P6，每变体 **1 次**（≤2 上限），见 §2.2 |
| 公开静态资源 | 8 | 入口 bundle ×2、`auth`/`auth-return`/`AuthCallback` 三个 chunk ×2 轮（只读检查前端校验逻辑） |

- 探测用 `code_challenge` 为**本地临时生成**的合法 S256 值（43 字符 verifier 用后即弃，从未用于交换）；challenge 是公开值，记录于 §2.2。
- 未触碰 `.env`/`.credentials`/`.secrets`/cookies/token；未登录；未访问 `/portal/api/v1/auth/keys`（交换端点）；未访问任何需凭据接口。
- 外部权威来源（developer.android.com / w3c / googlesource / 第三方 changelog）为只读检索，不计入对 TokenDance 的探测。

## 1. 四项结论总览

| 项 | 问题 | 结论 | 证据分级 | 现行保守值是否放宽 | 残留确认 |
|---|---|---|---|---|---|
| **O2a** | 回调是否允许 `http://localhost` | 授权页 GET **不做服务端校验**（6 变体均 200 同壳）；第三方明文规则称 `localhost` 属允许的回环主机，但**官方文档未提及** | 【实测】+【推断】 | **不放宽**，维持 `127.0.0.1`（另有 Android `localhost`→`::1` 解析风险，见 §2.4） | 客户端校验最终确认【需灰子配合】§6.1 |
| **O2b** | 自定义 scheme（`openpa://oauth`）是否支持 | 同上无服务端校验；文档「线上 HTTPS / 本地 HTTP 回环」二分 + 第三方规则仅列 HTTPS/回环 HTTP → **推断拒绝** | 【实测】+【推断】 | **不放宽**，维持不采用自定义 scheme；M4 保留 LoopbackServer | 拒绝文案确认【需灰子配合】§6.1 |
| **O7** | headless 授权码字符形态与长度 | 官方文档**无格式/示例**；公开检索与前端资源检查**未发现**授权码样例 | 【未提及】 | **不放宽**，维持「任意字符串 + 去首尾空白」 | 格式确认【需灰子配合】§6.2 |
| **O11** | Android 9+ 对 `127.0.0.1` 明文 HTTP 默认策略 | **API 28–36：默认禁明文（含回环），app 自身发起的明文请求需 NSC 显式放行**；**API 37+（Android 17）：隐式 localhost 配置默认放行明文**；**浏览器侧回环属 potentially trustworthy，不受 app NSC 约束** | 【明文】（权威来源齐全） | 由「待 spike」细化为「**文档结论已定 + spike 实证设备行为**」；M4 配置建议见 §5.4 | 设备级实证待 M4 spike（§5.3） |

**一句话**：O2a/O2b/O7 的「平台到底接受什么」在无凭据 HTTP 层**观察不到**（授权页是纯客户端 SPA），本次实测把这一点钉死，并用第三方佐证给出方向性推断，最终确认需灰子配合；O11 已由权威文档完整回答，且揭示一个对 M4 关键的架构事实——**回环回调由外部浏览器承载，app 的明文禁令未必作用于该路径**。

## 2. O2a：回调是否允许 `http://localhost`（vs `127.0.0.1`）

### 2.1 测试方法

对授权端点 `https://tokendance.space/auth` 构造 `callback_url` 变体，固定携带合法 S256 PKCE 参数，观察 HTTP 状态、`Location`、`Content-Type`、响应体。每变体 1 次 GET，不跟随重定向，无凭据。

### 2.2 实际证据（探测账本）

固定参数：`code_challenge=Zb5b5ZGRQl19sy89pGkZF1mTf81Wbrgrk9ao8De2Pw4`（本地临时生成的合法 S256 公开值）、`code_challenge_method=S256`。

| # | `callback_url` 变体 | HTTP | Location | Content-Type | BodyLen | 响应体 |
|---|---|---|---|---|---|---|
| P1 | `http://127.0.0.1:51423/callback`（基线） | **200** | 无 | `text/html; charset=utf-8` | 1874 | SPA 壳 |
| P2 | `http://localhost:51423/callback` | **200** | 无 | 同上 | 1874 | **与 P1 逐字节相同** |
| P3 | `https://example.com/callback`（线上 HTTPS） | **200** | 无 | 同上 | 1874 | 同上 |
| P4 | `openpa://oauth`（自定义 scheme） | **200** | 无 | 同上 | 1874 | 同上 |
| P5 | `http://127.0.0.1:51423/callback#frag`（片段对照） | **200** | 无 | 同上 | 1874 | 同上 |
| P6 | `http://192.168.1.10:7364/callback`（非回环 HTTP 对照） | **200** | 无 | 同上 | 1874 | 同上 |

**【实测】响应体摘录（P1–P6 完全一致，1874 字节）**：

```html
<!DOCTYPE html>
<html lang="zh-CN">
  <head>
    <title>TokenDance - 词元跳动</title>
    ...
    <script type="module" crossorigin src="/assets/index-BUXFE2kD.js"></script>
    <link rel="stylesheet" crossorigin href="/assets/index-BOi8SFKl.css">
  </head>
  <body>
    <div id="root"></div>
  </body>
</html>
```

**【实测】关键观察**：
1. `/auth` 是 **Vite 构建的纯客户端 SPA**（`<div id="root">` + module bundle），GET 返回的 HTML 壳**不含任何授权参数校验结果**，6 个变体（含文档声称应 400 的片段变体 P5、第三方称应报「授权请求无效」的非回环 P6）**全部 200 且逐字节相同**。
2. 因此**文档 §errors 所述的 `400`（回调含 userinfo/`#`）不在 `GET /auth` 的 HTML 响应上体现**——校验发生在**前端 JS 执行后**（和/或登录后的授权接口），而非授权页 GET 的服务端校验。无凭据、不执行 JS 的 HTTP 探测**无法区分接受/拒绝**。
3. 前端资源只读检查：入口 bundle `index-BUXFE2kD.js`（UTF-8 解码后 648 KB）中 `callback_url`/`code_challenge`/`127.0.0.1`/`::1` 等 **ASCII 关键串 0 命中**（首轮 grep 因响应 charset 误解码为 Latin-1，中文串命中不可靠，未采为证据）；路由表 `path:"/auth"` 映射到懒加载组件（minified `w6`），其实际 chunk 未在剩余预算内定位。已检查的 `auth-D1zvyYHH.js`/`AuthCallback-4JkvLS0p.js`/`auth-return-CzINGAvN.js` 经 UTF-8 解码后确认是**控制台自身登录**（`/auth/{provider}/callback`、企业登录、login-return-to）逻辑，**不是** API Key 授权页（`/auth?callback_url=`）的校验代码。→ 授权页校验逻辑在别的懒加载 chunk，本次未直接读到。

### 2.3 官方文档与第三方佐证

- **【明文】官方文档（本次刷新 `GET /docs/api-key-oauth.md`，HTTP 200）**：
  > 「线上应用的回调地址须使用 HTTPS。本地应用也可以使用 HTTP 回环地址，端口不限，例如 `http://127.0.0.1:51423/callback`。」
  > 「`400`：检查回调地址和 PKCE 参数。回调地址不能包含用户名、密码或片段（`#`）。」

  官方示例**仍只用 `127.0.0.1`**，全文**未出现 `localhost`**，也未出现自定义 scheme。→ `localhost` 是否允许属官方【未提及】。
  来源：<https://tokendance.space/docs/api-key-oauth.md>（§authorize「本地应用」、§errors）

- **【推断】第三方明文规则（penguin-harness changelog，2026-10-25，PR #1328）**：
  > 「该授权页只会跳回 HTTPS 地址，或 `localhost`、`[::1]`、`127.x.x.x` 上的明文 HTTP 地址……以非回环地址的明文 HTTP 打开……页面直接报『授权请求无效』。」

  这是另一个接入 TokenDance 的项目对**授权页客户端校验规则**的直接描述：允许主机集合 = {HTTPS 任意主机} ∪ {`localhost`、`[::1]`、`127.x.x.x` 的 HTTP}。据此 **`localhost` 被允许**、非回环 HTTP 被拒。注意该 changelog 同时说明校验是**页面加载即报**（「页面直接报」），与本次「GET 壳无校验、校验在前端 JS」的实测一致。
  来源：<https://github.com/prism-shadow/penguin-harness/blob/2107881fefc03875ce8850eeea957f4715bc3fcd/changelog/0.2.17/2026-10-25-oauth-callback-origin.zh.md>

- **【推断】第三方接入笔记（Orbital/agent_os providers_auth）**：称其 TokenDance 回环 PKCE 实现「verified against their live docs + authorize-page source」，并指出平台无 `state` 参数、`callback_url` 既有 query 参数在重定向时保留（与官方文档「保留路径和查询参数再追加 code」一致）。佐证授权页源码可被公开检查、回环方案可行。
  来源：<https://gitcode.com/gh_mirrors/orbital10/Orbital/tree/f266ddf288458ef93ac2c984cbd6f5cda816754b/agent_os/providers_auth>

### 2.4 结论与对现行保守实现的影响

- **结论**：`localhost` **很可能被平台接受**（第三方明文规则 + 文档「HTTP 回环」口径），但**官方文档未明文**，且本次无凭据 HTTP 探测**无法直接证实**（校验在前端 JS）。证据分级：HTTP 层无差异【实测】；`localhost` 允许【推断】；最终客户端确认【需灰子配合】（§6.1）。
- **是否放宽保守值（现 `127.0.0.1`）**：**不放宽，维持 `127.0.0.1`**。理由：
  1. 官方示例与文档口径只明文 `127.0.0.1`；`localhost` 仅第三方佐证，证据等级不足以改契约保守值。
  2. **【推断·工程】Android 上 `localhost` 解析风险**：Android/Java 网络栈可能优先把 `localhost` 解析为 IPv6 `::1`，而 M4 `LoopbackServer` 按调研建议绑 `127.0.0.1`（IPv4）。若回调 URL 用 `localhost` 而浏览器解析到 `::1`，IPv4 绑定的 ServerSocket **收不到连接**。用字面 `127.0.0.1` 可消除该歧义（与 W3C「let localhost be localhost」对 `localhost` 解析不确定性的告诫一致，见 §5.2）。
  3. 即便平台接受 `localhost`，对 openPA 也无收益（回环服务本就在本机），徒增解析不确定性。
- **对 M4 影响**：`LoopbackServer` 回调 URL **继续用 `http://127.0.0.1:<port>/callback`**；绑 IPv4 `127.0.0.1`（或双栈但 URL 仍写 `127.0.0.1`）。O2a 不阻塞 M4（保守值可用）。

## 3. O2b：自定义 scheme 回调（`openpa://oauth`）是否支持

### 3.1 测试方法

同 §2.1，变体 P4 `callback_url=openpa://oauth`（1 次 GET，无凭据，不跟随重定向）。

### 3.2 实际证据

- **【实测】**P4 返回 **HTTP 200**、无 `Location`、`text/html`、1874 字节，**与基线 P1 逐字节相同**（SPA 壳）。→ GET 层**观察不到**接受或拒绝；无服务端 scheme 校验响应。
- **【明文】**官方文档「本地应用」段只给「线上 HTTPS / 本地 HTTP 回环」二分，**全文未出现自定义 scheme**（`openpa://` 等）。来源同 §2.3。
- **【推断】**第三方规则（§2.3 penguin-harness）把允许集合限定为 **HTTPS 或 `localhost`/`[::1]`/`127.x.x.x` 的 HTTP**，**不含自定义 scheme** → 自定义 scheme **推断被拒**，拒绝时页面报「授权请求无效」（该文案为第三方描述，本次未直接观察到）。

### 3.3 结论与对现行保守实现的影响

- **结论**：自定义 scheme **无文档支持、推断被拒**。证据分级：HTTP 层无差异【实测】；拒绝【推断】；拒绝文案与最终确认【需灰子配合】（§6.1）。
- **是否放宽（现「不采用自定义 scheme」）**：**不放宽，维持不采用**。
- **对 M4 影响**：**不能**用 scheme 深链替代回环服务来省 `LoopbackServer` 与明文放行配置——该收窄路径**推断不可行**。M4 仍按调研 §4.2 起 `127.0.0.1` 临时 HTTP 服务。若灰子配合实测（§6.1）意外发现 scheme 被接受，再议收窄；当前证据不支持。

## 4. O7：headless 授权码的字符形态与长度

### 4.1 测试方法

授权码只在**真实授权（登录 + 确认）后的结果页**显示，本会话**不得登录/授权**（红线）。改为：① 刷新官方文档查格式/示例；② 公开检索授权码样例/截图/格式说明；③ 只读检查前端资源是否含授权码展示/格式化逻辑。

### 4.2 实际证据

- **【未提及】官方文档**（本次 `GET /docs/api-key-oauth.md`）：headless 段仅「用户在浏览器中确认授权后，将**页面显示的授权码**粘贴回应用」；交换示例 body 为 `{"code":"授权码"}`（占位中文，**非真实样例**）；§errors 只约束 `code_verifier`（43–128、`A-Za-z0-9-._~`），**对授权码 `code` 本身的字符形态/长度无任何说明**。来源：<https://tokendance.space/docs/api-key-oauth.md>
- **【未提及】公开检索**：检索「tokendance 授权码 格式/示例」「authorization code example」等，返回的官方文档、第三方接入笔记（CodePilot 博客、Orbital、penguin-harness）均只称「一次性授权码」「粘贴授权码」，**无一给出字符形态、长度、分组或截图**。
- **【实测】前端资源检查**：已读 chunk（`auth`/`auth-return`/`AuthCallback`）经 UTF-8 解码确认为控制台登录逻辑，**不含** API Key 授权结果页的授权码展示代码；入口 bundle 不含 `callback_url` 等授权页 ASCII 关键串（0 命中）。授权码展示组件应在未定位的懒加载 chunk 中，本次未读到其格式化逻辑（且即便读到，码的字符集由**后端生成**，前端未必揭示）。

### 4.3 结论与对现行保守实现的影响

- **结论**：授权码字符形态与长度**仍属【未提及】**，公开渠道无样例，**需灰子配合**真实授权一次以记录（§6.2）。
- **是否放宽（现「任意字符串 + 去首尾空白」）**：**不放宽，维持**。在未知格式前，粘贴框按「任意字符串 + trim 首尾空白」处理最稳妥；**不要**贸然自动去连字符/空格/大小写归一（若码本身含这些字符会破坏交换）。待 §6.2 实测确认后再优化（如确认为分组连字符展示，可加「粘贴时去分隔符」）。
- **对 M3-B 影响**：headless 粘贴 UI 维持保守输入处理；O7 不阻塞 M3-B 开工（保守值可用），但**开工时宜请灰子顺手做一次 §6.2**以优化体验。

## 5. O11：Android 9+ 对 `127.0.0.1` 明文 HTTP 的默认策略

### 5.1 核实方法与权威来源（明文）

以 developer.android.com 官方文档 + Android 9 行为变更 + W3C 规范 + AOSP 源码 + 官方库文档核实。逐条原文：

1. **【明文】明文默认随 API 级别翻转**（Network security configuration 官方页）：
   > 「Up to Android 8.1 (API level 27), cleartext support is enabled by default. … Starting with Android 9 (API level 28), cleartext support is disabled by default. Applications that require cleartext traffic can opt in to cleartext traffic.」

   且 `base-config` 对 targetSdk≥28 的默认即 `cleartextTrafficPermitted="false"`。
   来源：<https://developer.android.com/privacy-and-security/security-config>（Cleartext traffic / base-config 节）

2. **【明文】targetSdk≥9 默认 `isCleartextTrafficPermitted()` 返回 false，需按域显式放行**（Android 9 行为变更官方页）：
   > 「If your app targets Android 9 or higher, the `isCleartextTrafficPermitted()` method returns false by default. If your app needs to enable cleartext for specific domains, you must explicitly set `cleartextTrafficPermitted` to true for those domains in your app's Network Security Configuration.」

   来源：<https://developer.android.com/about/versions/pie/android-9.0-changes-28>（Framework security changes → Network）

3. **【明文】回环默认不豁免；Android 17（API 37）起才有隐式 localhost 放行**（NSC 官方页「Localhost configuration」节，本次新核实）：
   > 「Enforcing the network security features for localhost connections is generally unnecessary. … **From Android 17 (API level 37) and higher**, if no configuration has been defined for localhost, an implicit configuration is included. By default, this configuration does the following: **Allows cleartext traffic.** Doesn't enforce certificate transparency (CT). Doesn't enforce certificate pinning. Delegates to `<base-config>` for trust anchors. A configuration is considered to be targeting localhost if the domain is: `localhost`, `ip6-localhost`, or a numerical IP address and `InetAddress.isLoopback()` is true (for example, `127.0.0.1` or `[::1]`).」

   **含义**：该隐式放行**仅 API 37+**；**API 28–36 无此豁免**，回环明文同样被默认禁令覆盖，需显式 `domain-config`。
   来源：<https://developer.android.com/privacy-and-security/security-config>（Localhost configuration 节）

4. **【明文·AOSP 佐证】即便 AOSP 自身，回环明文也需显式放行**（frameworks/support benchmark 的 NSC）：
   ```xml
   <!-- usesCleartextTraffic is required for perfetto trace shell processor http server -->
   <domain-config cleartextTrafficPermitted="true">
     <domain includeSubdomains="false">localhost</domain>
   </domain-config>
   ```
   来源：<https://android.googlesource.com/platform/frameworks/support/+/602aeec29d1cb9c243f847d627cb7d913fd8de89/benchmark/benchmark-common/src/main/res/xml/network_security_config.xml>

5. **【明文】官方库文档同口径**：
   - Media3 Troubleshooting：「If your app targets Android 9 (API level 28) or higher, cleartext HTTP traffic is disabled by the default configuration. … you need to use a Network Security Configuration that permits it.」<https://developer.android.com/media/media3/exoplayer/troubleshooting#fixing-cleartext-http-traffic-not-permitted-errors>
   - socket.io-client Android：「Starting with Android 9 (API level 28) you need to explicitly allow cleartext traffic … (e.g. a local server at `http://192.168.0.10`)」，给出 `usesCleartextTraffic` 或 NSC 两种放行写法。<https://socketio.github.io/socket.io-client-java/android.html>

6. **【明文·浏览器侧】回环 origin 属「Potentially Trustworthy」**（W3C Secure Contexts 规范，is-origin-trustworthy 算法）：
   > 「If origin's host matches one of the CIDR notations `127.0.0.0/8` or `::1/128` [RFC4632], return "Potentially Trustworthy".」
   > 「If the user agent conforms to [let-localhost-be-localhost] and … origin's host is "localhost" … then return "Potentially Trustworthy".」

   来源：<https://w3c.github.io/webappsec-secure-contexts/>（§ is origin trustworthy）。Chrome/Custom Tabs 遵循此规范，**对 `http://127.0.0.1` 导航不按「不安全明文」拦截**（回环被视为可信开发环境）。规范同时告诫 `localhost` 名字解析存在不确定性（§5.2 localhost / privacy considerations），呼应 §2.4 优先用字面 `127.0.0.1` 的工程理由。

### 5.2 结论（分路径、分 API 段）

**【明文】结论**：

| 路径 | API 28–36（Android 9–16） | API 37+（Android 17+） |
|---|---|---|
| **app 自身发起**的明文 HTTP 到 `127.0.0.1`（OkHttp/HttpURLConnection 等） | **默认禁止**，抛 `Cleartext HTTP traffic to 127.0.0.1 not permitted` 类异常；**需 NSC 显式放行**（`domain-config cleartextTrafficPermitted="true"` 含 `127.0.0.1`/`localhost`），或 blunt `usesCleartextTraffic="true"` | **隐式 localhost 配置默认放行明文**，无需显式配置（除非 app 自定义了 localhost 的 domain-config 覆盖） |
| **外部浏览器/Custom Tabs 导航**到 `http://127.0.0.1:<port>/callback`（M4 真实回调路径） | **不受 app NSC 约束**；浏览器按 W3C 把回环视为 potentially trustworthy，**正常加载**（明文禁令是 app 网络栈策略，不作用于独立浏览器进程） | 同左 |

**对 openPA M4 的关键架构事实**：调研 §4.4 的 M4 时序里，回调是「浏览器 302 → `127.0.0.1:<port>/callback`」，**发起该 HTTP 请求的是外部浏览器（Custom Tabs/Chrome），不是 app 自己的 OkHttp**。app 的 `LoopbackServer` 只是 **ServerSocket 接收方**（接收明文不受 `isCleartextTrafficPermitted` 约束，该 API 管的是**出站客户端**请求）。因此：
- **M4 回调路径本身可能根本不需要 app 侧明文放行配置**（浏览器侧回环天然可信）。
- app 侧 NSC 明文放行**只在 app 自己向 `127.0.0.1` 发出站 HTTP 时才需要**（例如未来加「回环服务自检 ping」）。当前设计无此出站请求。
- 调研 §6.1 第 12 条「建议在 NSC 为 `127.0.0.1` 显式放行」仍可作为**防御性/前瞻配置**保留，但应明确它**不是回调路径的必需前置**——这点修正了调研把「回环明文放行」当作 M4 硬前置的【推断】。

> 注意：以上「浏览器侧不受 app NSC 约束」是基于 W3C 规范 + Android NSC 作用域（app 网络栈）的【推断·架构】，**需 §5.3 spike 的路径 B 实证**。规范与官方文档为【明文】，设备行为待 spike。

### 5.3 M4 开工 spike 验证方案（10 行级，文字描述，不建工程）

目的：在真实设备/模拟器上区分「app 出站」与「浏览器导航」两条路径，定 NSC 写法。最小 spike（约 10 行 Kotlin + 5 行 XML + 1 manifest 属性）：

1. **准备**：最小 Android app（或 M4 时的现有壳），`targetSdk ≥ 28`，**先不加** `network_security_config`、**不加** `usesCleartextTraffic`。起一个 JDK `ServerSocket` 绑 `127.0.0.1:0`（拿临时端口），单次接收并返回固定最小 HTML。
2. **路径 A（app 出站）**：用 OkHttp/HttpURLConnection `GET http://127.0.0.1:<port>/ping`。
   - 预期（API 28–36）：抛 `IOException: Cleartext HTTP traffic to 127.0.0.1 not permitted`。
   - 然后加 `res/xml/network_security_config.xml`：`<domain-config cleartextTrafficPermitted="true"><domain>127.0.0.1</domain><domain>localhost</domain></domain-config>`，manifest `android:networkSecurityConfig="@xml/network_security_config"`，重装 → 预期 200。
   - 在 API 37+ 模拟器重复「无配置」用例 → 预期直接 200（隐式 localhost 放行）。
3. **路径 B（浏览器导航，M4 真实路径）**：用 Custom Tabs/Chrome 打开 `http://127.0.0.1:<port>/callback?code=test`。
   - 预期：**无论 app 是否配置 NSC**，ServerSocket 都收到该 GET（浏览器回环可信）。记录是否出现任何明文拦截。
4. **记录**：设备 API level、targetSdk、路径 A/B 各自结果与异常文案。
5. **决策**：
   - 若路径 B 如预期不受 NSC 影响 → M4 回调**无需** app 明文放行；NSC `domain-config` 仅作防御性配置（或干脆不加，保持最小权限）。
   - 若未来加 app 侧回环自检（路径 A）→ 必须加精确 `domain-config`（**不要**用 `usesCleartextTraffic="true"` 全局放行，违反最小权限）。
   - `<domain>` **不带端口**；IP 无子域名，`includeSubdomains` 对 IP 无效（第三方排障佐证：<https://www.volcengine.com/article/3505509>）。

### 5.4 对现行保守实现的影响

- 现保守值「O11 待 spike」→ **细化为「文档结论已定（§5.2）+ spike 实证设备行为（§5.3）」**。
- **M4 配置建议**：优先验证路径 B；**不默认**加全局 `usesCleartextTraffic`；如需放行用**精确 domain-config**（`127.0.0.1` + `localhost`，无端口）。把「回环明文放行」从 M4 **硬前置**降级为**条件性/防御性配置**，可能降低 M4 工作量与权限面。
- 不阻塞 M4 开工（spike 本就是 M4 第一步）。

## 6. 需灰子配合的操作清单

> **✅ 2026-12-02 闭合**：本节两项实验已由灰子指示经 tabbit 浏览器实测完成，结果见 [oauth-live-tests-browser.md](oauth-live-tests-browser.md)（实验窗口 16:15–16:26）——O2a `localhost` **接受**【实测】、O2b 自定义 scheme **拒绝**【实测，确切文案「授权请求无效」】、O7 授权码 **64 字符纯小写十六进制**【实测 n=1】；**保守值全部维持**（M4 仍用字面 127.0.0.1、不采用 scheme、粘贴框维持 trim）。残留：测试 Key `openPA-format-test` 待灰子到 /keys 检查删除；`[::1]`/HTTPS 变体与格式样本 n=1 为低风险未覆盖。以下步骤存档为原任务书。

以下确认必须**登录/真实授权**或**执行前端 JS 的浏览器渲染**才可见，本会话红线内无法完成。请灰子本人执行（**不要**把凭据/授权码交给任何 agent）。

### 6.1 O2a/O2b 客户端校验最终确认（浏览器渲染，可不完成授权）

第三方称授权页**加载即校验** callback_url（「页面直接报『授权请求无效』」），故**多数确认无需登录**，只需浏览器渲染：

1. 准备一个合法 S256 challenge（按官方文档 §pkce 生成，或用任意 43 字符 verifier 算 challenge；仅用于观察校验，不交换）。
2. 在**已登出**的浏览器依次打开下列 URL，**观察页面是否立即显示错误文案**（如「授权请求无效」）还是进入登录/授权界面：
   - `https://tokendance.space/auth?callback_url=http%3A%2F%2Flocalhost%3A51423%2Fcallback&code_challenge=<CHALLENGE>&code_challenge_method=S256`（O2a：localhost）
   - `https://tokendance.space/auth?callback_url=openpa%3A%2F%2Foauth&code_challenge=<CHALLENGE>&code_challenge_method=S256`（O2b：自定义 scheme）
   - `https://tokendance.space/auth?callback_url=http%3A%2F%2F192.168.1.10%3A7364%2Fcallback&code_challenge=<CHALLENGE>&code_challenge_method=S256`（对照：非回环 HTTP，预期报错）
   - `https://tokendance.space/auth?callback_url=http%3A%2F%2F127.0.0.1%3A51423%2Fcallback&code_challenge=<CHALLENGE>&code_challenge_method=S256`（基线，预期不报错）
3. **记录**：每个变体页面显示的**确切文案**（截图）、是否重定向、是否要求登录。若校验确实需登录才可见，则登录后**只观察授权页对 callback 的接受/拒绝提示，不要点「确认授权」**（避免真实发 Key）。
4. 回填：O2a `localhost` 接受/拒绝 + 文案；O2b 自定义 scheme 接受/拒绝 + 文案。据此决定是否放宽 §2.4/§3.3 保守值。

### 6.2 O7 headless 授权码格式（需真实授权一次）

1. 浏览器登录 TokenDance，打开 **headless** 授权链接（**省略 callback_url**）：
   `https://tokendance.space/auth?code_challenge=<CHALLENGE>&code_challenge_method=S256&key_name=openPA-format-test&expiration=1-hour&limit=0.01`
   （预填最小权限：1 小时有效、限额 0.01 元，降低误授权成本；challenge 用一次性 verifier）。
2. 确认授权后，在**结果页**观察显示的授权码：
   - **截图**完整授权码；
   - 记录：**长度**、**字符集**（纯数字？大小写字母？含 `-`/`_`/空格？）、**是否分组显示**（如 4-4-4）、**有无前缀**、**有无「复制」按钮**、是否只显示一次。
3. **不要**把授权码粘贴给任何 agent 或写入仓库；仅把**格式特征**（长度/字符集/分组，不含真实码值）回填本报告 O7。
4. （可选）若灰子愿意，可用该码 + verifier 走一次交换确认成功，随后到 <https://tokendance.space/keys> 删除该测试 Key（平台无远程吊销，须手动删）。
5. 回填后据此优化 M3-B 粘贴框（如确认分组连字符 → 加「粘贴去分隔符」；否则维持 trim）。

## 7. 来源清单

**TokenDance 官方（本次只读）**
- OAuth 式 API Key 授权（Markdown 原文，本次刷新）：<https://tokendance.space/docs/api-key-oauth.md>
- 授权端点（无凭据 GET 探测）：`https://tokendance.space/auth`
- 公开前端资源（只读检查）：`/assets/index-BUXFE2kD.js`、`/assets/auth-D1zvyYHH.js`、`/assets/auth-return-CzINGAvN.js`、`/assets/AuthCallback-4JkvLS0p.js`

**第三方接入佐证（只读检索）**
- penguin-harness changelog（授权页 callback 规则，2026-10-25）：<https://github.com/prism-shadow/penguin-harness/blob/2107881fefc03875ce8850eeea957f4715bc3fcd/changelog/0.2.17/2026-10-25-oauth-callback-origin.zh.md>
- Orbital/agent_os providers_auth（回环 PKCE 接入笔记）：<https://gitcode.com/gh_mirrors/orbital10/Orbital/tree/f266ddf288458ef93ac2c984cbd6f5cda816754b/agent_os/providers_auth>

**O11 权威来源**
- Android NSC（明文默认 + Localhost configuration）：<https://developer.android.com/privacy-and-security/security-config>
- Android 9 行为变更（isCleartextTrafficPermitted 默认 false）：<https://developer.android.com/about/versions/pie/android-9.0-changes-28>
- W3C Secure Contexts（回环 potentially trustworthy）：<https://w3c.github.io/webappsec-secure-contexts/>
- AOSP benchmark NSC（localhost 显式放行佐证）：<https://android.googlesource.com/platform/frameworks/support/+/602aeec29d1cb9c243f847d627cb7d913fd8de89/benchmark/benchmark-common/src/main/res/xml/network_security_config.xml>
- Media3 Troubleshooting（cleartext 默认禁）：<https://developer.android.com/media/media3/exoplayer/troubleshooting#fixing-cleartext-http-traffic-not-permitted-errors>
- socket.io-client Android（显式放行写法）：<https://socketio.github.io/socket.io-client-java/android.html>
- 社区排障（domain 不带端口/IP 无子域名）：<https://www.volcengine.com/article/3505509>

**本地只读基准**
- [tokendance-oauth.md](tokendance-oauth.md) §2.3/§6.1#12/§6.2 O2/O7/O11
- [to_be_answered.md](../to_be_answered.md) D 组
- [M1-interface-contracts.md](../drafts/M1-interface-contracts.md) §6 `auth.*`
- [ADR-004](../decisions/ADR-004-single-model-egress-and-credential-boundary.md) 决策 8 / D-B / S256 措辞

---

**对 M3-B / M4 的影响摘要**：M3-B（headless）——O7 未决，粘贴框维持「任意字符串 + trim」，不自动去分隔符；O2a/O2b 不影响 headless（无 callback）。M4（loopback）——O2a 维持字面 `127.0.0.1`（避免 `localhost`→`::1` 与 IPv4 绑定不匹配）；O2b 维持回环服务方案（自定义 scheme 推断不可用，不能省 LoopbackServer）；O11 文档结论已定，**回环回调由浏览器承载、app 明文禁令未必作用该路径**，spike 区分两路径后，NSC 精确放行可降级为防御性配置而非硬前置。四项均不阻塞开工（保守值可用），残留确认见 §6 灰子配合清单。
