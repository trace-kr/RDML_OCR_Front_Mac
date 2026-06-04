import { useState, useRef, useCallback } from 'react';
import axios from 'axios';
import { hasBypassApproval } from './utils/bypassApproval';
import { sortReceiptImagePaths } from './utils/imageUtils';
import { normalizeTargetSumWithBypass } from './utils/campaignTargetItems';

/**
 * [Hybrid Engine 3.0 - High Performance & Stability]
 * 역할: 
 * 1. 고용량 이미지 전송 시 네트워크 대역폭(2.5MB Limit) 실시간 보호
 * 2. API 에러(400 등) 발생 시 전체 프로세스 3초간 동결(Freeze) 후 자가 회복
 * 3. 5개 워커 병렬 처리를 통한 고속 분석 (고도화 버전 AI 타임아웃 대응)
 */
export const useVerificationEngine = (selectedCampaignId, activeRules, onCompleteOne, imageList) => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [progressMsg, setProgressMsg] = useState("");
  const [isFrozen, setIsFrozen] = useState(false); 
  
  const isCancelled = useRef(false);
  const currentBytes = useRef(0); // 현재 네트워크 파이프 점유량 (바이트)
  const freezeTimeout = useRef(null);

  // [핵심] 일괄 분석 엔진 실행 함수
  const runBatchAnalysis = useCallback(async (waitList, imageList) => {
    if (waitList.length === 0) return;

    // 초기화
    setIsProcessing(true);
    setIsFrozen(false);
    isCancelled.current = false;
    currentBytes.current = 0;

    // 제어 설정값 (Simple 버전 최적화 수치 유지)
    const MAX_CONCURRENCY = 5;               // 동시 실행 워커 수
    const MAX_BYTES_LIMIT = 2.5 * 1024 * 1024; // 실시간 전송 임계치 (2.5MB)
    const WORKER_RAMP_UP = 200;              // 워커 투입 간격 (0.2초)
    
    // 분석 대기열 생성 (재시도 횟수 포함)
    const queue = [...waitList].map(item => ({ item, retries: 0 }));
    let successCount = 0;

    /**
     * 개별 아이템 처리 로직 (OCR + AI Parsing + Save)
     * 재분석(VerificationPage.handleVerify)과 동일하게 filenames 배열로 다중 슬롯(최대 5장) 한 번에 처리.
     */
    const processItem = async (item, filenames) => {
      const paths = Array.isArray(filenames) ? filenames : [filenames];
      if (!paths.length) return false;

      // [중요] 실제 전송 전 가상 용량 점유 (안전한 회선 확보)
      const estimatedSize = 1.0 * 1024 * 1024 * Math.max(1, paths.length);
      currentBytes.current += estimatedSize;

      const timeoutMs = Math.min(
        600000,
        Math.max(90000, 30000 + paths.length * 90000),
      );

      try {
        const res = await axios.post(
          '/api/v1/verify_local',
          {
            id: item.id,
            filenames: paths,
            campaign_id: selectedCampaignId,
          },
          { timeout: timeoutMs },
        );

        if (res.data?.skipped_filenames?.length) {
          console.warn(
            `[일괄분석] ID:${item.id} 서버에 없는 경로(스킵):`,
            res.data.skipped_filenames,
          );
        }

        if (res.data.success && res.data.ocr_engine_error) {
          if (onCompleteOne) onCompleteOne(item.id);
          successCount++;
          return true;
        }

        if (res.data.success) {
          const d = res.data;
          const hasBypass = hasBypassApproval(activeRules.bypassKeywords || [], {
            store: d.store_name,
            storeName: d.store_name,
            posNo: d.pos_no,
            storeCode: d.store_name,
            items: d.items || [],
            rawText: d.raw_text,
          });
          const effectiveTargetSum = normalizeTargetSumWithBypass(
            d.targetSum,
            hasBypass,
            activeRules.targetAmount,
          );
          const amountPass = effectiveTargetSum >= activeRules.targetAmount;
          const isPass = hasBypass || amountPass;
          const memo = hasBypass
            ? '문자전송번호 확인됨'
            : isPass
              ? ''
              : d.targetSum > 0
                ? '금액부족'
                : '인식불가';

          // 2. 최종 결과 DB 저장
          await axios.post('/api/v1/save', {
            id: item.id,
            name: item.name,
            phone: item.phone,
            store: d.store_name ?? d.store,
            biz_no: d.biz_no,
            approval_no: d.approval_no,
            store_address: d.store_address ?? d.address,
            pos_no: d.pos_no ?? '',
            date: d.date,
            targetSum: effectiveTargetSum,
            isPass,
            memo,
            items: d.items,
            campaign_id: selectedCampaignId
          });
          
          successCount++;
          // 부모 컴포넌트(리스트) UI 갱신 유도
          if (onCompleteOne) onCompleteOne(item.id); 
          return true;
        } else {
          throw new Error(res.data.error || "OCR_FAILED");
        }
      } finally {
        // 전송 및 처리 종료 후 점유량 해제
        currentBytes.current -= estimatedSize;
      }
    };

    /**
     * 병렬 워커 루프
     */
    const worker = async () => {
      while (queue.length > 0 && !isCancelled.current) {
        // [Safety 1] 에러 발생으로 인한 전체 동결 체크
        if (isFrozen) {
          await new Promise(r => setTimeout(r, 500));
          continue;
        }

        const nextEntry = queue[0];
        if (!nextEntry) break;

        const tid = String(nextEntry.item.id);
        
        // 1월 버전 파일명 규칙 매칭: ID_전화번호.jpg 또는 ID.jpg (imageMap과 동일하게 정렬)
        const matchedImages = sortReceiptImagePaths(
          imageList.filter(f => {
            const nameOnly = f.split('/').pop().split('\\').pop().split('.')[0].split('_')[0];
            return nameOnly === tid;
          }),
        );

        if (!matchedImages.length) {
          console.warn(
            `[일괄분석] ID:${tid} — 업로드 폴더에서 이미지를 찾지 못해 건너뜀 (파일명 규칙: {접수번호}_*.jpg)`
          );
          queue.shift(); // 매칭 이미지 없으면 즉시 제외
          continue;
        }

        // [Safety 2] 실시간 전송량(임계치) 제어
        if (currentBytes.current > MAX_BYTES_LIMIT) {
          await new Promise(r => setTimeout(r, 200));
          continue;
        }

        // 대기열에서 작업 추출
        const task = queue.shift();
        if (!task) break;

        try {
          setProgressMsg(`분석 중... (ID:${task.item.id}, 이미지 ${matchedImages.length}장)`);
          await processItem(task.item, matchedImages);
        } catch (error) {
          // [Safety 3] 400 에러 등 통신 장애 발생 시 동결 트리거
          console.error(`[Engine] ID:${task.item.id} 실패. 회선 보호를 위해 3초간 동결.`);
          setIsFrozen(true);

          // 실패 항목 재시도 처리 (최대 2회)
          if (task.retries < 2) {
            task.retries++;
            queue.push(task); // 대기열 맨 뒤로 이동
          }

          // 3초 후 회복 시간 부여 (Queue Freeze)
          if (freezeTimeout.current) clearTimeout(freezeTimeout.current);
          freezeTimeout.current = setTimeout(() => {
            setIsFrozen(false);
            console.log("[Engine] 동결 해제. 전송을 재개합니다.");
          }, 3000);

        } finally {
          // [Safety 4] 워커 간 최소 간격 유지 (TPS 제어)
          await new Promise(r => setTimeout(r, WORKER_RAMP_UP));
        }
      }
    };

    // 설정된 워커 수만큼 가동 (0.2초 간격 램프업)
    const workers = [];
    for (let i = 0; i < MAX_CONCURRENCY; i++) {
      if (i > 0) await new Promise(r => setTimeout(r, WORKER_RAMP_UP));
      workers.push(worker());
    }

    // 모든 워커 종료 대기
    await Promise.all(workers);
    setIsProcessing(false);
    return successCount;

  }, [selectedCampaignId, activeRules, onCompleteOne, isFrozen, imageList]);

  // 분석 강제 중단
  const stopAnalysis = () => {
    isCancelled.current = true;
    setIsProcessing(false);
    setIsFrozen(false);
    if (freezeTimeout.current) clearTimeout(freezeTimeout.current);
  };

  return {
    runBatchAnalysis,
    stopAnalysis,
    isProcessing,
    progressMsg,
    isFrozen
  };
};