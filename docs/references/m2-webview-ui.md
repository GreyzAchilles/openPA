# M2 C 包报告 —— WebView 集成与第一屏 UI

> 版本 v0.1.0 ｜ 2026-12-02（UTC+8）｜ 作者：m2-webview-ui（C 包执行者）｜ 状态：代码与自检完成，真机门待 lead / 灰子
>
> 依据：[M2 PRD](../drafts/M2-prd.md) §3.2 / §3.4 / §3.5 / §4 / §5；[M1 接口契约](../drafts/M1-interface-contracts.md) v0.2.2 §6（Bridge 协议）/ §7（人格 schema）。**未改任何冻结契约、ADR、plan.md、Progress.md、`BridgeClient.ts` 或 `apps/android` 其它文件；未做 git 操作；未发任何真实模型 / embedding / 凭据请求。**

| 版本 | 日期 | 作者 | 变更内容 |
|------|------|------|---------|
| v0.1.0 | 2026-12-02 | m2-webview-ui | 初版：echo 分支语义、bundle 全局暴露方式、第一屏 UI 功能清单、测试清单、自检输出摘要与交接边界 |

## 1. 完成状态

| 项 | 状态 | 证据 |
|---|---|---|
| `bootstrapOpenPA` echo 分支（不要求 `modelId`，不发起 net.* 请求） | ✅ 完成 | [entry.ts](../../packages/adapters/src/webview/entry.ts) §`createModel` |
| `tokendance` 现行为不变（`BridgeModel` + `modelId` 必填） | ✅ 完成 | 同上；既有调用路径未改 |
| 未知 `engineId` 抛明确 Error | ✅ 完成 | `Unknown EngineBinding.engineId: "…"（支持 'echo' / 'tokendance'）` |
| Bridge 未注入仍返回 `null` | ✅ 完成 | 入口先 `createWindowBridgeClient()`，无 Bridge 直接返回 |
| 新增契约测试 ≥4 用例 | ✅ 5 用例 | [webviewEntry.test.ts](../../tests/contract/webviewEntry.test.ts) |
| 第一屏三件套（index.html / app.js / style.css） | ✅ 完成 | [assets/www/](../../apps/android/app/src/main/assets/www/) |
| `pnpm typecheck` / `pnpm vitest run` / `pnpm bundle:webview` | ✅ 全绿 | 见 §6 |
| 真机 WebView 验收 | ⏳ 未执行（需 Android 壳 + 设备） | 交 lead / 灰子按 PRD §6 验证门执行 |

## 2. echo 分支语义（胶水层，非契约变更）

`bootstrapOpenPA(opts)` 现在按 `opts.binding.engineId` 选择模型适配器：

| `engineId` | 模型适配器 | `modelId` | 网络 / 凭据 | 行为 |
|---|---|---|---|---|
| `'echo'` | `EchoEngine`（`@openpa/core` 导出，自带 `FakeEmbedder`，`embeddingModel = 'fake-embedder@1024'`） | 不要求，忽略 | 无（`complete` / `embed` 纯本地确定性） | 正常 bootstrap；`kernel.run(text)` 返回 `"[echo] " + text` |
| `'tokendance'` | `BridgeModel`（`net.complete` / `net.embed` 经 Bridge 转发 Kotlin） | **必填**，缺失抛原错误：`EngineBinding.modelId required for tokendance engine (ADR-004)` | 仅经 Bridge（M2 Kotlin 侧 net.* 回 `native_error`） | 与 M2 前完全一致 |
| 其它 | — | — | — | 抛 `Error('Unknown EngineBinding.engineId: "<id>"（支持 \'echo\' / \'tokendance\'）')` |
| Bridge 未注入（无 `window.OpenPABridge.postMessage`） | — | — | — | 返回 `null`，不抛错；UI 显示降级提示 |

实现要点：

- 模型选择抽为 `createModel(client, binding)`，`switch` 三路；其余装配（`IndexedDbStorage` / `SystemClock` / `InMemoryVectorIndex` / `BridgeDeviceCapability` / `AgentKernel` / `kernel.start()` / `window.openpa = { kernel, events, bridge }`）逐字未动。
- **echo 分支仍要求 Bridge 已注入**：`bootstrapOpenPA` 第一步就是 `createWindowBridgeClient()`（PRD §3.4「Bridge 未注入仍返回 null」优先于引擎分支），且 `kernel.start()` 会经 `device.listCapabilities` 读能力描述符。echo 只是不调用 `net.*`，不是脱离 Bridge。自检用例明确断言 echo 路径的 Bridge 请求只有 `device.listCapabilities` 一条。
- echo 的 `embeddingModel` 仍是 `'fake-embedder@1024'`（契约 §2 冻结澄清），切换真实引擎时字符串比较会触发索引全量重建，不会把假向量带进真实索引。
- 未知 `engineId` 的失败发生在 `kernel.start()` 之前，不产生任何 Bridge 请求或 IndexedDB 写入。

## 3. bundle 全局暴露方式

**事实**：`pnpm bundle:webview` 使用 esbuild `--format=iife` 且未指定 `--global-name`，IIFE 的顶层导出**不会**自动挂到任何全局对象。原 `dist/openpa-webview.js` 末尾只有 `})();`，`bootstrapOpenPA` 在页面脚本中不可达。

**处理**：在 [entry.ts](../../packages/adapters/src/webview/entry.ts) 末尾加最小全局暴露（属于 C 包写域）：

```ts
const bundleHost = globalThis as unknown as {
  window?: { openpaBootstrap?: typeof bootstrapOpenPA };
};
if (bundleHost.window) {
  bundleHost.window.openpaBootstrap = bootstrapOpenPA;
}
```

- 页面侧统一用 `window.openpaBootstrap({ persona, binding })`；未使用 `window.openpaWebViewBundle` 这种不存在的命名空间。
- 仅在浏览器 / WebView 环境（`window` 存在）挂载，Node 测试进程不污染全局；kernel / events / bridge 仍只在 bootstrap 成功后挂 `window.openpa`，与既有公开面一致。
- 构建产物尾部实测：

```js
  var bundleHost = globalThis;
  if (bundleHost.window) {
    bundleHost.window.openpaBootstrap = bootstrapOpenPA;
  }
})();
```

- bundle 冒烟（Node + fake-indexeddb + 模拟 `window.OpenPABridge`，直接 eval `dist/openpa-webview.js`）实测：`window.openpaBootstrap` 为函数，echo bootstrap 成功，`kernel.run('bundle 冒烟')` → `"[echo] bundle 冒烟"`，`window.openpa` 键为 `kernel,events,bridge`。

## 4. 第一屏 UI 功能清单

文件（均为 C 包写域）：

| 文件 | 作用 |
|---|---|
| [index.html](../../apps/android/app/src/main/assets/www/index.html) | 移动端 viewport（`viewport-fit=cover`）、聊天骨架、Bridge 自检按钮、事件日志开关、`../openpa-webview.js` + `./app.js` 两个 `<script>` |
| [app.js](../../apps/android/app/src/main/assets/www/app.js) | 原生 JS（无框架、无依赖）：bootstrap、聊天、事件订阅、Bridge 自检、降级、DOM 渲染 |
| [style.css](../../apps/android/app/src/main/assets/www/style.css) | 深色移动端主题；用户 / 助手 / 系统三类气泡；`safe-area-inset` 适配；事件日志与 JSON 区块 |

功能逐项（对齐 PRD §3.5）：

1. **bootstrap**：`DOMContentLoaded` 后调 `window.openpaBootstrap({ persona: <契约 §7 小帕内联>, binding: { engineId: 'echo' } })`；persona 的 `memoryPolicy` 与 `capabilities: ['calendar.read','alarm.create']` 保留契约原样。
2. **聊天**：消息列表（`role="log"`、`aria-live="polite"`）+ 文本输入 + 发送按钮；发送 → `window.openpa.kernel.run(text)` → 助手气泡渲染返回值；用户/助手气泡带说话人标签；Enter 发送、Shift+Enter 换行；textarea 自适应高度、上限 132px。
3. **防重入**：发送期间 `state.sending = true`，输入框与发送按钮同时禁用（输入框清空后禁用），完成后恢复并回焦；`kernel.run` 的 `turn_in_progress` 不会被 UI 触发。
4. **notice / error 事件**：启动后即 `kernel.events.subscribe(...)`（与日志开关无关）；`notice` 渲染为「notice（kind）：message」系统行，`error` 渲染为「error（code）：message（可重试）」系统行。
5. **Bridge 自检**：按钮 → `window.openpa.bridge.call('device.listCapabilities')` → 在聊天流中插入系统块，`<pre>` 展示格式化后的描述符 JSON（Bridge 往返的可见证据）；失败时显示 `[code] message`。
6. **最小事件日志**：顶栏复选框，默认关；开启后展开面板，按时间 / 类型 / payload 单行渲染最近 100 条内核事件，可清空；关闭后事件仍在内存环形缓冲，重新开启可看到已发生事件（完整调试页留 M5）。
7. **降级不白屏**：三种失败均显示明确系统提示并禁用输入 / 自检：
   - bundle 未加载或未暴露 `window.openpaBootstrap`；
   - `bootstrapOpenPA` 返回 `null`（Bridge 未注入，桌面浏览器 / Kotlin 壳未挂 `OpenPABridge`）；
   - bootstrap 抛错（含 IndexedDB 不可用等启动失败）。
8. **观察纪律**：`app.js` 只触达 `openpaBootstrap` / `kernel.run` / `kernel.events.subscribe` / `bridge.call` 四个公开面，未读取内核私有字段、转录或记忆结构。
9. **安全 / 无副作用**：所有动态文本经 `textContent` 写入（无 `innerHTML`）；JSON 仅作 `pre` 文本；不会发起真实模型 / embedding / 凭据请求（echo + M2 Kotlin `native_error`）。

## 5. 测试清单

文件：[tests/contract/webviewEntry.test.ts](../../tests/contract/webviewEntry.test.ts)（新文件，5 用例）

替身方式：`fake-indexeddb/auto` 提供全局 `indexedDB`；`window.OpenPABridge.postMessage` 收 req 后经 `window.__openpaOnBridgeMessage` 异步回 `res`（模拟 Kotlin `evaluateJavascript`），`device.listCapabilities` 返回契约 §5 形状的两个描述符，其余 method 回 `native_error`。无真实网络、无真实定时器依赖。

| # | 用例 | 断言要点 |
|---|---|---|
| 1 | echo：无 `modelId` 可 bootstrap，`kernel.run` 返回 echo 回复 | `run('你好')` → `"[echo] 你好"`；`turn.finished.assistantMessage` 一致；Bridge 请求仅 `device.listCapabilities`（无 `net.*`）；`window.openpa` 三件套齐备 |
| 2 | tokendance：缺 `modelId` 抛错 | reject 原错误文案；**零** Bridge 请求 |
| 3 | tokendance：有 `modelId` 维持 BridgeModel 路径 | `net.complete` 请求携带 `modelId: 'td-model-1'`；`native_error` 经内核错误通道人格化兜底，loop 不抛穿 |
| 4 | 未知 `engineId` | reject 含 `Unknown EngineBinding.engineId`、原 id、支持列表；**零** Bridge 请求 |
| 5 | Bridge 未注入 | 返回 `null`，不抛错（UI 据此降级） |

## 6. 自检输出摘要（2026-12-02 16:25 UTC+8，仓库根）

| 命令 | 结果 |
|---|---|
| `pnpm typecheck` | ✅ 通过（`tsc -b && tsc -p tsconfig.tests.json`，无错误输出） |
| `pnpm vitest run` | ✅ **14 个测试文件 / 202 个用例全绿**，3.96s；其中 `webviewEntry.test.ts` 5/5、`bridge.test.ts` 27/27（D 包并行新增用例已在当时工作树中） |
| `pnpm bundle:webview` | ✅ `dist/openpa-webview.js` 41.1kb，esbuild 128ms；尾部含 `window.openpaBootstrap` 赋值 |
| bundle 冒烟（Node eval + fake-indexeddb + 模拟 Bridge） | ✅ `reply: "[echo] bundle 冒烟"`；`window.openpa keys: kernel,events,bridge`；`BUNDLE SMOKE OK` |
| `node --check apps/android/app/src/main/assets/www/app.js` | ✅ 语法通过 |
| UI DOM 冒烟（临时 Node 脚本 + 最小 DOM 替身，不入库） | ✅ 3 组路径通过：① 启动 → 发送 → echo 回复 → notice 系统行 → Bridge 自检 JSON → 日志开关；② bootstrap 返回 null 的降级（输入禁用 + 明确提示）；③ bundle 缺失 / bootstrap 抛错的降级 |

## 7. 边界、风险与交接

- **未做真机 / WebView 实机验证**：本地无 Android 环境（A/B 包并行建设中）。真机需验证：`WebViewAssetLoader` 域下 IndexedDB 可用（PRD §7 风险项）、`../openpa-webview.js` 是否被 B 的 `copyWebviewBundle` 正确复制到 assets 根、Bridge 自检按钮拿到 Kotlin 真实描述符。
- **依赖 B 包的约定**：`index.html` 按 PRD §3.2 引 `../openpa-webview.js`；若 B 的复制路径或 assets 域不同，只需改这一行 `src`，不涉及 app.js 逻辑。
- **bundle 全局暴露是 C 包新增的唯一全局面**：`window.openpaBootstrap`。若后续 ADR 要求统一命名（如 `openpaWebViewBundle`），改动点只有 entry.ts 末尾与 app.js 一处调用。
- **事件日志是 M5 完整调试页的占位**：只有 100 条环形缓冲与单行文本，不含筛选 / 导出 / 重放。
- **未触碰红线**：无 git 操作；未改契约 / ADR / plan.md / Progress.md / `BridgeClient.ts` / `apps/android` 其它文件；无真实模型 / embedding / 凭据请求；未读 secrets。并行窗口期内 `pnpm vitest run` 未遇自身写域外错误。

## 8. 变更文件清单

| 类型 | 路径 |
|---|---|
| 修改 | `packages/adapters/src/webview/entry.ts`（echo 分支 + 最小全局暴露） |
| 新增 | `tests/contract/webviewEntry.test.ts`（5 用例） |
| 新增 | `apps/android/app/src/main/assets/www/index.html` |
| 新增 | `apps/android/app/src/main/assets/www/app.js` |
| 新增 | `apps/android/app/src/main/assets/www/style.css` |
| 新增 | `docs/references/m2-webview-ui.md`（本报告） |
