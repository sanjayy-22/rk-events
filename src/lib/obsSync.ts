import { OverlayFrame, OBSSyncStatus, OBSConfig } from '../types';

/**
 * Sync active template to OBS Studio (both local file write and WebSocket push)
 */
export async function syncFrameToOBS(
  frame: OverlayFrame,
  sceneIndex: number = 0,
  sourceName: string = 'Template Source'
): Promise<OBSSyncStatus | null> {
  try {
    const payload = {
      frameId: frame.id,
      frameName: frame.name,
      svgContent: frame.svgContent,
      dataUrl: frame.url,
      sceneIndex,
      sourceName,
    };

    const res = await fetch('/api/save-obs-template', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      console.warn('[OBS Sync] Failed to save template to OBS:', await res.text());
      return null;
    }

    const data = await res.json();
    return data;
  } catch (err) {
    console.error('[OBS Sync] Error syncing frame to OBS:', err);
    return null;
  }
}

/**
 * Fetch live status of OBS WebSocket connection & sync path
 */
export async function getOBSStatus(): Promise<OBSSyncStatus | null> {
  try {
    const res = await fetch('/api/obs-status');
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.error('[OBS Sync] Error fetching OBS status:', err);
    return null;
  }
}

/**
 * Update OBS WebSocket configuration (port, password, source/scene names)
 */
export async function updateOBSConfig(config: Partial<OBSConfig>): Promise<boolean> {
  try {
    const res = await fetch('/api/obs-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    });
    return res.ok;
  } catch (err) {
    console.error('[OBS Sync] Error updating OBS config:', err);
    return false;
  }
}

/**
 * Trigger scene switch in OBS Studio (e.g. Scene 1, Scene 2, Scene 3, Scene 4)
 */
export async function switchOBSScene(sceneIndex: number, sceneName?: string): Promise<boolean> {
  try {
    const res = await fetch('/api/obs-switch-scene', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sceneIndex, sceneName }),
    });
    const data = await res.json();
    return !!data.success;
  } catch (err) {
    console.error('[OBS Sync] Error switching OBS scene:', err);
    return false;
  }
}
