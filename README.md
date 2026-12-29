# 刷题搭子（旧版源码快照 · 2026-12-20）

面向高校期末复习的刷题与资料共享 Web 应用。此仓库保存的是 2026-12-20 的旧版源码（对应简历与 PRD v1.1 所描述的版本），仅含源码与静态资源，不含数据库与后端服务配置。

- 在线体验：https://shuati-mate.app.workbuddy.host/?sharecode=BJSFRJRNSW
- 技术栈：React 19 + TypeScript + Vite，CloudBase（云数据库、对象存储、认证）
- 主要功能：PDF / Word / 文本导入与 AI 拆题校对、六种练习模式（顺序 / 随机 / 错题 / 收藏 / 模拟考试 / 背题）、断点续刷与固定随机题序、自定义组卷与逐题自评、资料库、讨论区、管理员入口

本地运行：

```bash
npm install
npm run dev
```

构建与本地预览：

```bash
npm run build
PORT=3000 node server.js
```
