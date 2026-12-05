import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  ResponsiveContainer, ComposedChart, BarChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';
import { supabase } from '../supabaseClient';

// 서버 함수 admin_dashboard()가 돌려주는 값
interface ServerStats {
  db_size_mb: number; db_limit_mb: number; storage_mb: number; storage_limit_mb: number;
  db_connections: number; max_connections: number; auth_users: number; active_30d: number; mau_limit: number;
  signups_7d: number; rooms_open: number; rooms_playing: number; players_in_rooms: number;
  visitors_today: number; visitors_total: number; coins_in_circulation: number; games_today: number;
}
interface DashboardData {
  generated_at: string;
  server: ServerStats;
  tables: { name: string; size_kb: number; rows: number }[];
  daily: { day: string; solo: number; multi: number; players: number; signups: number; coins: number; flagged: number }[];
  hourly: { hour: string; games: number }[];
  modes: { mode: string; games: number }[];
  flagged: { id: string; started_at: string; kind: string; mode: string; flag: string; verified_round: number | null; answer_count: number; player: string }[];
}

type Status = 'loading' | 'signedOut' | 'forbidden' | 'ready' | 'error';

const REFRESH_MS = 60_000;
const C = { navy: '#0f1a2e', blue: '#2563eb', green: '#16a34a', amber: '#d97706', red: '#dc2626', gray: '#94a3b8', sky: '#38bdf8' };

const n = (v: number | null | undefined) => (v == null ? '—' : Number(v).toLocaleString('ko-KR'));
const pct = (a: number, b: number) => (b ? (a / b) * 100 : 0);
const barColor = (p: number) => (p >= 90 ? C.red : p >= 70 ? C.amber : C.green);
const kstTime = (iso: string) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
const kstDate = (iso: string) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' }).format(new Date(iso));
const kstHour = (iso: string) => `${new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: 'numeric', hour12: false }).format(new Date(iso)).replace('시', '')}시`;
const md = (day: string) => { const [, m, d] = day.split('-'); return `${Number(m)}/${Number(d)}`; };
const MODE_KO: Record<string, string> = { 'WIN MODE': '이기기', 'DRAW MODE': '비기기', 'LOSE MODE': '지기', 'SHUFFLE MODE': '섞기', 'EXPERT MODE': '전문가' };
const FLAG_KO = (f: string) => (f === 'fast' ? '너무 빠름' : f.startsWith('rejected:') ? `거부 (${f.slice(9)})` : f);

const NAV = [
  { id: 'overview', label: '전체 현황', icon: '▦' },
  { id: 'server', label: '서버 사용량', icon: '◫' },
  { id: 'games', label: '게임 추이', icon: '▤' },
  { id: 'flagged', label: '거부·의심 기록', icon: '⚠' },
];

export default function AdminDashboard() {
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [data, setData] = useState<DashboardData | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);

  const load = useCallback(async () => {
    setRefreshing(true);
    const { data: d, error } = await supabase.rpc('admin_dashboard');
    setRefreshing(false);
    if (error) {
      if (error.code === '42501' || /forbidden/i.test(error.message)) setStatus('forbidden');
      else if (/jwt|token/i.test(error.message)) setStatus('signedOut');
      else { setErrorMsg(error.message); setStatus('error'); }
      return;
    }
    setData(d as DashboardData);
    setStatus('ready');
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session: s } }) => {
      setSession(s);
      if (s) load(); else setStatus('signedOut');
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      if (!s) setStatus('signedOut');
    });
    return () => sub.subscription.unsubscribe();
  }, [load]);

  // 화면을 보고 있을 때만 1분마다 다시 읽기
  useEffect(() => {
    if (status !== 'ready' || !autoRefresh) return;
    const id = setInterval(() => { if (document.visibilityState === 'visible') load(); }, REFRESH_MS);
    const onVis = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onVis); };
  }, [status, autoRefresh, load]);

  const signIn = () => supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${window.location.origin}/dashboard` } });
  const signOut = async () => { await supabase.auth.signOut({ scope: 'local' }); setData(null); };

  if (status === 'loading') return <Center><p className="text-slate-500">불러오는 중…</p></Center>;
  if (status === 'signedOut') return (
    <Center>
      <Gate title="로그인이 필요합니다" body="관리자 계정으로 로그인해야 볼 수 있어요.">
        <button onClick={signIn} className="w-full rounded-xl bg-[#0f1a2e] px-4 py-3 font-semibold text-white hover:bg-[#1c2a44]">Google로 로그인</button>
        <a href="/" className="mt-3 block text-center text-sm text-blue-600 hover:underline">게임 화면에서 로그인하기</a>
      </Gate>
    </Center>
  );
  if (status === 'forbidden') return (
    <Center>
      <Gate title="접근 권한이 없습니다" body={`${session?.user.email ?? '이 계정'}은 대시보드를 볼 수 없어요.`}>
        <button onClick={signOut} className="w-full rounded-xl border border-slate-300 px-4 py-3 font-semibold hover:bg-slate-50">다른 계정으로 로그인</button>
      </Gate>
    </Center>
  );
  if (status === 'error' || !data) return (
    <Center>
      <Gate title="데이터를 불러오지 못했습니다" body={errorMsg}>
        <button onClick={load} className="w-full rounded-xl bg-[#0f1a2e] px-4 py-3 font-semibold text-white">다시 시도</button>
      </Gate>
    </Center>
  );

  return <Dashboard data={data} email={session?.user.email ?? ''} refreshing={refreshing} autoRefresh={autoRefresh}
    onRefresh={load} onToggleAuto={() => setAutoRefresh((v) => !v)} onSignOut={signOut} />;
}

function Dashboard({ data, email, refreshing, autoRefresh, onRefresh, onToggleAuto, onSignOut }: {
  data: DashboardData; email: string; refreshing: boolean; autoRefresh: boolean;
  onRefresh: () => void; onToggleAuto: () => void; onSignOut: () => void;
}) {
  const s = data.server;
  const dbPct = pct(s.db_size_mb, s.db_limit_mb);
  const last30 = useMemo(() => data.daily.reduce((a, d) => ({ games: a.games + d.solo + d.multi, coins: a.coins + d.coins, flagged: a.flagged + d.flagged }), { games: 0, coins: 0, flagged: 0 }), [data.daily]);
  const daily = useMemo(() => data.daily.map((d) => ({ ...d, label: md(d.day) })), [data.daily]);
  const hourly = useMemo(() => data.hourly.map((h) => ({ ...h, label: kstHour(h.hour) })), [data.hourly]);
  const modes = useMemo(() => data.modes.map((m) => ({ ...m, label: MODE_KO[m.mode] ?? m.mode })), [data.modes]);
  const tables = data.tables;
  const go = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className="flex min-h-full">
      {/* 사이드바 (넓은 화면) */}
      <aside className="sticky top-0 hidden h-screen w-[280px] shrink-0 flex-col bg-[#0f1a2e] text-slate-200 lg:flex">
        <div className="px-6 pt-7 pb-6">
          <div className="text-xl font-bold text-white">just RPS 대시보드</div>
          <div className="mt-1 text-sm text-slate-400">운영 · 서버 사용량</div>
        </div>
        <nav className="flex-1 space-y-1 border-t border-white/10 px-3 pt-4">
          <div className="px-3 pb-2 text-xs text-slate-500">메뉴</div>
          {NAV.map((m, i) => (
            <button key={m.id} onClick={() => go(m.id)}
              className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[15px] hover:bg-white/10 ${i === 0 ? 'bg-white/10 font-semibold text-white' : ''}`}>
              <span className="w-4 text-center text-slate-400">{m.icon}</span>{m.label}
            </button>
          ))}
        </nav>
        <div className="space-y-4 border-t border-white/10 px-5 py-5 text-sm">
          <div>
            <div className="flex justify-between"><span>DB 사용량 {s.db_size_mb} MB / {s.db_limit_mb} MB</span><span className="tabular">{dbPct.toFixed(0)}%</span></div>
            <div className="mt-2 h-1.5 rounded-full bg-white/15"><div className="h-full rounded-full" style={{ width: `${Math.max(dbPct, 1)}%`, background: barColor(dbPct) }} /></div>
          </div>
          <div>
            <div className="truncate font-semibold text-white">{email}</div>
            <button onClick={onSignOut} className="mt-1 text-slate-400 hover:text-white">로그아웃</button>
          </div>
        </div>
      </aside>

      <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:px-10">
        {/* 머리말 */}
        <header id="overview" className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="mb-1 text-sm font-semibold text-slate-500 lg:hidden">just RPS 대시보드</div>
            <h1 className="text-3xl font-bold">전체 현황</h1>
            <div className="mt-2 flex items-center gap-2 text-sm text-slate-600">
              <span className={`inline-block h-2.5 w-2.5 rounded-full ${refreshing ? 'bg-amber-400' : 'bg-green-500'}`} />
              마지막 동기화 {kstTime(data.generated_at)} · {kstDate(data.generated_at)}
            </div>
            <div className="mt-3 flex items-center gap-3 text-xs text-slate-500">
              DB
              <div className="h-1.5 w-56 rounded-full bg-slate-200 sm:w-80"><div className="h-full rounded-full" style={{ width: `${Math.max(dbPct, 1)}%`, background: barColor(dbPct) }} /></div>
              <span className="font-semibold" style={{ color: barColor(dbPct) }}>{dbPct.toFixed(0)}%</span>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={onToggleAuto} className="flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-[15px] shadow-sm hover:bg-slate-50">
              <span className={`relative inline-block h-5 w-9 rounded-full transition ${autoRefresh ? 'bg-green-500' : 'bg-slate-300'}`}>
                <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${autoRefresh ? 'left-[18px]' : 'left-0.5'}`} />
              </span>
              1분마다 갱신
            </button>
            <button onClick={onRefresh} disabled={refreshing} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-[15px] shadow-sm hover:bg-slate-50 disabled:opacity-60">
              ⟳ 새로고침
            </button>
          </div>
        </header>

        <div className="space-y-6">
          {/* 지금 상태 */}
          <Card title="지금 상태" sub={`${kstTime(data.generated_at)} 확인`} help="오늘 게임 수는 한국 시간 자정부터 센 값입니다. 혼자 하기는 기록이 저장된 판, 멀티는 방 게임 참가 수입니다.">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <BigStat label="오늘 게임" value={n(s.games_today)} color={C.blue} />
              <BigStat label="열린 방" value={n(s.rooms_open)} color={C.green} sub={`게임 중 ${n(s.rooms_playing)} · 참가 ${n(s.players_in_rooms)}명`} />
              <BigStat label="오늘 방문" value={n(s.visitors_today)} color={C.navy} sub={`누적 ${n(s.visitors_total)}`} />
              <BigStat label="가입자" value={n(s.auth_users)} color={C.navy} sub={`최근 7일 +${n(s.signups_7d)}`} />
            </div>
          </Card>

          {/* 서버 사용량 */}
          <section id="server" className="grid gap-6 xl:grid-cols-2">
            <Card title="서버 사용량" sub="Supabase 무료 플랜 한도 기준" help="한도는 무료 플랜 값입니다. 데이터 전송량(무료 5GB)과 API 요청 수는 DB에서 셀 수 없어서 Supabase 화면의 Usage에서 확인하세요.">
              <div className="space-y-5">
                <Meter label="데이터베이스" value={s.db_size_mb} limit={s.db_limit_mb} unit="MB" />
                <Meter label="파일 저장소" value={s.storage_mb} limit={s.storage_limit_mb} unit="MB" />
                <Meter label="지금 DB 연결" value={s.db_connections} limit={s.max_connections} unit="개" />
                <Meter label="30일 안에 로그인한 사용자" value={s.active_30d} limit={s.mau_limit} unit="명" />
              </div>
              <a href="https://supabase.com/dashboard/project/fwtggxslfborsyihpjnv/usage" target="_blank" rel="noreferrer"
                className="mt-5 inline-block text-sm text-blue-600 hover:underline">Supabase Usage에서 전송량 보기 ↗</a>
            </Card>
            <Card title="테이블별 용량" sub="큰 순서 10개 (KB)">
              <div className="h-[300px]">
                <ResponsiveContainer>
                  <BarChart data={tables} layout="vertical" margin={{ left: 8, right: 24 }}>
                    <CartesianGrid horizontal={false} stroke="#eef1f5" />
                    <XAxis type="number" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 12, fill: '#334155' }} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(v: number, _k, p) => [`${n(v)} KB · ${n((p.payload as { rows: number }).rows)}행`, '용량']} />
                    <Bar dataKey="size_kb" fill={C.blue} radius={[0, 4, 4, 0]} barSize={14} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </section>

          {/* 게임 추이 */}
          <section id="games" className="space-y-6">
            <Card title="날짜별 게임" sub="최근 30일, 한국 시간" right={<span className="text-sm text-slate-500">30일 합계 <b className="text-slate-900">{n(last30.games)}</b>판 · 코인 <b className="text-slate-900">{n(last30.coins)}</b></span>}
              help="막대는 혼자 하기·멀티 판 수, 선은 그날 게임한 사람 수입니다. 지급 코인은 서버 검증이 시작된 뒤(2026-12-05)부터 집계됩니다.">
              <div className="h-[300px]">
                <ResponsiveContainer>
                  <ComposedChart data={daily} margin={{ left: -12, right: 8 }}>
                    <CartesianGrid vertical={false} stroke="#eef1f5" />
                    <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={16} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <Tooltip formatter={(v: number, k: string) => [n(v), k]} labelFormatter={(l) => `${l}`} />
                    <Legend iconType="circle" wrapperStyle={{ fontSize: 13 }} />
                    <Bar dataKey="solo" name="혼자 하기" stackId="g" fill={C.blue} barSize={14} />
                    <Bar dataKey="multi" name="멀티" stackId="g" fill={C.sky} radius={[3, 3, 0, 0]} barSize={14} />
                    <Line dataKey="players" name="게임한 사람" stroke={C.navy} strokeWidth={2} dot={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <div className="grid gap-6 xl:grid-cols-3">
              <Card title="시간별 게임" sub="최근 24시간" className="xl:col-span-2">
                <div className="h-[240px]">
                  <ResponsiveContainer>
                    <BarChart data={hourly} margin={{ left: -12, right: 8 }}>
                      <CartesianGrid vertical={false} stroke="#eef1f5" />
                      <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={12} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                      <Tooltip formatter={(v: number) => [n(v), '게임']} />
                      <Bar dataKey="games" fill={C.blue} radius={[3, 3, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>
              <Card title="모드별 게임" sub="혼자 하기, 최근 30일">
                {modes.length === 0 ? <Empty>최근 30일 기록이 없습니다.</Empty> : (
                  <div className="h-[240px]">
                    <ResponsiveContainer>
                      <BarChart data={modes} layout="vertical" margin={{ left: 0, right: 24 }}>
                        <XAxis type="number" hide allowDecimals={false} />
                        <YAxis type="category" dataKey="label" width={64} tick={{ fontSize: 13, fill: '#334155' }} axisLine={false} tickLine={false} />
                        <Tooltip formatter={(v: number) => [n(v), '게임']} />
                        <Bar dataKey="games" fill={C.green} radius={[0, 4, 4, 0]} barSize={18} label={{ position: 'right', fontSize: 12, fill: '#334155' }} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>
            </div>

            <div className="grid gap-6 sm:grid-cols-3">
              <SmallStat label="가입 (최근 30일)" value={n(data.daily.reduce((a, d) => a + d.signups, 0))} unit="명" />
              <SmallStat label="게임으로 지급한 코인 (최근 30일)" value={n(last30.coins)} />
              <SmallStat label="전체 보유 코인" value={n(s.coins_in_circulation)} />
            </div>
          </section>

          {/* 거부·의심 기록 */}
          <section id="flagged">
            <Card title="거부·의심 기록" sub={`최근 20건 · 30일 ${n(last30.flagged)}건`}
              help="거부: 서버가 다시 판정해서 받아들이지 않은 기록. 너무 빠름: 평균 0.2초보다 빠르게 누른 기록 (봇 의심).">
              {data.flagged.length === 0 ? <Empty>거부되거나 의심스러운 기록이 없습니다.</Empty> : (
                <div className="-mx-2 overflow-x-auto">
                  <table className="tabular w-full text-[15px]">
                    <thead><tr className="border-b border-slate-200 text-left text-sm text-slate-500">
                      {['시작', '사용자', '종류', '모드', '표시', '라운드', '입력 수'].map((h) => <th key={h} className="px-2 py-2 font-medium">{h}</th>)}
                    </tr></thead>
                    <tbody>
                      {data.flagged.map((f) => (
                        <tr key={f.id} className="border-b border-slate-100">
                          <td className="whitespace-nowrap px-2 py-2.5">{md(new Date(f.started_at).toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }))} {kstTime(f.started_at)}</td>
                          <td className="px-2 py-2.5">{f.player}</td>
                          <td className="px-2 py-2.5">{f.kind}</td>
                          <td className="px-2 py-2.5">{MODE_KO[f.mode] ?? f.mode}</td>
                          <td className="px-2 py-2.5"><span className={`rounded-full px-2 py-0.5 text-sm ${f.flag === 'fast' ? 'bg-amber-50 text-amber-700' : 'bg-red-50 text-red-700'}`}>{FLAG_KO(f.flag)}</span></td>
                          <td className="px-2 py-2.5">{f.verified_round ?? '—'}</td>
                          <td className="px-2 py-2.5">{n(f.answer_count)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </section>

          <div className="pb-6 text-center lg:hidden">
            <span className="text-sm text-slate-500">{email}</span>
            <button onClick={onSignOut} className="ml-3 text-sm text-blue-600">로그아웃</button>
          </div>
        </div>
      </main>
    </div>
  );
}

function Card({ title, sub, help, right, className = '', children }: { title: string; sub?: string; help?: string; right?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <div className={`rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:p-6 ${className}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="text-lg font-bold">{title}</h2>
          {sub && <span className="text-sm text-slate-500">{sub}</span>}
          {help && <span title={help} className="inline-flex h-5 w-5 cursor-help items-center justify-center self-center rounded-full border border-slate-300 text-xs text-slate-500">?</span>}
        </div>
        {right}
      </div>
      {children}
    </div>
  );
}

function BigStat({ label, value, color, sub }: { label: string; value: string; color: string; sub?: string }) {
  return (
    <div className="text-center">
      <div className="mb-2 text-[15px] font-medium text-slate-700">{label}</div>
      <div className="rounded-2xl border border-slate-200 py-5 shadow-sm">
        <div className="tabular text-4xl font-bold sm:text-5xl" style={{ color }}>{value}</div>
      </div>
      {sub && <div className="mt-2 text-sm text-slate-500">{sub}</div>}
    </div>
  );
}

function SmallStat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]">
      <div className="text-sm text-slate-500">{label}</div>
      <div className="tabular mt-1 text-2xl font-bold">{value}{unit && <span className="ml-0.5 text-base font-medium text-slate-500">{unit}</span>}</div>
    </div>
  );
}

function Meter({ label, value, limit, unit }: { label: string; value: number; limit: number; unit: string }) {
  const p = pct(value, limit);
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between text-[15px]">
        <span className="font-medium">{label}</span>
        <span className="tabular text-slate-600">{n(value)} / {n(limit)} {unit} · <b style={{ color: barColor(p) }}>{p > 0 && p < 0.01 ? '0.01% 미만' : `${p < 1 ? p.toFixed(2) : p.toFixed(0)}%`}</b></span>
      </div>
      <div className="h-2 rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(p, 0.8))}%`, background: barColor(p) }} /></div>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <div className="py-10 text-center text-slate-500">{children}</div>;
}

function Center({ children }: { children: ReactNode }) {
  return <div className="flex min-h-full items-center justify-center p-6">{children}</div>;
}

function Gate({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  return (
    <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
      <div className="mb-1 text-sm font-semibold text-slate-500">just RPS 대시보드</div>
      <h1 className="text-xl font-bold">{title}</h1>
      <p className="mt-2 mb-6 text-[15px] text-slate-600">{body}</p>
      {children}
    </div>
  );
}
