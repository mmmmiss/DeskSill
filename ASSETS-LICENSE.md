# 内置媒体资源授权说明 (Assets License)

DeskSill 内置的 6 款 4K 静谧书房壁纸为本项目原创 AI 生成并经 Real-ESRGAN 4× 超分精修至 `3840×2160`（无水印、无第三方版权争议，随项目开源协议一并分发）；6 款自然环境录音来自 [Mixkit](https://mixkit.co/) 免费商用资源库（遵循 [Mixkit Free License](https://mixkit.co/license/)）；4 款真 4K 写实自然动态壁纸精选自 [MoeWalls](https://moewalls.com/) 社区公开动态壁纸。

> **开源分发合规提示**：MoeWalls 平台动态壁纸主要面向个人桌面美化使用，并非统一的 CC0/MIT 商用再分发授权。若后续向 GitHub 公开发布开源仓库或公开商业分发，建议将这 4 个 `.mp4` 改为用户本地导入（通过内置「自定义导入 / Wallpaper Engine 导入」功能），或替换为原创/明确 CC0 授权视频。

## A 组：内置 4K 原创静谧书房壁纸 (`resources/media/wallpapers/`)

全部为第一人称书桌全景窗构图，统一经 Real-ESRGAN AI 4× 超分 + Lanczos 精修至 `3840×2160`（`4:4:4` 无色度抽样渐进式 JPEG，`q=93`），并配套前端超轻量实时氛围微粒层（雪雾 / 樱瓣 / 微雨 / 光尘 / 星芒）：

| 场景 ID | 中文名称 | 分辨率 | 实时氛围微粒 | 默认环境音 | 来源 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `study-snow` | 雪山书房 | `3840×2160` | 雪雾漂浮 | 林间微风 | 本项目原创生成 + Real-ESRGAN 4K 超分 |
| `study-sakura` | 京都樱庭 | `3840×2160` | 樱瓣轻落 | 山涧清泉 | 本项目原创生成 + Real-ESRGAN 4K 超分 |
| `study-rain` | 雨山暖灯 | `3840×2160` | 细雨轻飘 | 窗外细雨 | 本项目原创生成 + Real-ESRGAN 4K 超分 |
| `study-forest` | 晨雾林屋 | `3840×2160` | 光尘浮游 | 林间微风 | 本项目原创生成 + Real-ESRGAN 4K 超分 |
| `study-anime-summer` | 晴夏海窗 | `3840×2160` | 日光微粒 | 海浪拍岸 | 本项目原创生成 + Real-ESRGAN Anime 4K 超分 |
| `study-anime-night` | 星夜阁楼 | `3840×2160` | 星芒微闪 | 夏夜虫鸣 | 本项目原创生成 + Real-ESRGAN Anime 4K 超分 |

## B 组：内置真 4K 写实自然无缝动态壁纸 (`resources/media/wallpapers/`)

全部精选自 Wallpaper Engine / MoeWalls 真实摄影与写实自然 4K 无缝循环动态壁纸（H.264 `yuv420p`、`3840×2160`、`30fps`、`+faststart`、无音轨、零水印，经 NVENC 高保真压缩控制安装包体积），配套同源 `1280×720` 高清封面 `.jpg`：

| 场景 ID | 中文名称 | 分辨率与帧率 | 体积 | 来源页面 |
| :--- | :--- | :--- | :--- | :--- |
| `live-ocean` | 蓝天碧海 | `3840×2160` / `30fps` / 零水印 | `30.1 MB` | https://moewalls.com/landscape/blue-ocean-live-wallpaper/ |
| `live-fuji` | 樱花富士 | `3840×2160` / `30fps` / 裁边去水印 | `21.5 MB` | https://moewalls.com/landscape/spring-sakura-mount-fuji-live-wallpaper/ |
| `live-meadow` | 晴空草坡 | `3840×2160` / `30fps` / 零水印 | `20.6 MB` | https://moewalls.com/landscape/green-meadow-under-blue-sky-live-wallpaper/ |
| `live-autumn` | 金秋静湖 | `3840×2160` / `30fps` / 裁边去水印 | `23.5 MB` | https://moewalls.com/landscape/autumn-forest-lake-live-wallpaper/ |

## 内置真实自然录音 (`resources/media/sounds/`)

| 音效 ID | 中文名称 | Mixkit 音效 ID | 说明 |
| :--- | :--- | :--- | :--- |
| `ocean` | 海浪拍岸 | `1196` | Sea waves loop |
| `rain` | 窗外细雨 | `2393` | Light rain loop |
| `stream` | 山涧清泉 | `3126` | Water flowing ambience loop |
| `forest` | 林间微风 | `1237` | Wind in the forest |
| `campfire` | 篝火噼啪 | `1330` | Campfire crackles |
| `night` | 夏夜虫鸣 | `1789` | Summer night crickets loop |

## 内置专注纯音乐 (`resources/media/music/`)

全部来自 [Mixkit](https://mixkit.co/free-stock-music/) 免费商用音乐库，遵循 [Mixkit Stock Music Free License](https://mixkit.co/license/#musicFree)：

| 曲目 ID | 中文名称 | 原曲与作者 | 流派标签 | Mixkit ID |
| :--- | :--- | :--- | :--- | :--- |
| `serene-view` | 宁静远景 · 清透低拍 | Serene View · Arulo | Lo-Fi & Chillout | `443` |
| `possible-dreams` | 微光之梦 · 轻柔古典 | Possible Dreams · Eugenio Mininni | 静谧纯钢琴 | `599` |
| `forest-mist` | 林雾低语 · 森林空灵 | Forest Mist Whispers · Alejandro Magaña | 空灵自然冥想 | `148` |
| `valley-sunset` | 山谷落日 · 暮色铺底 | Valley Sunset · Alejandro Magaña | 空灵氛围乐 | `127` |
| `beautiful-dream` | 暖梦轻爵 · 钢琴三重奏 | Beautiful Dream · Diego Nava | 深夜咖啡馆爵士 | `493` |
| `moonlight-lounge` | 月下漫想 · 深夜小调 | Lounging By Moonlight · Ahjay Stelino | 深夜小调爵士 | `40` |
| `chillax` | 松弛时刻 · 新世纪疗愈 | Chillax · Francisco Alvear | 新世纪疗愈 | `655` |

如需重新校验或拉取缺失资源，请在项目根目录运行：

```bash
npm run fetch-media
```
