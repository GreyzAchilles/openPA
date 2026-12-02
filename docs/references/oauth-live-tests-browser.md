# openPA OAuth §6 浏览器实测报告（tabbit：O2a / O2b / O7 确认）

> 版本 v0.1.0 ｜ 2026-12-02（UTC+8，实验窗口 16:15–16:26）｜ 作者：tabbit-browser-tests
>
> **任务**：执行 [oauth-live-tests.md](oauth-live-tests.md) **§6「需灰子配合的操作清单」的两项实验**——§6.1（O2a/O2b 授权页客户端校验确认）与 §6.2（O7 headless 授权码格式记录）。
> **授权依据**：灰子 2026-12-02 指示「使用 tabbit 对 oauth-live-tests.md 第六部分的两个问题进行实验」。tabbit 驱动灰子本人浏览器（已登录会话）；§6.2 按原清单预置的最小权限参数（`key_name=openPA-format-test`、有效期 1 小时、总限额 0.01 元）**真实授权一次**。
> **性质**：登录态浏览器渲染观察 + 一次真实授权。与 v0.1.0 报告的「无凭据 HTTP 探测」不同层：本次直接观察到客户端校验结果与授权结果页。**凭据红线保持**：未读取/记录任何 cookie/token/secrets；未调用交换端点；**授权码原文未进入任何 agent 上下文或文件**（全部页内分析、截图前遮蔽、随后页内恢复显示），本报告只记录格式特征、不含码值。
>
> **证据标记**：沿用调研口径；本次关键结论均为【实测】（浏览器渲染直接观察）。

| 版本 | 日期 | 作者 | 变更内容 |
|------|------|------|---------|
| v0.1.0 | 2026-12-02 | tabbit-browser-tests | 初版：§6.1 四变体渲染实测（O2a 接受 / O2b 拒绝 + 确切文案）；§6.2 一次真实授权（最小权限）实测授权码格式 |

## 0. 请求账本与红线遵守

实验经 tabbit 任务 `openPA-oauth-tests`（过程备注：任务在两次程序间隔中曾闲置过期一次，期间**无任何页面操作发生**；后续单程序原子化重做，见 §2 流程）：

| 类别 | 次数 | 明细 |
|---|---|---|
| 公开文档 | 1 | `GET /docs/api-key-oauth.md`（生成 PKCE + 复核：全文仍**无** `localhost` 字样、无自定义 scheme，与 v0.1.0 §2.3 一致） |
| `/auth` 渲染 GET | 6 | p1 基线、p2 localhost、p3 自定义 scheme、p4 非回环 HTTP、h1 headless 表单核验、h3 headless 重开 |
| 授权 POST | 1 | h3 点击「授权」（最小权限参数，先经表单预填核验，见 §2） |
| 结果页读取 | 2 | h3 页内格式提取、h4 页内字符集确认（均无新导航） |

- 浏览器为灰子本人已登录会话（账户 Greyz）；未触碰 cookies/`.env`/`.secrets`/token；未做 git 操作。
- PKCE：本地一次性生成合法 S256；challenge 公开值 `HZYZNO8jrDWdDXjH3Si1bWFM03mLU4CUPUQe0oXOaI8`（43 字符）。**verifier 从未用于交换、不写入本报告**（用后即弃）。
- 授权码原文：**页内**分析（长度/字符类/分组），**遮蔽后才截图**，随后页内恢复显示（结果页标签保留在浏览器中供灰子本人查看；码 10 分钟后过期）。原始回执 JSON（含遮蔽后文本，无码值）存于会话工作区 `D:\GithubPlay\WorkSpace\.dsh\tabbit\out-*.json`。

## 1. §6.1 实验结果：O2a/O2b 客户端校验【实测】

方法：同一 challenge 依次渲染四个 `callback_url` 变体（渲染完成标准：`#root` 出现内容 + networkidle；记录最终 URL、标题、正文、截图）。**全程未点击任何按钮。**

| # | callback_url | 重定向 | 页面表现（确切文案） | 结论 |
|---|---|---|---|---|
| p1 基线 | `http://127.0.0.1:51423/callback` | 无（URL 不变） | 授权确认页：标题「允许外部应用用你的账户调用 AI 模型吗？ · TokenPay」；正文含「继续前，请确认这是你信任的返回地址。」+ 返回地址 `http://127.0.0.1:51423/callback` + 「拒绝 / 授权」按钮 | **接受** |
| p2（O2a） | `http://localhost:51423/callback` | 无 | 与 p1 结构一致，返回地址显示 `http://localhost:51423/callback`，同样出现「拒绝 / 授权」 | **接受（O2a 实测确认）** |
| p3（O2b） | `openpa://oauth` | 无 | 标题「**授权请求无效** · TokenPay」；正文「**授权请求无效**<br><br>**请返回发起请求的应用，重新开始授权。**」 | **拒绝（O2b 实测确认）** |
| p4 对照 | `http://192.168.1.10:7364/callback` | 无 | 与 p3 **逐字相同**（tabbit 运行时判定 p4 截图与 p3 完全一致） | 拒绝（对照符合预期） |

**【实测】关键观察**：

1. 校验发生在**页面加载即渲染**（客户端 JS），先于登录/确认表单——本会话为已登录状态，p3/p4 仍直接显示错误页、不进入表单。拒绝文案与 penguin-harness changelog 的描述（「页面直接报『授权请求无效』」）**逐字一致**，v0.1.0 §2.2 的推断（校验在前端 JS）就此闭合。
2. 实测覆盖的允许集合：回环 HTTP `127.0.0.1`（p1）与 `localhost`（p2）**接受**；自定义 scheme（p3）与非回环明文 HTTP（p4）**拒绝**。与第三方规则的允许集合 {HTTPS 任意主机} ∪ {`localhost`/`[::1]`/`127.x.x.x` 明文 HTTP} 相符（`[::1]`、HTTPS 未单测，属低风险未覆盖）。

### 1.1 对 v0.1.0 报告结论的更新

| 项 | v0.1.0 状态 | 本次实测 | 保守值是否变化 |
|---|---|---|---|
| O2a（`localhost`） | 【推断】很可能接受，【需灰子配合】最终确认 | **【实测】接受**（渲染进入确认页，返回地址原样显示） | **不变**：M4 仍用字面 `127.0.0.1`。理由收窄为 ① Android `localhost`→`::1` 解析歧义（IPv4 绑定的 ServerSocket 收不到连接）② 对 openPA 无收益。v0.1.0 §2.4 的第 1 条理由「证据等级不足」**已被本次实测消除** |
| O2b（自定义 scheme） | 【推断】拒绝，文案未直接观察到 | **【实测】拒绝**，确切文案「授权请求无效 / 请返回发起请求的应用，重新开始授权。」 | **不变**：不采用自定义 scheme；M4 **不能**用 scheme 深链省 `LoopbackServer`——该收窄路径已实测排除 |

## 2. §6.2 实验结果：O7 授权码格式【实测，n=1】

流程（按 §6.2 清单）：

1. 打开 headless 链接（**省略 callback_url**）：`https://tokendance.space/auth?code_challenge=<CH>&code_challenge_method=S256&key_name=openPA-format-test&expiration=1-hour&limit=0.01`。
2. **表单预填核验【实测】**（点击前）：`#key-name` 值 = `openPA-format-test`；有效期 select 值 = `1-hour`（显示「1 小时」）；限额 select 值 = `total`、金额输入 = `0.01`（页面提示「总限额 0.01 元，用完后不会重置。」）；确认页文案「请确认此请求来自你的终端。授权后，将一次性授权码粘贴回终端。」
3. 点击「授权」**一次** → 结果页渲染。

结果页文案【实测】：「授权成功」「将一次性授权码粘贴到终端以完成授权。」「一次性授权码」〈码〉「授权码只能使用一次，**10 分钟后过期**。」

授权码格式特征【实测；页内提取，原文不入库】：

| 特征 | 观察值 |
|---|---|
| 长度 | **64 字符** |
| 字符集 | **纯小写十六进制 `[0-9a-f]`**（去重后恰为 `0123456789abcdef`；本样本数字 40 + 小写字母 24；无大写、无符号） |
| 分组/分隔符 | **无**（无 `-`/`_`/空格/`.`，单段连续显示） |
| 前缀 | 无独立前缀段（不存在首分隔符，全串同类字符） |
| 复制按钮 | **无** |
| 一次性提示 | 有（「授权码只能使用一次，10 分钟后过期」） |
| 展示方式 | 纯文本（非输入框、非点击展开） |

**【推断】**：64 位小写 hex = 32 字节（256 位）随机数的十六进制编码，无 UUID 式分组/连字符——与常见服务端 `hex(random_bytes(32))` 风格授权码一致。

### 2.1 对 M3-B 的影响（v0.1.0 §4.3 的回填）

- 兜底策略「任意字符串 + trim 首尾空白」**保留**（格式非契约、样本 n=1），但可安全优化：
  - **无需**「粘贴时去分隔符」逻辑（实测无分隔符、无分组显示）；
  - 可加**软校验** `/^[0-9a-f]{64}$/`：不匹配时仅提示「格式与预期不符（预期 64 位十六进制）」，**不做硬拦截**（防平台未来变更格式）；
  - 大小写归一（`toLowerCase`）可作低风险优化（观测为小写；归一无损），建议与软校验提示一并处理。
- O7 从【未提及】升级为【实测】（n=1），M3-B 不阻塞，粘贴框可按上表优化体验。

## 3. 测试遗留物

- 本次真实授权参数：`key_name=openPA-format-test`、有效期 1 小时、总限额 0.01 元（总限额、用完不重置）。**未执行交换**（verifier 已弃用；授权码已过 10 分钟有效期）。
- 请到 <https://tokendance.space/keys> 检查是否出现该测试 Key（授权即建或交换即建两种可能均未证实），如有请手动删除（平台无远程吊销，须手动删）。

## 4. 证据留档（tabbit 截图 artifacts）

| 变体 | 路径 |
|---|---|
| p1 基线（确认页 + 返回地址） | `C:\Users\GreyzAchilles\AppData\Local\Tabbit\User Data\LocalAgent\Runtime\artifacts\task-6a4da709-3d54-4316-a331-bdc0ba892571\screenshot-shot-d39f023b-56f2-43ca-ac45-5b3f91d65055.png` |
| p2 localhost（确认页） | `C:\Users\GreyzAchilles\AppData\Local\Tabbit\User Data\LocalAgent\Runtime\artifacts\task-6a4da709-3d54-4316-a331-bdc0ba892571\screenshot-shot-782ddc5d-371c-4140-8f8f-bae6ae0393e3.png` |
| p3 自定义 scheme（错误页） | `C:\Users\GreyzAchilles\AppData\Local\Tabbit\User Data\LocalAgent\Runtime\artifacts\task-6a4da709-3d54-4316-a331-bdc0ba892571\screenshot-shot-b7696609-0433-4ae6-ad2f-c07ce309af58.png` |
| p4 非回环 HTTP（错误页） | `C:\Users\GreyzAchilles\AppData\Local\Tabbit\User Data\LocalAgent\Runtime\artifacts\task-6a4da709-3d54-4316-a331-bdc0ba892571\screenshot-shot-46d8f46b-d2ca-4504-a5be-aa814ef31d90.png`（运行时判定与 p3 完全一致） |
| h3 结果页（**授权码已遮蔽**后截图） | `C:\Users\GreyzAchilles\AppData\Local\Tabbit\User Data\LocalAgent\Runtime\artifacts\task-24957843-de3f-40eb-b886-103f89c9d0da\screenshot-shot-0b9771e8-878a-48d6-a1a9-5d69a45685bd.png` |

原始程序回执（含遮蔽后页面文本，无码值）：`D:\GithubPlay\WorkSpace\.dsh\tabbit\out-*.json`。

## 5. 来源清单

**实测对象（经灰子浏览器会话）**
- 授权页（tabbit 渲染 6 次 + 授权 1 次）：`https://tokendance.space/auth`
- 官方文档（复核）：<https://tokendance.space/docs/api-key-oauth.md>

**本地基准**
- [oauth-live-tests.md](oauth-live-tests.md) §1/§2/§3/§4/§6（本报告的实验任务书与回填对象）
- [tokendance-oauth.md](tokendance-oauth.md) §6.2 O2/O7 保守值
- [to_be_answered.md](../to_be_answered.md) D 组（是否回填由灰子决定，本报告不改动其他文件）

---

**对 M3-B / M4 的影响摘要**：M3-B（headless）——O7 已实测：授权码为 **64 字符纯小写十六进制**、无分组/分隔符/前缀、无复制按钮、10 分钟过期；粘贴框维持「任意字符串 + trim」兜底，可加 `/^[0-9a-f]{64}$/` 软校验提示，**无需**去分隔符逻辑。M4（loopback）——O2a 实测 `localhost` **被接受**（推断升实测），但保守值仍维持字面 `127.0.0.1`（理由收窄为 Android 解析歧义 + 无收益）；O2b 实测自定义 scheme **被拒**（确切文案「授权请求无效」），不能用 scheme 深链省 `LoopbackServer`。§6 两项【需灰子配合】确认全部完成，D 组 O2a/O2b/O7 残留确认项闭合（`[::1]`/HTTPS 变体与格式样本 n=1 为低风险残留）。
