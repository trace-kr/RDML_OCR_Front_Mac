import React, { useState, useRef, useMemo } from 'react';
import axios from 'axios';
import { 
  FileText, FolderOpen, Play, Loader2, ChevronDown, Activity, Terminal, FlaskConical, Globe 
} from 'lucide-react';
import LoginModal from './LoginModal'; // [NEW] 로그인 모달 연동

export default function TabDashboard({ campaigns, selectedCampaignId, setSelectedCampaignId }) {
  const [isProcessing, setIsProcessing] = useState(false);
  const [logs, setLogs] = useState([]);
  
  // [NEW] 로그인 모달 상태
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);

  // 진행률 상태 (퍼센트, 현재순번, 전체개수)
  const [progress, setProgress] = useState({ percent: 0, current: 0, total: 0 });
  
  const csvInputRef = useRef(null);
  const imgInputRef = useRef(null);

  // [NEW] 현재 선택된 캠페인 정보 찾기
  const activeCampaign = useMemo(() => {
      return campaigns.find(c => c.id === parseInt(selectedCampaignId));
  }, [campaigns, selectedCampaignId]);

  const addLog = (msg) => {
    const timestamp = new Date().toLocaleTimeString('ko-KR');
    setLogs(prev => [`[${timestamp}] ${msg}`, ...prev]);
  };

  // 1. CSV 업로드 (수동)
  const handleCsvUpload = async (e) => {
    const files = e.target.files; if (!files.length) return;
    setIsProcessing(true); addLog(`📂 엑셀 업로드 시작...`);
    const fd = new FormData(); 
    for(let i=0; i<files.length; i++) fd.append('files', files[i]);
    fd.append('campaign_id', selectedCampaignId || 1);
    try {
        await axios.post('/api/v1/upload_csv', fd);
        addLog(`✅ 엑셀 업로드 및 접수 등록 완료`);
    } catch(e) { addLog(`❌ 오류: ${e.message}`); }
    setIsProcessing(false); e.target.value='';
  };

  // 2. 이미지 업로드 (수동)
  const handleImgUpload = async (e) => {
    const files = e.target.files; if (!files.length) return;
    setIsProcessing(true); addLog(`🖼️ 이미지 업로드 시작...`);
    const fd = new FormData();
    for(let i=0; i<files.length; i++) fd.append('files', files[i]);
    if(selectedCampaignId) fd.append('campaign_id', selectedCampaignId); // 캠페인 ID 전송
    try {
        await axios.post('/api/v1/upload_images', fd);
        addLog(`✅ 이미지 파일 저장 완료`);
    } catch(e) { addLog(`❌ 오류: ${e.message}`); }
    setIsProcessing(false); e.target.value='';
  };

  // 3. 테스트 실행 (10건)
  const handleTest10OCR = async () => {
    runOCRProcess(true);
  };

  // 4. 일괄 실행 (전체)
  const handleBatchOCR = async () => {
    runOCRProcess(false);
  };

  // [핵심] 공통 OCR 로직
  const runOCRProcess = async (isTestMode) => {
    if (!selectedCampaignId) return alert("분석할 캠페인을 먼저 선택하세요.");
    
    // 진행률 초기화
    setProgress({ percent: 0, current: 0, total: 0 });

    const msg = isTestMode 
        ? "테스트를 위해 대기 건 중 '순번(ID)'이 빠른 10건만 실행합니다." 
        : "미분석 건 전체에 대해 일괄 분석을 시작합니다.";
    
    if (!confirm(msg)) return;

    setIsProcessing(true);
    addLog(`🚀 ${isTestMode ? '[테스트] 10건 순차' : '[일괄] 전체'} 분석 프로세스 시작...`);

    try {
        // 1. 대기 목록 조회 (캠페인 ID 필터링 적용)
        const url = `/api/v1/verification/list?filter=WAITING&campaign_id=${selectedCampaignId}`;
        const listRes = await axios.get(url);
        
        // 2. 'READY' (분석 전) 상태만 필터링
        let targets = listRes.data.data.filter(r => r.status === 'READY');
        
        // 3. ID 오름차순 정렬
        targets.sort((a, b) => a.id - b.id);

        if (targets.length === 0) {
            addLog(`⚠️ 분석할 대기 항목(READY)이 없습니다. (이미지 매칭 실패 또는 이미 완료됨)`);
            setIsProcessing(false);
            return;
        }

        // 4. 테스트 모드일 경우 상위 10개만 추출
        if (isTestMode) {
            targets = targets.slice(0, 10);
            addLog(`ℹ️ 테스트 모드: ID ${targets[0].id} ~ ${targets[targets.length-1].id} (총 ${targets.length}건) 실행`);
        } else {
            addLog(`📋 총 ${targets.length}건의 대기 항목 처리 시작.`);
        }

        const totalCount = targets.length;
        setProgress({ percent: 0, current: 0, total: totalCount });

        let successCnt = 0;
        
        // 5. 순차 실행 Loop
        for (let i = 0; i < totalCount; i++) {
            const item = targets[i];
            
            // 진행률 업데이트
            const currentNum = i + 1;
            const currentPercent = Math.round((currentNum / totalCount) * 100);
            setProgress({ percent: currentPercent, current: currentNum, total: totalCount });

            try {
                addLog(`▶ [${currentNum}/${totalCount}] ID ${item.id} (Tel: ${item.phone}) 분석 요청...`);
                
                // 서버가 ID를 받아서 파일을 찾도록 함
                const res = await axios.post('/api/v1/verify_local', { 
                    id: item.id 
                });
                
                if (res.data.success) {
                    successCnt++;
                    addLog(`   └ [성공] 승인번호: ${res.data.approval_no || '추출됨'} (File: ${res.data.matched_filename})`);
                } else {
                    addLog(`   └ [실패] ${res.data.error || '매칭되는 이미지 없음'}`);
                }
            } catch (e) {
                addLog(`   └ [에러] 통신 실패`);
            }
            // 0.2초 딜레이 (UI 갱신 및 과부하 방지)
            await new Promise(r => setTimeout(r, 200)); 
        }
        addLog(`🏁 프로세스 종료. (성공: ${successCnt}건)`);
        
    } catch (e) {
        addLog(`❌ 프로세스 시작 실패: ${e.message}`);
    }
    
    // 완료 후 상태 해제
    setTimeout(() => {
        setIsProcessing(false);
        setProgress({ percent: 100, current: 0, total: 0 }); 
    }, 1000);
  };

  return (
    <div className="flex h-full">
      {/* 로그인 모달 */}
      <LoginModal 
          isOpen={isLoginModalOpen} 
          onClose={() => setIsLoginModalOpen(false)} 
          campaignId={selectedCampaignId}
          onComplete={() => { 
              addLog('✅ 채널MO게시판 데이터(CSV/이미지) 수집 완료'); 
              setIsLoginModalOpen(false);
          }}
      />

      {/* 좌측 패널: 작업 공간 */}
      <div className="w-1/2 p-8 bg-gray-50 flex flex-col gap-6 overflow-y-auto border-r">
        
        <div className="flex items-center gap-2 mb-2">
            <Activity className="text-blue-600"/>
            <h2 className="text-2xl font-bold text-gray-800">캠페인 수집 및 처리</h2>
        </div>
        
        {/* 캠페인 선택 */}
        <div className="bg-white p-6 rounded-xl shadow-sm border border-blue-100">
          <label className="block text-sm font-bold text-gray-500 mb-2">진행할 캠페인 선택</label>
          <div className="relative">
            <select 
              value={selectedCampaignId} 
              onChange={(e) => setSelectedCampaignId(e.target.value)}
              className="w-full p-3 border rounded-lg appearance-none font-bold text-gray-700 bg-white focus:ring-2 focus:ring-blue-200 outline-none"
            >
              <option value="" disabled>캠페인을 선택하세요</option>
              {campaigns.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
            <ChevronDown className="absolute right-3 top-3.5 text-gray-400 pointer-events-none" size={16}/>
          </div>
        </div>

        {/* [핵심] 수집 방식 분기 처리 */}
        {activeCampaign?.source_type === 'channel_o2o' ? (
            // [Case A] 채널MO게시판(외부연동) 자동 연동
            <div className="bg-white p-6 rounded-xl shadow-sm border border-indigo-100">
                <div className="mb-2 flex items-center gap-2 text-indigo-900 font-bold">
                    <Globe size={20}/>
                    메시지미 MO게시판 (외부 연동)
                </div>
                <button 
                    onClick={() => setIsLoginModalOpen(true)}
                    className="w-full bg-indigo-600 hover:bg-indigo-700 text-white py-4 rounded-xl font-bold text-lg shadow-md flex items-center justify-center gap-2 transition-all active:scale-95"
                >
                    <Globe size={24} className="animate-pulse"/>
                    접수처 SITE 자동연동
                </button>
                <div className="mt-3 text-xs text-center text-gray-500 bg-gray-50 p-2 rounded">
                    * 로그인 정보를 입력하면 <b>접수내역(CSV)</b>과 <b>이미지 파일(ZIP)</b>을<br/>자동으로 다운로드하고 압축을 해제합니다.
                </div>
            </div>
        ) : (
            // [Case B] 수동 파일 업로드
            <div className="flex gap-4">
               <div className="flex-1 bg-white p-6 rounded-xl shadow-sm border cursor-pointer hover:border-blue-500 text-center group" onClick={()=>csvInputRef.current.click()}>
                  <FileText className="mx-auto text-blue-500 mb-2 group-hover:scale-110 transition-transform" size={32}/>
                  <div className="font-bold text-gray-700">접수내역(CSV) 업로드</div>
                  <input type="file" ref={csvInputRef} className="hidden" accept=".csv" multiple onChange={handleCsvUpload}/>
               </div>
               <div className="flex-1 bg-white p-6 rounded-xl shadow-sm border cursor-pointer hover:border-purple-500 text-center group" onClick={()=>imgInputRef.current.click()}>
                  <FolderOpen className="mx-auto text-purple-500 mb-2 group-hover:scale-110 transition-transform" size={32}/>
                  <div className="font-bold text-gray-700">이미지 폴더 업로드</div>
                  <input type="file" ref={imgInputRef} className="hidden" webkitdirectory="true" multiple onChange={handleImgUpload}/>
               </div>
            </div>
        )}

        {/* 프로그레스 바 영역 */}
        {isProcessing && (
            <div className="bg-white p-4 rounded-xl border border-indigo-100 shadow-sm animate-in fade-in slide-in-from-top-2">
                <div className="flex justify-between text-xs font-bold text-indigo-900 mb-1">
                    <span>Processing...</span>
                    <span>{progress.current} / {progress.total} ({progress.percent}%)</span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-3 overflow-hidden">
                    <div 
                        className="bg-indigo-600 h-3 rounded-full transition-all duration-300 ease-out"
                        style={{ width: `${progress.percent}%` }}
                    ></div>
                </div>
            </div>
        )}

        {/* 실행 버튼 그룹 */}
        <div className="grid grid-cols-3 gap-3">
            <button 
                onClick={handleTest10OCR} 
                disabled={isProcessing} 
                className={`
                    col-span-1 py-4 rounded-xl font-bold text-sm shadow flex flex-col justify-center items-center gap-1 transition-all border border-gray-300
                    ${isProcessing 
                        ? 'bg-gray-100 text-gray-400 cursor-not-allowed' 
                        : 'bg-white text-gray-700 hover:bg-gray-50 hover:border-gray-400 active:scale-95'}
                `}
            >
               {isProcessing ? <Loader2 className="animate-spin" size={20}/> : <FlaskConical size={20}/>}
               <span>10건 순차 실행</span>
            </button>

            <button 
                onClick={handleBatchOCR} 
                disabled={isProcessing} 
                className={`
                    col-span-2 py-4 rounded-xl font-bold text-lg shadow-lg flex justify-center items-center gap-2 transition-all
                    ${isProcessing 
                        ? 'bg-gray-400 cursor-not-allowed text-gray-100' 
                        : 'bg-indigo-600 text-white hover:bg-indigo-700 hover:scale-[1.01] active:scale-95'}
                `}
            >
               {isProcessing ? <Loader2 className="animate-spin" size={24}/> : <Play size={24} fill="currentColor"/>}
               <span>OCR 일괄 분석 실행</span>
            </button>
        </div>
        
        <div className="bg-gray-100 p-3 rounded text-xs text-gray-500">
            * <b>[10건 순차 실행]</b>: 대기 중인 항목의 ID와 전화번호를 기반으로 서버가 이미지를 자동으로 찾아 분석합니다.
        </div>
      </div>

      {/* 우측 로그 패널 */}
      <div className="w-1/2 bg-slate-900 text-green-400 flex flex-col font-mono text-sm">
         <div className="p-4 border-b border-slate-700 bg-slate-800 text-white font-bold flex items-center gap-2">
            <Terminal size={16}/>
            Process Log Console
         </div>
         <div className="flex-1 p-6 overflow-y-auto space-y-1 scrollbar-thin scrollbar-thumb-slate-700">
            {logs.length === 0 && <div className="text-gray-500 text-center mt-10 italic">대기 중...</div>}
            {logs.map((log, i) => <div key={i} className="break-all hover:bg-slate-800 px-1 rounded">{log}</div>)}
         </div>
      </div>
    </div>
  );
}