import React, { useState } from 'react';
import { Search, Filter, ChevronRight, AlertCircle, CheckCircle, Clock } from 'lucide-react';
import VerificationPanel from './VerificationPanel'; // 패널 컴포넌트 임포트

// [테스트용 데이터] 실제 개발 시에는 API에서 받아온 데이터를 사용하세요.
const DUMMY_DATA = [
  {
    id: 1,
    phone: '010-1234-5678',
    name: '김철수',
    status: 'COMPLETED',
    date: '2025-12-29 14:00',
    store: '송파농협하나로마트',
    reject_reason: null,
  },
  {
    id: 2,
    phone: '010-9876-5432',
    name: '이영희',
    status: 'REJECTED',
    date: '2025-12-29 13:45',
    store: '엠코중앙(화곡점)',
    reject_reason: '영수증 날짜가 이벤트 기간(12/01 ~ 12/31)에 포함되지 않습니다. (촬영일: 11/28)',
  },
  {
    id: 3,
    phone: '010-5555-4444',
    name: '박민수',
    status: 'WAITING',
    date: '2025-12-29 13:30',
    store: '한샘할인마트',
    reject_reason: null,
  },
  {
    id: 4,
    phone: '010-7777-8888',
    name: '최지우',
    status: 'REJECTED',
    date: '2025-12-29 12:10',
    store: '이마트(목동점)',
    reject_reason: '영수증 이미지가 너무 흐려서 식별이 불가능합니다. 다시 촬영해주세요.',
  },
];

export default function VerificationListPage() {
  const [selectedResult, setSelectedResult] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');

  // 검색 필터링 로직 (단순 예시)
  const filteredData = DUMMY_DATA.filter(item => 
    item.name.includes(searchTerm) || item.phone.includes(searchTerm)
  );

  return (
    <div className="flex h-screen bg-gray-100 overflow-hidden font-sans">
      {/* ================================================================================== */}
      {/* 좌측 메인 리스트 영역 */}
      {/* ================================================================================== */}
      <div className={`flex-1 flex flex-col min-w-0 transition-all duration-300 ${selectedResult ? 'mr-[480px]' : ''}`}>
        
        {/* 1. 헤더 & 검색바 */}
        <div className="bg-white border-b p-6 shadow-sm z-10">
          <h1 className="text-2xl font-bold mb-4 text-gray-800">이벤트 검수 관리</h1>
          <div className="flex gap-2">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
              <input 
                type="text" 
                placeholder="전화번호, 이름 검색" 
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow"
              />
            </div>
            <button className="px-4 py-2 border bg-white rounded-lg flex items-center gap-2 hover:bg-gray-50 text-gray-600 font-medium transition-colors">
              <Filter size={20} /> 필터
            </button>
          </div>
        </div>

        {/* 2. 리스트 본문 */}
        <div className="flex-1 overflow-y-auto p-6">
          <div className="bg-white rounded-lg shadow border overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead className="bg-gray-50 text-gray-500 text-sm font-medium border-b">
                <tr>
                  <th className="p-4 w-32">상태</th>
                  <th className="p-4">신청자 정보</th>
                  <th className="p-4">매장명</th>
                  <th className="p-4">신청일시</th>
                  <th className="p-4 w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredData.map((item) => (
                  <tr 
                    key={item.id} 
                    onClick={() => setSelectedResult(item)}
                    className={`cursor-pointer transition-colors hover:bg-blue-50/50 ${selectedResult?.id === item.id ? 'bg-blue-50' : ''}`}
                  >
                    {/* 상태 컬럼 (툴팁 포함) */}
                    <td className="p-4 align-top pt-5">
                      {item.status === 'WAITING' && (
                        <span className="px-2 py-1 text-xs font-bold rounded bg-gray-100 text-gray-600 flex w-fit items-center gap-1 border border-gray-200">
                          <Clock size={12} /> 대기
                        </span>
                      )}
                      {item.status === 'COMPLETED' && (
                        <span className="px-2 py-1 text-xs font-bold rounded bg-blue-100 text-blue-600 flex w-fit items-center gap-1 border border-blue-200">
                          <CheckCircle size={12} /> 승인
                        </span>
                      )}
                      
                      {/* ▼ [핵심] 반려 상태일 때 툴팁 구현 ▼ */}
                      {item.status === 'REJECTED' && (
                        <div className="group relative flex items-center w-fit">
                          {/* 보여지는 뱃지 */}
                          <span className="px-2 py-1 text-xs font-bold rounded bg-red-100 text-red-600 flex items-center gap-1 border border-red-200 cursor-help hover:bg-red-200 transition-colors">
                            반려 <AlertCircle size={12} />
                          </span>

                          {/* 호버 시 나타나는 툴팁 */}
                          <div className="absolute left-0 bottom-full mb-2 hidden group-hover:block z-50 w-72 pointer-events-none drop-shadow-xl animate-in fade-in zoom-in-95 duration-200">
                            <div className="bg-gray-900 text-white text-xs rounded-lg p-3 relative opacity-95">
                              {/* 화살표 꼬리 */}
                              <div className="absolute left-4 bottom-[-6px] rotate-45 w-3 h-3 bg-gray-900"></div>
                              
                              <p className="font-bold text-red-300 mb-1 flex items-center gap-1 border-b border-gray-700 pb-1">
                                <AlertCircle size={12} /> 반려 사유
                              </p>
                              <p className="leading-relaxed text-gray-200 mt-1">
                                {item.reject_reason || "사유가 입력되지 않았습니다."}
                              </p>
                            </div>
                          </div>
                        </div>
                      )}
                      {/* ▲ 툴팁 구현 끝 ▲ */}
                    </td>

                    <td className="p-4">
                      <div className="font-bold text-gray-900 text-base">{item.phone}</div>
                      <div className="text-sm text-gray-500 mt-0.5">{item.name}</div>
                    </td>
                    <td className="p-4 text-sm text-gray-700 font-medium">{item.store}</td>
                    <td className="p-4 text-sm text-gray-500">{item.date}</td>
                    <td className="p-4 text-right text-gray-400">
                      <ChevronRight size={20} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ================================================================================== */}
      {/* 우측 상세 패널 (슬라이드 애니메이션) */}
      {/* ================================================================================== */}
      <div 
        className={`fixed top-0 right-0 h-full w-[480px] bg-white shadow-2xl transform transition-transform duration-300 ease-in-out z-50 border-l ${selectedResult ? 'translate-x-0' : 'translate-x-full'}`}
      >
        {selectedResult && (
          <VerificationPanel 
            selectedResult={selectedResult} 
            onClose={() => setSelectedResult(null)} 
          />
        )}
      </div>
    </div>
  );
}