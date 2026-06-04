import React, { memo } from 'react';
import {
  ImageIcon,
  AlertCircle,
  CheckCircle,
  AlertTriangle,
  Circle,
} from 'lucide-react';

/**
 * 접수 한 줄 — imageMap/completedData 대신 imageCount·status·rejectMemo 등 원시값만 받아
 * 부모 객체 참조 변경으로 인한 불필요 리렌더를 줄임.
 */
function VerificationItem({
  style,
  itemId,
  name,
  phone,
  orientationWarning,
  originalIndex,
  imageCount,
  status,
  rejectMemo,
  isSelected,
  isAutoFocused = false,
  onSelect,
}) {
  let statusStyle = 'border-l-4 border-l-slate-200 bg-white';
  if (status === '승인' || status === '성공') {
    statusStyle = 'border-l-4 border-l-green-500 bg-green-50/30';
  } else if (status === '반려' || status === '실패') {
    statusStyle = 'border-l-4 border-l-red-500 bg-red-50/30';
  }

  if (isSelected) {
    statusStyle = 'border-l-4 border-l-blue-600 bg-blue-50 ring-1 ring-inset ring-blue-100';
  }
  if (isAutoFocused) {
    statusStyle = 'border-l-4 border-l-amber-500 bg-amber-100 ring-1 ring-inset ring-amber-300';
  }

  const cnt = imageCount;

  return (
    <div
      role="button"
      tabIndex={0}
      data-receipt-id={itemId}
      style={style}
      onClick={() => originalIndex >= 0 && onSelect(originalIndex)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (originalIndex >= 0) onSelect(originalIndex);
        }
      }}
      className={`box-border flex w-full min-w-0 flex-col px-4 py-3 border-b cursor-pointer transition-all hover:bg-slate-50 group relative ${statusStyle} ${isAutoFocused ? 'animate-pulse' : ''}`}
    >
      <div className="flex min-w-0 flex-1 justify-between items-start gap-2">
        <div className="min-w-0 flex flex-1 flex-col gap-1.5">
          <div className="flex min-w-0 flex-nowrap items-center gap-2">
            <span className="min-w-0 flex-1 truncate font-mono text-sm font-black tabular-nums text-slate-800 sm:text-base">
              접수번호 {itemId}
            </span>
            <div className="flex h-[18px] w-[18px] shrink-0 items-center justify-center">
              {status === '대기' && (
                <>
                  <Circle size={18} className="text-slate-400" strokeWidth={2} aria-hidden />
                  <span className="sr-only">대기</span>
                </>
              )}
              {(status === '승인' || status === '성공') && (
                <CheckCircle size={18} className="text-green-600" aria-hidden />
              )}
              {(status === '반려' || status === '실패') && (
                <AlertCircle size={18} className="text-red-600" aria-hidden />
              )}
            </div>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span
              className="min-w-0 truncate text-base font-bold text-slate-800"
              title={name || ''}
            >
              이름 {name || '미상'}
            </span>
            {orientationWarning && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-red-500/70 bg-red-50 px-2 py-0.5 text-xs font-black text-red-600 sm:text-sm">
                <AlertTriangle size={14} className="shrink-0" aria-hidden />
                방향 확인 필요
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <div className="flex items-center gap-1.5 font-mono font-bold text-slate-500">
            <ImageIcon size={18} className="shrink-0 opacity-90" aria-hidden />
            <span>{cnt > 0 ? `${cnt}장` : '0장'}</span>
          </div>
          <span
            className="max-w-[11rem] truncate text-right text-base font-bold tabular-nums text-blue-600"
            title={phone || ''}
          >
            {phone}
          </span>
        </div>
      </div>

      {(status === '반려' || status === '실패') && rejectMemo && (
        <div className="absolute left-full ml-2 top-2 z-[100] hidden group-hover:block bg-slate-800 text-white text-xs p-3 rounded shadow-xl w-52 leading-relaxed animate-in fade-in slide-in-from-left-1">
          <div className="font-bold text-red-400 mb-1">반려 사유:</div>
          {rejectMemo}
        </div>
      )}
    </div>
  );
}

export default memo(VerificationItem);
