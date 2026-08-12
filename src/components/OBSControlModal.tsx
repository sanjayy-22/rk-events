import React, { useState, useEffect } from 'react';
import { X, Tv, Check, RefreshCw, Copy, Sliders, Layers, ShieldCheck } from 'lucide-react';
import { OBSSyncStatus, OBSConfig } from '../types';
import { getOBSStatus, updateOBSConfig, switchOBSScene } from '../lib/obsSync';

interface OBSControlModalProps {
  isOpen: boolean;
  onClose: () => void;
  obsStatus: OBSSyncStatus | null;
  onRefreshStatus: () => void;
}

export const OBSControlModal: React.FC<OBSControlModalProps> = ({
  isOpen,
  onClose,
  obsStatus,
  onRefreshStatus,
}) => {
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<'scenes' | 'settings'>('scenes');
  
  // Settings Form State
  const [wsUrl, setWsUrl] = useState('ws://localhost:4455');
  const [password, setPassword] = useState('');
  const [sourceName, setSourceName] = useState('Template Source');
  const [scene1, setScene1] = useState('Scene 1');
  const [scene2, setScene2] = useState('Scene 2');
  const [scene3, setScene3] = useState('Scene 3');
  const [scene4, setScene4] = useState('Scene 4');
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [activeSceneIndex, setActiveSceneIndex] = useState<number | null>(null);

  useEffect(() => {
    if (obsStatus) {
      if (obsStatus.wsUrl) setWsUrl(obsStatus.wsUrl);
      if (obsStatus.sourceName) setSourceName(obsStatus.sourceName);
      if (obsStatus.sceneNames && obsStatus.sceneNames.length >= 4) {
        setScene1(obsStatus.sceneNames[0]);
        setScene2(obsStatus.sceneNames[1]);
        setScene3(obsStatus.sceneNames[2]);
        setScene4(obsStatus.sceneNames[3]);
      }
    }
  }, [obsStatus]);

  if (!isOpen) return null;

  const localPath = obsStatus?.localFilePath || 'txt/obs_current_template.png';

  const handleCopyPath = () => {
    navigator.clipboard.writeText(localPath);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const success = await updateOBSConfig({
      wsUrl,
      password,
      sourceName,
      sceneNames: [scene1, scene2, scene3, scene4],
    });
    if (success) {
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
      onRefreshStatus();
    }
  };

  const handleSwitchScene = async (index: number, name: string) => {
    setActiveSceneIndex(index);
    await switchOBSScene(index, name);
    onRefreshStatus();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-950/75 backdrop-blur-md animate-fade-in">
      <div className="w-full max-w-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        
        {/* Header */}
        <div className="p-4 md:p-5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-50 dark:bg-zinc-900/90">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-500 dark:bg-amber-400/10 dark:text-amber-400 border border-amber-500/20">
              <Tv className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm tracking-wider uppercase text-zinc-900 dark:text-zinc-100">
                  OBS STUDIO INTEGRATION
                </h3>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase border ${
                    obsStatus?.connected
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
                      : 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                  }`}
                >
                  {obsStatus?.connected ? '● OBS WEBSOCKET CONNECTED' : '● FILE SYNC ACTIVE'}
                </span>
              </div>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Auto-update OBS template image sources & switch program scenes live
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-zinc-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex border-b border-zinc-200 dark:border-zinc-800 bg-zinc-200/50 dark:bg-zinc-950/40 px-4">
          <button
            onClick={() => setActiveTab('scenes')}
            className={`px-4 py-2.5 text-xs font-semibold tracking-wider uppercase border-b-2 transition-all flex items-center gap-2 ${
              activeTab === 'scenes'
                ? 'border-amber-500 text-amber-600 dark:text-amber-400'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>SCENE SWITCHER (4 SCENES)</span>
          </button>

          <button
            onClick={() => setActiveTab('settings')}
            className={`px-4 py-2.5 text-xs font-semibold tracking-wider uppercase border-b-2 transition-all flex items-center gap-2 ${
              activeTab === 'settings'
                ? 'border-amber-500 text-amber-600 dark:text-amber-400'
                : 'border-transparent text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>OBS SETTINGS</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 overflow-y-auto flex flex-col gap-5">
          
          {activeTab === 'scenes' && (
            <div className="flex flex-col gap-5">
              
              {/* OBS Quick Scene Switcher Grid */}
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 mb-2.5 block">
                  SWITCH OBS SCENE IN REAL-TIME:
                </label>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { idx: 1, name: scene1, desc: 'Birthday / Celebration Template' },
                    { idx: 2, name: scene2, desc: 'Wedding / Formal Event Template' },
                    { idx: 3, name: scene3, desc: 'Studio Branding / Frame 3' },
                    { idx: 4, name: scene4, desc: 'Minimalist Frame / Frame 4' },
                  ].map((s) => {
                    const isActive = obsStatus?.activeScene === s.name || activeSceneIndex === s.idx;
                    return (
                      <button
                        key={s.idx}
                        onClick={() => handleSwitchScene(s.idx, s.name)}
                        className={`p-3.5 rounded-xl border text-left flex flex-col gap-1.5 transition-all relative overflow-hidden group ${
                          isActive
                            ? 'bg-amber-500/10 border-amber-500/50 dark:bg-amber-500/15 text-amber-950 dark:text-amber-100 shadow-md ring-1 ring-amber-500/30'
                            : 'bg-zinc-50 dark:bg-zinc-950/60 border-zinc-200 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-700 text-zinc-900 dark:text-zinc-100'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                            SCENE {s.idx}
                          </span>
                          {isActive && (
                            <span className="text-[10px] font-mono font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1">
                              <Check className="w-3 h-3" /> ACTIVE
                            </span>
                          )}
                        </div>
                        <span className="font-bold text-sm truncate">{s.name}</span>
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {s.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* OBS Image Source File Setup Path */}
              <div className="p-4 rounded-xl bg-zinc-200/50 dark:bg-zinc-950/80 border border-zinc-300 dark:border-zinc-800 flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-500" />
                    <span>OBS IMAGE SOURCE FILE LOCATION</span>
                  </span>
                  <button
                    onClick={handleCopyPath}
                    className="px-2.5 py-1 rounded-lg bg-zinc-300 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 text-[11px] font-mono font-semibold hover:bg-zinc-400 dark:hover:bg-zinc-700 transition-colors flex items-center gap-1"
                  >
                    {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    <span>{copied ? 'COPIED!' : 'COPY PATH'}</span>
                  </button>
                </div>
                
                <code className="p-2.5 rounded-lg bg-zinc-900 text-emerald-400 font-mono text-[11px] break-all select-all border border-zinc-800">
                  {localPath}
                </code>

                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed mt-1">
                  💡 <strong>In OBS Studio:</strong> Right-click your Scene -&gt; Add -&gt; <strong>Image</strong> (name it <em>"Template Source"</em>). Set Image File path to the copied location above. Any template uploaded or clicked in this app will immediately update in OBS!
                </div>
              </div>

              {/* Last Synced Info */}
              {obsStatus?.lastSyncedAt && (
                <div className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 flex items-center justify-between border-t border-zinc-200 dark:border-zinc-800 pt-3">
                  <span>LAST SYNCED TEMPLATE: <strong className="text-zinc-800 dark:text-zinc-200">{obsStatus.lastSyncedFrame}</strong></span>
                  <span>TIME: <strong>{obsStatus.lastSyncedAt}</strong></span>
                </div>
              )}

            </div>
          )}

          {activeTab === 'settings' && (
            <form onSubmit={handleSaveSettings} className="flex flex-col gap-4">
              
              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  OBS WEBSOCKET SERVER URL
                </label>
                <input
                  type="text"
                  value={wsUrl}
                  onChange={(e) => setWsUrl(e.target.value)}
                  placeholder="ws://localhost:4455"
                  className="w-full py-2 px-3 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
                <p className="text-[11px] text-zinc-400">
                  Default: ws://localhost:4455 (Built-in to OBS Studio v28+)
                </p>
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  OBS WEBSOCKET PASSWORD (OPTIONAL)
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Leave empty if authentication is disabled in OBS"
                  className="w-full py-2 px-3 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  OBS IMAGE SOURCE NAME
                </label>
                <input
                  type="text"
                  value={sourceName}
                  onChange={(e) => setSourceName(e.target.value)}
                  placeholder="Template Source"
                  className="w-full py-2 px-3 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>

              <div className="flex flex-col gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                <label className="text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                  OBS SCENE NAMES (MATCH YOUR 4 OBS SCENES)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={scene1}
                    onChange={(e) => setScene1(e.target.value)}
                    placeholder="Scene 1"
                    className="py-1.5 px-2.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 font-mono text-xs"
                  />
                  <input
                    type="text"
                    value={scene2}
                    onChange={(e) => setScene2(e.target.value)}
                    placeholder="Scene 2"
                    className="py-1.5 px-2.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 font-mono text-xs"
                  />
                  <input
                    type="text"
                    value={scene3}
                    onChange={(e) => setScene3(e.target.value)}
                    placeholder="Scene 3"
                    className="py-1.5 px-2.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 font-mono text-xs"
                  />
                  <input
                    type="text"
                    value={scene4}
                    onChange={(e) => setScene4(e.target.value)}
                    placeholder="Scene 4"
                    className="py-1.5 px-2.5 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 font-mono text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-zinc-200 dark:border-zinc-800">
                <button
                  type="button"
                  onClick={onRefreshStatus}
                  className="px-3 py-1.5 rounded-lg bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-xs font-semibold hover:bg-zinc-300 dark:hover:bg-zinc-700 transition-colors flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>TEST CONNECTION</span>
                </button>

                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-xs uppercase tracking-wider transition-colors flex items-center gap-1.5"
                >
                  {saveSuccess ? <Check className="w-4 h-4" /> : null}
                  <span>{saveSuccess ? 'SETTINGS SAVED!' : 'SAVE OBS CONFIG'}</span>
                </button>
              </div>

            </form>
          )}

        </div>

        {/* Footer */}
        <div className="p-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 flex justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-zinc-900 text-zinc-100 dark:bg-zinc-100 dark:text-zinc-900 font-semibold text-xs tracking-wider uppercase hover:opacity-90 transition-opacity"
          >
            CLOSE
          </button>
        </div>

      </div>
    </div>
  );
};
