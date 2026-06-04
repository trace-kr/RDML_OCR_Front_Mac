import React, {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useCallback,
  memo,
} from 'react';
import { FixedSizeList as List } from 'react-window';
import { Zap, Clock, Search } from 'lucide-react';
import { getBatchPendingReasons } from '../utils/batchPending';
import VerificationItem from './VerificationItem';

/** react-window 행 높이(px) — 패딩·border 반영한 고정값 */
const ITEM_HEIGHT = 88;

function normalizePhoneDigits(v) {
  return String(v ?? '').replace(/\D/g, '');
}

function safeLower(v) {
  return String(v ?? '').toLowerCase();
}

function enrichRow(item, originalIndex, imageMap, completedData) {
  const matchedImages = imageMap[String(item.id)] || [];
  const imageCount = matchedImages.length;
  const saved = completedData[item.id];
  const status = saved ? saved.is_pass : '대기';
  const rejectMemo =
    (status === '반려' || status === '실패') && saved?.memo ? saved.memo : undefined;
  return { item, originalIndex, imageCount, status, rejectMemo };
}

const ListRow = memo(function ListRow({ index, style, data }) {
  const row = data.rows[index];
  if (!row) {
    return <div style={style} />;
  }
  const { item, originalIndex, imageCount, status, rejectMemo } = row;
  const isSelected = item.id === data.selectedId;
  const isAutoFocused = item.id === data.highlightRowId;
  return (
    <VerificationItem
      style={style}
      itemId={item.id}
      name={item.name}
      phone={item.phone}
      orientationWarning={!!item.orientation_warning}
      originalIndex={originalIndex}
      imageCount={imageCount}
      status={status}
      rejectMemo={rejectMemo}
      isSelected={isSelected}
      isAutoFocused={isAutoFocused}
      onSelect={data.onSelect}
    />
  );
});

/**
 * [좌측 섹션] 접수 목록 — react-window 가상화 + 행별 memo
 */
export default function VerificationList({
  receiptList,
  imageMap = {},
  completedData,
  currentIndex,
  setCurrentIndex,
  onBatchAnalysis,
  filterStatus,
  setFilterStatus,
  onGoToUpload,
  listContainerRef,
  autoFocusTargetId = null,
  highlightRowId = null,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef(null);
  const listOuterRef = useRef(null);
  const listRef = useRef(null);
  const lastAutoFocusAppliedRef = useRef(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });

  const setListOuterEl = useCallback(
    (el) => {
      listOuterRef.current = el;
      if (listContainerRef && typeof listContainerRef === 'object') {
        listContainerRef.current = el;
      }
    },
    [listContainerRef],
  );

  /** 검색 + originalIndex·이미지장수·상태를 한 번에 붙인 행 (findIndex 제거) */
  const filteredRows = useMemo(() => {
    const raw = searchQuery.trim();
    const pairs = receiptList.map((item, originalIndex) => ({ item, originalIndex }));

    let selected = pairs;
    if (raw) {
      if (raw.startsWith('#')) {
        const idPart = raw.slice(1).trim();
        if (!idPart) selected = pairs;
        else selected = pairs.filter((p) => String(p.item.id) === idPart);
      } else if (raw.startsWith('@')) {
        const namePart = raw.slice(1).trim();
        if (!namePart) selected = pairs;
        else {
          const q = safeLower(namePart);
          selected = pairs.filter((p) => safeLower(p.item.name).includes(q));
        }
      } else if (raw.startsWith('$')) {
        const storePart = raw.slice(1).trim();
        if (!storePart) selected = pairs;
        else {
          const q = safeLower(storePart);
          selected = pairs.filter((p) => safeLower(p.item.store_name).includes(q));
        }
      } else {
        const lower = safeLower(raw);
        const qDigits = normalizePhoneDigits(raw);
        selected = pairs.filter((p) => {
          const r = p.item;
          const idStr = String(r.id ?? '');
          if (idStr.includes(raw)) return true;
          if (safeLower(r.name).includes(lower)) return true;
          if (safeLower(r.store_name).includes(lower)) return true;
          if (safeLower(r.store_address).includes(lower)) return true;
          if (safeLower(r.pos_no).includes(lower)) return true;
          const phoneDigits = normalizePhoneDigits(r.phone);
          if (qDigits.length > 0 && phoneDigits.includes(qDigits)) return true;
          if (String(r.phone ?? '').includes(raw)) return true;
          return false;
        });
      }
    }

    return selected.map(({ item, originalIndex }) =>
      enrichRow(item, originalIndex, imageMap, completedData),
    );
  }, [receiptList, searchQuery, imageMap, completedData]);

  /** receiptList·completedData·imageMap 변경 시에만 전수 계산 (단일 for 루프) */
  const waitingCount = useMemo(() => {
    let n = 0;
    for (const i of receiptList) {
      const hasImg = (imageMap[String(i.id)] || []).length > 0;
      if (getBatchPendingReasons(i, completedData[i.id], hasImg).pending) n += 1;
    }
    return n;
  }, [receiptList, completedData, imageMap]);

  const selectedId = receiptList[currentIndex]?.id;

  const listData = useMemo(
    () => ({
      rows: filteredRows,
      selectedId,
      highlightRowId,
      onSelect: setCurrentIndex,
    }),
    [filteredRows, selectedId, highlightRowId, setCurrentIndex],
  );

  const selectedVirtualIndex = useMemo(() => {
    if (selectedId == null) return -1;
    return filteredRows.findIndex((r) => r.item.id === selectedId);
  }, [filteredRows, selectedId]);

  useLayoutEffect(() => {
    const el = listOuterRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const cr = entries[0].contentRect;
      const w = Math.max(0, Math.floor(cr.width));
      const h = Math.max(0, Math.floor(cr.height));
      setViewport((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /** scrollIntoView 대신 가상 리스트 scrollToItem (레이아웃 thrashing 완화) */
  useLayoutEffect(() => {
    if (selectedVirtualIndex < 0 || !listRef.current) return;
    listRef.current.scrollToItem(selectedVirtualIndex, 'smart');
  }, [selectedVirtualIndex, filteredRows.length, viewport.height, viewport.width]);

  // 자동 타겟(가장 오래된 미검수) 강조 시 중앙 스크롤 + DOM 기준 보정 스크롤
  useEffect(() => {
    if (autoFocusTargetId == null || !listRef.current) return;
    if (lastAutoFocusAppliedRef.current === autoFocusTargetId) return;
    const targetIndex = filteredRows.findIndex((r) => r.item.id === autoFocusTargetId);
    if (targetIndex < 0) return;
    listRef.current.scrollToItem(targetIndex, 'center');
    lastAutoFocusAppliedRef.current = autoFocusTargetId;
    const t = setTimeout(() => {
      const el = listOuterRef.current?.querySelector?.(
        `[data-receipt-id="${autoFocusTargetId}"]`,
      );
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 80);
    return () => clearTimeout(t);
  }, [autoFocusTargetId, filteredRows]);

  useEffect(() => {
    if (autoFocusTargetId == null) {
      lastAutoFocusAppliedRef.current = null;
    }
  }, [autoFocusTargetId]);

  const filters = [
    { id: 'WAITING', label: '미처리', color: 'blue' },
    { id: 'COMPLETED', label: '완료', color: 'green' },
    { id: 'ALL', label: '전체', color: 'gray' },
  ];

  useEffect(() => {
    const focusSearch = () => {
      const el = searchInputRef.current;
      if (el) {
        el.focus();
        el.select();
      }
    };
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
        e.preventDefault();
        focusSearch();
        return;
      }
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const t = e.target;
        if (
          t &&
          (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') &&
          t !== searchInputRef.current
        ) {
          return;
        }
        e.preventDefault();
        focusSearch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSearchKeyDown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (filteredRows.length === 0) {
      searchInputRef.current?.blur();
      return;
    }
    const first = filteredRows[0];
    if (first.originalIndex >= 0) setCurrentIndex(first.originalIndex);
    searchInputRef.current?.blur();
  };

  const canVirtualize = viewport.width > 0 && viewport.height > 0;

  return (
    <div className="box-border flex h-full min-h-0 w-full min-w-0 max-w-full flex-col overflow-hidden overscroll-none bg-white">
      <div className="flex shrink-0 border-b bg-slate-50 text-base font-bold">
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilterStatus(f.id)}
            className={`flex-1 py-4 transition-all ${
              filterStatus === f.id
                ? 'bg-white text-blue-600 border-b-2 border-blue-600 shadow-sm'
                : 'text-gray-400 hover:text-gray-600'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="shrink-0 border-b border-slate-700 bg-slate-800 px-2 py-1.5">
        <label className="flex min-w-0 items-center gap-2">
          <Search size={16} className="shrink-0 text-slate-400" aria-hidden />
          <input
            ref={searchInputRef}
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            placeholder="검색 (/ 키) | 통합검색, #번호, @이름, $상호"
            className="min-w-0 flex-1 bg-transparent py-1 text-sm text-white placeholder:text-slate-500 outline-none focus:ring-0"
            autoComplete="off"
            spellCheck={false}
          />
        </label>
      </div>

      <div className="shrink-0 border-b bg-white p-4">
        <button
          type="button"
          onClick={onBatchAnalysis}
          className="w-full bg-yellow-400 hover:bg-yellow-500 text-blue-900 font-black py-3.5 rounded-lg text-base flex items-center justify-center gap-2 shadow-sm transition-transform active:scale-95"
        >
          <Zap size={18} fill="currentColor" /> 일괄 분석 실행 (AUTO)
        </button>
      </div>

      <div
        ref={setListOuterEl}
        className="min-h-0 flex-1 overflow-hidden bg-white"
      >
        {receiptList.length === 0 ? (
          <div className="flex h-full flex-col items-center gap-3 overflow-y-auto p-8 text-center text-base text-gray-500">
            <Clock size={32} className="opacity-30" />
            <span>데이터가 없습니다.</span>
            {typeof onGoToUpload === 'function' && (
              <button
                type="button"
                onClick={onGoToUpload}
                className="mt-2 rounded-lg bg-blue-600 px-4 py-2.5 text-base font-bold text-white transition-colors hover:bg-blue-700"
              >
                데이터 업로드 탭에서 먼저 업로드하기
              </button>
            )}
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="p-8 text-center text-sm font-bold text-slate-500">검색 결과가 없습니다.</div>
        ) : canVirtualize ? (
          <List
            ref={listRef}
            height={viewport.height}
            width={viewport.width}
            itemCount={filteredRows.length}
            itemSize={ITEM_HEIGHT}
            itemData={listData}
            itemKey={(index, data) => data.rows[index]?.item.id ?? index}
            className="custom-scrollbar"
          >
            {ListRow}
          </List>
        ) : (
          <div className="h-full min-h-[120px] w-full" aria-hidden />
        )}
      </div>

      <div className="flex shrink-0 items-center justify-between bg-slate-900 px-4 py-3.5 font-mono text-sm text-white">
        <span>TOTAL: {receiptList.length}</span>
        <span className="text-blue-400">WAIT: {waitingCount}</span>
      </div>
    </div>
  );
}
