# OlivOS 头像（avatar.olivos.run）

输入任意文本，生成确定性的 OlivOS 风格几何头像，并可下载对应 PNG 图像的静态网站。

前端视觉风格对齐 [OlivOS 插件市场](https://plugin.olivos.run/)（青果先锋 / olivos-avant-garde 主题），支持浅色 / 暗色主题与移动端布局。

## 功能

- 输入任意文本实时生成头像（相同文本始终得到同一图形），支持随机生成任意字符串
- 下载 PNG：支持 256 / 512 / 1024 / 2048 尺寸，导出图像不含调试标记
- 外观选项：圆角 / 直角切换、圆角程度 0~100%（100% 为正圆）、背景渐变 / 品牌纯色 `#00A0EA`
- 状态编码：各核心展示 3 位循环码（格雷码）；输入框使用 `#xxxxxx`（6 位、每位 0~7）编码并可直接输入调整图形
- 分享：当前文本同步到 URL 的 `?text=` 参数，可一键复制链接
- 高级调试显示：遮挡裁切、组件着色、核心编号、组件轮廓（仅预览显示）
- 算法说明：页面内展示文本 → 编码 → 条带 → 图像流程，附 `ALGORITHM.md`

## 本地运行

纯静态站点，无构建步骤：

```bash
python -m http.server 8765 --bind 127.0.0.1
# 打开 http://127.0.0.1:8765/
```

也可以直接用浏览器打开 `index.html`。

## 文件说明

| 文件 | 说明 |
| --- | --- |
| `index.html` | 页面结构 |
| `styles.css` | 插件市场风格主题与响应式样式 |
| `app.js` | 文本编码、交互控制、Canvas 渲染与 PNG 导出 |
| `geometry.js` | 六边形环与三类组件几何 |
| `identicon.js` | 加盐 SHA-256 → 18 位循环码映射 |
| `algorithm.html` | 算法说明页面（站点内渲染） |
| `ALGORITHM.md` | 从文本到图像的完整算法说明（Markdown 原稿） |
| `assets/logo.png` | OlivOS 品牌 logo |
| `CNAME` | 自定义域名 `avatar.olivos.run` |

## 算法概述

```text
文本
  → "olivos-avatar-v1\0" + 默认盐 "599423" + "\0" + UTF-8 文本
  → SHA-256 前 18 位
  → 6 组 3 位循环码（核心 1→6）
  → Gray 解码为每核心 1 正向 / 2 反向 / 3 转角条带状态
  → 44×44 坐标系生成环条带与组件多边形
  → 按 3 > 1 > 2 与统一 GAP 做遮挡裁切
  → 合成品牌背景与边框，输出 RGBA 图像
```

默认盐值使 `OlivOS` 恰好映射到 Logo 形状（循环码 `101 001 000 000 000 011`，站点编码 `#510003`）。完整说明见 [ALGORITHM.md](./ALGORITHM.md)。

## 部署

仓库为纯静态站点，可直接部署到 GitHub Pages 等静态托管：

- `CNAME` 已配置为 `avatar.olivos.run`
- 入口文件为根目录 `index.html`
- 不需要构建步骤
