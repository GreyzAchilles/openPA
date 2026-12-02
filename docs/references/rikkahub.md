# RikkaHub 参考调研

> 版本 v0.1.0 ｜ 2026-12-01（UTC+8）｜ 作者：Alice（三线 subagent 调研 + 关键事实抽查核实）
>
> **调研对象**：本地克隆 `D:\GithubPlay\WorkSpace\rikkahub`（shallow depth 1，HEAD `6e709e0`，2026-12-01 "feat: gemini接口支持xhigh推理"）；上游 https://github.com/rikkahub/rikkahub 。
> **用途**：openPA（安卓 agent app，TS 内核 + Kotlin/WebView 壳）的架构与工程参考。本文只陈述事实与标注过的观察，不构成 openPA 的决策；采纳任何做法须走 plan.md / ADR 流程。
> **许可证警示**：RikkaHub 为 **AGPL-3.0**，且上游明示不接受 PR。**只作思路参考，不复制代码进 openPA**（AGPL 传染性会波及 openPA 的开源许可选择）。
>
> 文中路径均相对 rikkahub 仓库根；`app/…` 指 `app/src/main/java/me/rerere/rikkahub/…`，`ai/…` 指 `ai/src/main/java/me/rerere/ai/…`。标注「未确认」的条目是调研未覆盖处，引用前需自行核实。

| 版本 | 日期 | 作者 | 变更内容 |
|------|------|------|---------|
| v0.1.0 | 2026-12-01 | Alice | 初版：功能、架构、聊天/agent 管线、记忆、工具/MCP/Skills、Phone Use、AI SDK、构建运行方式全景调研 |

## 1. 项目概览

**RikkaHub 是一个原生 Android LLM 聊天客户端**，支持多供应商切换与智能体自定义，当前版本 **3.3.1（versionCode 198）**（`app/build.gradle.kts:29-30`）。

- 技术栈：Kotlin + Jetpack Compose（Material 3 Expressive）、Koin DI、Room + Preferences DataStore、OkHttp、kotlinx.serialization、Navigation 3、Coil。
- 设备要求：**Android 8.0+（minSdk 26）**，仅 **arm64-v8a / x86_64**（无 32 位 ARM）。
- 分发：官网 rikka-ai.com/download（推荐）、Google Play（`me.rerere.rikkahub`）、GitHub Release（`x.y.z` tag）与 `nightly` 每日构建 prerelease。
- 功能面（README + 源码核实）：多供应商聊天（OpenAI / Google / Anthropic + 自定义兼容端点 + ChatGPT/Grok 账号登录）、智能体自定义、**基于文件的记忆**、**MCP 与 Skills**、**proot Linux 工作区**、**Phone Use（AI 操控手机）**、媒体生成（图/视频）、Web 多端访问（手机当服务器）、多供应商搜索、TTS/ASR、AI 翻译、Markdown 渲染（代码高亮/公式/Mermaid）、Prompt 变量与注入（mode/lorebook）、SillyTavern 角色卡导入、二维码导入导出供应商配置。

## 2. 模块地图

Gradle 多模块（`settings.gradle.kts`），`build-logic` 为 included build，提供 2 个 convention plugin（`rikkahub.android.library` / `.compose`，统一 compileSdk 37 / minSdk 26 / Java 17）。

| 模块 | 职责 | 平台耦合度 |
|---|---|---|
| `app` | 主工程：UI、ViewModel、ChatService、工具组装、记忆、MCP、Phone Use、Web API 装配 | 深度 Android |
| `ai` | AI SDK：Provider 抽象、UIMessage、agent 循环、流合并、模型能力目录 | **分层**：core/ui/agent/registry/stream 纯 Kotlin；provider 实现绑 OkHttp；Manager/图片编码绑 Context（见 §10.5） |
| `search` | 搜索 SDK，20 家供应商 | OkHttp + Jsoup + QuickJS；设置描述为 Compose |
| `speech` | TTS（13 家）/ ASR（6 家） | 深度绑定 AudioRecord / TextToSpeech / ExoPlayer |
| `mediagen` | 图片/视频生成任务管线，6 家供应商 | 基本纯 Kotlin + OkHttp，无 Compose |
| `oauth` | 通用 OAuth 2.x 客户端 + Android 回调基础设施 | Ktor CIO 回环服务器、Custom Tabs、前台服务 |
| `document` | PDF/DOCX/PPTX/EPUB 解析（全自研，无第三方解析库） | 纯 JVM（Zip + XmlPullParser） |
| `workspace` | proot Linux / SSH 工作区，沙箱文件系统与 shell | NDK/CMake + 预编译 proot .so |
| `terminal` | termux terminal-emulator 源码副本（v0.118.0，包名保持 `com.termux.terminal`） | JNI PTY |
| `web` | 内嵌 Ktor web server，服务静态前端产物 | Ktor CIO |
| `ui` / `material3` / `common` | 复用 Compose 组件 / 颜色扩展 / 通用工具（含 SSE RealEventSource） | — |
| `app:baselineprofile` | Baseline Profile 生成（com.android.test） | 需连接设备 |
| `web-ui/`（非 Gradle 模块） | React SPA 前端，**pnpm** 管理，产物复制进 `web` 模块 resources | Node 22 + pnpm 11 |
| `tools/`（非 Gradle 模块） | i18n / trace CLI，**Bun** 运行时（与 web-ui 的 pnpm 是两套工具链） | — |

## 3. 聊天 / Agent 执行管线

### 3.1 一轮对话的完整链路

```
ChatVM.handleMessageSend()
  → ChatService.sendMessage()：消息进会话收件箱 session.inbox.enqueue()（支持运行时通知 Notice 插队）
  → dispatchInbox()：canStartNextTurn（任务槽空 && 无工具待审批）时取出
  → sendQueuedMessage()：加载/新建会话 → 取消上次中断的未完成工具 → 用户正则 → 消息落库
  → runTurn()：
      createContext()（ChatRequestFactory：解析 assistant/model/provider、读记忆文件、组装本轮全部工具）
      while(true):
        createAgent() → runAgent(request, hooks).collect { event }
          MessageUpdated → session.update（整轮助手消息 id 不变，覆盖式更新）→ StateFlow 推 UI
          每执行完一个工具且距上次 ≥30s → saveTurnCheckpoint() 中途落库（防进程被杀丢整轮）
        finishReason == Paused → compressMidTurn()（中途压缩）→ 再跑
      finally：finishGeneration()（取消/失败也保存已收内容）
      结束后并行：生成标题 / 聊天建议（快速模型）/ 记忆后台整理调度
```

关键文件：`app/service/ChatService.kt`、`app/service/ConversationSession.kt`、`ConversationSessionManager.kt`、`ConversationInbox.kt`、`app/data/ai/ChatRequestFactory.kt`。

### 3.2 会话状态机

- `ConversationSession` 是**内存中唯一权威**（`state: StateFlow<Conversation>`）：修改一律 `session.update { latest -> … }`（同步、只改内存），落库走 `flush()`（writeMutex 串行、同实例跳过）；禁止拿数据库读回的快照整体覆盖（AGENTS.md 明文约定）。
- `ConversationSessionManager`：id→session 注册表，引用计数 acquire/release，无引用且不在生成时 5s 后 flush 并回收；`incarnation` 计数检测会话被删除/替换。
- 每会话一个任务槽（生成与压缩共用）；生成期间 `ChatGenerationForegroundService`（DATA_SYNC 前台服务）保活。

### 3.3 AgentLoop（ai 模块，纯 Kotlin）

`ai/agent/Agent.kt` + `AgentLoop.kt`，`runAgent(AgentRequest, AgentHooks): Flow<AgentEvent>`：

- 循环：有未执行工具 → 审批门（`needsApproval` 命中标 Pending，整批等待，`AwaitingApproval` 结束；审批结果写回后再 run 即续跑）→ 按调用顺序逐个执行、每个执行完立即 emit；否则请求模型（`prepareStep` 钩子内做系统提示/裁剪/输入转换）→ 流式合并 → `finishStep` 输出转换 → steps++。
- **maxSteps 默认 256**（`Agent.kt:25`，已抽查核实）；一次运行只产出一条助手消息，usage/耗时按步累加。
- **工具错误不抛穿 loop**：捕获一切 Throwable（取消除外），转 `{"error": "[类名] message\n堆栈"}` 文本回传模型继续推理；空输出替换为 `(no output)"`。
- 重试 `withRetry`（`ai/agent/Retry.kt`）：`RetryPolicy.NETWORK` = 3 次、1s/2s/4s 指数退避、**只重试 IOException**；每次重试从本步起点重建 StreamChunkHandler（不把重试响应接在半截回复后）；先 `ensureActive()` 区分用户取消；流合并失败（StreamChunkHandlingException）不触发网络重试。
- 钩子：`prepareStep / previewStep（流式视觉转换，不写回）/ finishStep / pendingParts（Notice）/ shouldPause（中途压缩）`。
- 上游自带技术文档：`docs/references/chat-generation-pipeline.md`（rikkahub 仓库内唯一技术文档）。

### 3.4 持久化与分支

- Room：`app/data/db/AppDatabase.kt`、`dao/ConversationDAO.kt`、`dao/MessageNodeDAO.kt`；落库时清理不再引用的附件文件。
- 消息树：`MessageNode` 持多条候选 UIMessage + `selectIndex`，支持重新生成开分支与分支切换（`app/data/model/Conversation.kt`）。
- 重新生成：user 节点截断其后重跑；assistant 节点在该节点开新分支。

## 4. 工具系统

### 4.1 工具抽象与动态组装

`Tool`（`ai/core/Tool.kt`）：`name / description / parameters: () -> InputSchema / systemPrompt: (Model, List<UIMessage>) -> String / needsApproval: (JsonElement) -> Boolean / execute: suspend (JsonElement) -> List<UIMessagePart>`。**工具可携带自己的 system prompt 片段**（skills 清单、搜索引用格式等）；声明给模型的和可执行的是同一份列表。

每轮由 `ChatToolFactory.createTools()`（`app/data/ai/tools/ChatToolFactory.kt`）按助手/会话配置动态组装：

| 类别 | 开关 | 工具 |
|---|---|---|
| 记忆 | `enableMemory` | `memory_read / memory_write / memory_str_replace / memory_append / memory_delete / memory_list` |
| 搜索 | `enableWebSearch` 且模型无内置搜索 | `search_web`（+ 服务支持时 `scrape_web`） |
| 本地 | `localTools` 选项 | `eval_javascript`（QuickJS ES2020）、时间、剪贴板、TTS、`ask_user`（需审批，用户回答经审批状态回传）、屏幕使用时间、**日历查询/创建**、图表、`phone_use` |
| 历史对话 | `enableRecentChatsReference` | `recent_chats`、`conversation_search`（Room FTS，限当前助手） |
| Workspace | 绑定且 shell READY | `workspace_read_file / write_file / edit_file / shell / shell_output / shell_kill` |
| Skills | `enabledSkills` 非空 | `use_skill`（单工具 + 渐进加载，见 §4.3） |
| MCP | 助手绑定的启用服务器 | `mcp__{serverName}__{toolName}`（服务器名必须纯字母数字） |

**工具输出截断**：文本 >32KB 时全文存 `filesDir/tool_outputs/{uuid}.txt`，回传 4KB 预览 + 提示模型用 shell `cat/grep` 按需读（仅本地 rootfs 工作区可用时启用；`search_web` 豁免）。

### 4.2 MCP

- 官方 Kotlin SDK（`io.modelcontextprotocol.kotlin.sdk`）；**仅 SSE 与 Streamable HTTP 两种传输，无 stdio**（`app/data/ai/mcp/McpConfig.kt`）。
- 配置存 Preferences DataStore（`mcp_servers` JSON 键）；连接后 `listTools()` 同步工具清单回 settings，可逐工具开关与设置审批。
- `McpSessionRegistry`：每服务器连接状态机，settings 变化 reconcile、断线指数退避重连。
- `McpOAuthCoordinator`：OAuth 2.1（动态客户端注册、发现端点、loopback 回调 + Custom Tabs、token 刷新）。

### 4.3 Skills

- 用户技能 `filesDir/skills/`，内置技能从 assets 解压到 `filesDir/builtin_skills/`，同名用户覆盖内置；每技能一目录 + `SKILL.md`（YAML frontmatter：name/description）。
- 暴露方式（`tools/SkillsTools.kt`）：单个 `use_skill` 工具；其 systemPrompt 钩子注入 `<available_skills>` 清单（description 截断 1024、XML 转义防注入）；执行时返回 SKILL.md 正文或按 `path` 读技能目录内文件（防路径穿越）。**清单常驻、正文按需**的渐进加载。

## 5. 记忆系统（「基于文件的记忆」）

### 5.1 存储与格式

- 逻辑上每记忆库一组 Markdown 文件，**物理上存 Room 表 `MemoryFileEntity`**（assistantId, path, content, updatedAt），不是磁盘文件（`app/data/db/entity/MemoryFileEntity.kt`、`app/data/repository/MemoryRepository.kt`）。
- `MemoryFile`：frontmatter（name/title/description/aliases）+ 正文；`version` = 内容 SHA-256 前 12 位 hex；单文件上限 48KB；路径规范化（`/….md`，≤128 字符）。
- 归属：`Assistant.memoryId` = 助手 id，或 `useGlobalMemory` 时 `"__global__"`。
- 目录约定（prompt 强制，`app/data/ai/prompts/MemoryPrompts.kt`，已抽查核实）：`/profile.md`（用户是谁，<300 词）、`/preferences.md`（回复偏好）、`/topics/<domain>.md`、`/areas/<name>.md`、`/people/<name>.md`；条目带 `[stated]`（只记用户亲口说的）、`[[name]]` 互链。

### 5.2 写入：乐观锁 + 后台整理 agent

- 所有工具写带 `if_version`（新建传 `"new"`），冲突返回最新内容+版本让模型同轮合并重试；仓库内 Mutex 保证读-校验-写原子。
- **主对话默认不写**：system prompt 明确「对话中默认不写，后台自动整理；仅用户明确要求记住/忘记时本轮用工具写」。
- **后台整理**（`app/data/ai/MemoryConsolidator.kt`）：独立 `runAgent`（非流式，maxSteps=32），只带记忆工具（去掉 delete）+ 对话读/搜工具；输入 = 当前记忆库 + 各对话上次整理后新增轮次。模型选择：专用记忆模型 → 快速模型 → 对话模型（须支持工具）。预算：≤8 对话 × ≤12 轮 × 转录总长 60k 字符；进度按对话记库，只处理 7 天窗口。
- 调度（`MemoryConsolidationScheduler.kt`）：轮次结束后空闲 2 分钟 / 攒够 6 轮 / 离开对话 / 切后台 / 手动；按记忆库互斥；`MemoryDreamForegroundService` 保活。
- 内容守卫（`tools/MemoryContentGuard.kt`）：拒绝证件号、账号等敏感内容写入。

### 5.3 注入：三层（无 embedding）

`buildMemoryPrompt(files)`（MemoryPrompts.kt）注入 system prompt：

1. **全文常驻层**：`/profile.md` + `/preferences.md` 全文（带 version，可直接当 if_version 用）；
2. **清单层**：其余文件只给一行 `path | description | aliases | updated`；
3. **按需检索层**：模型按规则调 `memory_read`（一次 ≤20 路径）读正文。

**没有向量/嵌入检索**；检索靠 description 提示 + 模型自主读文件。

## 6. Assistant 与 Conversation（智能体自定义）

### 6.1 Assistant 字段（`app/data/model/Assistant.kt`）

模型与参数（chatModelId/temperature/topP/maxTokens/reasoningLevel/streamOutput/customHeaders/customBodies）、提示词（systemPrompt/Pebble messageTemplate/presetMessages）、上下文条数上限、记忆开关（enableMemory/useGlobalMemory/autoConsolidateMemory）、工具（localTools/enableWebSearch/mcpServers/workspaceId/enabledSkills/enableRecentChatsReference）、注入（modeInjectionIds/lorebookIds/时间提醒）、正则（USER/ASSISTANT 作用域、visualOnly）、外观杂项。

Prompt 注入模型：`ModeInjection`（开关触发）与 `RegexInjection`（关键词/正则触发，scanDepth/constantActive），公共字段 priority/position/injectDepth/role；位置含系统提示前后、对话开头、最新消息前、AT_DEPTH。`Lorebook` = 一组 RegexInjection（SillyTavern 兼容）。

### 6.2 ConversationConfig 快照机制

- 会话首次落库时从助手拍快照（`bindConfig`）：chatModelId / reasoningLevel / 搜索开关 / mcpServers / workspaceId / enabledSkills；此后聊天页对这些设置的修改**只写会话**，其余写回助手。
- 读取一律走 `Settings.getAssistantOf(conversation)` / `getChatModelOf(conversation)`（会话视角助手 = 存储助手 + 会话覆盖，过滤失效引用；固定模型被删则退回助手当前模型）。
- 设置整体以 JSON 字符串存 Preferences DataStore（`app/data/datastore/PreferencesStore.kt`）。

## 7. Message Transformer 管线

接口（`app/data/ai/transformers/Transformer.kt`）：`transform(ctx, messages)`，fold 顺序执行；Output 额外有 `visualTransform()`（流式期间仅视觉、不落库）与 `onGenerationFinish()`；只处理本步新增 part，避免正则叠加。挂接点在 ChatRequestFactory：输入转换每步请求前执行；输出转换分 preview（每 chunk）/ finish（每步结束）两通道。

**Input（按序）**：TimeReminder（间隔注入 `<time_reminder>`）→ PromptInjection（mode/lorebook 匹配定位）→ Placeholder（日期/电量等）→ DocumentAsPrompt（document 模块解析附件转文本块）→ Ocr（模型不支持图像时 OCR 转文字，LRU 缓存）→ Template（Pebble 渲染，用消息自身 createdAt 保证多次请求稳定、不破坏 prompt 缓存）→ WorkspaceReminder（shell 环境说明 + 读 AGENTS.md）。

**Output（按序）**：ThinkTag（`` 提取为 Reasoning part）→ Base64ImageToLocalFile → RegexOutput（助手正则）。

## 8. 上下文管理

三层机制，全部围绕「**保持请求前缀稳定以命中提示词缓存**」设计：

1. **条数阶梯裁剪**（`ai/ui/Message.kt` `limitContext`）：先丢弃最后一个压缩检查点之前的消息，再按 `contextMessageLimit` 做**滞回式**截断——保留条数落在 `[limit*0.5, limit)`，越过阈值才前进一大步（而非每轮滑一条）；`alignContextStart` 向前回退边界，不拆散 tool call/结果对。
2. **摘要压缩检查点**：阈值 `contextTokens >= model.contextLength * 0.8`（默认）；token 数来自 **provider 返回的 usage**（未发现本地 tokenizer）。压缩请求与正常对话**同一模型、同一套组装**，只末尾追加压缩指令；结果作为 `isContextCheckpoint=true` 的 user 节点插入，**原消息原样保留**供 UI，之后请求只发检查点+其后消息。支持手动 / 回复后自动 / 一轮中途（shouldPause 钩子）三种触发；同一条回复只自动压缩一次（防抖）。
3. **工具输出截断**（32KB→文件+4KB 预览，§4.1）与记忆整理转录预算（§5.2）。

## 9. Phone Use（AI 操控手机）

- **无障碍服务实现，仅 github 渠道**（`app/src/github/java/…/phoneuse/PhoneUseAccessibilityService.kt`；Play 版无实现——Play 不允许无障碍做自动化），要求 **Android 11+**（takeScreenshot / ACTION_IME_ENTER 为 API 30 接口）。
- 服务**不监听无障碍事件**，只在工具调用时按需动作：读屏（遍历可见窗口，提取 ≤150 个可交互/有文字元素）、`dispatchGesture`（点击 60ms / 长按 700ms / 滑动 350ms）、`ACTION_SET_TEXT` 输入、全局键（BACK/HOME/RECENTS）、`takeScreenshot`（长边 ≤1568 压 JPEG80）、后台 startActivity 打开应用。
- 暴露单个 `phone_use` 工具（`tools/local/PhoneUseTool.kt`），action：observe / screenshot / tap / long_press / swipe / scroll / type / press / open_app / list_apps / wait。坐标统一 **0–1000 网格**（截图缩放后像素坐标对不上）；优先按元素 index 定位；每个改变屏幕的动作后等 800ms 稳定并**直接带回新界面元素列表**。
- 前置要求：系统无障碍勾选 + 悬浮聊天窗开启（`canDrawOverlays`，用户必须能看见并随时停止）。
- 安全限制：支付/银行类 + 微信硬编码黑名单（不能打开/读/操作/截图）；本应用在前台时不可操作（防模型自己点工具审批）；不可逆操作前先问用户（工具描述约束）；会话内 Mutex 串行。

## 10. AI SDK 抽象（ai 模块）

### 10.1 Provider 接口与配置

`Provider<T : ProviderSetting>`（`ai/provider/Provider.kt`），**无状态设计**（setting 随调用传入）：`listModels / getQuota / generateText / streamText: Flow<StreamChunk> / generateEmbedding / generateImage / editImage`（后三者默认 error，支持的实现覆写）。

`ProviderSetting` 为 `@Serializable sealed class`，两大支：

- **ApiKey 支**（apiKey + baseUrl 可自填）：OpenAI（双 API：ChatCompletions / Responses，路径可改）、Google（含 Vertex AI 服务账号自签 JWT、Interactions API）、Claude（promptCaching、adaptive thinking、`pause_turn` 自动续轮 ≤5 次）。
- **Account 支**（**无 baseUrl/apiKey，地址写死在实现里**，注释明言防 token 被发到第三方地址）：ChatGPT（Codex 后端 responses）、Grok（api.x.ai Responses + CLI 代理目录合并）；凭据来自 OAuth 登录，401 时 OkHttp Authenticator 刷新一次重试。

`ProviderManager` 注册 openai / google / claude / chatgpt / grok 五实例，sealed when 分发。

**自定义 OpenAI-compatible 供应商**：不新增类型，复用 `ProviderSetting.OpenAI` 改 baseUrl；**方言适配靠 host 字符串 switch**（openrouter / dashscope / 火山 / 智谱 / moonshot / deepseek / siliconflow / mistral 等各自的推理参数格式），温度禁发靠模型 id token 匹配；多 key 轮换 `KeyRoulette`（随机 / LRU 持久化）。

### 10.2 统一消息与流式

- `UIMessage`（`ai/ui/Message.kt`）：role（SYSTEM/USER/ASSISTANT/TOOL，TOOL 为遗留角色已迁移合并）+ `parts: List<UIMessagePart>` + usage/lastUsage/stepCount/modelSnapshot/isContextCheckpoint 等。
- `UIMessagePart`（sealed）：Text / Image / Video / Audio / Document / Reasoning / **Tool**（客户端工具：input 原始 JSON + output parts + approvalState）/ **ServerTool**（服务端工具：只追踪不执行）/ Notice（运行时事件）。
- **part.metadata 类型安全 schema**（`MessageMetadata.kt`）：各家推理签名 / encryptedContent / thoughtSignature 等「原样回传」载体，序列化层 JsonObject、读写 `metadataAs<T>()`，各家互不干扰。
- `StreamChunk`：Text/Reasoning/ToolCall/Image 各 Start/Delta/End + Usage + Finish 等；`StreamChunkHandler` **有状态、每流一个实例**，按事件 id / toolCallId 定位合并，容忍交错与缺 Start；Finish 不保证到达，调用方负责收尾。
- **传输无关解码缝**：`provider/stream/SseEvent.kt` + `StreamChunkDecoder` 接口（注释明言可在 OkHttp/Ktor 间复用）；五家协议各有 decoder；JVM **轨迹回放测试** `StreamTraceReplayTest.kt`。
- 流式统一模式：`callbackFlow { OkHttp EventSourceListener → decoder → trySend }`，**缓冲必须 UNLIMITED**（trySend 缓冲满会静默丢 delta 导致回复缺字，issue #1295）。

### 10.3 请求参数与重试

`TextGenerationParams`：model / temperature / topP / maxTokens / tools / `ReasoningLevel`（OFF–MAX 七档，同时带 budgetTokens 与 effort 两种方言）/ customHeaders / customBody（递归深合并）/ sessionId。请求体全部 kotlinx `buildJsonObject` 手工构造。重试见 §3.3。

### 10.4 模型能力声明（无运行时探测）

`Model`：type（CHAT/IMAGE/EMBEDDING）、input/outputModalities、abilities（TOOL/REASONING）、内置工具开关、contextLength（默认 1M）。能力来源三层：**models.dev 目录**（多提供商记录多数投票合并，app 层每 4h ETag 更新）→ **内置 ~100 条 token 匹配规则**（ModelDsl 打分）→ **用户手动配置**。未发现发测试消息探测能力的机制。

### 10.5 平台无关边界（对 openPA 最重要的事实）

- **纯 Kotlin 包**（逐包 grep 核实无 android/androidx/okhttp import）：`ai/core`、`ai/ui`、`ai/agent`、`ai/registry`、`ai/provider/stream`。只依赖 kotlinx 三件套；43 个 JVM 测试文件覆盖。
- **但 ai 模块整体不是平台无关的**：`ProviderManager` 构造要 `android.content.Context`（图片编码缓存）；`ProviderSetting.description` 是 `@Composable () -> Unit`（配置模型内嵌 Compose UI，@Transient）；`FileEncoder` 用 Bitmap/ExifInterface；Provider 实现绑 OkHttp。
- 即：**平台无关边界实际划在「消息/循环/协议解码」层，而非整个 SDK 模块**。

## 11. 周边能力模块速览

- **search**（`search/…/SearchService.kt`）：20 家供应商（Bing 本地 Jsoup 抓结果页为默认、Exa/Tavily/Brave/SearXNG/Perplexity/智谱/豆包/秘塔/博查/Serper/Jina/Firecrawl/LinkUp/Ollama/DeepSeek/Grok 内置工具代搜/**Custom JS**——用户写 JS 函数在 QuickJS 沙箱执行）。参数 schema 直接复用 ai 模块 Tool 的 InputSchema；结果以 `search_web` 客户端工具 JSON 回传，description 内嵌引用协议 `[citation,domain](id)` 供 UI 渲染角标。另有独立路径：模型内置搜索（ServerTool part + UrlCitation）。
- **speech**：TTS 13 家（含 Android 系统 TTS），`Flow<AudioChunk>` → TextChunker 160 字符分片预取 → ExoPlayer 播放；ASR 6 家（OpenAI Realtime / DashScope / 火山走 WebSocket，MiMo / Step / DeepSeek 走 HTTP），录音统一 AudioRecord 裸 PCM，**无系统 SpeechRecognizer 实现**。
- **mediagen**：6 家供应商，`create/query` 任务模型（供应商不隐式轮询），Manager 层 5s 轮询 `Flow<MediaGenerationTask>`；每厂商×kind 静态能力声明表（支持参数/必需参数/首尾帧互斥等），不支持的公共字段提交前报错不静默忽略。
- **oauth**：通用 OAuth 2.x（PKCE、设备码、RFC 7591 动态注册）+ Ktor CIO 回环回调服务器（redirect host 用 localhost 而非 127.0.0.1，防 WAF 拦截）+ Custom Tabs + 前台服务保活。消费方：ChatGPT 账号（复用 Codex CLI client_id）、Grok（设备码）、MCP 服务器。
- **document**：PDF **自研解析器**（lexer/对象/滤镜/字体/CMap/加密全套）、DOCX/PPTX/EPUB 用 Zip + XmlPullParser；输出统一纯文本，经 DocumentAsPromptTransformer 包成 `<UploadFile>` 块注入。

## 12. Web 多端访问（手机当服务器）

- `web` 模块：Ktor 3.6.1 CIO，`startWebServer(port=8080)`，staticResources + SPA fallback；静态内容来自 `web/src/main/resources/static/`（随 APK 打包）。
- app 侧 `WebServerManager`：默认 8080；localhostOnly 绑 127.0.0.1，否则 0.0.0.0 + **JmDNS 注册 `rikkahub.local`**；`WebServerService`（specialUse 前台服务）运行，通知栏显示 URL；可选 JWT（访问密码派生密钥，TTL 30 天）；SSE 端点推设置/会话流。SDK 37+ 局域网模式需 `ACCESS_LOCAL_NETWORK` 权限。
- **web-ui**：React Router 7 SPA（ssr:false）+ React 19 + Vite 7 + Tailwind 4 + shadcn/ui + Zustand，**pnpm** 管理。
- **前端产物打包链路**：`pnpm run build` → `web-ui/build/client/` → `copy.ts` 复制到 `web/src/main/resources/static/` → 打进 APK。**Gradle `:web:preBuild` dependsOn `buildWebUi`（Exec 任务跑 pnpm run build，不跑 install）**→ 构建 app 强制要求本机 Node + pnpm 且 node_modules 已装好。
- 前端独立开发：`pnpm dev`（5173，/api 代理 localhost:8080）。注意 `web-ui/CLAUDE.md` 里的 `./gradlew :web:run` **不存在**（web 是 library 无 run 任务），勿照抄。

## 13. Workspace（proot Linux）与 Terminal

- 两类工作区（`workspace/…/Workspace.kt`）：**LOCAL**（本机 proot rootfs：文件读写 + 后台 shell + 终端）与 **SSH**（JSch 连远程：只给 read + shell，无写文件工具——SFTP 覆盖写断线会留残缺文件）。
- 目录：`filesDir/workspaces/<id>/` 下 `files/`（挂载为 rootfs 内 `/workspace`）、`linux/`（rootfs）、`tmp/`。
- **rootfs 运行时按需下载**（不随 APK）：默认 Ubuntu Base 24.04.3 arm64 tar.gz，可改任意 URL；自研 tar 解包（路径逃逸防护）→ `RootfsPatcher`（resolv.conf / hosts / locale / Android 进程 GID 写进 /etc/group）。
- **proot 二进制是预编译 .so 直接入库**（`workspace/src/main/jniLibs/*/libproot_exec.so`，上游来源未确认）；从 `nativeLibraryDir` 直接 exec（`useLegacyPackaging=true` 解压 .so）；`--root-id` 伪装 root，实际以 **app UID** 运行；全局挂载表 `/skills`（可写）、`/builtin_skills`、`/tool_outputs`、`/upload`（只读）。
- **沙箱边界 = Android 应用沙箱 + canonical path 校验（禁逃出 filesDir）+ 挂载表**；无 seccomp/namespace 级隔离；/dev /proc /sys 透传但文件工具显式拒绝。
- 工具审批默认：read/write/edit 免审批，**shell 需审批**；命令默认超时 30s，工具层上限 600s；后台命令日志在 rootfs `/tmp/rikkahub/background/`。
- **terminal**：termux-app `terminal-emulator` v0.118.0 源码副本（Apache-2.0），包名保持 `com.termux.terminal` 以与上游 `terminal-view` aar 二进制兼容；本地改动：`termux_pty.cpp`（16KB 页对齐）、`TerminalTransport` 抽象（LocalPty / SSH）、关终端杀整个进程组。

## 14. 构建与运行

### 14.1 工具链版本（`gradle/libs.versions.toml`、`gradle/wrapper/gradle-wrapper.properties`）

| 项 | 值 |
|---|---|
| Gradle | 9.6.0 |
| AGP | 9.4.0 |
| Kotlin | 2.4.21（Compose 编译器随 Kotlin） |
| Compose BOM | 2026.09.00（material3 1.5.0-rc01，MD3 Expressive） |
| Java | source/target 17；CI 运行 JVM 为 **JBR 21**（仓库未写明最低 JDK） |
| compileSdk / targetSdk | 37（AGP 9 新 DSL，minorApiLevel 2）/ 37 |
| minSdk | 26（web 模块 24） |
| NDK / CMake | 用到（workspace/terminal），CMake 3.22.1，NDK 版本未 pin（AGP 默认） |
| 前端 | Node 22 + pnpm 11（CI 版本）；tools/ 另用 Bun |
| Gradle 参数 | -Xmx8g、parallel、configuration-cache |

依赖仓库：google() / mavenCentral() / **jitpack.io**（含 `sqlite-android:-SNAPSHOT` 快照依赖，构建需联网拉快照，风险点）/ mavenLocal()。

### 14.2 渠道与构建硬依赖

- **flavors**（维度 distribution）：`github`（默认）/ `play`，共用 applicationId `me.rerere.rikkahub`（debug 加 `.debug` 后缀）。差异双层实现：`BuildConfig.IS_PLAY_STORE` 运行时开关 + **github 独有 source set**（`app/src/github/AndroidManifest.xml`：MANAGE_EXTERNAL_STORAGE、REQUEST_IGNORE_BATTERY_OPTIMIZATIONS、PhoneUseAccessibilityService，API 30+ 才启用）；play 无 source set。
- **`app/google-services.json` 构建必需，无 fallback**：google-services + crashlytics 插件无条件 apply，仓库不含该文件（gitignore），CI 从 secret 写入。任何变体（含 debug）都需自备（自建 Firebase 项目，包名匹配）。
- 签名：release 从根 `local.properties` 读 storeFile/storePassword/keyAlias/keyPassword 四 key，缺失则产物未签名；debug 用默认 debug key。
- Spotless + ktlint，`ratchetFrom("origin/master")`（本地需存在该 ref）。

### 14.3 命令与 CI

```bash
./gradlew assembleGithubDebug     # GitHub 渠道 Debug APK
./gradlew assembleGithubRelease   # GitHub Release / 每日构建 APK
./gradlew bundlePlayRelease       # Play AAB（与上一条分开跑，否则 APK 不拆 ABI）
./gradlew test                    # 全模块 JVM 单测
./gradlew lint
./gradlew spotlessApply / spotlessCheck
```

CI 仅 2 个 workflow（**不跑测试/lint**）：`daily-build.yml`（cron 每日两次 UTC 9/18，24h 无新提交跳过；JBR 21 + pnpm 11/Node 22，`pnpm install --frozen-lockfile` 后 assembleGithubRelease，发固定 tag `nightly` prerelease）；`release.yml`（push 纯数字 `x.y.z` tag 触发，**tag 必须等于 versionName** 否则失败；GitHub draft Release + Play Console draft 上传，均人工发布）。

### 14.4 开发者从零构建 checklist（摘要）

1. Android Studio + JBR 21；Android SDK API 37（minor 2）+ NDK + CMake 3.22.1。
2. Node 22 + pnpm 11；`web-ui/` 里 `pnpm install --frozen-lockfile`（Gradle 只 build 不 install）。
3. 自备 `app/google-services.json`（包名匹配 `me.rerere.rikkahub` / `.debug`）。
4. 网络可达 google / mavenCentral / jitpack（含快照）。
5. `./gradlew assembleGithubDebug` → adb install 到 Android 8.0+ arm64/x86_64 设备。
6. release 签名才需要 local.properties 四件套。
7. rootfs 无需预置——工作区 Linux 环境是 App 内运行时下载的。

普通用户：官网 APK / Play / GitHub nightly 直下。

## 15. 权限与前台服务清单

主 manifest（`app/src/main/AndroidManifest.xml`）：INTERNET、CAMERA、RECORD_AUDIO、WRITE_EXTERNAL_STORAGE(maxSdk 28)、POST_NOTIFICATIONS、POST_PROMOTED_NOTIFICATIONS、ACCESS_WIFI_STATE、CHANGE_WIFI_MULTICAST_STATE（mDNS）、FOREGROUND_SERVICE + DATA_SYNC + SPECIAL_USE、ACCESS_LOCAL_NETWORK（SDK 37）、PACKAGE_USAGE_STATS（屏幕时间）、**READ_CALENDAR、WRITE_CALENDAR**。github 渠道追加：MANAGE_EXTERNAL_STORAGE、REQUEST_IGNORE_BATTERY_OPTIMIZATIONS、无障碍服务。

前台服务 5 个：ChatGeneration（dataSync）、BackgroundShell（specialUse）、MediaCreation（dataSync）、MemoryDream（dataSync）、WebServer（specialUse）。

其他组件：FileProvider、**WorkspaceDocumentsProvider**（SAF，把工作区暴露给系统文件选择器）、RouteActivity（SEND/PROCESS_TEXT 分享入口 + 翻译/媒体创作自定义 action）、SafeModeActivity。`usesCleartextTraffic=true` + networkSecurityConfig（本地 HTTP/自定义端点需要）。

## 16. openPA 视角的观察（事实对照，非决策）

1. **平台无关内核**：rikkahub 的实际纯逻辑层是 `ai/core + ui + agent + registry + stream`（消息/循环/协议解码），SDK 其余部分绑 OkHttp/Context/Compose——印证「平台无关边界要刻意划、不会自然形成」。openPA 的 TS 内核 + 适配器层是更彻底的划法；rikkahub 的 `SseEvent/StreamChunkDecoder` 传输无关缝、`AgentHooks` 钩子边界、一套 JVM 测试 + 轨迹回放的做法可直接对照 M1 契约设计。
2. **记忆路线差异**：rikkahub = 文件清单 + **模型自主按需读** + 后台整理 agent（模型驱动）；openPA 招牌一 = 三层**确定性打分注入**（内核驱动）。两者不冲突：rikkahub 的 profile/preferences 全文常驻层与 openPA identity 恒注入同构；其「主对话默认不写 + 后台整理」与乐观锁版本机制是第二阶段自动抽取的现成参考；其 48KB 上限、内容守卫、`[stated]` 标记是低成本的工程细节。
3. **人格配置**：rikkahub 的 Assistant 是 PersonaConfig 的超集，但**含引擎字段**（chatModelId/temperature 等）——正是 openPA 招牌二要解耦掉的耦合；其 ConversationConfig「首次落库拍快照、会话级覆盖」机制对 openPA 的会话-人格绑定有参考价值。
4. **上下文管理**（openPA 第二阶段）：滞回裁剪、压缩检查点（原消息保留、请求前缀稳定命中 prompt 缓存）、压缩请求与正常请求同组装、工具输出 32KB 截断转文件，都是被真实 issue 打磨过的设计。
5. **设备能力**：rikkahub 第一批本地工具同样含日历（READ/WRITE_CALENDAR），与 openPA 第一批能力选型互证；Phone Use 的无障碍路线是 openPA 第二阶段候选，其安全设计（黑名单、本应用前台禁操作、悬浮窗可见性、动作后带回新屏幕）值得整段吸收。
6. **壳与打包**：rikkahub 是纯原生 Compose（无 WebView 壳），与 openPA 的 Kotlin+WebView 路线不同；但其「前端产物 pnpm build → copy 进 Android resources → 随 APK 打包」链路与 openPA「esbuild bundle → WebView assets」同构，Gradle Exec 挂 preBuild 的做法可参考。**教训**：google-services 插件无条件 apply 把可选服务变成构建硬依赖——openPA 的可选插件应条件 apply。
7. **渠道合规**：flavor source set（manifest/代码分源集）+ BuildConfig 双层裁剪，比单靠运行时开关干净（Play 版直接不带无障碍服务与全文件访问权限）。
8. **许可证**：AGPL-3.0。本文所有内容为思路参考；**不复制其代码**，openPA 实现须独立落笔。

## 17. 调研局限

- 本地克隆为 shallow（depth 1），无 tag 历史；版本以 `app/build.gradle.kts` 为准。
- 未执行任何构建；构建 checklist 中「推断」成分已在 §14 标注（JDK 最低版本、debug 签名行为等）。
- 未确认项：proot 预编译二进制上游来源、`tools/trace` 具体功能、Volcengine ASR 二进制协议细节、部分 TTS provider 内部流式分块行为、`Model.providerOverwrite` 消费位置。
- 调研方式：三个只读 subagent 分线（聊天管线 / AI SDK / 构建运行）+ lead 对 maxSteps、记忆目录约定、web-ui 构建挂接、版本号四项抽查核实。
