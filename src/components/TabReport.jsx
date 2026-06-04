import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { 
  Download, Filter, FileSpreadsheet, Calendar, 
  TrendingUp, CheckCircle, XCircle 
} from 'lucide-react';

export default function TabReport({ campaigns, selectedCampaignId }) {
  // ==================================================================================
  // 1. 상태 관리
  // ==================================================================================
  const [fullData, setFullData] = useState([]); // 전체 데이터 (API 로드 원본)
  const [filteredData, setFilteredData] = useState([]); // 필터링된 데이터 (화면 표시용)
  
  // 필터 상태
  const [filterDateStart, setFilterDateStart] = useState('');
  const [filterDateEnd, setFilterDateEnd] = useState('');
  const [filterStatus, setFilterStatus] = useState('ALL'); // ALL, APPROVED, REJECTED

  // 통계 상태
  const [stats, setStats] = useState({ totalCnt: 0, passCnt: 0, failCnt: 0, totalAmount: 0 });

  // ==================================================================================
  // 2. 데이터 로드 및 필터링
  // ==================================================================================
  useEffect(() => {
    fetchReportData();
  }, [selectedCampaignId]); // 캠페인 변경 시 데이터 다시 로드

  useEffect(() => {
    applyFilters();
  }, [fullData, filterDateStart, filterDateEnd, filterStatus]); // 조건 변경 시 필터 적용

  const fetchReportData = async () => {
    if (!selectedCampaignId) return;
    try {
      // 전체 데이터를 가져와서 클라이언트 사이드에서 필터링 (서버 부하 감소)
      const res = await axios.get(`/api/v1/verification/list?filter=COMPLETED`);
      if (res.data.success) {
        // 현재 캠페인 데이터만 1차 필터링
        const campaignData = res.data.data.filter(item => item.campaign_id === parseInt(selectedCampaignId));
        setFullData(campaignData);
      }
    } catch(e) { console.error(e); }
  };

  const applyFilters = () => {
    let result = [...fullData];

    // 1. 상태 필터
    if (filterStatus === 'APPROVED') result = result.filter(r => r.status === 'APPROVED');
    if (filterStatus === 'REJECTED') result = result.filter(r => r.status === 'REJECTED');

    // 2. 날짜 필터 (YYYY-MM-DD)
    if (filterDateStart) {
        result = result.filter(r => r.date >= filterDateStart);
    }
    if (filterDateEnd) {
        result = result.filter(r => r.date <= filterDateEnd + ' 23:59:59');
    }

    setFilteredData(result);
    calculateStats(result);
  };

  const calculateStats = (data) => {
    const approved = data.filter(r => r.status === 'APPROVED');
    const amount = approved.reduce((acc, cur) => acc + (cur.target_sum || 0), 0);
    
    setStats({
        totalCnt: data.length,
        passCnt: approved.length,
        failCnt: data.filter(r => r.status === 'REJECTED').length,
        totalAmount: amount
    });
  };

  // ==================================================================================
  // 3. 엑셀 다운로드 (CSV Export)
  // ==================================================================================
  const handleDownloadExcel = () => {
    if (filteredData.length === 0) return alert("다운로드할 데이터가 없습니다.");

    // CSV 헤더
    const headers = ["ID", "접수일시", "고객전화번호", "고객명", "매장명", "사업자번호", "승인번호", "결제금액", "인정금액", "상태", "반려사유"];
    
    // CSV 데이터 행 생성
    const rows = filteredData.map(item => [
        item.id,
        item.date,
        item.phone,
        item.name,
        item.store_name,
        item.biz_no,
        `'${item.approval_no}`, // 엑셀에서 숫자로 변환되어 0이 잘리는 것 방지
        item.total_amt,
        item.target_sum || 0,
        item.status === 'APPROVED' ? '승인' : '반려',
        item.memo || ''
    ]);

    // CSV 문자열 조합 (BOM 추가하여 한글 깨짐 방지)
    const csvContent = "\uFEFF" + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    
    // 다운로드 링크 생성 및 클릭
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `캠페인결과_${new Date().toISOString().slice(0,10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // ==================================================================================
  // 4. 렌더링
  // ==================================================================================
  return (
    <div className="h-full flex flex-col bg-gray-100 p-6 overflow-hidden">
      {/* 1. 상단 통계 카드 */}
      <div className="grid grid-cols-4 gap-4 mb-6 shrink-0">
         <div className="bg-white p-5 rounded-xl shadow-sm border border-blue-100 flex flex-col justify-between">
            <div className="text-gray-500 text-xs font-bold uppercase tracking-wider mb-2">Total Processed</div>
            <div className="text-3xl font-extrabold text-gray-800">{stats.totalCnt.toLocaleString()} <span className="text-sm font-normal text-gray-400">건</span></div>
         </div>
         <div className="bg-white p-5 rounded-xl shadow-sm border border-green-100 flex flex-col justify-between">
            <div className="text-green-600 text-xs font-bold uppercase tracking-wider mb-2 flex items-center gap-1"><CheckCircle size={14}/> Approved</div>
            <div className="text-3xl font-extrabold text-green-600">{stats.passCnt.toLocaleString()} <span className="text-sm font-normal text-gray-400">건</span></div>
         </div>
         <div className="bg-white p-5 rounded-xl shadow-sm border border-red-100 flex flex-col justify-between">
            <div className="text-red-500 text-xs font-bold uppercase tracking-wider mb-2 flex items-center gap-1"><XCircle size={14}/> Rejected</div>
            <div className="text-3xl font-extrabold text-red-500">{stats.failCnt.toLocaleString()} <span className="text-sm font-normal text-gray-400">건</span></div>
         </div>
         <div className="bg-slate-800 p-5 rounded-xl shadow-lg flex flex-col justify-between text-white">
            <div className="text-yellow-400 text-xs font-bold uppercase tracking-wider mb-2 flex items-center gap-1"><TrendingUp size={14}/> Total Payout</div>
            <div className="text-3xl font-extrabold text-white">{stats.totalAmount.toLocaleString()} <span className="text-sm font-normal text-gray-300">원</span></div>
         </div>
      </div>

      {/* 2. 필터 바 */}
      <div className="bg-white p-4 rounded-xl shadow-sm border mb-4 flex items-center justify-between shrink-0">
         <div className="flex gap-4 items-center">
            <div className="flex items-center gap-2 border px-3 py-2 rounded-lg bg-gray-50">
               <Filter size={16} className="text-gray-400"/>
               <select className="bg-transparent text-sm font-bold outline-none" value={filterStatus} onChange={(e)=>setFilterStatus(e.target.value)}>
                  <option value="ALL">전체 상태</option>
                  <option value="APPROVED">승인 (Approved)</option>
                  <option value="REJECTED">반려 (Rejected)</option>
               </select>
            </div>
            <div className="flex items-center gap-2 border px-3 py-2 rounded-lg bg-gray-50">
               <Calendar size={16} className="text-gray-400"/>
               <input type="date" className="bg-transparent text-sm outline-none" value={filterDateStart} onChange={(e)=>setFilterDateStart(e.target.value)}/>
               <span className="text-gray-400">~</span>
               <input type="date" className="bg-transparent text-sm outline-none" value={filterDateEnd} onChange={(e)=>setFilterDateEnd(e.target.value)}/>
            </div>
         </div>
         
         <button onClick={handleDownloadExcel} className="bg-green-600 hover:bg-green-700 text-white px-5 py-2.5 rounded-lg font-bold text-sm flex items-center gap-2 shadow transition-all">
            <FileSpreadsheet size={18}/> 엑셀 다운로드
         </button>
      </div>

      {/* 3. 데이터 그리드 (테이블) */}
      <div className="bg-white rounded-xl shadow-sm border flex-1 overflow-hidden flex flex-col">
         <div className="overflow-x-auto overflow-y-auto flex-1">
            <table className="w-full text-sm text-left whitespace-nowrap">
               <thead className="bg-gray-50 text-gray-600 font-bold sticky top-0 z-10 shadow-sm">
                  <tr>
                     <th className="p-4 border-b">상태</th>
                     <th className="p-4 border-b">접수일시</th>
                     <th className="p-4 border-b">고객명 (연락처)</th>
                     <th className="p-4 border-b">매장명</th>
                     <th className="p-4 border-b">승인번호</th>
                     <th className="p-4 border-b text-right">총 결제액</th>
                     <th className="p-4 border-b text-right">인정 금액</th>
                     <th className="p-4 border-b">비고 (반려사유)</th>
                  </tr>
               </thead>
               <tbody>
                  {filteredData.length === 0 ? (
                     <tr><td colSpan={8} className="p-20 text-center text-gray-400">조회된 데이터가 없습니다.</td></tr>
                  ) : filteredData.map((item, idx) => (
                     <tr key={idx} className="hover:bg-blue-50 border-b last:border-0 transition-colors">
                        <td className="p-4">
                           {item.status === 'APPROVED' 
                              ? <span className="bg-green-100 text-green-700 px-2 py-1 rounded text-xs font-bold">승인</span>
                              : <span className="bg-red-100 text-red-700 px-2 py-1 rounded text-xs font-bold">반려</span>
                           }
                        </td>
                        <td className="p-4 text-gray-500">{item.date}</td>
                        <td className="p-4 font-bold text-gray-700">{item.name} <span className="font-normal text-gray-400 text-xs">({item.phone})</span></td>
                        <td className="p-4 text-gray-600">{item.store_name}</td>
                        <td className="p-4 font-mono text-gray-500">{item.approval_no}</td>
                        <td className="p-4 text-right text-gray-400">{item.total_amt?.toLocaleString()}</td>
                        <td className="p-4 text-right font-bold text-gray-800">{item.target_sum?.toLocaleString()}</td>
                        <td className="p-4 text-red-500 text-xs truncate max-w-[200px]">{item.memo}</td>
                     </tr>
                  ))}
               </tbody>
            </table>
         </div>
      </div>
    </div>
  );
}