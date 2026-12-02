<!--AIGC: {"Label":"1","ContentProducer":"Alice-Miyang","ProduceID":"alice-doc-20261201125742-d38ed0bb","ReservedCode1":"null","ContentPropagator":"Alice-Miyang","PropagateID":"alice-doc-20261201125742-d38ed0bb","ReservedCode2":"null"}-->
（人工智能生成）

# ADR-002：分层记忆与注入策略

- 状态：accepted（2026-12-01 灰子审定，随 M1 契约 v0.2.0 冻结；**开放问题 7/10 挂起**：embedding 实测与向量落地档位待灰子调研，接口与打分语义冻结不变，M1 以 FakeEmbedder 离线实现）
- 日期：2026-12-01
- 修订：2026-12-01 v1.1.0（第一阶段接入向量检索，打分由两项扩为三项；新增 `VectorIndexAdapter`）；2026-12-02 v1.2.0（D1：嵌入路径失败降级不抛穿 loop——可恢复错误走 `notice`、其余走 `error`，`select` 降级纯关键词检索，失败批次重排；打分公式与 loop 流程不变）；2026-12-02 v1.2.1（PATCH 注记：灰子 F1 批示——一期维持暴力余弦、不引向量数据库；二期计划尝试 ObjectBox（Kotlin 侧实现 + Bridge `vector.*` 路线，见 [objectbox.md](../references/objectbox.md)）；决策 7 与打分 / 接口语义不变）

## 背景

全量回灌历史记忆会撑爆上下文、稀释当前任务，且让「agent 记得什么」不可解释。招牌一要回答的是「它记得什么、此刻想起什么」：记忆分层存储，注入按相关度与新鲜度取舍，且取舍过程必须可观察、可复现——这是面试讲解的核心材料，也是「换模型记忆行为不变」论点的记忆侧证据。

原方案（v1.0.0）第一阶段仅做关键词重叠召回，把 embedding 推到第二阶段。现在确认 TokenDance 网关提供 `qwen3.7-text-embedding`（OpenAI Embeddings 兼容协议），遂提前接入。与 RikkaHub 的路线对照，这是一条更彻底的划法：RikkaHub 靠文件清单 + 模型自主按需读（模型驱动），openPA 靠内核确定性打分（内核驱动）。

## 决策

1. 三层记忆：`identity`（身份）/ `fact`（事实）/ `episode`（情境），分开存储。
2. identity 层体量小、恒注入、不衰减——身份不随时间褪色；fact / episode 层打分取舍。
3. 确定性打分公式，三项加权：

```
relevance(item, query) = |keywords(item) ∩ keywords(query)| / max(1, |keywords(query)|)
similarity(item, query) = cosine(embedding(item), embedding(query))
freshness(item)        = 0.5 ^ (ageHours / halfLifeHours[item.layer])
score = w_relevance * relevance + w_similarity * similarity + w_freshness * freshness
```

权重与半衰期来自人格配置 `memoryPolicy.injection`；三项权重和为 1。中文 query 无分词器时 relevance 回落字符 bigram 重叠。

4. 检索阶段用混合策略：关键词取 top-k 与向量取 top-k，取并集后按上述公式精排，再在 `maxItems` + `maxChars` 双预算内截断；命中项更新 `lastAccessedAt`。第一阶段用字符预算而非 token，保持平台无关。
5. 全过程发事件：`memory.candidates → memory.scored → memory.selected`；注入取舍必须能仅凭这三个事件复现（M3 验收）。`memory.scored` 的 payload 需单项给出三项分值与最终 score。
6. 存储适配器只存取不打分；向量索引适配器只做机械检索；打分与取舍在内核 `MemoryInjector`。
7. 向量层独立抽象：`VectorIndexAdapter`（`upsert / search / remove`），不与 `StorageAdapter` 合并。换索引实现（暴力余弦 → HNSW → sqlite-vec）不改记忆行为。
8. 嵌入模型钉死 `qwen3.7-text-embedding@1024`：模型名与维度绑成字符串标记写入每条记忆，索引重建的判据是字符串比较。维度变更即全量重建。
9. 嵌入调用批量且带缓存：维护未向量化队列，攒够 20 条或空闲触发，单次上限 20 条需切块；以内容哈希为缓存键，仅 `content` 变化才重算。
10. 向量落盘用 `Float32Array`（IndexedDB structured clone 对类型化数组按二进制存储；`number[]` 在序列化时膨胀 8–10 倍）。
11. 第一阶段记忆写入仅经内置工具 `memory.write`（模型 / 用户显式触发）；自动抽取留第二阶段。
12. 契约测试用 `FakeEmbedder`（确定性哈希造向量）保证注入取舍可复现，与 echo 引擎同一套路。

## 2026-12-02 修订（D1）：嵌入路径失败降级

背景：`embed` 路径（查询嵌入 / turn 末 `flush` / 启动 `syncIndex`）原无兜底。真实引擎未绑定时 `embed` 抛 `auth_required` 会直接穿过 `run()`：无 `notice`、无 `turn.finished`、转录不落检查点，违反 M1 契约 §0.4 与 §10.9。2026-12-02 灰子批示定为**降级不抛穿**（语义同时记入契约 v0.2.1 §8）。版本动作 v1.2.0（MINOR：新增失败路径决策，打分公式与接口形状不变）。

决策（D1）：

1. **不抛穿 loop**：三处嵌入失败一律在调用点降级处理，`run()` 正常收尾。
2. **分流**：可恢复错误码（`auth_required` / `top_up_balance` / `api_key_quota`）→ `notice` 事件（延续 ADR-004 决策 10「可恢复失败不进错误通道」）；其它错误 → `error` 事件。
3. **select 降级**：向量检索失败时本次注入降级为**纯关键词检索**，该次 `similarity` 记 0——即既有「未向量化的记忆 similarity 记 0（不惩罚，等待嵌入完成）」语义向「嵌入失败」的延伸，三项打分公式与权重不变。
4. **重排**：失败的嵌入批次**重新入队**，等待下次 `flush` 重试；不丢数据，队列语义（批量 ≤20 / 空闲触发 / 内容哈希缓存）不变。
5. **loop 流程不动**：工具轮、检查点、收尾与事件词表均不变；本决策只改失败路径的兜底与事件分流。

与既有决策的一致性：打分公式（决策 3）、混合检索并集（决策 4）、事件三件套（决策 5）、模型 + 维度字符串比较（决策 8）、批量与缓存（决策 9）均不变。实现侧（`injector` / `loop`）并行修复，`acceptance/m1.test.ts` 的 `it.fails` 用例在修复落地后转正，不在本 ADR 范围内。**开放问题 7 / 10 仍挂起**，接口与打分语义冻结不变，M1 以 FakeEmbedder 离线实现。

## 后果

- 得到：注入可解释、可契约测试（FakeClock 推进验证衰减、FakeEmbedder 制造确定性相似度）；换模型 / 换存储 / 换索引记忆行为不变；调试页有现成的可视化素材；召回从词面匹配升级到语义匹配。
- 付出：嵌入调用产生费用与延迟；写入路径需要队列与缓存；维度与模型一旦变更需全量重建索引。
- 放弃：第一阶段不做 token 级精确预算；不做自动记忆抽取。不引向量数据库——万条 × 1024 维暴力余弦在 JS 中为十毫秒量级，接口按向量库形状设计即可，实现留待规模增长后替换。**（2026-12-02 灰子 F1 批示，v1.2.1 注记：一期维持暴力余弦；二期尝试 ObjectBox——唯一可行路线为 Kotlin 侧实现 + Bridge `vector.*`（无 JS/TS 运行时），引入时须走契约 MINOR + ADR-001/002 修订并接受原生实现不进 TS 契约门，详见 [objectbox.md](../references/objectbox.md) §4/§9；另据调研，当前真正瓶颈是 injector 每轮全量载入而非余弦计算，二期评估时应先解决搬运问题。）**
