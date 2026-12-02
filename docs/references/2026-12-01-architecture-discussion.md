<!--AIGC: {"Label":"1","ContentProducer":"Alice-Miyang","ProduceID":"alice-doc-20261201125358-94bc3245","ReservedCode1":"null","ContentPropagator":"Alice-Miyang","PropagateID":"alice-doc-20261201125358-94bc3245","ReservedCode2":"null"}-->
（人工智能生成）

# 2026-12-01 架构讨论纪要：参照 RikkaHub 的取舍

> 版本 v1.0.0 ｜ 2026-12-01 ｜ 参与：Greyz & Alice
>
> **本文档角色**：一次架构讨论的事实记录。结论已分别落入 ADR-004、ADR-001/002 修订、M1 契约 Rev v0.2 与 plan/Progress；本文只保留推导过程、撤回记录与待确认项，供后续追溯「为什么不是另一种做法」。
> 参考材料：[rikkahub.md](rikkahub.md)（RikkaHub 调研，AGPL-3.0，仅思路参考）。

## 一、参照对象与取舍边界

RikkaHub 是原生 Android 的 LLM 客户端（Kotlin + Compose，13 个 Gradle 模块），能力覆盖多供应商对话、文件式记忆、MCP/Skills、proot 工作区、Phone Use、媒体生成。

openPA 只借鉴其**架构切分方式**，不复制代码（AGPL-3.0 传染性 + 上游不接受 PR）。判断标准仍是 plan.md 定下的「第一读者是面试官，取舍标准是能不能被讲出来」。

## 二、决策链（按讨论顺序）

### 1. 模型接入：从多供应商到单一出口

RikkaHub 的 provider 层包含一个 `Provider` 抽象、五个实现、sealed class 配置体系、多 key 轮换、按 host 字符串 switch 的方言适配、models.dev 目录同步。

openPA 全部砍掉，换成**单一出口 TokenDance**（`https://tokendance.space/gateway/v1`，OpenAI Chat Completions 兼容）。

- 砍掉：多供应商抽象、方言适配、多 key 轮换、模型目录同步。
- 保留：凭据管理（绑定、失效、吊销）、错误语义映射。
- 收益：`ModelAdapter` 退化为标准 Chat Completions 客户端，工具调用走 function calling，无方言分支。

### 2. 账号形态：用户绑自己的账号（推翻中继方案）

讨论中途曾采用「Cloudflare Worker 中继 + 作者 token」方案，随后被 Greyz 定为**用户绑定自己的 TokenDance 账号**，中继方案整体撤回。

- 双途径：手填 API Key + OAuth 式授权。
- 中继撤回理由：用户自带账号后，中继失去藏密钥这个主要价值，只留下多一层信任、多一份运维、多一个可被拖垮的组件。
- 平台限流：用户维度 500 RPM / Key 维度 500 RPM，两个叠加生效；私人助理场景碰不到，不需要中继记账。

### 3. 凭据形态：OAuth 产出的也是 API Key

TokenDance 的「OAuth 式授权」实为 **Authorization Code + S256 PKCE 换取一把 API Key**（`POST /portal/api/v1/auth/keys`），不产出 access/refresh token，不存在刷新循环。

- 两条途径的最终产物同构，`Credential` 类型不含过期与刷新字段。
- 授权码有效期 10 分钟，仅可交换一次。
- 支持 headless 模式（不带 `callback_url`，用户粘贴授权码），必须 S256 PKCE。
- 本地应用可用 HTTP 回环回调（文档示例 `http://127.0.0.1:51423/callback`）。

落地顺序：M3 先做手填 API Key；headless 粘贴模式有余量再做；回环回调推 M4。

### 4. 请求发起位置：Kotlin 侧，不是 WebView

WebView 加载本地资源时 origin 为 `null` 或自定义域，向 TokenDance 携带 `Authorization` 头的 POST 会触发预检并被 CORS 拦截。故网络请求下沉到 Kotlin 侧（OkHttp），TS 内核经 Bridge 调用。

- 连带结论：CORS 问题整体消失，无需 TokenDance 开 CORS。
- 连带结论：密钥只活在 Kotlin 侧加密存储，WebView 侧永远不接触明文。
- TokenDance 官方要求「在桌面和移动应用中使用系统密钥链」，且明示不要存入 localStorage / sessionStorage / IndexedDB / 非 HttpOnly Cookie，与本决定一致。

### 5. 错误语义：采用平台标准响应头

失败响应头 `TokenDance-Recovery-Action` 有三个值，内核据此分流：

| 响应头 | 含义 | 处置 |
|---|---|---|
| `top_up_balance` | 用户余额不足，原 Key 仍有效 | 提示充值，属可恢复失败，走状态消息 |
| `reauthorize_api_key` | Key 无效/禁用/过期/总额度用尽 | 引导重新授权，走错误通道 |
| `api_key_quota` | 日/周/月额度用尽 | 提示等重置或重新授权，属可恢复失败 |

内核侧错误码收敛为 `auth_required`（未绑定）与 `auth_invalid`（需重新授权）两个。

### 6. 能力裁剪：砍 Phone Use 与媒体生成

- **Phone Use 整体移除**。它连带 Android 无障碍服务、`MANAGE_EXTERNAL_STORAGE`、`REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`、以及 github/play 双渠道分源集机制（Play 不允许无障碍做自动化）。移除后上架路径畅通。
- **生图与生视频整体移除**，`mediagen` 类模块不建。
- **多模态输入与图像输出分开判断**：图像输出移除；用户上传图片给模型识别属输入侧能力，去留待定（不在本次拍板范围）。

### 7. 文档解析：采用第三方

RikkaHub 自研 PDF 解析器是原生 Kotlin 生态缺库所致。openPA 内核运行在 WebView（TS 环境），pdf.js（Apache-2.0）与 mammoth.js（BSD）可直接用。

- 包成 `DocumentAdapter.extract()`，不在内核直接 import，换库不动内核。
- 代价：包体（pdf.js 压缩后约 1MB）、许可证需在 README 标注。
- 另有一条替代路径可后续评估：TokenDance 提供智谱文档解析与 DeepSeek OCR 协议，可把解析放到网关上，代价是文件外传与费用。

### 8. 记忆：接入向量检索（招牌一升级）

模型选定 `qwen3.7-text-embedding`（TokenDance 网关，OpenAI Embeddings 兼容协议）。

| 项 | 值 | 依据 |
|---|---|---|
| 可选维度 | 256 / 512 / 768 / **1024（默认）** / 1536 / 2048 / 2560 | 官方文档 |
| 单条输入上限 | 128,000 tokens | 官方文档 |
| 批量上限 | **20 条 / 次** | 官方文档 |
| 不对称检索 | `text_type` 区分 query / document，约 1–5% 提升 | 官方文档 |

**钉死 1024 维**，理由：
- 存储：Float32 下每条 4KB，五千条约 20MB；2560 维翻倍而记忆文本本身短，收益边际小。
- 精度：官方建议高精度取 1536/2048、受限取 768 以下，1024 为默认折中位。
- 变更：维度变化必须全量重建索引，故模型与维度绑成字符串标记（`qwen3.7-text-embedding@1024`）写入每条记忆，判定逻辑为字符串比较。

**实现约束**：
- 向量以 `Float32Array` 落盘。IndexedDB structured clone 对类型化数组按二进制存储；写成 `number[]` 会在序列化时膨胀 8–10 倍。
- 写入路径批量：维护未向量化队列，攒够 20 条或空闲触发，超 20 切块。
- 内容哈希做缓存键，仅 `content` 变化才重算，避免重复计费。
- 第一阶段不引向量数据库：万条 × 1024 维的暴力余弦在 JS 中为十毫秒量级。接口按向量库形状设计，实现先用 IndexedDB + 暴力余弦。
- 契约测试用 `FakeEmbedder`（确定性哈希造向量）保证注入取舍可复现，与 echo 引擎同一套路。

**打分公式改为三项**：`score = w_relevance × 关键词重叠 + w_similarity × 余弦相似度 + w_freshness × 新鲜度`；检索阶段关键词与向量各取 top-k 后取并集。

### 9. Agent Loop：借鉴范围

吸收：
- maxSteps 上限（RikkaHub 默认 256 过松，openPA 取 16–24）。
- 工具错误永不抛穿 loop，转错误文本回注让模型继续推理。
- 重试仅针对网络错误、指数退避；先判定用户取消再判重试。
- 一次运行只产出一条助手消息，usage 与耗时按步累加。
- 每轮工具执行后落检查点，防进程被杀丢整轮。
- 钩子边界取四个：`beforeModel / afterModel / beforeTool / afterTool`。
- 单会话单任务槽，并发 turn 直接拒绝或排队。

不吸收：
- 流式输出（M1 非流式）。
- 收件箱插队与运行时通知（私人助理用不上）。
- 中途压缩检查点（属第二阶段的上下文预算管理）。

可选增强：`ToolSpec.needsApproval`，让写日历、建闹钟这类有副作用的工具先征询。

## 三、撤回记录

| 曾经采用 | 被推翻原因 | 现结论 |
|---|---|---|
| Cloudflare Worker 中继 + 作者 token | 用户自带账号，中继失去核心价值 | 直接打 TokenDance，去程从 Kotlin 侧发 |
| `Credential` 含 `expiresAt` 与 refresh 循环 | OAuth 实为换成 API Key，无 token 刷新 | 仅保留 `source / label / boundAt` |
| Bridge 方法 `auth.poll`（设备码轮询） | 平台不提供设备码流程 | 删除，改为 headless 粘贴与回环两种 |
| 错误码 `relay_denied` / `relay_rate_limited` | 中继方案撤回 | 收敛为 `auth_required` / `auth_invalid` |
| 「砍掉整个 provider 层」 | 表述过宽，凭据管理仍需保留 | 砍多供应商与方言适配，保留凭据生命周期 |

## 四、待确认项

1. **embedding 模型的实测**：实时模型目录 `https://tokendance.space/gateway/v1/models` 与 `models.md` 的协议对照表中均未出现 embedding 类模型，但文档存在 OpenAI Embeddings 协议页。需实测确认网关是否放行该模型。
2. **维度参数名**：OpenAI 侧为 `dimensions`，DashScope 原生为 `dimension`。网关透传哪个需实测（发一条 `dimension(s)=512` 看返回向量长度）。
3. **`text_type` 是否透传**：影响检索质量；不透明则退化为对称嵌入，可用但精度下降。
4. **多模态输入（用户上传图片）是否保留**：未拍板。
5. **OAuth 落地档位**：headless 粘贴是否进 M3，还是整体推 M4。

## 五、对里程碑的影响

- M1 冻结清单从五个接口扩到六个（新增 `VectorIndexAdapter`），Bridge 方法表新增网络与授权方法。契约改动面较大，已同步至 Rev v0.2。
- 契约测试新增：`FakeEmbedder` 下的混合打分可复现性。
- M3 工作量上升（向量化、批量队列、混合排序、缓存与重算）；对应收窄预案：关键词版先跑通验收，向量版在同里程碑内追加或顺延 M4，接口不变。
- 新增一次性硬成本：Kotlin 侧凭据加密存储与网络桥（原本在 WebView 侧不需要）。
