---
layout: default
title: 沙按钮
description: 李豆沙非官方粉丝站：语音按钮、表情包、歌切与小游戏
---

<!-- 网站外壳：插画铺满整屏，栏目都“贴”在画上。样式在 shell.css，场景、贴纸和气泡在 shell.js -->
<div class="shell" id="shell" data-scene="1" data-tab="voices">

  <!-- 背景插画（amb 是压得很小的同一张图，用来铺色） -->
  <div class="art" aria-hidden="true">
    <img class="art-amb" id="art-amb" alt="">
    <img class="art-main" id="art-main" alt="">
    <img class="art-main art-blur" id="art-blur" alt="">
  </div>
  <button type="button" class="poke" id="poke" aria-label="戳她一下，随机放一句"></button>
  <div class="stickers" id="stickers"></div>

  <!-- 栏目 -->
  <nav class="tab-bar" aria-label="栏目">
    <button type="button" class="tab-btn active" data-tab="voices" aria-pressed="true">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4"/></svg>语音
    </button>
    <button type="button" class="tab-btn" data-tab="emotes" aria-pressed="false">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5s1.2 2 3.5 2 3.5-2 3.5-2M9 9.500v.5M15 9.500v.5"/></svg>表情
    </button>
    <button type="button" class="tab-btn" data-tab="songs" aria-pressed="false">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg>歌切
    </button>
    <button type="button" class="tab-btn" data-tab="replays" aria-pressed="false">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7"/><path d="m20.500 20.500-5-5M9 7.800v5.400l4.300-2.700z"/></svg>录播
    </button>
    <button type="button" class="tab-btn" data-tab="games" aria-pressed="false">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8h10a5 5 0 0 1 5 5v1a4 4 0 0 1-7 2.500H9A4 4 0 0 1 2 14v-1a5 5 0 0 1 5-5zM7 11v4M5 13h4M16 12v.1M18.5 14v.1"/></svg>游戏
    </button>
  </nav>

  <!-- 语音 -->
  <section id="voices-panel" class="tab-panel active">
    <h1 class="site-title">沙按钮<small>李豆沙非官方粉丝站</small></h1>
    <div class="voice-controls">
      <button type="button" id="random-btn" class="control-btn primary">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 9v.1M15 9v.1M9 15v.1M15 15v.1M12 12v.1"/></svg>随便来一句
      </button>
      <button type="button" id="stop-btn" class="control-btn">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>停
      </button>
      <label class="control-btn toggle"><input type="checkbox" id="allow-overlap">可以叠着放</label>
      <label class="control-btn toggle"><input type="checkbox" id="dont-stop">一直循环</label>
    </div>
    <div class="voices-container">
      {% for cat in site.data.voices.categories %}
        {% capture path_match %}/assets/audio/{{ cat.id }}/{% endcapture %}
        {% assign files = site.static_files | where_exp:"file", "file.path contains path_match" %}
        {% if files.size > 0 %}
          <section class="voice-category" data-dir="{{ cat.id }}">
            <h3>{{ cat.name }}</h3>
            <div class="buttons-grid">
              {% for file in files %}
                {% assign name = file.name | split: "." | first %}
                <button type="button" class="voice-btn" data-audio="{{ file.path | relative_url }}">{{ name }}</button>
              {% endfor %}
            </div>
          </section>
        {% endif %}
      {% endfor %}
    </div>
  </section>
  <!-- 她嘴边的气泡：正在放哪一句 -->
  <div class="say idle" id="now-playing" aria-live="polite">戳我也行，注意音量</div>

  <!-- 表情 -->
  <section id="emotes-panel" class="tab-panel">
    <div class="notebook">
      <label class="emote-search">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4-4"/></svg>
        <input type="search" id="emote-search" placeholder="搜表情名字" aria-label="搜表情" autocomplete="off">
      </label>

      <!-- 分类筛选（根据 meta 中的实际分类动态生成） -->
      {% assign meta = site.data.emotes_meta %}
      {% assign dynamic_categories = "" | split: "" %}
      {% for item in meta.items %}
        {% for cat in item.categories %}
          {% unless dynamic_categories contains cat %}
            {% assign dynamic_categories = dynamic_categories | push: cat %}
          {% endunless %}
        {% endfor %}
      {% endfor %}
      <div class="filter-tags" id="emote-filters" role="group" aria-label="按分类筛选">
        <button type="button" class="filter-tag active" data-filter="all">全部</button>
        {% for cat in dynamic_categories %}
          <button type="button" class="filter-tag" data-filter="{{ cat }}">{{ cat }}</button>
        {% endfor %}
        <button type="button" class="filter-tag" data-filter="other">其他</button>
      </div>

      <div class="emotes-grid" id="emotes-grid">
        {% if meta and meta.items and meta.items.size > 0 %}
          {% for item in meta.items %}
            {% assign ea = site.data.emote_assets[item.file] %}
            {% if ea %}{% assign em_media = ea.media %}{% assign em_thumb = ea.thumb %}{% else %}{% assign em_media = item.file %}{% assign em_thumb = item.file %}{% endif %}
            <button type="button" class="emote-card" title="{{ item.name }}" data-categories="{% if item.categories and item.categories.size > 0 %}{{ item.categories | join: ',' }}{% else %}other{% endif %}" data-name="{{ item.name }}" data-src="{{ '/assets/images/emotes/' | append: em_media | relative_url }}">
              <img src="{{ '/assets/images/emotes/' | append: em_thumb | relative_url }}" alt="{{ item.name }}" loading="lazy">
            </button>
          {% endfor %}
        {% else %}
          <p class="empty-hint">还没有表情图片。登录管理面板上传，或在 <code>assets/images/emotes/</code> 放入图片。</p>
        {% endif %}
        <p class="empty-hint" id="emotes-none" hidden>没找到这个表情，换个词试试。</p>
      </div>
    </div>

    <!-- 大图预览 -->
    <div class="emote-preview">
      <div class="emote-photo">
        <img id="emote-preview-img" alt="表情预览" style="display:none;">
        <div id="emote-preview-placeholder" class="preview-placeholder">暂无预览</div>
        <h2 id="emote-preview-title">请选择表情</h2>
      </div>
      <div class="emote-actions">
        <button type="button" class="control-btn primary" id="emote-stick">贴到画上</button>
        <button type="button" class="control-btn" id="emote-copy">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6a2 2 0 0 1 2-2h8"/></svg>复制
        </button>
        <button type="button" class="control-btn" id="emote-save">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></svg>下载
        </button>
        <button type="button" class="control-btn" id="refresh-emotes" title="随机挑选一个表情包">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M9 9v.1M15 9v.1M9 15v.1M15 15v.1M12 12v.1"/></svg>随机
        </button>
      </div>
    </div>
  </section>

  <!-- 歌切（第一次点开时才加载 songs/ 里的播放器） -->
  <section id="songs-panel" class="tab-panel songs-panel" data-src="{{ '/songs/' | relative_url }}">
    <p class="songs-loading">歌切加载中…</p>
  </section>
  <div class="songs-mini" id="songs-mini" role="region" aria-label="正在放的歌切" hidden>
    <button type="button" class="songs-mini-open" id="songs-mini-open" title="回到歌切">
      <img src="{{ '/songs/assets/f1.webp' | relative_url }}" alt="" loading="lazy">
      <span class="songs-mini-name" id="songs-mini-name"></span>
    </button>
    <button type="button" class="songs-mini-btn" id="songs-mini-toggle" aria-label="播放">
      <svg class="ico-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4v16l13-8z"/></svg>
      <svg class="ico-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>
    </button>
    <button type="button" class="songs-mini-btn" id="songs-mini-next" aria-label="下一首">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 5h2.500v14H16zM4 5l11 7-11 7z"/></svg>
    </button>
  </div>

  <!-- 录播：搜她在直播里说过的话。数据在 replays/，第一次点开时才加载；逻辑在 replays.js -->
  <section id="replays-panel" class="tab-panel" data-base="{{ '/replays/' | relative_url }}">
    <div class="notebook rp-book">
      <form class="rp-form" id="rp-form" role="search">
        <label class="emote-search">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4-4"/></svg>
          <input type="search" id="rp-q" placeholder="搜她在直播里说过的话" aria-label="搜她在直播里说过的话" autocomplete="off" enterkeyhint="search" maxlength="40">
        </label>
        <button type="submit" class="control-btn primary">搜</button>
      </form>
      <div class="rp-bar">
        <div class="rp-mode" id="rp-mode" role="group" aria-label="怎么找">
          <button type="button" class="rp-tag active" data-mode="word" aria-pressed="true">精确搜索</button>
          <button type="button" class="rp-tag" data-mode="sense" aria-pressed="false">模糊搜索</button>
        </div>
        <div class="rp-years" id="rp-years" role="group" aria-label="按年份看"></div>
        <button type="button" class="rp-tag" id="rp-order">新的在前</button>
      </div>
      <div class="rp-list" id="rp-list" aria-live="polite"></div>
    </div>
    <div class="rp-side" id="rp-side">
      <div class="emote-photo rp-photo">
        <div class="rp-screen" id="rp-screen"></div>
        <button type="button" class="rp-close" id="rp-close" aria-label="关掉录播">×</button>
        <h2 id="rp-title"></h2>
        <p class="rp-when" id="rp-when"></p>
      </div>
      <div class="rp-talk" id="rp-talk" aria-label="前后说的话"></div>
    </div>
  </section>

  <!-- 游戏 -->
  <section id="games-panel" class="tab-panel">
    <div class="games-grid">
      <button type="button" class="game-card" data-game="merge" data-merge-mode="classic" aria-label="打开合成天下经典版">
        <img src="{{ '/assets/images/covers/merge.webp' | relative_url }}" alt="" width="960" height="600" loading="lazy">
        <span class="game-card-desc">相同的豆沙碰在一起，合成更大的</span>
        <span class="game-card-best" data-best-for="merge"></span>
      </button>
      <button type="button" class="game-card" data-game="merge" data-merge-mode="rogue" aria-label="打开合成天下肉鸽版">
        <img src="{{ '/assets/images/covers/merge-rogue.webp' | relative_url }}" alt="" width="960" height="600" loading="lazy">
        <span class="game-card-desc">三选一卡牌无上限叠加，冲击 22,966,160</span>
        <span class="game-card-best" data-best-for="merge_rogue"></span>
      </button>
      <button type="button" class="game-card" data-game="card_rogue" aria-label="打开豆沙牌局 表情包远征">
        <img src="{{ '/assets/images/covers/card-rogue.webp' | relative_url }}" alt="" width="960" height="600" loading="lazy">
        <span class="game-card-desc">四大职业、三幕地图，1–4 人同屏合作打首领</span>
        <span class="game-card-best" data-best-for="card_rogue"></span>
      </button>
      <button type="button" class="game-card" data-game="td" aria-label="打开豆沙塔防 守住直播间">
        <img src="{{ '/assets/images/covers/td.webp' | relative_url }}" alt="" width="960" height="600" loading="lazy">
        <span class="game-card-desc">请同事来建塔，拦住冲向直播间的粉丝</span>
        <span class="game-card-best" data-best-for="td"></span>
      </button>
      <button type="button" class="game-card" data-game="survivor" aria-label="打开豆沙幸存者 同事合体">
        <img src="{{ '/assets/images/covers/survivor.webp' | relative_url }}" alt="" width="960" height="600" loading="lazy">
        <span class="game-card-desc">十分钟闯五站，打赢同事就能请对方入队</span>
        <span class="game-card-best" data-best-for="survivor"></span>
      </button>
      <button type="button" class="game-card" data-game="idle" aria-label="打开李豆沙的直播间">
        <img src="{{ '/assets/images/covers/idle.webp' | relative_url }}" alt="" width="960" height="600" loading="lazy">
        <span class="game-card-desc">挂机攒人气、涨粉丝，集齐全部衣服</span>
        <span class="game-card-best" data-best-for="idle"></span>
      </button>
      <button type="button" class="game-card" data-game="slot" aria-label="打开熊猫老虎机">
        <img src="{{ '/assets/images/covers/slot.webp' | relative_url }}" alt="" width="960" height="600" loading="lazy">
        <span class="game-card-desc">从 500 分转到 1000 分，三档难度</span>
        <span class="game-card-best" data-best-for="slot"></span>
      </button>
      <button type="button" class="game-card" data-game="breakout" aria-label="打开熊猫打砖块">
        <img src="{{ '/assets/images/covers/breakout.webp' | relative_url }}" alt="" width="960" height="600" loading="lazy">
        <span class="game-card-desc">清空砖块进入下一关，越往后球越快</span>
        <span class="game-card-best" data-best-for="breakout"></span>
      </button>
      <button type="button" class="game-card" data-game="flappy" aria-label="打开李豆沙 Flappy">
        <img src="{{ '/assets/images/covers/flappy.webp' | relative_url }}" alt="" width="960" height="600" loading="lazy">
        <span class="game-card-desc">骑着扫帚穿过竹林，别撞上竹子</span>
        <span class="game-card-best" data-best-for="flappy"></span>
      </button>
      <button type="button" class="game-card" data-game="jump" aria-label="打开熊猫跳一跳">
        <img src="{{ '/assets/images/covers/jump.webp' | relative_url }}" alt="" width="960" height="600" loading="lazy">
        <span class="game-card-desc">按住蓄力、松开起跳，落在正中心有连击</span>
        <span class="game-card-best" data-best-for="jump"></span>
      </button>
      <button type="button" class="game-card" data-game="bamboo" aria-label="打开熊猫竹林跳">
        <img src="{{ '/assets/images/covers/bamboo.webp' | relative_url }}" alt="" width="960" height="600" loading="lazy">
        <span class="game-card-desc">三根竹子间跳来跳去，撞飞瓢虫、接住闹钟</span>
        <span class="game-card-best" data-best-for="bamboo"></span>
      </button>
      <button type="button" class="game-card" data-game="number" aria-label="打开熊猫大胃王">
        <img src="{{ '/assets/images/covers/number.webp' | relative_url }}" alt="" width="960" height="600" loading="lazy">
        <span class="game-card-desc">吃掉数字比你小的熊猫，长到 22966160 就赢</span>
        <span class="game-card-best" data-best-for="number"></span>
      </button>
    </div>
  </section>

  <!-- 换场景 -->
  <div class="scene-pick" id="scene-pick" role="group" aria-label="换场景">
    <button type="button" data-scene="1" title="星海" aria-label="场景：星海"><img src="{{ '/songs/assets/f1.webp' | relative_url }}" alt=""></button>
    <button type="button" data-scene="2" title="蓝猫" aria-label="场景：蓝猫"><img src="{{ '/songs/assets/f2.webp' | relative_url }}" alt=""></button>
    <button type="button" data-scene="3" title="气球" aria-label="场景：气球"><img src="{{ '/songs/assets/f3.webp' | relative_url }}" alt=""></button>
    <button type="button" data-scene="4" title="竹林" aria-label="场景：竹林"><img src="{{ '/songs/assets/f4.webp' | relative_url }}" alt=""></button>
    <button type="button" data-scene="5" title="涂鸦" aria-label="场景：涂鸦"><img src="{{ '/songs/assets/f5.webp' | relative_url }}" alt=""></button>
    <button type="button" data-scene="6" title="小屋" aria-label="场景：小屋"><img src="{{ '/songs/assets/f6.webp' | relative_url }}" alt=""></button>
    <button type="button" class="about-open" id="about-open" title="关于本站" aria-label="关于本站">?</button>
    <button type="button" class="pet-toggle" id="pet-toggle" aria-label="魔法熊猫桌宠" aria-pressed="false" hidden><img src="{{ '/assets/images/pet/face.webp' | relative_url }}" alt=""></button>
  </div>

  <!-- 关于：链接、来源、声明、管理入口 -->
  <div class="sheet-wrap" id="about" hidden>
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="about-title">
      <button type="button" class="sheet-close" data-close-sheet aria-label="关闭">×</button>
      <h2 id="about-title">沙按钮</h2>
      <p>李豆沙的非官方粉丝站。音频与表情来源直播和B站投稿。</p>
      <ul class="about-links">
        <li><a href="https://space.bilibili.com/1703797642/" target="_blank" rel="noopener">李豆沙的 B站空间</a></li>
        <li><a href="https://www.bilibili.com/video/BV12c411D7j4" target="_blank" rel="noopener">点我听歌</a></li>
        <li><a href="https://www.bilibili.com/video/BV1Z2bpznEag" target="_blank" rel="noopener">支持百合厨女子的恋爱理论</a></li>
        <li><a href="https://github.com/lu-91015/shadowlee.github.io" target="_blank" rel="noopener">本项目</a>，请在GitHub参与翻译、增补音频或提出建议</li>
      </ul>
      <p>友情链接：暂无</p>
      <p class="disclaimer-line">本站为爱好者作品，和PSPLIVE官方没有关联</p>
      <div class="about-admin">
        <button type="button" id="admin-toggle" class="control-btn small">管理登录</button>
        <button type="button" id="admin-open" class="control-btn small" hidden>打开管理面板</button>
      </div>
    </div>
  </div>

  <!-- 管理上传面板（默认隐藏，登录后显示） -->
  <section id="admin-panel" class="admin-panel" style="display:none;">
    <div class="admin-header">
      <h3>本地管理</h3>
      <button id="admin-hide" class="control-btn small">收起</button>
      <button id="admin-logout" class="control-btn small">退出登录</button>
    </div>
    <p class="admin-tip">此功能把文件暂存在当前浏览器中，仅本地可见。如需永久保存，请把文件放进仓库后重新部署。</p>

    <div class="upload-tabs">
      <button class="upload-tab active" data-upload="emote">上传表情</button>
      <button class="upload-tab" data-upload="voice">上传语音</button>
    </div>

    <div class="upload-form active" id="upload-emote-form">
      <label>分类前缀（用于筛选，多分类用逗号分隔）：</label>
      <input type="text" id="upload-emote-category" placeholder="cute">
      <label>选择图片（可多选批量上传，名称取文件名）：</label>
      <input type="file" id="upload-emote-file" accept="image/*" multiple>
      <button id="upload-emote-btn" class="control-btn">批量上传表情</button>
    </div>

    <div class="upload-form" id="upload-voice-form">
      <label>分类目录（如 cute / 日常）：</label>
      <input type="text" id="upload-voice-category" placeholder="日常">
      <label>语音名称：</label>
      <input type="text" id="upload-voice-name" placeholder="拜拜，快滚吧">
      <label>选择音频：</label>
      <input type="file" id="upload-voice-file" accept="audio/*">
      <button id="upload-voice-btn" class="control-btn">上传语音</button>
    </div>

    <div class="local-files">
      <h4>本地缓存列表</h4>
      <ul id="local-files-list"></ul>
      <button id="clear-local" class="control-btn small danger">清空本地缓存</button>
    </div>

    <div class="manage-categories">
      <h4>管理表情（支持改名与多分类，用逗号分隔）</h4>
      <div id="manage-cat-list"></div>
    </div>
  </section>

  <!-- 密码弹窗 -->
  <div id="login-modal" class="modal" style="display:none;">
    <div class="modal-content">
      <h3>管理员登录</h3>
      <input type="password" id="login-password" placeholder="输入密码">
      <div class="modal-actions">
        <button id="login-cancel" class="control-btn small">取消</button>
        <button id="login-submit" class="control-btn small">登录</button>
      </div>
    </div>
  </div>
</div>

  <!-- 游戏弹窗（全屏舞台） -->
  <div id="game-modal" class="game-modal" style="display:none;" aria-hidden="true">
    <div class="game-modal-content" role="dialog" aria-modal="true" aria-labelledby="game-modal-title">
      <header class="game-head">
        <button type="button" class="game-head-btn game-back-btn" data-close-modal aria-label="返回">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M15 18l-6-6 6-6" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
          <span>返回</span>
        </button>
        <h2 class="game-head-title" id="game-modal-title"></h2>
        <div class="game-head-actions">
          <button type="button" class="game-head-btn" id="game-lb-btn" title="排行榜" aria-label="排行榜">🏆<span class="game-head-btn-text">榜单</span></button>
          <button type="button" class="game-head-btn" id="game-sound-toggle" title="音效开关" aria-label="音效开关" aria-pressed="true">🔊</button>
          <button type="button" class="game-head-btn" id="game-fullscreen-btn" title="浏览器全屏" aria-label="浏览器全屏">⛶<span class="game-head-btn-text">全屏</span></button>
          <button type="button" class="game-modal-close" data-close-modal aria-label="关闭游戏">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>
          </button>
        </div>
      </header>
      <div class="game-modal-body" id="game-modal-body">

        <div class="game-instance" id="game-idle" data-game="idle" data-title="李豆沙的直播间" style="display:none;">
          <div class="game-hud">
            <span class="hud-chip"><span class="hud-label">人气</span><span class="hud-num" id="idle-pop">0</span></span>
            <span class="hud-chip"><span class="hud-num idle-rate" id="idle-pps">0/秒</span></span>
            <span class="hud-chip best"><span class="hud-label">粉丝</span><span class="hud-num" id="idle-fans">0</span></span>
            <button type="button" class="hud-btn" id="idle-mute" aria-label="关闭声音" aria-pressed="false">🔊</button>
          </div>
          <div class="idle-stage" id="idle-stage" role="button" aria-label="给豆沙打 call">
            <img class="idle-outfit" id="idle-outfit" alt="当前衣服">
            <div class="idle-live"><span class="idle-live-dot"></span>LIVE <span id="idle-viewers">1 人在看</span></div>
            <div class="idle-danmaku" id="idle-danmaku" aria-hidden="true"></div>
            <div class="idle-fx" id="idle-fx"></div>
            <div class="idle-event" id="idle-event" hidden><i></i><span></span></div>
            <div class="idle-reveal" id="idle-reveal" hidden></div>
            <div class="idle-toast" id="idle-toast" role="status" aria-live="polite"></div>
          </div>
          <div class="idle-gate" id="idle-gate"></div>
          <div class="idle-tabs" role="tablist">
            <button type="button" class="idle-tab active" data-tab="gen" role="tab" aria-selected="true">设备</button>
            <button type="button" class="idle-tab" data-tab="wardrobe" role="tab" aria-selected="false">衣柜</button>
          </div>
          <div class="idle-gen-panel">
            <div class="idle-modes" role="group" aria-label="一次买几个">
              <button type="button" class="idle-mode active" data-mode="1">×1</button>
              <button type="button" class="idle-mode" data-mode="10">×10</button>
              <button type="button" class="idle-mode" data-mode="max">最多</button>
            </div>
            <div class="idle-list" id="idle-list"></div>
          </div>
          <div class="idle-wardrobe" id="idle-wardrobe" hidden></div>
        </div>

        <div class="game-instance" id="game-slot" data-game="slot" data-title="熊猫老虎机" style="display:none;">
          <div class="game-hud">
            <span class="hud-chip"><span class="hud-label">得分</span><span class="hud-num" id="slot-score">500</span></span>
            <span class="hud-chip"><span class="hud-label">目标</span><span class="hud-num">1000</span></span>
            <span class="hud-chip"><span class="hud-label">每转</span><span class="hud-num" id="slot-bet">25</span></span>
          </div>
          <div class="slot-modes" role="group" aria-label="难度">
            <button type="button" class="slot-mode active" data-mode="easy">简单 · 3 轴</button>
            <button type="button" class="slot-mode" data-mode="normal">普通 · 4 轴</button>
            <button type="button" class="slot-mode" data-mode="hard">困难 · 5 轴</button>
          </div>
          <div class="slot-cabinet">
            <div class="slot-reels" id="slot-reels"></div>
            <div class="slot-result" id="slot-result" aria-live="polite">点“旋转”开始</div>
          </div>
          <div class="slot-actions">
            <button type="button" id="slot-spin" class="game-btn primary">旋转</button>
            <button type="button" id="slot-reset" class="game-btn">重开</button>
          </div>
          <div class="slot-info">
            <div class="slot-pool">
              <span class="slot-info-label">本局图池</span>
              <span class="slot-pool-list" id="slot-pool"></span>
            </div>
            <table class="slot-paytable" id="slot-paytable" aria-label="赔率"></table>
          </div>
        </div>

        <div class="game-instance" id="game-breakout" data-game="breakout" data-title="熊猫打砖块" style="display:none;">
          <div class="game-hud">
            <span class="hud-chip"><span class="hud-label">得分</span><span class="hud-num" id="breakout-score">0</span></span>
            <span class="hud-chip"><span class="hud-label">关卡</span><span class="hud-num" id="breakout-level">1</span></span>
            <span class="hud-chip"><span class="hud-label">生命</span><span class="hud-num hud-lives" id="breakout-lives">3</span></span>
            <span class="hud-chip best"><span class="hud-label">最高</span><span class="hud-num" id="breakout-best">0</span></span>
          </div>
          <div class="game-screen" style="--ratio: 420 / 620;">
            <canvas id="breakout-canvas" width="420" height="620"></canvas>
          </div>
          <p class="game-tip">移动鼠标或手指控制竹子挡板，也可以用 ← →；🐼 熊猫砖 30 分，硬砖两击 25 分，💣 炸弹砖会炸开周围并触发连锁；接住 ↔ 加宽 / ×3 多球 / ❄ 减速 / ♥ 加命</p>
        </div>

        <div class="game-instance" id="game-merge" data-game="merge" data-title="合成天下" style="display:none;">
          <div class="merge-shell">
            <aside class="merge-side merge-left">
              <div class="merge-card merge-score-card">
                <div class="merge-card-kicker">SCORE · 本局得分</div>
                <div class="merge-score-big" id="merge-score">0</div>
                <div class="merge-paper-divider"></div>
                <div class="merge-stat"><span>最高分</span><b id="merge-best">0</b></div>
                <div class="merge-stat"><span>合成次数</span><b id="merge-merges">0</b></div>
                <div class="merge-stat"><span>最高解锁</span><b id="merge-highest">—</b></div>
                <div class="merge-save-line" id="merge-save-status">进度自动保存在本机</div>
              </div>
              <div class="merge-card merge-skill-card">
                <div class="merge-card-head">
                  <span class="merge-card-title">豆沙技能</span>
                  <span class="merge-energy-text" id="merge-energy-text">0 / 5 费</span>
                </div>
                <div class="merge-energy-bar" id="merge-energy-bar" aria-hidden="true">
                  <span class="merge-energy-seg"><i></i></span>
                  <span class="merge-energy-seg"><i></i></span>
                  <span class="merge-energy-seg"><i></i></span>
                  <span class="merge-energy-seg"><i></i></span>
                  <span class="merge-energy-seg"><i></i></span>
                </div>
                <div class="merge-energy-sub" id="merge-energy-sub">再投 20 只 +1 费</div>
                <div class="merge-skill-grid">
                  <button type="button" class="merge-skill-btn" data-skill="choose" data-cost="1" title="1费：指定下一个掉落的表情">
                    <span class="merge-skill-cost">1费</span>
                    <span class="merge-skill-icon">🎯</span>
                    <span class="merge-skill-name">沙沙点名</span>
                    <span class="merge-skill-desc">指定下一个</span>
                  </button>
                  <button type="button" class="merge-skill-btn" data-skill="remove" data-cost="4" title="4费：点选移出场上一只豆沙">
                    <span class="merge-skill-cost">4费</span>
                    <span class="merge-skill-icon">🧺</span>
                    <span class="merge-skill-name">豆沙没收</span>
                    <span class="merge-skill-desc">移出任意一只</span>
                  </button>
                  <button type="button" class="merge-skill-btn" data-skill="shake" data-cost="3" title="3费：摇一摇，让场上的豆沙随机换到新位置">
                    <span class="merge-skill-cost">3费</span>
                    <span class="merge-skill-icon">🫨</span>
                    <span class="merge-skill-name">摇一摇</span>
                    <span class="merge-skill-desc">随机换位置</span>
                  </button>
                  <button type="button" class="merge-skill-btn" data-skill="swap" data-cost="2" title="2费：点选两只豆沙互换位置">
                    <span class="merge-skill-cost">2费</span>
                    <span class="merge-skill-icon">🔁</span>
                    <span class="merge-skill-name">沙沙换位</span>
                    <span class="merge-skill-desc">两只互换</span>
                  </button>
                </div>
              </div>
              <div class="merge-card merge-rogue-card" id="merge-rogue-card" hidden>
                <div class="merge-card-head">
                  <span class="merge-card-title">🎲 肉鸽卡组</span>
                  <span class="merge-rogue-shields" id="merge-rogue-shields">🛡 0/3</span>
                </div>
                <div class="merge-rogue-stats" id="merge-rogue-stats">卡牌进度 0/25 · 技能槽 4 · 基础分 0</div>
                <div class="merge-rogue-deck" id="merge-rogue-deck">卡组（0）：尚未选牌</div>
                <div class="merge-rogue-contract" id="merge-rogue-contract" hidden></div>
                <div class="merge-rogue-skill-title">主动技能（手动释放，消耗使用次数 · 悬停查看效果）</div>
                <div class="merge-rogue-active-list" id="merge-rogue-active-list"></div>
              </div>
              <button type="button" class="merge-lb-btn" id="merge-lb-open">🏆 查看排行榜</button>
              <div class="merge-card merge-bonus-card" id="merge-bonus-card" title="当前场上最高阶豆沙达到第 4 阶起，每高一阶所有合成得分 ×2；删除高阶球倍率会下降">
                <div class="merge-bonus-label">当前合成加成</div>
                <div class="merge-bonus-main" id="merge-multiplier">×1</div>
                <div class="merge-bonus-own" id="merge-bonus-own">当前拥有：场上还没有豆沙</div>
                <div class="merge-bonus-rate" id="merge-bonus-rate">获得 ×1 分数倍率</div>
              </div>
            </aside>

            <div class="merge-stage">
              <div class="merge-stage-frame" id="merge-stage-frame">
                <canvas id="merge-canvas" width="400" height="600"></canvas>
                <div class="merge-loading" id="merge-loading">
                  <span class="merge-spinner" aria-hidden="true"></span>
                  <span>正在挑选本局表情…</span>
                </div>
                <div class="merge-danger-badge" id="merge-danger-badge" hidden>
                  <span>要溢出了！</span>
                  <strong id="merge-danger-timer">5.0s</strong>
                </div>
                <div class="merge-skill-banner" id="merge-skill-banner" hidden>
                  <span id="merge-skill-banner-text"></span>
                  <button type="button" id="merge-skill-cancel">取消</button>
                </div>
                <div class="merge-toast" id="merge-toast" hidden></div>
              </div>
              <p class="game-tip">左右移动选位置，点击 / 空格掉落 · ← → 瞄准 · P 暂停 · R 重开 · 右下角切换 🎲 肉鸽模式（球载主动技能在左侧点击释放 / 25 次合成三选一卡牌 / 独立榜单）</p>
            </div>

            <aside class="merge-side merge-right">
              <div class="merge-card merge-next-card">
                <div class="merge-card-title">下一个</div>
                <div class="merge-next-pedestal"><img id="merge-next" alt="下一个" draggable="false"></div>
                <div class="merge-next-name" id="merge-next-name">—</div>
              </div>
              <div class="merge-card merge-atlas-card">
                <div class="merge-card-head">
                  <span class="merge-card-title">豆沙图鉴</span>
                  <span class="merge-atlas-count" id="merge-atlas-count">12 阶</span>
                </div>
                <div class="merge-atlas" id="merge-atlas"></div>
              </div>
              <div class="merge-card merge-rogue-bonus-card" id="merge-rogue-bonus-card" hidden>
                <div class="merge-card-head">
                  <span class="merge-card-title">✨ 当前加成</span>
                  <span class="merge-atlas-count" id="merge-rogue-bonus-count">0 项</span>
                </div>
                <div class="merge-rogue-bonus-list" id="merge-rogue-bonus-list"></div>
              </div>
              <button type="button" class="merge-end-btn" id="merge-end-btn" title="主动结束本局并结算（需再点一次确认）">🏁 结束本局</button>
            </aside>
            <button type="button" class="merge-mode-toggle" id="merge-mode-toggle" aria-pressed="false" title="当前为经典模式：点击切换到 Roguelike 模式（独立榜单）">🎲 肉鸽模式</button>
          </div>

          <!-- 肉鸽技能悬停提示 -->
          <div class="merge-rogue-tooltip" id="merge-rogue-tooltip" role="tooltip" hidden></div>

          <!-- 指定下一个 -->
          <div class="merge-modal" id="merge-choose-modal" hidden>
            <div class="merge-modal-card merge-choose-card" role="dialog" aria-modal="true" aria-label="沙沙点名">
              <h3>沙沙点名</h3>
              <p class="merge-modal-sub">消耗 <strong>1 费</strong>，指定下一个掉落的表情</p>
              <div class="merge-choose-grid" id="merge-choose-grid"></div>
              <button type="button" class="game-btn" id="merge-choose-cancel">算了</button>
            </div>
          </div>

          <!-- 肉鸽三选一卡牌 -->
          <div class="merge-modal merge-card-modal" id="merge-card-modal" hidden>
            <div class="merge-modal-card merge-card-pick-card" role="dialog" aria-modal="true" aria-label="肉鸽卡牌三选一">
              <div class="merge-modal-clip" aria-hidden="true"></div>
              <h3>🎴 三选一 · 肉鸽卡牌</h3>
              <p class="merge-modal-sub" id="merge-card-sub"></p>
              <div class="merge-card-choices" id="merge-card-choices"></div>
              <div class="merge-modal-tip">卡牌从普通/稀有/史诗/传说中抽取；抽到传说「阶层微缩」后再选择要缩小的阶级。固定加分卡重复选择可升级（每级 ×2），立即得分卡每级 ×1.5；卡牌倍率、即时/技能得分加成、技能槽与护盾等均可无限叠加，不设上限。</div>
            </div>
          </div>

          <!-- 本局结算 -->
          <div class="merge-modal" id="merge-result-modal" hidden>
            <div class="merge-modal-card merge-result-card" role="dialog" aria-modal="true" aria-label="本局结算">
              <div class="merge-modal-clip" aria-hidden="true"></div>
              <h3 id="merge-result-title">豆沙报告 · 本局结算</h3>
              <div class="merge-result-hero">
                <div class="merge-result-avatar"><img id="merge-result-img" alt="最高解锁"></div>
                <div class="merge-result-tier" id="merge-result-tier">豆沙粒</div>
              </div>
              <div class="merge-result-stats">
                <div class="merge-stat-box"><span>本局得分</span><strong id="merge-result-score">0</strong></div>
                <div class="merge-stat-box"><span>合成次数</span><strong id="merge-result-merges">0</strong></div>
                <div class="merge-stat-box"><span>用时</span><strong id="merge-result-time">0:00</strong></div>
                <div class="merge-stat-box"><span>到达上限用时</span><strong id="merge-result-captime">—</strong></div>
                <div class="merge-stat-box"><span>12 阶合成</span><strong id="merge-result-topmerges">0</strong></div>
                <div class="merge-stat-box"><span>历史最高</span><strong id="merge-result-best">0</strong></div>
              </div>
              <div class="merge-result-deck" id="merge-result-deck" hidden></div>
              <div class="merge-new-record" id="merge-new-record" hidden>★ 刷新历史最高分！</div>
              <div class="merge-submit-box">
                <div class="merge-submit-row">
                  <input id="merge-nickname" type="text" class="merge-nickname-input" maxlength="12" placeholder="输入昵称上榜（1～12字）" autocomplete="nickname">
                  <button type="button" class="merge-submit-btn" id="merge-submit">提交上榜</button>
                </div>
                <div class="merge-feedback" id="merge-submit-feedback" hidden></div>
              </div>
              <div class="merge-modal-actions">
                <button type="button" class="game-btn" id="merge-result-lb">排行榜</button>
                <button type="button" class="game-btn primary" id="merge-again">再来一局</button>
              </div>
            </div>
          </div>

          <!-- 排行榜 -->
          <div class="merge-modal" id="leaderboard-modal" hidden>
            <div class="merge-modal-card lb-card" role="dialog" aria-modal="true" aria-label="合成天下排行榜">
              <div class="merge-modal-clip" aria-hidden="true"></div>
              <div class="lb-header">
                <h3>🏆 豆沙合成榜</h3>
                <button type="button" class="lb-close" id="lb-close" aria-label="关闭排行榜">×</button>
              </div>
              <div class="lb-tabs" role="tablist">
                <button type="button" class="lb-tab active" data-scope="all" role="tab" aria-selected="true">总榜</button>
                <button type="button" class="lb-tab" data-scope="week" role="tab" aria-selected="false">本周榜</button>
              </div>
              <div class="lb-status" id="lb-status" hidden>加载中…</div>
              <div class="lb-list" id="lb-list"></div>
              <div class="lb-note" id="lb-note" hidden></div>
            </div>
          </div>
        </div>

        <div class="game-instance" id="game-flappy" data-game="flappy" data-title="李豆沙 Flappy" style="display:none;">
          <div class="game-hud">
            <span class="hud-chip best"><span class="hud-label">最高</span><span class="hud-num" id="flappy-best">0</span></span>
          </div>
          <div class="game-screen" style="--ratio: 400 / 600;">
            <canvas id="flappy-canvas" width="400" height="600"></canvas>
          </div>
          <p class="game-tip">点击画面或按空格往上飞</p>
        </div>

        <div class="game-instance" id="game-jump" data-game="jump" data-title="熊猫跳一跳" style="display:none;">
          <div class="game-hud">
            <span class="hud-chip"><span class="hud-label">得分</span><span class="hud-num" id="jump-score">0</span></span>
            <span class="hud-chip"><span class="hud-label">连击</span><span class="hud-num" id="jump-combo">0</span></span>
            <span class="hud-chip best"><span class="hud-label">最高</span><span class="hud-num" id="jump-best">0</span></span>
          </div>
          <div class="jump-skins" id="jump-skins" role="group" aria-label="选择角色"></div>
          <div class="game-screen jump-screen" style="--ratio: 400 / 600;">
            <canvas id="jump-canvas" width="400" height="600"></canvas>
            <div class="jump-pop-layer" id="jump-pop" aria-hidden="true"></div>
            <div class="jump-charge" id="jump-charge" hidden><span></span></div>
            <div class="jump-overlay" id="jump-overlay" hidden></div>
          </div>
          <p class="game-tip">按住画面或空格蓄力，松开起跳。角色模型来自 <a href="https://github.com/shaw-core/ShadowLee_It-s-MyGO-" target="_blank" rel="noopener">ShadowLee: It's MyGO!</a></p>
        </div>

        <div class="game-instance" id="game-bamboo" data-game="bamboo" data-title="熊猫竹林跳" style="display:none;">
          <div class="game-hud">
            <span class="hud-chip"><span class="hud-label">得分</span><span class="hud-num" id="bamboo-score">0</span></span>
            <span class="hud-chip"><span class="hud-label">时间</span><span class="hud-num" id="bamboo-time">45</span></span>
            <span class="hud-chip best"><span class="hud-label">最高</span><span class="hud-num" id="bamboo-best">0</span></span>
            <button type="button" class="hud-btn" id="bamboo-mute" aria-label="关闭音效" aria-pressed="false">🔊</button>
          </div>
          <div class="game-screen" style="--ratio: 400 / 600;">
            <canvas id="bamboo-canvas" width="400" height="600"></canvas>
          </div>
          <p class="game-tip">点画面左半 / 右半边（或按 ← →）跳到旁边的竹子</p>
        </div>

        <div class="game-instance" id="game-number" data-game="number" data-title="熊猫大胃王" style="display:none;">
          <div class="game-hud">
            <span class="hud-chip"><span class="hud-label">我的数字</span><span class="hud-num" id="number-value">1</span></span>
            <span class="hud-chip"><span class="hud-label">吃掉</span><span class="hud-num" id="number-eaten">0</span></span>
            <span class="hud-chip best"><span class="hud-label">最高</span><span class="hud-num" id="number-best">0</span></span>
          </div>
          <div class="game-screen" style="--ratio: 400 / 600;">
            <canvas id="number-canvas" width="400" height="600"></canvas>
          </div>
          <p class="game-tip">鼠标或手指指向哪里就往哪里走，也可以用方向键 / WASD；场上有随机道具（⚡迅捷 / 🛡护盾 / 🧲磁吸 / ✦暴食），后期会出现暴走熊猫，长时间不吃东西数字会流失</p>
        </div>

        <div class="game-instance" id="game-card_rogue" data-game="card_rogue" data-title="豆沙牌局 · 表情包远征" style="display:none;">
          <div id="cr-app"></div>
        </div>

        <div class="game-instance" id="game-td" data-game="td" data-title="豆沙塔防 · 守住直播间" style="display:none;"></div>
        <div class="game-instance" id="game-survivor" data-game="survivor" data-title="豆沙幸存者 · 同事合体" style="display:none;">
          <div id="sv-app"></div>
        </div>
      </div>
    </div>
  </div>


<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600&display=swap">
<link rel="stylesheet" href="{{ '/assets/css/style.css' | relative_url }}?v=16">
<link rel="stylesheet" href="{{ '/assets/css/theme.css' | relative_url }}?v=14">
<link rel="stylesheet" href="{{ '/assets/fonts/shell/kuaile.css' | relative_url }}?v=1">
<link rel="stylesheet" href="{{ '/assets/fonts/marker/marker.css' | relative_url }}?v=1">
<link rel="stylesheet" href="{{ '/assets/css/shell.css' | relative_url }}?v=2">
<link rel="stylesheet" href="{{ '/assets/css/songs.css' | relative_url }}?v=2">
<link rel="stylesheet" href="{{ '/assets/css/replays.css' | relative_url }}?v=1">
<link rel="stylesheet" href="{{ '/assets/css/card-rogue.css' | relative_url }}?v=14">
<link rel="stylesheet" href="{{ '/assets/css/survivor.css' | relative_url }}?v=1">
<link rel="stylesheet" href="{{ '/assets/css/td.css' | relative_url }}?v=1">
<link rel="stylesheet" href="{{ '/assets/css/pet.css' | relative_url }}?v=1">
<script>
  window.SITE_BASE = "{{ '/' | relative_url }}";
  // Cloudflare Worker 上传服务地址（同时用于排行榜接口，见 worker/README.md）
  window.UPLOAD_WORKER_URL = "https://shadowlee.1557852185.workers.dev";
  // 服务器版使用同源本地接口（PostgreSQL + 本地服务）
  window.LEADERBOARD_API_URL = "{{ '/api/leaderboard' | relative_url }}";
  // GitHub Pages 是纯静态站点，改用 Cloudflare Worker 的排行榜接口
  if (/(^|\.)github\.io$/i.test(location.hostname)) {
    window.LEADERBOARD_API_URL = "https://shadowlee.1557852185.workers.dev";
  }
  // 表情元数据（构建时注入），用于分类管理与多分类渲染
  window.EMOTE_META = {{ site.data.emotes_meta | jsonify }};
</script>
<script src="{{ '/assets/js/emote-merge-meta.js' | relative_url }}?v=1" defer></script>
<script src="{{ '/assets/js/player.js' | relative_url }}?v=16" defer></script>
<script src="{{ '/assets/js/songs.js' | relative_url }}?v=2" defer></script>
<script src="{{ '/assets/js/replays-sense.js' | relative_url }}?v=1" defer></script>
<script src="{{ '/assets/js/replays.js' | relative_url }}?v=1" defer></script>
<script src="{{ '/assets/js/shell.js' | relative_url }}?v=1" defer></script>
<script src="{{ '/assets/js/game-modal.js' | relative_url }}?v=26" defer></script>
<script src="{{ '/assets/js/leaderboard.js' | relative_url }}?v=13" defer></script>
<script src="{{ '/assets/js/game-slot.js' | relative_url }}?v=16" defer></script>
<script src="{{ '/assets/js/game-breakout.js' | relative_url }}?v=17" defer></script>
<script src="{{ '/assets/js/game-merge.js' | relative_url }}?v=44" defer></script>
<script src="{{ '/assets/js/game-flappy.js' | relative_url }}?v=16" defer></script>
<script type="module" src="{{ '/assets/js/game-jump.js' | relative_url }}?v=15"></script>
<script src="{{ '/assets/js/game-number.js' | relative_url }}?v=20" defer></script>
<script src="{{ '/assets/js/game-bamboo.js' | relative_url }}?v=2" defer></script>
<script src="{{ '/assets/js/game-idle.js' | relative_url }}?v=4" defer></script>
<script src="{{ '/assets/js/game-card-rogue.js' | relative_url }}?v=20" defer></script>
<script src="{{ '/assets/js/game-survivor.js' | relative_url }}?v=15" defer></script>
<script src="{{ '/assets/js/game-td.js' | relative_url }}?v=1" defer></script>
<script src="{{ '/assets/js/pet-panda.js' | relative_url }}?v=1" defer></script>
<script src="{{ '/assets/js/pet.js' | relative_url }}?v=1" defer></script>
