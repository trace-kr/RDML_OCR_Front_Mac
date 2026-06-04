import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { X, Globe, User, Lock, Loader2, CheckCircle, AlertTriangle } from 'lucide-react';

export default function LoginModal({ isOpen, onClose, campaignId, onComplete }) {
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');

  // 모달이 열릴 때 저장된 계정 정보 불러오기 (브라우저 LocalStorage 활용)
  useEffect(() => {
    if (isOpen) {
      const savedId = localStorage.getItem('o2o_userId');
      const savedPw = localStorage.getItem('o2o_password');
      if (savedId) {
        setUserId(savedId);
        setRemember(true);
      }
      if (savedPw) {
        setPassword(savedPw);
      }
    }
  }, [isOpen]);

  const handleCrawlStart = async () => {
    if (!userId || !password) {
      alert("아이디와 비밀번호를 입력해주세요.");
      return;
    }

    // 계정 정보 저장 또는 삭제
    if (remember) {
      localStorage.setItem('o2o_userId', userId);
      localStorage.setItem('o2o_password', password);
    } else {
      localStorage.removeItem('o2o_userId');
      localStorage.removeItem('o2o_password');
    }

    setIsLoading(true);
    setStatusMsg("채널MO게시판(메시지미) 접속 및 로그인 시도 중...");

    try {
      // 백엔드 크롤링 API 호출
      const res = await axios.post('/api/v1/crawl/channel_o2o', {
        userId,
        password,
        campaignId
      });

      if (res.data.success) {
        setStatusMsg("수집 완료!");
        alert(`✅ 수집 성공!\n\n${res.data.message}`);
        if (onComplete) onComplete(); // 부모 컴포넌트(VerificationPage)에 새로고침 요청
        onClose(); // 모달 닫기
      } else {
        alert(`❌ 수집 실패: ${res.data.error}`);
      }
    } catch (e) {
      console.error(e);
      alert("서버 연결 오류가 발생했습니다. 백엔드가 실행 중인지 확인해주세요.");
    } finally {
      setIsLoading(false);
      setStatusMsg('');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm animate-fade-in">
      <div className="bg-white w-[400px] rounded-xl shadow-2xl overflow-hidden transform transition-all scale-100 border border-gray-200">
        
        {/* 헤더 */}
        <div className="bg-indigo-600 p-4 flex justify-between items-center text-white">
          <h3 className="font-bold flex items-center gap-2">
            <Globe size={20} /> 채널MO게시판 데이터 가져오기
          </h3>
          {!isLoading && (
            <button onClick={onClose} className="hover:bg-indigo-700 p-1 rounded transition-colors">
              <X size={20} />
            </button>
          )}
        </div>

        {/* 본문 */}
        <div className="p-6">
          {isLoading ? (
            /* 로딩 중 화면 */
            <div className="flex flex-col items-center justify-center py-8 space-y-4">
              <Loader2 size={48} className="text-indigo-600 animate-spin" />
              <div className="text-center">
                <p className="font-bold text-gray-800 text-lg">데이터 수집 중...</p>
                <p className="text-sm text-gray-500 mt-1">{statusMsg}</p>
                <div className="mt-4 bg-yellow-50 text-yellow-800 text-xs p-3 rounded flex items-start gap-2">
                  <AlertTriangle size={14} className="shrink-0 mt-0.5"/>
                  <span>수집 양에 따라 1~3분 정도 소요될 수 있습니다.<br/>창을 닫지 말고 기다려주세요.</span>
                </div>
              </div>
            </div>
          ) : (
            /* 입력 폼 화면 */
            <div className="space-y-4">
              <div className="bg-indigo-50 p-3 rounded-lg text-xs text-indigo-800 flex gap-2 items-start border border-indigo-100">
                <CheckCircle size={14} className="mt-0.5 shrink-0" />
                <span>
                  현재 선택된 캠페인(ID: <b>{campaignId}</b>)으로<br/>데이터를 자동으로 수집하여 DB에 저장합니다.
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1">아이디</label>
                <div className="relative">
                  <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="text"
                    className="w-full border pl-9 p-2.5 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                    placeholder="메시지미 / MO게시판 ID"
                    value={userId}
                    onChange={(e) => setUserId(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-600 mb-1">비밀번호</label>
                <div className="relative">
                  <Lock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input
                    type="password"
                    className="w-full border pl-9 p-2.5 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                    placeholder="비밀번호"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleCrawlStart()}
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="rememberMe"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="w-4 h-4 text-indigo-600 rounded cursor-pointer border-gray-300 focus:ring-indigo-500"
                />
                <label htmlFor="rememberMe" className="text-xs text-gray-600 cursor-pointer select-none">
                  계정 정보 기억하기 (브라우저에 저장)
                </label>
              </div>
            </div>
          )}
        </div>

        {/* 푸터 */}
        {!isLoading && (
          <div className="p-4 border-t bg-gray-50 flex gap-2 justify-end">
            <button
              onClick={onClose}
              className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-200 rounded font-bold transition-colors"
            >
              취소
            </button>
            <button
              onClick={handleCrawlStart}
              className="px-4 py-2 bg-indigo-600 text-white rounded text-sm font-bold hover:bg-indigo-700 shadow-md flex items-center gap-2 transition-all active:scale-95"
            >
              <Globe size={16} /> 수집 시작
            </button>
          </div>
        )}
      </div>
    </div>
  );
}