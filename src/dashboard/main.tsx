import { createRoot } from 'react-dom/client';
import AdminDashboard from './AdminDashboard';
import '../styles/tailwind.css';
import './dashboard.css';

// 운영 대시보드 (justrps.com/dashboard) — 게임 앱과 별도 페이지, 관리자만 데이터 조회 가능 (서버 함수 admin_dashboard)
createRoot(document.getElementById('root')!).render(<AdminDashboard />);
