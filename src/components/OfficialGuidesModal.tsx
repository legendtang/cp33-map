import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, Minimize2, X } from 'lucide-react';

interface OfficialGuidesModalProps {
  initialTab?: string;
  onClose: () => void;
}

const OFFICIAL_GUIDES = [
  {
    id: 'entry',
    label: '游客入场路线',
    desc: '常服普票(7.1馆) / VIP(1-2馆) / COSER(东登录厅) 官方分流与网约车下客点',
    url: 'https://imagecdn3.allcpp.cn/upload/2026/12/156ffa27-e9fe-4fc2-b2a6-c386afd589c0.jpg?image_process=format,jpg',
  },
  {
    id: 'exit',
    label: '游客离场攻略',
    desc: '15:00前西出口2号线 / 15:00后1-8馆东出口步行800m回虹桥枢纽商圈',
    url: 'https://imagecdn3.allcpp.cn/upload/2026/12/f88acfa2-2c2c-430b-82ab-4857fc7d4553.jpg?image_process=format,jpg',
  },
  {
    id: 'flow',
    label: '全馆地图动线',
    desc: '1.1–8.1馆全馆摊位排号区间与中央广场通道',
    url: 'https://imagecdn3.allcpp.cn/upload/2026/12/2b478c8e-52aa-460d-80f4-3b93d477383e.jpg?image_process=format,jpg',
  },
  {
    id: 'facilities',
    label: '餐饮与设施',
    desc: '医疗点、寄包处、更衣室、免费红糖姜茶点与各区餐饮清单',
    url: 'https://imagecdn3.allcpp.cn/upload/2026/12/b00b5ea7-1f23-46fd-9c21-be2238927a30.jpg?image_process=format,jpg',
  },
  {
    id: 'shuttle',
    label: '免费接驳专线',
    desc: '15:00-19:00 P2/北广场发车：虹桥火车站专线及周边商圈短驳',
    url: 'https://imagecdn3.allcpp.cn/upload/2026/12/ab1d0e78-ede3-4617-9bb3-24d4961608e1.jpg?image_process=format,jpg',
  },
];

export const OfficialGuidesModal: React.FC<OfficialGuidesModalProps> = ({ initialTab = 'entry', onClose }) => {
  const [activeId, setActiveId] = useState(initialTab);
  const [zoomed, setZoomed] = useState(false);

  const guide = OFFICIAL_GUIDES.find((g) => g.id === activeId) || OFFICIAL_GUIDES[0];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="CP33 官方高清导览大图"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[94dvh] sm:h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 sm:px-4 py-2 sm:py-2.5 dark:border-slate-800 shrink-0">
          <div className="min-w-0 flex-1 flex items-center gap-1.5 overflow-x-auto">
            {OFFICIAL_GUIDES.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => {
                  setActiveId(g.id);
                  setZoomed(false);
                }}
                className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-bold transition ${
                  g.id === guide.id
                    ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setZoomed((z) => !z)}
              className="inline-flex h-9 sm:h-8 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-xs font-semibold text-slate-700 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              title={zoomed ? '适配宽度' : '原图放大'}
            >
              {zoomed ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{zoomed ? '适配宽度' : '原图放大'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 sm:h-8 shrink-0 items-center justify-center gap-1 rounded-xl border border-slate-300 bg-slate-100 px-3 sm:px-2.5 text-xs font-bold text-slate-800 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 active:scale-95 transition dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-rose-500/50 dark:hover:bg-rose-950/50 dark:hover:text-rose-300"
              aria-label="关闭官方导览图"
            >
              <X className="h-4 w-4 stroke-[2.5]" />
              <span>关闭</span>
            </button>
          </div>
        </div>

        <div className="border-b border-slate-200 bg-slate-50 px-4 py-1.5 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300 shrink-0">
          {guide.desc}（点图片可放大/还原）
        </div>

        <div
          className={`flex-1 overflow-auto bg-slate-100 dark:bg-slate-950 p-3 text-center ${
            zoomed ? 'cursor-zoom-out' : 'cursor-zoom-in'
          }`}
          onClick={() => setZoomed((z) => !z)}
        >
          <img
            src={guide.url}
            alt={guide.label}
            className={zoomed ? 'inline-block max-w-none w-auto' : 'inline-block max-w-full h-auto rounded-lg shadow'}
          />
        </div>
      </div>
    </div>,
    document.body
  );
};
