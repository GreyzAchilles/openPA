# ObjectBox 向量数据库调研（openPA 可用性评估）

> 版本 v0.1.0 ｜ 2026-12-02（UTC+8）｜ 作者：objectbox-research（只读调研 + 单文档写作）
>
> **调研对象**：ObjectBox 官方文档 <https://docs.objectbox.io>（Java/Kotlin SDK、On-Device Vector Search、FAQ、Transactions、Getting Started、Entity Annotations）、[objectbox-java](https://github.com/objectbox/objectbox-java) 仓库 README / CHANGELOG / Release、JavaDoc（5.4.0）、官网产品页与博客、npm registry 检索结果；辅以 openPA 本地只读代码、契约与 ADR。
> **用途**：为灰子 2026-12-02 批示「尝试使用 ObjectBox 向量数据库」提供事实依据与接合分析，判断是否在 M3（12-09 – 12-13）引入、以及引入后契约/ADR/测试/排期的连带动作。
> **性质**：只读公开资料 + 只读本地代码。**未在 Android/JVM 上构建或运行 ObjectBox，未调用任何需凭据接口，未发 TokenDance embedding 实测请求（开放问题 7 仍挂起）**。本文不构成决策；契约、ADR、源码、Progress.md、to_be_answered.md 一律未改。
>
> **证据标记**（沿用 [tokendance-oauth.md](tokendance-oauth.md) 的分级）：
> - **【明文】**来源页面直接写出的事实（含原文引述）；
> - **【推断】**由明文合并推导、或基于工程常识的外推，未在来源中直接出现；
> - **【未提及】**本次阅读范围内未覆盖，需实测 / 向官方确认，不得当作已知事实使用。
>
> 厂商性能数字一律标注「厂商口径」，不等于独立复现；本文出现的所有毫秒/体积数字均未在真机验证。

| 版本 | 日期 | 作者 | 变更内容 |
|------|------|------|---------|
| v0.1.0 | 2026-12-02 | objectbox-research | 初版：ObjectBox 向量能力事实（版本/维度/距离/HNSW 参数/性能/平台/许可证/体积/持久化/embedding 边界）、与 openPA 六接口契约的接合分析（Kotlin 经 Bridge 的唯一可行路线、契约 MINOR 动作、契约测试缺口、双写映射）、M2/M3 工作量对比与风险、备选对比与推荐、对开放问题 7 的影响、待拍板清单 |

## 1. 摘要

**推荐方向（一句话）**：**M3 维持现行纯 TS 暴力余弦，不把 ObjectBox 放进 12-25 投递的关键路径**；若灰子要保留这个技术故事，先在 M3 之外做一次 2–4h 的独立 spike（JVM/Android 侧建库、灌 1k/10k 条 1024 维向量、量真机检索与包体积），把数据写进面试材料，而不是把产品代码改成 Kotlin 侧索引。

五条支撑结论：

1. **能力上 ObjectBox 确实够用**：Java/Kotlin SDK 自 4.0.0（2024-05-16）起提供基于 HNSW 的向量检索，支持 cosine 距离、千维量级（1024 维按 §3.2 的「可行但未验证」理解）、ACID 持久化；厂商口径 0.25–0.27 ms/query（LG G8S，特定数据集）【明文/厂商口径，S2/S5/S13】。
2. **但 openPA 用不了它的 JS/TS 形态**：官方向量检索支持语言为 Python、C、C++、Dart/Flutter、Java/Kotlin、Swift，**不含 JavaScript/TypeScript**；npm 上只有代码生成器 `@objectbox/generator`，没有运行时库【明文 + 推断，S1/S10/S11】。要接只能在 **Kotlin 侧实现 `VectorIndexAdapter` 并经 Bridge 暴露**。
3. **代价集中在「管道」而非「算法」**：新增 4–5 个 Bridge 方法、契约 MINOR + ADR、Kotlin 侧实体/建库/映射、TS 侧 shim 与测试、`syncIndex` 语义改造；按本地代码现状推算 **10–18h**，而 M3 全窗口只有约 12–15h（plan.md：12-09–12-13，每日 ~3h）【推断】。
4. **它不能解决当前真正的瓶颈**：`injector.select` 每轮 `storage.queryMemory({layers:['fact','episode']})` 会把全部记忆（含 4KB/条的 `Float32Array`）读进 JS；1 万条即 ~40MB/轮的结构化克隆，远大于暴力余弦的计算量。换索引只省 CPU，不省数据搬运；而第一阶段实际规模（数百~数千条）用暴力余弦完全从容【推断，本地代码 L95】。
5. **契约测试的「一套套件跑所有实现」会被打破**：现有 `tests/contract/vectorIndex.test.ts` 断言精确余弦值、`search(q, 0) === []`、维度不符抛 `vector_dim_mismatch`、`filter.ids` 语义；ObjectBox 返回的是 distance（cosine 距离 0–2，需 `1 - score` 换算）、低维向量被静默忽略、5.4 没有原生 id 过滤。原生实现无法原样进 TS 契约门【明文 + 本地测试对照】。

## 2. 来源与访问日期

全部页面于 **2026-12-02（UTC+8）** 访问，HTTP 200（另有一次对 `github.com/objectbox/objectbox-js` 的探测返回 404，用于 §3.6 的缺席证据）。

| # | 来源 | URL | 本文用途 |
|---|---|---|---|
| S1 | On-Device Vector Search（官方文档） | <https://docs.objectbox.io/on-device-vector-search> | HNSW、支持语言、维度、距离、HNSW 参数、embedding 边界、当前限制 |
| S2 | ObjectBox Java CHANGELOG | <https://github.com/objectbox/objectbox-java/blob/main/CHANGELOG.md> | 4.0.0 引入向量检索、5.x/6.0-rc 的量化/late-init/预过滤/KSP 变化 |
| S3 | objectbox-java README | <https://github.com/objectbox/objectbox-java> | 平台要求、Java/Kotlin 版本、Apache-2.0 与「core 不在本仓库」声明 |
| S4 | JavaDoc `HnswIndex`（5.4.0） | <https://objectbox.io/docfiles/java/current/io/objectbox/annotation/HnswIndex.html> | `dimensions`、`neighborsPerNode`、`indexingSearchCount`、flags、维度截断/忽略语义 |
| S5 | JavaDoc `VectorDistanceType`（5.4.0） | <https://objectbox.io/docfiles/java/current/io/objectbox/annotation/VectorDistanceType.html> | COSINE 值域 0–2 与各距离定义 |
| S6 | FAQ（官方文档） | <https://docs.objectbox.io/faq> | Android API 21+、ABI、APK 体积 |
| S7 | Transactions（官方文档） | <https://docs.objectbox.io/transactions> | ACID、MVCC、写事务串行、崩溃恢复语义 |
| S8 | Getting Started（官方文档） | <https://docs.objectbox.io/getting-started> | kapt 接入、64 位整型 ID、模型 JSON、Store 创建 |
| S9 | Entity Annotations（官方文档） | <https://docs.objectbox.io/entity-annotations> | 字符串业务 ID 作为二级唯一键、`@Unique(REPLACE)` 会换 ID |
| S10 | ObjectBox Generator README | <https://github.com/objectbox/objectbox-generator> | JS/TS 仅「预览」级代码生成；Generator 为 AGPL-3.0 |
| S11 | npm registry 检索 | <https://registry.npmjs.org/-/v1/search?text=objectbox> | 只有 `@objectbox/generator*`，无运行时库 |
| S12 | 4.0 发布博客（Android/Java） | <https://objectbox.io/the-on-device-vector-database-for-android-and-java/> | embedding 需外部模型（Android 推荐 MediaPipe）；Android 向量基准「coming soon」 |
| S13 | On-device vector databases in 2026 | <https://objectbox.io/on-device-ai-vector-databases-2026/> | 厂商竞品表：<8MB binary、0.25–0.27ms/query、4000QPS、metadata filter、ACID |
| S14 | Desktop Apps（官方文档） | <https://docs.objectbox.io/java-desktop-apps> | Java/Kotlin 桌面（Linux/macOS/Windows）可用 |
| S15 | App Bundle / LinkageError | <https://docs.objectbox.io/android/app-bundle-and-split-apk> | split APK / 低 API 的 native 库加载风险 |
| S16 | ObjectBox Sync 产品页 | <https://objectbox.io/sync/> | Sync 为商业收费组件（本项目不需要） |
| S17 | ObjectBox FAQ（官网） | <https://objectbox.io/faq/> | 语言绑定 Apache-2.0，数据库核心未开源 |
| S18 | 4.0.0 Release | <https://github.com/objectbox/objectbox-java/releases/tag/V4.0.0> | 4.0.0 发布日期与发布说明 |

**本地只读依据**：[M1 契约](../drafts/M1-interface-contracts.md) v0.2.2 §1.5/§6/§8（调研期间契约由 v0.2.1 升到 v0.2.2，形状零变化，仅 OAuth R3/R5/R6/E1 注记；本文引用 §1.5/§6/§8 的接口形状未变）；[ADR-001](../decisions/ADR-001-kernel-adapter-boundary.md)、[ADR-002](../decisions/ADR-002-layered-memory-injection.md) v1.2.0；`packages/core/src/memory/injector.ts`、`embeddingQueue.ts`、`loop.ts`；`packages/adapters/src/mock/InMemoryVectorIndex.ts`、`webview/BridgeClient.ts`、`webview/IndexedDbStorage.ts`、`node/FileStorage.ts`；`tests/contract/vectorIndex.test.ts`、`tests/helpers.ts`（FakeBridge）；`apps/android/README.md`；[plan.md](../../plan.md)、[Progress.md](../../Progress.md)（决策 19、M3 窗口）。

## 3. ObjectBox 能力事实

### 3.1 版本与 HNSW 引入

- **【明文】**Java/Kotlin SDK 自 **4.0.0（2024-05-16）** 引入向量检索（HNSW 索引 + `nearestNeighbors` 查询 + `findWithScores`）（S2、S18）。
- **【明文】**当前最新稳定版为 **5.4.2（2026-05-06）**；**6.0.0-rc（2026-11-16）** 已在 RC 阶段（S2；GitHub latest release 为 5.4.2）。
- **【明文】**6.0.0-rc 对向量检索有四项与 openPA 直接相关的改动（S2）：
  1. **TurboQuant 量化**：≥32 维的新索引默认以 TurboQuant4 在内存中保存向量，内存占用为全精度 1/8，且不需要数据迁移或重建索引；
  2. **简化参数**：用 10 档 `VectorSearchLevel`（搜索）/ `VectorBuildLevel`（建图）替代手工调 M / efConstruction，默认 `L4_BALANCED`；
  3. **late-init 索引**：`@HnswFlags(lateInit = true)` 让 `dimensions` 可在运行时通过 `BoxStore.initHnswIndex(...)` 设定并可持久化修改（面向「embedding 模型运行时才定」的场景）；
  4. **预过滤修正**：带其它条件的最近邻查询改为「在匹配对象中找最近」，此前是「先全库取最近、再过滤剩下的」，常常少于请求条数。
- **【明文】**4.0.0 起 Gradle 插件许可证改为 **AGPL-3.0**（S2 末条）；Generator 本身 AGPL-3.0，但**生成代码不受限制**（S10）。
- **【推断】**对新项目，5.4.2 是「稳定但缺 late-init/量化/预过滤修正」；6.0.0-rc 功能更贴合 openPA（维度运行时可变、内存 1/8、id 过滤更可靠），但 RC + 要求 `compileSdk 36`，不适合压在投递截点上。

### 3.2 维度：1024 是否可行

- **【明文】**`@HnswIndex(dimensions = N)` 的 `dimensions` 是必填 `long`；**向量维度少于 N 的对象会被完全忽略**（不进索引、搜不到）；**多于 N 的只取前 N 维**（S1、S4）。改 `dimensions` 会触发重建索引（S4）。
- **【明文】**文档对维度的表述是「typically hundreds or thousands of dimensions」，LangChain 集成示例用 `embedding_dimensions=768`（S1）。
- **【明文】**未给出维度上限（S1、S4 均无上限字段说明）。
- **【推断】1024 维在 Java/Kotlin SDK 上可行**：维度是任意 `long`，文档示例已覆盖 768 与上千维场景，HNSW 本身与维度无关；但**没有官方在 Java 上跑 1024 维的明文例子**，上限也未文档化，属于「可用但未验证」。
- **【推断】维度在 5.4 是 schema 常量**：`@HnswIndex` 是编译期注解，换 embedding 模型/维度 = 改 Kotlin 代码 + 重新生成模型 + 重建索引；6.0 的 late-init 才能在运行时换（S2）。

### 3.3 距离度量与 score 语义

- **【明文】**`VectorDistanceType` 提供 `DEFAULT`（当前等于 `EUCLIDEAN`，内部多为平方欧氏）、`EUCLIDEAN`、`COSINE`、`DOT_PRODUCT`、`DOT_PRODUCT_NON_NORMALIZED`、`GEO`（S5）。
- **【明文】**`COSINE` 的「距离」值域 **0.0–2.0**：0 同向、1 正交、2 反向（S5）；`findWithScores` 返回的 `score` 是**到查询向量的距离**，且只有带 scores 的 find 方法会按距离升序返回（S1）。
- **【推断】**由上一条推得 `score = 1 - cos(θ)`（cos=1 → 0；cos=0 → 1；cos=-1 → 2），映射到 openPA `VectorHit.similarity ∈ [-1,1]` 即 `similarity = 1 - score`；对 1024 维 float32 数据，换算后存在末位精度差，不能假设与 TS 端 `cosine()` 逐位相等。
- **【推断】**openPA 当前 `MemoryInjector` 并不使用 `VectorHit.similarity`——它只用索引返回的 id 做候选，然后用存储里的 `item.embedding` 重新算精确余弦（`injector.ts` L136–141）。因此 ObjectBox 的距离换算只影响契约测试与将来可能的直接使用，不影响打分公式。

### 3.4 HNSW 参数

- **【明文】**建索引参数（S1、S4）：
  - `neighborsPerNode`（HNSW 的 **M**）：默认 **30**；16 更快但精度低，64 更准但更吃资源；
  - `indexingSearchCount`（**efConstruction**）：默认 **100**（6.0 起默认 128，已有索引不重建）；文档建议建图时间不敏感时 ≥200；
  - `flags`：`debugLogs` / `debugLogsDetailed` / `vectorCacheSimdPaddingOff` / `reparationLimitCandidates`（6.0 删除最后一项）；
  - `reparationBacklinkProbability`（删除节点后的图修复概率，默认 1.0）；
  - `vectorCacheHintSizeKB`：向量缓存上限的**非约束性提示**，默认 2GB，按需分配（小数据集不会占满）。
- **【明文】**6.0 用 `searchLevel` / `buildLevel` 十档替代手工调参，并新增 oversampling / rescoring（S2）。
- **【未提及】**5.4 的**查询期 efSearch 等价参数**：JavaDoc 与文档只暴露建图参数，未提供按查询调 recall 的公开 API（6.0 才以 searchLevel 形式给出）。若在 5.4 上觉得召回不足，只能调 M / efConstruction 并重建索引【推断】。

### 3.5 性能量级

- **【明文/厂商口径】**「能在数百万条中毫秒级找到相关数据」；2026 年厂商对比表：**~0.25–0.27 ms/query、最高 ~4,000 QPS（LG G8S，2019 年中端机，特定数据集）**、二进制 <8MB、动态 RAM KB 级、支持 metadata filter 与 ACID（S1、S13）。
- **【明文】**4.0 发布博客承认「Android 上的向量检索基准测试即将发布」（S12），因此上述数字来自厂商自测，**没有独立第三方复现**。
- **【推断】对 openPA 的量级判断**：个人助理第一年记忆规模通常在数百~数千条，1 万条已属上限场景。1 万 × 1024 维 = 10.2M 次乘加/查询，桌面 JS 数毫秒、WebView 数十毫秒量级；这条延迟与一次模型调用（数百 ms~数秒）相比不构成瓶颈。HNSW 的优势要到 10 万级以上才明显，而那时真正的瓶颈先出现在存储全量载入（见 §4.10）。
- **【推断】内存/磁盘占用**：1 万条 × 1024 × 4B ≈ **41MB 裸向量**；HNSW 图（M=30）再加约 1–2MB 级。5.4 全精度下向量缓存会按需缓存这 ~41MB；6.0 TurboQuant4 可降到 ~5MB（1/8）。

### 3.6 平台与语言支持（决定实现位置）

- **【明文】向量检索支持语言**：Python、C、C++、Dart/Flutter、**Java/Kotlin**、Swift；「其它语言随后跟进」（S1）。
- **【明文】平台**：Android 5.0（API 21）+，ABI 覆盖 armeabi-v7a / arm64-v8a / x86 / x86_64；JVM 桌面支持 Linux（x64/arm64/armv7）、macOS（x64/arm64）、Windows（x64）（S3、S6、S14）。Java 8+、Kotlin 1.7+；Gradle 插件要求 Gradle 7.0+/AGP 8.1+/JDK 11+；6.0 线要求 Android `compileSdk 36`（rc）与 Gradle 8.3+（beta2 起）（S2、S3）。
- **【明文】代码生成**：Kotlin 侧走 **kapt**（`kotlin-kapt` + `io.objectbox` 插件）；6.0 起提供**实验性 KSP** 支持（S2、S8）。
- **【明文＋推断】没有可用的 Node.js/TypeScript 运行时**：
  - 官方语言清单不含 JS（S1）；
  - npm registry 检索只有 `@objectbox/generator`（及平台二进制包），**没有运行时库**（S11）；
  - Generator 从 v5.0.0（2025-11-27）起提供 **JavaScript/TypeScript 代码生成「预览」**，且明确「for now, you need to run the generator manually」——这是**代码生成**能力，不是可直接用于生产的运行时绑定（S10）；
  - `github.com/objectbox/objectbox-js` 为 404（探测结果）。
  - **结论（【推断】，基于缺席证据）**：CLI/Node 路径无法使用 ObjectBox；即便将来 JS 预览成熟，向量检索也未列入其支持范围。
- **【推断】实现位置因此被锁死**：Android 上只能是 **Kotlin 侧 ObjectBox + Bridge**；TS 侧保留 `InMemoryVectorIndex` 作为 CLI/测试回落。

### 3.7 许可证

- **【明文】**objectbox-java 仓库代码为 **Apache-2.0**；README 明确「本许可证只适用于本仓库代码，所有 ObjectBox 组件的许可证见官网」（S3）。
- **【明文】**官网 FAQ：语言绑定以 Apache-2.0 开源；**核心（native 库）未开源**，「如需访问 core 请联系我们」（S17）。
- **【明文】**数据库本体免费使用；**ObjectBox Sync 是商业收费产品**（本项目不需要）（S16）。
- **【明文】**Generator 为 **AGPL-3.0**，但生成代码视为「你的代码」，分发不受限制（S10、S2 的 4.0.0 条目）。
- **【明文】本地事实**：openPA 仓库目前**没有 LICENSE 文件**（根目录仅 `package.json` 等），许可证尚未定。
- **【推断】结论**：引入 ObjectBox **不会传染 openPA 的代码许可证**（绑定 Apache-2.0、生成代码无限制、核心是免费可用的闭源二进制）；但「纯开源」叙事要打折扣，公开仓库应附第三方组件说明（NOTICE）。对一个「从第一天开源、简历直接放链接」的项目，这是**叙事层面的代价**，不是法律阻塞。

### 3.8 Android 包体积与打包

- **【明文】**APK 体积：Google Play 下载体积 **约 +2.3MB**（全部 ABI 打包，数据取自 ObjectBox 3.0.0）；按 ABI split / App Bundle 时 **约 +0.6MB**；minSdk ≥23 且 `extractNativeLibs=false` 时**原始 APK/AAB 体积约 +6.1MB**（S6）。
- **【明文】**厂商 2026 年对比表写「<8MB binary」（S13），与上面量级一致。
- **【明文】**App Bundle / split APK 侧载可能因缺 ABI split 触发 `UnsatisfiedLinkError` / `LinkageError`；API <23 有 native 库加载 bug，需要 ReLinker（S15）。
- **【推断】**openPA 是简历 demo（侧载/直接装 APK 为主），建议**关闭 ABI split 或显式打包全 ABI**，避免 LinkageError；体积 +2~6MB 对 demo 可接受，但要注意 `compileSdk 36`（6.0）会牵动 M2 的 Gradle 配置。

### 3.9 持久化 / 事务

- **【明文】**ObjectBox 是**完全事务型数据库，满足 ACID**；读事务不阻塞写、写事务严格串行；MVCC 多版本并发；提交时同步落盘（S7）。
- **【明文】**单文件 `data.mdb`；copy-on-write，崩溃后恢复到一致状态；删除数据不一定立即缩小文件（空间内部复用）（S6、S7）。
- **【明文】**HNSW 索引是数据库的一部分，随数据持久化，无需启动时重建；向量缓存在内存中按需分配（S1、S13）。
- **【明文】**schema 变更自动迁移（加/删属性无需迁移脚本），但重命名/改类型需 UID 处理（S8；`docs.objectbox.io/advanced/data-model-updates`）。
- **【推断】**对 openPA 的含义：`syncIndex` 在 Android 上会退化为「启动时把已有向量再灌一遍」的冗余动作（见 §4.7），但索引本身**不再易失**——这既是收益（重启即可搜），也是契约缺口（接口没有「持久/已有」的表达）。

### 3.10 是否自带 embedding 生成能力（务必区分）

- **【明文】**「ObjectBox works with vectors, so **it is your responsibility to create these vectors**. E.g. you need access to some model that transforms data into vectors (embeddings). These models can be online or offline.」（S1）
- **【明文】**4.0 发布博客对 Android 的建议是：在线 embedding API，或本地用 **MediaPipe** 的 text/image embedder（S12）。
- **【明文】**LangChain 集成示例里 embedding 由 `HuggingFaceEmbeddings()` 提供，ObjectBox 只做存储与检索（S1 的 LangChain 段）。
- **【推断】结论**：ObjectBox **只做向量存储/检索，不生成 embedding**。openPA 仍必须走 TokenDance `qwen3.7-text-embedding@1024`（或另选本地模型，见 §8.2）。不存在「引入 ObjectBox 就免掉 embedding API」的路径。

### 3.11 其他与本项目相关的限制

- **【明文】**5.4 文档「当前限制 / 未来计划」写着「Closer integration into queries to prefilter objects」尚未完成（S1）；6.0 才修正「先取最近再过滤」的行为（S2）。→ **5.4 上带条件的最近邻查询可能少于请求条数**。
- **【明文】**实体必须有**一个 64 位整型 `@Id`**；字符串业务 ID 只能作为普通属性 + `@Index`/`@Unique` 二级键，查询时按业务 ID 找对象（S8、S9）。
- **【明文】**`@Unique(onConflict = REPLACE)` 会「删除旧对象 + 插入新对象」，**新对象 ID 不同**（S9）——对「按字符串 id upsert 向量」不是一个无脑可用的方案。
- **【明文】**kapt 代码生成会产出 `MyObjectBox` 与 `objectbox-models/default.json`；模型 JSON 必须提交版本库（S8）。
- **【明文】**6.0.0-rc 有 breaking change（移除 `@HnswFlags(reparationLimitCandidates)`，`Property.nearestNeighbors()` 返回类型变化），升级需重编译（S2）。

## 4. 与 openPA 接合分析

### 4.1 实现位置：四条路，只有一条可行

| 选项 | 做法 | 可行性 | 主要代价 |
|---|---|---|---|
| A. 维持现状 | `InMemoryVectorIndex`（TS 暴力余弦），IndexedDB/File 存向量 | ✅ 已实现、已测试 | O(n) 计算；无 ANN；全量载入（见 §4.10） |
| B. Kotlin 侧 ObjectBox + Bridge | 新 `BridgeVectorIndex`（TS shim）→ `vector.*` → Kotlin 实体/索引 | ✅ 唯一可行原生路线 | 桥接/契约/原生开发/测试缺口（本文主体） |
| C. 直接引 JS/TS 绑定 | 在 WebView 里 `require('objectbox')` | ❌ 无运行时库、向量检索不支持 JS（§3.6） | — |
| D. ObjectBox 同时替换 `StorageAdapter` | 记忆 + 向量都进 ObjectBox，TS 只留内核 | ⚠️ 技术上可做，强烈不建议 | `queryMemory` 要把上万条含 4KB 向量的对象经 JSON 过桥，量级不可行；CLI/测试无法复用；契约测试门失效 |

**选 B 的边界**：内核仍是纯 TS；ObjectBox 只隐藏在 `VectorIndexAdapter` 实现后面；`StorageAdapter` 保持 IndexedDB（WebView）/ File（CLI）。这与 ADR-002 决策 7「换索引实现不改记忆行为」的意图一致，但需要新增传输层与原生实现。

### 4.2 Bridge 协议扩展草案（形状建议，非最终契约）

现状（契约 §6）：`device.*` / `net.*` / `auth.*` 共 10 个方法，`BridgeClient.METHOD_TIMEOUTS` 逐项给超时；未知方法回落 10s；`handleMessage` 不校验 `v`（已知 backlog B2）。

若走 B，需要新增（建议命名）：

| method | params | result | 建议超时 |
|---|---|---|---|
| `vector.upsert` | `{ id: string, vector: number[] }`（1024） | `{ ok: true }` | 5s |
| `vector.upsertMany` | `{ items: { id, vector }[] }`（≤20） | `{ written: number }` | 30s |
| `vector.search` | `{ vector: number[], topK: number, ids?: string[] }` | `{ hits: { id, similarity }[] }`（Kotlin 侧把 distance 换成 similarity） | 2s |
| `vector.remove` | `{ ids: string[] }` | `{ removed: number }` | 5s |
| `vector.info` | — | `{ dim: number, count: number, persistent: true }` | 2s |

设计要点与坑：

1. **编码**：`number[]` 与现有 `net.embed` 的 `{ vectors: number[][] }` 一致（契约 §6），实现最省事；但 `JSON.stringify(Float32Array)` 会把 float32 值按 double 最短表示输出（如 `0.10000000149011612`），1024 维单条约 **13–20KB**，20 条一批 260–400KB。可选 **base64（Float32Array 字节）≈5.5KB/条**，但会与 `net.embed` 的现有形状不一致，需在契约里写清。
2. **批量**：契约的 `VectorIndexAdapter.upsert` 是单条；`flush` 每 20 条会发 20 次调用。要么在 Bridge 层加 `upsertMany` 让 shim 攒批，要么接受 20 次往返（每次 ~13–20KB JSON）。前者要在 shim 内做写入缓冲，会改变「逐条失败逐条报错」的现有语义（`embeddingQueue` L91–102），需要明确取舍。
3. **维度校验必须在 TS shim 做**：ObjectBox 对低维向量是**静默忽略**（§3.2），不会抛 `vector_dim_mismatch`；契约要求写入维度不符抛错（§1.5），所以 shim 先校验长度，Kotlin 侧再用 `vector.info.dim` 兜底。
4. **错误码**：Kotlin 未实现某方法（旧壳）时没有现成错误码。建议复用 `vector_unavailable`（或新增 `bridge_unknown_method` → MINOR）；不要落到 `bridge_timeout`。
5. **`v` 仍是 1**：新增方法属**向后兼容的加法**，不需要 bump `v`；但契约文档本身要升版（见 §4.3）。若旧壳收到未知方法直接抛异常，会让内核拿到 `bridge_timeout`，属可接受降级（D1 会把向量失败降级为纯关键词）。

### 4.3 契约与 ADR 动作清单（若拍板引入）

**必须做的（缺一不可）**：

1. **契约 §6**：新增 `vector.*` 方法表 + 超时 + 编码约定 + 未知方法错误码；**§9** 包结构补 `apps/android` 的 ObjectBox store；**§1.5** 补一句「原生实现以 1024 为固定维度，写入前校验；索引持久化时 `syncIndex` 语义由实现声明」，并改写「第一阶段实现不引向量数据库」为「默认不引；Android 可选原生实现」。
2. **契约版本**：**MINOR → v0.3.0**（接口六件形状不变，新增传输方法与 §8 语义注）。依据：契约总则「冻结后修改契约须走 ADR + 版本号变更」。
3. **ADR-001 v1.2.0（MINOR）**：Bridge 协议从「DeviceCapabilityAdapter 的传输契约」事实上扩展为「三类平台能力的统一传输（device/net/auth/vector）」，需在决策 4 补注；同时**决策 6「一套契约测试跑所有适配器实现」需要例外条款**（见 §4.6）。
4. **ADR-002 v1.3.0（MINOR）**：`后果` 段「不引向量数据库」需要改写为「第一阶段默认 TS 暴力余弦；Android 可选经 Bridge 的 ObjectBox 实现；打分/事件/接口不变」；决策 7 已允许换实现，无需改。**注意**：Progress.md 决策 19 的「不引向量库」字样也要改（本文未动，需灰子授权后由 lead 回写）。
5. **测试**：新增 `BridgeVectorIndex` 的单元测试（用 `tests/helpers.ts` 的 `FakeBridge` 手动调度，确定性可控）+ `METHOD_TIMEOUTS` 断言；不改变现有 187 个用例。

**建议同时做的**：

6. **`vector.info` + 启动自检**：断言 Kotlin 侧 `dim === 1024`，否则 `vector_dim_mismatch` 直接拒绝启动（避免「静默截断 → 召回悄悄变差」）。
7. **`syncIndex` 语义声明**：持久化索引应允许「只补缺失项」而不是每启动全量重灌；需要 `listIds()`（MINOR 加方法）或接受 N 次 RPC（见 §4.7）。

### 4.4 对 ADR-001 内核/适配器边界的影响

- **内核仍然纯 TS**：`VectorIndexAdapter` 是注入接口，Kotlin 实现不妨碍 `packages/core` 不 import Node/Android API。ADR-001 决策 1 成立。
- **适配器层多一个原生实现**：WebView 侧从「Storage/Model/Device 三个原生依赖」变成四个；双语言维护面按 ADR-001 后果段预期增加，但这是既有代价的延伸，不是新范式。
- **「观察只出不进」不受影响**：`vector.*` 是内核 → 平台的调用，不是观察通道；记忆三事件（`memory.candidates / scored / selected`）与事件词表均不变。
- **真正的边界代价在测试**：ADR-001 决策 6 是「一套契约测试跑所有适配器实现（含 Mock）」。ObjectBox 的真实实现在 Kotlin，TS 的 vitest 门跑不到；`FakeBridge` 只能测 TS shim 的转发/错误映射，测不到 HNSW 的行为。要么接受这条保证降级为「所有 **TS 实现** 跑同一套件」，要么为原生实现另建 Android instrumented/Robolectric 测试门（M3 时间不够）。
- **结论**：边界守得住，但「换平台行为不变」的表述要加限定——**打分与事件不变，向量候选集可能因近似检索而不同**（§4.6）。

### 4.5 CLI / Node 路径与 TS 回落

- **【推断】CLI 只能继续用 `InMemoryVectorIndex`**：无 JS 运行时（§3.6），Node 侧不可能跑 ObjectBox。
- **现有实现够不够**：够。CLI 的规模是人工构造的几十~几百条记忆；`syncIndex` 启动时从 `FileStorage` 的 `MemoryItem.embedding` 重灌内存索引（`embeddingQueue.ts` L115–143），重启即可用；无需持久化索引。契约测试同样以它为准。
- **代价**：Android 与 CLI 的向量召回不再逐条一致（HNSW 近似 vs 暴力精确），调试时「CLI 能召回、真机漏了」会成为新的排查方向；面试讲「同一内核跨平台」时也要补一句「近似索引的候选集可能不同，打分公式相同」。
- **建议**：若引入，在 `packages/adapters` 里保留 `InMemoryVectorIndex` 不动，新增 `webview/BridgeVectorIndex.ts`，装配处（`webview/entry.ts`）按「Bridge 可用则用原生索引，否则回落 InMemory」选择——与 `createWindowBridgeClient()` 的现状一致。

### 4.6 契约测试确定性影响（逐条对照现有断言）

FakeEmbedder 与 `InMemoryVectorIndex` 完全不受影响：只要不把它们换成 Bridge 实现，13 文件 187 用例照旧全绿。**受影响的是「若把同一套 `vectorIndex.test.ts` 跑在 Bridge 实现上」**：

| # | 现有断言（`tests/contract/vectorIndex.test.ts`） | ObjectBox 实现的实际行为 | 后果 |
|---|---|---|---|
| 1 | 已知余弦值 `toBeCloseTo(..., 6)`（正交 0、√1/2、0.64、-1） | 返回 distance（cosine 0–2），需 `1-score`；float32 + HNSW 近似 | 末位精度与近似性都可能破断言；不能原样复用 |
| 2 | `search(query, 0)` 必须返回 `[]` | `maxResultCount=0` 的行为未文档化 | 【未提及】需实测；可能报错或返回全部 |
| 3 | 低维写入抛 `AdapterError('vector_dim_mismatch')` | 低维向量**静默忽略**，不抛错 | 必须由 TS shim 预校验，否则契约违反 |
| 4 | `filter.ids` 限定检索范围（含 `['never-written']` → `[]`） | 5.4 无 id 预过滤；`oneOf` 条件是「先 ANN 再过滤」，可能少于 topK | 语义需重写或放宽 |
| 5 | 按相似度严格降序、topK 截断 | `findWithScores` 保证按距离升序 | ✅ 可满足 |
| 6 | 同 id upsert 覆盖不重复 | 需按字符串业务 ID 查 → put；`REPLACE` 会换 ID | 可实现，但每次 upsert 多一次查询 |
| 7 | `dim` 缺省 1024、可显式构造 | 维度是 schema 注解，运行时不可变（5.4） | shim 只能硬编码 1024 或读 `vector.info` |

**结论**：共享套件对原生实现**不能原样跑**。可选方案：

- **(a) 推荐**：Bridge shim 用 `FakeBridge` + 一个确定性的假原生后端跑「转发/错误映射/维度校验」；真实 HNSW 行为**不进 TS 门**，另做一次性 spike 记录。契约测试的「所有实现」措辞相应改为「所有 TS 实现 + 原生实现的传输 shim」。
- (b) 放宽/参数化套件（去掉精确值断言）→ 削弱契约价值，不建议。
- (c) 新建 Android instrumented 测试门 → 需要真机/模拟器与 Gradle 测试链路，M3 不可能，M6 也紧。

### 4.7 嵌入队列双写语义映射

现状（`embeddingQueue.ts`）：`memory.write` → `enqueue` → turn 末 `flush`：按内容哈希命中缓存或 `model.embed`（≤20 切块）→ `storage.putMemory({...item, embedding, embeddingModel})` → `vector.upsert(id, vec)` → 发 `memory.embedded`。失败：批次重排、逐项兜底（D1）。

映射到 B 方案：

| 环节 | 变化 | 说明 |
|---|---|---|
| 查询向量 | 不变 | `injector.select` 仍 `model.embed([query])` → `net.embed` → Kotlin |
| 写入嵌入 | 不变（但多一次往返） | `net.embed` 已在 Kotlin 侧算出向量，回传 TS；TS 再 `vector.upsert` 传回 Kotlin → **同一条 1024 维向量过桥两次** |
| 存储双写 | 不变 | IndexedDB 仍存 `Float32Array`（契约要求，不能只存 ObjectBox） |
| 索引写入 | `vector.upsert` → Bridge | 每 20 条一批 = 20 次 RPC；建议加 `upsertMany` |
| `memory.embedded` | 不变 | 仍只报「存储 + 索引都成功」的项（L88–110） |
| 失败降级 | 不变 | 桥超时/原生错误按普通错误发 `error`（非 notice 码），下次 `flush` 重试；`select` 仍降级纯关键词（D1） |
| `syncIndex` | **语义变化** | 原生索引持久化后，「重灌」是冗余的：N 条记忆 = N 次 RPC。需要 `listIds()` 或 `vector.info.count` 做增量；否则启动 2000 条即 2000 次往返【推断：按每次 ~0.2–1ms 加 JSON 开销，秒级】 |
| 崩溃/重启 | 变好 | 索引不再易失；但 `MemoryItem.embedding` 与 ObjectBox 成为两份副本，需靠 `syncIndex` 对账 |

**额外成本**：向量存两份（IndexedDB + ObjectBox），1 万条 ≈ 41MB × 2；写入路径的 JSON 序列化（每条 13–20KB）比本地写 IndexedDB 贵一个量级。对 M3 的「嵌入队列 + 缓存」验收场景（25 条切 20+5）不构成问题，但真机手感要实测。

### 4.8 存储与数据一致性：不建议迁移 `StorageAdapter`

- 若 ObjectBox 兼做存储，`queryMemory` 每次要把全部记忆（含 4KB 向量）经 Bridge JSON 回传；1 万条 ≈ 200MB+ 文本【推断】，**不可行**。要绕开就得改 `StorageAdapter` 契约（返回 id 列表、向量单独取），属于 ADR + 大改，M3 不可能。
- 保持 IndexedDB 为唯一记忆真相源、ObjectBox 只做索引副本，是代价最小的切法；对账靠 `embeddingModel` 字符串比较 + `syncIndex`（ADR-002 决策 8 语义不变）。
- **不建议**为了「少存一份向量」而删掉 `MemoryItem.embedding`：`injector` 的 `similarity` 依赖它（L139），删了要改打分来源，等于改 ADR-002 决策 3/10。

### 4.9 与 B6（identity 占向量槽）的关系

- 契约的 `VectorIndexAdapter` 只有 `id + vector`，**没有 layer 元数据**；ObjectBox 虽能存任意属性，但接口不传，所以「索引侧排除 identity」做不到。
- 现有 `filter.ids` 是唯一出口，但它要求调用方列出全部 fact/episode 的 id；1 万条时这个 ids 数组本身就要过桥（~100KB+），且 5.4 的后过滤可能让结果少于 topK。
- **结论**：ObjectBox **不解决 B6**，反而让「在索引侧按层过滤」更远（要改接口加 metadata，MINOR+）。B6 仍应在内核侧解决（`search` 传 `filter.ids`，或先按层查存储再限定 id）。

### 4.10 性能瓶颈判断（为什么「换索引」不是当前最优解）

- `injector.select` 每轮都 `storage.queryMemory({ layers: ['fact','episode'] })`（L95），返回**全部** fact/episode 项，每项带 1024 维 `Float32Array`。1 万条 = ~40MB 的结构化克隆 + JS 堆分配；这部分开销远大于 10.2M 次乘加的余弦。
- 暴力余弦在 1k–5k 条时是**个位数~十几毫秒**（WebView 上可能 10–50ms），与一次模型调用相比可忽略。
- 真正需要优化的顺序应是：**① 减少每轮载入量（按层/时间粗筛、向量与元数据分表）→ ② 再考虑 ANN**。ObjectBox 只解 ②，且引入新的桥接开销。
- 若未来确实要上 ANN，**纯 TS/WASM 的 HNSW 实现**（如 hnswlib-wasm 一类）会让索引留在内核侧、可被 vitest 覆盖、CLI 与 Android 行为一致——本次未调研，列为后续候选（【未核实】）。

## 5. 排期影响（M2 / M3 / 12-25 投递截点）

### 5.1 工作量对比

| 工作项 | 维持现状 | 引入 ObjectBox（B 方案） |
|---|---|---|
| M2 Gradle 工程 | 现有计划 | **+1–2h**（插件 + kapt/KSP + 模型 JSON + 实体；6.0 还要 compileSdk 36）；首次 Gradle 构建风险叠加 |
| Kotlin 侧 | 0 | **3–5h**（实体、Store 初始化、`vector.*` 5 个方法、字符串 id 映射、distance→similarity、线程/事务、错误映射） |
| TS 侧 | 0 | **2–3h**（`BridgeVectorIndex`、超时表、维度校验、base64/number[] 编解码、装配回落） |
| 测试 | 0 | **1.5–2.5h**（FakeBridge shim 测试；`syncIndex` 增量/批量测试；契约套件措辞调整） |
| 契约 + ADR + 文档 | 0 | **2–3h**（契约 v0.3.0、ADR-001/002 修订、README/Progress 回写协调） |
| 真机联调 | 0 | **2–4h**（首装、ABI、LinkageError、JSON 体积、启动 `syncIndex`） |
| **合计** | **0** | **约 10–18h**【推断】 |

M3 窗口：plan.md 写 12-09 – 12-13，按每日 ~3h 计 **约 12–15h**。也就是说，**ObjectBox 的增量 ≈ 整个 M3 的预算**；而 M3 本身还要装真实 ModelAdapter、Kotlin `net.*` 网络桥、三层存储、混合打分、事件流。**在 M3 内引入必然导致要么砍向量验收、要么砍两个招牌之一，两者都不可接受**。

### 5.2 截点判断

- 若目标是 **12-25 投递**：**不进关键路径**。ObjectBox 的最早合理落点是 **M4/M5 的余量**（现实是没有余量）或**投递后**。
- 若目标是「简历能讲」：**2–4h 的 spike 性价比最高**——在 JVM/Android 侧独立建库，灌 1k/10k 条 1024 维向量，量查询延迟、包体积、内存；产出一段可复述的数据与取舍故事。它不碰契约、不碰产品代码，失败也不影响交付。
- 若灰子坚持 M3 产品化引入：**必须同时接受**（a）M3 向量验收顺延到 M4（Q10 收窄预案）、（b）Bridge/契约变更挤占 OAuth 或事件流时间、（c）M2 的 Gradle 风险前置。这三条都会削弱「两个招牌」的展示完整度。

## 6. 风险清单

| # | 风险 | 等级 | 影响 | 缓解 |
|---|---|---|---|---|
| R1 | 排期超支（+10–18h vs M3 12–15h） | 高 | 截点前 demo 不完整 | M3 不引入；或只做 spike |
| R2 | M2 首次 Gradle + kapt/KSP + native 打包 | 中高 | 「第一屏」延后（plan 风险 3 的核心） | M2 先不带 ObjectBox，M3 后另起分支加 |
| R3 | 近似召回改变候选集 | 中 | CLI/真机行为不再逐条一致；「换平台行为不变」表述需限定 | 文档限定；关键词侧兜底（注意 5.4 的 `filter.ids` 后过滤本身也不可靠） |
| R4 | 原生实现进不了 TS 契约门 | 中 | ADR-001 决策 6 的保证降级 | 显式例外条款 + spike 记录；不假装覆盖 |
| R5 | Bridge 传输成本（13–20KB/向量、双次过桥） | 中 | 写入/查询变慢，真机手感待测 | `upsertMany` + base64；先量测再优化 |
| R6 | 双重存储（IndexedDB + ObjectBox ≈ 2×41MB/万条） | 中 | 存储与内存增长；低端机压力 | 6.0 TurboQuant4；或只在高配/演示机启用 |
| R7 | 版本风险：5.4 缺 late-init/预过滤修正；6.0 是 RC 且要 compileSdk 36 | 中 | 换模型/换维度要改 schema；升级 breaking | 5.4.2 + 维度钉死；6.0 仅观察 |
| R8 | `syncIndex` 全量重灌 = N 次 RPC | 中 | 启动慢（数千条秒级） | 加 `listIds()`/`count` 做增量 |
| R9 | 字符串 id 映射（64 位 long 主键 + 二级唯一键） | 低 | 每次 upsert 多一次查询；`REPLACE` 会换 ID | 查后 put；不用 `REPLACE` |
| R10 | 维度静默截断/忽略 | 中 | 配置错时召回悄悄变差，无报错 | shim 校验 + `vector.info` 自检 |
| R11 | 许可证叙事（核心闭源、Generator AGPL、Sync 收费） | 低中 | 开源项目「全开源」表述失真 | NOTICE + README 说明；不启用 Sync |
| R12 | App Bundle/侧载 LinkageError、API<23 | 低 | 安装即崩 | 全 ABI 打包/关 split；ReLinker |
| R13 | 无 JS 绑定 → CLI/桌面无法验证 | 低中 | 只能在真机调；CI 无覆盖 | 保留 InMemory 回落；把原生验证当手动步骤 |

## 7. 方案对比与推荐

### 7.1 对比

| 维度 | 维持现状（TS 暴力余弦） | ObjectBox（Kotlin 经 Bridge） | sqlite-vec（一句话） |
|---|---|---|---|
| 检索算法 | 精确暴力，O(n) | HNSW 近似，O(log n) 级 | 暴力（无 ANN），继承 SQLite |
| 本项目量级（≤5k） | 足够（ms 级） | 足够，但优势不显现 | 足够 |
| 跨平台一致 | 完全一致 | 近似召回，候选集可能不同 | 需原生扩展，同样跨桥 |
| 新增依赖 | 0 | ObjectBox 5.4.2 + native + Gradle 插件 | SQLite 扩展 + native |
| 契约/ADR 动作 | 0 | Bridge MINOR + 2 份 ADR + 测试缺口 | 同 B（桥接成本类似） |
| 测试可覆盖 | vitest 全覆盖 | 只有 shim 可测 | 同 B |
| 持久化 | 索引易失（启动重建） | ACID、索引持久 | SQLite 持久 |
| 体积 | 0 | +0.6–2.3MB 下载 / +6.1MB 原始 | ~2MB（厂商对比口径） |
| 工期 | 0 | +10–18h | 同量级，且无 ANN 收益 |
| 许可证 | — | 绑定 Apache-2.0，核心闭源免费 | 开源（MIT/Apache 系） |

> sqlite-vec 一行说明：据 ObjectBox 自家竞品对比页，sqlite-vec 目前**只有暴力检索、尚未 v1**（S13，竞品口径，未独立核实）；即便选它，Android 上仍要 native 扩展 + Bridge，**换不到 ANN，却付出与 ObjectBox 相近的桥接成本**，因此不作为本项目候选。

### 7.2 推荐（分档）

- **A（推荐，主线）**：**M3 维持现状**。`VectorIndexAdapter` 已冻结、`InMemoryVectorIndex` 已测、跨平台行为一致；把「换索引不改内核」作为架构故事讲（接口按向量库形状设计，实现可替换），比现在就把实现换成 ObjectBox 更稳。
- **B（若灰子要 ObjectBox 的实测数据/简历亮点）**：**独立 spike，2–4h**，不碰主线代码。建议在 JVM（桌面 Java 可直接跑 ObjectBox，S14）或 Android 仪器测试里：建 `@Entity` + `@HnswIndex(dimensions = 1024, distanceType = COSINE)`，灌 1k / 10k / 50k 条随机单位向量，记录建索引时间、查询 P50/P95、包体积、进程内存；再与 TS 暴力余弦（同数据、Node 侧）对照。产出写进面试材料即可。
- **C（若灰子坚持 M3 产品化引入）**：按 §4.2/§4.3 的 B 方案做，但必须接受：M3 向量验收顺延、Bridge/契约动作挤占其它 M3 内容、原生实现不进 TS 契约门。**不推荐**，因为它同时动了排期底线与「两个招牌」的完整展示。

### 7.3 诚实的取舍说明

如果目标函数是「12-25 前有一个能讲、能跑、能被面试官追问的 demo」，ObjectBox 在**这个阶段是负收益**：

- 它带来的能力（ANN、ACID、持久索引）在数百~数千条记忆的规模上**感知不到**；
- 它带来的成本（10–18h、契约/ADR、测试缺口、跨平台差异、闭源依赖）**立刻发生**；
- 「换向量库不改内核」这个故事，**现有接口已经能讲**，不需要真的换一次来证明；面试官更可能追问「你为什么现在换」而不是「你换过没有」。

反过来，如果目标函数包含「我想亲手试一次 ObjectBox / 想要一个真实基准数字」，**spike 是最优解**：成本 2–4h、风险隔离、产出可量化、失败不影响交付。这也是本文唯一建议「做」的 ObjectBox 相关动作。

## 8. 对开放问题 7 的影响

### 8.1 结论：**仍然需要实测，ObjectBox 不改变这一点**

- 开放问题 7 的三事实是：① `qwen3.7-text-embedding` 在网关是否可用；② 维度参数名 `dimensions` vs `dimension`；③ `text_type` 能否透传。
- 这三条都发生在 **TokenDance embedding API** 上；ObjectBox **不生成 embedding**（§3.10 明文），它只接收 `float[]`。因此：
  - ObjectBox **不能**回答模型 id 是否存在；
  - ObjectBox **不能**回答维度参数名；
  - ObjectBox **不能**回答 `text_type` 透传；
  - 三条仍须按原计划实测（灰子授权后），或向网关确认。
- **与 2026-12-02 批示的关系**：灰子已把 Q7 的方向调整为「先调研 ObjectBox，embedding 三事实依调研结果取舍」。本报告给出的取舍依据是：**若维持 TokenDance embedding（A 方案），三事实仍然全部需要实测**；ObjectBox 不生成 embedding，不能替代其中任何一条。只有改走端侧 embedding，Q7 才不适用——但那是换模型，不是省掉实测（见 §8.2）。
- 额外影响（顺序上的）：ObjectBox 的 `dimensions` 是 **schema 常量**（5.4），所以「先确认 1024 维可用，再写 Kotlin 实体」比现在更重要——若实测发现维度不是 1024，Kotlin schema 要改、索引要重建；而 TS 侧只需换一个标记字符串（ADR-002 决策 8 的字符串比较会触发重建）。这反而**加强**了「Q7 先于任何 ObjectBox 代码」的顺序约束。
- 对 M3 的直接影响不变：**Q7 仍是真实向量接入的前置**，与是否用 ObjectBox 无关。

### 8.2 唯一例外（不建议，但要说明）

若放弃 TokenDance embedding、改用**端侧 embedding**（如 Android MediaPipe 的 text embedder），Q7 三事实自然失效。但这会同时改变：

- 模型与维度绑定标记（MediaPipe 模型维度通常不是 1024，需确认）；
- 离线可用性叙事与 APK 体积（要带模型文件）；
- ADR-002 决策 8「模型 + 维度钉死」的具体值。

这是**另一个决策**（端侧 embedding 选型），不能拿「用 ObjectBox」来顺带合理化。本文不建议在 12-25 前动它。

## 9. 待灰子拍板项

| # | 待拍板 | 选项 | 建议 |
|---|---|---|---|
| O1 | ObjectBox 是否进 M3 主线 | 进 / 不进 | **不进**；M3 维持暴力余弦 |
| O2 | 若引入，选哪个版本 | 5.4.2 稳定 / 6.0.0-rc | **5.4.2**（6.0 的 late-init/量化/预过滤虽好，但 RC + compileSdk 36 不适合截点） |
| O3 | 实现位置 | Kotlin+Bridge / 其它 | **Kotlin+Bridge**（唯一可行；JS 无运行时） |
| O4 | 是否接受新增 `vector.*` + 契约 v0.3.0 + ADR-001/002 修订 | 是 / 否 | 若做 B 方案则必须；**建议先不启动** |
| O5 | 是否接受「原生实现不进 TS 契约门」 | 是 / 否 | 若做，必须显式写入 ADR-001 例外条款 |
| O6 | 是否接受近似召回导致 CLI/真机候选集不同 | 是 / 否 | 若做，文档与面试表述都要限定 |
| O7 | 是否把 `StorageAdapter` 也迁 ObjectBox | 是 / 否 | **否**（`queryMemory` 过桥量级不可行） |
| O8 | 是否做 2–4h 独立 spike | 做 / 不做 | **建议做**（唯一性价比高的 ObjectBox 动作） |
| O9 | 若坚持 M3 引入，砍什么 | 向量验收顺延 / 砍其它 | 只能顺延向量（Q10 预案）；不砍两个招牌 |
| O10 | 引入前是否先定 openPA LICENSE 与 NOTICE | 是 / 否 | **是**（核心闭源二进制 + Apache-2.0 绑定需说明） |
| O11 | 是否更新 Progress 决策 19 与 ADR-002 后果段措辞 | 是 / 否 | 由 lead 按灰子结论回写；本文未改 |

## 10. 调研局限

- **零实测**：未在 Android/JVM 上构建/运行 ObjectBox，所有性能、体积、内存数字均为厂商口径或本文推算；未验证 1024 维在 Java SDK 上的实际行为（仅从维度语义与示例推断可行）。
- **未读核心源码**：ObjectBox 核心 native 库闭源，HNSW 实现细节、`maxResultCount=0` 行为、5.4 条件过滤的精确语义均无法从源码确认（5.4 的预过滤行为是从 6.0 changelog 反推的）。
- **JS/TS 支持结论基于缺席证据**：官方语言清单、npm 检索、GitHub 仓库探测；未联系官方确认 JS 预览是否计划支持向量检索。
- **未调研的候选**：纯 TS/WASM HNSW（hnswlib-wasm 等）、sqlite-vec 的 Android 集成细节、ObjectBox 6.0 stable 时间表，均只提及未核实。
- **本地代码只读**：本文对 `injector` / `embeddingQueue` / `loop` / 契约测试的引用均来自当前工作区（commit `c752189` 之后、未提交改动之前的状态），若后续源码变动需重新对照。
- **未做任何 git 操作**，未改契约/ADR/源码/Progress.md/to_be_answered.md；本文的「契约动作」「ADR 动作」均为建议，须灰子拍板后由 lead 执行。
