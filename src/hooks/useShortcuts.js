import { useEffect, useCallback } from 'react';

function isTypingOrFormControlTarget(target) {
  if (!target || typeof target !== 'object') return false;
  const tag = target.tagName?.toUpperCase?.();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'OPTION') return true;
  if (target.isContentEditable) return true;
  if (typeof target.closest === 'function') {
    if (target.closest('dialog[open]')) return true;
    if (target.closest('[aria-modal="true"]')) return true;
    if (target.closest('[data-shortcuts-ignore="true"]')) return true;
  }
  return false;
}

/**
 * 검수 페이지 2차원 단축키 훅 (verify-page.mdc 규칙 준수)
 * - ArrowUp/Down: currentIndex 기준 이전/다음 행
 * - Home: 첫 번째 항목(인덱스 0)으로 이동
 * - ArrowLeft/Right: 현재 응모자의 이전/다음 이미지
 * - + / = : 줌 확대, - : 줌 축소
 * - Enter: 전체화면 모달 열기, Esc: 전체화면 닫기
 * - Space / A: 승인, R: 반려(모달), S: 스킵
 * INPUT/TEXTAREA/SELECT/다이얼로그 포커스 시 단축키 차단
 */
export function useShortcuts({
  list,
  currentIndex,
  setCurrentIndex,
  imgIndex,
  setImgIndex,
  imageCount,
  setZoom,
  fullScreenOpen = false,
  setFullScreenOpen,
  setModalZoom,
  onApprove,
  onReject,
  onSkip,
  onToggleOcrBox,
  enabled = true,
}) {
  const handleKeyDown = useCallback(
    (e) => {
      if (!enabled) return;

      // INPUT/TEXTAREA 입력 중에는 R·Space 등 단축키 무시 (tagName 명시 검사)
      const t = e.target;
      if (t && typeof t.tagName === 'string') {
        const tag = t.tagName.toUpperCase();
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      }

      if (isTypingOrFormControlTarget(e.target)) return;

      if (e.key === 'Escape' && fullScreenOpen && typeof setFullScreenOpen === 'function') {
        e.preventDefault();
        setFullScreenOpen(false);
        return;
      }

      const len = list.length;
      const maxImg = Math.max(0, (imageCount ?? 0) - 1);

      const applyZoom = (fn) => {
        if (fullScreenOpen && typeof setModalZoom === 'function') {
          setModalZoom(fn);
        } else if (typeof setZoom === 'function') {
          setZoom(fn);
        }
      };

      switch (e.key) {
        case 'ArrowUp': {
          e.preventDefault();
          if (len === 0) break;
          setCurrentIndex((prev) => Math.max(0, prev - 1));
          break;
        }
        case 'ArrowDown': {
          e.preventDefault();
          if (len === 0) break;
          setCurrentIndex((prev) => Math.min(len - 1, prev + 1));
          break;
        }
        case 'Home': {
          e.preventDefault();
          if (len === 0) break;
          setCurrentIndex(0);
          break;
        }
        case 'ArrowLeft': {
          e.preventDefault();
          setImgIndex((prev) => Math.max(0, prev - 1));
          break;
        }
        case 'ArrowRight': {
          e.preventDefault();
          setImgIndex((prev) => Math.min(maxImg, prev + 1));
          break;
        }
        case '+':
        case '=': {
          e.preventDefault();
          applyZoom((z) => Math.min(5, (typeof z === 'number' ? z : 1) + 0.5));
          break;
        }
        case '-':
        case '_': {
          e.preventDefault();
          applyZoom((z) => Math.max(1, (typeof z === 'number' ? z : 1) - 0.5));
          break;
        }
        case 'Enter': {
          if (
            fullScreenOpen ||
            typeof setFullScreenOpen !== 'function' ||
            (imageCount ?? 0) <= 0
          ) {
            break;
          }
          e.preventDefault();
          setFullScreenOpen(true);
          break;
        }
        case ' ':
        case 'a':
        case 'A': {
          e.preventDefault();
          if (typeof onApprove === 'function') onApprove();
          break;
        }
        case 'r':
        case 'R': {
          e.preventDefault();
          if (typeof onReject === 'function') onReject();
          break;
        }
        case 's':
        case 'S': {
          e.preventDefault();
          if (typeof onSkip === 'function') onSkip();
          break;
        }
        case 'b':
        case 'B': {
          e.preventDefault();
          if (typeof onToggleOcrBox === 'function') onToggleOcrBox();
          break;
        }
        default:
          break;
      }
    },
    [
      enabled,
      list,
      setCurrentIndex,
      setImgIndex,
      imageCount,
      setZoom,
      fullScreenOpen,
      setFullScreenOpen,
      setModalZoom,
      onApprove,
      onReject,
      onSkip,
      onToggleOcrBox,
    ]
  );

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);
}
