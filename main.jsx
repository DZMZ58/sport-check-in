const { useState, useEffect, useMemo, useRef } = React;

// ---- Utilities ----
const day = window.dayjs;
const STORAGE_KEY = 'fitness.app.v1';

function loadStore() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || { users: [], sessions: {}, workouts: {}, goals: {}, resetTokens: {} };
  } catch (e) {
    return { users: [], sessions: {}, workouts: {}, goals: {}, resetTokens: {} };
  }
}
function saveStore(store) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
}

function uuid() {
  return Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
}

// ---- Auth & Data Layer (local fallback) ----
const api = {
  register: async ({ email, phone, password, name }) => {
    const s = loadStore();
    if (s.users.some(u => u.email === email || (phone && u.phone === phone))) {
      throw new Error('邮箱或手机号已存在');
    }
    const id = uuid();
    const user = { id, email, phone: phone || '', password, name: name || '新用户', createdAt: Date.now() };
    s.users.push(user);
    saveStore(s);
    return { id, email, phone, name };
  },
  login: async ({ account, password }) => {
    const s = loadStore();
    const user = s.users.find(u => u.email === account || u.phone === account);
    if (!user || user.password !== password) throw new Error('账号或密码错误');
    const token = uuid();
    s.sessions[token] = { userId: user.id, createdAt: Date.now() };
    saveStore(s);
    return { token, user: { id: user.id, email: user.email, phone: user.phone, name: user.name } };
  },
  me: async (token) => {
    const s = loadStore();
    const sess = s.sessions[token];
    if (!sess) throw new Error('未登录');
    const user = s.users.find(u => u.id === sess.userId);
    return { id: user.id, email: user.email, phone: user.phone, name: user.name };
  },
  updateProfile: async (token, { name, phone }) => {
    const s = loadStore();
    const sess = s.sessions[token];
    const i = s.users.findIndex(u => u.id === sess.userId);
    if (i < 0) throw new Error('用户不存在');
    s.users[i].name = name || s.users[i].name;
    s.users[i].phone = phone || s.users[i].phone;
    saveStore(s);
    const u = s.users[i];
    return { id: u.id, email: u.email, phone: u.phone, name: u.name };
  },
  requestReset: async ({ account }) => {
    const s = loadStore();
    const user = s.users.find(u => u.email === account || u.phone === account);
    if (!user) throw new Error('用户不存在');
    const token = Math.random().toString(36).slice(2, 8).toUpperCase();
    s.resetTokens[token] = { userId: user.id, expiresAt: Date.now() + 15 * 60_000 };
    saveStore(s);
    return { token }; // 预览环境直接显示，真实后端会邮件/短信发送
  },
  resetPassword: async ({ token, newPassword }) => {
    const s = loadStore();
    const rec = s.resetTokens[token];
    if (!rec || rec.expiresAt < Date.now()) throw new Error('令牌无效或已过期');
    const i = s.users.findIndex(u => u.id === rec.userId);
    s.users[i].password = newPassword;
    delete s.resetTokens[token];
    saveStore(s);
    return { ok: true };
  },
  createWorkout: async (token, workout) => {
    const s = loadStore();
    const sess = s.sessions[token];
    if (!sess) throw new Error('未登录');
    const id = uuid();
    const rec = { id, ...workout, date: workout.date || day().format('YYYY-MM-DD'), userId: sess.userId, createdAt: Date.now() };
    if (!s.workouts[sess.userId]) s.workouts[sess.userId] = [];
    s.workouts[sess.userId].push(rec);
    saveStore(s);
    return rec;
  },
  listWorkouts: async (token) => {
    const s = loadStore();
    const sess = s.sessions[token];
    const list = s.workouts[sess.userId] || [];
    return list.sort((a,b) => day(b.date).valueOf() - day(a.date).valueOf());
  },
  stats: async (token) => {
    const s = loadStore();
    const sess = s.sessions[token];
    const list = s.workouts[sess.userId] || [];
    const byDate = {};
    for (const w of list) {
      byDate[w.date] = byDate[w.date] || { duration: 0, intensitySum: 0, count: 0 };
      byDate[w.date].duration += Number(w.duration || 0);
      byDate[w.date].intensitySum += Number(w.intensity || 1);
      byDate[w.date].count += 1;
    }
    const last30 = [...Array(30)].map((_, i) => day().subtract(29 - i, 'day').format('YYYY-MM-DD'));
    const series = last30.map(d => byDate[d]?.duration || 0);
    const weekTotals = {};
    list.forEach(w => {
      const week = day(w.date).startOf('week').format('YYYY-MM-DD');
      weekTotals[week] = (weekTotals[week] || 0) + Number(w.duration || 0);
    });
    const monthTotals = {};
    list.forEach(w => {
      const month = day(w.date).format('YYYY-MM');
      monthTotals[month] = (monthTotals[month] || 0) + Number(w.duration || 0);
    });
    return { last30Labels: last30, last30Durations: series, weekTotals, monthTotals };
  },
  getGoal: async (token) => {
    const s = loadStore();
    const sess = s.sessions[token];
    const g = s.goals[sess.userId] || { targetWeeklyMinutes: 150 };
    return g;
  },
  setGoal: async (token, goal) => {
    const s = loadStore();
    const sess = s.sessions[token];
    s.goals[sess.userId] = goal;
    saveStore(s);
    return goal;
  }
};

// ---- Components ----
function Nav({ route, setRoute, user, onLogout }) {
  return (
    <nav className="nav">
      <div className="brand">🏋️ 健身打卡</div>
      {user ? (
        <div className="links">
          <button className={route==='dashboard'?'active':''} onClick={() => setRoute('dashboard')}>打卡</button>
          <button className={route==='calendar'?'active':''} onClick={() => setRoute('calendar')}>日历</button>
          <button className={route==='stats'?'active':''} onClick={() => setRoute('stats')}>统计</button>
          <button className={route==='goals'?'active':''} onClick={() => setRoute('goals')}>目标</button>
          <button className={route==='profile'?'active':''} onClick={() => setRoute('profile')}>资料</button>
          <button className="logout" onClick={onLogout}>退出</button>
        </div>
      ) : (
        <div className="links">
          <button className={route==='login'?'active':''} onClick={() => setRoute('login')}>登录</button>
          <button className={route==='register'?'active':''} onClick={() => setRoute('register')}>注册</button>
        </div>
      )}
    </nav>
  );
}

function Login({ onLogin, toRegister }) {
  const [account, setAccount] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault(); setError('');
    try {
      const { token, user } = await api.login({ account, password });
      onLogin(token, user);
    } catch (err) { setError(err.message); }
  };
  return (
    <section className="card">
      <h2>登录</h2>
      <form onSubmit={submit} className="form">
        <label>邮箱或手机号<input value={account} onChange={e=>setAccount(e.target.value)} required /></label>
        <label>密码<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required /></label>
        {error && <div className="error">{error}</div>}
        <button type="submit" className="primary">登录</button>
      </form>
      <div className="muted">没有账号？<button className="link" onClick={toRegister}>去注册</button></div>
      <PasswordReset />
    </section>
  );
}

function Register({ onRegistered }) {
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault(); setError('');
    try { await api.register({ email, phone, name, password }); onRegistered(); }
    catch (err) { setError(err.message); }
  };
  return (
    <section className="card">
      <h2>注册</h2>
      <form onSubmit={submit} className="form">
        <label>邮箱<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required /></label>
        <label>手机号<input value={phone} onChange={e=>setPhone(e.target.value)} /></label>
        <label>昵称<input value={name} onChange={e=>setName(e.target.value)} /></label>
        <label>密码<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required /></label>
        {error && <div className="error">{error}</div>}
        <button type="submit" className="primary">注册</button>
      </form>
    </section>
  );
}

function PasswordReset() {
  const [account, setAccount] = useState('');
  const [token, setToken] = useState('');
  const [newPw, setNewPw] = useState('');
  const [info, setInfo] = useState('');
  const request = async () => {
    try { const res = await api.requestReset({ account }); setInfo(`重置令牌（预览环境展示）：${res.token}`); }
    catch (e) { setInfo(e.message); }
  };
  const reset = async () => {
    try { await api.resetPassword({ token, newPassword: newPw }); setInfo('密码已重置，请用新密码登录'); }
    catch (e) { setInfo(e.message); }
  };
  return (
    <div className="card secondary">
      <h3>密码找回</h3>
      <div className="form inline">
        <input placeholder="邮箱或手机号" value={account} onChange={e=>setAccount(e.target.value)} />
        <button onClick={request}>发送令牌</button>
      </div>
      <div className="form inline">
        <input placeholder="输入令牌" value={token} onChange={e=>setToken(e.target.value)} />
        <input placeholder="新密码" type="password" value={newPw} onChange={e=>setNewPw(e.target.value)} />
        <button onClick={reset}>重置密码</button>
      </div>
      {info && <div className="muted small">{info}</div>}
    </div>
  );
}

function Dashboard({ token }) {
  const [type, setType] = useState('跑步');
  const [duration, setDuration] = useState(30);
  const [intensity, setIntensity] = useState(5);
  const [date, setDate] = useState(day().format('YYYY-MM-DD'));
  const [list, setList] = useState([]);
  const [msg, setMsg] = useState('');
  const load = async () => { setList(await api.listWorkouts(token)); };
  useEffect(() => { load(); }, []);
  const submit = async (e) => {
    e.preventDefault();
    await api.createWorkout(token, { type, duration, intensity, date });
    setMsg('已记录');
    await load();
    setTimeout(()=>setMsg(''), 1500);
  };
  const share = async () => {
    const url = location.href;
    if (navigator.share) { await navigator.share({ title: '我的健身打卡', text: '坚持就是胜利！', url }); }
    else { await navigator.clipboard.writeText(url); alert('链接已复制到剪贴板'); }
  };
  return (
    <section className="grid2">
      <div className="card">
        <h2>今日打卡</h2>
        <form onSubmit={submit} className="form">
          <label>日期<input type="date" value={date} onChange={e=>setDate(e.target.value)} required /></label>
          <label>运动类型<select value={type} onChange={e=>setType(e.target.value)}>
            {['跑步','骑行','力量','瑜伽','游泳','其他'].map(t=> <option key={t} value={t}>{t}</option>)}
          </select></label>
          <label>时长(分钟)<input type="number" min="1" value={duration} onChange={e=>setDuration(e.target.value)} required /></label>
          <label>强度(1-10)<input type="range" min="1" max="10" value={intensity} onChange={e=>setIntensity(e.target.value)} /></label>
          <button type="submit" className="primary">提交</button>
          {msg && <div className="ok">{msg}</div>}
        </form>
        <div className="actions">
          <button onClick={share}>社交分享</button>
        </div>
      </div>
      <div className="card">
        <h2>历史记录</h2>
        <ul className="list">
          {list.length===0 && <li className="muted">暂无记录</li>}
          {list.map(w => (
            <li key={w.id}>
              <div>
                <strong>{w.type}</strong>
                <span className="muted">{w.date}</span>
              </div>
              <div>{w.duration} 分钟 · 强度 {w.intensity}</div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function CalendarView({ token }) {
  const [list, setList] = useState([]);
  useEffect(() => { api.listWorkouts(token).then(setList); }, [token]);
  const setDays = [...Array(35)].map((_, i) => day().subtract(i, 'day').format('YYYY-MM-DD'));
  const has = new Set(list.map(w=>w.date));
  return (
    <section className="card">
      <h2>打卡日历（近35天）</h2>
      <div className="calendar">
        {setDays.map(d => (
          <div key={d} className={"cal-day "+(has.has(d)?'done':'')}> 
            <span>{day(d).format('MM/DD')}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

function Stats({ token }) {
  const [data, setData] = useState(null);
  const canvasRef = useRef(null);
  useEffect(() => { api.stats(token).then(setData); }, [token]);
  useEffect(() => {
    if (!data || !canvasRef.current) return;
    const chart = new Chart(canvasRef.current, {
      type: 'line',
      data: {
        labels: data.last30Labels,
        datasets: [{ label: '近30天时长(分钟)', data: data.last30Durations, borderColor: '#22c55e', tension: 0.3 }]
      },
      options: { responsive: true, plugins: { legend: { labels: { color: '#ddd' } } }, scales: { x: { ticks: { color: '#aaa' } }, y: { ticks: { color: '#aaa' } } } }
    });
    return () => chart.destroy();
  }, [data]);
  if (!data) return <section className="card">加载中...</section>;
  const weekList = Object.entries(data.weekTotals).sort((a,b)=>day(a[0]).valueOf()-day(b[0]).valueOf());
  const monthList = Object.entries(data.monthTotals).sort((a,b)=>a[0].localeCompare(b[0]));
  return (
    <section className="grid2">
      <div className="card">
        <h2>趋势图</h2>
        <canvas ref={canvasRef} height="200" />
      </div>
      <div className="card">
        <h2>周/月合计</h2>
        <ul className="list">
          {weekList.map(([w, v]) => <li key={w}><strong>周 {day(w).format('MM/DD')}</strong><span>{v} 分钟</span></li>)}
        </ul>
        <hr />
        <ul className="list">
          {monthList.map(([m, v]) => <li key={m}><strong>{m}</strong><span>{v} 分钟</span></li>)}
        </ul>
      </div>
    </section>
  );
}

function Goals({ token }) {
  const [goal, setGoal] = useState({ targetWeeklyMinutes: 150 });
  const [progress, setProgress] = useState(0);
  useEffect(() => { api.getGoal(token).then(setGoal); api.stats(token).then(d=>{
    const thisWeek = Object.entries(d.weekTotals).filter(([w]) => day(w).isSame(day(), 'week')).map(([,v])=>v).reduce((a,b)=>a+b,0);
    setProgress(thisWeek);
  }); }, [token]);
  const save = async () => { await api.setGoal(token, goal); alert('目标已保存'); };
  const ratio = Math.min(100, Math.round((progress / (goal.targetWeeklyMinutes||1)) * 100));
  return (
    <section className="card">
      <h2>运动目标</h2>
      <div className="form">
        <label>每周目标时长(分钟)<input type="number" min="10" value={goal.targetWeeklyMinutes} onChange={e=>setGoal({ ...goal, targetWeeklyMinutes: Number(e.target.value) })} /></label>
        <button onClick={save} className="primary">保存</button>
      </div>
      <div className="progress">
        <div className="bar" style={{ width: ratio + '%' }} />
      </div>
      <div className="muted">本周已完成：{progress} 分钟 / 目标：{goal.targetWeeklyMinutes} 分钟</div>
      <ReminderCard />
    </section>
  );
}

function ReminderCard() {
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const schedule = () => {
    alert('预览环境：将通过后端邮件/短信发送提醒。此处仅演示表单。');
  };
  return (
    <div className="card secondary">
      <h3>运动提醒通知</h3>
      <div className="form grid2">
        <label>邮件<input type="email" value={email} onChange={e=>setEmail(e.target.value)} /></label>
        <label>短信<input value={phone} onChange={e=>setPhone(e.target.value)} /></label>
      </div>
      <button onClick={schedule}>设置提醒</button>
    </div>
  );
}

function Profile({ token }) {
  const [me, setMe] = useState(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  useEffect(() => { api.me(token).then(u=>{ setMe(u); setName(u.name||''); setPhone(u.phone||''); }); }, [token]);
  const save = async () => { const u = await api.updateProfile(token, { name, phone }); setMe(u); alert('已保存'); };
  if (!me) return <section className="card">加载中...</section>;
  return (
    <section className="card">
      <h2>个人资料</h2>
      <div className="form">
        <label>邮箱<input value={me.email} disabled /></label>
        <label>昵称<input value={name} onChange={e=>setName(e.target.value)} /></label>
        <label>手机号<input value={phone} onChange={e=>setPhone(e.target.value)} /></label>
        <button onClick={save} className="primary">保存</button>
      </div>
    </section>
  );
}

function App() {
  const [route, setRoute] = useState('login');
  const [token, setToken] = useState(localStorage.getItem('fitness.token')||'');
  const [user, setUser] = useState(null);
  useEffect(() => {
    if (token) api.me(token).then(u=>{ setUser(u); setRoute('dashboard'); }).catch(()=>{ setToken(''); setUser(null); setRoute('login'); });
  }, []);
  const onLogin = (t, u) => { setToken(t); setUser(u); localStorage.setItem('fitness.token', t); setRoute('dashboard'); };
  const onLogout = () => { setToken(''); setUser(null); localStorage.removeItem('fitness.token'); setRoute('login'); };
  return (
    <div className="container">
      <Nav route={route} setRoute={setRoute} user={user} onLogout={onLogout} />
      <main>
        {!user && route==='login' && <Login onLogin={onLogin} toRegister={()=>setRoute('register')} />}
        {!user && route==='register' && <Register onRegistered={()=>setRoute('login')} />}
        {user && route==='dashboard' && <Dashboard token={token} />}
        {user && route==='calendar' && <CalendarView token={token} />}
        {user && route==='stats' && <Stats token={token} />}
        {user && route==='goals' && <Goals token={token} />}
        {user && route==='profile' && <Profile token={token} />}
      </main>
      <footer className="footer">© {new Date().getFullYear()} 健身每日打卡</footer>
    </div>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);