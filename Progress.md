# openPA Progress

> 版本 v0.12.0 ｜ 最后更新 2026-12-02 17:47
>
> **本文档角色**：开发 agent 的接手文档。每个新 session 先读本文件了解当前进度，并从「当前开发任务」一节获取任务。[plan.md](plan.md) 是灰子观察进度与调整方向的入口，方向性变更以 plan.md 为准；本文件负责把它翻译成可执行任务并记录执行状态。开发 agent 完成工作后必须回写本文件（进度日志 + 待办 + 当前任务）。

| 版本 | 日期 | 作者 | 变更内容 |
|------|------|------|---------|
| v0.12.0 | 2026-12-02 | Greyz & Alice | **M2 验收达成（真机）**：Xiaomi 13 Ultra / Android 16（API 36）四项全过——第一屏渲染 / echo 对话 / Bridge 自检真实描述符 / 杀进程重启无崩溃（证据 .openpa/m2-acceptance/01–05.png，gitignore 内）。gradle 门 14/14 + APK 1.23MB；TS 五门 205/205。**lead 修真机 bug 一处**：createWindowBridgeClient 脱绑调用原生 postMessage（non-injected object），改 post.call(bridge, json) + 3 回归用例（Node 替身测不出，真机验收价值实证）。A 包工具链就位（JDK 17.0.21.1 / SDK 36 / Gradle 8.11.1，C:\Android）。**灰子 17:47 确认，commit+push 已执行（`5c57dea`），M2 关闭** |
| v0.11.0 | 2026-12-02 | Greyz & Alice | **M2 已启动**（灰子指示 lead 出 PRD 派 v4.1-flash-1017 子 agent）：[M2-prd.md](docs/drafts/M2-prd.md) v0.1.1，四包并行（A 环境 / B Kotlin 壳 / C WebView 第一屏 / D B2 修复）；**B/C/D 代码完成**（B2 关闭：bridge 27 用例；C：echo 分支 + 第一屏 + 5 用例，全套 202 绿；B：Gradle 工程 + 14 JVM 单测，构建待环境），A 工具链安装中；lead 抽查发现并责成修复 copyWebviewBundle 路径 bug（PRD 措辞根因）。**H1 闭合**：灰子指示 tabbit 浏览器实测（[oauth-live-tests-browser.md](docs/references/oauth-live-tests-browser.md)）——O2a 接受 / O2b 拒绝 + 确切文案 / O7 64 位小写 hex，保守值全维持（决策 28）；oauth-live-tests v0.1.1 / to_be_answered v0.5.0。本轮文档未 commit（随 M2 里程碑按 E2 走） |
| v0.10.0 | 2026-12-02 | Greyz & Alice | 灰子第二轮总览批示落盘：**F1 一期暴力余弦、二期尝试 ObjectBox**（ADR-002 **v1.2.1** 注记、决策 19 同步，契约零动作）；**F4 Apache-2.0，LICENSE 已添加**；G 组 D-I1~D-I8 均入二期（D-I4 M5 保留调试页分段、D-I3 一期可做 fact 半衰期调研）；B5–B7 自行排期。to_be_answered **v0.4.0**（合并修复灰子编辑器旧缓冲回退的详情节，批示全保留）；新增任务 10 二期 backlog。commit+push（E2 节奏） |
| v0.9.0 | 2026-12-02 | Greyz & Alice | 三线调研/实测完成落盘（objectbox.md 403 行 / oauth-live-tests.md 287 行 / intersoulligence-memory-persona.md 329 行，均 v4.1-flash-1017，lead 审阅合格）。灰子批示：**spike 不做**、**Q7 灰子自行调研/实测**、**ObjectBox 主线待灰子看报告后给意见**（调研建议不进 M3）。OAuth D 组四项实测完成：保守值维持（O11 权威结论：浏览器回调不受 app NSC 约束，M4 硬前置降级为防御性配置）。to_be_answered **v0.3.0**（新增 F ObjectBox 取舍 / G 借鉴 D-I1~8 / H1 配合清单）；本文件回写。commit+push（E2 节奏） |
| v0.8.0 | 2026-12-02 | Greyz & Alice | 灰子开放项清单批示落盘：R3/R5/R6 采纳建议（ADR-004 **v1.3.0** 决策 12–14 / 契约 **v0.2.2**，形状零变化）、E1 数值落定（limit 最小值不限、预填 <10 元）、E2 每里程碑确认无误后 commit+push（**M1 c752189 已 push**）、D 组实测授权（随时可以测试）、B1–B4 自行排期、Q7 方向调整为 ObjectBox 调研先行。三 v4.1-flash-1017 子 agent 派出（ObjectBox 可用性 / OAuth D 组实测 / intersoulligence 记忆&人格设计）；文档更新与 push 由 lead 执行 |
| v0.7.1 | 2026-12-02 | Greyz & Alice | 灰子指示：开放项汇总为 [docs/to_be_answered.md](docs/to_be_answered.md)（v0.1.0，18 项，每项含描述/来源/作用范围/建议方向；拍板后标 ✅ 记落点不删除）。本文件待办区挂指针 |
| v0.7.0 | 2026-12-02 | Greyz & Alice | 灰子批示：D-A~D-E 采用调研建议、D1 选 injector 降级方案、不实测、改动交子 agent、完成后 commit。两子 agent 执行：D1 修复（injector/queue 降级不抛穿，it.fails 转正 + 新增 11 用例，**13 文件 187 用例全绿**）；OAuth 决策落文档（契约 **v0.2.1** 形状零变化、ADR-002/004 升 **v1.2.0**、auth.ts 仅注释）。D2 经 D-E 文档对齐收敛。验证门五步复跑全绿；**灰子授权 commit 已执行（不 push）** |
| v0.6.1 | 2026-12-02 | Greyz & Alice | 灰子指示调研 TokenDance OAuth 文档：oauth-research 子 agent 产出 [docs/references/tokendance-oauth.md](docs/references/tokendance-oauth.md)（v0.1.0，7 来源页，证据分级）。15 条假设核对：2 条更正（S256 仅 headless 强制；auth.revoke 无远程吊销只能本地解绑），其余证实。契约缺口 R1–R7 与新待决 D-A–D-E 记录在案，均待灰子拍板，未动冻结契约 |
| v0.6.0 | 2026-12-02 | Greyz & Alice | M1 收尾完成：依赖装通（npmmirror 一次过）+ 补写 7 个测试文件（合计 12 文件 176 用例全绿，含 1 个 it.fails 已知缺陷记录）；lead 修源码 5 处（loop.ts 导入 / injector 延迟构建 / 检查点先于 afterTool / CLI 管道生命周期×2）；验证门 typecheck→test→build→bundle→CLI 冒烟全绿。**M1 验收达成，待灰子过目与提交决定**；新增待决 D1（embed 路径可恢复错误抛穿 loop）/ D2（ADR-004 与契约 §2 错误码口径差）与低风险 backlog |
| v0.5.0 | 2026-12-01 | Greyz & Alice | 灰子批示：开放问题 7/10（embedding 实测 / 向量档位）挂起待其调研，其余按文档定案开写。M1 契约冻结 v0.2.0、四份 ADR accepted；monorepo 脚手架 + core/adapters/cli 全部源码落盘；测试写了 5 个文件（helpers + text/persona/echo/injector）；**依赖未装完（npmjs 网络故障，已中止，改 npmmirror 待跑）、tsc/vitest 未运行**——源码尚未经编译与测试验证 |
| v0.4.0 | 2026-12-01 | Greyz & Alice | 参照 RikkaHub 架构取舍定案（决策 16–20）；ADR-004 新增、ADR-001/002 升 v1.1.0；M1 契约升 v0.2.0-draft（六接口 + net.*/auth.* + 向量 + 凭据边界）；讨论纪要归档 docs/references/ |
| v0.3.0 | 2026-12-01 | Greyz & Alice | 里程碑重排定稿（记忆先行，按 12-25 截点倒推）；确认投递截点与每日 ~3h 投入节奏；M1 启动：接口契约草案 + 三份 ADR（proposed）产出待评审 |
| v0.2.0 | 2026-12-01 | Greyz & Alice | 定位改为安卓 agent app；声明双文档角色；决策表更新，新增待决策项 |
| v0.1.0 | 2026-12-01 | Greyz & Alice | 初版：记录定位讨论结论与准备工作进度 |

## 当前阶段

**M0 已完成；M1 验收达成、已 commit 并已 push（2026-12-02，灰子授权，`c752189` 在公开仓库）：契约 v0.2.2（形状零变化）、四份 ADR accepted（002 v1.2.0 / 004 v1.3.0）；D1 嵌入降级修复完成，13 测试文件 187 用例全绿；typecheck / test / build / bundle:webview / CLI 冒烟五门全绿。开放项清单首轮批示已落盘（R3/R5/R6/E1/E2）。**三线调研/实测已完成落盘**（objectbox.md / oauth-live-tests.md / intersoulligence-memory-persona.md）：灰子已看报告并第二轮批示：**F1 一期暴力余弦、二期尝试 ObjectBox**（ADR-002 v1.2.1 注记）；**F4 LICENSE = Apache-2.0（已添加）**；G 组借鉴除 D-I4（M5 保留调试页分段）与 D-I3（一期可做 fact 半衰期调研）外均入二期；B5–B7 自行排期；Q7 灰子自行调研/实测。[to_be_answered.md](docs/to_be_answered.md) v0.5.0。**M2 已关闭（2026-12-02 17:45 真机四项全过，17:48 灰子确认 commit+push，`5c57dea` 在公开仓库）**。**H1 已闭合**（浏览器实测，保守值全维持，决策 28）。**M3 向量方案已定（暴力余弦，Q7 待灰子实测结论，12-09 前需结论）**。整体计划见 [plan.md](plan.md)。

## 当前开发任务（新 session 从这里接手）

1. ~~载体三决策~~ 已全部落定（2026-12-01）。
2. ~~重排 plan.md 里程碑（M1–M6）~~ 已定稿（2026-12-01，v0.3.0）。
3. ~~灰子评审契约 + 审定四份 ADR~~ 已完成（2026-12-01 22:08 灰子批示：开放问题 7/10 挂起待其调研，其余按文档建议定案）。契约冻结 **v0.2.0**（[docs/drafts/M1-interface-contracts.md](docs/drafts/M1-interface-contracts.md)，文件名未动以保持链接稳定）；冻结时两处小修已记入变更历史：echo 的 `embeddingModel` 标记澄清为 `'fake-embedder@1024'`；`EngineBinding.modelId?` 补全（对齐 ADR-004 决策 3）。
4. ~~M1 收尾~~ **已完成（2026-12-02，五个子 agent 并行 + lead 验证门）**：
   - [x] **装依赖**：pnpm 11.5.2（系统 PATH）+ `pnpm install --registry=https://registry.npmmirror.com` 一次通过（4.8s，57 包，零网络重试）。pnpm 11 缺省 strictDepBuilds 拦截 esbuild postinstall（ERR_PNPM_IGNORED_BUILDS），用命令行旗标 `--config.strict-dep-builds=false` 对账解决；未改任何 .npmrc / package.json。vitest 3.2.7 / tsc 5.7.2 / esbuild 0.25.0 / fake-indexeddb 6.2.8；pnpm-lock.yaml 已生成（lockfileVersion 9.0）。
   - [x] **补完测试**：新增 7 文件（子 agent 走 tokendance-v4.1-flash-1017，写域互斥）——packages/core/test/loop.test.ts（22 用例）、tests/contract/{storage(20),vectorIndex(8),clock(7),model(35),bridge(17),device(16)}.test.ts、tests/acceptance/m1.test.ts（13 用例，§10 场景 1–9 全覆盖）。初版合计 12 文件 176 用例（含 1 个 it.fails 已知缺陷记录）；**D1 修复后 it.fails 转正 + 新增 injector 5 例 / embeddingQueue 6 例，终态 13 文件 187 用例全绿（14:18 复验）**。
   - [x] **源码修复（lead，5 处，均未 commit）**：① loop.ts 补 ModelAdapter type import（TS2304 挡 typecheck）；② injector 改为 start() 校验人格后构建（修「缺 memoryPolicy 的坏 JSON 构造期 TypeError」「缺省 injection 子字段人格 run() 崩」，兑现契约 §7 默认补齐与明确拒绝）；③ 工具轮重排为 push tool 消息 → checkpoint → afterTool（对齐本文件「工具后检查点」已定案语义；loop.test.ts 对应断言同步更新）；④⑤ CLI 管道输入生命周期：输入行串行化 + close 时 drain 在途 turn 再退出 + readline 关闭后 prompt 守卫（修管道冒烟吞回复 / ERR_USE_AFTER_CLOSE）。
   - [x] **验证全绿（2026-12-02 13:38）**：typecheck ✓ → test 176/176 ✓ → build ✓ → bundle:webview ✓（dist/openpa-webview.js 36.1kb）→ CLI 冒烟 ✓（echo 管道输入：两条回复 + /events 完整事件序列 + exit 0）。**M1 验收达成**。
   - [x] 灰子过目 + 提交已决：14:20 授权 commit（`c752189`）、15:25 授权 push（E2 节奏落定，见决策 24 / 待办区）。
5. **挂起（勿自行发 embedding 实测请求）**：开放问题 7——ObjectBox 调研已完成（[objectbox.md](docs/references/objectbox.md)）：**不生成 embedding，三事实（模型 id / dimensions vs dimension / text_type）仍全部需要实测**；**灰子 2026-12-02 二次批示：Q7 由灰子自行调研/实测**。开放问题 10（M3 向量收窄档位）仍等灰子调研。实现侧已留好开关：TokenDanceModel 构造参数 `embeddingDimensionsParam`（缺省 'dimensions'）。
6. **M2 已关闭（2026-12-02 17:45 真机验收达成，17:48 commit+push `5c57dea`）**：任务合同 [docs/drafts/M2-prd.md](docs/drafts/M2-prd.md) v0.1.1。四子 agent（tokendance-v4.1-flash-1017，写域互斥）全部完成：
   - **A m2-env-setup（完成）**：JDK 17.0.21.1 → C:\Android\jdk-17、SDK → C:\Android\Sdk（platform-tools 37.0.3 / android-36 rev2 / build-tools 36.0.0）、Gradle 8.11.1 → C:\Android\gradle-8.11.1；用户级环境变量（REG_EXPAND_SZ 保持）。偏差如实记录：licenses 兼容补齐（cmdline-tools 23.0 废弃 --licenses）、archive 直落缺 package.xml（AGP 读 source.properties 不受影响）；下载缓存 C:\Android\downloads 590.8MB 待清理。报告 [m2-env-setup.md](docs/references/m2-env-setup.md)。
   - **B m2-kotlin-shell（完成，构建门绿）**：apps/android 完整 Gradle 工程（AGP 8.10.1 / Kotlin 2.1.21 / wrapper 8.11.1 / minSdk 26 / compileSdk 36）；MainActivity（WebViewAssetLoader https 本地域 + JSONObject.quote 回包 + Handler 切 UI 线程）；BridgeDispatcher 纯类（device.listCapabilities 真实描述符 / auth.status→null / 其余 native_error「M3/M4」）；**14 JVM 单测全绿 + assembleDebug APK 1.23MB**；copyWebviewBundle task（**源路径已修 `../../dist/`**，lead 抽查发现 PRD 措辞误导 bug，B 修复报告 v0.1.1）。报告 [m2-kotlin-shell.md](docs/references/m2-kotlin-shell.md)。
   - **C m2-webview-ui（完成）**：entry.ts echo 分支（engineId='echo'→EchoEngine 免 modelId；tokendance 原样；未知抛错）+ window.openpaBootstrap 最小全局暴露；第一屏三件套 assets/www/（聊天气泡 / Bridge 自检按钮 / 事件日志开关 / 三组降级提示）；新增 webviewEntry.test.ts 5 用例；bundle 41.1kb。报告 [m2-webview-ui.md](docs/references/m2-webview-ui.md)。
   - **D m2-b2-bridge-guard（完成，B2 关闭）**：handleMessage v=1/形状校验，畸形静默忽略不清在途 pending；bridge 17→27 用例。报告 [m2-b2-bridge-guard.md](docs/references/m2-b2-bridge-guard.md)。
   - **lead 验证门（17:26–17:45，全绿）**：TS 五门 typecheck / **205/205** / build / bundle 41.1kb / CLI 冒烟；gradle `:app:testDebugUnitTest` **14/14** + `:app:assembleDebug` APK 1,292,334 B（assets 内含 bundle 42072 B 与 www 三件套，copyWebviewBundle 实证）。
   - **lead 源码修复 1 处（真机验收发现，M1 先例）**：BridgeClient.createWindowBridgeClient 把原生 postMessage 摘下脱绑调用 → 真机报「Java bridge method can't be invoked on a non-injected object」；改 `post.call(bridge, json)` 保持接收者绑定 + bridge.test.ts 3 回归用例（接收者断言 / 接收者依赖型替身 / 降级口径不变），27→30。子 agent 随会话重启失联，lead 直修。
   - **真机验收四项全过（Xiaomi 13 Ultra / Android 16 / API 36，adb ec4ee173）**：① 第一屏渲染（02-after-fix.png）② echo 对话 hello→[echo] hello（03-echo-chat.png）③ Bridge 自检渲染 Kotlin 真实描述符 JSON（04-bridge-selfcheck.png）④ force-stop 冷启动回「echo 就绪」、logcat 无 FATAL（05-restart.png）。证据在 .openpa/m2-acceptance/（gitignore 内，不进仓库）。首装曾暴露脱绑 bug（01-first-screen.png 降级提示），修复后复验全过。
   - **M2 已关闭（`5c57dea` 已 push）**。下一里程碑 M3（12-09 开工，Q7 需灰子实测结论）。
7. **已决与 backlog（2026-12-02）**：
   - ~~D1【高】嵌入路径抛穿 loop~~ **已修复（灰子 14:10 选降级方案，子 agent 执行）**：injector.select 的 query embed / vector.search 失败 → 可恢复码 notice、其它 error 事件，降级纯关键词检索 similarity=0；flush 失败批次重新入队不丢项、双写失败逐项兜底；syncIndex 单项失败按 stale 重排；loop.ts 未动。it.fails 转正 + 新增 11 用例。语义记入契约 v0.2.1 §8 与 ADR-002 v1.2.0。取舍两处（lead 认可）：无凭据轮 notice 为 2 条（嵌入 + 补全各一）；memory.embedded 只报双写成功项。
   - ~~D2【中】错误码口径差~~ **已收敛（D-E，文档对齐、实现不动）**：auth_required=未绑定；auth_invalid=Recovery-Action 明示 reauthorize；model_unauthorized=无该头的裸 401/403（传输层码保留）。ADR-004 v1.2.0 决策 10 措辞修订 + 契约 v0.2.1 §2 注。
   - ~~OAuth 契约缺口仍待拍板 3 项~~ **已决（2026-12-02 灰子批示「采纳建议方向」）**：R3 authUrl 由 Kotlin Custom Tabs 打开（返回值仅调试）；R5 codeChallenge 保留 + 标注仅调试（M4 前再评估删除）；R6 超时→bridge_timeout / 网络失败→model_unavailable retryable / 403→auth_invalid + verifier 保留至 10min TTL / 400→auth_invalid + message 带 HTTP 400 归因 + verifier 清除（不新增码）。落点：ADR-004 v1.3.0 决策 12–14 / 契约 v0.2.2 §6（注释级，形状零变化）。R1/R2/R4/R7 此前已随 D-A/D-B/D-E/D-D 定案。
   - **【低】backlog 7 项**：embed 批量 >20 抛 RangeError 而非 AdapterError（§0.4 口径）；BridgeClient.handleMessage 不校验 v=1、畸形消息可抛未捕获 TypeError；IndexedDbStorage 首次 open 失败缓存 rejected Promise 永久不可用；FileStorage.queryMemory IO 异常未包装 storage_* 错误码；TokenDanceModel.embed([]) 直接返回 [] 而 BridgeModel.embed([]) 发 net.embed（行为不一致）；向量 top-k 含 identity 向量占槽后才过滤（§8 未明确 identity 是否参与向量检索）；§4「仅凭 candidates/scored/selected 三事件复现」payload 缺 updatedAt / content 长度（现测试用存储元数据补，M3 前需明确：补 payload 字段或契约接受元数据复算）。**2026-12-02 灰子批示：B1–B7 全部开发侧自行排期**（B2 建议 M2 壳联调前做；B6 宜 M3 真实向量接入前做；B7 开发侧选 ①/② 倾向 ① 补 payload 字段，排期时走版本动作）。**B2 已修复关闭（2026-12-02 M2 D 包，bridge 27 用例绿，lead 抽查合格）**；余 B1、B3–B7 待排期。
8. ~~三线调研/实测进行中~~ **已完成（2026-12-02 15:33–15:38，v4.1-flash-1017 子 agent，写域互斥，lead 审阅合格）**：
   - [objectbox.md](docs/references/objectbox.md)（403 行，19 公开来源）：ObjectBox **无 JS/TS 运行时**，唯一路线 Kotlin+Bridge `vector.*`；增量 **10–18h ≈ M3 全预算**；不解决真正瓶颈（injector 每轮全量载入）；契约测试门须加例外。**推荐不进 M3 主线**（维持纯 TS 暴力余弦）；spike 为唯一性价比动作（灰子已决不做）；**Q7 三事实仍须实测**（ObjectBox 不生成 embedding）。
   - [oauth-live-tests.md](docs/references/oauth-live-tests.md)（287 行，15 次 GET 无凭据）：O2a/O2b `/auth` 为纯客户端 SPA、GET 层无服务端校验，localhost 允许 / scheme 拒绝均属推断，**保守值维持**；O7 无格式样例，维持 trim，需灰子真实授权记录；O11 权威明文（API 28–36 需 NSC 显式放行 / 37+ 隐式放行）+ **浏览器回调不受 app NSC 约束**（M4 明文放行降级为防御性配置）。残留确认 → H1。
   - [intersoulligence-memory-persona.md](docs/references/intersoulligence-memory-persona.md)（329 行）：记忆&人格设计盘点 + 5 个可借鉴点（置信度标注 / 物理遗忘 / 稳定性 / 语态分离 / 身份保护）+ M5「同一人格」哈希断言锚点；8 项待决 D-I1~D-I8；openPA 已领先处不反向采纳。
9. ~~待灰子拍板 / 执行~~ **第二轮批示已落定（2026-12-02 16:04，to_be_answered v0.4.0）**：
   - **F1 ✅**：一期暴力余弦、二期尝试 ObjectBox → ADR-002 v1.2.1 注记 / 决策 19 同步 / 决策 26；契约零动作。F3 归档为二期参考。
   - **F4 ✅**：Apache-2.0 → **LICENSE 已添加**（仓库根，Copyright 2026 GreyzAchilles）；NOTICE 留二期引入 ObjectBox 时。
   - **G 组 ✅**：D-I1~D-I8 均入二期，两处例外——**D-I4 M5 保留调试页分段展示**（无契约变化）、**D-I3 一期可做 fact 半衰期调研**（零契约动作）→ 决策 27 / 任务 10。
   - **B5–B7 ✅**：自行排期（B7 开发侧选 ①/②，倾向 ① 补 payload 字段，排期时走版本动作）。
   - ~~H1 OAuth 残留确认~~ **已闭合（2026-12-02 灰子指示 tabbit 浏览器实测，决策 28）**：O2a/O2b/O7 推断升实测、保守值全维持；残留只有测试 Key `openPA-format-test` 待灰子 /keys 自查清理（低风险）。
   - **仍待灰子**：Q7 自行调研/实测（M3 开工 12-09 前需结论）；Q10 向量收窄档位。
10. **二期 backlog（2026-12-02 记录，非一期工作；来源：G 组批示 + F1 + 报告建议）**：
    - ObjectBox 评估与引入（F3 动作包：Kotlin+Bridge `vector.*` / 契约 MINOR / ADR-001/002 修订 / 测试门例外；版本与限制届时复核；先解决 injector 全量载入搬运瓶颈）+ 第三方 NOTICE。
    - D-I1 注入置信度三档标注；D-I2 分阶段物理遗忘；D-I3 稳定性维度；D-I4 PersonaConfig 结构化演进；D-I5 语态分离写入约定；D-I6 身份保护纪律；D-I7 会话总结 consolidation；D-I8 人格 overlay 演化。
    - 既有二期项不变：Scribe 自动抽取（规则起步 + LLM 挂点，报告 J7 参考）、自适应价值自检（P2-c 参考）。
    - 一期允许的低成本动作：fact 半衰期调研（D-I3 注记）；M5 调试页分段展示（D-I4）。

### 实现侧已定的工程细节（源码 docstring 有载，接手勿重复决策）

- 嵌入队列「空闲触发」= turn 结束 flush（内核不引定时器，确定性可测）；缓存 M1 驻内存，重启由 syncIndex 重灌/重建。
- 关键词侧 top-k 只取 relevance>0 者（语义侧由向量兜底）；freshness 用 updatedAt；identity 恒注入不占 fact/episode 预算。
- 排序 tie-break 一律：score/relevance 降序 → updatedAt 降序 → id 升序（确定性）。
- 记忆 id = `'mem_' + contentHash(layer + ':' + content)`（同层同内容 upsert 去重）。
- 模型失败内核兜底发言：auth_required / top_up_balance / api_key_quota → notice + 引导文案（不进错误通道）；auth_invalid 及其它 → error 事件 + 致歉文案；loop 均正常收尾。
- CLI 观察只经事件流（/events 开关），不反读内核；/engine 切换演示人格不变（招牌二）。

## 已确认的决策

| # | 决策点 | 结论 | 状态 |
|---|--------|------|------|
| 1 | 项目性质 | 开源项目，名字暂定 openPA，后续可能改 | 有效 |
| 2 | 第一版本定位 | **运行在安卓设备上的 agent app，获取手机必要权限后成为有人格的私人助理**（2026-12-01 15:23 变更，替代原「框架 + CLI demo」定位） | 有效 |
| 3 | 第一阶段目标 | 可运行 demo，作为简历项目经历；之后再逐步加内容 | 有效 |
| 4 | 展示重点 | 体现 harness 工程能力基础 + 对 personal agent 的思考 | 有效 |
| 5 | 闭环范围 | 多轮 loop + 上下文组装 + 工具调用 + 记忆读写与状态持久化（重启后记得上次的事） | 有效 |
| 6 | 招牌设计 | 分层记忆（身份/事实/情境，按相关度与新鲜度取舍注入）+ 人格与引擎解耦（声明式配置，换模型不换人） | 有效 |
| 7 | 技术栈核心 | TypeScript；平台无关纯 TS 内核（不依赖 Node API）+ 适配器层 | 有效（安卓定位强化此决策） |
| 8 | 开发节奏 | 先地基后上层：适配器接口 + 人格 schema → loop → 载体接入。**v0.3.0 修订**：安卓第一屏前置 M2（仅 echo 第一屏，工具链风险前置）；记忆（M3）先于设备能力（M4），灰子拍板 | 有效（2026-12-01 修订） |
| 9 | 仓库形态 | monorepo，文档全套合作开发规范；web 包取消，CLI 保留为内核调试工具（分包细节 M1 落定） | 有效（2026-12-01 更新） |
| 10 | 开源策略 | GitHub 公开仓库，从第一天开源，简历直接放链接 | 有效 |
| 11 | 推到第二阶段 | 上下文预算管理、常驻调度（接口留位：ClockAdapter、事件流） | 有效 |
| 12 | 交付形式 | 安卓 app 为主；观察窗搬进 app 做调试页，CLI 保留作内核调试工具（Node 适配器），桌面 Web 不做（2026-12-01 定案） | 有效 |
| 13 | 文档分工 | plan.md：灰子的进度观察与方向调整入口；Progress.md：开发 agent 的接手文档与任务来源 | 有效（2026-12-01 15:23 声明） |
| 14 | 里程碑排布 | M1–M6 按 12-25 倒推：M1 契约 → M2 安卓第一屏 → M3 分层记忆 → M4 真实 loop+设备能力 → M5 人格解耦+对照实验+调试页 → M6 收尾；超时收窄设备能力 / 调试页，不砍两个招牌 | 有效（2026-12-01 定稿） |
| 15 | 时间截点与投入 | 简历投递截点 2026-12-25；Greyz 核心实现每日 ~3h（周末可补至 5h），总量约 70–95h；Alice 草案 / 文档 / 脚手架并行不计入 | 有效（2026-12-01 确认） |
| 16 | 模型接入 | **TokenDance 单一出口**（OpenAI 兼容，baseUrl 可配置）；不做多供应商抽象 / 方言适配 / 多 key 轮换 / 模型目录同步；用户绑定自己的 TokenDance 账号（手填 API Key + OAuth 式授权，OAuth 产物即 API Key，无 refresh 循环）；中继方案已撤回 | 有效（2026-12-01 晚，ADR-004） |
| 17 | 凭据与网络边界 | 明文密钥只在 Kotlin 侧 EncryptedSharedPreferences；HTTP 从 Kotlin 侧 OkHttp 发出（规避 WebView CORS）；内核只持 Credential 影子；StorageAdapter / 事件流 / 日志不得出现密钥；错误按 TokenDance-Recovery-Action 分流（可恢复失败走 notice） | 有效（2026-12-01 晚，ADR-004） |
| 18 | 能力裁剪 | Phone Use 整体移除（连带无障碍 / 高危权限 / 双渠道机制）；生图生视频整体移除；文档解析用第三方（pdf.js / mammoth，DocumentAdapter）；多模态输入待定（开放问题 9） | 有效（2026-12-01 晚） |
| 19 | 记忆向量升级 | 第一阶段接向量检索：qwen3.7-text-embedding@1024（维度钉死，模型+维度绑定标记）；关键词+向量混合检索并集，三项打分；新增第六接口 VectorIndexAdapter（暴力余弦实现，不引向量库）；嵌入批量 ≤20 + 内容哈希缓存 + Float32Array 落盘；FakeEmbedder 保契约测试确定性。**2026-12-02 F1 批示：一期维持暴力余弦，二期尝试 ObjectBox**（ADR-002 v1.2.1 注记） | 有效（2026-12-01 晚，ADR-002 v1.1.0；2026-12-02 F1 注记 v1.2.1） |
| 20 | Agent loop 借鉴 | maxSteps 16–24；工具错误不抛穿 loop；网络重试指数退避（取消不重试）；单会话单任务槽；四钩子（beforeModel/afterModel/beforeTool/afterTool）；工具后检查点落库；一次运行一条助手消息。不借流式 / 收件箱插队 / 中途压缩 | 有效（2026-12-01 晚） |
| 21 | OAuth 接入（D-A~D-E） | revoke=本地解绑 + /keys 深链（平台无远程吊销）；loopback 完成通知走 TS 轮询 auth.status（不新增 evt）；手填 Key 入口原生（明文不经 WebView）；预填最小权限默认值（用户可覆盖、UI 不承诺）；错误码文档对齐（model_unauthorized 传输层码保留）。契约 v0.2.1 / ADR-004 v1.2.0，依据 tokendance-oauth.md | 有效（2026-12-02 灰子批示） |
| 22 | 嵌入失败降级（D1） | query embed / flush / syncIndex 失败不抛穿：可恢复码 notice、其它 error；select 降级纯关键词 similarity=0；失败批次重排不丢数据；loop 流程不动。ADR-002 v1.2.0 / 契约 §8 | 有效（2026-12-02 灰子批示） |
| 23 | OAuth 契约缺口落定（R3/R5/R6/E1） | authUrl 由 Kotlin Custom Tabs 打开（返回值仅调试）；codeChallenge 保留 + 仅调试标注（M4 前再评估删除）；exchange 超时→bridge_timeout / 网络失败→model_unavailable retryable / 403→auth_invalid + verifier 保留至 TTL / 400→message 带 HTTP 400 归因 + verifier 清除；预填 expiration=30-days、quota_period=total、limit 最小值不限且预填 <10 元。ADR-004 v1.3.0 决策 12–14 / 契约 v0.2.2 | 有效（2026-12-02 灰子批示） |
| 24 | 开放项节奏与授权 | Q7 先调研 ObjectBox 可用性、embedding 取舍依据结果；D 组实测授权（随时可以测试）；B1–B4 开发侧自行排期；**E2：每里程碑确认无误后 commit+push**（M1 已 push）；调研/测试交 v4.1-flash-1017 子 agent，文档更新与 push 由 lead 执行 | 有效（2026-12-02 灰子批示） |
| 25 | 调研后批示（spike / Q7 / D 组结论） | **ObjectBox 独立 spike 不做**；**Q7 由灰子自行调研/实测**（ObjectBox 不生成 embedding，三事实仍须实测）；ObjectBox 是否进 M3 主线**待灰子看报告拍板**（F1，调研建议不进）；D 组四项实测完成、**保守值均维持不放宽**（O2a 127.0.0.1 / O2b 不用 scheme / O7 任意字符串+trim / O11 NSC 防御性配置），残留确认走 H1 灰子配合清单 | 有效（2026-12-02 灰子批示 + 实测结论；F1 已由决策 26 落定） |
| 26 | ObjectBox 取舍与 LICENSE（F1/F4） | **一期采用暴力余弦（契约/测试零动作），二期尝试 ObjectBox**（Kotlin+Bridge 路线，F3 动作包为二期参考）；**LICENSE = Apache-2.0**（已添加，Copyright 2026 GreyzAchilles；NOTICE 留二期）。ADR-002 v1.2.1 注记 / 决策 19 同步 | 有效（2026-12-02 灰子批示） |
| 27 | intersoulligence 借鉴与 backlog 节奏（G 组 / B5–B7） | D-I1~D-I8 **均入二期**，两处例外：**D-I4 M5 保留调试页分段展示**（无契约变化）、**D-I3 一期可做 fact 半衰期调研**（零契约动作）；二期 backlog 见任务 10。**B5–B7 开发侧自行排期**（B7 选 ①/② 倾向 ① 补 payload 字段，排期时走版本动作） | 有效（2026-12-02 灰子批示） |
| 28 | H1 OAuth 残留确认闭合（浏览器实测） | **O2a** localhost 接受【实测】，M4 仍维持字面 127.0.0.1（理由收窄：Android localhost→::1 解析歧义 + 无收益）；**O2b** scheme 拒绝【实测，文案「授权请求无效」】，M4 必须 LoopbackServer（scheme 省服务路径实测排除）；**O7** 授权码 64 字符纯小写 hex、无分组/分隔符/前缀、无复制按钮【实测 n=1】，M3-B 维持 trim 兜底 + 可加 `/^[0-9a-f]{64}$/` 软校验提示（不硬拦截）+ toLowerCase，无需去分隔符。**保守值全维持，契约零动作**。测试 Key `openPA-format-test`（1-hour / 总限额 0.01 元）待灰子 /keys 自查删除。报告 [oauth-live-tests-browser.md](docs/references/oauth-live-tests-browser.md) | 有效（2026-12-02 灰子指示 tabbit 实测 + lead 落盘） |

### 载体决策（2026-12-01 全部落定）

- **安卓壳方案**：原生 Kotlin + WebView 承载 TS 内核（灰子拍板）。Kotlin 管权限与系统能力，JS Bridge 暴露为 DeviceCapabilityAdapter 工具，TS 内核不感知安卓 API。
- **第一批权限/能力**：日历 + 闹钟/提醒（读日程、建提醒；灰子拍板）。「私人助理」最直觉、权限风险低。第一批工具围绕「权限申请 → Bridge → 工具调用 → 人格化回应」整条链路演示。
- **观察窗与 CLI**：观察窗搬进 app 做调试页（订阅事件流）；CLI 保留作内核调试工具（Node 适配器）；桌面 Web 不做（灰子拍板）。
- **DeviceCapabilityAdapter**：进 M1 冻结清单（第五个核心接口）。Bridge 消息协议即其契约，壳与内核并行开发靠它对齐。

### 讨论中形成的关键判断

- 两个招牌是同一个论点：agent 的身份不由模型决定。换模型对照实验是这个论点最直接的验证。
- 第一阶段第一读者是面试官，取舍标准是「能不能被讲出来」。
- 观察界面必须经 ObservableEventStream 订阅事件，禁止直读内核内部结构。
- 地基阶段配 echo 引擎 + 契约测试作为可运行验收物，避免长时间无可见产出。
- 安卓定位下，「多快能在手机上看到第一屏」是壳方案选型的重要权重。

## 进度日志

### 2026-12-01（周二）

- 14:36 阅读 homerepo AGENTS.md，确认工作惯例。
- 14:38 提出新项目 openPA（开源 personal agent 框架，暂定名）。
- 14:45–14:55 结构化讨论（7 个决策点），确定范围、招牌设计、技术路线与仓库形态。
- 14:57–15:09 M0 准备工作完成：
  - [x] 本地仓库 `D:\GithubPlay\WorkSpace\openPA` 建立（git init，主分支 main）
  - [x] plan.md / Progress.md 初版
  - [x] GitHub 公开仓库建立与 remote 关联（https://github.com/GreyzAchilles/openPA，已推送）
  - [x] homerepo/repos/product.md 登记指针（提交 48b72b3，已 push）
- 15:23 灰子变更定位：第一版本为安卓 agent app（有人格的私人助理）；声明 plan/Progress 双文档角色。plan.md 升 v0.2.0，本文件同步；里程碑与交付形式待重排。
- 安卓壳方案已定：原生 Kotlin + WebView 承载 TS 内核（2026-12-01 灰子拍板）。Kotlin 管权限与系统能力，JS Bridge 暴露为 DeviceCapabilityAdapter 工具，TS 内核不感知安卓 API。
- 第一批设备能力（日历 + 闹钟/提醒）与观察窗/CLI 去留（观察窗进 app、CLI 留调试、桌面 Web 不做）相继定案，载体三决策全部落定。
- 18:06 新 session：阅读 homerepo AGENTS.md 与 coding-standards.md，经 repos/product.md 指针确认 openPA 现状（M0 完成，仓库仅 plan/Progress 两文档）。
- 18:10 灰子确认简历投递截点 **2026-12-25**，选择先重排里程碑。
- 18:12 Alice 出 M1–M6 重排草案（按截点倒推、安卓第一屏前置 M2、给出每日 / 每里程碑时间投入估算）；灰子拍板**记忆先行**（M3 分层记忆、M4 真实 loop+设备能力），确认每日 ~3h 投入可行。
- 18:17 定稿写入：plan.md 升 v0.3.0（里程碑 + 截点 + 节奏 + 收窄预案），本文件同步（决策 8/9 修订，新增决策 14/15）。
- 18:17 M1 启动：Alice 产出五接口契约 + Bridge 消息协议 + 人格 schema 草案（docs/drafts/M1-interface-contracts.md）与三份 ADR（docs/decisions/，proposed），待灰子评审。
- 19:12 灰子插入新任务：调研参考仓库 rikkahub（`D:\GithubPlay\WorkSpace\rikkahub`，上游 github.com/rikkahub/rikkahub，HEAD 6e709e0，v3.3.1，AGPL-3.0 只参考不抄代码）。三线 subagent 并行调研（聊天/agent 管线、AI SDK 与能力模块、构建运行方式）+ 关键事实抽查，产出 [docs/references/rikkahub.md](docs/references/rikkahub.md)（v0.1.0，含 openPA 视角观察一节，供 M1 契约评审对照）。按灰子指示 rikkahub 不登记入 homerepo。M1 评审任务不受影响，仍待灰子拍板。
- 19:51–21:25 灰子与 Alice 基于 rikkahub 调研做架构取舍讨论，五条方向拍板（决策 16–20）：
  - 模型接入定为 TokenDance 单一出口；中途曾选 Cloudflare Worker 中继方案，随后灰子改为用户绑自己账号（手填 Key + OAuth 双途径），中继撤回。
  - 读 TokenDance 官方文档核实：OAuth 式授权产物即 API Key（S256 PKCE，无 refresh）；支持 headless 粘贴与 HTTP 回环回调；错误处置按 TokenDance-Recovery-Action 响应头；限流 500 RPM 无需中继记账；官方要求移动端密钥进系统密钥链。
  - 凭据与网络请求下沉 Kotlin 侧（WebView CORS + 密钥安全双重理由），内核只持 Credential 影子。
  - 砍 Phone Use 与生图生视频；文档解析用第三方；agent loop 借鉴清单定案。
  - embedding 模型定为 qwen3.7-text-embedding（千问，1024 维钉死，批量 20，Float32Array 落盘）；网关模型目录未列 embedding 但协议页存在，实测待做（开放问题 7）。
  - 文档落盘：[讨论纪要](docs/references/2026-12-01-architecture-discussion.md)（决策链 + 撤回记录 + 待确认项）；ADR-004 新增；ADR-001/002 升 v1.1.0；M1 契约升 v0.2.0-draft（六接口、net.*/auth.*、三项打分、验收场景 9 个、开放问题 10 个）；plan.md 升 v0.4.0。
- 21:40 新 session：读 homerepo AGENTS.md → 经 repos/product.md 指针进 openPA，读 Progress.md 与 docs 全部非 reference 文档，向灰子汇报 M1 待评审现状与 10 个开放问题。
- 22:08 灰子批示：**embedding 与向量数据库相关内容（开放问题 7/10）留待其调研；其余按文档内容开写**。据此：开放问题 1–6、8、9 按 Alice 建议定案；契约冻结 v0.2.0（两处小修记入变更历史：echo embeddingModel 标记 'fake-embedder@1024'、EngineBinding.modelId? 补全）；ADR-001/002/003/004 全部 proposed → accepted（ADR-002 注明 7/10 挂起、接口冻结不变）。
- 22:10 会话环境插曲：pwsh 沙箱给工作区 homerepo 授权失败（文件夹所有者为 Administrators 组，当前用户无「更改权限」权）；ACL 诊断脚本核实后拒绝修复（未改动任何东西，报告在 D:\GithubPlay\acl-recovery\）。灰子将本会话切至完全权限解除阻塞；openPA 本就在会话工作区之外，此权限为本次实现所必需。
- 22:12–22:20 M1 实现落盘（**均未 commit**）：
  - 脚手架：pnpm workspaces + tsc（NodeNext，project references）+ esbuild（webview IIFE）+ vitest（alias 指向源码）；根 package.json / tsconfig 三件套 / vitest.config.ts / .gitignore / persona.example.json（契约 §7 小帕示例）/ apps/android/README.md（M2 占位）。
  - packages/core（13 文件）：六接口 + 事件词表 + Bridge 协议 + 人格 schema 类型；AdapterError；EventBus（订阅者异常隔离）；关键词/bigram/FNV-1a 哈希；cosine；FakeEmbedder（mulberry32 哈希种子造 1024 维单位向量）；EchoEngine（脚本消费 + 回落）；人格零依赖校验器；MemoryInjector（混合检索并集 + 三项打分 + 双预算 + 三事件）；EmbeddingQueue（≤20 切批 + 内容哈希缓存 + 双写 + syncIndex 重建）；memory.write 内置工具；AgentKernel（maxSteps 16–24、单任务槽、四钩子、工具后检查点、可恢复失败 notice 分流、turn 末 flush）。
  - packages/adapters（13 文件）：SystemClock；FileStorage（Float32Array base64 信封落盘）；TokenDanceModel（OpenAI 兼容映射、Recovery-Action 分流、429/网络错误退避 3 次、embed dimensions 参数可配——开放问题 7 开关）；IndexedDbStorage（structured clone 原生 Float32Array）；BridgeClient（v1 协议、id 关联、按方法超时、evt 隔离）；BridgeModel / BridgeDeviceCapability / auth.*；webview entry（bootstrapOpenPA）；FakeClock / InMemoryVectorIndex（暴力余弦）/ MockDeviceCapability（日历+闹钟缺省描述符）。
  - packages/cli：REPL（/events /engine /persona /help /quit；观察只经事件流；Mock 设备给演示数据）。
  - 测试已写 5 文件：tests/helpers.ts（TestMemoryStorage / makeItem / collectEvents / FakeBridge 手动调度替身）+ core/test/{text,persona,echo,injector}.test.ts。
- 22:15 pnpm install 因 registry.npmjs.org ECONNRESET 频发中止（job 已 kill）；**改 npmmirror 镜像重装列为下次第一步**。依赖未装 → tsc / vitest / build / bundle / CLI 冒烟均未运行，源码正确性未验证。
- 22:23 灰子叫停当日工作；修正 injector 测试 bigram 断言（relevance=1）；回写本文件 v0.5.0。

### 2026-12-02（周三）

- 13:22 新 session：读 homerepo AGENTS.md → 经 repos/product.md 指针读本文件，确认 M1 收尾任务。灰子指示：lead 提需求，派子 agent（tokendance-v4.1-flash-1017）装依赖与补写测试。
- 13:24 五个子 agent 并行派出（写域互斥）：install-deps / test-loop / test-storage-vector-clock / test-model-bridge-device / test-acceptance。红线：不发真实请求（开放问题 7/10 挂起）、不 commit、不改源码（疑似 bug 只报告由 lead 协调）。
- 13:28 依赖装通（npmmirror 一次过，零网络重试；pnpm 11 strictDepBuilds 坑用命令行旗标对账）。通知四个测试 agent 可自检。
- 13:31–13:36 R3（35 用例）/ R4（68 用例）/ R2（22 用例）/ R5（13 用例）相继回报，自检全绿。lead 核实并修源码三处：loop.ts 缺 ModelAdapter 导入；injector 用未校验人格构建（契约 §7 默认补齐与坏 JSON 明确拒绝未兑现）；检查点顺序与本文件已定案语义不符（重排为 checkpoint 先于 afterTool，loop.test.ts 断言同步）。
- 13:36–13:38 验证门：typecheck / test（176/176）/ build / bundle:webview（36.1kb）全绿；CLI 管道冒烟暴露生命周期 bug（EOF 先关 readline、process.exit 吞掉异步回复），修 cli/index.ts（输入行串行化 + drain + prompt 守卫）后冒烟全绿。**M1 验收达成，全部改动未 commit，待灰子过目**。
- 子 agent 报告的待决项 D1 / D2 与低风险 backlog 记入「当前开发任务」第 7 条；git status 核实已跟踪文件仅本文件与 plan.md 的昨晚未提交改动，各 agent 未触碰文档。
- 13:58 灰子指示：起子 agent 调研 https://tokendance.space/docs/api-key-oauth.md，看 OAuth 如何接入 openPA。oauth-research（tokendance-v4.1-flash-1017）只读公开文档 + 本地契约/源码，未发起真实授权、未调凭据接口。
- 14:01 调研落盘 [docs/references/tokendance-oauth.md](docs/references/tokendance-oauth.md)（v0.1.0，337 行，7 来源页，【明文】/【推断】/【未提及】证据分级）。要点：授权端点 /auth（callback_url 而非 redirect_uri，无 client_id/state）；交换 POST /portal/api/v1/auth/keys 产物仅 {key}；授权码 10 分钟一次性；可选预填 key_name/expiration/limit/quota_period/app_url（用户可改且应用事后不可知）；**平台无 Key 管理 API，无远程吊销**。与既有假设 15 条核对：2 条更正（S256 仅 headless 强制，回环仍应全程开的理由是明文 HTTP 防截获；auth.revoke 只能是本地解绑 + /keys 深链），其余证实。契约缺口 R1–R7（revoke 语义 / loopback 完成通知 / 谁开 authUrl / 400 vs 403 / codeChallenge 冗余字段 / exchange 网络错误映射 / 预填参数）与新待决 D-A–D-E 见「待办」；真风险 3 项（WebView 手填 Key 明文路径 / Bridge debug 日志打印 setApiKey params / 无远程吊销致「以为已解绑」）。未动冻结契约与源码，未 commit。
- 14:10 灰子批示：D-A~D-E 采用建议；D1 选 injector 降级 similarity=0 + notice（loop 流程不动）；实测先不做；改动交子 agent；完成后 commit。
- 14:12 两子 agent 并行派出（tokendance-v4.1-flash-1017，写域互斥）：fix-d1-embed-degrade（injector/queue 源码 + 测试）/ docs-oauth-decisions（契约 + ADR + auth.ts 注释）。
- 14:16 docs-oauth-decisions 完成：契约 v0.2.1（PATCH，六接口与 auth.* 形状逐项零变化）、ADR-004 v1.2.0（D-A~D-E + S256 措辞更正 + 决策 10 修订）、ADR-002 v1.2.0（D1）、auth.ts 仅 docstring；tsc + 52 契约用例绿；R3/R5/R6 未决项未写入。
- 14:18 fix-d1-embed-degrade 完成：select/flush/syncIndex 降级不抛穿（统一分流与 loop.ts model.complete catch 同口径），it.fails 转正 + injector 5 例 + embeddingQueue 6 例；loop.ts 未动。lead 复跑验证门：typecheck ✓ / **13 文件 187 用例全绿** / build ✓ / bundle 37.9kb ✓ / CLI 冒烟 ✓。
- 14:20 回写本文件 v0.7.0；**git commit 执行（灰子授权，含 M1 全部源码/测试/文档与本轮修复；未 push）**，commit `c752189`（67 文件，+10008/−23）。
- 14:25 灰子指示：开放项汇总为 [docs/to_be_answered.md](docs/to_be_answered.md)（v0.1.0，18 项，每项含描述/来源/作用范围/建议方向，已决项归档不重复跟踪）；回写本文件 v0.7.1。本轮文档改动未 commit（待灰子指示）。
- 15:15 新 session：读 homerepo AGENTS.md → 经 repos/product.md 指针进 openPA，读本文件与 docs/to_be_answered.md，发现灰子已在总览表「状态」列填入批示（R3/R5/R6 采纳建议、Q7 尝试 ObjectBox、D 组允许、E1 limit<10、E2 每里程碑 commit+push），详情节与 ADR/契约尚未同步；向灰子汇报并请示。
- 15:24 灰子指示：① 调研 ObjectBox 可用性，embedding API 取舍依据调研结果；② D 组随时可以测试；③ 先 push 一版；④ 其余批示落文档。另先行调研 intersoulligence 的记忆&人格设计（repo 指针自 homerepo）。调研/测试交 v4.1-flash-1017 子 agent，文档更新与 push 由 lead 执行。
- 15:25 **git push 执行**（灰子授权）：`c752189` 推送公开仓库（73cee27..c752189）。
- 15:26 三子 agent 并行派出（objectbox-research / oauth-live-tests / intersoulligence-research，写域互斥，各只写自己的 reference 文档；红线：不做 git、不改契约/ADR/源码、不读 secrets）。
- 15:30 lead 文档落盘：ADR-004 **v1.3.0**（新增决策 12–14：R3 Kotlin Custom Tabs / R5 codeChallenge 仅调试 / R6 exchange 错误映射与 verifier 保留；D-D 数值落定 E1）；契约 **v0.2.2**（PATCH，§6 beginOAuth/exchange 注 + §11 Q7 状态注记，形状零变化、无新错误码）；to_be_answered.md **v0.2.0**（✅ 记落点不删除）；本文件 v0.8.0 回写。文档 commit + push（按 E2 节奏，`c818fb4`）。
- 15:33 intersoulligence-research 回报：[intersoulligence-memory-persona.md](docs/references/intersoulligence-memory-persona.md)（329 行）。核心：两者互补——借记忆生命周期 / 置信度标注 / 语态分离 / 身份保护补 openPA 短板，不反向采纳（openPA 领先处：校验器 / EngineBinding / 三项打分 / 纯 TS 内核）；5 借鉴点 + M5 哈希断言锚点；8 项待决 D-I1~D-I8。lead 审阅合格（红线遵守，git 写域核实）。
- 15:36 objectbox-research 回报：[objectbox.md](docs/references/objectbox.md)（403 行，19 公开来源）。推荐 **M3 维持纯 TS 暴力余弦、ObjectBox 不进关键路径**（无 JS/TS 运行时 → 唯一 Kotlin+Bridge；增量 10–18h ≈ M3 全预算；不解决全量载入瓶颈；契约测试门须例外）；最优动作 2–4h 独立 spike；**Q7 三事实仍须实测**（不生成 embedding）。lead 审阅合格。
- 15:37 灰子批示（问答）：ObjectBox 主线「等我看一下调研报告再给你意见」；**spike 不做**；**Q7 灰子自行调研/实测**。
- 15:38 oauth-live-tests 回报：[oauth-live-tests.md](docs/references/oauth-live-tests.md)（287 行，15 次 GET 无凭据、无登录、无交换端点）。O2a/O2b：`/auth` 纯客户端 SPA、GET 层无服务端校验，localhost 允许 / scheme 拒绝均推断，**保守值维持**；O7：无格式样例，维持 trim，需灰子真实授权记录；O11 权威明文 + **浏览器回调不受 app NSC 约束**（M4 硬前置降级为防御性配置）。残留确认 §6 灰子配合清单。lead 审阅合格。
- 15:40 lead 汇总回写：to_be_answered **v0.3.0**（Q7/D 组状态更新；新增 F ObjectBox 取舍 F1–F4、G 借鉴 D-I1~D-I8、H1 配合清单）；本文件 **v0.9.0**（决策 25、任务 8 完成 + 9 新增、待办同步）。三份报告 + 两份文档 commit + push（E2 节奏，`94ee16e`）。
- 16:04 灰子改 to_be_answered 总览表（第二轮批示）：B5–B7 自行排期；**F1 一期暴力余弦、二期尝试 ObjectBox**；**F4 Apache-2.0**；G 组 D-I1~D-I8 入二期（D-I3 一期可做 fact 半衰期调研、D-I4 M5 保留调试页分段）。lead git diff 核实：编辑器旧缓冲同时回退了 v0.3.0 详情节（Q7/D 组状态回到「进行中」、F/G/H 详情节整段被删，−76 行），批示本身无丢失。
- 16:05 lead 合并修复并落盘：to_be_answered **v0.4.0**（恢复详情节 + ✅ 落点）；ADR-002 **v1.2.1**（F1 注记：一期维持暴力余弦、二期 ObjectBox 评估路线与前置瓶颈提醒）；**LICENSE 添加**（Apache-2.0 官方全文，Copyright 2026 GreyzAchilles）；本文件 **v0.10.0**（决策 26/27、决策 19 注记、任务 9 落定 + 10 二期 backlog）。commit + push（E2 节奏）。
- 16:14 新 session：读 homerepo AGENTS.md → 经 repos/product.md 指针进 openPA，读本文件与 plan.md，git 核实（工作区干净，HEAD f159ac5）。汇报现状后灰子指示：**调用 v4.1-flash-1017 子 agent，由 lead 派发 M2 开发任务与 PRD**。
- 16:20 lead 环境摸底：本机无任何安卓工具链（java/gradle/adb/winget 全缺）；C: 余 73.4GB / D: 余 20.4GB；dl.google.com / services.gradle.org / Maven Central / adoptium / raw.githubusercontent 探测全 200。读契约 §5/§6/§7、entry.ts、BridgeClient、CLI 装配，钉死集成约定（WebViewAssetLoader https 本地域 / JSONObject.quote 回包 / echo 分支 / M2 方法覆盖 / C:\Android 固定路径 / 版本矩阵）。
- 16:22 [M2-prd.md](docs/drafts/M2-prd.md) **v0.1.0** 落盘；四子 agent 并行派出（tokendance-v4.1-flash-1017，写域互斥）：m2-env-setup / m2-kotlin-shell / m2-webview-ui / m2-b2-bridge-guard。红线：不 commit/push、不改契约/ADR、不发真实模型/embedding 请求、不读 secrets、不装 Studio/模拟器。
- 16:25 D 包回报：B2 修复（handleMessage v=1/形状校验，畸形静默忽略不清在途 pending），bridge 17→**27 用例**绿、全套 202 绿。lead 抽查 diff 合格，写域核实无越界。
- 16:27 C 包回报：entry.ts echo 三路分支 + window.openpaBootstrap 最小全局暴露；第一屏三件套（聊天 / Bridge 自检 / 事件日志开关 / 三组降级）；webviewEntry.test.ts 5 用例；bundle 41.1kb + Node/DOM 双冒烟。lead 抽查合格。
- 16:28 B 包回报：Gradle 工程 + MainActivity + BridgeDispatcher + 14 JVM 单测代码就绪，**构建待环境**（A 仍在下载）。lead 抽查发现 **copyWebviewBundle 源路径 bug**（rootProject 是 apps/android，`dist/` 须写 `../../dist/`；根因为 PRD §3.2 措辞误导），责成 B 修复；PRD 升 **v0.1.1** 记变更历史。
- 16:31 B 包修复完成（路径 + README + 报告 v0.1.1，Resolve-Path 实证指向仓库根 bundle）。
- 16:33 灰子交付 **OAuth 浏览器实测报告**（tabbit，实验窗口 16:15–16:26，[oauth-live-tests-browser.md](docs/references/oauth-live-tests-browser.md)）：§6.1 四变体渲染（O2a localhost 接受 / O2b scheme 拒绝「授权请求无效」/ 非回环对照拒绝）；§6.2 一次真实授权（最小权限），O7 授权码 64 位小写 hex【实测 n=1】；凭据红线未破（码值页内分析、遮蔽截图、未入库）。
- 16:35 lead H1 闭合落盘：oauth-live-tests **v0.1.1**（§6 闭合注记）；to_be_answered **v0.5.0**（H1 ✅ + D 组 O2a/O2b/O7 回填 + B2 关闭）；本文件 **v0.11.0**（决策 28、任务 6 M2 状态、待办同步）。**本轮文档未 commit**（随 M2 里程碑按 E2 走）。提醒灰子：/keys 自查测试 Key `openPA-format-test`。
- 17:25 A 包回报：工具链全部就位（JDK 17.0.21.1 / cmdline-tools 23.0 / platform-tools 37.0.3 / build-tools 36.0.0 / android-36 rev2 / Gradle 8.11.1），四类验证实测；低带宽下自研 8 路分块续传（292–651 KB/s）+ 官方哈希校验；licenses / package.xml 两偏差如实标注。lead 审阅合格。
- 17:26 lead 验证门启动：TS 五门全绿（202/202 当时）；gradle 后台跑（会话重启致 job 归属异常，daemon 存活继续构建，改文件系统监视）。
- 17:30 灰子问真机耗时与 Windows 替代；lead 估 15–20 min（顺利）/ 30–45 min（踩坑），Windows 三路径分析（浏览器预览部分验证 / 模拟器完整替代 1.5–3h / 直跑 APK 不可行）；灰子选**手机在手边直接真机**。
- 17:33–17:37 设备接入：Xiaomi 13 Ultra（ishtar / ec4ee173），Android 16 / API 36 / arm64-v8a；首次 unauthorized → 灰子撤销授权重开 USB 调试后 device 就绪；提醒开「USB 安装」（HyperOS adb install 前置）。
- 17:41 gradle 门绿：**单测 14/14 + APK 1.23MB**；assets 核验（bundle 42072 B + www 三件套）；adb install Success。
- 17:42 首装真机暴露 bug：第一屏渲染但内核启动失败「non-injected object」——createWindowBridgeClient 脱绑调用原生 postMessage（Node 替身测不出）。子 agent 随会话重启失联，lead 按 M1 先例直修：post.call(bridge, json) + 3 回归用例（bridge 27→30，全套 205/205）；增量 gradle 2s 重打包、重装。
- 17:44–17:45 **真机验收四项全过**：echo 就绪绿标 / hello→[echo] hello / Bridge 自检真实描述符 / force-stop 冷启动无崩溃（logcat 无 FATAL）。截屏证据 .openpa/m2-acceptance/01–05.png。本文件 **v0.12.0** 回写。**M2 验收达成**。
- 17:48 灰子确认 M2 commit+push（E2），lead 执行：M2 全部源码/测试/四报告/PRD/H1 闭合文档/脱绑修复一次提交并 push 公开仓库，**`5c57dea`**（33 文件，+3728/−60，f159ac5..5c57dea）。**M2 关闭**。

## 待办与悬而未决

- 📌 **开放项单一索引：[docs/to_be_answered.md](docs/to_be_answered.md)**（v0.4.0，31 项：A 组 R3/R5/R6 已决；B 组 Q7 灰子自行调研 / Q10 挂起；C 组 B1–B7 全部自行排期；D 组实测完成（残留 → H1）；E 组 E1/E2 已决；F 组 F1 一期余弦/二期 ObjectBox、F2 不做、F3 二期参考、F4 Apache-2.0；G 组 D-I1~8 已决（多入二期）；H1 待灰子执行。逐项拍板入口，下列条目与之同步）

- [x] 载体三决策（安卓壳方案 / 第一批权限清单 / CLI 与观察窗去留），2026-12-01 全部落定
- [x] 重排 plan.md 里程碑（M1–M6），2026-12-01 定稿（v0.3.0，记忆先行，按 12-25 倒推）
- [x] 简历投递时间截点：2026-12-25，已确认并倒排
- [x] 参照 RikkaHub 的架构取舍（模型接入 / 能力裁剪 / 文档解析 / 记忆向量 / loop），2026-12-01 晚定案（决策 16–20）
- [x] M1：灰子评审契约 + 审定四份 ADR → **契约冻结 v0.2.0**（2026-12-01 22:08；开放问题 1–6、8、9 定案：IndexedDB / bigram 回落 / JSON / pnpm+tsc+esbuild+vitest / 仅 memory.write / 非流式 / OAuth 手填 M3 必做 / 多模态不做）
- [x] M1：monorepo 脚手架 + core / adapters / cli 源码落盘（2026-12-01 晚，**未经编译与测试验证**）
- [x] **M1 收尾**：pnpm install（npmmirror）→ 补完 7 个测试文件（12 文件 176 用例）→ typecheck + test + build + bundle + CLI 冒烟全绿 → **M1 验收达成（2026-12-02）**
- [x] **灰子过目 M1 验收 + 定提交**：2026-12-02 14:10 授权 commit，已执行；15:25 灰子授权 push，已执行（E2 节奏：每里程碑确认无误后 commit+push）
- [x] **D1【高】已修复**（降级方案，187 用例绿）；**D2【中】已收敛**（D-E 文档对齐）。详见「当前开发任务」第 7 条
- [ ] 低风险 backlog：**B2 已关闭（M2 D 包）**；余 B1、B3–B7 开发侧自行排期（B6 宜 M3 真实向量接入前、B7 选 ①/② 倾向 ① 并走版本动作），见第 7 条
- [x] **OAuth 接入 D-A~D-E 已拍板并落文档**（2026-12-02：契约 v0.2.1 + ADR-004 v1.2.0 + auth.ts 注释；详见 [tokendance-oauth.md](docs/references/tokendance-oauth.md)）
- [x] **OAuth 契约缺口 R3/R5/R6 已决**（2026-12-02 灰子批示「采纳建议方向」；ADR-004 v1.3.0 决策 12–14 / 契约 v0.2.2 §6 注）
- [x] OAuth D 组实测完成（2026-12-02，[oauth-live-tests.md](docs/references/oauth-live-tests.md)）：四项不放宽保守值、不阻塞开工；残留确认 → H1（灰子配合清单）
- [ ] **Q7 灰子自行调研/实测**（2026-12-02 二次批示）；ObjectBox 调研完成：不生成 embedding，三事实仍须实测；**Q10 仍等灰子调研**。勿自行发 embedding 实测请求（开关 embeddingDimensionsParam 保留）
- [x] 待定项落定：多模态输入第一阶段不做（开放问题 9）；OAuth 档位 M3 手填必做、headless 有余量再做、回环推 M4（开放问题 8）
- [x] **三线调研/实测完成**（objectbox.md / oauth-live-tests.md / intersoulligence-memory-persona.md，v4.1-flash-1017）；lead 审阅合格并汇总至 to_be_answered v0.3.0（新增 F/G/H 组）
- [x] **E2 push 节奏已决**：每里程碑确认无误后 commit+push；M1 `c752189` 已 push（2026-12-02 15:25）
- [x] **F1 已决**：一期暴力余弦、二期尝试 ObjectBox（ADR-002 v1.2.1 注记 / 决策 19 同步 / 决策 26）；F2 spike 不做；F3 归档二期参考；**F4 已决 Apache-2.0，LICENSE 已添加**
- [x] **G 组 D-I1~D-I8 已决**（2026-12-02）：除 D-I4（M5 保留调试页分段）与 D-I3（一期可做 fact 半衰期调研）外均入二期 → 决策 27 / 任务 10 二期 backlog
- [x] **H1 OAuth 残留确认已闭合**（2026-12-02 tabbit 浏览器实测，[oauth-live-tests-browser.md](docs/references/oauth-live-tests-browser.md)）：O2a 接受 / O2b 拒绝 + 确切文案 / O7 64 位小写 hex，保守值全维持（决策 28）；残留测试 Key 清理为灰子低风险动作
- [x] **M2 验收达成**（2026-12-02 17:45 真机四项全过 + gradle 14/14 + TS 205/205，见任务 6）
- [x] **M2 commit+push：灰子 17:47 确认，已执行**（E2 节奏；含 M2 全部源码/测试/文档 + lead 脱绑修复 + H1 闭合文档；hash 见进度日志）