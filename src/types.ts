export type StudioStage = 'capture' | 'review' | 'export';

export interface CameraDevice {
  deviceId: string;
  label: string;
  isVirtual?: boolean;
}

export interface OverlayFrame {
  id: string;
  name: string;
  type: 'preset' | 'custom';
  url?: string;
  svgContent?: string;
  aspectRatio?: string;
  opacity?: number;
}

export interface MusicTrack {
  name: string;
  url: string;
  duration?: number;
  startTime?: number;
  endTime?: number;
}

export interface RecordedClip {
  id: string;
  url: string;
  blob: Blob;
  timestamp: string;
  durationSeconds: number;
  thumbnailUrl: string;
  frameName: string;
  stageRecorded: string;
}

export interface AudioVisualizerData {
  volume: number;
  frequency: number[];
}

export interface OBSConfig {
  wsUrl: string;
  password?: string;
  sourceName: string;
  sceneNames: string[];
  autoSync: boolean;
  activeSceneIndex: number;
}

export interface OBSSyncStatus {
  success?: boolean;
  connected: boolean;
  lastSyncedAt?: string;
  lastSyncedFrame?: string;
  activeScene?: string;
  error?: string | null;
  localFilePath?: string;
  wsUrl?: string;
  sourceName?: string;
  sceneNames?: string[];
}

