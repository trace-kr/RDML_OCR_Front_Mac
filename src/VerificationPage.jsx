import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import axios from 'axios';
import { Loader2, RotateCcw } from 'lucide-react';

import VerificationList from './components/VerificationList';
import VerificationViewer from './components/VerificationViewer';
import VerificationPanel from './components/VerificationPanel';
import { useVerificationEngine } from './VerificationEngine';
import { useShortcuts } from './hooks/useShortcuts';
import LoginModal from './components/LoginModal';
import RejectModal from './components/verify/RejectModal';
import { hasBypassApproval } from './utils/bypassApproval';
import {
  getBatchPendingReasons,
  summarizePendingReasons,
} from './utils/batchPending';
import {
  sortReceiptImagePaths,
  getOcrResultColumnNumber,
} from './utils/imageUtils';
import {
  keywordMatchName,
  sumCampaignRecognizedAmount,
  applyKeywordTargetFlagsToItems,
  itemCountsForCampaignTotal,
  normalizeTargetSumWithBypass,
} from './utils/campaignTargetItems';

const SHOW_OCR_BOX_STORAGE_KEY = 'verification_show_ocr_box';

function readShowOcrBoxInitial() {
  try {
    const v = localStorage.getItem(SHOW_OCR_BOX_STORAGE_KEY);
    if (v === null) return true;
    return v === 'true';
  } catch {
    return true;
  }
}

/** 전화번호 정규화: 숫자만 남기고 뒤 11자리 (inspection-context.mdc) */
const normalizePhone = (str) =>
  String(str ?? '').replace(/[^0-9]/g, '').slice(-11);

/** 품목 행 정규화: is_target / total / 레거시 forceTarget 호환 */
const normalizeInspectionItem = (it) => {
  const qty = Number(it?.qty) || 1;
  const price = Number(it?.price) || 0;
  let total = it?.total;
  if (total == null || total === '') total = price * qty;
  else total = Number(total) || 0;
  const is_target = it?.is_target === true || it?.forceTarget === true;
  return {
    ...it,
    qty,
    price,
    total,
    is_target,
    forceTarget: is_target,
    targetLocked: false,
  };
};

export default function VerificationPage({ campaigns, selectedCampaignId, onGoToUpload }) {
  // 1. 목록 및 데이터 상태 관리
  const [receiptList, setReceiptList] = useState([]);         
  const [imageList, setImageList] = useState([]); 
  const [currentIndex, setCurrentIndex] = useState(0);         
  const [completedData, setCompletedData] = useState({}); 
  const [filterStatus, setFilterStatus] = useState('ALL'); 
  const [imgIndex, setImgIndex] = useState(0);              
  const [zoom, setZoom] = useState(1.0);
  const [viewerFullscreenOpen, setViewerFullscreenOpen] = useState(false);
  const [viewerModalZoom, setViewerModalZoom] = useState(1);
  
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [activeRules, setActiveRules] = useState({
    keywords: [],
    targetAmount: 0,
    bypassKeywords: [],
  });

  const [isRejectModalOpen, setIsRejectModalOpen] = useState(false);
  const [rejectSubmitting, setRejectSubmitting] = useState(false);
  /** OCR 초록 박스 표시 (localStorage 동기화) */
  const [showOcrBox, setShowOcrBox] = useState(readShowOcrBoxInitial);
  /** 목록·이미지·완료 데이터 동시 조회 중 (필터/캠페인 변경·새로고침) */
  const [isListLoading, setIsListLoading] = useState(false);
  const [autoFocusTargetId, setAutoFocusTargetId] = useState(null);
  const [highlightRowId, setHighlightRowId] = useState(null);

  // 2. 우측 패널 검수 폼 상태 (refs보다 먼저 선언 — formStateRef 초기값)
  const [isVerifying, setIsVerifying] = useState(false);
  const [formState, setFormState] = useState({
    store: '',
    date: '',
    items: [],
    targetSum: 0,
    isPass: false,
    checked: false,
    memo: '',
    pos_no: '',
    raw_text: '',
  });

  const listContainerRef = useRef(null);
  const imageContainerRef = useRef(null);
  const rejectInputRef = useRef(null);
  const fetchSeqRef = useRef(0);
  /** 리스트 API 재조회 후에도 동일 접수건에 포커스 유지 */
  const listAnchorIdRef = useRef(null);
  const currentDataRef = useRef(null);
  const formStateRef = useRef(formState);
  const completedDataRef = useRef(completedData);
  const receiptListRef = useRef(receiptList);
  const currentIndexRef = useRef(currentIndex);
  const campaignIdRef = useRef(selectedCampaignId);
  const autoFocusAppliedRef = useRef({ campaignId: null, targetId: null });

  // 3. 하이브리드 제어 엔진 연결 (2.5MB 제한 및 동결 로직 포함)
  const { 
    runBatchAnalysis, 
    isProcessing: isEngineProcessing, 
    progressMsg, 
    isFrozen 
  } = useVerificationEngine(selectedCampaignId, activeRules, (finishedId) => {
      fetchCompletedList(); // 개별 완료 시 실시간 갱신
  }, imageList);

  // 선택된 캠페인 마스터 정보 추출
  const activeCampaign = useMemo(() => {
      return campaigns?.find(c => c.id === parseInt(selectedCampaignId));
  }, [campaigns, selectedCampaignId]);

  useEffect(() => {
    try {
      localStorage.setItem(SHOW_OCR_BOX_STORAGE_KEY, showOcrBox ? 'true' : 'false');
    } catch {
      /* ignore */
    }
  }, [showOcrBox]);

  const toggleShowOcrBox = useCallback(() => {
    setShowOcrBox((v) => !v);
  }, []);

  // 캠페인 또는 필터(미처리/완료/전체) 변경 시 목록 재조회
  useEffect(() => { 
      if (selectedCampaignId) fetchAll(); 
  }, [selectedCampaignId, filterStatus]);

  // 캠페인 진입 시 "가장 오래된 미검수 타겟 ID"를 미리 조회
  useEffect(() => {
    autoFocusAppliedRef.current = { campaignId: selectedCampaignId, targetId: null };
    setAutoFocusTargetId(null);
    setHighlightRowId(null);
    if (!selectedCampaignId) return;
    let cancelled = false;
    const run = async () => {
      try {
        const res = await axios.get(
          `/api/v1/campaigns/${selectedCampaignId}/next-review-target`,
        );
        if (cancelled) return;
        const data = res?.data || {};
        if (data.success && data.next_target_id != null) {
          const tid = Number(data.next_target_id);
          setAutoFocusTargetId(Number.isNaN(tid) ? null : tid);
        } else {
          setAutoFocusTargetId(null);
        }
      } catch (e) {
        if (!cancelled) {
          console.warn('next-review-target 조회 실패:', e);
          setAutoFocusTargetId(null);
        }
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [selectedCampaignId]);

  // 캠페인 규칙 파싱 (목표금액, 키워드, 문자전송번호 무조건 승인)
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

  // [핵심] API 통신 (404 에러 방지를 위해 경로 최적화)
  const fetchAll = async () => {
    const seq = ++fetchSeqRef.current;
    setIsListLoading(true);
    try {
      const [listRes, imgRes, compRes] = await Promise.all([
        axios.get(
          `/api/v1/verification/list?filter=${filterStatus}&campaign_id=${selectedCampaignId}`,
        ),
        axios.get(`/api/v1/images?campaign_id=${selectedCampaignId}`),
        axios.get('/api/v1/verification/completed_list'),
      ]);
      if (seq !== fetchSeqRef.current) return;

      if (listRes.data?.success) setReceiptList(listRes.data.data ?? []);
      if (imgRes.data?.success) setImageList(imgRes.data.data ?? []);
      if (compRes.data?.success) setCompletedData(compRes.data.data ?? {});
    } catch (e) {
      console.error('Data fetch error:', e);
    } finally {
      if (seq === fetchSeqRef.current) setIsListLoading(false);
    }
  };
  
  // [수정] Blueprint 경로인 /api/verification/completed_list를 명시하여 404 에러 해결
  const fetchCompletedList = async () => { 
      const res = await axios.get('/api/v1/verification/completed_list'); 
      if(res.data.success) setCompletedData(res.data.data); 
  };

  // [최적화] imageList 변경 시 한 번만 파싱 → 응모자 ID별 이미지 경로 배열 맵 (O(1) 조회용)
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

  /** 일괄 분석·미처리 카운트·Skip 공통 기준 (이미지 없는 접수는 제외) */
  const pendingBatchCount = useMemo(
    () =>
      receiptList.filter((item) => {
        const hasImg = (imageMap[String(item.id)] || []).length > 0;
        return getBatchPendingReasons(item, completedData[item.id], hasImg).pending;
      }).length,
    [receiptList, completedData, imageMap]
  );

  // [연산] 현재 인덱스 항목의 이미지 및 상세 데이터 매칭 (imageMap O(1) 조회)
  const currentData = useMemo(() => {
    const item = receiptList[currentIndex];
    if (!item) return null;
    const imageFiles = imageMap[String(item.id)] || [];
    return { ...item, imageFiles, savedData: completedData[item.id] };
  }, [currentIndex, receiptList, imageMap, completedData]);

  useEffect(() => {
    currentDataRef.current = currentData;
  }, [currentData]);
  useEffect(() => {
    formStateRef.current = formState;
  }, [formState]);
  useEffect(() => {
    completedDataRef.current = completedData;
  }, [completedData]);
  useEffect(() => {
    receiptListRef.current = receiptList;
  }, [receiptList]);
  useEffect(() => {
    currentIndexRef.current = currentIndex;
  }, [currentIndex]);
  useEffect(() => {
    campaignIdRef.current = selectedCampaignId;
  }, [selectedCampaignId]);

  useEffect(() => {
    const item = receiptList[currentIndex];
    if (item) listAnchorIdRef.current = item.id;
  }, [receiptList, currentIndex]);

  useEffect(() => {
    if (receiptList.length === 0) return;
    const anchor = listAnchorIdRef.current;
    if (anchor != null) {
      const idx = receiptList.findIndex((r) => r.id === anchor);
      if (idx >= 0) {
        setCurrentIndex((prev) => (prev !== idx ? idx : prev));
        return;
      }
    }
    setCurrentIndex((i) => Math.min(Math.max(0, i), receiptList.length - 1));
  }, [receiptList]);

  // 타겟 ID가 리스트에 로드되면 자동 포커스 + 2초 하이라이트
  useEffect(() => {
    if (!receiptList.length || autoFocusTargetId == null) return;
    const applied = autoFocusAppliedRef.current;
    if (
      applied?.campaignId === selectedCampaignId &&
      applied?.targetId === autoFocusTargetId
    ) {
      return;
    }
    const idx = receiptList.findIndex((r) => Number(r.id) === Number(autoFocusTargetId));
    if (idx < 0) return;

    listAnchorIdRef.current = autoFocusTargetId;
    setCurrentIndex((prev) => (prev !== idx ? idx : prev));
    setHighlightRowId(autoFocusTargetId);
    autoFocusAppliedRef.current = {
      campaignId: selectedCampaignId,
      targetId: autoFocusTargetId,
    };
    const t = setTimeout(() => setHighlightRowId(null), 2000);
    return () => clearTimeout(t);
  }, [receiptList, autoFocusTargetId, selectedCampaignId]);

  // 항목 선택 시 폼 데이터 자동 채우기 (캠페인 키워드 규칙이 있으면 대상 플래그·인정 합계는 규칙 기준으로 재계산)
  useEffect(() => {
      if (currentData) {
          const s = currentData.savedData || currentData;
          const kw = activeRules.keywords || [];
          const rawItems = (s.items || []).map(normalizeInspectionItem);
          const items = applyKeywordTargetFlagsToItems(rawItems, kw);
          const targetSum = sumCampaignRecognizedAmount(items, kw);
          const hasBypass = hasBypassApproval(activeRules.bypassKeywords || [], {
            store: s.store_name || '',
            storeName: s.store_name || '',
            posNo: s.pos_no,
            storeCode: s.store_name || '',
            items,
            rawText: s.raw_text || '',
          });
          const amt = activeRules.targetAmount ?? 0;
          const finalTargetSum = normalizeTargetSumWithBypass(targetSum, hasBypass, amt);
          const isPass = hasBypass || finalTargetSum >= amt;
          setFormState({
              store: s.store_name || '',
              store_name: s.store_name || '',
              date: s.date || '',
              targetSum: finalTargetSum,
              isPass,
              memo: s.memo || '',
              items,
              biz_no: s.biz_no || '',
              store_address: s.store_address || s.address || '',
              approval_no: s.approval_no || '',
              pos_no: s.pos_no || '',
              raw_text: s.raw_text || '',
              checked: !!currentData.savedData,
          });
      } else {
          setFormState({
              store: '',
              store_name: '',
              date: '',
              items: [],
              targetSum: 0,
              isPass: false,
              memo: '',
              biz_no: '',
              store_address: '',
              approval_no: '',
              pos_no: '',
              raw_text: '',
              checked: false,
          });
      }
      setImgIndex(0); // 항목 변경 시 첫 번째 이미지로
      // 줌 초기화: VerificationViewer useLayoutEffect(접수 id 변경 시)에서 setZoom(1) 처리
  }, [currentData, activeRules]);

  useEffect(() => {
    if (!viewerFullscreenOpen) setViewerModalZoom(1);
  }, [viewerFullscreenOpen]);

  // [핸들러] 개별 분석 실행 (재분석 시 force_ocr: true) — 재분석 중에도 폼은 비우지 않음; 성공 응답 시에만 갱신
  const handleVerify = async (forceOcr = false) => {
    if (!currentData || !currentData.imageFiles?.length) return;
    if (isVerifying) return;
    const filenames = currentData.imageFiles;
    if (!filenames.length) {
      alert("OCR 분석 실패: 이미지 경로를 찾을 수 없습니다.");
      return;
    }
    setIsVerifying(true);
    try {
      const res = await axios.post('/api/v1/verify_local', { 
          filenames,
          id: currentData.id,
          force_ocr: forceOcr,
          campaign_id: selectedCampaignId,
      });
      if (res.data?.success && res.data?.ocr_engine_error) {
        await fetchAll();
        return;
      }
      if (res.data?.success) {
        const d = res.data;
        const kw = activeRules.keywords || [];
        const rawItems = (d.items || []).map(normalizeInspectionItem);
        const items = applyKeywordTargetFlagsToItems(rawItems, kw);
        const validSum = sumCampaignRecognizedAmount(items, kw);
        const rawText = d.raw_text ?? '';
        const hasBypass = hasBypassApproval(activeRules.bypassKeywords || [], {
          store: d.store_name,
          storeName: d.store_name,
          posNo: d.pos_no,
          storeCode: d.store_name,
          items,
          rawText,
        });
        const amt = activeRules.targetAmount ?? 0;
        const finalTargetSum = normalizeTargetSumWithBypass(validSum, hasBypass, amt);
        const amountPass = finalTargetSum >= amt;
        const isPass = hasBypass || amountPass;
        const memo = hasBypass ? '문자전송번호 확인됨' : isPass ? '' : '금액 부족';
        setFormState({
            store: d.store_name ?? '',
            store_name: d.store_name ?? '',
            biz_no: d.biz_no ?? '',
            store_address: d.store_address ?? d.address ?? '',
            approval_no: d.approval_no ?? '',
            pos_no: d.pos_no ?? '',
            date: d.date ?? '',
            items,
            targetSum: finalTargetSum,
            isPass,
            memo,
            raw_text: rawText,
            checked: forceOcr ? false : !!currentData.savedData,
        });
        await fetchAll();
      }
    } catch (err) {
      const msg = err.response?.data?.detail ?? err.response?.data?.error ?? err.message ?? "네트워크 오류";
      alert("OCR 분석 실패: " + (typeof msg === "string" ? msg : JSON.stringify(msg)));
    } finally {
      setIsVerifying(false);
    }
  };

  // [핸들러] 승인 — 낙관적 업데이트 후 API; 인덱스·스크롤 유지, 실패 시 롤백
  const handleApprove = async () => {
    if (!currentData) return;
    const branch = String(formState.store ?? formState.store_name ?? '').trim();
    const pos = String(formState.pos_no ?? '').trim();
    if (!branch || !pos) {
      const ok = window.confirm(
        '지점명 또는 POS번호가 비어있습니다. 정말로 이대로 승인하시겠습니까?',
      );
      if (!ok) return;
    }
    const prevCompletedData = { ...completedData };
    const from = currentIndex;
    const payload = { ...currentData, ...formState, campaign_id: selectedCampaignId, targetSum: formState.targetSum ?? 0, isPass: '승인', memo: formState.memo ?? '' };
    setCompletedData((prev) => ({ ...prev, [currentData.id]: { ...(prev[currentData.id] || {}), ...formState, is_pass: '승인', store_name: formState.store, date: formState.date, target_sum: formState.targetSum, memo: formState.memo } }));
    listAnchorIdRef.current = currentData.id;
    try {
      await axios.post('/api/v1/save', payload);
      // 저장 성공 직후에도 동일 접수 앵커를 재고정해 리스트 재계산 시 상단 점프를 방지
      listAnchorIdRef.current = currentData.id;
    } catch {
      setCompletedData(prevCompletedData);
      setCurrentIndex(from);
      listAnchorIdRef.current = currentData.id;
      alert('저장에 실패했습니다. 다시 시도해주세요.');
    }
  };

  const openRejectModal = useCallback(() => {
    if (!currentDataRef.current) return;
    setIsRejectModalOpen(true);
  }, []);

  /** 모달에서 확정 시 — 낙관적 업데이트 후 저장, 실패 시 롤백(인덱스·completedData). 반려 후 currentIndex 유지. */
  const submitReject = async ({ memo: memoText }) => {
    const cd = currentDataRef.current;
    if (!cd) return;
    const fs = formStateRef.current;
    const from = currentIndexRef.current;
    const prevCompletedData = { ...completedDataRef.current };

    const memo = (memoText || '').trim() || '반려';
    const payload = {
      ...cd,
      ...fs,
      memo,
      campaign_id: campaignIdRef.current,
      targetSum: fs.targetSum ?? 0,
      isPass: '반려',
    };

    setFormState((s) => ({ ...s, memo }));
    setCompletedData((prev) => ({
      ...prev,
      [cd.id]: {
        ...(prev[cd.id] || {}),
        ...fs,
        is_pass: '반려',
        memo,
        store_name: fs.store,
        date: fs.date,
        target_sum: fs.targetSum,
      },
    }));

    // 리스트 재조회 시에도 동일 접수에 포커스·스크롤 유지 (다음 건으로 앵커 이동하지 않음)
    listAnchorIdRef.current = cd.id;

    setIsRejectModalOpen(false);
    setRejectSubmitting(true);
    try {
      await axios.post('/api/v1/save', payload);
      listAnchorIdRef.current = cd.id;
      await fetchCompletedList();
    } catch {
      setCompletedData(prevCompletedData);
      setCurrentIndex(from);
      listAnchorIdRef.current = cd.id;
      alert('저장에 실패했습니다. 다시 시도해주세요.');
    } finally {
      setRejectSubmitting(false);
    }
  };

  // [핸들러] Skip — 다음 미처리(분석 대상) 항목으로 이동
  const handleSkip = () => {
    const from = currentIndex;
    const isPendingIdx = (idx) => {
      const row = receiptList[idx];
      if (!row) return false;
      const hasImg = (imageMap[String(row.id)] || []).length > 0;
      return getBatchPendingReasons(
        row,
        completedData[row.id],
        hasImg
      ).pending;
    };

    let nextIndex = null;
    for (let i = from + 1; i < receiptList.length; i++) {
      if (isPendingIdx(i)) {
        nextIndex = i;
        break;
      }
    }
    if (nextIndex === null) {
      for (let i = 0; i < from; i++) {
        if (isPendingIdx(i)) {
          nextIndex = i;
          break;
        }
      }
    }
    if (nextIndex !== null) setCurrentIndex(nextIndex);
  };

  // 2차원 단축키 (verify-page.mdc): 폼 컨트롤·모달 포커스 시 차단, R → 반려 모달
  useShortcuts({
    list: receiptList,
    currentIndex,
    setCurrentIndex,
    imgIndex,
    setImgIndex,
    imageCount: currentData?.imageFiles?.length ?? 0,
    setZoom,
    fullScreenOpen: viewerFullscreenOpen,
    setFullScreenOpen: setViewerFullscreenOpen,
    setModalZoom: setViewerModalZoom,
    onApprove: handleApprove,
    onReject: openRejectModal,
    onSkip: handleSkip,
    onToggleOcrBox: toggleShowOcrBox,
    enabled: !!currentData && !isRejectModalOpen,
  });

  // [핸들러] 품목 수정 시 합계 및 승인 여부 재계산 (is_target + 키워드 제안 + targetLocked + 문자전송번호 bypass)
  const handleItemChange = (idx, field, val) => {
    setFormState((prev) => {
      const list = prev.items || [];
      const newItems = list.map((row, i) => (i === idx ? { ...row } : row));
      const cur = newItems[idx];
      if (!cur) return prev;

      if (field === 'price') {
        cur.price = parseInt(String(val).replace(/,/g, ''), 10) || 0;
      } else if (field === 'qty') {
        cur.qty = parseInt(String(val), 10) || 1;
      } else if (field === 'total') {
        cur.total = parseInt(String(val).replace(/,/g, ''), 10) || 0;
      } else if (field === 'is_target') {
        if ((activeRules.keywords || []).length > 0) {
          const match = keywordMatchName(cur.name, activeRules.keywords);
          cur.is_target = !!match;
          cur.forceTarget = !!match;
          cur.targetLocked = false;
        } else {
          cur.is_target = !!val;
          cur.forceTarget = cur.is_target;
          cur.targetLocked = true;
        }
      } else if (field === 'forceTarget') {
        if ((activeRules.keywords || []).length > 0) {
          const match = keywordMatchName(cur.name, activeRules.keywords);
          cur.forceTarget = !!match;
          cur.is_target = !!match;
          cur.targetLocked = false;
        } else {
          cur.forceTarget = !!val;
          cur.is_target = cur.forceTarget;
          cur.targetLocked = true;
        }
      } else {
        cur[field] = val;
      }

      if (field === 'name') {
        cur.targetLocked = false;
        const match = keywordMatchName(cur.name, activeRules.keywords);
        cur.is_target = !!match;
        cur.forceTarget = cur.is_target;
      }

      const p = Number(cur.price) || 0;
      const q = Number(cur.qty) || 1;
      if (field !== 'total') {
        cur.total = p * q;
      }

      const kw = activeRules.keywords || [];
      const syncedItems = kw.length ? applyKeywordTargetFlagsToItems(newItems, kw) : newItems;
      const newTargetSum = sumCampaignRecognizedAmount(syncedItems, kw);
      const amt = activeRules.targetAmount ?? 0;
      const hasBypass = hasBypassApproval(activeRules.bypassKeywords || [], {
        store: prev.store,
        storeName: prev.store_name,
        posNo: prev.pos_no,
        storeCode: prev.store_name ?? prev.store,
        items: syncedItems,
        rawText: prev.raw_text,
      });
      const finalTargetSum = normalizeTargetSumWithBypass(newTargetSum, hasBypass, amt);
      const isPass = hasBypass || finalTargetSum >= amt;
      const memo = hasBypass ? '문자전송번호 확인됨' : isPass ? '' : '금액 부족';

      return {
        ...prev,
        items: syncedItems,
        targetSum: finalTargetSum,
        isPass,
        memo,
      };
    });
  };

  const isTargetItem = (item) =>
    itemCountsForCampaignTotal(item, activeRules.keywords || []);

  /** 탭(filterStatus)과 무관: 전체 접수(ALL) 기준으로 batchPending만 신뢰 — 승인/반려 확정 건은 제외 */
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

    const summary = summarizePendingReasons(fullList, completedData, imageMap);
    console.log(
      `[일괄분석] 총 ${fullList.length}건 중 분석 대상 ${pending.length}건 추출`,
      `(사유 집계: ${JSON.stringify(summary)})`
    );

    if (!confirm(`${pending.length}건에 대해 일괄 분석을 시작할까요?`)) return;

    runBatchAnalysis(pending, imageList).finally(() => {
      fetchCompletedList();
      fetchAll();
    });
  };

  return (
    <div className="relative box-border flex h-full min-h-0 max-h-full w-full min-w-0 max-w-full flex-1 flex-col overflow-hidden overscroll-none bg-slate-100">
      
      {/* 1. 하이브리드 엔진 오버레이 */}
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

      {/* 로그인 모달 */}
      <LoginModal 
        isOpen={isLoginModalOpen} 
        onClose={() => setIsLoginModalOpen(false)} 
        campaignId={selectedCampaignId}
        onComplete={() => { fetchAll(); setIsLoginModalOpen(false); }}
      />

      <RejectModal
        isOpen={isRejectModalOpen}
        onClose={() => !rejectSubmitting && setIsRejectModalOpen(false)}
        onConfirm={submitReject}
        isSubmitting={rejectSubmitting}
      />

      {/* [메인 레이아웃] 좌·중·우: 각각 h-full min-h-0, 가로 합이 부모를 넘지 않도록 min-w-0 */}
      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        <div className="flex h-full min-h-0 w-96 min-w-0 shrink-0 flex-col overflow-hidden border-r border-slate-200 bg-white">
          <VerificationList 
            receiptList={receiptList}
            imageMap={imageMap}
            completedData={completedData}
            filterStatus={filterStatus}
            setFilterStatus={setFilterStatus}
            currentIndex={currentIndex}
            setCurrentIndex={setCurrentIndex}
            activeCampaign={activeCampaign}
            onRefresh={fetchAll}
            onGoToUpload={onGoToUpload}
            onCsvUpload={async (e) => {
                const fd = new FormData();
                for(let f of e.target.files) fd.append('files', f);
                fd.append('campaign_id', selectedCampaignId);
                await axios.post('/api/v1/upload_csv', fd);
                fetchAll();
            }}
            onOpenFolder={() => axios.post('/api/v1/open_folder', { code: activeCampaign?.code })}
            onOpenLoginModal={() => setIsLoginModalOpen(true)}
            onBatchAnalysis={handleBatchStart}
            listContainerRef={listContainerRef}
            autoFocusTargetId={autoFocusTargetId}
            highlightRowId={highlightRowId}
          />
        </div>

        {/* [중앙] 이미지 뷰어 */}
        <div className="relative flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-slate-300 [contain:layout]">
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
            imageContainerRef={imageContainerRef}
            showOcrBox={showOcrBox}
            onToggleShowOcrBox={toggleShowOcrBox}
          />
        </div>

        {/* [우측] 검증 패널 */}
        <div className="flex h-full min-h-0 w-[450px] min-w-0 shrink-0 flex-col overflow-hidden border-l border-slate-200 bg-white shadow-2xl z-10">
            <VerificationPanel 
              selectedResult={currentData}
              formState={formState}
              setFormState={setFormState}
              onVerify={() => handleVerify(false)} 
              onReverify={() => handleVerify(true)} 
              onApprove={handleApprove}
              onRequestReject={openRejectModal}
              rejectInputRef={rejectInputRef}
              onItemChange={handleItemChange}
              isTargetItem={isTargetItem}
              activeRules={activeRules}
              reverifyLoading={isVerifying}
              rejectSubmitting={rejectSubmitting}
            />
        </div>
      </div>

      {/* 최하단 통합 상태 표시줄 */}
      <div className="h-10 bg-slate-900 text-white text-[10px] flex items-center px-6 gap-8 font-mono border-t border-white/5 shrink-0 z-50">
        <div className="flex items-center gap-2">
          <div className={`w-2 h-2 rounded-full ${isFrozen ? 'bg-red-500 animate-ping' : 'bg-green-500 animate-pulse'}`}></div>
          <span className="font-bold">{isFrozen ? 'STATUS: LINE_PROTECTION' : 'STATUS: ENGINE_STABLE'}</span>
        </div>
        <div className="flex gap-4 opacity-60">
          <span>PENDING: {pendingBatchCount}</span>
          <span>COMPLETED: {Object.keys(completedData).length}</span>
        </div>
        <div className="ml-auto flex items-center gap-4">
          <span className="text-blue-400">ENGINE: V3.0-HYBRID</span>
          <span className="text-gray-500">MAX_BANDWIDTH: 2.5MB/s</span>
        </div>
      </div>
    </div>
  );
}