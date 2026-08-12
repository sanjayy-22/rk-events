import React, { useState } from 'react';
import { StudioStage } from '../types';
import { Camera, Layers, Download, Moon, Sun, Maximize2, Edit3, Check, Zap, Tv } from 'lucide-react';

interface HeaderProps {
  currentStage: StudioStage;
  onSelectStage: (stage: StudioStage) => void;
  isDarkMode: boolean;
  onToggleTheme: () => void;
  recordedClipsCount: number;
  isAutoMode: boolean;
  onToggleAutoMode: () => void;
  autoTarget: 'whatsapp' | 'download';
  onChangeAutoTarget: (target: 'whatsapp' | 'download') => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentStage,
  onSelectStage,
  isDarkMode,
  onToggleTheme,
  recordedClipsCount,
  isAutoMode,
  onToggleAutoMode,
  autoTarget,
  onChangeAutoTarget,
}) => {
  const [appName, setAppName] = useState('STUDIO FRAME CAPTURE');
  const [isEditingName, setIsEditingName] = useState(false);

  const toggleFullScreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch((err) => {
        console.warn(`Error attempting to enable full-screen mode: ${err.message}`);
      });
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
      }
    }
  };

  return (
    <header className="w-full flex-shrink-0 pt-4 pb-2 px-4 md:px-8 border-b border-zinc-200 dark:border-zinc-800 transition-colors">
      <div className="max-w-7xl mx-auto flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        
        {/* App Title matching APP NAME in wireframe */}
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-zinc-900 dark:bg-zinc-100 flex items-center justify-center text-zinc-100 dark:text-zinc-900 font-semibold tracking-wider text-sm shadow-sm">
            FS
          </div>

          {isEditingName ? (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={appName}
                onChange={(e) => setAppName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && setIsEditingName(false)}
                className="px-2 py-1 text-xl font-bold uppercase tracking-wider bg-zinc-100 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 rounded border border-zinc-300 dark:border-zinc-700 focus:outline-none focus:ring-1 focus:ring-zinc-400"
                autoFocus
              />
              <button
                onClick={() => setIsEditingName(false)}
                className="p-1 rounded text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100"
                title="Save title"
              >
                <Check className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 group cursor-pointer" onClick={() => setIsEditingName(true)}>
              <h1 className="text-xl md:text-2xl font-bold uppercase tracking-widest text-zinc-900 dark:text-zinc-100 select-none">
                {appName}
              </h1>
              <Edit3 className="w-3.5 h-3.5 text-zinc-400 opacity-0 group-hover:opacity-100 transition-opacity" />
            </div>
          )}
        </div>

          {/* Studio Stages Tabs & Controls — locked to single horizontal row */}
          <div className="flex flex-nowrap items-center gap-3 md:gap-4">
            <nav className="flex items-center p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700/60">
            <button
              onClick={() => onSelectStage('capture')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold tracking-wide transition-all ${
                currentStage === 'capture'
                  ? 'bg-zinc-900 text-zinc-100 dark:bg-zinc-100 dark:text-zinc-900 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>1. CAPTURE</span>
            </button>

            <button
              onClick={() => onSelectStage('review')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold tracking-wide transition-all ${
                currentStage === 'review'
                  ? 'bg-zinc-900 text-zinc-100 dark:bg-zinc-100 dark:text-zinc-900 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>2. REVIEW</span>
            </button>

            <button
              onClick={() => onSelectStage('export')}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold tracking-wide transition-all relative ${
                currentStage === 'export'
                  ? 'bg-zinc-900 text-zinc-100 dark:bg-zinc-100 dark:text-zinc-900 shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>3. EXPORT</span>
              {recordedClipsCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full text-[9px] font-bold bg-zinc-800 text-zinc-100 dark:bg-zinc-200 dark:text-zinc-900 flex items-center justify-center shadow-md pointer-events-none">
                  {recordedClipsCount}
                </span>
              )}
            </button>

            <div className="h-4 w-px bg-zinc-300 dark:bg-zinc-700 mx-1" />

            {/* Auto Mode Target Dropdown Selector */}
            <div className="flex items-center gap-1 bg-zinc-200/60 dark:bg-zinc-800/80 p-0.5 rounded-lg border border-zinc-300 dark:border-zinc-700">
              <select
                value={autoTarget}
                onChange={(e) => onChangeAutoTarget(e.target.value as 'whatsapp' | 'download')}
                className="bg-transparent text-[11px] font-bold uppercase tracking-wider text-zinc-800 dark:text-zinc-200 px-2 py-1 focus:outline-none cursor-pointer"
                title="Select Auto Export Action Target"
              >
                <option value="whatsapp">WhatsApp</option>
                <option value="download">Download (FFSend QR)</option>
              </select>
            </div>

            {/* Auto Mode Toggle */}
            <button
              onClick={onToggleAutoMode}
              className={`p-1.5 rounded-lg font-bold flex items-center gap-1.5 transition-colors ${
                isAutoMode
                  ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-700/60 border border-transparent'
              }`}
              title={isAutoMode ? 'Disable Automated Process Mode' : 'Enable Automated Process Mode'}
            >
              <Zap className={`w-4 h-4 ${isAutoMode ? 'fill-emerald-500' : ''}`} />
              <span className="text-[10px] uppercase tracking-wider hidden sm:block">
                Auto
              </span>
            </button>

            {/* Theme & Fullscreen Controls right next to EXPORT */}
            <button
              onClick={onToggleTheme}
              className="p-1.5 rounded-lg text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-700/60 transition-colors"
              title={isDarkMode ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
              aria-label="Toggle theme"
            >
              {isDarkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              onClick={toggleFullScreen}
              className="p-1.5 rounded-lg text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-700/60 transition-colors"
              title="Toggle Fullscreen"
              aria-label="Toggle Fullscreen"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </nav>
        </div>

      </div>
    </header>
  );
};
