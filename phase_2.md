# Filter Service & Dispatch System — Phase 2 更新需求文档

> **文档说明**：本文档仅客观记录 Phase 2 计划新增与变更的功能需求及其对应的系统现状，不包含具体技术选型或实现建议。

---

## 1. 基线状态（Phase 1 已完成）

在进入 Phase 2 之前，系统当前运行状态如下：
- **前端**：单文件 `index.html`（HTML/CSS/JS），部署于 Cloudflare Pages（`https://itsaso.sqrtone.com`），通过 Cloudflare Zero Trust 进行身份验证。
- **后端与定时任务**：Google Apps Script（`webApp.gs` 负责 Web API 与邮件一键操作，`Code.gs` 负责每日提醒邮件发送及 MS Graph / `MailApp` 降级机制）。
- **数据存储**：两份 Google Sheets（`RED` Water Filter Service 与 `GREEN` Itsaso Filter Service），各包含 `Sheet 1`、`IT_Config`、`_Audit_Log` 三个工作表。
- **Phase 1 已落地的变更**：
  1. `RED` 与 `GREEN` 均已新增客户级 `Remark` 字段。
  2. 已移除 `Importance` 列及相关公式。
  3. 多滤芯客户已改为父子分组结构（默认展开、子行不显示独立编号、单滤芯客户不折叠、编辑统一在父行进行、默认列表与打印均不勾选 `Archived`，打印按客户编号顺序输出）。

---

## 2. Phase 2 更新总览

| 序号 | 更新项 | 类别 |
| :---: | :--- | :--- |
| 1 | Use Database to Replace Excel / Google Sheets | 数据存储与后端架构 |
| 2 | 模块化设计（Code Modularization） | 代码架构 |
| 3 | Admin Panel | 后台管理功能 |
| 4 | System Notice（Sys Notice） | 系统通知功能 |
| 5 | Email Follow Working Day Only | 邮件调度逻辑 |
| 6 | Merge `Name` 和 `Remark` | 表格展示与排版 |
| 7 | Print 不浪费空间 | 打印排版优化 |
| 8 | 老板每周用户编辑统计邮件（取消每日提醒） | 邮件调度与统计报表 |
| 9 | 动画与性能优化（Animation & Performance Optimization） | 前端性能与交互体验 |

---

## 3. Phase 2 详细更新项

### 3.1 Use Database to Replace Excel / Google Sheets（使用数据库替换表格）
- **当前状态**：
  - 所有业务记录（`RED` / `GREEN`）、系统配置（`IT_Config`）及操作日志（`_Audit_Log`）均存储在 Google Sheets 中，前端通过 GAS Web App（JSONP / `no-cors` POST）读写数据。
- **Phase 2 更新内容**：
  - 使用数据库替代现有的 Excel / Google Sheets，作为系统的主数据存储层。
  - 覆盖范围包括：客户与滤芯记录（`RED` 与 `GREEN`）、角色与系统配置数据、审批状态及审计日志（Audit Log）。
  - 对应调整前端读写接口与邮件提醒的数据读取来源。
- **涉及模块**：
  - 后端数据层与 API（原 `webApp.gs`）
  - 邮件读取数据源（原 `Code.gs`）
  - 前端数据请求层（原 `index.html`）

---

### 3.2 模块化设计（Code Modularization）
- **当前状态**：
  - 前端所有样式、页面结构、下拉组件、表格渲染、弹窗逻辑、打印控制与 API 调用全部集中在单个 `index.html` 文件中。
  - 后端逻辑集中在 `webApp.gs` 与 `Code.gs` 两个脚本文件中。
- **Phase 2 更新内容**：
  - 对项目代码进行模块化拆分与结构整理，将不同职责的代码分离为独立模块（如界面样式、公共组件、业务逻辑、数据接口、打印逻辑、后端路由与邮件服务等），降低单文件维护复杂度。
- **涉及模块**：
  - 整个前端项目结构（原 `index.html`）
  - 整个后端项目结构（原 `webApp.gs`、`Code.gs`）

---

### 3.3 Admin Panel（后台管理面板）
- **当前状态**：
  - 角色邮箱（`ROLE_*`）、角色显示名（`NAME_*`）、角色可访问表单（`SHEETS_*`）、邮件收件人与抄送列表（`TO_EMAIL` / `CC_EMAILS`）、滤芯型号与默认周期（`OPTIONS_RED_FILTER` / `OPTIONS_CYCLES`）以及邮件开关（`ENABLE_MS_GRAPH`）等配置，均需手动进入 Google Sheets 的 `IT_Config` 工作表修改。
- **Phase 2 更新内容**：
  - 在网页端新增独立的 Admin Panel（后台管理面板），用于集中查看与管理上述系统配置及权限设置，不再依赖直接编辑底层数据表。
- **涉及模块**：
  - 前端新增 Admin Panel 页面/入口与权限控制
  - 后端新增配置读取与更新接口
  - 配置数据存储结构（原 `IT_Config`）

---

### 3.4 System Notice（Sys Notice / 系统通知）
- **当前状态**：
  - 系统仅具备面向单次操作反馈的 Dynamic Island 临时提示，没有面向用户的全局系统公告或通知功能。
- **Phase 2 更新内容**：
  - 新增 System Notice 功能，用于在系统内发布并向用户展示系统级通知或公告信息。
- **涉及模块**：
  - 前端通知展示区域及交互状态
  - 后端通知数据的读取与管理接口（可与 Admin Panel 联动）
  - 通知数据存储表

---

### 3.5 Email Follow Working Day Only（邮件仅在工作日发送）
- **当前状态**：
  - `Code.gs` 中的 `sendDailyFilterEmails` 由定时触发器按日执行，当前逻辑未判断当天是否为工作日（周末或公共假期仍会触发发送）。
- **Phase 2 更新内容**：
  - 调整定时邮件提醒机制，使其仅在工作日（Working Day）触发发送，非工作日不发送提醒邮件。
- **涉及模块**：
  - 邮件定时调度与发送逻辑（原 `Code.gs`）
  - 工作日 / 节假日判定规则或配置

---

### 3.6 Merge `Name` 和 `Remark`（合并 `Name` 与 `Remark`）
- **当前状态**：
  - 在 `RED` 与 `GREEN` 表格中，`Name` 与 `Remark` 目前分别占据两列独立表头与单元格，`Remark` 位于 `Name` 右侧。
- **Phase 2 更新内容**：
  - 将 `Name` 与 `Remark` 进行合并展示，不再将两者拆分为两列独立的横向列，以减少表格横向列数并使客户名称与备注在同一视觉单元内呈现。
- **涉及模块**：
  - 前端表格表头与单元格渲染逻辑（含父行、单滤芯行及修改高亮 Diff 显示）
  - 打印视图对应列布局
  - 搜索匹配保持同时支持按 `Name` 与 `Remark` 检索

---

### 3.7 Print 不浪费空间（紧凑打印排版）
- **当前状态**：
  - 当前 `@media print` 样式在打印时会完整保留顶部页面 Header、6 个 KPI 统计卡片以及常规单元格留白，导致纸张上方与行间占用较多非数据空间。
- **Phase 2 更新内容**：
  - 优化打印样式与页面排版结构，减少非必要元素和多余边距/留白所占用的空间，提高单页纸张的有效记录承载量。
- **涉及模块**：
  - 前端打印样式表（`@media print`）及打印渲染结构

---

### 3.8 老板每周用户编辑统计邮件（取消每日提醒）
- **当前状态**：
  - `GAS/Code.gs` 中的 `sendDailyFilterEmails` 通过每日定时触发器运行，分别针对 `RED` 与 `GREEN` 发送两份独立的滤芯更换提醒邮件（优先使用 Microsoft Graph API，失败时降级至 `MailApp`）。
  - 邮件收件人与抄送列表由 `IT_Config` 中的 `TO_EMAIL` 与 `CC_EMAILS` 控制，角色邮箱与显示名由 `ROLE_*`（含 `ROLE_BOSS`）及 `NAME_*` 定义；目前老板邮箱会随每日提醒机制按天接收提醒邮件。
  - `RED` 与 `GREEN` 均已具备 `_Audit_Log` 工作表（字段包含 `Timestamp`、`Actor_Email`、`Effective_Role`、`Customer_ID`、`Customer_Name`、`Action`、`Reason`、`Before_State`、`After_State`、`Row_Number`），用于追加记录操作日志，但尚未提供按周聚合各用户编辑统计并定时发送给老板的邮件报表。
- **Phase 2 更新内容**：
  - **取消老板每日提醒**：停止向老板邮箱发送每日滤芯更换提醒邮件。
  - **新增老板每周编辑统计邮件**：新增每周定时邮件任务，汇总该周内各用户（覆盖 `RED` 与 `GREEN` 审计日志中的操作人及编辑记录）的编辑记录统计结果，并发送至老板邮箱。
  - **保证 `IT_Config` 可配置性**：与老板周报及每日提醒收件控制相关的配置项（如老板周报收件邮箱、周报开关、发送周期/发送日、每日提醒收件范围等）需在表格的 `IT_Config` 中支持配置，避免硬编码；待迁移至数据库与 Admin Panel（3.1、3.3）后同步纳入后台配置管理。
- **涉及模块**：
  - 邮件定时调度与发送逻辑（原 `GAS/Code.gs`，含 `sendDailyFilterEmails`、`dispatchEmailWithFallback_` 及周报邮件模块）
  - 审计日志读取与按周/按用户统计逻辑（原 `RED` / `GREEN` 的 `_Audit_Log` 工作表，迁移后对应数据库审计日志）
  - 系统配置存储与管理（原 `IT_Config` 工作表，及 Phase 2 的 Admin Panel）

---

### 3.9 动画与性能优化（Animation & Performance Optimization）
- **当前状态**：
  - 前端为单文件原生 HTML/CSS/JS（`index.html`），承载多端响应式布局（desktop、split-screen、laptop、mobile）、全屏 `Welcome` 过渡层、Dynamic Island 状态提示、多选筛选下拉、新增/编辑与打印弹窗、`pendingOps` 单元格级 Diff 高亮、Phase 1 新增的多滤芯父子分组展开/折叠动画，以及 `localStorage` 快照缓存（`wf_snap_v6_`）和表格渲染（`renderTable`）。
  - 各类过渡动画的顺滑度与整体渲染、筛选、交互性能尚未经过专项优化。
- **Phase 2 更新内容**：
  - **动画体验优化**：优化父子分组展开/折叠、弹窗开关、Dynamic Island 提示、欢迎页过渡等交互动画的流畅度与连贯性，减少掉帧、卡顿与布局抖动，维持简洁顺滑的 iOS 风格体验。
  - **整体性能优化**：优化页面初始化、表格渲染（`renderTable`）、筛选/搜索/排序响应以及批量编辑状态更新的运行效率，改善数据量增长及多设备视口下的响应速度。
- **涉及模块**：
  - 前端样式与动画模块（原 `index.html`，配合 3.2 模块化拆分同步整理）
  - 前端数据加载、缓存与表格渲染模块（原 `index.html` 中的 `initApp`、`applyDashboardPayload`、`renderTable` 及筛选/弹窗交互逻辑）
