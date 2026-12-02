# intersoulligence 记忆与人格设计调研（openPA 参考用）

> 版本 v0.1.0 ｜ 2026-12-02（UTC+8）｜ 作者：intersoulligence-research
>
> **调研对象**：本地仓库 `D:\GithubPlay\WorkSpace\intersoulligence`（remote `github.com/GreyzAchilles/Intersoulligence`，心理咨询师 AI 辅助产品核心，Apache 2.0）。含 `persona_runtime/`、`mcp_server/`、`tests/`、`data/`。
> **用途**：为 openPA（安卓 personal agent，纯 TS 平台无关内核 + 适配器层）的两个招牌——① 分层记忆（identity/fact/episode + 混合检索 + 三项打分 + 双预算注入）② 人格-引擎解耦（声明式人格 JSON + 零依赖校验器，换模型不换人）——提供先行设计参考。灰子指示：openPA 记忆 & 人格设计可先行调研 intersoulligence 作参考。
> **性质**：只读调研 + 单文档写作。intersoulligence 仓库完全只读（未改任何文件、未做 git 操作）；openPA 侧仅写本文件，契约 / ADR / 源码 / Progress.md / to_be_answered.md 一律只读；两仓库均未做任何 git 操作；未读未搬 secrets；未发需凭据的网络请求；本文以本地源码阅读为主，无 web 调研。**本文不构成 openPA 决策**；采纳任何做法须走 plan.md / ADR / 契约评审流程（灰子拍板）。
> **隐私边界**：`data/persona_schema.yaml` 是产品声明的虚构人格（非真实用户记忆数据），本文只引其 **字段名与结构**，不摘录人格叙述内容；`tests/` 夹具中的 canned 对话只引测试函数名，不摘录对话文本。
>
> **路径约定**：intersoulligence 侧路径相对其仓库根（`D:\GithubPlay\WorkSpace\intersoulligence`），openPA 侧路径相对本仓库根（`D:\GithubPlay\WorkSpace\openPA`）。
>
> **证据分级**：
> - **【源码】**：直接来自代码的事实，引文件路径与关键符号名（函数 / 类 / 常量）。
> - **【文档】**：来自 intersoulligence 的 `ARCHITECTURE.md` / `PRD.md` / `REPORT-v2.md` / `README.md` 的设计陈述（可能与实现有差，差异处另注）。
> - **【推断】**：由多条源码 / 文档合并推导或工程常识外推，未直接出现，引用前需自行核实。

| 版本 | 日期 | 作者 | 变更内容 |
|------|------|------|---------|
| v0.1.0 | 2026-12-02 | intersoulligence-research | 初版：intersoulligence 记忆 & 人格设计盘点（逐条引源码）、openPA 视角观察（可借鉴 / 冲突 / 不适用 / 对照印证）、按 M3/M5 分组的建议采纳清单（标注版本动作）、待灰子拍板项 |

---

## 1. 摘要

intersoulligence 是一个**可被多个 work agent 加载的人格模块**（不是 agent 本体），Python + SQLite + MCP server（stdio，5 工具）实现，宿主 work agent（opencode 等）提供 LLM 与 agent loop。【文档】`ARCHITECTURE.md` §1、`README.md`「这是什么」；【源码】`mcp_server/server.py` `_build_server`。

它的设计重心与 openPA 高度相关但**取向不同**：

- **记忆**：Layer 2 分四子层（2a 互动事实 / 2b 实体画像 / 2c 长期模式 / 2d 自我成长账本），按**时间尺度 + 语态**分层，而非 openPA 的 identity/fact/episode 三层。检索是**双路召回（实体精确 ∪ 语义向量）+ 三档 recall permission（cite/cautious/associate-only）+ 语态改写**，**没有** openPA 式的「三项加权打分公式 + 双预算截断」。遗忘是**分阶段物理衰减**（cooling → 删向量 → 清空内容 → TTL 删除），openPA 目前只有 freshness 半衰期**打分衰减、无物理遗忘**。【源码】`persona_runtime/memory_recall.py`、`persistence.py`、`storage/sqlite_adapter.py`。
- **人格**：Layer 0 IDENTITY（PROTECTED）/ Layer 1 EXPRESSION（半稳定）声明在 **YAML**，由 `Harness.build_system_prompt()` **硬组装**成 system_prompt；价值内核为空 → 拒绝加载。人格与引擎的解耦是**架构级（MCP 进程边界 + 模块不含引擎字段）**，但**没有** openPA 式的显式 `EngineBinding` 组合与「换模型不换人」对照实验。校验**散落在加载接口**（A3 / build_system_prompt），**没有** openPA 式的独立零依赖校验器。【源码】`persona_runtime/harness.py`、`schema_loader.py`、`data/persona_schema.yaml`。
- **v2 演进**（2026-10-02 M1-M5 完成）：补上 v1「2a/2c 零运行时写入」缺口（Scribe 规则提取 + D1/D2 + F3 会话总结），加语义召回（HashingEmbeddingProvider 字符 bigram 哈希 + 暴力余弦），加 2c 聚类（Librarian）与 2d→Layer 1 演化（overlay）。存储抽象为 **StorageBackend Port/Adapter**（与 openPA 适配器思路独立趋同）。【文档】`ARCHITECTURE.md` §13、`REPORT-v2.md`；【源码】`persona_runtime/storage/base.py`、`scribe.py`、`librarian.py`、`overlay.py`。

**对 openPA 最有价值的 5 个可借鉴点**（详见 §3.1 / §4）：① recall permission 三档 → 注入置信度标注（M3）；② 分阶段物理遗忘 → 记忆生命周期（M3/二期）；③ confidence 只增 + freshness 独立 → 长期事实稳定性（M3，与冻结打分公式冲突，需慎）；④ 语态分离（第三人称存储 / 第一人称注入）→ 事实与人格表达解耦（M3/M5）；⑤ PROTECTED 身份层运行时不可改写 → 身份保护纪律（M5）。**openPA 已领先处**：独立零依赖校验器、显式 EngineBinding + 对照实验、三项打分 + 双预算、纯 TS 平台无关内核——这些是 intersoulligence 没有或更弱的，不应反向采纳。

---

## 2. intersoulligence 设计盘点

### 2.1 架构概况

| 项 | 事实 | 证据 |
|---|---|---|
| 定位 | 可被多 work agent 加载的**人格模块**，非 agent 本体；work agent 提供 LLM / subagent / 基础工具 | 【文档】`ARCHITECTURE.md` §1、§10.1 |
| 语言 / 栈 | Python；uv 包管理；SQLite 单文件单实例 + WAL；mcp 官方 Python SDK；pytest；Apache 2.0 | 【文档】`PRD.md` §4；【源码】`pyproject.toml`、`storage/sqlite_adapter.py` `connect`（`PRAGMA journal_mode=WAL`） |
| 四条原则 | 人格是模块不是 agent / 分语态（第三人称存储、第一人称注入）/ 稳定层与可调层分离 / 价值优先于功能（伦理 > 关系自然性 > 功能完备性） | 【文档】`ARCHITECTURE.md` §1 |
| 三层 | Layer 0 IDENTITY（PROTECTED）/ Layer 1 EXPRESSION（半稳定，每会话重载）/ Layer 2 MEMORY（MUTABLE，2a/2b/2c/2d） | 【文档】`ARCHITECTURE.md` §2 |
| harness | 主循环协调器，七类运行时接口 A 加载 / B 解析 / C 召回 / D 写入 / E 自检 / F 持久化 / G 调度，28 个 v1 接口 | 【源码】`persona_runtime/harness.py` `Harness`；【文档】`ARCHITECTURE.md` §11 |
| MCP 对外面 | **5 工具**（stdio）：`persona_layer0_get` / `persona_layer1_get` / `persona_layer2_query` / `persona_runtime_op` / `persona_get_system_prompt`；28+ 接口经 operation 分发，v2 新增 operation 不加第 6 工具 | 【源码】`mcp_server/server.py` `_build_server`、`mcp_server/tools/layer2.py` `VALID_OPS`、`tools/runtime.py` `VALID_OPS` |
| 每轮闭环 | `Harness.process_turn`：A9 场景自检 prompt → E1 价值自检（自适应频率）→ B1/B2 信号解析（tool call 优先、文本回退）→ B3/B4 校验 → D7 触发 2d 自评 → Scribe 提取写 2a → 每 20 轮 F1 快照 + F4 衰减 + 每 6 次快照 Librarian 聚类 | 【源码】`persona_runtime/harness.py` `process_turn` |
| v2 存储抽象 | StorageBackend Port/Adapter：五仓储（InteractionRepo/EntityRepo/PatternRepo/LedgerRepo/SnapshotStore）+ EmbeddingProvider 独立接口；SQLite 降级为参考实现；harness 与 mcp_server 零 SQL | 【源码】`persona_runtime/storage/base.py`（Protocol 定义）、`storage/sqlite_adapter.py` `SQLiteStorage`；【文档】`ARCHITECTURE.md` §13.3（ADR-2） |
| 性能门槛 | ADR-1：冷启动 < 1s、每轮 harness p99 < 50ms；实测冷启动 52ms、p99 4.49ms（200 轮基准） | 【文档】`ARCHITECTURE.md` §13.2、`REPORT-v2.md` 总览 |

**与 openPA「纯 TS 内核 + 适配器」的耦合度差异**：

- intersoulligence 的 harness **直接依赖 Python 标准库**（`pathlib` / `sqlite3` / `os.environ` / `datetime.now`），时间不走注入时钟，存储 v2 才抽象为端口。【源码】`persona_runtime/config.py`（`os.environ.get`）、`persistence.py`（`datetime.now(timezone.utc)`）、`harness.py` `_now_iso`。
- openPA 内核**纯 TS 平台无关**：不 import Node API、不直接调 `Date.now()`，一切平台能力经注入适配器、一切时间经 `ClockAdapter`。【源码】openPA `docs/drafts/M1-interface-contracts.md` §0.1；`packages/core/src/memory/injector.ts`（`clock.now()`）。
- **解耦边界不同**：intersoulligence 靠 **MCP 进程边界**把人格模块与 work agent（LLM 宿主）分开——人格模块自身**不调 LLM**（v1/v2 的 Scribe/Librarian/E1 全规则化，LLM 经 `extract_fn`/`cluster_fn` 挂点留位）。openPA 靠**进程内组合** `PersonaConfig × EngineBinding × 适配器实例`，内核 own loop，`ModelAdapter` 是 LLM 出口。【源码】intersoulligence `scribe.py` `extract_entries(extract_fn=...)`、`librarian.py` `cluster_cooling_patterns(cluster_fn=...)`；openPA `packages/core/src/loop.ts`、`docs/decisions/ADR-003-persona-engine-decoupling.md` 决策 2。
- 【推断】因此 intersoulligence 的「人格-引擎解耦」是**部署形态级**（换 work agent / 换其 LLM 不改 persona.yaml），openPA 的是**配置组合级**（显式 EngineBinding + 对照实验可演示）。两者论点相通（身份不由模型决定），但 openPA 的机制更显式、更可验证。

### 2.2 记忆设计

#### 2.2.1 分层与 schema

Layer 2 四子层，v1 实现为 SQLite 4 张表，v2 M3 加向量表。【源码】`persona_runtime/storage/sqlite_adapter.py` `SCHEMA_SQL`；【文档】`PRD.md` §7.1、`ARCHITECTURE.md` §7。

| 子层 | 表 | 关键字段 | 语态 / 更新规则 | 证据 |
|---|---|---|---|---|
| **2a 互动事实**（短期高频） | `interaction_memory` | `content`（≤80 字，可 null）、`type`（observation/reflection/preference/event/state，v2 加 `episode`）、`source_conv`、`timestamp`、`entities`（JSON 数组）、`channel`（direct/indirect/single）、`status`（active/cooling/vector_deleted/content_wiped）、`last_accessed`、`vector_indexed` | 第三人称；自动提取 + TTL 衰减 | 【源码】`sqlite_adapter.py` `SCHEMA_SQL`；`memory_write.py` `INTERACTION_TYPES`、`CONTENT_MAX_LEN=80` |
| **2b 实体画像**（中期事件触发） | `entity_profile` | `entity`（PK）、`facts`（JSON）、`current_status`（JSON）、`judgment`（JSON）、`updated_at` | facts 第三人称 **overwrite** / current_status 第三人称 **covering_update** / judgment 第一人称 **append**；字段级分流 | 【源码】`sqlite_adapter.py` `SQLiteEntities`；`memory_write.py` `D9_write_2b_entry`（field→mode 强制匹配） |
| **2c 长期模式**（长期低频） | `long_term_patterns` | `pattern`（UNIQUE）、`confidence`（0-1 **只增不减**）、`first_observed`、`last_accessed`（freshness 独立）、`evidence_count` | 第三人称；聚类生成；confidence 只增 | 【源码】`sqlite_adapter.py` `SQLitePatterns.upsert_from_cluster`（`max(old,new)` + evidence 累计）；【文档】`ARCHITECTURE.md` §7.3 |
| **2d 自我成长账本**（跨时间人格自述） | `self_growth_ledger` | `change`/`reason`/`affected_layer`（三要素必填）、`timestamp`、`reversible`、`deleted_at`（软删留痕字段，v1 物理 DELETE） | 第一人称；人格触发式自评；只能影响 Layer 1 / 2b，PROTECTED 拒绝 | 【源码】`memory_write.py` `D6_append_2d_entry`、`D8_validate_2d_entry`、`PROTECTED_AFFECTED_LAYERS` |
| **向量表**（v2 M3） | `interaction_embeddings` | `interaction_id`（PK）、`dim`、`vector`（JSON） | 写入即生成向量；衰减时同步删 | 【源码】`sqlite_adapter.py` `SCHEMA_SQL`、`_store_vector`、`clear_vector_index` |

**与 openPA 三层的关键差异**：openPA 是 `identity / fact / episode`（按**性质**分层，identity 恒注入），intersoulligence 是 `2a/2b/2c/2d`（按**时间尺度 + 语态**分层）。intersoulligence 的「身份」不在记忆层，而在 **Layer 0 persona 声明**（见 §2.3）。【推断】两者分层轴不同，不能一一映射；openPA 的 identity 层 ≈ intersoulligence 的 Layer 0（但载体是记忆 vs 人格声明），fact/episode ≈ 2a/2b/2c 的混合，2d（人格自述）在 openPA 无对应。

#### 2.2.2 存储介质

- SQLite 单文件 `persona.db`，WAL + 外键，`check_same_thread=False`（MCP stdio 工具处理器派发到任意工作线程，单例连接跨线程）。【源码】`storage/sqlite_adapter.py` `connect`。
- 快照为 **JSON 文件**（`snapshots/snap_*.json`），天然后端无关；长文本叙事为 **markdown 投影**（`content/sessions/*.md`，DB 为源、投影可读）。【源码】`storage/file_snapshot.py` `FileSnapshotStore`；`persistence.py` `_write_session_markdown`。
- v2 存储可插拔：`StorageBackend` Protocol，仓储只收发 dict（统一行协议），不透传 SQL；时间戳一律写入侧 Python 生成（`utc_now_iso`），衰减阈值计算在 Python 侧（`persistence._compute_2a_transitions`），消除 4 处方言移植点。【源码】`storage/base.py`（`utc_now_iso`/`parse_ts`/`to_json`/`from_json`）、`persistence.py` `_compute_2a_transitions`；【文档】`ARCHITECTURE.md` §13.3。

#### 2.2.3 写入路径（何时写、如何去重 / 更新）

**v1 缺口**：28 个 v1 接口中 D 类只覆盖 2b/2d；`interaction_memory`（2a）与 `long_term_patterns`（2c）在生产代码**零 INSERT**，唯一写入来源是测试夹具裸写 SQL。【文档】`ARCHITECTURE.md` §13.1（2026-10-01 代码核实）。

**v2 M2 补全写侧**：

- **Scribe**（对话 → 2a 提取）：每轮响应后 `scribe_turn` 调用，**规则提取起步**——偏好 / 事实 / 事件三类正则模式 + 实体白名单扫描，`MAX_PER_TURN=3` 防刷屏，同轮同 `type:content` 去重；`extract_fn` 为 LLM 提取挂点（传入即完全接管）。写入经 D2 批量，失败警告不抛（不打断主循环）。【源码】`persona_runtime/scribe.py` `extract_entries`/`scribe_turn`、`_PREFERENCE_PATTERNS`/`_FACT_PATTERNS`/`_EVENT_PATTERNS`、`MAX_PER_TURN`。
  - **已知缺口**：生产链路 `known_entities` 暂传 `None`（entities 为空 → 精确召回靠不上、语义召回兜底），来源未定稿（候选：2b 实体汇总 / schema+2b 合并 / 调用方传入），列为待用户意见项。【文档】`REPORT-v2.md` M2 问题 1、决策点 ①。
- **D1/D2**（2a 写入接口）：`D1_append_2a_entry` 单条即事务；`D2_append_2a_batch` 整批单事务、部分失败整批回滚（与 F4 衰减的失败隔离相反——**写入保原子、衰减保隔离**）。校验：content 缺失或 > 80 字拒绝、type 不在枚举拒绝。【源码】`memory_write.py` `D1_append_2a_entry`/`D2_append_2a_batch`/`_validate_2a_entry`。
- **F3 会话总结**（`persist_session_summary`）：会话正常结束**显式触发**（harness 无法感知会话结束，由 work agent 调用），三路落点：① 2a `episode` 条目（经 D2）② 2b 实体 `current_status` 更新（经 D9 covering_update，最多 10 实体）③ markdown 投影。**永不产 2d**（会话级事实归 2b，人格自指变化才归 2d）。【源码】`persistence.py` `F3_persist_session_summary`；【源码】`tests/test_v2_features.py` `test_F3_never_writes_2d`。
- **2d 自评写入**：`D7_maybe_2d_trigger` 四触发条件（用户反馈关键词 / 价值层违例 / 同关键词最近 5 轮 ≥ 3 次 / 显式「记住」），5 轮节流去重；`D8_validate_2d_entry` 伦理校验（PROTECTED 拒绝 + 冲突条款、对用户判断关键词剥离「宁可错杀」、三要素必填）；`D6_append_2d_entry` 写入。【源码】`memory_write.py` `D7_maybe_2d_trigger`（`EXPLICIT_REPEAT_THRESHOLD=3`、`RECENT_WINDOW=5`）、`D8_validate_2d_entry`、`USER_JUDGMENT_KEYWORDS`、`D6_append_2d_entry`。
- **2b 字段级写入**：`D9_write_2b_entry` 强制 field→mode 一致（facts=overwrite / current_status=covering_update / judgment=append），不符拒绝。【源码】`memory_write.py` `D9_write_2b_entry`。
- **2c 聚类写入**（Librarian，v2 M4）：每 6 次 F1 快照（约 120 轮）触发 `cluster_cooling_patterns`，对 cooling 期 2a（preference 优先）做**贪心凝聚聚类**（余弦 ≥ `DEFAULT_MIN_SIMILARITY=0.6`），`upsert_from_cluster` 落库：命中既有 pattern → confidence 只增 + evidence 累计；未命中新建（`INITIAL_CONFIDENCE=0.3`，每多一成员 +0.1 封顶 1.0）。`cluster_fn` 为 LLM 聚类挂点。【源码】`librarian.py` `cluster_cooling_patterns`/`_default_cluster_fn`；`sqlite_adapter.py` `upsert_from_cluster`；`config.py` `cluster_interval_snapshots=6`。

**去重 / 更新小结**：2a 同轮 `type:content` 去重（跨轮不去重，靠衰减清理）；2b 按字段 overwrite/covering/append；2c 靠 `pattern` UNIQUE + upsert；2d 无内容去重（靠触发节流）。【源码】`scribe.py` `extract_entries`（`seen` 集合）、`sqlite_adapter.py` `upsert_from_cluster`。【推断】intersoulligence **没有** openPA 式的「同层同内容哈希 → upsert 天然去重」（openPA `tools.ts` `memoryId = 'mem_' + contentHash(layer+':'+content)`）；其 2a 去重仅限单轮。

#### 2.2.4 检索方式（关键词 / 向量 / 打分）

- **C1 双路召回**（`recall_2a`，v2 M3）：entities 精确命中（`find_by_entities`，SQL `entities LIKE '%"x"%'` 模拟 JSON 包含 + time_range 过滤）∪ 语义命中（`find_similar` 暴力余弦，`SEMANTIC_TOP_K=5`），按 id 合并，每条带 `recall_channels`（`["entity"]`/`["semantic"]`/两者）供 C5 联动；语义路故障降级为纯精确路（警告不抛）；结果按 `timestamp` 倒序；召回更新 `last_accessed` 重置衰减。【源码】`memory_recall.py` `C1_recall_2a`、`SEMANTIC_TOP_K`；`sqlite_adapter.py` `find_by_entities`/`find_similar`。
- **语义向量**：`HashingEmbeddingProvider`——字符 bigram → md5 哈希到固定维度（默认 **dim=256**）带符号累加 → L2 归一化，**零依赖、离线、确定性的「弱语义」**，非神经模型。dim=64 实测有碰撞对消失真（共享 bigram 被其他 token 哈希碰撞逐维对消，相似文本余弦归零），提至 256 修复。真语义模型只需实现 `EmbeddingProvider` 端口注入。【源码】`storage/embedding.py` `HashingEmbeddingProvider`/`_tokenize`；【文档】`REPORT-v2.md` M3 问题 1。
- **向量检索实现**：纯 Python **暴力余弦**（`interaction_embeddings` 表 JSON 向量，全表扫描 JOIN 排除 content_wiped），非 sqlite-vec 虚表；千行毫秒级，万行估算超 50ms p99 门槛（性能债记账，升级路径 sqlite-vec/numpy）。【源码】`sqlite_adapter.py` `find_similar`；【文档】`ARCHITECTURE.md` §13.7、`REPORT-v2.md` M3 问题 3。
- **C2/C3/C4**：2b 按实体取画像（不存在 → 空 profile）；2c 按 confidence 倒序（patterns 空 → 全量）+ touch_access；2d 最近 N 条。【源码】`memory_recall.py` `C2_recall_2b`/`C3_recall_2c`/`C4_recall_2d`。
- **C5 三档 recall permission**（`apply_recall_permission`）：每条召回事实打**确定性标签**——
  - `cite`（可引用）：双通道命中（entities + channel direct/indirect）+ < 30 天 → 可直接陈述为事实；
  - `cautious`（需谨慎）：单通道 或 30-90 天 或 **仅语义命中**（v2 M3 封顶）→ 用「我好像记得……」留口吻；
  - `associate-only`（仅联想）：> 90 天 → 仅内部参考，不向用户陈述。
  【源码】`memory_recall.py` `C5_apply_recall_permission`/`_compute_permission`（`channels == ["semantic"]` → cautious）；【文档】`ARCHITECTURE.md` §9.1。
- **C6 语态改写**（`rewrite_voice`）：召回后、注入前由 harness 改写——2a/2b-facts/2c 第三人称 → 「你记得他…」/「你注意到他…」；2b-judgment/2d 第一人称直接用。**不允许人格在 prompt 内自己改写**（避免污染判断）。【源码】`memory_recall.py` `C6_rewrite_voice`；【文档】`ARCHITECTURE.md` §9.2。

**关键差异（与 openPA 打分对照）**：intersoulligence **没有** openPA 式的「relevance/similarity/freshness 三项加权打分公式」。其排序是 timestamp 倒序（2a）/ confidence 倒序（2c），其「取舍」靠 **recall permission 三档 + 语态改写**，而非加权 score + 双预算截断。freshness 在 intersoulligence 是**衰减计时器**（last_accessed 控制 cooling/TTL），不是打分项。【源码】`memory_recall.py`（无加权公式）；openPA `packages/core/src/memory/injector.ts` `select`（三项 score）。【推断】这是两者记忆检索的**根本取向差异**：openPA 内核确定性打分取舍（可复现、可契约测试），intersoulligence 召回 + 权限标注 + 宿主自行注入。

#### 2.2.5 注入策略（预算、时机、identity 处理）

- **无显式预算机制**：`Harness.inject_recall` 编排 C1-C6 流水线，返回**已标记已改写**的记录（`layer_2a_tagged`/`layer_2a_rewritten`/`layer_2b_profile`/`layer_2c_tagged` 等），**不做 maxItems/maxChars 截断**，由宿主 work agent 决定如何注入 prompt。【源码】`harness.py` `inject_recall`（无预算参数、无截断逻辑）。【推断】intersoulligence 把注入预算留给宿主，自身只负责召回 + 后处理；openPA 把预算与取舍收进内核（`MemoryInjector`）。
- **identity 类信息处理**：Layer 0 IDENTITY 不在 Layer 2 记忆，而在 persona.yaml，经 `build_system_prompt` **每次硬组装进 system_prompt**（PROTECTED，运行期不可改写）——等价于「身份恒注入」，但载体是人格声明而非记忆层。【源码】`harness.py` `build_system_prompt`（Layer 0.1 核心身份段）；【文档】`ARCHITECTURE.md` §3。
- **注入时机**：启动时 work agent 调 `persona_get_system_prompt` 取硬组装人格；每轮 A9 注入持续场景自检 prompt；记忆召回由 work agent 按需经 `persona_layer2_query` 触发（非内核每轮自动注入）。【源码】`mcp_server/server.py` `persona_get_system_prompt_tool`、`harness.py` `process_turn`（A9）；【文档】`ARCHITECTURE.md` §10.3。
- **场景价值变体**（Layer 0.3）：同一价值内核在 chatbot_mode / work_agent_mode 间切换优先级子集与语气，切换权**完全放权 LLM**（harness 只做 B2 解析 + B4 白名单校验），discriminator（signals 关键词 + tone_target）注入自检 prompt 做量化判定。【源码】`schema_loader.py` `A8`/`A9`、`signal_parser.py` `B2`/`B4`；【文档】`ARCHITECTURE.md` §4。

#### 2.2.6 持久化与重启恢复

- **F1 快照**（`take_snapshot`）：每 20 轮（`snapshot_interval=20`）落盘 JSON，存 `turn`/`timestamp`/`short_window_violation_rate`/`current_stage`/`current_scenario`/`decay_report`，**触发 F4 衰减**。快照存的是**运行时状态**，不是记忆数据本身（记忆在 SQLite）。【源码】`persistence.py` `F1_take_snapshot`、`config.py` `snapshot_interval`。
- **F2 恢复**（`load_latest_snapshot`）：启动加载最近快照，恢复 stage/scenario/长窗口违规率 → 初始化自检频率模式；无快照 → `fresh_start`。`FileSnapshotStore.load_latest` 按 mtime 排序，损坏文件警告后回退上一份。【源码】`persistence.py` `F2_load_latest_snapshot`、`harness.py` `init`、`storage/file_snapshot.py` `load_latest`。
- **记忆本体持久化**：SQLite `persona.db` 天然持久；重启恢复 = SQLite 数据 + F2 快照（运行时状态）。【推断】intersoulligence 的「重启记得上次的事」靠 SQLite 持久 + 快照恢复运行时态，与 openPA 靠 `StorageAdapter.loadState` 恢复会话转录 + `syncIndex` 重灌向量思路相通，但 intersoulligence 无「向量索引重建」步骤（向量随 SQLite 行持久，非易失内存索引）。
- **快照可靠性**：路径冲突自动备份上一份（`.bak.json`），IO 失败警告后返回预期路径（keep in-memory）。【源码】`storage/file_snapshot.py` `save`。

#### 2.2.7 遗忘 / 衰减机制（F4）

**设计意图**：遗忘不是删除——忘掉「不被想起的事」，分阶段降级，最后只剩元数据；access 可重置计时。【文档】`ARCHITECTURE.md` §8。

- **2a 三阶段衰减**（以 `last_accessed` 计时，`F4_apply_decay` + `_compute_2a_transitions`）：
  | 阶段 | 阈值 | 操作 | 物理表现 |
  |---|---|---|---|
  | 热数据 | 0-14 天 | 正常召回 | last_accessed 实时更新 |
  | cooling | > 14 天（`cooling_days`） | status → cooling | 召回优先级降低 |
  | vector 删除 | > 30 天（`vector_delete_days`）且 status=cooling 且 vector_indexed=1 | `clear_vector_index` | vector_indexed → 0，同步删 `interaction_embeddings` 行，只能精确字段召回 |
  | content wiped | > 90 天（`content_wipe_days`）且 vector_indexed=0 且 content 非空 | `wipe_content` | content → NULL，status → content_wiped，保留 id/timestamp/entities 元数据 |
  【源码】`persistence.py` `_compute_2a_transitions`/`F4_apply_decay`、`config.py`（`cooling_days=14`/`vector_delete_days=30`/`content_wipe_days=90`）、`sqlite_adapter.py` `clear_vector_index`/`wipe_content`。
- **access 重置**：C1/C3 召回更新 last_accessed → 自动跳过衰减。【源码】`memory_recall.py` `C1_recall_2a`（`touch_access`）、`persistence.py` `F4_apply_decay` 注释。
- **2b/2c 不做 TTL**：2b 靠字段级管理，2c confidence 只增（稳定判断不因时间消失），freshness（last_accessed）独立控制注入优先级。F4 不动 2b/2c。【源码】`persistence.py` `F4_apply_decay`（`layer_2b: None`/`layer_2c: None`）；【文档】`ARCHITECTURE.md` §8.2。
- **2d TTL**：180 天（`ledger_ttl_days`）到期**物理 DELETE**（软删 tombstone 留痕为 v2/v3 演进，`deleted_at` 字段保留、C4 已过滤）。【源码】`config.py` `ledger_ttl_days=180`、`sqlite_adapter.py` `SQLiteLedger.scan_expired`/`delete`/`recent`（`deleted_at IS NULL`）。
- **F4 契约**：每 20 轮与 F1 一起触发；幂等（结果只跟 `now` 有关）；失败隔离（按阶段 try/except，单阶段失败警告跳过继续）；可审计（decay_report 返回各阶段 id 列表，写入快照）。【源码】`persistence.py` `F4_apply_decay`；【源码】`tests/test_persistence.py` `test_F4_idempotent`/`test_F4_partial_failure_isolated`/`test_F4_access_resets_skips_decay`。

**与 openPA 对照**：openPA 的 freshness 是**打分衰减**（`0.5^(ageHours/halfLifeHours)`，fact 168h / episode 24h），**只影响排序、不物理删除**；identity 不衰减。intersoulligence 是**物理遗忘**（分阶段降级 + TTL 删除）。【源码】openPA `packages/core/src/memory/injector.ts`（freshness 计算）、`docs/decisions/ADR-002-layered-memory-injection.md` 决策 2/3。【推断】openPA 目前无「记忆无限增长」的清理机制，intersoulligence 的分阶段遗忘是可借鉴的生命周期补全（见 §3.1）。

### 2.3 人格设计

#### 2.3.1 persona schema（字段、声明式程度）

声明文件 `data/persona_schema.yaml`（**YAML**，人写创作态）。【源码】`data/persona_schema.yaml`；【文档】`ARCHITECTURE.md` §13.4（ADR-3：创作 YAML / 传输 JSON / 查询态 DB / 长文本 markdown）。

| 块 | 字段（只引结构，不摘录人格叙述内容） | 证据 |
|---|---|---|
| **Layer 0.1 核心身份** | `identity`：`name` / `identity_id` / `self_description` / `origin` / `core_traits`（列表） | 【源码】`data/persona_schema.yaml` `layer0.identity`；【文档】`ARCHITECTURE.md` §3.1 |
| **Layer 0.2 价值内核** | `value_kernel`：`inviolable_beliefs`（列表）/ `inviolable_refusals`（列表）/ `judgment_principles`（列表） | 【源码】`data/persona_schema.yaml` `layer0.value_kernel`；【文档】`ARCHITECTURE.md` §3.2 |
| **Layer 0.3 场景变体** | `scenarios[]`：`name` / `inherits_from_value_kernel` / `priority_subset` / `discriminator{signals,tone_target}` / `identity_anchor` / `voice_tone` / `self_check_policy` | 【源码】`data/persona_schema.yaml` `layer0.scenarios`；`schema_loader.py` `A4_get_available_scenarios` |
| **Layer 1 表达** | `voice{sentence_length,punctuation_style,word_choice,format_rules}` / `catchphrases[]` / `trigger_phrases[]` / `addressing{default,intimacy_progression,forbidden_terms,self_reference}` / `aside{format,frequency,content_style,max_per_turn}` / `transition{transition_phrases,small_actions,node_markers}` | 【源码】`data/persona_schema.yaml` `layer1`；【文档】`ARCHITECTURE.md` §5 |
| **Layer 1.5 阶段信号** | `stage_signal{format,rules,valid_stages,notes}` | 【源码】`data/persona_schema.yaml` `stage_signal` |
| **场景自检 prompt** | `scenario_self_check{initial,ongoing}`（instruction / output_format / available_scenarios） | 【源码】`data/persona_schema.yaml` `scenario_self_check` |

**声明式程度**：Layer 0/1 **完全声明式 YAML**（结构化字段，非自由 prompt 字符串）；Layer 2 是运行时数据（SQLite）。【推断】这比 openPA 的 `PersonaConfig.systemPrompt`（**单段人设叙述字符串**）更结构化——intersoulligence 把「谁 / 价值 / 场景 / 语气 / 口头禅 / 称呼」拆成独立字段，openPA 把它们揉进一段 systemPrompt 叙述 + 结构化 memoryPolicy/capabilities。

#### 2.3.2 校验机制

- **无独立零依赖校验器**：校验**散落在加载接口与组装器**——
  - `schema_loader._load_raw`：YAML 损坏 → ValueError；顶层非 mapping → ValueError。【源码】`schema_loader.py` `_load_raw`。
  - `A3_get_value_kernel`：价值内核为空 / 无 `inviolable_beliefs` → **ValueError 拒绝加载整个人格模块**。【源码】`schema_loader.py` `A3_get_value_kernel`。
  - `build_system_prompt`：必填字段缺失 → ValueError（`identity.name` / `value_kernel.inviolable_beliefs` / `scenarios` 非空 / `layer1.voice`）。【源码】`harness.py` `build_system_prompt`。
  - `A11_load_persona_overlay`：overlay 顶层出现 PROTECTED 键（`FORBIDDEN_KEYS = {layer0,identity,value_kernel,scenarios,identity_anchors}`）→ ValueError 拒绝加载。【源码】`overlay.py` `A11_load_persona_overlay`/`FORBIDDEN_KEYS`。
  - 写入侧：D8（2d 伦理校验）/ D9（2b field-mode 强制）。【源码】`memory_write.py`。
- **依赖 yaml.safe_load**，非 JSON Schema 校验；无「缺省字段按默认值补齐」机制（缺失即拒绝或警告）。【源码】`schema_loader.py`（`yaml.safe_load`）。
- **与 openPA 对照**：openPA 有**独立手写零依赖校验器** `validatePersonaConfig`（`packages/core/src/persona.ts`），非法拒绝启动 + 明确错误，**缺省 memoryPolicy/injection 子字段按契约默认值补齐**（`DEFAULT_INJECTION`），给出但非法一律拒绝。【源码】openPA `persona.ts` `validatePersonaConfig`/`validateInjection`；`docs/decisions/ADR-003-persona-engine-decoupling.md` 决策 4。【推断】openPA 的校验更集中、更「契约化」（默认补齐 + 明确拒绝），intersoulligence 的校验更分散、偏「加载即校验」；此处 openPA 已领先，无需反向采纳。

#### 2.3.3 人格与引擎 / 模型的绑定方式

- **模块不含引擎字段**：persona.yaml 只有 Layer 0/1 声明，无 LLM / engine / model 字段；LLM 由宿主 work agent 提供。人格模块自身 v1/v2 **不调 LLM**（Scribe/Librarian/E1 全规则化，LLM 经挂点留位）。【源码】`data/persona_schema.yaml`（无引擎字段）、`scribe.py`/`librarian.py`/`self_check.py`（规则实现）。
- **无显式 EngineBinding / 对照实验**：解耦靠 MCP 进程边界（人格模块独立进程，work agent 加载），**没有** openPA 式的 `EngineBinding`（engineId + modelId + params）独立结构，**没有**「只改 EngineBinding、人格与记忆行为不变」的对照实验机制。【源码】intersoulligence 无 EngineBinding 对应物；openPA `docs/drafts/M1-interface-contracts.md` §7 `EngineBinding`、`ADR-003` 决策 2/3。
- **「换模型不换人」的显式机制**：【推断】intersoulligence **架构上隐含**成立（换 work agent 的 LLM 不改 persona.yaml，人格声明与记忆独立持久），但**无显式演示 / 验证机制**；openPA 的 M5 对照实验（CLI `/engine` 切换演示人格不变）是更显式的论点验证。此处 openPA 已领先。
- **跨 agent 装载一致性**：Layer 0/1/2 内容在不同 work agent 必须完全一致，仅激活场景与表达微调可差异化；v1 不做跨 agent 共享，一致性（H1/H2）顺延 v3，载体为 persona bundle。【文档】`ARCHITECTURE.md` §9.4、§13.1。

#### 2.3.4 运行时加载与切换

- **加载**：启动时 A1-A9 一次性加载（`schema_loader` 模块级缓存 `_LOADED_SCHEMA`，同路径缓存命中）；`Harness.init` 加载 schema + A11 overlay + F2 快照恢复。【源码】`schema_loader.py` `_load_raw`（缓存）、`harness.py` `init`。
- **场景切换**（Layer 0.3，运行时）：LLM 经 `emit_scenario_check` 结构化 tool call 发信号 → B2 解析 → B4 白名单校验 → 写 `harness.current_scenario`；切换权完全放权 LLM，harness 不拦截选择，无效 target 保持当前场景。【源码】`harness.py` `process_turn`/`_extract_emit_signals`、`signal_parser.py` `B2_parse_scenario_check`/`B4_validate_scenario_check`、`mcp_server/server.py`（emit 同步 live harness）。
- **阶段切换**（Layer 1.5）：`emit_stage_transition(to,confidence)` → B1 解析 → B3 长窗口违规率降档校验 → G1 spawn plan subagent。【源码】`signal_parser.py` `B1`/`B3`、`scheduler.py` `G1_spawn_plan_subagent`。
- **人格切换**：【文档】v1/v2 **未实现多人格管理**（A5/A10 顺延 v3）；换人格 = 换 persona_schema.yaml 路径 / 模块版本升级。**Layer 0 改动只能走模块版本升级，不属运行时机制**。【文档】`ARCHITECTURE.md` §3、§13.1。
- **人格演化**（v2 M4，非切换）：2d 自评（affected_layer=Layer 1）→ `overlay.append_2d_adjustment` 机写 `persona.overlay.yaml` → A11 启动加载（PROTECTED 键拒绝）→ `build_system_prompt` 合成「演化调整」段。persona.yaml 本体不动，overlay 只承载 Layer 1。【源码】`overlay.py` `append_2d_adjustment`/`A11_load_persona_overlay`/`render_prompt_section`、`harness.py` `process_turn`（D6 成功后挂钩 overlay）。

#### 2.3.5 人格对 prompt 组装的影响路径

- **硬组装**（v1.1）：`Harness.build_system_prompt()` 从 yaml 拼装——Layer 0.1 核心身份 → Layer 0.2 价值内核（不可改写）→ Layer 0.3 场景变体（含 discriminator 判定特征）→ Layer 1 表达规范（voice/catchphrases/addressing/aside）→ **overlay 演化调整段**（`render_prompt_section`）→ 工具说明 + 结构化信号约束。LLM 永远看到「被封装好的人格」，人格从软约束变硬控制；必填缺失 → ValueError。【源码】`harness.py` `build_system_prompt`、`overlay.py` `render_prompt_section`；【文档】`ARCHITECTURE.md` §10.5。
- **对外出口**：`persona_get_system_prompt` MCP 工具返回组装结果，work agent 启动时调一次作为人格硬约束来源（不在 opencode 配置写死人格）。【源码】`mcp_server/server.py` `persona_get_system_prompt_tool`、`mcp_server/tools/system_prompt.py`。
- **记忆注入路径**（与人格组装分离）：`inject_recall` 返回 C5 标记 + C6 改写后的记录，由 work agent 注入；语态改写由 harness 完成，不允许人格自行改写。【源码】`harness.py` `inject_recall`、`memory_recall.py` `C6_rewrite_voice`。
- **与 openPA 对照**：openPA `loop.ts` 的 system 消息 = `persona.systemPrompt + renderMemoryBlock(selection)`（单段叙述 + 记忆块拼接）。【源码】openPA `packages/core/src/loop.ts`（`systemContent`）、`memory/injector.ts` `renderMemoryBlock`。【推断】intersoulligence 的 prompt 是**多段结构化硬组装**（身份/价值/场景/表达/演化/工具约束分段），openPA 是**单段叙述 + 记忆块**；前者更可审查、调试页更易分段展示，但后者更简洁、与冻结的单字符串 systemPrompt 一致。

### 2.4 已知设计-实现差异与待决项（intersoulligence 侧）

【文档】`ARCHITECTURE.md` §12.2、§13.7、`REPORT-v2.md`：

- 长窗口违规率：Wiki 设计存 2b judgment，实现随 F1 快照落盘（`short_window_violation_rate`）、F2 恢复。
- 信号通道：Wiki 文本协议标记，实现 emit_* 结构化 tool call（文本解析保留为兼容回退）。
- 2d 衰减：Wiki 软删留痕，实现物理 DELETE（`deleted_at` 保留、C4 过滤）。
- EmbeddingProvider：设计本地小模型（1B-7B 量化），实现 HashingEmbeddingProvider（弱语义，真模型留端口）。
- 向量检索：设计 sqlite-vec 虚表，实现纯 Python 暴力余弦（性能债记账）。
- Scribe/Librarian：设计 LLM 提取/聚类，实现规则起步（`extract_fn`/`cluster_fn` 挂点）。
- overlay：设计 Layer 1 字段覆盖，实现 `layer1_overrides`（结构化深合并）+ `adjustments`（2d 文字指令渲染为 prompt 段）——**prompt 级演化，非 yaml 字段改写**，效果取决于 LLM 遵循度。
- persona bundle（§13.4）：**未实施**（随 v3 H1/H2）。
- **待用户意见 5 项**（`REPORT-v2.md`）：① Scribe known_entities 来源；② 默认注入 HashingEmbeddingProvider；③ overlay 演化强度（prompt 级 vs 字段级强约束）；④ 语义检索性能升级时机；⑤ 覆盖率 92%。

【推断】这些差异说明 intersoulligence 的「语义召回 / 演化 / 提取」目前是**规则化最小机制 + LLM 挂点**，真 LLM 链路验证延后（与 openPA M1 用 FakeEmbedder/echo 离线确定性验证、真实接入留 M3 的思路相通）。

---

## 3. openPA 视角观察

> 对照基准（openPA 已冻结）：契约 v0.2.1（`docs/drafts/M1-interface-contracts.md` §1/§7/§8）、ADR-002 v1.2.0（分层记忆 + D1 降级）、ADR-003（人格-引擎解耦）、`packages/core/src/persona.ts`（校验器）、`memory/injector.ts`（注入器）、`memory/embeddingQueue.ts`（嵌入队列）、`tools.ts`（memory.write）。M1 已验收（187 测试全绿）。M3 = 分层记忆真实接入，M5 = 人格解耦 + 对照实验 + 调试页。【源码】openPA `Progress.md` 当前阶段。

### 3.1 可借鉴点

| # | intersoulligence 设计 | openPA 如何采纳 | 落点 | 版本动作 |
|---|---|---|---|---|
| **J1** | **C5 recall permission 三档**（cite/cautious/associate-only，按通道 + 年龄 + 语义单路封顶）【源码】`memory_recall.py` `_compute_permission` | 给注入的 fact/episode 加**置信度标注**：`renderMemoryBlock` 按 permission 渲染不同口吻（cite 直陈 / cautious「我好像记得」/ associate-only 不陈述仅内部参考），让人格知道「该不该把这条当事实说出口」。可复用 openPA 现有信号：similarity=0（降级/未向量化）+ freshness 年龄 + 是否仅向量命中 | **M3** | 需 ADR-002 修订 + 契约 §8 扩展（`memory.scored`/`selected` payload 或渲染约定）→ **MINOR** |
| **J2** | **F4 分阶段物理遗忘**（cooling → 删向量 → 清空内容 → TTL；access 重置；2b/2c 不 TTL）【源码】`persistence.py` `F4_apply_decay` | 补 openPA **记忆生命周期**：目前只有 freshness 打分衰减、无物理清理，长期记忆无限增长。可借鉴「分阶段降级 + access 重置 + 稳定层不 TTL」：episode 短 TTL、fact 长 TTL / 不 TTL、identity 永不衰减（已对齐）。需 `MemoryItem` 加 status / 衰减字段 | **M3 候选 / 二期** | 需 ADR-002 新决策 + 契约 §1 `MemoryItem`/`StorageAdapter` 扩展 → **MINOR/MAJOR**（形状变化） |
| **J3** | **2c confidence 只增 + freshness 独立**（稳定判断不因时间消失，freshness 只控注入优先级）【源码】`sqlite_adapter.py` `upsert_from_cluster`；【文档】`ARCHITECTURE.md` §7.3 | 给 openPA 打分引入**稳定性维度**：长期事实的「置信度」只增不减，与 freshness（新鲜度）解耦，避免「三个月没提就不记得偏好」。可在三项打分外加 stability 项，或让 fact 半衰期远长于 episode | **M3** | **与冻结三项打分公式冲突**（ADR-002 决策 3）→ 需公式修订 **MAJOR**；或仅调 halfLifeHours 默认值（人格配置内，无契约变化） |
| **J4** | **C6 语态分离**（第三人称存储 / 第一人称注入，harness 改写不让人格自改）【源码】`memory_recall.py` `C6_rewrite_voice`；【文档】`ARCHITECTURE.md` §9.2 | **事实存储与人格表达解耦**：记忆 content 以中性第三人称存储，注入时按人格语态改写。强化「换模型不换人」——事实层不随人格语气漂移。可作 `renderMemoryBlock` 增强 + 写入约定 | **M3/M5** | 渲染层增强可不动打分公式；若约定写入语态需契约 §8 注记 → **PATCH/MINOR** |
| **J5** | **Layer 0 PROTECTED + 运行时不可改写**（价值内核空拒绝加载；2d 触碰 PROTECTED 拒绝；overlay PROTECTED 键拒绝）【源码】`schema_loader.py` `A3`、`memory_write.py` `D8`、`overlay.py` `FORBIDDEN_KEYS` | **身份保护纪律**：openPA identity 层已恒注入不衰减，可进一步显式声明「identity / 人格核心运行时不可被记忆写入或演化改写」，`memory.write` 对 identity 层加保护校验 | **M5** | ADR-003 澄清 + 可能 `tools.ts` identity 写入守卫 → **PATCH**（行为收紧，形状不变） |
| **J6** | **F3 会话总结三路落点**（2a episode + 2b 画像 + markdown 投影，永不产 2d）【源码】`persistence.py` `F3_persist_session_summary` | openPA episode 层目前靠 `memory.write` 显式写，无**会话末自动 consolidation**。可借鉴「会话结束 → 总结 → episode 沉淀」，作为 M3/M4 的 episode 生成路径 | **M3/M4 候选** | 需契约（新内核行为或工具）→ **MINOR**；或归二期自动抽取 |
| **J7** | **Scribe 规则提取起步 + extract_fn LLM 挂点**（渐进式自动抽取，零 LLM 可单测）【源码】`scribe.py` `extract_entries` | openPA 自动抽取已明确留二期（ADR-002 决策 11）。intersoulligence 的「规则起步 + LLM 挂点」是二期落地的**具体渐进路径参考** | **二期** | 无（已 defer）；二期需 ADR-002 新决策 |
| **J8** | **build_system_prompt 多段结构化硬组装**（身份/价值/场景/表达/演化/工具约束分段）【源码】`harness.py` `build_system_prompt` | openPA 调试页（M5）可借鉴**分段展示人格 prompt**，提升可审查性；或把 systemPrompt 从单段叙述演进为结构化段 | **M5 候选** | 调试页展示无契约变化；若改 PersonaConfig 结构 → 契约 §7 schemaVersion bump **MAJOR**（与冻结单字符串冲突） |
| **J9** | **persona bundle manifest.layer0_hash「同一人格」数学证明**（哈希只覆盖 PROTECTED 层，改记忆/表达不破坏校验）【文档】`ARCHITECTURE.md` §13.4（未实施） | M5 对照实验可借鉴**「人格核心哈希不变」断言**：换 EngineBinding 前后 persona 核心哈希一致，作为「换模型不换人」的可验证锚点 | **M5** | 测试/演示设计，无契约变化 → **无** |

### 3.2 冲突点（与 openPA 已冻结契约 / ADR 的差异）

| # | 冲突 | intersoulligence 做法 | openPA 冻结约束 | 改动代价 |
|---|---|---|---|---|
| **C1** | **检索排序取向** | 双路召回 + permission 三档 + timestamp/confidence 排序，**无加权打分公式** | ADR-002 决策 3：relevance/similarity/freshness **三项加权 score**（冻结） | 不能替换打分公式；只能在其上**叠加** permission 标注（J1）。反向采纳排序 = 推翻招牌一 |
| **C2** | **注入预算** | `inject_recall` 返回全部标记记录，**无 maxItems/maxChars**，宿主决定注入 | 契约 §8：`maxItems`/`maxChars` **双预算截断**（冻结，默认 8/1200） | 不能采纳「无预算」；openPA 内核确定性取舍是招牌，必须保留 |
| **C3** | **identity 载体** | Layer 0 IDENTITY 在 **persona.yaml 声明**，硬组装进 system_prompt | 契约 §1：`MemoryLayer = identity/fact/episode`，identity 是**记忆层**（恒注入不占预算） | 不能把 identity 移出记忆层；两者「身份恒注入」理念相通但载体不同（J5 只借保护纪律，不借载体） |
| **C4** | **人格格式** | **YAML**（`yaml.safe_load`） | 契约 §7 + 开放问题 3 定案：**JSON** + 零依赖校验 | 不能采纳 YAML；JSON 是冻结决策 |
| **C5** | **人格 schema 结构** | 结构化 Layer 0/1 多字段（identity/value_kernel/scenarios/voice/catchphrases…） | 契约 §7：`systemPrompt` **单段叙述字符串** + memoryPolicy/capabilities | 改结构化 = schemaVersion bump + ADR-003 修订（**MAJOR**）；M5 候选，需灰子拍板（J8） |
| **C6** | **引擎绑定机制** | 架构级隐含解耦（MCP 边界），**无显式 EngineBinding / 对照实验** | ADR-003 决策 2/3：显式 `EngineBinding` + M5 对照实验 | openPA 已领先；反向采纳隐含解耦会**削弱** M5 可演示性，不采纳 |
| **C7** | **自动抽取时机** | Scribe **每轮自动提取**写 2a | ADR-002 决策 11 + 开放问题 5：一期**仅 memory.write**，自动抽取二期 | 现在采纳 Scribe = 违反冻结；必须留二期（J7） |
| **C8** | **平台耦合** | harness 直接用 Python stdlib（pathlib/sqlite3/os.environ/datetime.now） | 契约 §0.1：内核**纯 TS 平台无关**，时间经 ClockAdapter | 代码不可搬，只借设计；StorageBackend 端口思路可印证 openPA 适配器（见 §3.4） |
| **C9** | **物理遗忘 vs 打分衰减** | F4 物理删除 / 清空 content | ADR-002：freshness 只衰减打分，**无物理删除**；identity 不衰减 | 引入物理遗忘 = ADR-002 新决策 + MemoryItem 形状变化（J2，MINOR/MAJOR） |

### 3.3 不适用点（架构差异导致无法直接搬）

| # | intersoulligence 设计 | 为何不适用 openPA |
|---|---|---|
| **N1** | **MCP server 5 工具面 / stdio transport** | openPA 是**进程内内核 + 适配器**，不是被外部 work agent 加载的 MCP server；内核 own loop，无 MCP 工具面。【源码】openPA `loop.ts` vs intersoulligence `mcp_server/server.py` |
| **N2** | **grill/plan/build 三环节 + 阶段切换信号（Layer 1.5，G1/G4 spawn plan subagent）** | 这是 intersoulligence 作为**编程协作 work agent 人格**的产品形态（opencode）；openPA 是 personal assistant，单 agent loop（maxSteps 16-24），无 plan subagent 调度。【文档】`ARCHITECTURE.md` §10.2；openPA `Progress.md` 决策 20 |
| **N3** | **场景价值变体 chatbot_mode/work_agent_mode + 场景自检信号协议** | 产品特定（心理咨询师在陪伴与工作间切换）；openPA personal assistant 无此双场景设计。可借「场景」概念但具体 chatbot/work 分裂不适用。【文档】`ARCHITECTURE.md` §4 |
| **N4** | **E1 价值自检 refusals（不假装真人 / 不参与第三方负面情绪放大 / 不参与技术决策）** | 人机恋 / 心理咨询产品特定；**「不参与技术决策」直接与 openPA 私人助理（帮用户做事）定位矛盾**。自适应自检频率机制可作二期参考，但具体 refusal 内容不适用。【源码】`self_check.py` `DEFAULT_REFUSAL_PATTERNS` |
| **N5** | **2d 自我成长账本 / 人格自述演化（第一人称「我变了因为 X」）** | 「AI 伴侣人格成长」产品哲学；openPA 人格是**静态配置**（对照实验要求人格恒定），一期无人格自演化。overlay 演化留二期 roadmap。【文档】`ARCHITECTURE.md` §7.4；openPA `ADR-003` |
| **N6** | **Python / SQLite / uv 技术栈** | openPA 是 TS / IndexedDB / pnpm；代码不可搬，只借设计模式。【文档】`PRD.md` §4 vs openPA 契约 §9 |
| **N7** | **persona bundle / .isoul / 跨 agent 可移植（H1/H2，未实施）** | openPA 人格是随仓库分发的 JSON 文件，单 agent app，一期无跨 agent 带走需求。但 layer0_hash「同一人格」证明思路可借给 M5 对照实验（J9）。【文档】`ARCHITECTURE.md` §13.4 |
| **N8** | **语态分离作为硬规则（C6 harness 强制改写）** |  tied 到人机恋「情绪污染事实」顾虑；openPA 可借**原则**（J4）但严格语态强制是产品特定，不必照搬 harness 强制改写机制 |

### 3.4 对照印证（openPA 已领先 / 独立趋同处，无需反向采纳）

- **存储抽象独立趋同**：intersoulligence v2 ADR-2 `StorageBackend` Port/Adapter（五仓储 + EmbeddingProvider 独立，SQLite 参考实现，仓储只收发 dict 不透传 SQL）与 openPA `StorageAdapter`/`VectorIndexAdapter`/`ModelAdapter.embed` 分离**思路一致**——存储只存取不打分、向量索引只机械检索、打分在内核。【源码】intersoulligence `storage/base.py`；openPA 契约 §1/§1.5、ADR-002 决策 6/7。【推断】这是两个项目独立得出的相同架构判断，印证 openPA 适配器划分的合理性。
- **openPA 已领先处**（intersoulligence 没有或更弱）：
  1. **独立零依赖校验器** `validatePersonaConfig`（默认补齐 + 明确拒绝）vs intersoulligence 散落加载校验。【源码】openPA `persona.ts`。
  2. **显式 EngineBinding + 对照实验**（换模型不换人可演示）vs intersoulligence 架构级隐含解耦。【源码】openPA 契约 §7、ADR-003。
  3. **三项确定性打分 + 双预算 + 三事件可复现**（`memory.candidates→scored→selected`）vs intersoulligence 无加权公式 / 无预算 / 无注入事件流。【源码】openPA `injector.ts`。
  4. **纯 TS 平台无关内核 + ClockAdapter 注入时间** vs intersoulligence Python stdlib 直依赖。【源码】openPA 契约 §0.1。
  5. **嵌入队列批量 ≤20 + 内容哈希缓存 + Float32Array + syncIndex 重建 + D1 降级不抛穿** vs intersoulligence 写入即同步生成向量、无队列 / 无缓存 / 无降级分流（语义路故障仅警告降级精确路）。【源码】openPA `embeddingQueue.ts`、`injector.ts` `emitAdapterFailure`；intersoulligence `sqlite_adapter.py` `_store_vector`、`memory_recall.py` `C1_recall_2a`。
- 【推断】openPA 在「内核确定性、可观测、可契约测试、平台无关」上比 intersoulligence 更彻底；intersoulligence 在「记忆生命周期（物理遗忘）、召回置信度标注、语态分离、人格结构化声明」上更细致。两者互补，借鉴应取后者补前者，而非反向。

---

## 4. 建议采纳清单（按 M3/M5 分组，标注版本动作）

> 原则：只借「补 openPA 短板」的设计，不推翻冻结招牌；凡动契约 / ADR / 打分公式 / schema 形状者标版本动作并待灰子拍板；纯渲染 / 测试 / 演示 / 纪律澄清者标低代价。

### 4.1 M3（分层记忆真实接入）

| 编号 | 采纳项 | 具体动作 | 版本动作 | 优先级 |
|---|---|---|---|---|
| **M3-a** | J1 recall permission 三档 → 注入置信度标注 | `renderMemoryBlock` 按 cite/cautious/associate-only 渲染口吻；判定输入复用 similarity=0 + freshness 年龄 + 是否仅向量命中；`memory.scored`/`selected` payload 可加 permission 字段 | **需** ADR-002 修订 + 契约 §8 扩展（MINOR） | 高（直接强化招牌一「可解释注入」） |
| **M3-b** | J4 语态分离 → 事实存储 / 人格表达解耦 | 写入约定中性第三人称 content；`renderMemoryBlock` 注入时按人格语态改写（渲染层，不动打分） | 渲染增强**无**契约变化；写入语态约定需契约 §8 注记（PATCH） | 中 |
| **M3-c** | J3 稳定性维度（confidence 只增 + freshness 独立） | **方案一（低代价）**：仅调 fact 半衰期默认值远长于 episode（人格配置内，无契约变化）；**方案二（高代价）**：三项打分加 stability 项（推翻冻结公式） | 方案一**无**；方案二**需** ADR-002 公式修订（MAJOR） | 中（建议先方案一，方案二待拍板） |
| **M3-d** | J2 分阶段物理遗忘 → 记忆生命周期 | episode 短 TTL / fact 长 TTL 或不 TTL / identity 永不衰减；`MemoryItem` 加 status；access 重置；衰减失败隔离 | **需** ADR-002 新决策 + 契约 §1 形状扩展（MINOR/MAJOR） | 中（可 M3 候选或二期，待拍板） |
| **M3-e** | J6 F3 会话总结 → episode consolidation | 会话末总结沉淀 episode（新内核行为或工具） | **需**契约（MINOR）；或归二期自动抽取 | 低（M3/M4 候选） |
| **M3-f** | 工程纪律印证（非采纳） | 写入保原子 / 衰减保失败隔离、时间戳写入侧单一入口、方言移植点显式化——印证 openPA 现有 ClockAdapter / emitAdapterFailure 纪律 | **无** | 参考 |

### 4.2 M5（人格解耦 + 对照实验 + 调试页）

| 编号 | 采纳项 | 具体动作 | 版本动作 | 优先级 |
|---|---|---|---|---|
| **M5-a** | J9 「同一人格」哈希断言 → 对照实验锚点 | 换 EngineBinding 前后断言 persona 核心哈希不变，作为「换模型不换人」可验证证据（测试/演示设计） | **无**（不动契约） | 高（直接强化招牌二） |
| **M5-b** | J5 PROTECTED 身份保护纪律 | 显式声明 identity / 人格核心运行时不可被记忆写入或演化改写；`memory.write` 对 identity 层加保护校验 | ADR-003 澄清 + `tools.ts` 守卫（PATCH，行为收紧形状不变） | 中 |
| **M5-c** | J8 调试页分段展示人格 prompt | 调试页把 system prompt 按身份/价值/表达/记忆分段展示（借鉴 build_system_prompt 分段），提升可审查性 | **无**（纯调试页展示） | 中 |
| **M5-d** | J8 PersonaConfig 结构化演进（候选） | 把单段 systemPrompt 演进为结构化 Layer 0/1 段（identity/values/expression） | **需**契约 §7 schemaVersion bump + ADR-003 修订（MAJOR，与冻结单字符串冲突） | 低（待灰子拍板，建议二期） |

### 4.3 二期 / roadmap 参考（不在 M3/M5）

| 编号 | 采纳项 | 说明 | 版本动作 |
|---|---|---|---|
| **P2-a** | J7 Scribe 自动抽取（规则起步 + LLM 挂点） | openPA 自动抽取已 defer 二期；intersoulligence 渐进路径作落地参考 | 二期需 ADR-002 新决策 |
| **P2-b** | N5 overlay 人格演化（2d→Layer 1） | 人格表达层可演化 + PROTECTED 守卫 + 可审计可回滚；openPA 一期人格静态，二期 roadmap | 二期需 ADR-003 修订 |
| **P2-c** | N4 自适应价值自检频率 | 违规率滑动窗口 + 抽检/全检/降级三档；openPA 二期人格稳定性守卫参考（具体 refusal 内容不适用） | 二期需新 ADR |
| **P2-d** | J2 物理遗忘（若 M3 未纳入） | 记忆生命周期补全，长期「能长期活着」 | 需 ADR-002 + 契约 §1 |

---

## 5. 待灰子拍板项

> 以下每项含：描述 / 来源 / 作用范围 / 建议方向。拍板前不动冻结契约 / ADR / 源码。

| # | 待决项 | 描述与来源 | 作用范围 | 建议方向 |
|---|---|---|---|---|
| **D-I1** | **M3 是否纳入 recall permission 三档（J1/M3-a）** | intersoulligence C5 给每条召回事实打 cite/cautious/associate-only 置信度标签，防「把联想当事实说出口」。openPA 注入目前统一渲染，无置信度口吻。来源：`memory_recall.py` `_compute_permission` | 契约 §8（`memory.scored`/`selected` payload 或渲染约定）、ADR-002、`injector.ts` `renderMemoryBlock` | **建议纳入 M3**（MINOR）：复用现有 similarity=0 + freshness + 仅向量命中信号判定 permission，渲染层加口吻；强化招牌一「可解释注入」。若不改 payload 仅改渲染，可降为 PATCH |
| **D-I2** | **物理遗忘是否进一期（J2/M3-d）** | openPA 目前只有 freshness 打分衰减、无物理清理，记忆无限增长。intersoulligence F4 分阶段遗忘（cooling→删向量→清空→TTL）+ access 重置 + 稳定层不 TTL。来源：`persistence.py` `F4_apply_decay` | ADR-002 新决策、契约 §1 `MemoryItem`（status 字段）/`StorageAdapter`、`injector.ts` | **建议 M3 候选或二期**：若进 M3 需 MemoryItem 形状扩展（MINOR/MAJOR）；identity 永不衰减已对齐。需权衡「重启记得上次的事」验收与物理清理的边界 |
| **D-I3** | **稳定性维度如何引入（J3/M3-c）** | intersoulligence 2c confidence 只增 + freshness 独立，长期偏好不因久未提及而消失。openPA 三项打分 freshness 半衰期会让久未提及的 fact 降权。来源：`ARCHITECTURE.md` §7.3、`sqlite_adapter.py` `upsert_from_cluster` | ADR-002 决策 3（冻结打分公式）、人格配置 halfLifeHours | **建议先低代价方案**：调 fact 半衰期默认值远长于 episode（人格配置内，无契约变化）；**加 stability 打分项 = 推翻冻结公式（MAJOR），建议二期或明确拍板后再动** |
| **D-I4** | **PersonaConfig 是否结构化演进（J8/M5-d）** | intersoulligence 人格是结构化 Layer 0/1 多字段 YAML；openPA 是单段 systemPrompt 叙述字符串 JSON（冻结 §7）。结构化更可审查、调试页更易分段，但改 schema 形状。来源：`data/persona_schema.yaml`、`harness.py` `build_system_prompt` | 契约 §7（schemaVersion 1→2）、ADR-003、`persona.ts` 校验器 | **建议 M5 先做调试页分段展示（无契约变化，M5-c）；PersonaConfig 结构化演进（MAJOR）建议二期或待明确拍板**，避免冲击冻结单字符串与对照实验 |
| **D-I5** | **语态分离是否作写入约定（J4/M3-b）** | intersoulligence 第三人称存储 / 第一人称注入，harness 强制改写。openPA 可借原则解耦事实与人格表达，但是否约定写入语态、是否渲染层改写需定。来源：`memory_recall.py` `C6_rewrite_voice` | 契约 §8 注记、`injector.ts` `renderMemoryBlock`、`tools.ts` memory.write 约定 | **建议渲染层增强（无契约变化）优先**；写入语态作软约定（PATCH 注记），不照搬 harness 强制改写（N8） |
| **D-I6** | **身份保护纪律是否显式化（J5/M5-b）** | intersoulligence Layer 0 PROTECTED 运行时不可改写（A3 拒绝加载 / D8 拒绝写入 / overlay FORBIDDEN_KEYS）。openPA identity 恒注入但是否显式禁止运行时改写 identity 需定。来源：`schema_loader.py` `A3`、`overlay.py` `FORBIDDEN_KEYS` | ADR-003 澄清、`tools.ts` memory.write identity 守卫 | **建议纳入 M5**（PATCH，行为收紧形状不变）：显式声明 identity / 人格核心运行时不可被记忆写入改写，强化招牌二「人格恒定」 |
| **D-I7** | **F3 会话总结是否进 M3/M4（J6/M3-e）** | intersoulligence 会话末 F3 三路落点沉淀 episode。openPA episode 目前靠 memory.write 显式写，无自动 consolidation。来源：`persistence.py` `F3_persist_session_summary` | 契约（新内核行为或工具）、ADR-002 | **建议 M3/M4 候选或归二期自动抽取**：若进一期需契约 MINOR；与「一期仅 memory.write」冻结决策（C7）有张力，需明确是否破例 |
| **D-I8** | **人格演化（overlay/2d）是否入二期 roadmap（P2-b）** | intersoulligence 2d→Layer 1 overlay 演化（机写、PROTECTED 守卫、可审计可回滚）。openPA 一期人格静态（对照实验要求恒定）。来源：`overlay.py`、`ARCHITECTURE.md` §13.5 | 二期 ADR-003 修订、roadmap | **建议记入二期 roadmap**，一期不做；与招牌二「换模型不换人」的恒定人格前提需协调（演化只动表达层、核心 PROTECTED） |

---

## 附：调研覆盖与红线遵守声明

- **intersoulligence 侧已读**：`ARCHITECTURE.md`（全 781 行）、`PRD.md` §4-§7（工程栈 / schema / 接口映射 / 工具签名）、`README.md`、`REPORT-v2.md`（全）；`persona_runtime/` 全部源码（config / storage{base,sqlite_adapter,embedding,file_snapshot} / schema_loader / signal_parser / memory_recall / memory_write / self_check / persistence / scribe / librarian / overlay / scheduler / harness / __init__）；`mcp_server/`（server + tools{layer0,layer1,layer2,runtime,system_prompt}）；`data/persona_schema.yaml`（只引结构）；`tests/` 测试函数名清单 + `test_memory_lifecycle.py` 全文；`demo/run.py`。
- **openPA 侧已读（只读）**：`Progress.md`、`docs/decisions/ADR-002-layered-memory-injection.md`、`ADR-003-persona-engine-decoupling.md`、`docs/drafts/M1-interface-contracts.md` §0/§1/§1.5/§7/§8/§9/§10/§11、`packages/core/src/persona.ts`、`memory/injector.ts`、`memory/embeddingQueue.ts`、`tools.ts`、`text.ts`、`loop.ts`（grep 关键段）、`docs/references/{rikkahub,tokendance-oauth}.md`（体例参考）。
- **红线遵守**：intersoulligence 仓库未改任何文件、未做 git 操作；openPA 侧仅写本文件（`docs/references/intersoulligence-memory-persona.md`），契约 / ADR / 源码 / Progress.md / to_be_answered.md 未动；两仓库均未做任何 git 操作；未读未搬 secrets（.env/.credentials/.secrets/cookies/token）；遇人格声明与测试夹具只引结构 / 函数名，未摘录个人叙述内容；未发需凭据的网络请求，无 web 调研。
- **本文不构成决策**：§4 采纳清单与 §5 待拍板项均为建议，任何契约 / ADR / 源码改动须走既有评审流程（灰子拍板）。