import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { LayoutDashboard, Database, CheckSquare, FileBarChart, ChevronLeft, ChevronRight, LogOut, RefreshCw } from 'lucide-react';

import DashboardPage from './DashboardPage';
import MasterManagePage from './MasterManagePage';
import ReportPage from './ReportPage';
import VerificationLayout from './VerificationLayout';

/**
 * [Main Controller] App
 * 사이드바 4개 메뉴만 유지. 캠페인 상태는 글로벌로 관리하여 헤더 드롭다운에서 선택.
 * 로그인 화면 없이 바로 메인(기본: 검수 작업장 event_verify) 진입.
 */
export default function App() {
  const [activeMenu, setActiveMenu] = useState('event_verify');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [userName, setUserName] = useState(
    () => localStorage.getItem('userName') || 'AD'
  );
  const [campaigns, setCampaigns] = useState([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState(null);

  const fetchCampaigns = useCallback(async () => {
    try {
      const res = await axios.get('/api/v1/campaigns');
      if (res.data?.success && res.data.data?.length) {
        setCampaigns(res.data.data);
        setSelectedCampaignId((prev) => prev ?? res.data.data[0].id);
      }
    } catch (err) {
      console.error('캠페인 로딩 실패:', err);
    }
  }, []);

  useEffect(() => {
    fetchCampaigns();
  }, [fetchCampaigns]);

  useEffect(() => {
    const handleStorage = () => {
      setUserName(localStorage.getItem('userName') || 'AD');
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  /** 토큰·표시명만 정리 (로그인 화면으로 보내지 않음) */
  const handleLogout = () => {
    localStorage.removeItem('authToken');
    localStorage.removeItem('userName');
    setUserName('AD');
  };

  /** 브라우저 캐시를 무시하고 문서를 다시 로드 (레거시 API: reload(true)) */
  const handleHardRefresh = () => {
    window.location.reload(true);
  };

  const menuItems = [
    { id: 'dashboard', label: '1. 대시보드', icon: LayoutDashboard, Component: DashboardPage },
    { id: 'campaign', label: '2. 캠페인 설정', icon: Database, Component: MasterManagePage },
    { id: 'event_verify', label: '3. 이벤트 검수', icon: CheckSquare, Component: VerificationLayout },
    { id: 'result', label: '4. 결과 리포트', icon: FileBarChart, Component: ReportPage },
  ];

  const activeItem = menuItems.find((i) => i.id === activeMenu);
  const ActiveComponent = activeItem?.Component;

  return (
    <div className="flex h-screen bg-gray-100 font-sans overflow-hidden">
      
      {/* ============================================================ */}
      {/* 1. 글로벌 GNB 사이드바 (접으면 w-0 — 검수 뷰어 등 메인 영역 확장) */}
      {/* ============================================================ */}
      <div
        className={`shrink-0 flex flex-col bg-slate-900 text-white shadow-xl z-50 transition-[width] duration-300 ease-in-out overflow-hidden border-r border-slate-800 ${
          isSidebarOpen ? 'w-64' : 'w-0'
        }`}
      >
        <div className="w-64 min-w-[256px] h-full flex flex-col">
          <div className="h-16 flex items-center px-6 border-b border-slate-800 bg-slate-900 shrink-0">
            <div className="flex items-center gap-3 overflow-hidden whitespace-nowrap">
              <div className="w-8 h-8 bg-blue-600 rounded-lg flex items-center justify-center font-bold text-lg shrink-0 shadow-lg">V</div>
              <span className="font-bold text-lg tracking-tighter">OCR SYSTEM 3.0</span>
            </div>
          </div>

          <div className="flex-1 py-6 px-3 space-y-2 overflow-y-auto scrollbar-hide min-h-0">
            {menuItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveMenu(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-3.5 rounded-lg transition-all duration-200 group text-left
                  ${activeMenu === item.id
                    ? 'bg-blue-600 text-white shadow-lg font-bold'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                  }`}
              >
                <item.icon size={20} className={`shrink-0 ${activeMenu === item.id ? 'text-white' : 'group-hover:text-blue-400'}`} />
                <span className="text-sm whitespace-nowrap">{item.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 사이드바 ↔ 메인 경계 토글 (항상 노출) */}
      <div className="w-9 shrink-0 flex flex-col items-center justify-center bg-slate-800 border-r border-slate-700 z-50">
        <button
          type="button"
          onClick={() => setIsSidebarOpen((v) => !v)}
          className="flex items-center justify-center w-8 h-14 rounded-md bg-slate-700/80 hover:bg-slate-600 text-white border border-slate-600 shadow-md transition-colors"
          title={isSidebarOpen ? '메뉴 숨기기' : '메뉴 보이기'}
          aria-expanded={isSidebarOpen}
          aria-label={isSidebarOpen ? '글로벌 사이드바 접기' : '글로벌 사이드바 펼치기'}
        >
          {isSidebarOpen ? <ChevronLeft size={22} strokeWidth={2.5} /> : <ChevronRight size={22} strokeWidth={2.5} />}
        </button>
      </div>

      {/* ============================================================ */}
      {/* 2. 메인 컨텐츠 영역 (대시보드, 검수 레이아웃 등) */}
      {/* ============================================================ */}
      <div className="relative flex min-h-0 flex-1 flex-col min-w-0 max-w-full overflow-hidden bg-gray-50">
        
        {/* 상단 헤더: 페이지명 제거, 우측에 진행 중인 캠페인 선택 + 사용자 */}
        <header className="h-14 bg-white border-b flex items-center justify-between px-6 shadow-sm shrink-0 z-40">
          <div className="flex items-center gap-3" aria-hidden="true" />

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 text-sm">
              <span className="text-gray-500 font-bold whitespace-nowrap">진행 중인 캠페인:</span>
              <select
                className="border border-gray-300 rounded-lg px-3 py-1.5 bg-gray-50 text-gray-800 font-bold focus:outline-none focus:ring-2 focus:ring-blue-500 min-w-[200px] cursor-pointer"
                value={selectedCampaignId ?? ''}
                onChange={(e) => setSelectedCampaignId(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">캠페인 선택</option>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>{c.title}</option>
                ))}
                {campaigns.length === 0 && (
                  <option value="" disabled>등록된 캠페인 없음</option>
                )}
              </select>
            </div>
            <div className="flex flex-col items-end">
              <span className="text-[10px] font-bold text-blue-600 leading-none">SYSTEM ONLINE</span>
              <span className="text-[10px] text-gray-400 font-mono">HYBRID_ENGINE_V3</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleHardRefresh}
                title="강력 새로고침 (캐시 무시)"
                className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs font-bold text-gray-600 hover:bg-amber-50 hover:border-amber-200 hover:text-amber-800 transition-colors"
              >
                <RefreshCw size={14} />
                강력 새로고침
              </button>
              <div className="w-8 h-8 rounded-full bg-slate-200 border border-slate-300 flex items-center justify-center text-slate-600 text-xs font-black">
                {userName.slice(0, 2).toUpperCase()}
              </div>
              <button
                onClick={handleLogout}
                title="로그아웃"
                className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 transition-colors"
              >
                <LogOut size={16} />
              </button>
            </div>
          </div>
        </header>

        <main className="flex min-h-0 flex-1 flex-col overflow-hidden relative">
          {ActiveComponent && (
            <ActiveComponent
              campaigns={campaigns}
              selectedCampaignId={selectedCampaignId}
              setSelectedCampaignId={setSelectedCampaignId}
              fetchCampaigns={fetchCampaigns}
              refreshSummary={fetchCampaigns}
            />
          )}
        </main>

      </div>
    </div>
  );
}