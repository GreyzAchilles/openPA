# openPA 待答问题清单（to_be_answered）

> 版本 v0.5.0 ｜ 2026-12-02 ｜ 作者：Alice（汇总）→ Greyz 批示（总览表）→ lead 落盘
>
> **本文档角色**：全部开放项的单一索引。每项写清**描述、来源、作用范围、建议方向**，供灰子逐项拍板。
> **维护约定**：某项拍板后，结论落进对应 ADR / 契约 / Progress.md（走版本动作），本清单该项标 ✅ 并记落点与日期，**不删除**（保留决策轨迹）；新开放项追加编号，不复用旧号。
> **红线**：D 组实测 **2026-12-02 已完成**（灰子授权「随时可以测试」；oauth-live-tests 子 agent，凭据 / 登录红线全程未破），残留确认 **H1 已闭合**（2026-12-02 浏览器实测，[oauth-live-tests-browser.md](references/oauth-live-tests-browser.md)）。开放问题 7/10 仍受 2026-12-01 22:08 批示约束（勿自行发 embedding 实测请求）；**Q7 灰子自行调研/实测**（2026-12-02 二次批示）；**F1 已决（2026-12-02）：一期暴力余弦、二期尝试 ObjectBox**。

| 版本 | 日期 | 变更 |
|------|------|------|
| v0.5.0 | 2026-12-02 | **H1 闭合**：灰子指示 tabbit 浏览器实测完成 §6 两项（[oauth-live-tests-browser.md](references/oauth-live-tests-browser.md)）——O2a localhost 接受 / O2b scheme 拒绝（确切文案）/ O7 授权码 64 位小写 hex，均【实测】，**保守值全维持**；D 组 O2a/O2b/O7 详情同步回填；残留：测试 Key 待灰子 /keys 清理。**B2 关闭**（M2 D 包修复，bridge 27 用例绿）。oauth-live-tests.md 升 v0.1.1（§6 闭合注记） |
| v0.4.0 | 2026-12-02 | 灰子第二轮总览批示落盘：**F1 一期暴力余弦、二期尝试 ObjectBox**（ADR-002 v1.2.1 注记 / Progress 决策 26）；**F4 Apache-2.0**（LICENSE 已添加）；B5–B7 自行排期；G 组 D-I1~D-I8 已决（除 D-I4 保留 M5 调试页分段、D-I3 一期可做 fact 半衰期调研外均入二期，Progress 决策 27 / 二期 backlog）。合并修复：灰子编辑器旧缓冲保存时回退了 v0.3.0 部分详情节（Q7/D 组状态、F/G/H 详情节），本版按 git diff 恢复并保留全部批示 |
| v0.3.0 | 2026-12-02 | 三线调研/实测落盘汇总：Q7 灰子自行调研/实测（ObjectBox 调研完成：不生成 embedding，三事实仍须实测）；D 组四项实测完成（保守值维持，残留确认 → H1）；新增 F 组 ObjectBox 取舍（F1 待灰子看报告 / F2 spike 已决不做 / F3 条件动作包 / F4 LICENSE）、G 组 intersoulligence 借鉴 D-I1~D-I8、H1 灰子配合清单。报告：[objectbox.md](references/objectbox.md) / [oauth-live-tests.md](references/oauth-live-tests.md) / [intersoulligence-memory-persona.md](references/intersoulligence-memory-persona.md) |
| v0.2.0 | 2026-12-02 | 灰子总览表批示落盘：R3/R5/R6 采纳建议方向（ADR-004 v1.3.0 决策 12–14 / 契约 v0.2.2）；B1–B4 开发侧自行排期；E1 数值落定（limit 最小值不限、预填 <10 元）；E2 每里程碑确认无误后 commit+push（M1 已 push）；D 组实测授权（进行中）；Q7 方向调整为 ObjectBox 调研先行。✅ 项记落点与日期，不删除 |
| v0.1.0 | 2026-12-02 | 初版：汇总 R3/R5/R6、开放问题 7/10、低风险 backlog 7 项（B1–B7）、OAuth 实测 4 项（O2a/O2b/O7/O11）、实施期决策 2 项（E1/E2），共 18 项 |

## 总览

| 组 | 编号 | 问题 | 优先级 | 阻塞什么 | 状态 |
|---|---|---|---|---|---|
| A 契约缺口 | R3 | 谁打开 authUrl | 中 | M | ✅ 已决（2026-12-02）：Kotlin Custom Tabs 内打开 → ADR-004 v1.3.0 决策 12 / 契约 v0.2.2 |
| A | R5 | beginOAuth 返回 codeChallenge 冗余 | 低 | 无（可留 M4） | ✅ 已决（2026-12-02）：保留 + 标注仅调试，M4 前再评估删除 → ADR-004 v1.3.0 决策 13 / 契约 v0.2.2 |
| A | R6 | exchange 网络错误映射与 verifier 保留 | 中 | M3-B headless | ✅ 已决（2026-12-02）：采纳建议（网络→model_unavailable retryable；403 保留 verifier 至 TTL；400 清）→ ADR-004 v1.3.0 决策 14 / 契约 v0.2.2 |
| B 挂起调研 | Q7 | embedding 实测（模型 id / 参数名 / text_type） | 高（M3 前） | M3 真实向量接入 | 灰子自行调研/实测（2026-12-02 二次批示）；ObjectBox 调研完成：不生成 embedding，三事实仍须实测（[objectbox.md](references/objectbox.md) §8） |
| B | Q10 | M3 向量收窄档位 | 中 | M3 排期预案 | 挂起，等灰子调研 |
| C 工程 backlog | B1 | embed >20 抛 RangeError 非 AdapterError | 低 | 无 | ✅ 方向已决（2026-12-02）：开发侧自行排期 → Progress.md backlog |
| C | B2 | BridgeClient 不校验畸形消息 | 低 | 无 | ✅ **已修复关闭**（2026-12-02 M2 D 包）：v=1/形状校验，畸形静默忽略不抛穿；bridge 17→27 用例绿 → [m2-b2-bridge-guard.md](references/m2-b2-bridge-guard.md) |
| C | B3 | IndexedDbStorage 缓存 rejected Promise | 低 | 无 | ✅ 方向已决（2026-12-02）：自行排期 → Progress.md backlog |
| C | B4 | FileStorage IO 异常未包装错误码 | 低 | 无 | ✅ 方向已决（2026-12-02）：自行排期 → Progress.md backlog |
| C | B5 | 空 embed 行为两实现不一致 | 低 | 无 | ✅ 方向已决（2026-12-02）：开发侧自行排期 → Progress.md backlog |
| C | B6 | identity 向量占 topK 槽 | 低 | 无（M3 前宜定） | ✅ 方向已决（2026-12-02）：自行排期（M3 真实向量接入前宜做）→ Progress.md backlog |
| C | B7 | 三事件 payload 缺复算字段 | 中 | M3 验收 / 调试页 | ✅ 方向已决（2026-12-02）：自行排期，开发侧选 ①/②（倾向 ① 补 payload 字段）并走版本动作 → Progress.md backlog |
| D 需实测 | O2a | 回调是否允许 http://localhost | 低 | M4 回环 URL | ✅ 实测完成 + **H1 浏览器实测闭合**（2026-12-02）：localhost **接受**【实测】；**维持 127.0.0.1**（理由收窄为 Android 解析歧义 + 无收益） |
| D | O2b | 自定义 scheme 回调是否支持 | 低 | M4 方案选型 | ✅ 实测完成 + **H1 浏览器实测闭合**：scheme **拒绝**【实测，文案「授权请求无效」】；**维持不采用**，M4 保留 LoopbackServer（scheme 省服务路径实测排除） |
| D | O7 | headless 授权码字符形态 | 低 | M3-B 粘贴框设计 | ✅ 实测完成 + **H1 真实授权闭合**（n=1）：**64 字符纯小写 hex**、无分组/分隔符/前缀、无复制按钮【实测】；**维持任意字符串+trim**，可加软校验提示（M3-B） |
| D | O11 | Android 9+ 对 127.0.0.1 明文 HTTP 策略 | 中 | M4 回环落地 | ✅ 实测完成（权威明文）：API 28–36 需 NSC 显式放行 / 37+ 隐式放行；**浏览器回调不受 app NSC 约束**，硬前置降级为防御性配置；设备 spike 待 M4 |
| E 实施期 | E1 | D-D 预填 expiration/limit 具体数值 | 中 | M3-B | ✅ 已决（2026-12-02）：limit 最小值不限、预填 <10 元；expiration=30-days / quota_period=total 按建议 → ADR-004 v1.3.0 / 契约 v0.2.2 |
| E | E2 | 是否 push 到公开仓库 | 低 | 简历链接可见性 | ✅ 已决（2026-12-02）：每里程碑确认无误后 commit+push；M1 c752189 已 push → Progress.md 决策 24 |
| F ObjectBox | F1 | ObjectBox 是否进 M3 主线（报告 O1） | 高（M3 前） | M3 向量方案 / 契约 v0.3.0 | ✅ 已决（2026-12-02 灰子：**一期采用暴力余弦，二期尝试 ObjectBox**）→ ADR-002 v1.2.1 注记 / Progress 决策 26（决策 19 同步）；契约零动作 |
| F | F2 | 是否做 2–4h 独立 spike（报告 O8） | 低 | 无 | ✅ 已决（2026-12-02 灰子：**不做**） |
| F | F3 | 若引入的连带动作包（报告 O2–O7/O9） | 中 | 仅 F1=引入时激活 | 二期参考（F1 已决：一期不激活；二期引入 ObjectBox 时按本包执行：版本 5.4.2 / Kotlin+Bridge / 契约 v0.3.0+ADR / 测试门例外 / 近似召回差异 / 不迁 Storage） |
| F | F4 | openPA LICENSE 选型 + 第三方 NOTICE（报告 O10 牵出） | 中 | 开源叙事 / 简历链接 | ✅ 已决（2026-12-02 灰子：**Apache-2.0**）→ LICENSE 已添加（仓库根，Copyright 2026 GreyzAchilles）；NOTICE 留二期引入 ObjectBox 时 |
| G 借鉴采纳 | D-I1 | 注入置信度三档标注（M3-a） | 高 | M3 / 契约 §8 MINOR | ✅ 已决（2026-12-02）：二期 → Progress 决策 27 / 二期 backlog |
| G | D-I2 | 物理遗忘是否进一期（M3-d） | 中 | M3/二期 / 契约 §1 形状 | ✅ 已决（2026-12-02）：二期 → Progress 决策 27 / 二期 backlog |
| G | D-I3 | 稳定性维度引入方式（M3-c） | 中 | 打分公式 MAJOR / halfLifeHours 零动作 | ✅ 已决（2026-12-02）：二期；**一期可做 fact 半衰期调研**（零契约动作）→ Progress 决策 27 |
| G | D-I4 | PersonaConfig 结构化演进（M5-d） | 低 | 契约 §7 MAJOR | ✅ 已决（2026-12-02）：**M5 保留调试页分段展示**（M5-c，无契约变化）；结构化二期 → Progress 决策 27 |
| G | D-I5 | 语态分离写入约定（M3-b） | 中 | 契约 §8 注记 / 渲染 | ✅ 已决（2026-12-02）：二期 → Progress 决策 27 / 二期 backlog |
| G | D-I6 | 身份保护纪律显式化（M5-b） | 中 | ADR-003 / tools.ts PATCH | ✅ 已决（2026-12-02）：二期 → Progress 决策 27 / 二期 backlog |
| G | D-I7 | 会话总结进 M3/M4 否（M3-e） | 低 | 契约 MINOR / 二期 | ✅ 已决（2026-12-02）：二期 → Progress 决策 27 / 二期 backlog |
| G | D-I8 | 人格演化入二期 roadmap（P2-b） | 低 | 二期 ADR-003 | ✅ 已决（2026-12-02）：二期 roadmap → Progress 决策 27 / 二期 backlog |
| H 灰子配合 | H1 | OAuth 残留确认（O2a/O2b 浏览器渲染 + O7 真实授权记录格式） | 低 | M3-B/M4 最终确认 | ✅ **已闭合**（2026-12-02 灰子指示 tabbit 浏览器实测）：两项实验完成，保守值全维持 → [oauth-live-tests-browser.md](references/oauth-live-tests-browser.md)；残留只有测试 Key 清理（灰子 /keys 自查） |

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
- **状态**：ObjectBox 调研已完成（[objectbox.md](references/objectbox.md) v0.1.0）：**ObjectBox 不生成 embedding，三事实仍全部需要实测**（§8）；主线取舍另立 F1（✅ 已决：一期暴力余弦、二期 ObjectBox）。**灰子 2026-12-02 二次批示：Q7 由灰子自行调研/实测**（维持原批示）；M3 真实接入前必须有结论。仍勿自行发实测请求。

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
- **状态**：✅ **已修复关闭**（2026-12-02 M2 D 包 m2-b2-bridge-guard）：handleMessage 校验 v=1 / kind / res 形状（ok:false 必有字符串 code/message）/ evt event 字符串，畸形静默忽略不抛穿、不清在途 pending；bridge 用例 17→27 全绿。落点：[m2-b2-bridge-guard.md](references/m2-b2-bridge-guard.md) / Progress.md M2 记录。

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
- **状态**：✅ 方向已决（2026-12-02 灰子批示「自行排期」）：开发侧自主排期（统一空输入短路返回 `[]`）；工作项在 Progress.md backlog 跟踪。

### B6 向量 top-k 含 identity 向量占槽

- **描述**：`injector.select` 对全索引 `search`，identity 命中会占用 `vectorTopK` 槽位、随后才被过滤（identity 恒注入不参与打分），导致 fact/episode 的向量候选可能少于 vectorTopK。契约 §8 未明确 identity 是否参与向量检索。
- **来源**：test-acceptance 子 agent 报告（问题 3）。
- **作用范围**：`injector.ts` 检索质量（identity 条数多时挤占语义召回）；契约 §8 语义澄清（注释级）。
- **建议方向**：search 传 `filter.ids` 限定 fact/episode（或索引侧排除 identity），并在 §8 注明「identity 不参与向量检索」。
- **状态**：✅ 方向已决（2026-12-02，自行排期）：开发侧自主排期，M3 真实向量接入前宜做（影响召回质量）；工作项在 Progress.md backlog 跟踪。

### B7 「仅凭三事件复现取舍」payload 字段不足

- **描述**：契约 §4 要求注入取舍可仅凭 `memory.candidates / scored / selected` 三事件复现（M3 验收），但 payload 不含 `updatedAt` 与 content 长度：tie-break（updatedAt 降序）与 `maxChars` 截断无法严格只靠事件复算。现测试（injector.test.ts / m1.test.ts）用存储侧元数据补全。
- **来源**：test-acceptance 子 agent 报告（问题 4）；契约 §4/§8 的既有张力。
- **作用范围**：契约 §4 事件 payload 形状（**补字段 = MINOR + 事件词表版本动作**）；M3 验收口径；app 内调试页（只订阅事件流，禁反读内核——若坚持「仅凭事件」则调试页也需要这些字段）。
- **建议方向**：M3 前二选一：① `memory.scored`（或 candidates）payload 补 `updatedAt` / `contentChars`；② 契约措辞改为「事件 + 存储元数据可复现」。倾向 ①（调试页自洽）。
- **状态**：✅ 方向已决（2026-12-02 灰子批示「自行排期」）：开发侧自主排期，并在 ①/② 间选型（报告倾向 ①：payload 补 `updatedAt`/`contentChars`，MINOR + 事件词表版本动作；② 措辞改「事件 + 存储元数据可复现」为 PATCH）；排期落地时走对应版本动作。工作项在 Progress.md backlog 跟踪。

---

## D 组：需实测项（2026-12-02 实测完成，报告 [oauth-live-tests.md](references/oauth-live-tests.md) v0.1.1；四项均不放宽保守值、不阻塞开工；**残留确认 H1 已闭合**：浏览器实测见 [oauth-live-tests-browser.md](references/oauth-live-tests-browser.md)，O2a/O2b/O7 推断升实测、保守值全维持）

### O2a 回调是否允许 http://localhost（非 127.0.0.1）

- **描述**：官方文档回环示例只用 `127.0.0.1`，未写 `localhost` 是否允许（二者在 Android 上解析行为可能不同）。
- **来源**：tokendance-oauth.md §2.3【未提及】、§6.2 O2。
- **作用范围**：M4 `LoopbackServer` 回调 URL 构造。保守实现已定：用 `127.0.0.1`。
- **建议方向**：实测确认后可放宽；不实测也不阻塞（保守值可用）。
- **状态**：✅ 实测完成（2026-12-02，报告 §2）：`/auth` 为纯客户端 SPA，6 变体 GET 均 200 同壳，**无服务端校验**；localhost 允许属【推断】（第三方明文规则），官方仍只明文 127.0.0.1。**不放宽，维持 127.0.0.1**（另有 Android localhost→::1 解析风险）。**H1 浏览器实测闭合（2026-12-02）**：localhost 渲染进入确认页、返回地址原样显示【实测】，推断升实测；维持 127.0.0.1 的理由收窄为 ① Android localhost→::1 解析歧义 ② 对 openPA 无收益（「证据等级不足」已消除）。

### O2b 自定义 scheme 回调（如 openpa://oauth）是否支持

- **描述**：文档按「线上 HTTPS / 本地 HTTP 回环」二分表述，自定义 scheme 无文档支持。若实际支持，M4 可免起本地 HTTP 服务（省 LoopbackServer 与明文放行配置）。
- **来源**：tokendance-oauth.md §2.3【未提及】、§6.2 O2。
- **作用范围**：M4 方案选型（回环服务 vs scheme 深链）；保守实现已定：不采用自定义 scheme。
- **建议方向**：M4 开工前实测一次；支持则收窄 M4 工作量。
- **状态**：✅ 实测完成（2026-12-02，报告 §3）：GET 层无差异；官方文档二分表述无自定义 scheme，第三方允许集合不含 → **推断被拒，维持不采用**。M4 不能用 scheme 深链省 LoopbackServer。**H1 浏览器实测闭合（2026-12-02）**：scheme 变体加载即渲染错误页【实测】，确切文案「授权请求无效 / 请返回发起请求的应用，重新开始授权。」（与非回环 HTTP 对照逐字一致）；校验在前端 JS 的推断就此闭合，scheme 省服务路径实测排除。

### O7 headless 授权码的字符形态与长度

- **描述**：授权码显示在授权结果页供手抄，但字符形态（纯数字？大小写？分组连字符？）文档未写，影响粘贴输入框设计（是否自动去空格/连字符）。
- **来源**：tokendance-oauth.md §2.3【未提及】、§6.2 O7。
- **作用范围**：M3-B 粘贴 UI。保守实现已定：任意字符串 + 去首尾空白。
- **建议方向**：headless 档开工时实测一次（需真实授权流程）；确认后优化输入框。
- **状态**：✅ 实测完成（2026-12-02，报告 §4）：官方文档/公开检索/前端资源检查均无授权码格式样例，仍属【未提及】。**维持「任意字符串 + 去首尾空白」，不自动去分隔符**。**H1 真实授权闭合（2026-12-02，n=1）**：授权码 **64 字符纯小写十六进制**、无分组/分隔符/前缀、无复制按钮、纯文本展示、10 分钟过期【实测】；表单预填（key_name/expiration/limit/quota_period）生效亦实测确认。M3-B 粘贴框维持 trim 兜底，可加 `/^[0-9a-f]{64}$/` **软校验提示**（不硬拦截）+ toLowerCase 归一；**无需**去分隔符逻辑。码值未入库（页内分析、遮蔽截图）。

### O11 Android 9+ 对 127.0.0.1 明文 HTTP 的默认策略

- **描述**：Android 9+ 默认禁明文 HTTP；`127.0.0.1` 是否豁免未见权威依据（调研标【推断】）。决定 `network_security_config` 是否需为回环地址显式放行。
- **来源**：tokendance-oauth.md §6.1 第 12 条、§6.2 O11。
- **作用范围**：M4 `LoopbackServer` 落地与壳网络安全配置。
- **建议方向**：M4 开工先做 10 行 spike 验证，再定配置写法（调研已给此建议）。
- **状态**：✅ 实测完成（2026-12-02，报告 §5，权威【明文】）：API 28–36 默认禁明文（含回环），app 自身出站需 NSC 显式放行；API 37+ 隐式 localhost 放行。**关键架构事实：M4 回调由外部浏览器/Custom Tabs 承载，回环属 W3C potentially trustworthy，不受 app NSC 约束** → 「回环明文放行」由 M4 硬前置降级为条件性/防御性配置。设备级实证待 M4 spike（方案见报告 §5.3）。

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

## F 组：ObjectBox 取舍（2026-12-02 调研落盘 [objectbox.md](references/objectbox.md) v0.1.0）

### F1 ObjectBox 是否进 M3 主线（报告 O1）

- **描述**：调研结论——ObjectBox **无 JS/TS 运行时**（官方语言清单不含 JS，npm 只有代码生成器），唯一路线 Kotlin 侧实现 + Bridge `vector.*`；增量 **10–18h ≈ M3 全预算**（12-09–12-13 约 12–15h）；**不解决真正瓶颈**（injector.select 每轮全量载入记忆，1 万条 ≈ 40MB 结构化克隆，换索引只省 CPU 不省搬运）；契约测试门须加例外（精确余弦/空 topK/维度校验/filter.ids 四断言无法原样跑原生实现）；近似召回致 CLI/真机候选集差异。调研建议**不进主线**，维持纯 TS 暴力余弦；「换索引不改内核」故事现有接口已能讲。
- **来源**：objectbox.md §1/§4/§5/§7（19 公开来源 + 本地源码/契约核对，零实测声明诚实）。
- **作用范围**：M3 向量方案；若引入 → 契约 MINOR v0.3.0（§6 vector.*、§1.5/§8 改写）+ ADR-001 v1.2.0 / ADR-002 v1.3.0 + Progress 决策 19 同步。
- **建议方向**：不进 M3 主线（调研 A 方案）。
- **状态**：✅ 已决（2026-12-02 灰子批示「一期采用暴力余弦，二期尝试objectBox」）：**一期维持纯 TS 暴力余弦**（契约与 187 用例零动作）；**二期尝试 ObjectBox**（届时按 F3 动作包评估，Kotlin+Bridge 路线）。落点：ADR-002 v1.2.1 注记 / Progress 决策 26（决策 19 同步）。

### F2 独立 spike（报告 O8）

- **描述**：2–4h JVM/Android 独立建库、灌 1k/10k 条 1024 维向量，量延迟/体积/内存，对照 TS 暴力余弦，产出面试材料；不碰产品代码，失败不影响交付。
- **来源**：objectbox.md §7.2 B 方案。
- **作用范围**：无（风险隔离）。
- **状态**：✅ 已决（2026-12-02 灰子批示：**不做**）。

### F3 若引入的连带动作包（报告 O2–O7/O9）

- **描述**：仅引入 ObjectBox 时激活——版本选 **5.4.2**（非 6.0-rc，后者要 compileSdk 36）；位置 **Kotlin+Bridge**（唯一可行）；接受契约 v0.3.0 + ADR-001/002 修订；接受**原生实现不进 TS 契约门**（ADR-001 决策 6 例外条款）；接受近似召回跨平台差异；**StorageAdapter 不迁 ObjectBox**（queryMemory 过桥量级不可行）；向量验收顺延预案，不砍两个招牌。
- **来源**：objectbox.md §4.2/§4.3/§9。
- **作用范围**：契约/ADR/测试/排期。
- **状态**：二期参考（F1 已决：一期不激活；二期启动 ObjectBox 评估时按本包执行，版本与限制届时复核）。

### F4 openPA LICENSE 选型 + 第三方 NOTICE（报告 O10 牵出）

- **描述**：调研核实 openPA 公开仓库**尚无 LICENSE 文件**（决策 10「第一天开源、简历放链接」已定，许可证未选）。若引入 ObjectBox 需 NOTICE 说明（核心 native 库闭源免费 + 绑定 Apache-2.0 + Generator AGPL）；即便不引入，开源仓库也应有 LICENSE。
- **来源**：objectbox.md §3.7（本地事实）。
- **作用范围**：仓库根 LICENSE / NOTICE / README；开源叙事。
- **状态**：✅ 已决（2026-12-02 灰子批示「Apache2.0」）：**LICENSE 已添加**（仓库根，Apache-2.0 官方全文，附录版权行 Copyright 2026 GreyzAchilles）；一期无第三方运行时组件，**NOTICE 留二期引入 ObjectBox 时**。落点：LICENSE / Progress 决策 26。

## G 组：intersoulligence 记忆&人格借鉴（2026-12-02 调研落盘 [intersoulligence-memory-persona.md](references/intersoulligence-memory-persona.md) v0.1.0）

> 每项完整描述/来源/作用范围/建议方向见报告 §5（D-I1~D-I8）。原则：只借「补 openPA 短板」设计，**不推翻冻结招牌**（三项打分/双预算/单字符串 systemPrompt/仅 memory.write）；openPA 已领先处（零依赖校验器/显式 EngineBinding+对照实验/三事件可复现/纯 TS 内核/嵌入队列+D1 降级）不反向采纳。
> **2026-12-02 灰子批示：除 D-I4（M5 保留调试页分段）与 D-I3（一期可做 fact 半衰期调研）外，全部入二期**。落点：Progress 决策 27 / 二期 backlog（任务 10）。

| # | 待决项 | 作用范围 | 灰子结论（2026-12-02） | 状态 |
|---|---|---|---|---|
| D-I1 | 注入置信度三档标注（cite/cautious/associate-only，M3-a） | 契约 §8 + ADR-002（MINOR；仅改渲染可降 PATCH） | 二期 | ✅ 已决 |
| D-I2 | 物理遗忘是否进一期（M3-d） | ADR-002 新决策 + 契约 §1 形状（MINOR/MAJOR） | 二期 | ✅ 已决 |
| D-I3 | 稳定性维度引入方式（M3-c） | 冻结打分公式（MAJOR）或 halfLifeHours（零动作） | 二期；**一期可做 fact 半衰期调研**（零契约动作） | ✅ 已决 |
| D-I4 | PersonaConfig 结构化演进（M5-d） | 契约 §7 schemaVersion（MAJOR） | **M5 保留调试页分段展示**（M5-c，无契约变化）；结构化二期 | ✅ 已决 |
| D-I5 | 语态分离写入约定（M3-b） | 契约 §8 注记（PATCH）+ 渲染增强（零动作） | 二期 | ✅ 已决 |
| D-I6 | 身份保护纪律显式化（M5-b） | ADR-003 澄清 + tools.ts identity 守卫（PATCH） | 二期 | ✅ 已决 |
| D-I7 | 会话总结进 M3/M4 否（M3-e） | 契约 MINOR；与「一期仅 memory.write」有张力 | 二期 | ✅ 已决 |
| D-I8 | 人格演化入二期 roadmap（P2-b） | 二期 ADR-003 | 二期 roadmap | ✅ 已决 |

## H 组：需灰子配合（实测残留确认）

### H1 OAuth 残留确认清单

- **描述**：D 组实测在无凭据红线内完成，三项残留确认需灰子本人执行：① O2a/O2b **浏览器渲染确认**（多数无需登录，观察授权页对 localhost / 自定义 scheme 的即时校验文案）；② O7 **真实授权一次**记录授权码**格式特征**（最小权限预填 expiration=1-hour、limit=0.01；只记长度/字符集/分组，**不把码值给任何 agent 或写入仓库**）。
- **来源**：[oauth-live-tests.md](references/oauth-live-tests.md) §6.1/§6.2（含逐步操作与 URL 模板）。
- **作用范围**：M3-B 粘贴框体验优化、M4 回调 URL 最终确认；均不阻塞开工（保守值可用）。
- **建议方向**：灰子方便时按报告步骤执行，回填格式特征/文案后 lead 落文档。
- **状态**：✅ **已闭合**（2026-12-02，灰子指示「使用 tabbit 对 oauth-live-tests.md 第六部分的两个问题进行实验」；实验窗口 16:15–16:26，报告 [oauth-live-tests-browser.md](references/oauth-live-tests-browser.md) v0.1.0）。结果：§6.1 四变体渲染实测（O2a localhost 接受 / O2b scheme 拒绝 + 确切文案 / 非回环 HTTP 对照拒绝）；§6.2 一次真实授权（最小权限 key_name=openPA-format-test、1-hour、总限额 0.01 元），O7 格式 64 位小写 hex【实测 n=1】。**保守值全维持**；凭据红线未破（码值页内分析、遮蔽截图、未入任何 agent 上下文/文件；verifier 用后即弃；未调交换端点）。落点：D 组 O2a/O2b/O7 详情回填 / oauth-live-tests.md v0.1.1 §6 闭合注记 / Progress.md 决策 28。**残留（低风险）**：① 测试 Key 是否「授权即建」未证实，灰子到 <https://tokendance.space/keys> 自查，如有 `openPA-format-test` 手动删除；② `[::1]`/HTTPS 变体未单测；③ 格式样本 n=1（软校验不硬拦截即为此留余地）。

## 已决项归档（本清单不重复跟踪，落点见对应文档）

- **D1**（嵌入路径降级）→ 已修复 + ADR-002 v1.2.0 / 契约 v0.2.1 §8（2026-12-02）。
- **D2 / D-E**（错误码口径）→ 文档对齐、实现不动：ADR-004 v1.2.0 决策 10 / 契约 v0.2.1 §2（2026-12-02）。
- **D-A**（revoke=本地解绑 + /keys 深链）、**D-B**（loopback 轮询 auth.status）、**D-C**（手填 Key 原生入口）、**D-D 方向**（预填最小权限，数值见 E1）→ ADR-004 v1.2.0 / 契约 v0.2.1 §6（2026-12-02）。
- **R1/R2/R4/R7**（调研契约缺口）→ 随 D-A/D-B/D-E/D-D 定案。
- **开放问题 1–6、8、9** → 2026-12-01 22:08 定案（契约 §11）。
- 调研中「不需要决策」的核查项（O1 CORS 不需要、O3/O5/O6 保守实现、O8 随 D-D 文案、O10 随 D-A 深链、O12 存活探测不做）→ 见 tokendance-oauth.md §6.2，不再列开放。
