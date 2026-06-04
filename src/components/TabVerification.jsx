import React, { useState, useMemo, useEffect } from 'react';
import axios from 'axios';
import { Loader2, RotateCcw } from 'lucide-react';

// 분리된 자식 컴포넌트 및 엔진 훅 임포트
import VerificationList from './VerificationList'; 
import VerificationViewer from './VerificationViewer'; 
import VerificationPanel from './VerificationPanel'; 
import { useVerificationEngine } from '../VerificationEngine';
import {
  getBatchPendingReasons,
  summarizePendingReasons,
} from '../utils/batchPending';
import {
  sortReceiptImagePaths,
  getOcrResultColumnNumber,
} from '../utils/imageUtils';

/**
 * [Tab 3] 이벤트 검수 통합 페이지
 * 역할: 3분할 UI 배치 및 하이브리드 엔진(2.5MB 제한/동결) 관제
 */
export default function TabVerification({ campaigns, selectedCampaignId }) {
  // --- [1] 데이터 및 상태 관리 ---
  const [receiptList, setReceiptList] = useState([]);         
  const [imageList, setImageList] = useState([]); 
  const [currentIndex, setCurrentIndex] = useState(0);         
  const [completedData, setCompletedData] = useState({}); 
  const [filterStatus, setFilterStatus] = useState('WAITING'); 
  const [isListLoading, setIsListLoading] = useState(false);
  const [imgIndex, setImgIndex] = useState(0);              
  const [zoom, setZoom] = useState(1.0);
  const [viewerFullscreenOpen, setViewerFullscreenOpen] = useState(false);
  const [viewerModalZoom, setViewerModalZoom] = useState(1);
  const [activeRules, setActiveRules] = useState({
    keywords: [],
    targetAmount: 0,
    bypassKeywords: [],
  });

  // --- [2] 최신 하이브리드 제어 엔진 연결 ---
  const { 
    runBatchAnalysis, 
    isProcessing: isEngineProcessing, 
    progressMsg, 
    isFrozen 
  } = useVerificationEngine(selectedCampaignId, activeRules, () => {
      fetchCompletedList(); // 엔진이 한 건 처리할 때마다 실시간 목록 갱신
  }, imageList);

  // 캠페인 규칙 파싱
  const activeCampaign = useMemo(() => {
      return campaigns?.find(c => c.id === parseInt(selectedCampaignId));
  }, [campaigns, selectedCampaignId]);

  useEffect(() => {
    if (activeCampaign) {
      const keywords =
        activeCampaign.rules?.filter((r) => r.rule_type === 'keyword').map((r) => r.rule_value) || [];
      const bypassKeywords =
        activeCampaign.rules
          ?.filter((r) => r.rule_type === 'sms_number')
          .map((r) => r.rule_value)
          .filter(Boolean) || [];
      const amtRule = activeCampaign.rules?.find(
        (r) => r.rule_type === 'target_amount' || r.rule_type === 'min_price'
      );
      const amt = amtRule
        ? parseInt(String(amtRule.rule_value).replace(/[^0-9]/g, ''), 10) || 0
        : 0;
      setActiveRules({ keywords, targetAmount: amt, bypassKeywords });
    } else {
      setActiveRules({ keywords: [], targetAmount: 0, bypassKeywords: [] });
    }
  }, [activeCampaign]);

  // --- [3] API 통신 로직 ---
  useEffect(() => {
      if (selectedCampaignId) fetchAll(); 
  }, [selectedCampaignId, filterStatus]);

  useEffect(() => {
    if (!viewerFullscreenOpen) setViewerModalZoom(1);
  }, [viewerFullscreenOpen]);

  const fetchAll = async () => {
    setIsListLoading(true);
    try {
      const [listRes, imgRes, compRes] = await Promise.all([
        axios.get(
          `/api/v1/verification/list?filter=${filterStatus}&campaign_id=${selectedCampaignId}`,
        ),
        axios.get('/api/v1/images'),
        axios.get('/api/v1/verification/completed_list'),
      ]);

      if (listRes.data.success) setReceiptList(listRes.data.data);
      if (imgRes.data.success) setImageList(imgRes.data.data);
      if (compRes.data.success) setCompletedData(compRes.data.data);
    } catch (e) {
      console.error('데이터 동기화 실패', e);
    } finally {
      setIsListLoading(false);
    }
  };

  const fetchCompletedList = async () => {
      const res = await axios.get('/api/v1/verification/completed_list');
      if (res.data.success) setCompletedData(res.data.data);
  };

  const imageMap = useMemo(() => {
    const map = Object.create(null);
    for (const fname of imageList) {
      const nameOnly = fname.split('/').pop().split('\\').pop();
      const base = (nameOnly || '').split('.')[0];
      const no = (base || '').split('_')[0];
      if (!no) continue;
      if (!map[no]) map[no] = [];
      map[no].push(fname);
    }
    Object.keys(map).forEach((k) => {
      map[k] = sortReceiptImagePaths(map[k]);
    });
    return map;
  }, [imageList]);

  useEffect(() => {
    if (receiptList.length === 0) return;
    setCurrentIndex((i) => Math.min(Math.max(0, i), receiptList.length - 1));
  }, [receiptList]);

  // --- [4] 선택 항목 매칭 연산 ---
  const currentData = useMemo(() => {
    const item = receiptList[currentIndex];
    if (!item) return null;
    const imageFiles = imageMap[String(item.id)] || [];
    return { ...item, imageFiles, savedData: completedData[item.id] }; 
  }, [currentIndex, receiptList, imageMap, completedData]);

  useEffect(() => {
    setImgIndex(0);
  }, [currentData?.id]);

  /** 탭과 무관: ALL 목록 + getBatchPendingReasons만 사용 (승인/반려 확정 건 제외) */
  const handleBatchStart = async () => {
    if (!selectedCampaignId) {
      alert('캠페인을 선택하세요.');
      return;
    }
    let fullList = receiptList;
    try {
      const listRes = await axios.get(
        `/api/v1/verification/list?filter=ALL&campaign_id=${selectedCampaignId}`
      );
      if (listRes.data?.success) fullList = listRes.data.data ?? [];
    } catch (e) {
      console.error('[일괄분석] 전체 목록 조회 실패:', e);
    }

    const pending = fullList.filter((item) => {
      const hasImg = (imageMap[String(item.id)] || []).length > 0;
      return getBatchPendingReasons(item, completedData[item.id], hasImg).pending;
    });

    if (pending.length === 0) {
      alert('분석할 대기 항목이 없습니다.');
      return;
    }

    console.log(
      `[일괄분석] 총 ${fullList.length}건 중 분석 대상 ${pending.length}건 추출`,
      `(사유 집계: ${JSON.stringify(summarizePendingReasons(fullList, completedData, imageMap))})`
    );

    if (!confirm(`${pending.length}건에 대해 일괄 분석을 시작할까요?`)) return;

    runBatchAnalysis(pending, imageList).finally(() => {
      fetchCompletedList();
      fetchAll();
    });
  };

  return (
    <div className="flex h-full w-full relative bg-white overflow-hidden">
      {/* 엔진 구동 중 전체 레이어 (동결 알림 포함) */}
      {isEngineProcessing && (
        <div className="absolute inset-0 bg-black/80 z-[100] flex flex-col items-center justify-center text-white backdrop-blur-sm transition-all">
          <Loader2 size={64} className="animate-spin mb-6 text-blue-400"/>
          <div className="text-3xl font-black mb-2 tracking-tighter">{progressMsg}</div>
          <p className="text-gray-400 text-sm mb-8 font-mono">BANDWIDTH CONTROL: 2.5MB LIMITING...</p>
          
          {isFrozen && (
            <div className="bg-red-600/90 border border-red-400 px-10 py-4 rounded-full text-lg font-black animate-pulse shadow-2xl flex items-center gap-3">
              <RotateCcw size={20}/> NETWORK FREEZE: WAITING 3SEC
            </div>
          )}
        </div>
      )}

      {isListLoading && !isEngineProcessing && (
        <div
          className="absolute inset-0 z-[60] flex flex-col items-center justify-center bg-white/75 backdrop-blur-sm"
          aria-busy="true"
          aria-label="목록 불러오는 중"
        >
          <Loader2 size={48} className="animate-spin text-blue-600 mb-3" />
          <p className="text-sm font-bold text-slate-600">목록을 불러오는 중...</p>
        </div>
      )}

      {/* 3분할 통합 UI 레이아웃 */}
      <div className="flex flex-1 overflow-hidden">
        <VerificationList 
          receiptList={receiptList}
          imageMap={imageMap}
          completedData={completedData}
          currentIndex={currentIndex}
          setCurrentIndex={setCurrentIndex}
          onBatchAnalysis={handleBatchStart}
          filterStatus={filterStatus}
          setFilterStatus={setFilterStatus}
        />

        <VerificationViewer 
          currentData={currentData}
          imgIndex={imgIndex}
          setImgIndex={setImgIndex}
          currentOcrData={
            currentData?.[
              `ocr_result_${getOcrResultColumnNumber(currentData?.imageFiles, imgIndex)}`
            ]
          }
          orientationWarning={!!currentData?.orientation_warning}
          onRefresh={fetchAll}
          zoom={zoom}
          setZoom={setZoom}
          fullScreenOpen={viewerFullscreenOpen}
          onFullScreenOpenChange={setViewerFullscreenOpen}
          modalZoom={viewerModalZoom}
          setModalZoom={setViewerModalZoom}
        />

        <VerificationPanel 
          selectedItem={currentData}
          activeRules={activeRules}
          onRefresh={fetchAll}
        />
      </div>
    </div>
  );
}