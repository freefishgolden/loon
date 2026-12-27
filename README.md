# 自用 Loon 资源

个人自用的 Loon 插件与脚本合集，按用途分类。插件均为远程引用：复制插件的 raw 链接到 Loon「插件」里添加即可，脚本由插件自动拉取。

## 📅 签到 checkin/

每日自动签到类。首次使用需打开对应 App 进入签到/余额页抓取凭证（只存手机本地），之后按定时自动运行。

| 插件 | 说明 | 定时 | 安装 |
|---|---|---|---|
| 高德地图签到 | 打车福利中心里程 + 会员成长值签到 | 09:10 | [amap-checkin.plugin](https://raw.githubusercontent.com/freefishgolden/loon/main/checkin/amap-checkin.plugin) |
| 中国移动签到（QX改） | 首页签到领流量，ZenmoFeiShi QX 版改 Loon，autoLogin 续票禁用 | 08:05 | [cmcc-sign-loon.plugin](https://raw.githubusercontent.com/freefishgolden/loon/main/checkin/cmcc-sign-loon.plugin) |
| 中国联通签到（Surge改） | 28 天话费红包 + 月签有礼，多账号，Tag36 Surge 版改 Loon | 08:15 | [unicom-sign-loon.plugin](https://raw.githubusercontent.com/freefishgolden/loon/main/checkin/unicom-sign-loon.plugin) |
| PingMe 签到（QX改） | 每日签到 + 5 次视频奖励 | 08:25 | [pingme-loon.plugin](https://raw.githubusercontent.com/freefishgolden/loon/main/checkin/pingme-loon.plugin) |
| WeTalk 签到（QX改） | 每日签到 + 5 次视频奖励 | 08:55 | [wetalk-loon.plugin](https://raw.githubusercontent.com/freefishgolden/loon/main/checkin/wetalk-loon.plugin) |
| WeTalk/PingMe 账号抓取 | 抓取账号数据同步到 Worker（@Yu9191） | — | [checkin.plugin](https://raw.githubusercontent.com/freefishgolden/loon/main/checkin/checkin.plugin) |

## 🧹 净化 pure/

去广告、页面净化类。

| 插件 | 说明 | 安装 |
|---|---|---|
| 中国联通净化（Surge改） | 联通 App 去广告 + 净化设置面板（我的 → 净化设置），Tag36 Surge 版改 Loon | [unicom-pure-loon.plugin](https://raw.githubusercontent.com/freefishgolden/loon/main/pure/unicom-pure-loon.plugin) |

## 🔓 解锁 unlock/

会员/功能解锁类。

| 插件 | 说明 | 安装 |
|---|---|---|
| DreamfaceVIP | Dreamface 会员 | [DreamfaceVIP.plugin](https://raw.githubusercontent.com/freefishgolden/loon/main/unlock/DreamfaceVIP.plugin) |
| 波波老师 Premium | boboteacher 会员 | [boboteachervip.plugin](https://raw.githubusercontent.com/freefishgolden/loon/main/unlock/boboteachervip.plugin) |
| KK键盘无限变声 | 解锁 KK 键盘变声次数限制 | [kk_voice.plugin](https://raw.githubusercontent.com/freefishgolden/loon/main/unlock/kk_voice.plugin) |
| X网页版会员标签 | （占位，待补充） | [X网页版会员标签.plugin](https://raw.githubusercontent.com/freefishgolden/loon/main/unlock/X%E7%BD%91%E9%A1%B5%E7%89%88%E4%BC%9A%E5%91%98%E6%A0%87%E7%AD%BE.plugin) |

## 🛠 工具 tools/

| 插件 | 说明 | 安装 |
|---|---|---|
| toggle location | Apple 定位修改（wloc） | [toggle location.plugin](https://raw.githubusercontent.com/freefishgolden/loon/main/tools/toggle%20location.plugin) |

## 其他

- `widgets.fwd`：Forward 小组件包（二进制，保留在根目录）

## 说明

- 签到凭证只保存在手机 Loon 本地存储，不经过本仓库。
- 部分插件改自上游作者（ZenmoFeiShi、Tag36 等），出处见各插件文件头注释；仅供个人学习自用。
