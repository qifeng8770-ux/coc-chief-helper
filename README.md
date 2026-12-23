# 部落冲突首领助手 · 国际服精致拟态网页版（PWA）

面向国际服玩家（自用 & 小圈子好友共享）的纯静态轻拟态（Soft-UI / Neumorphism）战术工具台：**零服务器成本、零 Mac 后台驻留、手机 Safari 点一下直达游戏导入**。

## 架构一览

- **云端自动更新（不碰个人 Mac）**：GitHub Actions 每天定时从 `clashofclans-layouts.com` 同步最新国际服 TH16–TH19 与 BH10 真机高清实拍阵型及官方导入直链，生成静态 JSON `web/data/live-layouts.json` 并自动重新发布；游戏大版本数值/配兵更新也可直接对齐 `assets.clashk.ing/static_data.json` 维护静态 JSON。
- **免费 HTTPS 托管**：通过 [sync-and-deploy.yml](.github/workflows/sync-and-deploy.yml) 自动发布 `web/` 至 GitHub Pages（或 Cloudflare Pages），几个人共享一个链接，手机 Safari 添加到主屏幕即可当原生 App 使用。
- **纯本地隐私存储**：你的「村庄现状、缺失史诗装备、未建合并防御、收藏夹与私藏群链接」全部保存在手机浏览器本地 `localStorage`，支持一键复制 JSON 备份或发给朋友。

## 核心功能

1. **国际服阵型库**：按村庄（家乡 / 夜世界 / 都城）× 大本 × 场景筛选，支持「**按我缺的防御排雷**」过滤未合并新防御的阵型，点「直达游戏导入」一步唤起《部落冲突》。
2. **热门配兵库 + 缺装备排雷**：勾掉你缺少的史诗装备（火球、电靴、巨型手套、尖刺足球等）或躺王/无超级兵条件，自动隐藏玩不了的流派，并给出平替建议与「一键直达游戏配兵」。
3. **我的村庄现状 & T0→T2 升级先后规划**：支持直接粘贴游戏内 `设置 -> 更多设置 -> 导出数据（JSON）`，纯本地自动解析你的大本等级、缺失史诗装备与未建合并防御，双向同步全站筛选并生成个性化升级与矿石分配顺序。
4. **闪震法术计算器**：覆盖 7 类核心防守建筑真实血量与地震递减公式，自动给出最省空间的闪震组合与对比。
5. **私藏链接与收藏夹**：粘贴群聊/Reddit/B站文本自动提取链接与大本等级归档，支持一键导出个人备份 JSON。

## 本地预览与验证

```bash
# 1. 生成 PWA 图标与兜底战术阵型图
node scripts/generate-web-assets.mjs

# 2. 运行核心逻辑自动化单元测试
node --test tests/web-core.test.mjs

# 3. 本地启动静态服务预览（浏览器访问 http://127.0.0.1:4173）
python3 -m http.server 4173 --directory web
```

推送到你自己的 GitHub 仓库并在 `Settings -> Pages -> Source` 选择 **GitHub Actions**，即可自动获得免费公网链接并开启每日云端阵型同步。
