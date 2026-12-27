# Phase 2 · v2.0.0-beta.17 验收清单

[IT Beta](https://itsaso.sqrtone.com/beta/) 仅限已验证的 IT 本人。员工继续使用 V1 和原有邮件。只在 TEST 用 QA 记录写入，RED 和 GREEN 保持只读。请勿把客户、邮箱、密钥或内部地址放入公开反馈。

## 12 月 27 日 · IT 已反馈的线上核验（截至 Beta.15）

- [x] M1 已验收 TEST 分表。原 Sheet 1 留作参考。
- [x] IT 已运行身份和分表预检，两封无操作链接的虚构样张已在 Gmail 收到。不要重复执行样张函数。
- [x] IT 确认 TEST GAS Version 2 于 17:37 部署，旧版本为 Version 1。面板截图已显示新版健康字段。前端 Beta.15 沿用 Version 2。
- [x] 核对线上 IT Panel → Data & version 显示 2.0.0-beta.15。后续勾选只记录真实验证，模拟结果不代替线上验收。

- [x] TEST 虚构滤芯点 Delete 可留空原因，取消无变化，确认后有动效并可 Undo。勾选、通知与 Confirm 检查反馈及重复操作。

## Beta.15 · IT 已操作，体验问题由 Beta.16 跟进

- [x] 登录 TEST 后等首页同步结束，打开面板再关闭重开。首屏检查真实统计、搜索、深浅主题、长回执换行和马来西亚时间。
- [x] Email Settings 检查 IT 收件人、主备通道、上次结果和两封预览。预览不会发送。切换 TEST 日报和周报选项不创建定时任务。
- [x] 从 General、日历、打印分别修改一项，返回后草稿仍在。撤销到原值后保存栏收起。一次保存后重新打开核对。检查同一日期不能既休息又补班。
- [x] 验证 Ctrl+P、返回、关闭和网络失败不会静默清掉更改。

## M1 与 M2 · 数据、加载和保存

- [x] 核对 Customers、Filters 总数和归档。单个客户只占一条客户记录，每支滤芯独立编号。编辑一次共享备注，重新打开核对。
- [x] 初次进入 TEST，核对身份和数据。再次进入，确认缓存先显示、顶部状态栏随后完成同步。
- [x] 在 TEST 用虚构客户做两项更改。检查 1 change、2 changes 和倒计时，试用 Save。刷新后核对结果。
- [x] 分别在保存前及保存成功后点击 Undo。确认仅撤销最近一次操作，其他滤芯不变。
- [ ] 只在 TEST 模拟断网，检查 Retry。恢复网络后核对没有重复新增，日志和表格一致。
- [x] 切换 RED、GREEN 再回 TEST，确认只读视图没有新增和编辑按钮，各库缓存互相独立。
- [ ] 检查 IT Panel 的 Customers / Filters 行及共享备注。单独测试直接编辑表格后的冲突处理。
- [ ] 对比隔离环境中旧版与 Beta 的首次加载、缓存加载、单笔与 20 笔保存时间和请求数。记录 Google 实测结果。

- [ ] M2-T 只用带 QA 标记的虚构客户与共 20 支滤芯。测并发、同字段冲突、归档、恢复和表格直改备注。还原备注、归档本批滤芯，保留审计。

## Beta.16 · 开发自检（隔离浏览器和模拟服务）

开发维护这些回归测试。历史勾选仅对应原版本。未完成项由开发跟进，IT 只需判断实际使用体验和最终发布决定。

- [x] 11 种宽度各检查深浅两种主题，含 1010 分屏。核对日期、行按钮、长名称和展开箭头。390 窄屏使用表格内滚动。
- [x] 点击 Light、Dark、Auto，核对灵动岛实际背景色。验证箭头、名称、空白、Enter、空格、收起和重置。编辑备注或选择时不误收起。
- [x] Enter 新增三支不同周期的滤芯，共用一个客户编号。搜索后修改共享备注，回读三条，选两支 Confirm 后第三支日期不变。
- [x] 检查单选后批量按钮、筛选后的选择范围、KPI、排序、历史、Snooze、删除原因选填、撤销、模拟断网重试。
- [x] Ctrl+P、可见 Print 按钮及原菜单入口，核对打印默认两种状态、焦点及遮罩关闭。检查 A4 横向 PDF 的表头、页码、页脚、六项汇总与记录完整性。
- [x] Email Settings 中修改日报、周报和日期，复查设置差异，返回保留草稿，再确认保存。检查模拟人员权限与设置回读。
- [x] 20 条模拟新增一次批写，重复请求去重。同字段冲突、归档、恢复、零待办日报、Graph 失败回退用模拟接口验证。

## Beta.17 · 设置对应关系

所有可持久化设置通过 configure 写入 TEST 的 IT_Config。A 列为键，B 列为值。不存在的键在首次改动保存时创建，未改动时可使用 GAS 默认值。设置和 CONFIG 审计同一批写入。以下为源码映射和隔离验证，未读取在线表格。

| 界面 | 键 | 生效位置 |
|---|---|---|
| General | AUTOSAVE_SECONDS、HIGHLIGHT、MODE | 会话中的保存延时、高亮天数和编辑权限 |
| Announcement | NOTICE、NOTICE_START、NOTICE_END | GAS 按马来西亚日期判断是否显示 |
| Print defaults | PRINT | 打印初始状态 |
| Filter options | OPTIONS_RED_FILTER、OPTIONS_CYCLES | 型号、默认周期与周期列表 |
| Working calendar | HOLIDAY_EXTRA、WORK_EXTRA | 工作日和 Snooze 日期 |
| IT 显示名 | NAME_IT | 会话显示名，真实身份仍由 Access 验证 |
| Email Settings | DAILY_DISABLED、WEEKLY_ENABLED、WEEKLY_DAY | TEST 保存排程偏好，不创建触发器，不限制手动测试 |
| Users & permissions | SIM_NAME_角色、SIM_ROLE_角色、SIM_ACCESS_角色_RED、SIM_ACCESS_角色_GREEN | ADMIN_A、ADMIN_H、ADMIN_L、BOSS 各 4 个模拟键，仅在 TEST 配置中生效 |

共 12 个直接生效键、3 个排程偏好和 16 个模拟键。邮件地址、Graph 凭据、主备通道只显示允许公开的状态，不允许通过前端改写。搜索、使用统计时段、主题和预览不是表格设置。

- [x] 隔离测试将全部 31 个键写入模拟 IT_Config，检查审计、回读、冲突保护及恢复。生产库和在线 TEST 未写入。
- [ ] 线上核对 Version 2 返回字段与 IT_Config 的现存行、缺省项及重复键。不要将默认值视为已存在的表格行。

## Beta.17 · 开发待核实

- [ ] Cloudflare 实际部署、受保护版本、Welcome 和大表操作体验。验证真实 TEST 断网、批量写入和设置回读。检查触屏更多操作和长备注分页。
- [ ] 手动验收只保留偏好判断。IT 可反馈动画手感、信息层级及操作是否顺手，无需逐条重跑回归测试。

## M4 · IT Panel

- [ ] 先记录原值。逐项修改保存秒数、公告和期限、打印预设、高亮、休息日、补班和服务模式。刷新回读后恢复设置并核对审计。
- [ ] TEST 的模拟角色、显示名、服务权限和提醒设置不能改变真实 Access 登录、密钥或收件人。维护模式禁发，IT 能恢复正常模式。
- [ ] 对照雪兰莪假期、周六半天和跨年日期。缺少日历时检查提示，未核实前不启用定时报告。

## M5 · 邮件

- [ ] 检查 IT Panel 邮件预览、零待办日报、周报客户数与滤芯数。TEST 只允许固定 IT 收件箱，无抄送、密送和定时器。
- [ ] 分开核对 Graph 和备用通道的实际回执。上线前检查凭据隔离及轮换安排，不从 V1 读取或修改属性。
- [ ] 其他报告由 IT 本人手动触发。日报操作先打开受保护的 TEST 页面，确认后才写入。检查旧链接、重复点击和过期记录。

## M6 · 上线前

- [ ] 核对 Cloudflare 部署、版本、未登录和非 IT 拒绝、正式首页、V1 邮件与触发器。确认没有未保存的更改或重试队列。
- [ ] Beta.17 前端回退只用新提交恢复 main 的 22e03fca7a74bee3a42d3e573d8a95588b58cbac 中 functions/beta/[[path]].js。对应源码 e349f37093fa2f079792355b89d6100c7744064c。不重置 main，不删除缓存。表格和脚本单独回退。
- [ ] RED 同名分组与备注逐项复核，GREEN 同名记录保持独立。准备包含归档的编号对照、备份和恢复演练。正式迁移和员工邮件切换须另行批准。
- [ ] IT 验收、微调、复测后另行决定 RC1。未批准时继续 V1。

本地复核依次执行 `node --test tests/*.test.mjs`、`node beta-src/previews.mjs --check`、`node beta-src/build.cjs`、`node beta-src/check-mount.mjs`。安装 Chrome 和 playwright-core 的环境另跑 `node tests/layout.cjs`、`node tests/workflow.cjs` 与 `node tests/isolated-browser.cjs`。浏览器测试仅用虚构数据和模拟接口。
