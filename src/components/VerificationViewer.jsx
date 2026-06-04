import React, { useState, useRef, useEffect, useLayoutEffect, useCallback, useMemo, memo } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import { 
  ChevronLeft, ChevronRight, ZoomIn, ZoomOut, 
  RotateCcw, RotateCw, RefreshCw, Image as ImageIcon, User, MapPin, MessageSquare, Loader2,
  Maximize2, X, AlertTriangle, Save, Square,
} from 'lucide-react';

import { getUploadsImageUrl } from '../utils/imageUtils';

/** useMemo 등에서 매 렌더마다 새 [] 참조가 생기지 않도록 고정 참조 */
const EMPTY_ARRAY = [];

function pickBBoxNumber(...candidates) {
  for (const v of candidates) {
    if (v == null || v === '') continue;
    const n = typeof v === 'number' ? v : Number(v);
    if (Number.isFinite(n)) return n;
  }
  return 0;
}

/** 백엔드/엔진별 bbox 키 (x,y,w,h / left,top,width,height 등) 방어 */
function normalizeLineBBox(line) {
  if (!line || typeof line !== 'object') return { x: 0, y: 0, w: 0, h: 0 };
  const box = line.bbox && typeof line.bbox === 'object' ? line.bbox : {};
  return {
    x: pickBBoxNumber(box.x, box.left, box.X),
    y: pickBBoxNumber(box.y, box.top, box.Y),
    w: pickBBoxNumber(box.w, box.width, box.W),
    h: pickBBoxNumber(box.h, box.height, box.H),
  };
}

/**
 * [중앙 섹션] 영수증 이미지 보기 및 확대/축소 제어 (Props만 사용, 컨텍스트 미사용)
 * verify-page.mdc: 페이지네이션 인디케이터(1/5), 이미지 URL은 getUploadsImageUrl로 렌더 시점 계산
 */
function VerificationViewer({ 
  currentData, 
  imgIndex, 
  setImgIndex, 
  currentOcrData,
  zoom, 
  setZoom,
  fullScreenOpen = false,
  onFullScreenOpenChange,
  modalZoom = 1,
  setModalZoom,
  imageContainerRef,
  /** 접수 건 단위 OCR 방향 의심 (API orientation_warning) */
  orientationWarning = false,
  /** 회전 영구 저장 후 목록/OCR 재조회 */
  onRefresh,
  /** 상위에서 관리 — OCR 초록 박스 표시 */
  showOcrBox = true,
  onToggleShowOcrBox,
}) {
  /** currentOcrData당 JSON.parse 1회 — lines·orientation_warning 공통 파생 */
  const parsedOcr = useMemo(() => {
    if (currentOcrData == null || currentOcrData === '') {
      return { lines: EMPTY_ARRAY, orientationWarningFromOcr: false };
    }
    let parsed;
    if (typeof currentOcrData === 'string') {
      try {
        parsed = JSON.parse(currentOcrData);
      } catch {
        return { lines: EMPTY_ARRAY, orientationWarningFromOcr: false };
      }
    } else if (typeof currentOcrData === 'object') {
      parsed = currentOcrData;
    } else {
      return { lines: EMPTY_ARRAY, orientationWarningFromOcr: false };
    }
    const lines = parsed?.lines;
    const lineArr = !Array.isArray(lines) ? EMPTY_ARRAY : lines.length ? lines : EMPTY_ARRAY;
    return {
      lines: lineArr,
      orientationWarningFromOcr: !!parsed?.orientation_warning,
    };
  }, [currentOcrData]);

  const ocrLines = parsedOcr.lines;
  const orientationWarningActive = orientationWarning || parsedOcr.orientationWarningFromOcr;

  const [rotation, setRotation] = useState(0);
  /** 브라우저 캐시 무효화용 쿼리 (?t=) */
  const [imageCacheBust, setImageCacheBust] = useState(0);
  const [persistRotating, setPersistRotating] = useState(false);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [imgMeasure, setImgMeasure] = useState(null);
  const [isImageLoading, setIsImageLoading] = useState(false);
  const [fsPan, setFsPan] = useState({ x: 0, y: 0 });
  const [fsDragging, setFsDragging] = useState(false);
  const fsPanRef = useRef({ x: 0, y: 0 });
  const fsDragStartRef = useRef({ x: 0, y: 0 });
  const imgRef = useRef(null);
  const containerRef = useRef(null);
  const viewportRef = useRef(null);
  /** 접수(NO) 전환 시에만 pan·zoom 초기화 */
  const prevReceiptIdRef = useRef(currentData?.id);

  useEffect(() => {
    fsPanRef.current = fsPan;
  }, [fsPan]);

  // 이미지 로드/리사이즈 시 크기 측정 (bbox: object-contain 레터박스 반영)
  const measureImg = useCallback(() => {
    const img = imgRef.current;
    if (!img) return;
    const viewport = viewportRef.current;
    if (!viewport) return;
    const nw = img.naturalWidth;
    const nh = img.naturalHeight;
    if (!nw || !nh) return;
    // 중요: bbox 기준 크기는 zoom/pan transform 영향이 없는 고정 뷰포트에서 측정해야 한다.
    // img.getBoundingClientRect()를 쓰면 확대 상태(zoom)가 이미 반영되어 이중 스케일 오차가 난다.
    const viewportRect = viewport.getBoundingClientRect();
    const cw = viewportRect.width;
    const ch = viewportRect.height;
    if (cw <= 0 || ch <= 0) return;
    const scale = Math.min(cw / nw, ch / nh);
    const drawnW = nw * scale;
    const drawnH = nh * scale;
    const offsetX = (cw - drawnW) / 2;
    const offsetY = (ch - drawnH) / 2;
    const next = {
      naturalWidth: nw,
      naturalHeight: nh,
      layoutWidth: cw,
      layoutHeight: ch,
      scale,
      offsetX,
      offsetY,
    };
    setImgMeasure((prev) => {
      if (!prev) return next;
      if (prev.layoutWidth !== cw) return next;
      if (prev.layoutHeight !== ch) return next;
      if (prev.scale !== scale) return next;
      if (prev.offsetX !== offsetX) return next;
      if (prev.offsetY !== offsetY) return next;
      if (prev.naturalWidth !== nw) return next;
      if (prev.naturalHeight !== nh) return next;
      return prev;
    });
  }, []);

  const handleImageLoad = useCallback(() => {
    setIsImageLoading(false);
    measureImg();
    // 로딩 해제 직후 레이아웃이 한 프레임 늦게 잡히는 경우 1회 보정 (별도 isImageLoading effect 제거)
    requestAnimationFrame(() => measureImg());
  }, [measureImg]);

  const handleImageError = useCallback(() => {
    setIsImageLoading(false);
  }, []);

  const rotationNormalized = ((rotation % 360) + 360) % 360;

  const canRenderBbox = useMemo(
    () =>
      showOcrBox &&
      ocrLines.length > 0 &&
      imgMeasure != null &&
      rotationNormalized === 0 &&
      !isImageLoading,
    [showOcrBox, ocrLines.length, imgMeasure, rotationNormalized, isImageLoading],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = new ResizeObserver(() => measureImg());
    ro.observe(container);
    return () => ro.disconnect();
  }, [currentData?.id, imgIndex, measureImg]);

  // 접수/슬롯 전환: 슬롯별 초기화 + (접수 id 변경 시) pan·zoom·회전·측정·로딩을 한 layout 패스에서 배치
  useLayoutEffect(() => {
    const id = currentData?.id;
    const idChanged = prevReceiptIdRef.current !== id;
    prevReceiptIdRef.current = id;

    if (idChanged) {
      setPan({ x: 0, y: 0 });
      if (typeof setZoom === 'function') setZoom(1);
    }

    setImgMeasure(null);
    setRotation(0);
    // 접수·슬롯 전환 시마다 새 쿼리(?t=)를 붙여야 한다. 0으로 두면 URL이 /uploads/... 만이 되어
    // 브라우저가 회전 저장 이전에 캐시해 둔 원본 바이트를 그대로 쓰는 경우가 있다(디스크는 이미 회전됨).
    setImageCacheBust(Date.now());
    const files = currentData?.imageFiles ?? [];
    if (!files.length) {
      setIsImageLoading(false);
      return;
    }
    setIsImageLoading(true);
    const img = imgRef.current;
    if (img?.complete && img.naturalWidth) {
      setIsImageLoading(false);
      measureImg();
      requestAnimationFrame(() => measureImg());
    }
  }, [currentData?.id, imgIndex, measureImg, setZoom]);

  useEffect(() => {
    if (fullScreenOpen) {
      setFsPan({ x: 0, y: 0 });
      setFsDragging(false);
    }
  }, [fullScreenOpen]);

  useEffect(() => {
    if (!fullScreenOpen) return;
    const z = typeof modalZoom === 'number' ? modalZoom : 1;
    if (z <= 1) setFsPan({ x: 0, y: 0 });
  }, [modalZoom, fullScreenOpen]);

  const handleFsWheel = useCallback((e) => {
    e.preventDefault();
    e.stopPropagation();
    if (typeof setModalZoom !== 'function') return;
    const delta = e.deltaY < 0 ? 0.15 : -0.15;
    setModalZoom((z) => Math.min(5, Math.max(1, (typeof z === 'number' ? z : 1) + delta)));
  }, [setModalZoom]);

  /** 전체화면: 확대 시에만 패닝. ref + window 포인터로 커서가 영역 밖으로 나가도 추적 유지 */
  const handleFsPointerDown = useCallback(
    (e) => {
      if (e.button !== 0) return;
      const z = typeof modalZoom === 'number' ? modalZoom : 1;
      if (z <= 1) return;
      e.preventDefault();
      const p = fsPanRef.current;
      fsDragStartRef.current = { x: e.clientX - p.x, y: e.clientY - p.y };
      setFsDragging(true);
    },
    [modalZoom],
  );

  useEffect(() => {
    if (!fsDragging) return;
    const onMove = (e) => {
      const s = fsDragStartRef.current;
      setFsPan({ x: e.clientX - s.x, y: e.clientY - s.y });
    };
    const onUp = () => setFsDragging(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [fsDragging]);

  // 마우스 휠을 이용한 줌 제어 (passive: false 리스너에서만 preventDefault 허용)
  const handleWheel = useCallback((e) => {
    if (!currentData?.imageFiles?.length) return;
    e.preventDefault();
    e.stopPropagation();
    const scaleBy = 1.1;
    const newZoom = e.deltaY < 0 ? Math.min(zoom * scaleBy, 5) : Math.max(zoom / scaleBy, 1);
    setZoom(newZoom);
    if (newZoom === 1) setPan({ x: 0, y: 0 });
  }, [currentData?.imageFiles?.length, zoom, setZoom]);

  // React onWheel은 브라우저/환경에 따라 passive 제약이 걸릴 수 있어
  // 컨테이너에 native wheel 리스너(passive: false)를 직접 바인딩한다.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const wheelOptions = { passive: false };
    el.addEventListener('wheel', handleWheel, wheelOptions);
    return () => {
      el.removeEventListener('wheel', handleWheel, wheelOptions);
    };
  }, [handleWheel]);

  // 드래그 시작
  const handleMouseDown = (e) => {
    if (zoom > 1) {
      setIsDragging(true);
      setDragStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
    }
  };

  // 드래그 중
  const handleMouseMove = (e) => {
    if (isDragging && zoom > 1) {
      setPan({ x: e.clientX - dragStart.x, y: e.clientY - dragStart.y });
    }
  };

  // 드래그 종료
  const handleMouseUp = () => setIsDragging(false);

  // 이미지 이동 버튼
  const goPrev = () => setImgIndex(prev => Math.max(0, prev - 1));
  const goNext = () => setImgIndex(prev => Math.min(currentData.imageFiles.length - 1, prev + 1));

  const mainImageSrc = useMemo(() => {
    const base = getUploadsImageUrl(currentData?.imageFiles?.[imgIndex]);
    if (!base) return '';
    return imageCacheBust ? `${base}?t=${imageCacheBust}` : base;
  }, [currentData?.imageFiles, imgIndex, imageCacheBust]);

  const persistRotationToServer = useCallback(async () => {
    const deg = rotation % 360;
    if (!deg || !currentData?.id) return;
    const filename = currentData.imageFiles?.[imgIndex];
    if (!filename) return;
    setPersistRotating(true);
    try {
      const res = await axios.post('/api/v1/images/rotate', {
        filename,
        angle: deg,
        receipt_id: currentData.id,
        slot_index: imgIndex,
      });
      if (!res.data?.success) {
        throw new Error(res.data?.error || '회전 저장 실패');
      }
      setImageCacheBust(Date.now());
      setRotation(0);
      setZoom(1);
      setPan({ x: 0, y: 0 });
      if (typeof onRefresh === 'function') {
        await onRefresh();
      }
    } catch (e) {
      const msg =
        e.response?.data?.error ||
        e.response?.data?.detail ||
        e.message ||
        '회전 저장 중 오류가 발생했습니다.';
      alert(typeof msg === 'string' ? msg : JSON.stringify(msg));
    } finally {
      setPersistRotating(false);
    }
  }, [rotation, currentData, imgIndex, onRefresh, setZoom]);

  return (
    <div className="relative box-border flex h-full min-h-0 w-full min-w-0 max-w-full flex-1 flex-col overflow-hidden overscroll-none border-r border-gray-800 bg-gray-950 select-none">
      {currentData ? (
        <>
          {/* 1. 상단 정보 바 (검정 반투명 오버레이) */}
          <div className="bg-black/80 text-white p-4 border-b border-white/5 shrink-0 shadow-2xl z-20 backdrop-blur-md">
            {orientationWarningActive && (
              <div
                className="mb-3 flex items-center gap-2 rounded-lg border border-red-500/60 bg-red-950/80 px-3 py-2 text-sm font-black text-red-200"
                role="status"
              >
                <AlertTriangle size={18} className="shrink-0 text-red-400" aria-hidden />
                방향 확인 필요
              </div>
            )}
            <div className="flex justify-between items-start mb-2">
              <div>
                <div className="text-lg font-black text-yellow-400 flex items-center gap-2 tracking-tighter">
                  <User size={18} className="text-yellow-500"/> 
                  {currentData.name || '미상'} 
                  <span className="text-gray-400 text-sm font-medium">({currentData.phone})</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-gray-400 mt-1 font-medium">
                  <MapPin size={12}/> {currentData.address || '주소 정보 없음'}
                </div>
              </div>
              <div className="text-right flex flex-col items-end gap-1">
                <div className="text-[10px] font-mono text-gray-500 uppercase tracking-widest">Receipt ID: {currentData.id}</div>
                {currentData.imageFiles?.length > 0 && (
                  <span className="bg-blue-600 text-white px-3 py-1.5 rounded-lg text-sm font-black tabular-nums shadow-lg" title="현재 이미지 / 전체">
                    {imgIndex + 1} / {currentData.imageFiles.length}
                  </span>
                )}
              </div>
            </div>
            
            {/* 문자 내용 요약 */}
            <div className="mt-2 pt-2 border-t border-white/5 flex items-start gap-2 text-gray-400 bg-white/5 p-2 rounded">
              <MessageSquare size={14} className="mt-0.5 shrink-0 text-blue-500"/>
              <div className="text-[11px] leading-relaxed max-h-12 overflow-y-auto w-full font-medium">
                {currentData.msg || "접수된 문자 내용이 없습니다."}
              </div>
            </div>
          </div>

          {/* 2. 이미지 캔버스 — absolute inset-0 로 뷰포트 높이를 확정해 max-h-% 가 이미지에 적용되게 함 (긴 세로 영수증 전체 표시) */}
          <div 
            ref={containerRef}
            className="relative min-h-0 w-full min-w-0 flex-1 overflow-hidden overscroll-none bg-black"
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
          >
            {currentData.imageFiles?.length > 0 ? (
              <>
              {/* 뷰 영역을 픽셀 단위로 고정 — 자식의 max-h-full 이 컨테이너 높이를 참조 */}
              <div
                ref={viewportRef}
                className="absolute inset-0 z-0 flex min-h-0 min-w-0 items-stretch justify-center p-2 box-border"
              >
                <div
                  className="relative flex h-full max-h-full w-full max-w-full min-h-0 min-w-0 justify-center overflow-hidden"
                  style={{
                    transform: `scale(${zoom}) translate(${pan.x / zoom}px, ${pan.y / zoom}px)`,
                    transformOrigin: 'center center',
                    transition: isDragging ? 'none' : 'transform 0.2s ease-out',
                    cursor: zoom > 1 ? (isDragging ? 'grabbing' : 'grab') : 'default',
                  }}
                >
                {isImageLoading && currentData.imageFiles?.length > 0 && (
                  <div
                    className="absolute inset-0 z-[25] flex flex-col items-center justify-center gap-2 bg-black/50 backdrop-blur-[1px] min-w-[120px] min-h-[120px] pointer-events-none"
                    aria-busy="true"
                    aria-label="이미지 로딩 중"
                  >
                    <Loader2 className="w-10 h-10 text-blue-400 animate-spin shrink-0" />
                    <span className="text-[10px] font-bold text-white/80">이미지 불러오는 중…</span>
                  </div>
                )}
                {/* 회전: 래퍼에만 적용. overflow-visible 으로 bbox가 레터박스 근처에서 잘리지 않도록 함 */}
                <div
                  className="relative flex h-full max-h-full w-full max-w-full min-h-0 min-w-0 shrink items-center justify-center overflow-visible"
                  style={{
                    transform: `rotate(${rotation}deg)`,
                    transformOrigin: 'center center',
                    transition: 'transform 0.2s ease-out',
                  }}
                >
                <div className="relative h-full w-full min-h-0 min-w-0 shrink overflow-visible">
                  <img 
                    key={`receipt-img-${currentData?.id}-${imgIndex}-${imageCacheBust}`}
                    ref={imgRef}
                    src={mainImageSrc} 
                    alt="Receipt Original" 
                    className={`absolute left-1/2 top-1/2 z-0 max-h-full max-w-full -translate-x-1/2 -translate-y-1/2 object-contain object-center shadow-2xl transition-opacity duration-150 select-none ${isImageLoading ? 'opacity-0' : 'opacity-100'}`}
                    style={{ width: 'auto', height: 'auto', maxHeight: '100%', maxWidth: '100%' }}
                    draggable={false}
                    onLoad={handleImageLoad}
                    onError={handleImageError}
                  />
                  {canRenderBbox && imgMeasure && (
                    <div
                      className="absolute left-1/2 top-1/2 z-[35] pointer-events-none -translate-x-1/2 -translate-y-1/2 overflow-visible"
                      style={{ width: imgMeasure.layoutWidth, height: imgMeasure.layoutHeight }}
                      data-testid="ocr-bbox-layer"
                      aria-hidden
                    >
                      {ocrLines.map((line, i) => {
                        const s = imgMeasure.scale;
                        const ox = imgMeasure.offsetX;
                        const oy = imgMeasure.offsetY;
                        const b = normalizeLineBBox(line);
                        const raw = line.text;
                        const tip =
                          typeof raw === 'string'
                            ? raw
                            : raw != null && raw !== ''
                              ? String(raw)
                              : '';
                        return (
                          <div
                            key={i}
                            title={tip}
                            className="absolute box-border border-[0.5px] border-solid border-green-500/80 bg-green-500/10 pointer-events-auto cursor-default transition-colors hover:bg-green-400/20 hover:border-green-400"
                            style={{
                              left: ox + b.x * s,
                              top: oy + b.y * s,
                              width: Math.max(1, b.w * s),
                              height: Math.max(1, b.h * s),
                              zIndex: 1,
                            }}
                            onMouseDown={(e) => e.stopPropagation()}
                          />
                        );
                      })}
                    </div>
                  )}
                </div>
                </div>
                </div>
              </div>
              </>
            ) : (
              <div className="text-gray-700 flex flex-col items-center gap-4">
                <ImageIcon size={80} className="opacity-10"/>
                <span className="font-bold tracking-widest text-sm opacity-20 uppercase">No Image Found</span>
              </div>
            )}

            {currentData.imageFiles?.length > 0 && rotation % 360 !== 0 && (
              <div className="absolute bottom-4 left-1/2 z-[45] flex -translate-x-1/2 flex-col items-center gap-2 px-2">
                <button
                  type="button"
                  disabled={persistRotating}
                  onClick={() => persistRotationToServer()}
                  className="flex items-center gap-2 rounded-xl border-2 border-amber-400 bg-amber-500 px-5 py-3 text-sm font-black text-amber-950 shadow-lg shadow-amber-900/40 transition-all hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {persistRotating ? (
                    <Loader2 size={20} className="animate-spin shrink-0" />
                  ) : (
                    <Save size={20} className="shrink-0" />
                  )}
                  💾 회전 영구 저장
                </button>
                <span className="max-w-[280px] text-center text-[10px] font-bold text-amber-200/90">
                  서버 원본 파일을 덮어쓰고 이 슬롯 OCR을 초기화합니다. 이후 재분석이 필요합니다.
                </span>
              </div>
            )}

            {/* 좌우 이동 버튼 (이미지 위 페이지네이션 "1/3" 오버레이는 제거, 상단 정보 바에만 표시) */}
            {currentData.imageFiles?.length > 1 && (
              <>
                <button 
                  onClick={goPrev} 
                  disabled={imgIndex === 0} 
                  className="absolute left-4 top-[65%] z-10 -translate-y-1/2 p-4 bg-black/20 hover:bg-white/10 text-white rounded-full disabled:opacity-0 transition-all backdrop-blur-sm"
                >
                  <ChevronLeft size={48}/>
                </button>
                <button 
                  onClick={goNext} 
                  disabled={imgIndex === currentData.imageFiles.length - 1} 
                  className="absolute right-24 top-[65%] z-10 -translate-y-1/2 p-4 bg-black/20 hover:bg-white/10 text-white rounded-full disabled:opacity-0 transition-all backdrop-blur-sm"
                >
                  <ChevronRight size={48}/>
                </button>
              </>
            )}

            {/* 3. 플로팅 줌 컨트롤 바 (영수증 영역 우측 상단·카운터 아래, 우측 다음 버튼과 수평 분리) */}
            <div className="absolute right-4 top-24 z-20 flex flex-col gap-3 items-center bg-gray-900/90 text-white px-3 py-4 rounded-2xl backdrop-blur-xl border border-white/10 shadow-[0_20px_50px_rgba(0,0,0,0.5)]">
              <button 
                onClick={() => { setZoom(z => Math.max(1, z - 0.5)); setPan({ x: 0, y: 0 }); }} 
                className="hover:text-blue-400 transition-colors"
                title="축소"
              >
                <ZoomOut size={20}/>
              </button>
              
              <div className="flex flex-col items-center min-w-[50px]">
                <span className="text-[10px] font-black font-mono text-blue-500 uppercase tracking-tighter leading-none mb-1">Zoom</span>
                <span className="text-xs font-bold font-mono">{Math.round(zoom * 100)}%</span>
              </div>

              <button 
                onClick={() => setZoom(z => Math.min(5, z + 0.5))} 
                className="hover:text-blue-400 transition-colors"
                title="확대"
              >
                <ZoomIn size={20}/>
              </button>

              <div className="w-px h-4 bg-white/10 mx-1" />

              <button
                type="button"
                onClick={() => setRotation((r) => (r - 90 + 360) % 360)}
                className="hover:text-amber-400 transition-colors"
                title="좌로 90° 회전"
              >
                <RotateCcw size={20} />
              </button>
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="hover:text-amber-400 transition-colors"
                title="우로 90° 회전"
              >
                <RotateCw size={20} />
              </button>
              
              <div className="w-px h-4 bg-white/10 mx-1"></div>
              
              <button 
                onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); setRotation(0); }} 
                className="hover:text-red-400 transition-colors"
                title="줌·회전 초기화"
              >
                <RefreshCw size={18}/>
              </button>

              {typeof onFullScreenOpenChange === 'function' &&
                currentData.imageFiles?.length > 0 &&
                mainImageSrc && (
                <button
                  type="button"
                  onClick={() => onFullScreenOpenChange(true)}
                  className="hover:text-emerald-400 transition-colors mt-1"
                  title="전체화면 (Enter)"
                >
                  <Maximize2 size={20} />
                </button>
              )}

              <div className="w-px h-4 bg-white/10 mx-1" />

              <button
                type="button"
                onClick={() =>
                  typeof onToggleShowOcrBox === 'function' && onToggleShowOcrBox()
                }
                className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center transition-colors ${
                  showOcrBox
                    ? 'text-green-200'
                    : 'text-white/55 hover:text-green-400/90'
                }`}
                title="OCR 인식 영역 켜기/끄기 (단축키: B)"
                aria-pressed={showOcrBox}
              >
                {showOcrBox ? (
                  <span
                    className="flex h-5 w-5 items-center justify-center rounded border-[0.5px] border-solid border-green-500/80 bg-green-500/10 text-[10px] font-black leading-none text-green-100 shadow-[inset_0_0_0_1px_rgba(34,197,94,0.15)]"
                    aria-hidden
                  >
                    B
                  </span>
                ) : (
                  <Square size={20} strokeWidth={2} className="opacity-85" />
                )}
              </button>
            </div>
          </div>

          {fullScreenOpen &&
            currentData.imageFiles?.length > 0 &&
            mainImageSrc &&
            typeof onFullScreenOpenChange === 'function' &&
            typeof document !== 'undefined' &&
            createPortal(
              <div
                className={`fixed inset-0 z-[9999] bg-black flex flex-col overflow-hidden touch-none min-h-0 ${
                  (typeof modalZoom === 'number' ? modalZoom : 1) > 1
                    ? fsDragging
                      ? 'cursor-grabbing'
                      : 'cursor-grab'
                    : 'cursor-default'
                }`}
                onWheel={handleFsWheel}
                onPointerDown={handleFsPointerDown}
                role="dialog"
                aria-modal="true"
                aria-label="영수증 전체화면"
              >
                <button
                  type="button"
                  onClick={() => onFullScreenOpenChange(false)}
                  onPointerDown={(e) => e.stopPropagation()}
                  className="absolute top-4 right-4 z-[10000] flex items-center gap-2 px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white border border-white/20"
                >
                  <X size={22} />
                  <span className="text-sm font-bold">닫기 (Esc)</span>
                </button>
                <div className="flex flex-1 w-full min-h-0 items-center justify-center p-4 box-border">
                  <div
                    className="transition-transform duration-150 ease-out will-change-transform"
                    style={{
                      transform: `translate(${fsPan.x}px, ${fsPan.y}px) scale(${typeof modalZoom === 'number' ? modalZoom : 1})`,
                      transformOrigin: 'center center',
                    }}
                  >
                    <img
                      key={`fs-${currentData?.id}-${imgIndex}-${imageCacheBust}`}
                      src={mainImageSrc}
                      alt="Receipt fullscreen"
                      className="block mx-auto max-w-[95vw] max-h-[95vh] w-auto h-auto object-contain object-center shadow-2xl select-none pointer-events-none"
                      style={{ transform: `rotate(${rotation}deg)`, transformOrigin: 'center center' }}
                      draggable={false}
                    />
                  </div>
                </div>
                <div className="absolute bottom-6 left-1/2 -translate-x-1/2 text-white/40 text-[10px] font-bold uppercase tracking-widest pointer-events-none">
                  휠 줌 · 드래그 이동(확대 시) · +/- 키 · Esc 닫기
                </div>
              </div>,
              document.body,
            )}
        </>
      ) : (
        <div className="flex flex-col items-center justify-center h-full text-gray-800 space-y-4">
          <div className="w-16 h-16 bg-gray-900 rounded-2xl flex items-center justify-center border border-white/5 shadow-inner">
            <ImageIcon size={32} className="opacity-20 text-white"/>
          </div>
          <p className="text-xs font-bold tracking-widest opacity-20 uppercase">Select an item to view receipt</p>
        </div>
      )}
    </div>
  );
}

export default memo(VerificationViewer);