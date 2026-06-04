import React, { useState } from 'react';
import { UploadCloud, CheckSquare } from 'lucide-react';
import UploadPage from './UploadPage';
import VerificationPage from './VerificationPage';

/**
 * 이벤트 검수 페이지: 2개 서브 탭만 유지
 * - [데이터 업로드] UploadPage 임베딩
 * - [검수 작업장] 3단 패널 검수 UI (기본 활성)
 */
export default function VerificationLayout({
  campaigns = [],
  selectedCampaignId,
  setSelectedCampaignId,
  fetchCampaigns,
}) {
  const [activeSubTab, setActiveSubTab] = useState('workshop'); // 기본: 검수 작업장

  const subTabs = [
    { id: 'upload', label: '데이터 업로드', icon: UploadCloud },
    { id: 'workshop', label: '검수 작업장', icon: CheckSquare },
  ];

  return (
    <div className="box-border flex h-full min-h-0 w-full min-w-0 max-w-full flex-1 flex-col overflow-hidden overscroll-none bg-gray-50 font-sans">
      <div className="flex h-12 shrink-0 items-center gap-6 border-b border-gray-200 bg-white px-6 shadow-sm">
        {subTabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveSubTab(tab.id)}
            className={`
              h-full flex items-center gap-2 text-sm font-bold border-b-2 transition-all
              ${activeSubTab === tab.id
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-gray-400 hover:text-gray-600'
              }
            `}
          >
            <tab.icon size={16} />
            {tab.label}
          </button>
        ))}
      </div>

      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {activeSubTab === 'upload' && (
          <UploadPage
            campaigns={campaigns}
            onNavigateToVerify={() => setActiveSubTab('workshop')}
            startNewBatch={fetchCampaigns}
            refreshSummary={fetchCampaigns}
            selectedCampaignId={selectedCampaignId}
          />
        )}
        {activeSubTab === 'workshop' && (
          <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden overscroll-none">
            <VerificationPage
              campaigns={campaigns}
              selectedCampaignId={selectedCampaignId}
              onGoToUpload={() => setActiveSubTab('upload')}
            />
          </div>
        )}
      </div>
    </div>
  );
}
