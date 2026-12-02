# openPA 待答问题清单（to_be_answered）

> 版本 v0.2.0 ｜ 2026-12-02 ｜ 作者：Alice（汇总）→ Greyz 批示（总览表）→ lead 落盘
>
> **本文档角色**：全部开放项的单一索引。每项写清**描述、来源、作用范围、建议方向**，供灰子逐项拍板。
> **维护约定**：某项拍板后，结论落进对应 ADR / 契约 / Progress.md（走版本动作），本清单该项标 ✅ 并记落点与日期，**不删除**（保留决策轨迹）；新开放项追加编号，不复用旧号。
> **红线**：D 组实测项 **2026-12-02 灰子已授权（「随时可以测试」）**，实测进行中（oauth-live-tests 子 agent）；凭据 / 登录红线不变（不读 secrets、不登录账号、不代替灰子完成真实授权）。开放问题 7/10 仍受 2026-12-01 22:08 批示约束（勿自行发 embedding 实测请求）；Q7 方向调整为 ObjectBox 调研先行、取舍依据调研结果。

| 版本 | 日期 | 变更 |
|------|------|------|
| v0.2.0 | 2026-12-02 | 灰子总览表批示落盘：R3/R5/R6 采纳建议方向（ADR-004 v1.3.0 决策 12–14 / 契约 v0.2.2）；B1–B4 开发侧自行排期；E1 数值落定（limit 最小值不限、预填 <10 元）；E2 每里程碑确认无误后 commit+push（M1 已 push）；D 组实测授权（进行中）；Q7 方向调整为 ObjectBox 调研先行。✅ 项记落点与日期，不删除 |
| v0.1.0 | 2026-12-02 | 初版：汇总 R3/R5/R6、开放问题 7/10、低风险 backlog 7 项（B1–B7）、OAuth 实测 4 项（O2a/O2b/O7/O11）、实施期决策 2 项（E1/E2），共 18 项 |

## 总览

| 组 | 编号 | 问题 | 优先级 | 阻塞什么 | 状态 |
|---|---|---|---|---|---|
| A 契约缺口 | R3 | 谁打开 authUrl | 中 | M | ✅ 已决（2026-12-02）：Kotlin Custom Tabs 内打开 → ADR-004 v1.3.0 决策 12 / 契约 v0.2.2 |
| A | R5 | beginOAuth 返回 codeChallenge 冗余 | 低 | 无（可留 M4） | ✅ 已决（2026-12-02）：保留 + 标注仅调试，M4 前再评估删除 → ADR-004 v1.3.0 决策 13 / 契约 v0.2.2 |
| A | R6 | exchange 网络错误映射与 verifier 保留 | 中 | M3-B headless | ✅ 已决（2026-12-02）：采纳建议（网络→model_unavailable retryable；403 保留 verifier 至 TTL；400 清）→ ADR-004 v1.3.0 决策 14 / 契约 v0.2.2 |
| B 挂起调研 | Q7 | embedding 实测（模型 id / 参数名 / text_type） | 高（M3 前） | M3 真实向量接入 | 方向调整（2026-12-02 灰子指示）：ObjectBox 可用性调研进行中，embedding 取舍依据调研结果 |
| B | Q10 | M3 向量收窄档位 | 中 | M3 排期预案 | 挂起，等灰子调研 |
| C 工程 backlog | B1 | embed >20 抛 RangeError 非 AdapterError | 低 | 无 | ✅ 方向已决（2026-12-02）：开发侧自行排期 → Progress.md backlog |
| C | B2 | BridgeClient 不校验畸形消息 | 低 | 无 | ✅ 方向已决（2026-12-02）：自行排期（建议 M2 壳联调前）→ Progress.md backlog |
| C | B3 | IndexedDbStorage 缓存 rejected Promise | 低 | 无 | ✅ 方向已决（2026-12-02）：自行排期 → Progress.md backlog |
| C | B4 | FileStorage IO 异常未包装错误码 | 低 | 无 | ✅ 方向已决（2026-12-02）：自行排期 → Progress.md backlog |
| C | B5 | 空 embed 行为两实现不一致 | 低 | 无 | 待排期 |
| C | B6 | identity 向量占 topK 槽 | 低 | 无（M3 前宜定） | 待排期 |
| C | B7 | 三事件 payload 缺复算字段 | 中 | M3 验收 / 调试页 | 待拍板（契约动作） |
| D 需实测 | O2a | 回调是否允许 http://localhost | 低 | M4 回环 URL | ✅ 实测已授权（2026-12-02「随时可以测试」）；实测进行中 → docs/references/oauth-live-tests.md |
| D | O2b | 自定义 scheme 回调是否支持 | 低 | M4 方案选型 | ✅ 实测已授权；实测进行中 |
| D | O7 | headless 授权码字符形态 | 低 | M3-B 粘贴框设计 | ✅ 实测已授权；需真实授权流程（灰子配合） |
| D | O11 | Android 9+ 对 127.0.0.1 明文 HTTP 策略 | 中 | M4 回环落地 | ✅ 实测已授权；权威来源核实 + M4 spike |
| E 实施期 | E1 | D-D 预填 expiration/limit 具体数值 | 中 | M3-B | ✅ 已决（2026-12-02）：limit 最小值不限、预填 <10 元；expiration=30-days / quota_period=total 按建议 → ADR-004 v1.3.0 / 契约 v0.2.2 |
| E | E2 | 是否 push 到公开仓库 | 低 | 简历链接可见性 | ✅ 已决（2026-12-02）：每里程碑确认无误后 commit+push；M1 c752189 已 push → Progress.md 决策 24 |

---

## A 组：OAuth 契约缺口（调研提出，须走 ADR + 契约版本动作）

### R3 谁打开 authUrl

- **描述**：契约 §6 `auth.beginOAuth` 只规定返回 `{ authUrl, codeChallenge }`，未定由 TS 侧还是 Kotlin 侧打开授权页。调研建议 **Kotlin 在方法内直接用 Custom Tabs（外部浏览器）打开**，返回的 authUrl 仅供调试/兜底；备选是 TS 拿 authUrl 自行打开（若落在应用内 WebView 会形成钓鱼面——用户无法核对地址栏，见调研 §6.1 第 13 条）。
- **来源**：[tokendance-oauth.md](references/tokendance-oauth.md) §5.3 R3（2026-12-02 调研）；契约 v0.2.0 §6 冻结时的未决歧义。v0.2.1 修订时明确「仍待拍板，本契约不约束」。
- **作用范围**：契约 §6 注释级（无形状变化）；Kotlin `BrowserLauncher` 组件（M3-B headless / M4 loopback）；TS 设置页 OAuth 状态机（若 TS 打开则需定义打开方式与壳拦截）。
- **建议方向**：Kotlin 内打开（Custom Tabs），authUrl 保留为调试字段。
- **状态**：✅ 已决（2026-12-02 灰子批示「采纳建议方向」）：authUrl 由 Kotlin 在方法内启动 Custom Tabs 打开，返回值仅调试 / 兜底。落点：ADR-004 v1.3.0 决策 12 / 契约 v0.2.2 §6 注。M3-B 解除阻塞。

### R5 beginOAuth 返回的 codeChallenge 冗余

- **描述**：`auth.beginOAuth` 返回 `codeChallenge` 对内核无用途（公开值，verifier 留在 Kotlin 侧，内核不做任何 PKCE 计算）。删除该字段或标注「仅调试用」。
- **来源**：tokendance-oauth.md §5.3 R5。
- **作用范围**：契约 §6 result 形状（**删除 = MINOR 版本动作 + ADR**；仅标注 = 注释级）；TS `auth.ts::authBeginOAuth` 返回类型；`tests/contract/bridge.test.ts` / `model.test.ts` 相关断言。
- **建议方向**：低优先。v0.2.1 先不动形状；M4 前要么标注仅调试、要么随下一次 MINOR 一并删除。
- **状态**：✅ 已决（2026-12-02）：codeChallenge 保留 + 标注仅调试字段，M4 前随下一次 MINOR 再评估删除。落点：ADR-004 v1.3.0 决策 13 / 契约 v0.2.2 §6 注。

### R6 auth.exchange 网络失败映射与 verifier 保留策略

- **描述**：契约只给 `auth.exchange` 30s 超时，未定义两件事：① 交换时**网络失败**（非 400/403）映射什么错误码（复用 `model_unavailable` retryable=true？`bridge_timeout`？新码？）；② 交换失败后 **verifier 是否保留**（403 = 码失效，保留 verifier 至 TTL 可让用户重试同一授权？400 = 实现缺陷，清掉？）。注意 400/403 的区分本身已由调研 R4 建议（403→auth_invalid；400→实现/参数错误，至少 message 带 HTTP 400 归因），随 D-E 语境一并确认。
- **来源**：tokendance-oauth.md §5.3 R6、§4.1 exchange 行缺口③。
- **作用范围**：契约 §6 注释级（若新增错误码则 MINOR）；Kotlin `OAuthClient` 错误分类与 verifier TTL 管理（M3-B）；TS 设置页重试 UI 文案。
- **建议方向**：网络失败 → retryable 错误（倾向复用现有码，避免加码）；403 → `auth_invalid`、verifier 保留至 10min TTL；400 → 实现缺陷错误（message 带归因）、verifier 清除。
- **状态**：✅ 已决（2026-12-02，采纳建议方向）：超时 → `bridge_timeout`；网络失败 → `model_unavailable`（retryable=true）；403 → `auth_invalid` + verifier 保留至 10min TTL；400 → `auth_invalid` + message 带「HTTP 400」归因 + verifier 清除；不新增错误码（复用码为 lead 在「避免加码」约束下的具体化，ADR 有备注）。落点：ADR-004 v1.3.0 决策 14 / 契约 v0.2.2 §6 注。M3-B 解除阻塞。

---

## B 组：挂起等灰子调研（2026-12-01 22:08 批示，勿自行发实测请求）

### Q7 embedding 实测（契约开放问题 7）

- **描述**：三个待实测事实：① 模型 id `qwen3.7-text-embedding` 在网关是否可用（模型目录未列 embedding，但协议页存在）；② 维度参数名是 `dimensions` 还是 `dimension`；③ `text_type` 是否需要/能够透传。
- **来源**：M1 契约 §11 开放问题 7（2026-12-01 架构讨论提出）；ADR-002 v1.1.0 注明挂起；灰子 2026-12-01 22:08 批示「留待其调研」。
- **作用范围**：`TokenDanceModel.embed`（Node 直连路径）；M3 真实向量检索接入。**实现已留开关**：构造参数 `embeddingDimensionsParam`（缺省 `'dimensions'`），实测后一键切换，不改接口面。FakeEmbedder 与全部契约测试不受影响（离线确定性）。
- **建议方向**：灰子调研/实测后拍板；若模型 id 不可用，需另选 embedding 模型并更新「模型+维度绑定标记」（ADR-002 决策 8 的字符串比较语义保证切换触发索引全量重建）。
- **状态**：方向调整（2026-12-02 灰子指示）：先行调研 ObjectBox 向量数据库在 openPA 的可用性（objectbox-research 子 agent 进行中，报告将落 docs/references/objectbox.md），embedding API 三事实依据调研结果取舍；M3 真实接入前必须有结论。仍勿自行发实测请求。

### Q10 M3 向量收窄档位（契约开放问题 10）

- **描述**：M3 时间不足时向量检索的收窄预案（如：仅关键词检索、降维、向量接入推迟到 M4/M5）。与 Q7 联动：真实 embedding 接入档位随 7/10 结论定。
- **来源**：M1 契约 §11 开放问题 10；ADR-002 注明挂起；灰子 2026-12-01 22:08 批示。
- **作用范围**：M3 里程碑范围与 12-25 截点倒排（plan.md 收窄预案的细化）。**M1 不受影响**：VectorIndexAdapter / FakeEmbedder / 嵌入队列已按契约全量实现并测试。
- **建议方向**：灰子调研后拍板；两个招牌（分层记忆 + 人格解耦）不可砍是既定底线，收窄只动向量档位。
- **状态**：挂起。

---

## C 组：低风险工程 backlog（2026-12-02 子 agent 测试报告，lead 核实；均不阻塞 M1 验收）

### B1 embed 批量 >20 抛 RangeError 而非 AdapterError

- **描述**：批量超出 20 条时 `TokenDanceModel.embed`（TokenDanceModel.ts:126 附近）与 `BridgeModel.embed`（BridgeModel.ts:30 附近）在发请求前抛 `RangeError`；契约 §0.4 要求适配器方法以 reject 抛 `AdapterError`，§2 未规定此情形的错误类型。现测试按源码断言 RangeError。
- **来源**：test-model-bridge-device 子 agent 报告（2026-12-02，问题 3）。
- **作用范围**：两个适配器文件 + `tests/contract/model.test.ts` 断言；若改 AdapterError 需定错误码（复用 `invalid_arguments`？新码？）→ 契约注释级或 MINOR。
- **建议方向**：改抛 `AdapterError`（调用方参数错误语义），同步测试；或契约 §0.4 明确「调用方参数错误允许 TypeError/RangeError」例外。二选一，倾向前者。
- **状态**：✅ 方向已决（2026-12-02 灰子批示「自行排期」）：开发侧自主排期，可随 M3 适配器改动顺手做；工作项在 Progress.md backlog 跟踪。

### B2 BridgeClient.handleMessage 不校验协议版本与畸形消息

- **描述**：入口不校验 `v === 1`（冻结版本），且 `ok:false` 时直接读 `msg.error.code`——Kotlin 侧若发来缺字段的畸形消息，会在入口内抛未捕获 TypeError。契约保证消息形状，故非契约违反，属健壮性缺口。
- **来源**：test-model-bridge-device 子 agent 报告（问题 4）。
- **作用范围**：`BridgeClient.ts`；M2/M3 Kotlin↔TS 联调阶段（畸形消息最可能出现在壳侧开发期）。
- **建议方向**：入口校验 v/kind/必填字段，畸形消息忽略（可选发一条 warning 级事件或计数），不影响在途请求。
- **状态**：✅ 方向已决（2026-12-02，自行排期）：开发侧自主排期，建议 M2 壳联调前做；工作项在 Progress.md backlog 跟踪。

### B3 IndexedDbStorage 首次 open 失败缓存 rejected Promise

- **描述**：`dbPromise` 缓存首次 open 的 rejected Promise 后不清理，实例永久不可用、无重试路径。
- **来源**：test-storage-vector-clock 子 agent 报告（问题 4）。
- **作用范围**：`IndexedDbStorage.ts`；WebView 侧存储健壮性（M3 真机环境：隐私模式/配额/Keystore 类瞬时故障）。
- **建议方向**：open 失败时清空缓存，允许下次调用重试；重试仍失败按 `storage_unavailable` 抛。
- **状态**：✅ 方向已决（2026-12-02，自行排期）：开发侧自主排期；工作项在 Progress.md backlog 跟踪。

### B4 FileStorage.queryMemory IO 异常未包装错误码

- **描述**：逐文件 `readFile` 的 I/O 异常未包装为 `AdapterError('storage_unavailable'/'storage_corrupt')`，抛原始 Node 错误；仅并发删除/文件损坏竞态可达，与契约 §1 错误码约定不完全一致。另有一处信息项：反序列化对无向量记录保留自有属性 `embedding: undefined`（对象形状与原始不一致，`toStrictEqual` 类比较会察觉，行为正确）。
- **来源**：test-storage-vector-clock 子 agent 报告（问题 2、3）。
- **作用范围**：`FileStorage.ts`（Node/CLI 路径）；契约 §1 错误码。
- **建议方向**：IO 异常 → `storage_unavailable`；JSON 解析失败 → `storage_corrupt`；`embedding: undefined` 属性可顺手删掉保持形状干净。
- **状态**：✅ 方向已决（2026-12-02，自行排期）：开发侧自主排期；工作项在 Progress.md backlog 跟踪。

### B5 空 embed 行为两实现不一致

- **描述**：`TokenDanceModel.embed([])` 直接返回 `[]`（不发请求）；`BridgeModel.embed([])` 会发一次 `net.embed {texts: []}`。契约未规定空输入行为，测试未固化。
- **来源**：test-model-bridge-device 子 agent 报告（问题 5）。
- **作用范围**：两个适配器的一致性；M3 Bridge 路径（空批白发一次 Bridge 往返）。
- **建议方向**：统一为空输入短路返回 `[]`；可在契约 §2 补一句注释。
- **状态**：待排期（未获批示，维持原状态）。

### B6 向量 top-k 含 identity 向量占槽

- **描述**：`injector.select` 对全索引 `search`，identity 命中会占用 `vectorTopK` 槽位、随后才被过滤（identity 恒注入不参与打分），导致 fact/episode 的向量候选可能少于 vectorTopK。契约 §8 未明确 identity 是否参与向量检索。
- **来源**：test-acceptance 子 agent 报告（问题 3）。
- **作用范围**：`injector.ts` 检索质量（identity 条数多时挤占语义召回）；契约 §8 语义澄清（注释级）。
- **建议方向**：search 传 `filter.ids` 限定 fact/episode（或索引侧排除 identity），并在 §8 注明「identity 不参与向量检索」。
- **状态**：待排期（M3 真实向量接入前宜定，影响召回质量）。

### B7 「仅凭三事件复现取舍」payload 字段不足

- **描述**：契约 §4 要求注入取舍可仅凭 `memory.candidates / scored / selected` 三事件复现（M3 验收），但 payload 不含 `updatedAt` 与 content 长度：tie-break（updatedAt 降序）与 `maxChars` 截断无法严格只靠事件复算。现测试（injector.test.ts / m1.test.ts）用存储侧元数据补全。
- **来源**：test-acceptance 子 agent 报告（问题 4）；契约 §4/§8 的既有张力。
- **作用范围**：契约 §4 事件 payload 形状（**补字段 = MINOR + 事件词表版本动作**）；M3 验收口径；app 内调试页（只订阅事件流，禁反读内核——若坚持「仅凭事件」则调试页也需要这些字段）。
- **建议方向**：M3 前二选一：① `memory.scored`（或 candidates）payload 补 `updatedAt` / `contentChars`；② 契约措辞改为「事件 + 存储元数据可复现」。倾向 ①（调试页自洽）。
- **状态**：待拍板（涉及契约动作，优先级中）。

---

## D 组：需实测项（2026-12-02 灰子授权「随时可以测试」；oauth-live-tests 子 agent 实测进行中，结果将落 docs/references/oauth-live-tests.md；凭据 / 登录红线不变）

### O2a 回调是否允许 http://localhost（非 127.0.0.1）

- **描述**：官方文档回环示例只用 `127.0.0.1`，未写 `localhost` 是否允许（二者在 Android 上解析行为可能不同）。
- **来源**：tokendance-oauth.md §2.3【未提及】、§6.2 O2。
- **作用范围**：M4 `LoopbackServer` 回调 URL 构造。保守实现已定：用 `127.0.0.1`。
- **建议方向**：实测确认后可放宽；不实测也不阻塞（保守值可用）。
- **状态**：✅ 实测已授权（2026-12-02）；实测进行中，结果将落 docs/references/oauth-live-tests.md。保守值 127.0.0.1 仍可用，不阻塞。

### O2b 自定义 scheme 回调（如 openpa://oauth）是否支持

- **描述**：文档按「线上 HTTPS / 本地 HTTP 回环」二分表述，自定义 scheme 无文档支持。若实际支持，M4 可免起本地 HTTP 服务（省 LoopbackServer 与明文放行配置）。
- **来源**：tokendance-oauth.md §2.3【未提及】、§6.2 O2。
- **作用范围**：M4 方案选型（回环服务 vs scheme 深链）；保守实现已定：不采用自定义 scheme。
- **建议方向**：M4 开工前实测一次；支持则收窄 M4 工作量。
- **状态**：✅ 实测已授权（2026-12-02）；实测进行中。若支持自定义 scheme 可免起回环服务、收窄 M4。

### O7 headless 授权码的字符形态与长度

- **描述**：授权码显示在授权结果页供手抄，但字符形态（纯数字？大小写？分组连字符？）文档未写，影响粘贴输入框设计（是否自动去空格/连字符）。
- **来源**：tokendance-oauth.md §2.3【未提及】、§6.2 O7。
- **作用范围**：M3-B 粘贴 UI。保守实现已定：任意字符串 + 去首尾空白。
- **建议方向**：headless 档开工时实测一次（需真实授权流程）；确认后优化输入框。
- **状态**：✅ 实测已授权（2026-12-02）；需真实授权（登录），子 agent 不代替登录——无法实测部分将产出需灰子配合的操作步骤。

### O11 Android 9+ 对 127.0.0.1 明文 HTTP 的默认策略

- **描述**：Android 9+ 默认禁明文 HTTP；`127.0.0.1` 是否豁免未见权威依据（调研标【推断】）。决定 `network_security_config` 是否需为回环地址显式放行。
- **来源**：tokendance-oauth.md §6.1 第 12 条、§6.2 O11。
- **作用范围**：M4 `LoopbackServer` 落地与壳网络安全配置。
- **建议方向**：M4 开工先做 10 行 spike 验证，再定配置写法（调研已给此建议）。
- **状态**：✅ 实测已授权（2026-12-02）；先以权威来源核实（developer.android.com 等），M4 开工再做 spike 验证（apps/android 尚无 Gradle 工程，spike 方案文字先落报告）。

---

## E 组：实施期决策 / 待指示

### E1 D-D 预填 expiration/limit 的具体数值

- **描述**：D-D 已拍板「Kotlin 拼 authUrl 时预填最小权限默认值」，但**具体数值留待 M3 实施时定**：`expiration`（如 `30-days`）、`limit`（金额，0.01–999,999.99 元）、`quota_period`（total/day/week/month）。注意：用户在授权页可覆盖且应用事后无从得知（交换响应无元数据），UI 只能作说明文案、不得承诺。
- **来源**：灰子 2026-12-02 14:10 D-D 批示；契约 v0.2.1 §6 `auth.beginOAuth` 注「具体数值 M3 实施时定」；tokendance-oauth.md §5.3 R7。
- **作用范围**：Kotlin `OAuthClient` authUrl 构造（M3-B）；产品默认值与设置页文案。
- **建议方向**：`expiration=30-days`、`quota_period=total`；`limit` 金额由灰子按预期用量定（留空 = 不限额，不符合最小权限取向）。
- **状态**：✅ 已决（2026-12-02 灰子批示「limit最小值不限，最大值小于10」）：limit 金额最小值不限（平台下限 0.01 元）、预填最大值小于 10 元（如 9.99，实施可在 <10 内微调）；expiration=30-days、quota_period=total 按建议方向（灰子未另行批示）。落点：ADR-004 v1.3.0 D-D 数值 / 契约 v0.2.2 §6 注。

### E2 是否 push 到公开仓库

- **描述**：M1 全部成果已 commit（`c752189`，2026-12-02），**未 push**。remote 为公开仓库 https://github.com/GreyzAchilles/openPA（第一天开源是既定决策 10，简历直接放链接）。
- **来源**：灰子 2026-12-02 14:10 授权仅及 commit；协作规范「不明确要求不 commit/push」。
- **作用范围**：公开仓库可见性 / 简历链接时效。
- **建议方向**：灰子过目 M1 成果后即可 push；后续每里程碑验收后同步。
- **状态**：✅ 已决（2026-12-02 灰子批示「每一个milestone确认无误后commit+push」）：M1 `c752189` 已 push（2026-12-02 15:25，73cee27..c752189）。落点：Progress.md 决策 24；后续每里程碑验收后按此节奏 commit+push。

---

## 已决项归档（本清单不重复跟踪，落点见对应文档）

- **D1**（嵌入路径降级）→ 已修复 + ADR-002 v1.2.0 / 契约 v0.2.1 §8（2026-12-02）。
- **D2 / D-E**（错误码口径）→ 文档对齐、实现不动：ADR-004 v1.2.0 决策 10 / 契约 v0.2.1 §2（2026-12-02）。
- **D-A**（revoke=本地解绑 + /keys 深链）、**D-B**（loopback 轮询 auth.status）、**D-C**（手填 Key 原生入口）、**D-D 方向**（预填最小权限，数值见 E1）→ ADR-004 v1.2.0 / 契约 v0.2.1 §6（2026-12-02）。
- **R1/R2/R4/R7**（调研契约缺口）→ 随 D-A/D-B/D-E/D-D 定案。
- **开放问题 1–6、8、9** → 2026-12-01 22:08 定案（契约 §11）。
- 调研中「不需要决策」的核查项（O1 CORS 不需要、O3/O5/O6 保守实现、O8 随 D-D 文案、O10 随 D-A 深链、O12 存活探测不做）→ 见 tokendance-oauth.md §6.2，不再列开放。
