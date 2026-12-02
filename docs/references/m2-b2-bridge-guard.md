# M2 D 包报告：B2 修复 —— BridgeClient 消息防护

> 版本 v0.1.0 ｜ 2026-12-02 ｜ 执行者：m2-b2-bridge-guard（D 包）｜ 状态：已完成，自检全绿
>
> 依据：[M2 PRD §4 D 包](../drafts/M2-prd.md)（写域与交付）、[M1 接口契约 §6](../drafts/M1-interface-contracts.md)（Bridge 消息协议 v1，冻结形状）、`Progress.md` backlog B2（灰子已批示开发侧自行排期，建议 M2 壳联调前完成）。
>
> **契约零变更**：本次仅增加防御性入站校验，合法消息行为与 `BridgeMessage` 形状均未改动，不触发 ADR / 版本动作。

| 版本 | 日期 | 作者 | 变更内容 |
|------|------|------|---------|
| v0.1.0 | 2026-12-02 | m2-b2-bridge-guard | 初版：B2 防护语义表、实现要点、新增 10 用例清单、自检输出摘要、B2 关闭说明 |

## 1. 背景与问题

`Progress.md` backlog B2（低风险）：**`BridgeClient.handleMessage` 不校验 `v=1`，畸形消息可抛未捕获 TypeError**（典型路径：`ok:false` 但 `error` 缺失时读 `msg.error.code`；`res` 缺 `id` 时 `pending.get(undefined)` 后仍继续；`evt` 缺 `event` 时派发非字符串）。

后果：Kotlin 壳（B 包）在异常路径 / 协议版本漂移 / 未来壳升级时，一条畸形消息即可让 `window.__openpaOnBridgeMessage` 抛出未捕获异常，可能中断 WebView 事件循环或污染调用栈。M2 起 WebView 与 Kotlin 真机联调，该风险从理论变为现实，故在壳联调前修复（灰子批示排期）。

## 2. 目标与口径（lead 已定，本包严格执行）

1. JSON.parse 失败 → 静默忽略（保留现行为）。
2. 解析结果非对象 / `v !== 1` / `kind` 不是 `'res' | 'evt'` → 静默忽略。
3. `kind === 'res'`：`id` 非字符串 → 忽略；`ok === true` → 现行为（resolve `result`，缺失按 `undefined` resolve）；`ok === false` → 仅当 `error` 为对象且 `error.code` / `error.message` 均为字符串时 reject `AdapterError`（`retryable` 取 `error.retryable` 布尔，非布尔按缺省），否则静默忽略；`ok` 非布尔 → 忽略。
4. `kind === 'evt'`：`event` 非字符串 → 忽略；否则现行为（订阅者异常隔离保留）。
5. 合法消息行为与现状完全一致；既有 17 用例不得回退；超时 / pending 清理逻辑不动。
6. 口径与 Kotlin 壳（B 包并行实现）对齐：**畸形消息静默丢弃，绝不抛穿**。

## 3. 防护语义表（实现即契约）

| # | 输入情形 | 处理 | 在途 pending / 定时器 |
|---|---|---|---|
| 1 | `JSON.parse` 失败（非 JSON 文本） | 静默忽略 | 不变 |
| 2 | 解析结果非普通对象（数字 / 字符串 / `null` / 布尔 / 数组） | 静默忽略 | 不变 |
| 3 | `v !== 1`（如 `v=2`，或 `v` 缺失） | 静默忽略 | 不变 |
| 4 | `kind` 非 `'res'` / `'evt'`（含缺失、`'req'` 回灌、未知值） | 静默忽略 | 不变 |
| 5 | `res`：`id` 非字符串（缺失 / 数字 / `null`） | 静默忽略 | 不变 |
| 6 | `res`：`id` 无匹配在途请求 | 静默忽略（与现行为一致，迟到响应丢弃） | 不变 |
| 7 | `res`：`ok` 非布尔（字符串 / 数字 / `null` / 缺失） | 静默忽略 | 不变（不清理、不结算，等自然超时） |
| 8 | `res` + `ok:true`（任意 `result`，含缺失） | `resolve(result)`；缺失即 `undefined`（现行为保留） | 删除 pending + 清定时器 |
| 9 | `res` + `ok:false`：`error` 缺失 / 非对象 / `code` 或 `message` 非字符串 | **静默忽略**（修复前此处抛未捕获 TypeError） | 不变（不清理、不结算，等自然超时） |
| 10 | `res` + `ok:false`：`error.code`、`error.message` 均为字符串 | `reject(new AdapterError(code, message, retryable?))`；`retryable` 仅透传布尔值，否则不传（`AdapterError` 构造器缺省 `false`） | 删除 pending + 清定时器 |
| 11 | `evt`：`event` 非字符串（缺失 / 数字 / `null`） | 静默忽略 | 不变 |
| 12 | `evt`：`event` 为字符串 | 原样派发 `(event, payload)`；单个订阅者抛错仍被隔离 | 不变（不结算在途请求） |

要点：**第 9 类畸形响应不清理 pending / 定时器**——畸形响应视为"从未到达"，请求继续等待合法响应或自然超时（`bridge_timeout`），避免畸形消息把在途请求提前判死。

## 4. 实现要点

改动文件：`packages/adapters/src/webview/BridgeClient.ts`

- 新增模块级常量 `BRIDGE_PROTOCOL_VERSION = 1` 与类型守卫 `isRecord(value): value is Record<string, unknown>`（排除 `null` 与数组），替代原来的 `JSON.parse(...) as BridgeMessage` 断言。
- `handleMessage` 改为三段式：`JSON.parse`（失败静默）→ 形状守卫（对象 / `v===1` / `kind`）→ 分派到 `handleResponse` / `handleEvent` 两个私有方法。
- `handleResponse`：`id` 字符串校验 → `pending` 查找 → `ok` 布尔校验 → `ok:true` 走原 resolve 路径（`result` 缺失即 `undefined`）→ `ok:false` 先校验 `error` 形状，**通过后**才删除 pending / 清定时器 / reject；`retryable` 仅在为布尔值时透传。
- `handleEvent`：`event` 字符串校验后按原逻辑遍历监听者，`try/catch` 订阅者隔离原样保留。
- `call` 的出站路径、超时表、`pending` 生命周期、`createWindowBridgeClient` 均未改动。
- 与 Kotlin 壳口径对齐说明：PRD §3.3 允许 Kotlin 侧"能解析出 id 则回结构化错误、否则忽略 + Log.w"，但两侧共同底线是**绝不崩溃 / 抛穿**；TS 侧对畸形消息统一静默（无法信任畸形消息里的 `id` 可安全关联），合法响应仍是唯一结算来源，故与 B 包实现语义兼容。

## 5. 新增用例清单（`tests/contract/bridge.test.ts`）

新增 `describe('畸形消息防护（backlog B2）：静默忽略、绝不抛穿')`，共 **10 个用例**（文件总数 17 → 27），沿用既有 `FakeBridge` / `manualScheduler` 手动调度风格，全部断言"不抛 + 在途请求状态不变 + 随后合法响应仍可正常结算"：

| # | 用例 | 覆盖语义 |
|---|---|---|
| 1 | `v!==1 的 res / evt 被忽略（v=2 不结算在途请求、不派发事件）` | 语义表 3 |
| 2 | `非对象 JSON（数字 / 字符串 / null / 布尔 / 数组）一律忽略` | 语义表 1、2（`'123'` / `'"str"'` / `'null'` / `'true'` / `'[]'` / `'{}'`） |
| 3 | `ok:false 缺 error：忽略且不抛，在途请求继续等待（定时器不清理）` | 语义表 9（B2 原始崩溃路径） |
| 4 | `error 缺 code / message 或两者非字符串：忽略（不结算在途请求）` | 语义表 9（6 种畸形 error 变体） |
| 5 | `res 缺 id 或 id 非字符串：忽略` | 语义表 5 |
| 6 | `ok 非布尔（字符串 / 数字 / null / 缺失）：忽略` | 语义表 7 |
| 7 | `evt 缺 event 或 event 非字符串：不派发、不抛` | 语义表 11 |
| 8 | `kind 非 res / evt（含 req 回灌、未知 kind）：忽略` | 语义表 4 |
| 9 | `合法 ok:true 缺 result：按 undefined resolve（现行为保留）` | 语义表 8（防回退） |
| 10 | `合法 ok:false 仍正常 reject（对照）：retryable 布尔透传，缺省 / 非法值回落 false` | 语义表 10（防回退，含 `retryable:'yes'` 回落 `false`） |

既有 17 用例逐条未改、未删，全部通过（见 §6）。

## 6. 自检输出摘要（2026-12-02 16:24，工作目录 `D:\GithubPlay\WorkSpace\openPA`）

```
$ pnpm vitest run tests/contract/bridge.test.ts        # 修复前基线
 ✓ tests/contract/bridge.test.ts (17 tests) 11ms
 Test Files  1 passed (1)
      Tests  17 passed (17)          EXIT=0

$ pnpm vitest run tests/contract/bridge.test.ts        # 修复后
 ✓ tests/contract/bridge.test.ts (27 tests) 17ms
 Test Files  1 passed (1)
      Tests  27 passed (27)          EXIT=0

$ pnpm typecheck
（无输出）                            EXIT=0

$ pnpm test                                            # 附加：全套件回归
 Test Files  14 passed (14)
      Tests  202 passed (202)        EXIT=0
```

- 首轮 `pnpm typecheck` 曾报 `packages/adapters/src/webview/entry.ts` 的 TS2344 / TS2345（C 包并行编辑窗口期），按红线未越界修改；重跑即 `EXIT=0`，确认与本次改动无关。
- 全套件 202 用例通过为附加验证（含其他包在途测试）；D 包门以 bridge 套件 + typecheck 为准。

## 7. 写域与红线遵守

- 实际改动仅 3 个路径：`packages/adapters/src/webview/BridgeClient.ts`、`tests/contract/bridge.test.ts`、本报告 `docs/references/m2-b2-bridge-guard.md`。
- 未做任何 git 操作；未改契约 / ADR / `plan.md` / `Progress.md` / 其他源码；未发任何真实网络请求；未读 secrets。
- 超时表、pending 清理路径、出站 `call` 逻辑均未改动。

## 8. B2 关闭说明

- 关闭项：**B2 —— `BridgeClient.handleMessage` 不校验 v=1、畸形消息可抛未捕获 TypeError**。
- 修复证据：语义表 1–12 全覆盖（尤其第 9 类原始崩溃路径），10 个新用例锁定行为，既有 17 用例零回退；`pnpm typecheck` / 全套件均绿。
- 契约影响：无。`BridgeMessage` v1 形状未动；合法消息 resolve / reject 语义、`retryable` 缺省 `false`、超时 `bridge_timeout` 全部保持原样，不需要契约版本动作。
- 建议 lead 在回写 `Progress.md`（第 43 行 backlog 清单 / 第 198 行勾选项）时将 B2 标记为已修复并引用本报告；本包按红线未改动 `Progress.md`。

## 9. 残留与后续建议

- 无未决代码问题。M2 壳联调时若 Kotlin 侧出现真实畸形消息，建议壳侧同时 `Log.w` 留痕（B 包已按 PRD §3.3 执行），TS 侧保持静默以免日志噪声进入事件流。
- 未来若协议升到 v2（ADR 路径），`BRIDGE_PROTOCOL_VERSION` 为唯一版本判定点，改一处即可并配套新增 v2 合法用例。
