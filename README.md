# 简谱 / 五线谱 调号转换器

[![test](https://github.com/CAX1602/jianpu-key-converter/actions/workflows/test.yml/badge.svg)](https://github.com/CAX1602/jianpu-key-converter/actions/workflows/test.yml)

把 **MusicXML 五线谱** 或 **文本简谱** 转换成任意 `1=` 调号的简谱（PNG 图片 + 文本）。纯前端单文件网页，零第三方依赖，不联网上传任何乐谱文件。

🌐 **在线使用：<https://cax1602.github.io/jianpu-key-converter/>**

![转换效果预览](preview.png)

## 特点

- **编码兼容**：支持 UTF-8 与 UTF-16 编码的 XML，以及 `.mxl` 内嵌 XML 的编码自动识别。
- **反复记号提示**：原谱含反复、跳房子、Segno/Coda、D.C./D.S. 时明确给出提示（本工具按谱面顺序展开输出，不自动重复演奏记号）。：没有后端、不请求任何 CDN。所有解析与绘图都在你自己的浏览器里完成，断网也能用。
- **两种输入**：
  - 五线谱：支持 MuseScore / Sibelius / Finale 导出的 `.musicxml`、`.xml` 与压缩包 `.mxl`（内置纯 JS 解压）。
  - 文本简谱：直接键入数字简谱，自动记忆上次编辑内容（`localStorage`），刷新不丢稿。
- **两种输出**：
  - 单张高清 PNG 长图（自动限制像素总量与边长，兼容手机浏览器画布上限）。
  - **A4 分页打印图**（300dpi、2480×3508 像素/页）：一页直接导出 PNG，多页自动打包成一个 ZIP。
  - 另有文本版简谱可复制或下载为 `.txt`。
- **细节支持**：
  - 多声部文件按声部选择（如梆笛 / 短膜笛）、钢琴双谱表筛选；
  - 拍号中途变化（时值以四分音符为基本单位：八分画一条减时线、二分画一条增时线）；
  - 多小节长休止（自动顺延小节号）、三连音 / 五连音等 `<time-modification>` 连音括线；
  - 双音叠置、倚音、重音、延音线 / 连线、调号内升降拼写（如 `b7`、`#4`）、力度记号与渐强渐弱；
  - 乐器移调开关：可按「记谱音高」或「实际音高（计入 `<transpose>`）」转换；另有八度整体偏移。
- **竹笛快捷预设**：内置「笛子调 + 筒音作几」快捷按钮（例如 G 调笛筒音作 2 → 自动把目标调设为 `1=C`）。

## 转换规则（重要）

**音符的实际音高不变，按目标调的 `1=` 重新写唱名数字与高低音点。**

- 例如 **A 音**：在 `1=C` 里记作 **6**，改到 `1=G` 里记作 **2**。
- 五线谱默认按「记谱音高」（即谱面音高）转成目标调简谱；移调乐器若需按发声效果看，可切换「按实际音高」。
- 文本简谱先用「原调 `1=`」把数字还原成音高，再按目标调写出。
- 小调按关系大调记 `1=`（例如 a 小调记 `1=C`，主音为 6）。

## 快速开始

- **在线**：打开 <https://cax1602.github.io/jianpu-key-converter/> 即可使用。
- **离线**：下载本仓库根目录的 [`index.html`](index.html)，双击即可在浏览器中运行（与在线版完全相同，自包含全部代码）。

### 如何从制谱软件得到 MusicXML？
- **MuseScore**：「文件 → 导出…」→ 选 **MusicXML (`*.musicxml`)** 或 **MusicXML 压缩 (`*.mxl`)**。
- **Sibelius / Finale**：Export → MusicXML。
- 图片、拍照截图或扫描 PDF 属于机器识谱（OMR）范畴，**本工具不支持**。

## 文本简谱语法速查

音符与符号之间用空格分隔。`1=X` 可在任意位置指定或切换原调。

| 含义 | 写法示例 |
| --- | --- |
| 音符 / 休止 | `5`（四分音符）、`0`（四分休止） |
| 高 / 低音点 | `1'`（高音 1）、`1''`（倍高音）；`5,`（低音 5）、`5,,`（倍低音）；也兼容直接粘贴 `1̇`、`5̣` |
| 减时线 | `5_`（八分）、`5__`（十六分）、`5___`（三十二分）；`;` 强制断开相邻减时线分组 |
| 附点 | `5_.`（附点八分）、`5.`（附点四分） |
| 增时线 | `5-`（2 拍）、`5--`（3 拍）、`5---`（4 拍）；同时写附点与增时线（如 `5.-`）会自动拆成标准音符并用延音线连接并提示 |
| 换调 | `1=G`、`1=Bb`（也可写 `1=bB`、`1=♭B`）；全角符号（如 `（ ） ： ，`）自动转半角；小节中间换调不会额外断开小节 |
| 延音线（tie） | `5 ~ 5`（可跨小节、跨行） |
| 连线（slur） | `( 5 3 )` |
| 三连音 / 连音组 | `t3[ 5_ 6_ 7_ ]`（组内按记谱音符写，自动画一条减时线并在上方标 3）；五连音写 `t5[ ... ]` |
| 双音（低:高） | `6:2'_`（`:` 前为低声部、后为高声部） |
| 小节 / 拍号 | `|` 划小节线；拍号如 `3/4` 写在行首或小节开头；**换行**另起一行简谱（左侧自动标小节号） |
| 多小节休止 | `r21` = 21 小节休止，后续小节号自动加 21 |

## 已知限制

- 不支持图片 / 扫描 PDF 识谱。
- 文本输入暂无重音与倚音专用语法（MusicXML 输入里的重音、倚音均正常出图）；文本导出不含重音标记。
- 含多声部同奏（`<backup>`）的乐段按发声时间点合并到最多两行，被后音覆盖的延留音会截断并提示；复杂复调建议先在制谱软件中分声部导出。
- 三音及以上同时发声的和弦在双行模式下保留最低与最高音。

## 源码、构建与测试

本仓库即完整项目源码（不是只有打包产物）：

```
.
├── index.html          # 构建产物（GitHub Pages 直接发布此文件，双击也可离线用）
├── template.html       # 页面模板与样式（内含 /*__CORE_JS__*/ 等占位符）
├── build.py            # 把 src/*.js 内联进 template.html 生成 index.html
├── publish_pages.py    # 提交并推送到 GitHub Pages 的 main 分支，等待线上生效与 CI 结果
├── src/
│   ├── core.js         # 调号/音高/时值计算、文本解析与序列化、MusicXML 解析、ZIP 读写
│   ├── render.js       # Canvas 2D 简谱排版、像素安全保护、A4 分页绘制
│   └── app.js          # 页面交互、localStorage、笛子指法预设、导出下载
├── tests/
│   ├── mini_xml.js     # 测试用轻量 XML DOM（无需 npm 依赖）
│   ├── test_core.js    # 核心音高、节奏、文本往返与 MusicXML 测试
│   ├── test_zip.js     # .mxl 解压与多声部测试（读取 tests/fixtures）
│   ├── test_v2.js      # 6/8、2/2、三连音、时值拆分、transpose、ZIP 写入器、画布像素测试
│   ├── test_index.js   # 直接测试构建产物 index.html（防改源码漏构建，源自 PR #1）
│   ├── test_stress.js  # 随机 MusicXML 压力测试：转换→导出文本→再导入反推音高与总时值
│   └── fixtures/       # 测试夹具（由 make_fixtures.py 生成并已提交）
├── .github/workflows/test.yml  # GitHub Actions：push 自动验证构建产物同步并在 Node 22 下跑全部测试
└── LICENSE             # MIT License
```

本地修改与发布流程（Node ≥ 18 即可跑测试，无需 `npm install`）：

```bash
python build.py
node tests/test_core.js
node tests/test_zip.js
node tests/test_v2.js
node tests/test_index.js
node tests/test_stress.js

# 提交并推送当前改动到 GitHub（Pages 与 CI 由 push 自动触发）
PYTHONIOENCODING=utf-8 python publish_pages.py
```

## 致谢

感谢 [@GMyhf](https://github.com/GMyhf) 在 [PR #1](https://github.com/CAX1602/jianpu-key-converter/pull/1) 中贡献的八度边界（`b1`/`#7`）、跨调等音拼写、多小节休止重复、倚音归属、跨行连线、移调节拍速度、UTF-16 识别与画布实测探针等修复与测试（该 PR 已与后续源码化版本融合合并）。

## 许可证

[MIT License](LICENSE)。欢迎修改、再发布；如收录改进欢迎提 PR。
