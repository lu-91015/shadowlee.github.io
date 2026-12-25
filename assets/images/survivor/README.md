# 幸存者 v14 美术素材库

> 生成日期：2026-12-25 · 免费 **CC0 / 公有领域** 素材，本地静态托管，无外链。
> 总计 **90 个素材包**、**8087 张图片**、约 **41.1 MB**。

## 文件怎么读

- `manifest.json`：完整文件索引（路径、宽高、pack、主题候选、图集规格、字节数）——让 GPT 用 `grep`/脚本查，不必整份读入。
- `SOURCES.md`：每个素材包的标题、作者、授权、来源链接。
- `previews/`：关键素材拼图预览（**先看这里再选素材**）：
  - `enemies-cartoon.jpg`、`enemies-monsters-71.jpg`、`bosses.jpg`
  - `maps-topdown-dungeon.jpg`、`maps-interiors.jpg`、`props.jpg`
  - `vfx-overview.jpg`、`icons-496.jpg`、`card-art.jpg`
- 素材根路径在页面里是：`String(window.SITE_BASE || '/').replace(/\/+$/, '') + '/assets/images/survivor/'`，同时兼容根站 `/` 与 `/fan/`。

## 目录总览

| 目录 | 内容 |
|---|---|
| `enemies/cartoon/` | 62 张高分辨率手绘透明底敌人/粒子（VanillaBrocker, CC0）。**普通小怪与首领的首选主风格**。 |
| `enemies/monsters-71/` | 71 张 320×320 动画表，每张 4 列×3 行、80px/帧、12 帧（最下一行留空）；适合做 27 种小怪的移动/idle 动画。 |
| `enemies/spring/`、`bosses/spring/` | 7 张高分辨率像素风大怪，可当精英/首领。 |
| `enemies/animated-skeleton/` | 43 帧俯视骷髅动画（idle 22 / move 12 / attack 9），约 241~318px 大图。 |
| `enemies/skeletons/`、`enemies/tiny-creatures/`、`enemies/kenney-monster-parts/` | 骷髅、小生物、怪物拼装部件（备用/变体）。 |
| `bosses/cartoon/`、`bosses/dungeon-crawl-upscale/` | 精选首领候选（18 张手绘大怪 + 骨龙/巨人/泰坦等 32 张 2x 放大图）。 |
| `maps/topdown-dungeon/` | **六主题地牢地图的核心**：`floors/` 32 张、`walls/` 38 张 512×384 WebP，每张含 8×6 个 64px 图块（索引 0~47，47 为透明）。已把 `#ff00ff` 透明色清成 alpha。 |
| `maps/kenney-indoor/`、`maps/office-space/`、`maps/factory/` | 室内/办公室/工厂大图块表。 |
| `maps/sci-fi/` | 科幻室内、赛博朋克、科技实验室、设施动画表、科技基地模块、暗色线缆图块。 |
| `maps/tiny-rpg-forest/`、`maps/tiny-rpg-mountain/`、`maps/zelda-like/`、`maps/legend-of-faune/`、`maps/retro/` | 像素室外/地牢/复古备选，适合混色或做贴花。 |
| `maps/denzi/` | 1363 张 32px 图块/怪物/图标/物品，按 `organized/` 目录分好类；`DENZI_CC0_32x32_tileset.png` 是总表。 |
| `maps/dungeon-crawl/` | 2836 张 32px 经典 Dungeon Crawl 图块：`dc-mon/` 怪物、`dc-dngn/` 地面/墙/祭坛/火把、`dc-misc/` 小物、`effect/` 法术效果。 |
| `maps/ctatz-topdown/` | 320 张 128px 卡通俯视场景素材（房屋/门/栅栏/花草/土地）。 |
| `props/indoor/`、`props/sci-fi/`、`props/clocks/` | 音响、收音机、电脑、家电、灯/聚光灯、地毯、沙发、科幻物件、钟表/沙漏等。 |
| `vfx/` | `explosions/`（6 条横向爆炸序列）、`particle-sheets/`（14 张 8×8 粒子表）、`spell-fx/`（10 条法术横条）、`cosmic-time/`（25 帧时间图腾）、Kenney 粒子/烟/光罩、传送门/法阵/光球/激光。 |
| `ui/` | 496 个 34px RPG 图标、Kenney 105 图标×4 变体、RPG UI 扩展、280 张奇幻边框、32 个道具、16 张技能卡面插画。 |

## 图集规格速查

| 路径 | 规格 |
|---|---|
| `enemies/monsters-71/*.png` | 320×320，4×3 帧，80×80/帧，12 帧，bottom row 空 |
| `maps/topdown-dungeon/floors|walls/*.webp` | 512×384，8×6 个 64×64 图块，索引 47 透明；`sx=(i%8)*64, sy=((i/8)|0)*64` |
| `vfx/particle-sheets/*.webp` | 1024×1024，8×8 帧，128×128/帧，64 帧 |
| `vfx/spell-fx/*.png` | 横向序列帧；每个文件的帧数/帧宽/帧高在 `manifest.json → sheetSpecs["vfx/spell-fx"].files` |
| `vfx/explosions/*.png` | 横向序列帧；正方形帧，`frames = width / height` |
| `vfx/cosmic-time/cosmic-time-strip.png` | 3750×150，25 帧，150×150/帧 |
| `props/clocks/clock-animation.png` | 1740×580，6×2 帧，290×290/帧 |
| `ui/card-art/*.webp` | 600×600，可用于选卡背景插画 |

## 推荐主题映射（供 GPT 参考，可自行优化）

### 主题 0 · 回声前厅 (`studio`, #ffb35c)
- 地板/墙面：`maps/topdown-dungeon/floors/floor-wood-01-64x64.webp`, `maps/topdown-dungeon/floors/floor-wood-1-64x64.webp`, `maps/topdown-dungeon/floors/floor-metal-01-64x64.webp`, `maps/topdown-dungeon/walls/wall-concrete-01-64x64.webp`, `maps/topdown-dungeon/walls/wall-brick-01-64x64.webp`
- 场景道具：`props/indoor/speaker.png`, `props/indoor/retro-stereo.png`, `props/indoor/2bit-radio.png`, `props/indoor/lamps/Lamp_Ceiling_C_1.png`, `maps/kenney-indoor/roguelikeIndoor_transparent.png`
- 小怪候选：`enemies/cartoon/TV.png`, `enemies/monsters-71/voltcat.png`, `enemies/monsters-71/shockeel.png`, `enemies/monsters-71/sparkcoil.png`, `enemies/monsters-71/zapfin.png`, `enemies/monsters-71/cloudlady.png`
- 首领候选：`bosses/cartoon/argus.png`, `bosses/cartoon/brad_bio.png`, `bosses/cartoon/kingshroom.png`, `bosses/cartoon/ghost.png`
- 特效候选：`vfx/particle-sheets/particlefx_01.webp`, `vfx/particle-sheets/particlefx_07.webp`, `vfx/particle-sheets/particlefx_13.webp`, `vfx/spell-fx/energy-ball.png`

### 主题 1 · 提词回廊 (`paper`, #ff9f43)
- 地板/墙面：`maps/topdown-dungeon/floors/floor-stone-1-64x64.webp`, `maps/topdown-dungeon/floors/floor-sand-01-64x64.webp`, `maps/topdown-dungeon/walls/wall-brick-01-64x64.webp`, `maps/topdown-dungeon/walls/wall-stone-01-64x64.webp`
- 场景道具：`props/indoor/office-objects.png`, `props/indoor/home-objects.png`, `props/indoor/office-appliances.png`, `maps/denzi/organized/features/sarcophagus/features_sarcophagus_a.png`
- 小怪候选：`enemies/cartoon/buggy.png`, `enemies/cartoon/golem.png`, `enemies/monsters-71/wizcap.png`, `enemies/monsters-71/sludgebucket.png`, `enemies/monsters-71/bandanaberry.png`, `enemies/monsters-71/woodchip.png`
- 首领候选：`bosses/cartoon/skell.png`, `bosses/cartoon/necro.png`, `bosses/cartoon/argus.png`, `bosses/dungeon-crawl-upscale/ettin_2x.png`
- 特效候选：`vfx/spell-fx/sign-of-fire.png`, `vfx/particle-sheets/particlefx_01.webp`, `vfx/cosmic-time/cosmic-time-strip.png`

### 主题 2 · 断线机房 (`circuit`, #7ee0ff)
- 地板/墙面：`maps/topdown-dungeon/floors/floor-metal-01-64x64.webp`, `maps/topdown-dungeon/floors/floor-glass-01-64x64.webp`, `maps/factory/factory-tileset.png`, `maps/sci-fi/scifitiles-sheet.png`, `maps/topdown-dungeon/walls/wall-metal-01-64x64.webp`, `maps/topdown-dungeon/walls/wall-glass-01-64x64.webp`, `maps/sci-fi/warped-tech-lab-tileset.png`
- 场景道具：`props/indoor/electronics-sheet.png`, `props/indoor/misc-electronics-sheet.png`, `props/sci-fi/sci-fi-object-set.png`, `maps/sci-fi/facility/computer_screen_large.png`, `props/indoor/obsolete-computers/ibm5150_animated.gif`
- 小怪候选：`enemies/cartoon/mecha.png`, `enemies/cartoon/turret.png`, `enemies/cartoon/TV.png`, `enemies/monsters-71/mechamane.png`, `enemies/monsters-71/orbitron.png`, `enemies/monsters-71/voltcat.png`
- 首领候选：`bosses/cartoon/mecha.png`, `bosses/cartoon/brad_bio.png`, `bosses/cartoon/skullwing_ether.png`, `bosses/dungeon-crawl-upscale/iron_giant_2x.png`
- 特效候选：`vfx/particle-sheets/particlefx_07.webp`, `vfx/particle-sheets/particlefx_08.webp`, `vfx/spell-fx/lightning-ball.png`, `vfx/misc/lasers-and-beams.png`

### 主题 3 · 混音熔炉 (`mixer`, #f78fb3)
- 地板/墙面：`maps/topdown-dungeon/floors/floor-metal-02-64x64.webp`, `maps/topdown-dungeon/floors/floor-stone-01-64x64.webp`, `maps/factory/factory-tileset.png`, `maps/topdown-dungeon/walls/wall-metal-02-64x64.webp`, `maps/topdown-dungeon/walls/wall-brick-03-64x64.webp`
- 场景道具：`props/indoor/speaker.png`, `props/indoor/retro-stereo.png`, `props/indoor/2bit-radio.png`, `props/indoor/futuristic-furniture.png`, `props/indoor/lamps/lamps_all.png`
- 小怪候选：`enemies/cartoon/slime_a.png`, `enemies/cartoon/bobo.png`, `enemies/cartoon/goon.png`, `enemies/cartoon/slimarhea.png`, `enemies/cartoon/worm.png`, `enemies/monsters-71/flamefloat.png`, `enemies/monsters-71/flameorb.png`, `enemies/monsters-71/pyrokit.png`, `enemies/monsters-71/emberiris.png`
- 首领候选：`bosses/cartoon/dragon.png`, `bosses/cartoon/golem.png`, `bosses/cartoon/gili.png`, `bosses/spring/springlord.png`
- 特效候选：`vfx/spell-fx/fireball.png`, `vfx/spell-fx/fire-slash.png`, `vfx/spell-fx/fire-scissors.png`, `vfx/spell-fx/spider-fire.png`, `vfx/explosions/explosion-1.png`, `vfx/particle-sheets/particlefx_10.webp`, `vfx/particle-sheets/particlefx_11.webp`

### 主题 4 · 午夜舞台 (`stage`, #ffd166)
- 地板/墙面：`maps/topdown-dungeon/floors/floor-wood-02-64x64.webp`, `maps/topdown-dungeon/floors/floor-stone-03-64x64.webp`, `maps/topdown-dungeon/walls/wall-concrete-02-64x64.webp`, `maps/topdown-dungeon/walls/wall-glass-02-64x64.webp`
- 场景道具：`props/indoor/lamps/Light_Spot_1.png`, `props/indoor/lamps/Lamp_Ceiling_C_1.png`, `props/indoor/oriental-rug.png`, `props/indoor/couches.png`, `maps/kenney-indoor/roguelikeIndoor_transparent.png`
- 小怪候选：`enemies/cartoon/skullwing.png`, `enemies/cartoon/skullwing_fire.png`, `enemies/cartoon/ghost.png`, `enemies/cartoon/shadow.png`, `enemies/cartoon/bat_little.png`, `enemies/monsters-71/lanterngull.png`, `enemies/monsters-71/rosewing.png`, `enemies/monsters-71/shadejaw.png`, `enemies/monsters-71/sombractus.png`
- 首领候选：`bosses/cartoon/skullwing_ether.png`, `bosses/cartoon/ghost.png`, `bosses/cartoon/necro.png`, `bosses/spring/sakuraspirit.png`
- 特效候选：`vfx/kenney-light-masks/cone_composed_a.webp`, `vfx/kenney-light-masks/fan_a_gradient.webp`, `vfx/kenney-smoke/Flash/flash00.webp`, `vfx/misc/orbs/Orbz/Orb of Flame.png`, `vfx/misc/summoning-circles/circle-2.webp`

### 主题 5 · 下播钟楼 (`clock`, #4dd0e1)
- 地板/墙面：`maps/topdown-dungeon/floors/floor-stone-02-64x64.webp`, `maps/topdown-dungeon/floors/floor-sand-02-64x64.webp`, `maps/topdown-dungeon/walls/wall-brick-02-64x64.webp`, `maps/topdown-dungeon/walls/wall-concrete-03-64x64.webp`
- 场景道具：`props/clocks/clock-animation.png`, `props/clocks/sand-clock.png`, `props/clocks/simple-clock-16x16.png`, `props/indoor/lamps/Torch_1.png`, `maps/denzi/organized/features/sarcophagus/features_sarcophagus_b.png`
- 小怪候选：`enemies/cartoon/skell.png`, `enemies/cartoon/zumbi.png`, `enemies/animated-skeleton/skeleton-idle_0.png`, `enemies/monsters-71/arcticcube.png`, `enemies/monsters-71/frostytoon.png`, `enemies/monsters-71/glaciermite.png`, `enemies/monsters-71/turtlwheel.png`, `enemies/monsters-71/wizcap.png`
- 首领候选：`bosses/cartoon/skell.png`, `bosses/cartoon/necro.png`, `bosses/dungeon-crawl-upscale/bone_dragon_2x.png`, `bosses/dungeon-crawl-upscale/frost_giant_2x.png`
- 特效候选：`vfx/cosmic-time/cosmic-time-strip.png`, `vfx/spell-fx/blue-column.png`, `vfx/spell-fx/lightning-ball.png`, `vfx/particle-sheets/particlefx_14.webp`, `vfx/particle-sheets/particlefx_08.webp`


> 透明底色提示：优先使用已有 alpha 通道的 `enemies/cartoon/`、`enemies/monsters-71/`、`maps/topdown-dungeon/`（已清 `#ff00ff`）等；`maps/sci-fi/scifi_sheet.png`、`maps/sci-fi/spr_tiles_scifi.png`、`maps/kenney-roguelike-rpg/Spritesheet/roguelikeSheet_magenta.png`、部分 `maps/denzi/` 旧图块使用洋红/亮粉作为透明色。要用它们时请在离屏 canvas 里把洋红像素（`r>235,g<40,b>220`）抠成透明，或改用同目录的透明版（如 `roguelikeSheet_transparent.png`）。
>
> 说明：`maps/topdown-dungeon/` 的图块带 Wang 边角信息，最稳妥的用法是预渲染时**随机/按固定种子挑选中间区域图块**（如索引 13、14、21、22 附近）铺满，再用墙图块做边；不要依赖未加载完成的图。若主题需要 32px 复古混搭，可从 `maps/denzi/` 与 `maps/dungeon-crawl/` 取贴花。

## 素材包清单

| ID | 作者 | 图片数 | 安装目录 | 说明 |
|---|---|---:|---|---|
| `16x16-animated-critters` | patvanmackelberg | 1 | `` |  |
| `16x16-dungeon-tiles` | ETTiNGRiNDER | 80 | `` |  |
| `16x16-dungeon-tiles-nes-remake` | ETTiNGRiNDER | 2 | `` |  |
| `16x16-puny-dungeon-tileset` | Shade | 9 | `` |  |
| `24-x-scifi-cyberpunk-tiles` | Hyptosis | 1 | `maps/sci-fi/scifi_sheet.png` | 192x384 赛博朋克图块 |
| `2bit-radio` | ZaninDevelopers | 1 | `props/indoor/2bit-radio.png` | 516x516 复古收音机 |
| `2d-spell-effects` | Mikodrak | 10 | `vfx/spell-fx/` | 10 条横向透明底法术序列帧（火球/火符/光柱/闪电球/黑烟/雨/能量球/火焰剪/火斩/蜘蛛火），帧数见 manifest sheets |
| `32px-electronics` | Airos | 2 | `props/indoor/electronics-*.png` | 32px 电子设备素材表 |
| `32x32-dungeon-tileset` | stealthix | 1 | `` |  |
| `4-summoning-circles` | Luke.RUSTLTD | 4 | `vfx/misc/summoning-circles/` | 4 张 1000x1000 召唤法阵（已转 WebP） |
| `496-pixel-art-icons-for-medievalfantasy-rpg` | Henrique Lazarini (7Soul1) (Submitted by gnola14 ) | 496 | `ui/icons-496/` | 496 张 34x34 装备/食物/药水/书本/武器等 RPG 图标 |
| `8x8-critter-pack` | patvanmackelberg | 1 | `` |  |
| `adventure-awaits-asset-pack-10` | IshtartPixels | 133 | `maps/adventure-awaits/` | 133 张 16px 像素场景图块 + 预览 |
| `animated-explosions` | ansimuz | 6 | `vfx/explosions/` | 6 条横向爆炸序列帧：正方形帧，frames = width / height |
| `animated-particle-effects-1` | para | 14 | `vfx/particle-sheets/` | 14 张 1024x1024 粒子/圆环/火焰序列图：8x8 网格，128px/帧，64 帧；已转 WebP |
| `animated-top-down-zombie` | rileygombart | 43 | `enemies/animated-skeleton/` | 43 帧俯视骷髅动画：idle 22 帧、move 12 帧、attack 9 帧；320px 级大图 |
| `background-wire-tile-kit` | Reactorcore | 17 | `maps/sci-fi/wire-kit/` | 34 张暗色电线/管线 16px 图块 |
| `blue-castle-top-down` | Destron | 1 | `` |  |
| `cartoon-enemies` | VanillaBrocker | 80 | `enemies/cartoon/, bosses/cartoon/` | 62 张高分辨率手绘透明底敌人；含 slime/ghost/dragon/golem/mecha/necro/skullwing/turret/TV 等；`ptcl_*` 和 `Particles.png` 可当粒子/光环 |
| `classical-ruin-tiles` | surt | 1 | `` |  |
| `clock-animation` | AntumDeluge | 2 | `props/clocks/clock-animation.png` | 1740x580 钟表 12 帧图（6 列 x 2 行，约 290px/帧） |
| `cosmic-time-magic-effect` | Cethiel | 2 | `vfx/cosmic-time/` | 25 帧 150x150 宇宙时间魔法图腾，已拼成 3750x150 横条 |
| `denzis-public-domain-art` | DENZI (Submitted by MedicineStorm ) | 1363 | `maps/denzi/` | 1363 张 32px 地牢图块/怪物/图标/物品，目录按 floor/monsters/icons/items 组织；含 32x48 怪物总表 |
| `dungeon-crawl-32x32-tiles` | Chris Hamons (maintainer) (Submitted by MedicineStorm ) | 2836 | `maps/dungeon-crawl/` | 2836 张 32px 地牢图块/怪物/效果/物品（dc-mon、dc-dngn、dc-misc、effect 等） |
| `dungeon-crawl-selected-upscale` | Drummyfish | 32 | `bosses/dungeon-crawl-upscale/` | 32 张 2x 放大版 Dungeon Crawl 图：骨龙、巨人、泰坦、双头巨人、法术/装备图标 |
| `dungeon-tileset-32x32` | Enyph Games | 16 | `` |  |
| `factory-tileset` | rubberduck | 1 | `maps/factory/` | 832x512 深色工厂/机械/金属墙地面素材表，适合机房/混音熔炉 |
| `filthy-ectoplasm` | Winternaut | 1 | `vfx/misc/ectoplasm.png` | 64x64 灵质 |
| `fireball-projectile` | prushik | 1 | `vfx/misc/fireball-projectile.png` | 7x60 火球弹体（极简像素） |
| `flare-effect-blender` | Clint Bellanger | 1 | `vfx/misc/flare.png` | 256x256 镜头光晕 |
| `free-cc0-top-down-tileset-template-pixel-art` | rgsdev | 12 | `` |  |
| `futuristic-ish-furniture-set` | adythewolf | 1 | `props/indoor/futuristic-furniture.png` | 256x128 未来风家具 |
| `home-objects` | Jannax | 1 | `props/indoor/home-objects.png` | 192x192 家居物件 |
| `indoor-office-appliances` | semtex99 | 1 | `props/indoor/office-appliances.png` | 160x160 办公电器图块 |
| `kenney-fantasy-ui-borders` | Kenney | 280 | `ui/kenney-fantasy-borders/` | Kenney 奇幻 UI 边框/面板/分隔线 280 张 |
| `kenney-game-icons` | Kenney | 420 | `ui/kenney-game-icons/` | Kenney 105 个图标 x 黑/白 x 1x/2x |
| `kenney-light-masks` | Kenney | 57 | `vfx/kenney-light-masks/` | Kenney 57 张圆形/环形/扇形/锥形光罩，已转 WebP |
| `kenney-micro-roguelike` | Kenney | 166 | `maps/kenney-micro-roguelike/` | Kenney 8x8 微型 roguelike 彩色图块 |
| `kenney-monster-builder` | Kenney | 178 | `enemies/kenney-monster-parts/` | Kenney 怪物拼装部件（178 张 2x 透明 PNG），可拼首领/变体 |
| `kenney-particle-pack` | Kenney | 96 | `vfx/kenney-particles/` | Kenney 96 张 512px 粒子（火焰/魔法/烟/火花/斩击等），已转 WebP |
| `kenney-roguelike-rpg` | Kenney | 5 | `maps/kenney-roguelike-rpg/` | Kenney 16x16 Roguelike/RPG 精灵表与示例地图（1700+ 资产） |
| `kenney-smoke-particles` | Kenney | 43 | `vfx/kenney-smoke/` | Kenney 43 张 512px 白烟/爆炸/闪光，已转 WebP |
| `kenney-tiny-dungeon` | Kenney | 136 | `maps/kenney-tiny-dungeon/` | Kenney 16x16 微型地牢图块 |
| `kenney-tiny-town` | Kenney | 136 | `maps/kenney-tiny-town/` | Kenney 16x16 微型城镇图块 |
| `kenney-ui-rpg-expansion` | Kenney | 87 | `ui/kenney-rpg-expansion/` | Kenney RPG UI 扩展 87 张（按钮/边框/进度条/格子） |
| `lamps-lights-n-torches` | Reactorcore | 28 | `props/indoor/lamps/` | 28 张灯具/聚光灯/火把/手电筒小 sprite |
| `lasers-and-beams` | Rawdanitsu | 1 | `vfx/misc/lasers-and-beams.png` | 490x446 激光/光束精灵表 |
| `legend-of-faune` | ansimuz | 92 | `maps/legend-of-faune/` | ansimuz 的 32px 森林/角色/怪物动画素材 |
| `mini-dungeon-tileset` | nazaire | 1 | `` |  |
| `misc-household-items-and-more` | NaRNeRZz | 1 | `props/indoor/household-items.png` | 288x160 万圣节/家居小物 |
| `monsters-71` | Hensji801 | 71 | `enemies/monsters-71/` | 71 张 320x320 动画表：4 列 x 3 行，80x80/帧，共 12 帧，最下一行留空；适合小怪 idle/移动循环 |
| `obsolete-computers` | Viergacht | 10 | `props/indoor/obsolete-computers/` | 老式电脑/动画 GIF，适合机房主题 |
| `office-objects` | malek elsady | 1 | `props/indoor/office-objects.png` | 456x480 办公室物件 |
| `office-space-tileset` | no2games | 1 | `maps/office-space/` | 480x192 办公室/走廊/门/家具素材表 |
| `office-stuff` | MSavioti | 6 | `props/indoor/office-stuff/` | 6 张 48/64px 办公室人物/图表 |
| `old-computer-hardware` | edomin | 35 | `props/indoor/old-computer-hardware/` | 37 张 64px 老电脑硬件（Apple II/III 等） |
| `oriental-rug` | AntumDeluge | 1 | `props/indoor/oriental-rug.png` | 96x96 地毯，可做舞台/录音棚装饰 |
| `pixel-art-castle-tileset` | rubberduck | 3 | `` |  |
| `pixel-couches` | iletzy | 1 | `props/indoor/couches.png` | 151x64 沙发 |
| `portals` | LetargicDev | 2 | `vfx/misc/portals/` | 2 张传送门光环 |
| `retro-stereo-sprite` | inog | 1 | `props/indoor/retro-stereo.png` | 64x64 复古音响 |
| `roguedb32` | SpiderDave | 1 | `` |  |
| `roguedb32-plus-add-on-tiles` | dannorder | 1 | `` |  |
| `roguelike-indoor-pack` | Kenney | 2 | `maps/kenney-indoor/` | 457x305 室内家具/墙面/地板素材表，适合录音棚/舞台/钟楼 |
| `rpg-town-pixel-art-assets` | ansimuz | 7 | `` |  |
| `sand-clock` | sonild | 1 | `props/clocks/sand-clock.png` | 863x1363 沙漏 |
| `sci-fi-facility-asset-pack` | HaywardMorihara | 31 | `maps/sci-fi/facility/` | 31 张科幻设施/守卫/电脑/传送门/传送带动画表 |
| `sci-fi-interior-tiles` | Buch | 1 | `maps/sci-fi/scifitiles-sheet.png` | 448x192 科幻室内墙面、地板、面板 |
| `sci-fi-interior-tiles-47-autotile-edition` | Nikles | 1 | `maps/sci-fi/spr_tiles_scifi.png` | 512x256 科幻室内自动图块 |
| `sci-fi-object-set` | Jannax | 1 | `props/sci-fi/sci-fi-object-set.png` | 224x96 科幻物件 |
| `sci-fi-top-down-tileset-unfinished-cursors` | adythewolf | 1 | `maps/sci-fi/futuristic_tileset.png` | 150x195 俯视科幻图块 |
| `shiny-orbs-64x64` | Mumu | 20 | `vfx/misc/orbs/` | 19 张 64x64 发光球体 |
| `simple-clock-16x16` | MSavioti | 1 | `props/clocks/simple-clock-16x16.png` | 128x16 8 帧 16px 时钟 |
| `skeletons-rework` | AntumDeluge | 32 | `enemies/skeletons/` | 3/4 视角骷髅战士（多个比例）；可做小怪/精英 |
| `speaker` | PhoxSillanpaa | 1 | `props/indoor/speaker.png` | 64x64 音响 |
| `spell-set` | Scribe | 16 | `ui/card-art/` | 16 张 600x600 技能卡面插画（火矢/冰锥/复活/暗影/附魔/元素概念），已转 WebP |
| `spooky-castle-tileset` | Buch | 2 | `` |  |
| `spring-monster-pack` | tiopalada | 14 | `enemies/spring/, bosses/spring/` | 7 张高分辨率像素风大怪；适合精英/首领 |
| `tech-base-modules` | Reactorcore | 108 | `maps/sci-fi/tech-base-modules/` | 108 张 48/96px 科技基地地板/墙/模块 |
| `tiny-creatures` | Clint Bellanger | 183 | `enemies/tiny-creatures/` | 16x16 小生物/宠物，可用于小怪变体、环境生物、掉落小物 |
| `tiny-rpg-forest` | ansimuz | 64 | `maps/tiny-rpg-forest/` | 32px 森林地牢图块、物件、slime/树怪/鼹鼠动画帧 |
| `tiny-rpg-mountain-tileset` | ansimuz | 4 | `maps/tiny-rpg-mountain/` | 32px 山地图块 + 预览 |
| `tiny-top-down-pack` | Screaming Brain Studios | 1 | `` |  |
| `top-down-asset-pack-1-ctatz` | CTatz | 320 | `maps/ctatz-topdown/` | 320 张 128px 俯视卡通场景素材：房屋/门/栅栏/花草/地面等 + PreviewSheet |
| `top-down-asset-pack-10` | IshtartPixels | 128 | `` |  |
| `topdown-dungeon-pack` | Screaming Brain Studios | 70 | `maps/topdown-dungeon/` | 70 张 512x384 无缝地牢 Wang tileset：8x6 个 64px 图块，共 48 块，第 47 块已透明；已清除 ff00ff 并转 WebP |
| `two-dungeon-wall-tilesets` | rubberduck | 2 | `` |  |
| `ultimate-power-up-items-pack` | sujit1717 | 32 | `ui/powerups/` | 32 张 128x128 金币/宝石/胶囊等道具 |
| `warped-top-down-tech-lab-2` | ansimuz | 2 | `maps/sci-fi/warped-tech-lab-*` | 320x208 俯视科技实验室图块 + 预览 |
| `zelda-like-tilesets-and-sprites` | ArMM1998 | 8 | `maps/zelda-like/` | 地牢/野外图块与角色、物件 |

## 授权

全部素材来自 OpenGameArt / Kenney 的 **CC0 1.0（公有领域）** 条目，可商用、可修改、无需署名；详细出处见 `SOURCES.md`。请保留本 README 与 SOURCES 记录以便追溯。若后续引入非 CC0 素材，请单独登记授权。
