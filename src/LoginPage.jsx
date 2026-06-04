import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { User, Lock, Loader2, AlertCircle, CheckCircle2, ShieldCheck } from 'lucide-react';
import { generateUUID } from './utils/uuid';

/**
 * 토스트 알림 컴포넌트
 */
function Toast({ message, type, onClose }) {
  useEffect(() => {
    const timer = setTimeout(onClose, 4000);
    return () => clearTimeout(timer);
  }, [onClose]);

  const isError = type === 'error';
  return (
    <div
      className={`fixed top-6 right-6 z-[9999] flex items-center gap-3 px-5 py-3.5 rounded-xl shadow-2xl border text-sm font-semibold
        animate-[slideIn_0.3s_ease-out]
        ${isError
          ? 'bg-red-50 border-red-200 text-red-800'
          : 'bg-emerald-50 border-emerald-200 text-emerald-800'
        }`}
    >
      {isError
        ? <AlertCircle size={18} className="shrink-0 text-red-500" />
        : <CheckCircle2 size={18} className="shrink-0 text-emerald-500" />
      }
      {message}
    </div>
  );
}

/**
 * [LoginPage]
 * 어드민 로그인 페이지
 * - POST /api/v1/auth/login 호출
 * - JWT 토큰 → localStorage ('authToken')
 * - 사용자명 → localStorage ('userName') — InspectionContext와 동기화
 * - 아이디 저장 기능 (localStorage 'savedLoginId')
 */
export default function LoginPage({ onLoginSuccess }) {
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [fieldError, setFieldError] = useState('');
  const [toast, setToast] = useState(null);

  const passwordRef = useRef(null);

  // 저장된 아이디 복원
  useEffect(() => {
    const savedId = localStorage.getItem('savedLoginId');
    if (savedId) {
      setLoginId(savedId);
      setRememberMe(true);
    }
  }, []);

  const showToast = (message, type = 'error') => {
    setToast({ message, type });
  };

  const validate = () => {
    if (!loginId.trim()) {
      setFieldError('아이디를 입력해주세요.');
      return false;
    }
    if (!password.trim()) {
      setFieldError('비밀번호를 입력해주세요.');
      return false;
    }
    setFieldError('');
    return true;
  };

  const handleLogin = async () => {
    if (!validate()) return;
    setIsLoading(true);

    // 아이디 저장 처리
    if (rememberMe) {
      localStorage.setItem('savedLoginId', loginId.trim());
    } else {
      localStorage.removeItem('savedLoginId');
    }

    try {
      const requestId = generateUUID();
      const res = await axios.post(
        '/api/v1/auth/login',
        { username: loginId.trim(), password },
        {
          headers: {
            'Content-Type': 'application/json',
            'X-Request-Id': requestId,
          },
        }
      );

      const { success, data } = res.data;

      if (success && data?.token) {
        localStorage.setItem('authToken', data.token);
        // InspectionContext가 참조하는 키에 사용자명 저장
        const displayName = data.user?.name || data.user?.username || loginId.trim();
        localStorage.setItem('userName', displayName);

        showToast('로그인 성공! 잠시 후 이동합니다.', 'success');

        // 짧은 딜레이 후 전환 (토스트가 보이도록)
        setTimeout(() => {
          if (onLoginSuccess) onLoginSuccess(data);
        }, 800);
      } else {
        showToast('로그인에 실패했습니다. 다시 시도해주세요.');
        setIsLoading(false);
      }
    } catch (err) {
      const status = err?.response?.status;
      if (status === 401) {
        showToast('아이디 또는 비밀번호가 일치하지 않습니다.');
      } else if (status === 400) {
        showToast('입력값이 올바르지 않습니다. 다시 확인해주세요.');
      } else {
        showToast('서버에 연결할 수 없습니다. 잠시 후 다시 시도해주세요.');
      }
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      if (e.target === document.getElementById('login-id-input')) {
        passwordRef.current?.focus();
      } else {
        handleLogin();
      }
    }
  };

  return (
    <div className="flex h-screen bg-gray-100 font-sans overflow-hidden">

      {/* 토스트 알림 */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}

      {/* ============================================================ */}
      {/* 왼쪽: 브랜딩 패널 */}
      {/* ============================================================ */}
      <div className="hidden lg:flex w-[480px] bg-slate-900 flex-col justify-between p-12 shrink-0 relative overflow-hidden">

        {/* 배경 장식 원형 */}
        <div className="absolute -top-24 -left-24 w-96 h-96 bg-blue-600/10 rounded-full pointer-events-none" />
        <div className="absolute -bottom-32 -right-20 w-[28rem] h-[28rem] bg-blue-500/5 rounded-full pointer-events-none" />

        {/* 로고 */}
        <div className="flex items-center gap-3 relative z-10">
          <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center font-black text-xl shadow-lg text-white">
            V
          </div>
          <span className="font-bold text-xl text-white tracking-tight">
            OCR SYSTEM <span className="text-blue-400">3.0</span>
          </span>
        </div>

        {/* 중앙 문구 */}
        <div className="relative z-10 space-y-6">
          <div className="flex items-center gap-2">
            <ShieldCheck size={20} className="text-blue-400" />
            <span className="text-blue-400 text-sm font-semibold tracking-widest uppercase">Admin Portal</span>
          </div>
          <h1 className="text-4xl font-black text-white leading-tight">
            대량 영수증<br />
            <span className="text-blue-400">검수 시스템</span>
          </h1>
          <p className="text-slate-400 text-sm leading-relaxed">
            대량의 이벤트 영수증을
            <br />빠르고 정확하게 검수하는 OCR시스템입니다.
          </p>

        </div>

        {/* 하단 카피 */}
        <div className="relative z-10">
          <p className="text-slate-600 text-xs">
            © 2026 RDML. All rights reserved.
          </p>
        </div>
      </div>

      {/* ============================================================ */}
      {/* 오른쪽: 로그인 폼 */}
      {/* ============================================================ */}
      <div className="flex-1 flex items-center justify-center p-8 bg-gray-50">
        <div className="w-full max-w-md">

          {/* 모바일용 로고 (lg 미만) */}
          <div className="lg:hidden flex items-center gap-3 mb-10 justify-center">
            <div className="w-9 h-9 bg-blue-600 rounded-xl flex items-center justify-center font-black text-lg text-white shadow-lg">
              V
            </div>
            <span className="font-bold text-xl text-slate-800 tracking-tight">
              OCR SYSTEM <span className="text-blue-600">3.0</span>
            </span>
          </div>

          {/* 카드 */}
          <div className="bg-white rounded-2xl shadow-xl border border-gray-100 overflow-hidden">

            {/* 카드 헤더 */}
            <div className="px-8 pt-8 pb-6 border-b border-gray-100">
              <h2 className="text-2xl font-black text-gray-900">관리자 로그인</h2>
              <p className="text-sm text-gray-500 mt-1.5">
                시스템 이용을 위해 관리자 계정으로 로그인하세요.
              </p>
            </div>

            {/* 폼 본문 */}
            <div className="px-8 py-7 space-y-5">

              {/* 인라인 필드 에러 */}
              {fieldError && (
                <div className="flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 rounded-lg">
                  <AlertCircle size={15} className="shrink-0" />
                  {fieldError}
                </div>
              )}

              {/* 아이디 필드 */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-gray-600 tracking-wide uppercase">
                  아이디
                </label>
                <div className="relative">
                  <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                  <input
                    id="login-id-input"
                    type="text"
                    value={loginId}
                    onChange={(e) => { setLoginId(e.target.value); setFieldError(''); }}
                    onKeyDown={handleKeyDown}
                    placeholder="관리자 아이디"
                    disabled={isLoading}
                    autoComplete="username"
                    className="w-full pl-10 pr-4 py-3 border border-gray-200 rounded-xl text-sm text-gray-900 placeholder-gray-400
                      focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent
                      disabled:bg-gray-50 disabled:cursor-not-allowed
                      transition-all duration-150"
                  />
                </div>
              </div>

              {/* 비밀번호 필드 */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-gray-600 tracking-wide uppercase">
                  비밀번호
                </label>
                <div className="relative">
                  <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
                  <input
                    ref={passwordRef}
                    type="password"
                    value={password}
                    onChange={(e) => { setPassword(e.target.value); setFieldError(''); }}
                    onKeyDown={handleKeyDown}
                    placeholder="비밀번호"
                    disabled={isLoading}
                    autoComplete="current-password"
                    className="w-full pl-10 pr-4 py-3 border border-gray-200 rounded-xl text-sm text-gray-900 placeholder-gray-400
                      focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent
                      disabled:bg-gray-50 disabled:cursor-not-allowed
                      transition-all duration-150"
                  />
                </div>
              </div>

              {/* 아이디 저장 체크박스 */}
              <div className="flex items-center gap-2.5 pt-1">
                <input
                  type="checkbox"
                  id="remember-me"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  disabled={isLoading}
                  className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:cursor-not-allowed"
                />
                <label
                  htmlFor="remember-me"
                  className="text-sm text-gray-600 cursor-pointer select-none"
                >
                  아이디 저장
                </label>
              </div>

              {/* 로그인 버튼 */}
              <button
                onClick={handleLogin}
                disabled={isLoading}
                className="w-full flex items-center justify-center gap-2.5 py-3.5 bg-blue-600 hover:bg-blue-700
                  active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed
                  text-white font-bold text-sm rounded-xl shadow-lg shadow-blue-600/30
                  transition-all duration-150 mt-2"
              >
                {isLoading ? (
                  <>
                    <Loader2 size={17} className="animate-spin" />
                    로그인 중...
                  </>
                ) : (
                  <>
                    <ShieldCheck size={17} />
                    로그인
                  </>
                )}
              </button>
            </div>

            {/* 카드 푸터 */}
            <div className="px-8 py-4 bg-gray-50 border-t border-gray-100">
              <p className="text-xs text-center text-gray-400">
                본 시스템은 <span className="font-semibold text-gray-500">인가된 관리자 전용</span>입니다.
                무단 접근 시 법적 책임이 따를 수 있습니다.
              </p>
            </div>
          </div>

          {/* 버전 표시 */}
          <p className="text-center text-xs text-gray-400 mt-6 font-mono">
            HYBRID_ENGINE_V3 &nbsp;·&nbsp; RDML OCR SYSTEM
          </p>
        </div>
      </div>
    </div>
  );
}
