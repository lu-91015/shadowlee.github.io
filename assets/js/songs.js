// 歌切栏目：第一次点开时才加载 songs/ 里的播放器；切到别的栏目歌不断，右下角留一个小播放条
document.addEventListener('DOMContentLoaded', () => {
    const panel = document.getElementById('songs-panel');
    const mini = document.getElementById('songs-mini');
    if (!panel || !mini) return;
    const tabBtn = document.querySelector('.tab-btn[data-tab="songs"]');
    const nameEl = document.getElementById('songs-mini-name');
    const toggleBtn = document.getElementById('songs-mini-toggle');
    const root = document.documentElement;
    const shell = document.getElementById('shell');
    let frame = null;
    let song = { name: '', running: false, tap: false };

    const isOpen = () => root.classList.contains('songs-open');
    const send = (type, extra) => frame && frame.contentWindow.postMessage({ lds: type, ...extra }, location.origin);

    function load() {
        if (frame) return;
        frame = document.createElement('iframe');
        frame.title = '李豆沙歌切';
        frame.allow = 'autoplay *; encrypted-media *';
        frame.src = panel.dataset.src;
        frame.addEventListener('load', () => {
            panel.classList.add('loaded');
            send('view', { on: isOpen() });
        });
        panel.appendChild(frame);
    }

    function draw() {
        // 桌宠跟着歌摇（pet.js）
        document.dispatchEvent(new CustomEvent('song-change', { detail: { name: song.name, running: song.running } }));
        mini.hidden = isOpen() || !song.name;
        root.classList.toggle('songs-mini-on', !mini.hidden);
        mini.classList.toggle('running', song.running);
        nameEl.textContent = song.name;
        toggleBtn.setAttribute('aria-label', song.running ? '暂停' : '播放');
    }

    function sync(tab) {
        const open = tab === 'songs';
        root.classList.toggle('songs-open', open);
        if (open) {
            load();
            frame.focus();
        }
        send('view', { on: open, dir: +getComputedStyle(shell).getPropertyValue('--dir') || 1 });
        draw();
    }

    document.querySelectorAll('.tab-btn').forEach(btn => btn.addEventListener('click', () => sync(btn.dataset.tab)));

    // 鼠标移到“歌切”上就先加载，点下去时已经好了
    tabBtn.addEventListener('pointerenter', load, { once: true });

    window.addEventListener('message', e => {
        if (!frame || e.source !== frame.contentWindow || e.origin !== location.origin) return;
        if (!e.data || e.data.lds !== 'state') return;
        song = { name: String(e.data.name || ''), running: !!e.data.running, tap: !!e.data.tap };
        draw();
    });

    // 苹果手机每次重新开播可能要点一下画面才有声音，所以带用户回歌切栏目
    const play = type => {
        send(type);
        if (song.tap && (type === 'next' || !song.running)) tabBtn.click();
    };
    toggleBtn.addEventListener('click', () => play('toggle'));
    document.getElementById('songs-mini-next').addEventListener('click', () => play('next'));
    document.getElementById('songs-mini-open').addEventListener('click', () => tabBtn.click());

    // 歌切栏目开着时，空格是歌的播放和暂停，不触发随机语音（见 player.js）
    window.__songs = { isOpen, toggle: () => send('toggle'), next: () => play('next') };
});
