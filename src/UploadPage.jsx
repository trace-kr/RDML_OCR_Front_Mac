import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import axios from 'axios';
import {
  FileSpreadsheet, FolderOpen, Upload, X, AlertTriangle, CheckCircle2,
  Loader2, ArrowRight, Package, Play, AlertCircle, Info, RefreshCw,
  RotateCcw, FileWarning, ZapIcon, ListChecks, ChevronRight, ExternalLink,
} from 'lucide-react';
import { generateUUID } from './utils/uuid';

// ─────────────────────────────────────────
// 유틸 함수 (inspection-context.mdc 규칙 준수)
// ─────────────────────────────────────────

/** 전화번호 정규화: 숫자만 남기고 뒤 11자리 */
const normalizePhone = (str) => {
  if (!str) return '';
  return String(str).replace(/[^0-9]/g, '').slice(-11);
};

/** 이미지 파일명 파싱: [no]_[phone]_[index].ext */
const parseImageFileName = (filename) => {
  const name = filename.replace(/\.[^/.]+$/, '');
  const parts = name.split('_');
  if (parts.length >= 3) {
    return { no: parts[0], phone: parts[1], index: parts[2] };
  }
  return null;
};

/** 이미지·ZIP 파일을 한 요청당 최대 개수 (순차 전송) */
const IMAGE_CHUNK_SIZE = 50;

const sumFileSizes = (files) => files.reduce((s, f) => s + (f.size || 0), 0);

/** 파일 크기 포맷 */
const formatSize = (bytes) => {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
};

// ─────────────────────────────────────────
// DropZone 서브 컴포넌트
// ─────────────────────────────────────────
function DropZone({ type, files, onFilesAdded, onRemove, matchResults }) {
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef(null);

  const isExcel = type === 'excel';
  const accept = isExcel ? '.xlsx,.csv' : '.jpg,.jpeg,.png,.zip';
  const colorClass = isExcel
    ? { border: 'border-blue-300', bg: 'bg-blue-50', activeBg: 'bg-blue-100', activeBorder: 'border-blue-500', dot: 'bg-blue-500', icon: 'text-blue-400', iconActive: 'text-blue-600' }
    : { border: 'border-violet-300', bg: 'bg-violet-50', activeBg: 'bg-violet-100', activeBorder: 'border-violet-500', dot: 'bg-violet-500', icon: 'text-violet-400', iconActive: 'text-violet-600' };

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    setIsDragging(false);
    onFilesAdded(Array.from(e.dataTransfer.files));
  }, [onFilesAdded]);

  const handleDragOver = (e) => { e.preventDefault(); setIsDragging(true); };
  const handleDragLeave = () => setIsDragging(false);
  const handleChange = (e) => { onFilesAdded(Array.from(e.target.files)); e.target.value = ''; };

  const warnCount = Object.values(matchResults || {}).filter(v => v === false).length;

  return (
    <div className="flex flex-col min-h-0 flex-1">
      {/* 섹션 헤더 */}
      <div className="flex items-center gap-2 mb-3 shrink-0">
        {isExcel
          ? <FileSpreadsheet size={18} className="text-blue-600 shrink-0" />
          : <FolderOpen size={18} className="text-violet-600 shrink-0" />
        }
        <span className="font-bold text-gray-800 text-sm">
          {isExcel ? '① 응모자 엑셀 리스트' : '② 영수증 이미지 / ZIP'}
        </span>
        {files.length > 0 && (
          <span className={`ml-auto text-xs font-semibold px-2 py-0.5 rounded-full
            ${isExcel ? 'bg-blue-100 text-blue-700' : 'bg-violet-100 text-violet-700'}`}>
            {files.length}개
          </span>
        )}
        {warnCount > 0 && (
          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 flex items-center gap-1">
            <AlertTriangle size={11} /> {warnCount}개 경고
          </span>
        )}
      </div>

      {/* 드롭 영역 */}
      <div
        className={`relative border-2 border-dashed rounded-xl p-5 text-center cursor-pointer
          transition-all duration-200 shrink-0
          ${isDragging
            ? `${colorClass.activeBorder} ${colorClass.activeBg} scale-[1.01]`
            : `${colorClass.border} ${colorClass.bg} hover:${colorClass.activeBorder}`
          }`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
      >
        <input ref={inputRef} type="file" className="hidden" accept={accept} multiple onChange={handleChange} />
        {isExcel
          ? <FileSpreadsheet size={32} className={`mx-auto mb-2 transition-colors ${isDragging ? colorClass.iconActive : colorClass.icon}`} />
          : <FolderOpen size={32} className={`mx-auto mb-2 transition-colors ${isDragging ? colorClass.iconActive : colorClass.icon}`} />
        }
        <p className="text-sm font-semibold text-gray-600">
          {isDragging ? '놓으세요!' : '드래그하거나 클릭하여 선택'}
        </p>
        <p className="text-xs text-gray-400 mt-0.5">
          {isExcel ? '.xlsx · .csv' : '.jpg · .png · .zip — 다중 선택 가능'}
        </p>
      </div>

      {/* 파일 목록 */}
      {files.length > 0 && (
        <div className="mt-2 flex-1 overflow-y-auto space-y-1 min-h-0 max-h-[220px] pr-0.5">
          {files.map((file, idx) => {
            const match = matchResults?.[file.name];
            const isZip = /\.zip$/i.test(file.name);
            return (
              <div
                key={`${file.name}-${idx}`}
                className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs group border
                  ${match === false
                    ? 'bg-amber-50 border-amber-200'
                    : isZip
                      ? 'bg-indigo-50 border-indigo-100'
                      : 'bg-gray-50 border-gray-100'
                  }`}
              >
                {match === false
                  ? <AlertTriangle size={12} className="text-amber-500 shrink-0" title="파일명 형식 불일치" />
                  : match === true
                    ? <CheckCircle2 size={12} className="text-emerald-500 shrink-0" />
                    : isZip
                      ? <Package size={12} className="text-indigo-500 shrink-0" />
                      : <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${colorClass.dot}`} />
                }
                <span className="flex-1 truncate text-gray-700 font-mono" title={file.name}>{file.name}</span>
                <span className="text-gray-400 shrink-0 font-mono">{formatSize(file.size)}</span>
                <button
                  onClick={(e) => { e.stopPropagation(); onRemove(idx); }}
                  className="shrink-0 opacity-0 group-hover:opacity-100 text-gray-300 hover:text-red-500 transition-all"
                  title="제거"
                >
                  <X size={12} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* 빈 상태 */}
      {files.length === 0 && (
        <div className="flex-1 flex items-center justify-center text-xs text-gray-400 mt-2">
          선택된 파일 없음
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────
// 메인 UploadPage 컴포넌트
// ─────────────────────────────────────────
/**
 * @param {Function} onNavigateToVerify  - 검수 페이지 이동 콜백
 * @param {Function} startNewBatch       - InspectionContext의 startNewBatch(processedData)
 * @param {Function} refreshSummary      - InspectionContext의 refreshSummary()
 * @param {Array} campaigns - 헤더에서 선택된 캠페인 메타( source_type, code 등 )
 * @param {number|string} selectedCampaignId - 현재 선택된 캠페인 ID (초기화 시 사용)
 */
export default function UploadPage({
  campaigns = [],
  onNavigateToVerify,
  startNewBatch,
  refreshSummary,
  selectedCampaignId,
}) {
  const [excelFiles, setExcelFiles] = useState([]);
  const [imageFiles, setImageFiles] = useState([]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [matchResults, setMatchResults] = useState({});
  const [validationSummary, setValidationSummary] = useState(null);
  const [resumeData, setResumeData] = useState(null);
  const [isCheckingResume, setIsCheckingResume] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [uploadDone, setUploadDone] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(false);
  const [syncStatusMsg, setSyncStatusMsg] = useState('');
  const [isAutoSyncing, setIsAutoSyncing] = useState(false);
  const [lastCompletedAutoSync, setLastCompletedAutoSync] = useState(false);
  const [isMissingSyncing, setIsMissingSyncing] = useState(false);
  const [autoSyncMeta, setAutoSyncMeta] = useState({
    totalCsv: 0,
    totalOk: 0,
    totalMissing: 0,
  });
  const syncPollRef = useRef(null);
  /** 순차 전송 시 현재 묶음 (1-based) / 전체 묶음 수 */
  const [uploadPhase, setUploadPhase] = useState(null);


  const activeCampaign = useMemo(() => {
    const id = selectedCampaignId != null && selectedCampaignId !== ''
      ? Number(selectedCampaignId)
      : null;
    if (id == null || Number.isNaN(id)) return null;
    return (campaigns || []).find((c) => c.id === id) ?? null;
  }, [campaigns, selectedCampaignId]);

  /** 캠페인 설정의 '채널MO게시판(외부연동)' — DB 값은 channel_o2o 유지 */
  const isChannelMoBoard = activeCampaign?.source_type === 'channel_o2o';
  const configuredMessageMeId = (activeCampaign?.messageme_id || '').toString().trim();

  const handleMessageMeOpenNewWindow = useCallback(() => {
    const targetId = (
      activeCampaign?.messageme_id ||
      activeCampaign?.code ||
      'apm02'
    ).toString().trim();
    const url = `https://www.messageme.co.kr/MO/mo_list/${encodeURIComponent(targetId)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }, [activeCampaign]);

  const handleAutoSyncStart = useCallback(async () => {
    try {
      setIsCheckingAuth(true);
      setIsAutoSyncing(true);
      setLastCompletedAutoSync(false);
      setIsUploading(true);
      setUploadDone(false);
      setUploadProgress(5);
      setAutoSyncMeta({ totalCsv: 0, totalOk: 0, totalMissing: 0 });
      setSyncStatusMsg('서버에서 백그라운드 동기화를 시작합니다...');

      if (!configuredMessageMeId) {
        alert("메시지미 계정 ID 정보가 등록되지 않았습니다. '1. 마스터 관리 > 캠페인 설정'에서 계정 ID를 먼저 입력한 후 시도해 주세요.");
        setIsCheckingAuth(false);
        setIsAutoSyncing(false);
        setIsUploading(false);
        setUploadProgress(0);
        setSyncStatusMsg('');
        return;
      }
      if (!activeCampaign?.id) {
        alert('캠페인을 먼저 선택해 주세요.');
        setIsCheckingAuth(false);
        setIsAutoSyncing(false);
        setIsUploading(false);
        setUploadProgress(0);
        setSyncStatusMsg('');
        return;
      }

      const targetId = activeCampaign.id;
      const startRes = await axios.post('/api/v1/sync_start', {
        campaign_id: targetId,
      });
      const startData = startRes?.data;
      if (
        !startData ||
        typeof startData === 'string' ||
        startData.success === undefined ||
        !startData.success ||
        !startData.task_id
      ) {
        throw new Error(startData?.error || '백그라운드 동기화 시작에 실패했습니다.');
      }
      const taskId = startData.task_id;
      setUploadProgress(15);
      setSyncStatusMsg('백그라운드 작업을 시작했습니다. 진행 상태를 확인 중입니다...');

      if (syncPollRef.current) {
        clearInterval(syncPollRef.current);
        syncPollRef.current = null;
      }

      const pollStatus = async () => {
        try {
          const statusRes = await axios.get(`/api/v1/sync_status/${taskId}`);
          const data = statusRes?.data;
          if (
            !data ||
            typeof data === 'string' ||
            data.success === undefined
          ) {
            throw new Error('서버 상태 응답이 올바르지 않습니다.');
          }
          if (!data.success) {
            throw new Error(data.error || '동기화 상태 조회 실패');
          }

          const totalCsv = Number(data.total_csv || 0);
          const totalOk = Number(data.total_ok || 0);
          const totalMissing = Number(data.total_missing || 0);
          const loopCount = Number(data.loop_count || 0);
          const currentStart = Number(data.current_start || 0);
          const currentEnd = Number(data.current_end || 0);
          const phase = String(data.phase || '').toUpperCase();
          const status = String(data.status || '').toLowerCase();

          setAutoSyncMeta({ totalCsv, totalOk, totalMissing });

          if (status === 'processing') {
            setUploadProgress(Math.min(95, 15 + loopCount));
            setSyncStatusMsg(
              `백그라운드 동기화 중... (${currentStart}~${currentEnd}번, 명세서: ${totalCsv}건, 이미지: ${totalOk}건)`
            );
            return;
          }

          if (status === 'completed' || phase === 'COMPLETED') {
            if (syncPollRef.current) {
              clearInterval(syncPollRef.current);
              syncPollRef.current = null;
            }
            setUploadProgress(100);
            setSyncStatusMsg(`동기화 완료 (명세서: ${totalCsv}건, 이미지 정상: ${totalOk}건, 누락: ${totalMissing}건)`);
            if (totalCsv === 0 && totalOk === 0 && totalMissing === 0) {
              alert('이미 모든 데이터가 최신 상태입니다.');
            } else {
              alert(`동기화 완료!\n- 추가된 명세서: ${totalCsv}건\n- 이미지 정상: ${totalOk}건\n- 이미지 누락: ${totalMissing}건`);
            }
            setUploadDone(true);
            setLastCompletedAutoSync(true);
            setIsAutoSyncing(false);
            setIsCheckingAuth(false);
            setTimeout(() => {
              if (typeof onNavigateToVerify === 'function') onNavigateToVerify();
            }, 1200);
            return;
          }

          if (status === 'error' || phase === 'ERROR') {
            if (syncPollRef.current) {
              clearInterval(syncPollRef.current);
              syncPollRef.current = null;
            }
            const errMsg = data.error || '알 수 없는 오류';
            alert(`동기화 중 오류가 발생했습니다.\n\n상세: ${errMsg}`);
            setSyncStatusMsg(`동기화 실패: ${errMsg}`);
            setIsCheckingAuth(false);
            setIsAutoSyncing(false);
            setIsUploading(false);
            setUploadProgress(0);
          }
        } catch (err) {
          if (syncPollRef.current) {
            clearInterval(syncPollRef.current);
            syncPollRef.current = null;
          }
          const msg = err?.response?.data?.error || err?.message || '알 수 없는 오류';
          console.error('Sync Polling Error:', err);
          alert(`동기화 상태 확인 중 오류가 발생했습니다.\n(네트워크 지연 또는 타임아웃일 수 있습니다.)\n\n상세: ${msg}`);
          setSyncStatusMsg('동기화 중단됨 (상태 조회 오류)');
          setIsCheckingAuth(false);
          setIsAutoSyncing(false);
          setIsUploading(false);
          setUploadProgress(0);
        }
      };

      await pollStatus();
      syncPollRef.current = setInterval(pollStatus, 2000);
    } catch (error) {
      console.error('RPA 동기화 실패:', error);
      const msg = error?.response?.data?.error || error?.message || '알 수 없는 오류';
      alert(`동기화 실패: ${msg}`);
      setIsCheckingAuth(false);
      setIsAutoSyncing(false);
      setIsUploading(false);
      setUploadProgress(0);
      setSyncStatusMsg(`동기화 실패: ${msg}`);
    }
  }, [activeCampaign?.id, configuredMessageMeId, onNavigateToVerify]);

  const handleMissingSync = useCallback(async () => {
    if (!activeCampaign?.id) {
      alert('캠페인을 먼저 선택해 주세요.');
      return;
    }
    if (isAutoSyncing) {
      return;
    }
    if (!window.confirm("누락된 이미지를 핀포인트로 다시 수집하시겠습니까? (연속된 번호는 자동으로 그룹화되어 다운로드됩니다.)")) {
      return;
    }
    try {
      setIsMissingSyncing(true);
      setIsAutoSyncing(true);
      setSyncStatusMsg('누락 데이터를 찾아 핀포인트 다운로드를 진행 중입니다...');
      const targetId = activeCampaign.id;
      const res = await axios.post('/api/v1/sync_missing_images', {
        campaign_id: targetId,
      });
      const data = res?.data || {};
      if (!data.success) {
        alert(`누락 이미지 재수집 실패: ${data.error || '알 수 없는 오류'}`);
        return;
      }
      alert(`복구가 완료되었습니다!\n- 시도 전 누락: ${Number(data.missing_before || 0)}건\n- 복구 성공: ${Number(data.recovered || 0)}건\n- 남은 누락: ${Number(data.missing_after || 0)}건`);
      setSyncStatusMsg('누락 데이터 복구 완료');
    } catch (error) {
      const msg = error?.response?.data?.error || error?.message || '알 수 없는 오류';
      alert(`누락 이미지 재수집 실패: ${msg}`);
      setSyncStatusMsg(`누락 이미지 재수집 실패: ${msg}`);
    } finally {
      setIsMissingSyncing(false);
      setIsAutoSyncing(false);
    }
  }, [activeCampaign?.id, isAutoSyncing]);

  // 업로드 중 이탈 방지
  useEffect(() => {
    const handler = (e) => {
      if (isUploading) { e.preventDefault(); e.returnValue = ''; }
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isUploading]);

  useEffect(() => () => {
    if (syncPollRef.current) {
      clearInterval(syncPollRef.current);
      syncPollRef.current = null;
    }
  }, []);

  // 마운트 시 이어하기 여부 확인
  useEffect(() => {
    const checkResume = async () => {
      try {
        if (typeof refreshSummary === 'function') await refreshSummary();
        const res = await axios.get('/api/v1/inspection/summary', {
          headers: { 'X-Request-Id': generateUUID() },
        });
        if (res.data?.success && res.data.data?.pending > 0) {
          setResumeData(res.data.data);
        }
      } catch {
        // 조용히 처리 — 서버 미연결 시에도 페이지는 정상 동작
      } finally {
        setIsCheckingResume(false);
      }
    };
    checkResume();
  }, [refreshSummary]);

  // ─── 파일 추가 핸들러 (누적 방식) ───────────────
  const addExcelFiles = useCallback((newFiles) => {
    const valid = newFiles.filter(f => /\.(xlsx|csv)$/i.test(f.name));
    const invalid = newFiles.length - valid.length;
    if (invalid > 0) showError(`${invalid}개 파일이 거부됨: 엑셀(.xlsx, .csv)만 허용됩니다.`);
    setExcelFiles(prev => {
      const existing = new Set(prev.map(f => f.name));
      return [...prev, ...valid.filter(f => !existing.has(f.name))];
    });
  }, []);

  const addImageFiles = useCallback((newFiles) => {
    const valid = newFiles.filter(f => /\.(jpg|jpeg|png|zip)$/i.test(f.name));
    const invalid = newFiles.length - valid.length;
    if (invalid > 0) showError(`${invalid}개 파일이 거부됨: 이미지(.jpg, .png) 또는 .zip만 허용됩니다.`);
    setImageFiles(prev => {
      const existing = new Set(prev.map(f => f.name));
      return [...prev, ...valid.filter(f => !existing.has(f.name))];
    });
  }, []);

  const removeExcel = (idx) => setExcelFiles(prev => prev.filter((_, i) => i !== idx));
  const removeImage = (idx) => setImageFiles(prev => prev.filter((_, i) => i !== idx));

  const showError = (msg) => {
    setErrorMsg(msg);
    setTimeout(() => setErrorMsg(''), 4000);
  };

  const showSuccess = (msg) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(''), 4000);
  };

  // 캠페인 데이터 초기화: 접수 내역·이미지 전부 삭제
  const handleResetCampaignData = async () => {
    if (!selectedCampaignId) {
      showError('캠페인을 먼저 선택해 주세요.');
      return;
    }
    const confirmed = window.confirm(
      '경고: 현재 선택된 캠페인의 모든 접수 내역과 업로드된 이미지가 완전히 삭제됩니다. 정말 초기화하시겠습니까?'
    );
    if (!confirmed) return;
    setIsResetting(true);
    setErrorMsg('');
    try {
      const res = await axios.post('/api/v1/reset_campaign_data', {
        campaign_id: selectedCampaignId,
      });
      if (res.data?.success !== false) {
        showSuccess('데이터가 초기화되었습니다.');
        if (typeof refreshSummary === 'function') refreshSummary();
        setResumeData(null);
      } else {
        showError(res.data?.error || '초기화에 실패했습니다.');
      }
    } catch (err) {
      showError(err.response?.data?.error || err.message || '초기화 요청에 실패했습니다.');
    } finally {
      setIsResetting(false);
    }
  };

  // ─── 파일명 형식 검증 ───────────────────────────
  useEffect(() => {
    if (imageFiles.length === 0) {
      setMatchResults({});
      setValidationSummary(null);
      return;
    }

    let validFmt = 0, invalidFmt = 0;
    const results = {};

    imageFiles.forEach(file => {
      if (/\.zip$/i.test(file.name)) {
        results[file.name] = null; // ZIP은 서버에서 풀기 때문에 null (미검사)
        return;
      }
      const parsed = parseImageFileName(file.name);
      // 전화번호 파트: 10~11자리 숫자, 인덱스 파트: 숫자
      const phoneOk = parsed?.phone && /^\d{10,11}$/.test(parsed.phone);
      const indexOk = parsed?.index && /^\d+$/.test(parsed.index);
      if (phoneOk && indexOk) {
        results[file.name] = true;
        validFmt++;
      } else {
        results[file.name] = false;
        invalidFmt++;
      }
    });

    setMatchResults(results);
    const total = imageFiles.filter(f => !/\.zip$/i.test(f.name)).length;
    setValidationSummary({ total, validFmt, invalidFmt });
  }, [imageFiles]);

  // ─── 업로드 실행 ────────────────────────────────
  const canUpload = excelFiles.length > 0 && imageFiles.length > 0 && !isUploading;

  const handleUpload = async () => {
    if (!canUpload) return;
    setLastCompletedAutoSync(false);
    setIsUploading(true);
    setUploadProgress(0);
    setUploadPhase(null);
    setErrorMsg('');

    const imageChunks = [];
    for (let i = 0; i < imageFiles.length; i += IMAGE_CHUNK_SIZE) {
      imageChunks.push(imageFiles.slice(i, i + IMAGE_CHUNK_SIZE));
    }

    const totalBytes = sumFileSizes(excelFiles) + sumFileSizes(imageFiles);
    let uploadedBefore = 0;

    const makeProgressConfig = () => ({
      onUploadProgress: (e) => {
        if (!totalBytes) return;
        const loaded = uploadedBefore + (e.loaded || 0);
        setUploadProgress(Math.min(99, Math.round((loaded / totalBytes) * 100)));
      },
    });

    try {
      let totalSavedImages = 0;
      const mergedInvalid = [];
      let firstPayload = null;

      for (let i = 0; i < imageChunks.length; i++) {
        setUploadPhase({ current: i + 1, total: imageChunks.length });

        let res;
        if (i === 0) {
          const formData = new FormData();
          formData.append('campaign_id', selectedCampaignId);
          excelFiles.forEach((f) => formData.append('excel_files', f));
          imageChunks[0].forEach((f) => formData.append('image_files', f));
          res = await axios.post('/api/v1/batch/upload', formData, {
            headers: {
              'Content-Type': 'multipart/form-data',
              'X-Request-Id': generateUUID(),
            },
            ...makeProgressConfig(),
          });
          uploadedBefore += sumFileSizes(excelFiles) + sumFileSizes(imageChunks[0]);
        } else {
          const formData = new FormData();
          formData.append('campaign_id', selectedCampaignId);
          imageChunks[i].forEach((f) => formData.append('image_files', f));
          res = await axios.post('/api/v1/batch/upload-images', formData, {
            headers: {
              'Content-Type': 'multipart/form-data',
              'X-Request-Id': generateUUID(),
            },
            ...makeProgressConfig(),
          });
          uploadedBefore += sumFileSizes(imageChunks[i]);
        }

        if (!res.data?.success) {
          const errMsg =
            res.data?.data?.message ||
            res.data?.error?.message ||
            '업로드에 실패했습니다. 다시 시도해주세요.';
          showError(typeof errMsg === 'string' ? errMsg : '업로드에 실패했습니다. 다시 시도해주세요.');
          setIsUploading(false);
          setUploadPhase(null);
          return;
        }

        const d = res.data.data;
        if (i === 0) firstPayload = d;
        totalSavedImages += d.saved_images ?? 0;
        if (Array.isArray(d.invalid_images)) mergedInvalid.push(...d.invalid_images);
      }

      setUploadProgress(100);
      setUploadDone(true);
      setUploadPhase(null);

      const processedData = {
        saved_excels: firstPayload?.saved_excels ?? 0,
        inserted_receipts: firstPayload?.inserted_receipts ?? 0,
        saved_images: totalSavedImages,
        invalid_images: mergedInvalid,
      };

      if (typeof startNewBatch === 'function') {
        await startNewBatch(processedData);
      }
      setTimeout(() => {
        if (typeof onNavigateToVerify === 'function') onNavigateToVerify();
      }, 1200);
    } catch (e) {
      const status = e.response?.status;
      const msg = e.response?.data?.error?.message || e.message;
      if (status === 400) showError(`요청 오류: ${msg}`);
      else if (status === 413) showError('파일 용량이 너무 큽니다. ZIP으로 압축 후 재시도해주세요.');
      else showError(`서버 오류: ${msg || '알 수 없는 오류'}`);
      setIsUploading(false);
      setUploadPhase(null);
    }
  };

  // ─── 전체 초기화 ────────────────────────────────
  const handleReset = () => {
    setExcelFiles([]);
    setImageFiles([]);
    setMatchResults({});
    setValidationSummary(null);
    setErrorMsg('');
    setUploadProgress(0);
    setUploadDone(false);
    setIsUploading(false);
    setUploadPhase(null);
  };

  return (
    <div className="h-full flex flex-col bg-gray-50 overflow-y-auto">
      <div className="flex-1 max-w-6xl w-full mx-auto px-6 py-6 flex flex-col gap-5">

        {/* ── 이어하기 배너 ─────────────────────────── */}
        {!isCheckingResume && resumeData && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl px-5 py-4 flex items-center gap-4 shadow-sm">
            <div className="w-10 h-10 rounded-full bg-amber-100 flex items-center justify-center shrink-0">
              <ZapIcon size={20} className="text-amber-600" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-bold text-amber-900 text-sm">이전에 작업하던 데이터를 마저 검수하시겠습니까?</p>
              <p className="text-xs text-amber-700 mt-0.5">
                전체 <b>{resumeData.total}</b>건 &nbsp;·&nbsp;
                대기 <b className="text-amber-800">{resumeData.pending}</b>건 &nbsp;·&nbsp;
                완료 <b>{resumeData.completed}</b>건
              </p>
              <p className="text-[11px] text-amber-700/90 mt-1">
                누락된 데이터가 있다면 '누락 이미지 재수집' 버튼을 사용해 보세요.
              </p>
            </div>
            <div className="flex gap-2 shrink-0">
              <button
                onClick={() => setResumeData(null)}
                className="px-3 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-100 rounded-lg transition-colors"
              >
                무시
              </button>
              <button
                onClick={() => typeof onNavigateToVerify === 'function' && onNavigateToVerify()}
                className="flex items-center gap-1.5 px-4 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-lg transition-colors shadow-sm"
              >
                검수 작업장 열기 <ChevronRight size={14} />
              </button>
              <span className="self-center text-[11px] font-semibold text-amber-800 whitespace-nowrap">
                (대기: {Number(resumeData.pending || 0)}건, 누락: {Number(resumeData.missing || 0)}건)
              </span>
            </div>
          </div>
        )}

        {/* ── 메시지미 MO게시판 (채널MO게시판 외부연동 캠페인 전용) — 2단계 좌우 ── */}
        {isChannelMoBoard && (
          <div className="rounded-xl border border-slate-200/90 bg-slate-100 px-4 py-4 shadow-sm sm:px-5 sm:py-5">
            <h2 className="mb-4 text-center text-xs font-bold uppercase tracking-wider text-slate-500">
              [메시지미 MO게시판 데이터 연동]
            </h2>

            <div className="flex flex-col gap-4 sm:flex-row sm:items-stretch sm:gap-0">
              {/* Step 1 — 좌측 */}
              <div className="min-w-0 flex-1 border-b border-slate-200 pb-4 sm:border-b-0 sm:border-r sm:pb-0 sm:pr-6">
                <h3 className="text-sm font-black text-amber-700">
                  Step 1. 메시지미 사이트 로그인
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-gray-600">
                  아래 버튼을 클릭하여 새 창에서 접속 후, 해당 캠페인 계정으로 로그인을 먼저 진행해 주세요.
                </p>
                <button
                  type="button"
                  onClick={handleMessageMeOpenNewWindow}
                  className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-bold text-white shadow-sm transition-all hover:bg-blue-700 active:scale-[0.98]"
                >
                  <ExternalLink size={18} className="shrink-0" />
                  외부연동 접속 (새창)
                </button>
              </div>

              {/* Step 2 — 우측 */}
              <div className="min-w-0 flex-1 sm:pl-6">
                <h3 className="text-sm font-black text-amber-700">
                  Step 2. 데이터 자동 가져오기
                </h3>
                {!configuredMessageMeId && (
                  <p className="mt-1 text-[11px] font-semibold text-red-600">
                    * 계정 ID가 등록되지 않아 동기화를 시작할 수 없습니다.
                  </p>
                )}
                <p className="mt-2 text-xs leading-relaxed text-gray-600">
                  로그인이 완료되었다면, 아래 버튼을 눌러 데이터를 동기화합니다.
                </p>
                {syncStatusMsg && (
                  <p className="mt-2 text-[11px] font-medium text-slate-500">
                    {syncStatusMsg}
                  </p>
                )}
                <button
                  type="button"
                  onClick={handleAutoSyncStart}
                  disabled={isCheckingAuth || isAutoSyncing || isMissingSyncing || !configuredMessageMeId}
                  className={`mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold text-white shadow-sm transition-all ${
                    !isCheckingAuth && !isAutoSyncing && !isMissingSyncing && !!configuredMessageMeId
                      ? 'bg-blue-600 hover:bg-blue-700 active:scale-[0.98]'
                      : 'cursor-not-allowed bg-blue-600 opacity-50'
                  }`}
                >
                  {isCheckingAuth ? '확인 중...' : '데이터 자동 가져오기'}
                </button>
                <button
                  type="button"
                  onClick={handleMissingSync}
                  disabled={isAutoSyncing || !configuredMessageMeId}
                  className={`mt-2 flex h-10 w-full items-center justify-center gap-2 rounded-xl border px-4 text-xs font-bold transition-all ${
                    !isAutoSyncing && !!configuredMessageMeId
                      ? 'border border-gray-300 text-gray-700 hover:bg-gray-50'
                      : 'cursor-not-allowed border-gray-200 text-gray-400'
                  }`}
                >
                  <RefreshCw size={14} className={isMissingSyncing ? 'animate-spin' : ''} />
                  누락 이미지 재수집
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── 페이지 헤더 ──────────────────────────── */}
        <div className="flex items-center justify-between shrink-0">
          <div>
            <h1 className="text-xl font-black text-gray-900 flex items-center gap-2">
              <Upload size={22} className="text-blue-600" />
              새 배치 작업 시작
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">
              엑셀 리스트와 영수증 이미지를 업로드하면 자동으로 검수 화면으로 이동합니다.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetCampaignData}
              disabled={isResetting || !selectedCampaignId}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors border border-red-300 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isResetting ? <Loader2 size={13} className="animate-spin" /> : <RotateCcw size={13} />}
              캠페인 데이터 초기화
            </button>
            {(excelFiles.length > 0 || imageFiles.length > 0) && !isUploading && (
              <button
                onClick={handleReset}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors border border-gray-200"
              >
                <RotateCcw size={13} /> 전체 초기화
              </button>
            )}
          </div>
        </div>

        {/* ── 드롭존 2단 레이아웃 ──────────────────── */}
        <div className="grid grid-cols-2 gap-4 flex-1 min-h-0">
          {/* 엑셀 패널 */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 flex flex-col">
            <DropZone
              type="excel"
              files={excelFiles}
              onFilesAdded={addExcelFiles}
              onRemove={removeExcel}
              matchResults={{}}
            />
            {excelFiles.length > 0 && (
              <div className="mt-3 pt-3 border-t border-gray-100 flex items-center gap-2">
                <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />
                <span className="text-xs text-emerald-700 font-medium">
                  {excelFiles.length}개 엑셀 파일 준비됨
                </span>
                <span className="ml-auto text-xs text-gray-400">
                  총 {formatSize(excelFiles.reduce((s, f) => s + f.size, 0))}
                </span>
              </div>
            )}
          </div>

          {/* 이미지 패널 */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 flex flex-col">
            <DropZone
              type="image"
              files={imageFiles}
              onFilesAdded={addImageFiles}
              onRemove={removeImage}
              matchResults={matchResults}
            />
            {imageFiles.length > 0 && (
              <div className="mt-3 pt-3 border-t border-gray-100 flex items-center gap-2">
                {validationSummary?.invalidFmt > 0
                  ? <AlertTriangle size={14} className="text-amber-500 shrink-0" />
                  : <CheckCircle2 size={14} className="text-emerald-500 shrink-0" />
                }
                <span className={`text-xs font-medium ${validationSummary?.invalidFmt > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
                  {validationSummary?.invalidFmt > 0
                    ? `형식 불일치 ${validationSummary.invalidFmt}건 경고`
                    : `${imageFiles.length}개 파일 준비됨`
                  }
                </span>
                <span className="ml-auto text-xs text-gray-400">
                  총 {formatSize(imageFiles.reduce((s, f) => s + f.size, 0))}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* ── 검증 요약 패널 ────────────────────────── */}
        {validationSummary && (
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 shrink-0">
            <div className="flex items-center gap-2 mb-3">
              <ListChecks size={16} className="text-gray-600" />
              <h3 className="text-sm font-bold text-gray-800">파일명 형식 검증 결과</h3>
              <span className="text-xs text-gray-400 ml-1">— 규칙: <code className="bg-gray-100 px-1 rounded font-mono text-[11px]">[no]_[phone]_[index].jpg</code></span>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="flex items-center gap-3 bg-gray-50 rounded-xl px-4 py-3 border border-gray-100">
                <div className="w-8 h-8 bg-gray-200 rounded-lg flex items-center justify-center shrink-0">
                  <Package size={16} className="text-gray-500" />
                </div>
                <div>
                  <div className="text-xl font-black text-gray-800">{validationSummary.total}</div>
                  <div className="text-xs text-gray-500">이미지 합계</div>
                </div>
              </div>
              <div className="flex items-center gap-3 bg-emerald-50 rounded-xl px-4 py-3 border border-emerald-100">
                <div className="w-8 h-8 bg-emerald-100 rounded-lg flex items-center justify-center shrink-0">
                  <CheckCircle2 size={16} className="text-emerald-600" />
                </div>
                <div>
                  <div className="text-xl font-black text-emerald-700">{validationSummary.validFmt}</div>
                  <div className="text-xs text-emerald-600">형식 정상</div>
                </div>
              </div>
              <div className={`flex items-center gap-3 rounded-xl px-4 py-3 border ${validationSummary.invalidFmt > 0 ? 'bg-amber-50 border-amber-100' : 'bg-gray-50 border-gray-100'}`}>
                <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${validationSummary.invalidFmt > 0 ? 'bg-amber-100' : 'bg-gray-100'}`}>
                  <FileWarning size={16} className={validationSummary.invalidFmt > 0 ? 'text-amber-600' : 'text-gray-400'} />
                </div>
                <div>
                  <div className={`text-xl font-black ${validationSummary.invalidFmt > 0 ? 'text-amber-700' : 'text-gray-400'}`}>
                    {validationSummary.invalidFmt}
                  </div>
                  <div className={`text-xs ${validationSummary.invalidFmt > 0 ? 'text-amber-600' : 'text-gray-400'}`}>형식 불일치</div>
                </div>
              </div>
            </div>
            {validationSummary.invalidFmt > 0 && (
              <div className="mt-3 flex items-start gap-2 bg-amber-50 border border-amber-100 rounded-lg px-4 py-3 text-xs text-amber-800">
                <Info size={13} className="shrink-0 mt-0.5 text-amber-500" />
                <span>
                  형식 불일치 파일은 업로드 후 서버 단계에서 매칭에 실패할 수 있습니다.
                  파일명을 <b>[순번]_[전화번호11자리]_[인덱스].jpg</b> 형식으로 변경해주세요.
                  파일 목록에서 <AlertTriangle size={10} className="inline mx-0.5 text-amber-500" /> 아이콘이 표시된 항목을 확인하세요.
                </span>
              </div>
            )}
          </div>
        )}

        {/* ── 에러 메시지 ──────────────────────────── */}
        {errorMsg && (
          <div className="flex items-center gap-2.5 bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 rounded-xl shrink-0">
            <AlertCircle size={16} className="shrink-0 text-red-500" />
            {errorMsg}
          </div>
        )}
        {successMsg && (
          <div className="flex items-center gap-2.5 bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm px-4 py-3 rounded-xl shrink-0">
            <CheckCircle2 size={16} className="shrink-0 text-emerald-500" />
            {successMsg}
          </div>
        )}

        {/* ── 업로드 버튼 + 진행바 ─────────────────── */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 shrink-0">
          {isUploading && (
            <div className="mb-4">
              {isAutoSyncing ? (
                <div className="flex items-center gap-2 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700">
                  <Loader2 size={14} className="animate-spin" />
                  <span className="animate-pulse">
                    백그라운드 동기화 중... (명세서: {autoSyncMeta.totalCsv}건, 이미지: {autoSyncMeta.totalOk}건)
                  </span>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-gray-600 mb-1.5">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <Loader2 size={13} className="animate-spin text-blue-600 shrink-0" />
                      {uploadDone ? (
                        '처리 완료! 검수 화면으로 이동 중...'
                      ) : (
                        <>
                          업로드 중...
                          {uploadPhase && uploadPhase.total > 1 && (
                            <span className="font-mono font-semibold text-indigo-600">
                              (묶음 {uploadPhase.current}/{uploadPhase.total})
                            </span>
                          )}
                        </>
                      )}
                    </span>
                    <span className="font-mono tabular-nums">{uploadProgress}%</span>
                  </div>
                  <div className="w-full bg-gray-100 rounded-full h-2.5 overflow-hidden">
                    <div
                      className="h-2.5 rounded-full transition-all duration-300 ease-out"
                      style={{
                        width: `${uploadProgress}%`,
                        background: uploadDone
                          ? 'linear-gradient(90deg, #10b981, #059669)'
                          : 'linear-gradient(90deg, #3b82f6, #6366f1)',
                      }}
                    />
                  </div>
                </>
              )}
            </div>
          )}

          {/* 버튼 영역 */}
          {uploadDone ? (
            <div className="flex items-center justify-center gap-2 py-3 text-emerald-700 font-bold">
              <CheckCircle2 size={22} className="text-emerald-500" />
              {lastCompletedAutoSync ? '자동 동기화 완료! 검수 화면으로 이동 중...' : '업로드 완료! 검수 화면으로 이동 중...'}
            </div>
          ) : (
            isAutoSyncing ? (
              <div className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-blue-700">
                  <Loader2 size={16} className="animate-spin" />
                  서버 자동화 로봇 실행 중...
                </div>
                <p className="mt-1 text-xs leading-relaxed text-blue-600">
                  브라우저 다운로드 없이 서버에서 데이터 수집/적재를 진행하고 있습니다. 잠시만 기다려 주세요.
                </p>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                {/* 준비 상태 인디케이터 */}
                <div className="flex-1 flex items-center gap-4 text-xs">
                  <span className={`flex items-center gap-1.5 font-medium ${excelFiles.length > 0 ? 'text-emerald-600' : 'text-gray-400'}`}>
                    {excelFiles.length > 0
                      ? <CheckCircle2 size={13} />
                      : <div className="w-3 h-3 rounded-full border border-gray-300" />
                    }
                    엑셀 {excelFiles.length > 0 ? `${excelFiles.length}개` : '미선택'}
                  </span>
                  <span className={`flex items-center gap-1.5 font-medium ${imageFiles.length > 0 ? 'text-emerald-600' : 'text-gray-400'}`}>
                    {imageFiles.length > 0
                      ? <CheckCircle2 size={13} />
                      : <div className="w-3 h-3 rounded-full border border-gray-300" />
                    }
                    이미지 {imageFiles.length > 0 ? `${imageFiles.length}개` : '미선택'}
                  </span>
                </div>

                {/* 업로드 버튼 */}
                <button
                  onClick={handleUpload}
                  disabled={!canUpload}
                  className={`flex items-center gap-2.5 px-7 py-3 rounded-xl font-bold text-sm
                    transition-all duration-200 shadow-lg
                    ${canUpload
                      ? 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-600/30 active:scale-[0.98]'
                      : 'bg-gray-200 text-gray-400 cursor-not-allowed shadow-none'
                    }`}
                >
                  {isUploading
                    ? <><Loader2 size={16} className="animate-spin" /> 업로드 중...</>
                    : <><Play size={16} fill="currentColor" /> 업로드 시작 <ArrowRight size={16} /></>
                  }
                </button>
              </div>
            )
          )}

          {/* 도움말 */}
          {!isUploading && !uploadDone && !isAutoSyncing && (
            <p className="text-[11px] text-gray-400 mt-3 leading-relaxed">
              * 엑셀과 이미지 파일 <b>모두 선택</b> 시 업로드 버튼이 활성화됩니다. &nbsp;
              업로드 완료 후 자동으로 검수 화면으로 이동합니다.
            </p>
          )}
        </div>

      </div>
    </div>
  );
}
