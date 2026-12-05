# Personal Law Study Platform

个人法律学习平台，当前正式启用宪法学课程。课程知识仅依据用户提供的材料；资料未覆盖的问题应明确标注，不推测老师观点或标准答案。

技术栈：React、TypeScript、Vite、React Router。当前无后端、云数据库或 AI API。

## 本地运行

环境要求：Node.js 22.13.0 或更高版本、pnpm 11。

```powershell
pnpm install
pnpm dev
```

打开 Vite 输出的本地地址。检查与构建命令：

```powershell
pnpm typecheck
pnpm build
pnpm preview
```

生产构建输出到 `dist/`。开发地址保持在根路径；生产预览使用 Pages 子路径 `http://127.0.0.1:4173/Constitution-Study/`。项目使用 HashRouter，无需额外配置 SPA 路由回退。

## 项目结构

```text
pages-public/            生产公开资源白名单和十二份知识 JSON
public/                  历史本地资料
  course-materials/      第 1—7 讲原始 PPT 与 PDF 预览副本
src/
  config/                全站名称和描述
  core/                  学科注册、存储键和旧数据迁移
  subjects/              学科配置和课程数据
    constitution/        宪法学课程、知识点和讲次资源映射
  components/            共用布局、编辑器和主题选择器
  pages/                 六个学习页面
  styles/                全局和响应式样式
  themes/                CSS 变量主题
backups/                 本地备份，不提交到仓库
source-materials/        原始 PPT，本地留存，不提交到仓库
```

浏览器中用户编辑、核对状态、学习记录和个人学习模块保存在 LocalStorage。数据按学科命名空间隔离；旧迁移键与本地备份保留。LocalStorage 按设备和浏览器分别保存，电脑与手机访问同一网址不会自动同步。跨设备同步需要后续单独设计云端数据库和身份认证。

知识库中的“学习模块”是用户自定义的个人整理空间，必须归属于一个讲次和该讲课程章节。模块标题、知识点顺序、笔记和外部网课链接保存在独立的学科存储键 `law-study-platform.subject.<subjectId>.knowledge-modules.v1`。学习模块属于当前浏览器个人数据，不写入课程 JSON，也不包含在现有知识库 JSON 导入导出中；导出知识库不会备份模块，导入知识库也不会改变模块。请在清理浏览器数据前另行留意这些模块记录。

## GitHub Pages 构建

生产地址沿用 [LGMM](https://cyzireael.github.io/Constitution-Study/)。构建使用 `/Constitution-Study/`，页面采用 HashRouter。发布工件为 `dist/`。

1. 在持有正式本地快照的工作区运行 `pnpm knowledge:release`，生成 `pages-public/local-knowledge/` 和 `production-knowledge.json`。本地生成报告位于 `temp/pages-release/data-audit.json`。
2. 运行 `pnpm knowledge:release:check` 和 `pnpm build`。构建检查十二份数据的哈希、结构和关系，再核验生产目录的文件白名单。
3. GitHub Settings > Pages 使用 **GitHub Actions**。经人工验收后，可在 `main` 手动触发 Pages 工作流。

生产资源目录仅包含获准公开的课程数据和站点图标。原始快照、历史课件、审核文件和个人导出留在本地。正文修改、结构修改、对比、专题及个人关系仍使用浏览器本地存储。公开版本启动时停用旧版自动迁移。

## 页面

| 页面 | 地址 |
| --- | --- |
| 学习主页 | `/#/` |
| 课程阅读 | `/#/lecture-01` |
| 章节练习 | `/#/exercises` |
| 主观题训练 | `/#/subjective` |
| 错题本 | `/#/wrong-questions` |
| 学习进度 | `/#/progress` |

平台包含六个主要页面、主题切换、学科选择、知识点来源追踪、编辑、恢复、人工核对和课程 JSON 导入导出。章节练习、主观题作答、错题归集、收藏及学习进度记录仍按项目规划逐步实现。
