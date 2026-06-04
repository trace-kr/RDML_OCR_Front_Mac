import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';

/** 타일 목록에 표시되는 반려 사유 (저장 시 memo로 전송) */
export const DEFAULT_REJECT_REASONS = [
  '1. 영수증이 아닙니다.',
  '2. 영수증 판독이 안됩니다. 다시 보내주세요.',
  '3. 금액/일자 식별 불가',
  '4. 중복된 영수증입니다.',
];

/**
 * 반려 사유 타일 선택 + ↑↓ / Enter / Esc
 * - open 또는 isOpen 으로 표시 여부 전달 가능
 * - onConfirm({ memo, reasonIndex }) — memo 는 선택된 사유 전체 문장
 */
export default function RejectModal({
  isOpen: isOpenProp,
  open: openProp,
  onClose,
  onConfirm,
  reasons = DEFAULT_REJECT_REASONS,
  isSubmitting = false,
}) {
  const visible = openProp ?? isOpenProp ?? false;
  const [selectedIndex, setSelectedIndex] = useState(0);
  const selectedIndexRef = useRef(0);

  useEffect(() => {
    selectedIndexRef.current = selectedIndex;
  }, [selectedIndex]);

  useEffect(() => {
    if (!visible) return;
    setSelectedIndex(0);
    selectedIndexRef.current = 0;
  }, [visible]);

  useEffect(() => {
    if (!visible) return;

    const onKeyDown = (e) => {
      if (isSubmitting) return;

      switch (e.key) {
        case 'ArrowUp':
          e.preventDefault();
          e.stopPropagation();
          setSelectedIndex((i) => {
            const n = Math.max(0, i - 1);
            selectedIndexRef.current = n;
            return n;
          });
          break;
        case 'ArrowDown':
          e.preventDefault();
          e.stopPropagation();
          setSelectedIndex((i) => {
            const n = Math.min(reasons.length - 1, i + 1);
            selectedIndexRef.current = n;
            return n;
          });
          break;
        case 'Enter':
          e.preventDefault();
          e.stopPropagation();
          if (reasons.length === 0) break;
          {
            const idx = selectedIndexRef.current;
            const memo = (reasons[idx] || '').trim() || '반려';
            if (typeof onConfirm === 'function') {
              void Promise.resolve(onConfirm({ memo, reasonIndex: idx }));
            }
          }
          break;
        case 'Escape':
          e.preventDefault();
          e.stopPropagation();
          onClose?.();
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [visible, isSubmitting, reasons, onConfirm, onClose]);

  if (!visible) return null;

  return (
    <div
      className="fixed inset-0 z-[200] bg-slate-900/40 backdrop-blur-md flex items-center justify-center p-6 animate-in fade-in duration-200"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isSubmitting) onClose?.();
      }}
      data-shortcuts-ignore="true"
    >
      <div
        className="bg-white w-full max-w-md rounded-[2.5rem] p-8 shadow-2xl animate-in zoom-in-95 duration-200 border border-slate-100"
        role="dialog"
        aria-modal="true"
        aria-labelledby="reject-modal-title"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2
          id="reject-modal-title"
          className="text-xl font-black text-slate-800 mb-6 flex items-center gap-2 uppercase tracking-tight"
        >
          <AlertCircle className="text-red-500 shrink-0" size={26} strokeWidth={2.5} aria-hidden />
          반려 사유 선택
        </h2>

        <div className="space-y-2.5 mb-8 max-h-[min(50vh,420px)] overflow-y-auto pr-1">
          {reasons.map((reason, i) => (
            <button
              key={i}
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                setSelectedIndex(i);
                selectedIndexRef.current = i;
              }}
              className={`w-full text-left p-4 rounded-xl border-2 transition-all font-bold cursor-pointer text-sm select-none disabled:opacity-50 disabled:cursor-not-allowed ${
                i === selectedIndex
                  ? 'bg-red-50 border-red-500 text-red-600 shadow-sm scale-[1.02]'
                  : 'bg-slate-50 border-slate-100 text-slate-500 hover:border-slate-300'
              }`}
            >
              {reason}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-3">
          <button
            type="button"
            disabled={isSubmitting || reasons.length === 0}
            onClick={() => {
              const idx = selectedIndexRef.current;
              const memo = (reasons[idx] || '').trim() || '반려';
              if (typeof onConfirm === 'function') {
                void Promise.resolve(onConfirm({ memo, reasonIndex: idx }));
              }
            }}
            className="w-full py-3.5 rounded-2xl font-black text-sm text-white bg-red-600 hover:bg-red-700 shadow-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {isSubmitting ? (
              <span className="inline-flex items-center justify-center gap-2">
                <Loader2 className="animate-spin" size={18} />
                저장 중…
              </span>
            ) : (
              '반려 확정'
            )}
          </button>

          <div className="flex justify-between items-center gap-3 text-[10px] text-slate-400 font-black px-1 flex-wrap">
            <span className="flex items-center gap-2 flex-wrap">
              <span className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-500">↑ ↓</span>
              <span>선택</span>
              <span className="text-slate-300">|</span>
              <span className="bg-slate-100 px-1.5 py-0.5 rounded text-slate-500">ENTER</span>
              <span>확정</span>
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => onClose?.()}
                className="bg-slate-100 hover:bg-slate-200 text-slate-600 px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50"
              >
                ESC 취소
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
