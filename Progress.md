<!--AIGC: {"Label":"1","ContentProducer":"Alice-Miyang","ProduceID":"alice-doc-20261201065851-f383a686","ReservedCode1":"null","ContentPropagator":"Alice-Miyang","PropagateID":"alice-doc-20261201065851-f383a686","ReservedCode2":"null"}-->
（人工智能生成）

# openPA Progress

> 版本 v0.1.0 ｜ 最后更新 2026-12-01 14:57

| 版本 | 日期 | 作者 | 变更内容 |
|------|------|------|---------|
| v0.1.0 | 2026-12-01 | Greyz & Alice | 初版：记录定位讨论结论与准备工作进度 |

## 当前阶段

**M0 仓库与规范**（进行中）。第一阶段整体目标见 [plan.md](plan.md)。

## 已确认的决策（2026-12-01 讨论定案）

| # | 决策点 | 结论 |
|---|--------|------|
| 1 | 项目性质 | 开源 personal agent 框架，名字暂定 openPA，后续可能改 |
| 2 | 第一阶段目标 | 可运行 demo，作为简历项目经历；之后再逐步加内容 |
| 3 | 展示重点 | 体现 harness 工程能力基础 + 对 personal agent 的思考 |
| 4 | 闭环范围 | 中等档：多轮 loop + 上下文组装 + 工具调用 + 记忆读写与状态持久化（重启后记得上次的事） |
| 5 | 招牌设计 | 分层记忆（身份/事实/情境，按相关度与新鲜度取舍注入）+ 人格与引擎解耦（声明式配置，换模型不换人） |
| 6 | 交付形式 | CLI 为主 + 本地 Web 观察窗（左对话、右记忆分层与注入过程）+ 设计文档作面试讲解材料 |
| 7 | 技术栈 | TypeScript；平台无关纯 TS 内核（不依赖 Node API）+ 适配器层，第一阶段跑 Node，未来面向 web / 移动端 |
| 8 | 开发节奏 | 先地基后上层：适配器接口 + 人格 schema → loop → CLI → 观察窗 |
| 9 | 仓库形态 | monorepo（core / adapters / cli / web），文档全套合作开发规范 |
| 10 | 开源策略 | GitHub 公开仓库，从第一天开源，简历直接放链接 |
| 11 | 推到第二阶段 | 上下文预算管理、常驻调度（接口留位：ClockAdapter、事件流） |

### 讨论中形成的关键判断

- 两个招牌是同一个论点：agent 的身份不由模型决定。换模型对照实验是这个论点最直接的验证。
- 第一阶段第一读者是面试官，取舍标准是「能不能被讲出来」。
- 观察窗必须经 ObservableEventStream 订阅事件，禁止直读内核内部结构，否则平台无关与解耦两条同时被侵蚀。
- 地基阶段配 echo 引擎 + 契约测试作为可运行验收物，避免长时间无可见产出。

## 进度日志

### 2026-12-01（周二）

- 14:36 阅读 homerepo AGENTS.md，确认工作惯例。
- 14:38 提出新项目 openPA（开源 personal agent 框架，暂定名）。
- 14:45–14:55 结构化讨论（7 个决策点），确定第一阶段范围、招牌设计、技术路线、里程碑与仓库形态，结论见上表与 plan.md。
- 14:57 起执行准备工作：
  - [x] 本地仓库 `D:\GithubPlay\WorkSpace\openPA` 建立（git init，主分支 main）
  - [x] plan.md（开发计划 v0.1.0）
  - [x] Progress.md（本文件）
  - [x] GitHub 公开仓库建立与 remote 关联（Greyz 网页建仓，15:09 关联 origin 并推送 main）
  - [x] homerepo/repos/product.md 登记指针（提交 48b72b3，已 push）

## 待办与悬而未决

- [x] GitHub 建仓与推送（2026-12-01 15:09 完成，https://github.com/GreyzAchilles/openPA）
- [ ] 简历投递是否有时间截点？有的话里程碑按日期倒推重排
- [ ] M1 启动：四个接口契约草案 + 人格 schema + 三份 ADR