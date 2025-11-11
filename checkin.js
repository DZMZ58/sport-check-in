(() => {
  const KEY = 'quick.checkins.v1';
  const $ = sel => document.querySelector(sel);
  const dateEl = $('#currentDate');
  const timeEl = $('#currentTime');
  const yearEl = $('#year');
  const btn = $('#checkinBtn');
  const listEl = $('#historyList');
  const statusEl = $('#status');
  const netEl = $('#netStatus');

  yearEl.textContent = new Date().getFullYear();

  function format(ts) {
    const d = new Date(ts);
    const y = d.getFullYear();
    const m = String(d.getMonth()+1).padStart(2,'0');
    const da = String(d.getDate()).padStart(2,'0');
    const hh = String(d.getHours()).padStart(2,'0');
    const mm = String(d.getMinutes()).padStart(2,'0');
    const ss = String(d.getSeconds()).padStart(2,'0');
    return `${y}-${m}-${da} ${hh}:${mm}:${ss}`;
  }

  function tickClock() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth()+1).padStart(2,'0');
    const d = String(now.getDate()).padStart(2,'0');
    const hh = String(now.getHours()).padStart(2,'0');
    const mm = String(now.getMinutes()).padStart(2,'0');
    const ss = String(now.getSeconds()).padStart(2,'0');
    dateEl.textContent = `${y}-${m}-${d}`;
    timeEl.textContent = `${hh}:${mm}:${ss}`;
  }
  tickClock();
  setInterval(tickClock, 1000);

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      statusEl.textContent = '存储不可用，记录仅保留本次会话。';
      statusEl.classList.add('warn');
      return window.__mem || (window.__mem = []);
    }
  }

  function save(data) {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch (e) {
      window.__mem = data;
    }
  }

  function render() {
    const data = load().sort((a,b) => b.ts - a.ts);
    listEl.innerHTML = '';
    if (data.length === 0) {
      const li = document.createElement('li');
      li.className = 'muted';
      li.textContent = '暂无打卡记录';
      listEl.appendChild(li);
      return;
    }
    data.forEach((item, idx) => {
      const li = document.createElement('li');
      li.innerHTML = `<strong>#${data.length - idx}</strong><span>${format(item.ts)}</span>`;
      listEl.appendChild(li);
    });
  }

  function updateNetStatus() {
    netEl.textContent = navigator.onLine ? '' : '网络异常：当前设备离线';
    netEl.className = navigator.onLine ? 'net' : 'net warn';
  }
  updateNetStatus();
  window.addEventListener('online', updateNetStatus);
  window.addEventListener('offline', updateNetStatus);

  btn.addEventListener('click', () => {
    const data = load();
    const ts = Date.now();
    data.push({ ts });
    save(data);
    statusEl.textContent = `已打卡：${format(ts)}`;
    statusEl.className = 'status ok';
    render();
  });

  render();
})();