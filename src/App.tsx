import React, { useState, useEffect, useRef, useCallback } from 'react';
import { CameraDevice, OverlayFrame, RecordedClip, MusicTrack, StudioStage } from './types';
import { PRESET_FRAMES } from './data/frames';
import { Header } from './components/Header';
import { VideoPreview } from './components/VideoPreview';
import { ControlsColumn } from './components/ControlsColumn';
import { FrameManagerModal } from './components/FrameManagerModal';
import { StageReview } from './components/StageReview';
import { StageExport } from './components/StageExport';
import { ProcessingOverlay } from './components/ProcessingOverlay';
import { WhatsAppShareModal } from './components/WhatsAppShareModal';
import { FFSendModal } from './components/FFSendModal';
import { MobileRemoteTrigger } from './components/MobileRemoteTrigger';
import { RemoteShutterModal } from './components/RemoteShutterModal';
import { syncFrameToOBS } from './lib/obsSync';

export default function App() {
  // If loaded with ?mode=remote or /remote, render full-screen touch remote shutter
  const isRemoteMode = typeof window !== 'undefined' && (
    window.location.search.includes('mode=remote') ||
    window.location.pathname === '/remote'
  );

  if (isRemoteMode) {
    return <MobileRemoteTrigger />;
  }

  // Theme state: dark studio neutral by default
  const [isDarkMode, setIsDarkMode] = useState<boolean>(true);

  // Automated Process Mode & Target Selector
  const [isAutoMode, setIsAutoMode] = useState<boolean>(false);
  const isAutoModeRef = useRef<boolean>(isAutoMode);

  const [autoTarget, setAutoTarget] = useState<'whatsapp' | 'download'>(() => {
    return (localStorage.getItem('studio_auto_target') as 'whatsapp' | 'download') || 'whatsapp';
  });
  const autoTargetRef = useRef<'whatsapp' | 'download'>(autoTarget);

  useEffect(() => {
    isAutoModeRef.current = isAutoMode;
  }, [isAutoMode]);

  useEffect(() => {
    autoTargetRef.current = autoTarget;
    localStorage.setItem('studio_auto_target', autoTarget);
  }, [autoTarget]);

  // Workflow Stage
  const [currentStage, setCurrentStage] = useState<StudioStage>('capture');

  // Scene Switcher State
  const [activeScene, setActiveScene] = useState<number>(1);

  // Media & Camera States
  const [cameraOn, setCameraOn] = useState<boolean>(true);
  const [micOn, setMicOn] = useState<boolean>(false); // disabled — microphone audio will not be captured
  const [frameOverlayOn, setFrameOverlayOn] = useState<boolean>(false); // disabled — frame overlays removed from UI

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraDevices, setCameraDevices] = useState<CameraDevice[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>(() => {
    return localStorage.getItem('studio_selected_camera') || '';
  });
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Frame Overlay State
  const [selectedFrame, setSelectedFrame] = useState<OverlayFrame>(PRESET_FRAMES[0]);
  const [frameOpacity, setFrameOpacity] = useState<number>(1);
  const [isFrameModalOpen, setIsFrameModalOpen] = useState<boolean>(false);
  const [aspectMode, setAspectMode] = useState<'landscape' | 'portrait' | 'fit'>('fit');

  // Text File Editor State
  const [textContent, setTextContent] = useState<string>('');

  // Music Track State
  const [musicTrack, setMusicTrack] = useState<MusicTrack | null>(null);
  const musicAudioRef = useRef<HTMLAudioElement | null>(null);

  // Recording State
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingTimeSeconds, setRecordingTimeSeconds] = useState<number>(0);
  const [recordedClips, setRecordedClips] = useState<RecordedClip[]>([]);

  // Reverse Video state (always enabled for 14.0s to 18.2s segment for every video)
  const [enableReverse] = useState<boolean>(true);
  const [reverseStart] = useState<number>(14.0);
  const [reverseEnd] = useState<number>(18.2);

  const enableReverseRef = useRef(enableReverse);
  const reverseStartRef = useRef(reverseStart);
  const reverseEndRef = useRef(reverseEnd);

  useEffect(() => {
    enableReverseRef.current = enableReverse;
    reverseStartRef.current = reverseStart;
    reverseEndRef.current = reverseEnd;
  }, [enableReverse, reverseStart, reverseEnd]);

  // Video processing state
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [processingProgress, setProcessingProgress] = useState<number>(0);
  const [processingPhase, setProcessingPhase] = useState<'uploading' | 'processing' | 'encoding' | 'complete' | 'error'>('uploading');
  const [processingStatus, setProcessingStatus] = useState<string>('Uploading video…');
  const [processingError, setProcessingError] = useState<string>('');

  // WhatsApp share state
  const [isWhatsAppModalOpen, setIsWhatsAppModalOpen] = useState<boolean>(false);
  const [whatsAppClip, setWhatsAppClip] = useState<RecordedClip | null>(null);

  // FFSend share state
  const [isFFSendModalOpen, setIsFFSendModalOpen] = useState<boolean>(false);
  const [ffsendClipName, setFFSendClipName] = useState<string>('');
  const [ffsendDownloadUrl, setFFSendDownloadUrl] = useState<string | null>(null);
  const [ffsendQrCodeUrl, setFFSendQrCodeUrl] = useState<string | null>(null);
  const [isFFSendLoading, setIsFFSendLoading] = useState<boolean>(false);
  const [ffsendError, setFFSendError] = useState<string | null>(null);
  const [activeFFSendClip, setActiveFFSendClip] = useState<RecordedClip | null>(null);

  // Phone Remote Shutter Modal state
  const [isRemoteModalOpen, setIsRemoteModalOpen] = useState<boolean>(false);

  const handleUploadFFSend = useCallback(async (clip?: RecordedClip) => {
    setIsFFSendModalOpen(true);
    setIsFFSendLoading(true);
    setFFSendError(null);

    const targetClip = clip || activeFFSendClip || recordedClips[0];
    if (targetClip) {
      setActiveFFSendClip(targetClip);
    }

    const fname = targetClip?.id ? `studio-clip-${targetClip.id}.mp4` : `studio-clip-${Date.now()}.mp4`;
    setFFSendClipName(fname);

    try {
      let videoDataStr: string | null = null;

      // Processed clips store their final MP4 in the data URL while `blob`
      // still refers to the original camera recording. Prefer the final video.
      if (targetClip?.url && targetClip.url.startsWith('data:')) {
        videoDataStr = targetClip.url.split(',')[1] || null;
      } else if (targetClip?.blob) {
        const buf = await targetClip.blob.arrayBuffer();
        let binary = '';
        const bytes = new Uint8Array(buf);
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunkSize)));
        }
        videoDataStr = btoa(binary);
      } else if (targetClip?.url && targetClip.url.startsWith('blob:')) {
        const bRes = await fetch(targetClip.url);
        const blobObj = await bRes.blob();
        const buf = await blobObj.arrayBuffer();
        let binary = '';
        const bytes = new Uint8Array(buf);
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunkSize)));
        }
        videoDataStr = btoa(binary);
      }

      const res = await fetch('/api/ffsend-upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          videoData: videoDataStr,
          filePath: targetClip?.url || '',
          filename: fname,
        }),
      });

      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || 'Failed to upload via ffsend');
      }

      setFFSendDownloadUrl(data.url);
      setFFSendQrCodeUrl(data.qrCode);
      if (data.filename) setFFSendClipName(data.filename);
    } catch (err: any) {
      console.warn('FFSend upload error:', err);
      setFFSendError(err?.message || 'ffsend upload failed');
    } finally {
      setIsFFSendLoading(false);
    }
  }, [activeFFSendClip, recordedClips]);

  // Sync default template on mount
  useEffect(() => {
    if (selectedFrame) {
      syncFrameToOBS(selectedFrame, 0);
    }
  }, [selectedFrame]);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const timerIntervalRef = useRef<number | null>(null);
  // Ref always pointing to the live stream so effects never read a stale closure value
  const streamRef = useRef<MediaStream | null>(null);
  // Ref for selectedDeviceId so scanDevices can read it without being in its dep array
  const selectedDeviceIdRef = useRef<string>(selectedDeviceId);

  // Keep selectedDeviceIdRef & localStorage in sync
  useEffect(() => {
    selectedDeviceIdRef.current = selectedDeviceId;
    if (selectedDeviceId) {
      localStorage.setItem('studio_selected_camera', selectedDeviceId);
    }
  }, [selectedDeviceId]);

  // Apply dark mode class to root document element
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDarkMode]);

  // Enumerate camera devices
  // No deps on selectedDeviceId — uses the ref so this function is stable
  const scanDevices = useCallback(async () => {
    const virtualDevices: CameraDevice[] = [
      { deviceId: 'virtual-grid', label: 'Virtual Studio Grid (Test Pattern)', isVirtual: true },
      { deviceId: 'virtual-radar', label: 'Virtual Signal Matrix (Simulated)', isVirtual: true },
    ];

    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      setCameraDevices(virtualDevices);
      if (!selectedDeviceIdRef.current) setSelectedDeviceId(virtualDevices[0].deviceId);
      return;
    }

    try {
      // First pass: enumerate to check if labels are already available (permission granted before)
      let devices = await navigator.mediaDevices.enumerateDevices();
      const hasLabels = devices.some((d) => d.kind === 'videoinput' && d.label);

      if (!hasLabels) {
        // Browsers suppress labels until permission is granted.
        // Do a quick permission probe so we can read real device labels.
        try {
          const probe = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
          probe.getTracks().forEach((t) => t.stop());
          // Re-enumerate now that permission was granted
          devices = await navigator.mediaDevices.enumerateDevices();
        } catch {
          // User denied — fall through, show generic names below
        }
      }

      const videoInputs = devices
        .filter((d) => d.kind === 'videoinput')
        .map((d, index) => {
          const isCamo = d.label && /camo/i.test(d.label);
          return {
            deviceId: d.deviceId || `webcam-${index}`,
            label: isCamo ? `📱 ${d.label} (Camo Connected)` : (d.label || `Camera ${index + 1}`),
          };
        });

      const combined = [...videoInputs, ...virtualDevices];
      setCameraDevices(combined);

      // Auto-prioritize Camo Camera if connected!
      const camoDevice = videoInputs.find((d) => /camo/i.test(d.label));
      if (camoDevice) {
        // If no device or previously using a virtual test pattern, switch straight to Camo!
        if (!selectedDeviceIdRef.current || selectedDeviceIdRef.current.startsWith('virtual-')) {
          setSelectedDeviceId(camoDevice.deviceId);
        }
      } else if (!selectedDeviceIdRef.current && combined.length > 0) {
        setSelectedDeviceId(combined[0].deviceId);
      }
    } catch {
      setCameraDevices(virtualDevices);
      if (!selectedDeviceIdRef.current) {
        setSelectedDeviceId(virtualDevices[0].deviceId);
      }
    }
  }, []); // stable — no deps needed thanks to the ref

  useEffect(() => {
    scanDevices();

    // Auto-refresh device list when cameras are connected/disconnected (e.g. OBS virtual camera toggled)
    if (navigator.mediaDevices) {
      navigator.mediaDevices.addEventListener('devicechange', scanDevices);
      return () => {
        navigator.mediaDevices.removeEventListener('devicechange', scanDevices);
      };
    }
  }, [scanDevices]);

  // Initialize or switch Camera Stream
  useEffect(() => {
    if (!cameraOn || !selectedDeviceId || selectedDeviceId.startsWith('virtual-')) {
      // Reliably stop the active stream using the ref, not a stale closure
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        setStream(null);
      }
      return;
    }

    let isMounted = true;

    async function initCamera() {
      try {
        setCameraError(null);

        // Stop the previous stream via ref — always current, never stale
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((track) => track.stop());
          streamRef.current = null;
        }

        const isPortrait = aspectMode === 'portrait';
        const constraints: MediaStreamConstraints = {
          video: {
            deviceId: selectedDeviceId ? { exact: selectedDeviceId } : undefined,
            width: isPortrait ? { ideal: 1080, min: 720 } : { ideal: 1920, min: 1280 },
            height: isPortrait ? { ideal: 1920, min: 1080 } : { ideal: 1080, min: 720 },
          },
          audio: micOn,
        };

        const newStream = await navigator.mediaDevices.getUserMedia(constraints);
        if (isMounted) {
          streamRef.current = newStream;
          setStream(newStream);
          // Re-scan to populate device labels now that permission is granted
          // (safe: selectedDeviceIdRef is already set so it won't reset the selection)
          scanDevices();
        } else {
          // Component unmounted before stream was used — clean it up
          newStream.getTracks().forEach((t) => t.stop());
        }
      } catch (err: unknown) {
        if (isMounted) {
          const errMsg = err instanceof Error ? err.message : 'Camera access restricted';
          setCameraError(errMsg);
          streamRef.current = null;
          setStream(null);
        }
      }
    }

    initCamera();

    return () => {
      isMounted = false;
    };
  }, [selectedDeviceId, cameraOn, micOn, scanDevices]);

  // Helper function to stop recording & music cleanly
  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);

    if (musicAudioRef.current) {
      musicAudioRef.current.pause();
      musicAudioRef.current.currentTime = 0;
    }
  }, []);

  // Handle Recording Timer & 30 Second Auto-Stop
  useEffect(() => {
    if (isRecording) {
      setRecordingTimeSeconds(0);
      const startTime = Date.now();
      timerIntervalRef.current = window.setInterval(() => {
        const elapsed = (Date.now() - startTime) / 1000;
        if (elapsed >= 30) {
          setRecordingTimeSeconds(30);
          stopRecording();
        } else {
          setRecordingTimeSeconds(elapsed);
        }
      }, 100);
    } else {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
    }

    return () => {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    };
  }, [isRecording, stopRecording]);

  // Reusable Video Processor for both live camera recordings and uploaded video files
  const processVideoBlob = async (blob: Blob, initialDuration = 30, sourceLabel = 'Camera Recording') => {
    let clipUrl = URL.createObjectURL(blob);
    let isFFmpegProcessed = false;

    // Show processing overlay
    setIsProcessing(true);
    setProcessingProgress(0);
    setProcessingPhase('uploading');
    setProcessingStatus('Uploading video…');
    setProcessingError('');

    try {
      // Step 1: Upload blob and get jobId
      setProcessingProgress(5);
      const uploadRes = await fetch('/api/process-video', {
        method: 'POST',
        body: blob,
      });
      const uploadData = await uploadRes.json();

      if (!uploadData.success || !uploadData.jobId) {
        throw new Error(uploadData.error || 'Upload failed');
      }

      const jobId = uploadData.jobId;
      setProcessingProgress(8);

      // Step 1.5: Upload the original music file (if active)
      if (musicTrack) {
        setProcessingStatus('Uploading music…');
        try {
          const audioRes = await fetch(musicTrack.url);
          const audioAttachment = await audioRes.blob();
          if (audioAttachment && audioAttachment.size > 0) {
            const sTime = musicTrack.startTime || 0;
            const eTime = musicTrack.endTime !== undefined ? musicTrack.endTime : (sTime + 30);
            await fetch(`/api/process-video-audio?jobId=${jobId}&startTime=${sTime}&endTime=${eTime}`, {
              method: 'POST',
              headers: { 'Content-Type': audioAttachment.type || 'audio/mpeg' },
              body: audioAttachment,
            });
            setProcessingStatus('Music merged — processing video…');
          }
        } catch (e) {
          console.warn('Music upload failed, continuing without merge:', e);
        }
      }

      // Step 1.6: If Frame Overlay is selected, burn it directly into the video
      if (selectedFrame && selectedFrame.id !== 'none') {
        setProcessingStatus('Merging frame overlay onto video…');
        try {
          const targetW = aspectMode === 'portrait' ? 1080 : 1920;
          const targetH = aspectMode === 'portrait' ? 1920 : 1080;
          
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          
          if (ctx) {
            ctx.clearRect(0, 0, targetW, targetH);
            const frameBlob = await new Promise<Blob | null>((resolve) => {
              const img = new Image();
              img.crossOrigin = 'anonymous';
              img.onload = () => {
                ctx.drawImage(img, 0, 0, targetW, targetH);
                canvas.toBlob((b) => resolve(b), 'image/png');
              };
              img.onerror = (err) => {
                console.warn('Frame image draw error:', err);
                resolve(null);
              };

              if (selectedFrame.type === 'preset' && selectedFrame.svgContent) {
                // Ensure SVG string is well-formed with dimensions
                let svgStr = selectedFrame.svgContent.trim();
                if (!svgStr.includes('xmlns=')) {
                  svgStr = svgStr.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
                }
                const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
                img.src = URL.createObjectURL(svgBlob);
              } else if (selectedFrame.url) {
                img.src = selectedFrame.url;
              } else {
                resolve(null);
              }
            });

            if (frameBlob && frameBlob.size > 0) {
              await fetch(`/api/process-video-frame?jobId=${jobId}&opacity=${frameOpacity}`, {
                method: 'POST',
                headers: { 'Content-Type': 'image/png' },
                body: frameBlob,
              });
              setProcessingStatus('Frame overlay merged — processing video…');
            }
          }
        } catch (e) {
          console.warn('Frame overlay upload failed, continuing without frame:', e);
        }
      }

      setProcessingProgress(10);
      setProcessingPhase('processing');
      setProcessingStatus('Starting FFmpeg processing…');

      // Step 2: Open SSE stream for progress
      await new Promise<void>((resolve, reject) => {
        const revQuery = enableReverseRef.current
          ? `&enableReverse=true&reverseStart=${reverseStartRef.current}&reverseEnd=${reverseEndRef.current}`
          : '';
        const aspectQuery = `&aspect=${aspectMode}`;
        const evtSource = new EventSource(`/api/process-video-progress?jobId=${jobId}${revQuery}${aspectQuery}`);

        evtSource.addEventListener('progress', (e: MessageEvent) => {
          try {
            const data = JSON.parse(e.data);
            const mappedProgress = 10 + Math.round((data.progress / 100) * 85);
            setProcessingProgress(Math.min(mappedProgress, 100));
            if (data.phase) setProcessingPhase(data.phase as any);
            if (data.status) setProcessingStatus(data.status);
          } catch {
            // ignore parse errors
          }
        });

        evtSource.addEventListener('complete', (e: MessageEvent) => {
          try {
            const data = JSON.parse(e.data);
            if (data.success && data.processedVideo) {
              clipUrl = data.processedVideo;
              isFFmpegProcessed = true;
            }
          } catch {
            // ignore
          }
          evtSource.close();
          resolve();
        });

        evtSource.addEventListener('error', (e: any) => {
          if (e.data) {
            try {
              const data = JSON.parse(e.data);
              reject(new Error(data.error || 'Processing failed'));
            } catch {
              reject(new Error('Processing failed'));
            }
          } else {
            reject(new Error('Connection to processing server lost'));
          }
          evtSource.close();
        });
      });

      setProcessingProgress(100);
      setProcessingPhase('complete');
      setProcessingStatus('Processing complete!');

      await new Promise((r) => setTimeout(r, 1200));
    } catch (e: any) {
      console.warn('FFmpeg video processing error:', e);
      setProcessingPhase('error');
      setProcessingError(e?.message || 'Video processing failed');
      await new Promise((r) => setTimeout(r, 2500));
    }

    setIsProcessing(false);

    const newClip: RecordedClip = {
      id: `clip-${Date.now()}`,
      url: clipUrl,
      blob,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      durationSeconds: Math.round(initialDuration),
      thumbnailUrl: '',
      frameName: isFFmpegProcessed ? 'FFMPEG SPEED RAMP' : (frameOverlayOn ? selectedFrame.name : 'NO FRAME'),
      stageRecorded: isFFmpegProcessed ? `${sourceLabel} + Velocity Ramp` : sourceLabel,
    };

    setRecordedClips((prev) => [newClip, ...prev]);

    if (isAutoModeRef.current) {
      if (autoTargetRef.current === 'whatsapp') {
        setWhatsAppClip(newClip);
        setIsWhatsAppModalOpen(true);
      } else if (autoTargetRef.current === 'download') {
        handleUploadFFSend(newClip);
      }
    }
  };

  // Upload and process external video file
  const handleUploadVideoFile = (file: File) => {
    const tempVideo = document.createElement('video');
    tempVideo.preload = 'metadata';
    const blobUrl = URL.createObjectURL(file);
    tempVideo.src = blobUrl;
    tempVideo.onloadedmetadata = () => {
      URL.revokeObjectURL(blobUrl);
      const dur = tempVideo.duration && !isNaN(tempVideo.duration) && tempVideo.duration > 0 ? tempVideo.duration : 30;
      processVideoBlob(file, dur, 'Imported Video');
    };
    tempVideo.onerror = () => {
      URL.revokeObjectURL(blobUrl);
      processVideoBlob(file, 30, 'Imported Video');
    };
  };

  // Toggle Recording Start / Stop
  const handleToggleRecord = () => {
    if (isRecording) {
      stopRecording();
    } else {
      // Start Recording
      recordedChunksRef.current = [];

      let recordingStream: MediaStream | null = stream;

      if (!recordingStream) {
        const dummyCanvas = document.createElement('canvas');
        dummyCanvas.width = 1280;
        dummyCanvas.height = 720;
        const ctx = dummyCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(0, 0, 1280, 720);
          ctx.fillStyle = '#e2e8f0';
          ctx.font = '24px sans-serif';
          ctx.fillText('STUDIO FRAME RECORDING', 400, 360);
        }
        recordingStream = (dummyCanvas as unknown as { captureStream: (fps: number) => MediaStream }).captureStream(30);
      }

      if (!recordingStream) return;

      const finalTracks: MediaStreamTrack[] = [...recordingStream.getVideoTracks()];

      if (musicAudioRef.current && musicTrack) {
        try {
          const audioEl = musicAudioRef.current;
          audioEl.currentTime = musicTrack.startTime || 0;
          audioEl.play().catch(() => {});
        } catch (e) {
          console.warn('Could not start music at recording start:', e);
        }
      }

      if (stream && stream.getAudioTracks().length > 0) {
        finalTracks.push(...stream.getAudioTracks());
      }

      const finalRecordingStream = new MediaStream(finalTracks);

      try {
        const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
          ? 'video/webm;codecs=vp9'
          : MediaRecorder.isTypeSupported('video/webm')
          ? 'video/webm'
          : 'video/mp4';

        const recorder = new MediaRecorder(finalRecordingStream, { mimeType });
        mediaRecorderRef.current = recorder;

        recorder.ondataavailable = (event) => {
          if (event.data && event.data.size > 0) {
            recordedChunksRef.current.push(event.data);
          }
        };

        recorder.onstop = () => {
          const blob = new Blob(recordedChunksRef.current, { type: mimeType });
          processVideoBlob(blob, recordingTimeSeconds, 'Live Recording');
        };

        recorder.start(250);
        setIsRecording(true);
      } catch (err) {
        console.warn('Failed to initialize MediaRecorder:', err);
        setIsRecording(false);
      }
    }
  };

  // Add snapshot to recorded clips
  const handleTakeSnapshot = (dataUrl: string) => {
    // Convert dataURL to blob
    fetch(dataUrl)
      .then((res) => res.blob())
      .then((blob) => {
        const snapshotUrl = URL.createObjectURL(blob);
        const newClip: RecordedClip = {
          id: `snapshot-${Date.now()}`,
          url: snapshotUrl,
          blob,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          durationSeconds: 0,
          thumbnailUrl: dataUrl,
          frameName: frameOverlayOn ? selectedFrame.name : 'NO FRAME',
          stageRecorded: 'Snapshot',
        };

        setRecordedClips((prev) => [newClip, ...prev]);
        alert('Snapshot captured and added to studio gallery!');
      });
  };

  const handleNextStage = () => {
    if (currentStage === 'capture') setCurrentStage('review');
    else if (currentStage === 'review') setCurrentStage('export');
    else setCurrentStage('capture');
  };

  const handleDeleteClip = (id: string) => {
    setRecordedClips((prev) => prev.filter((c) => c.id !== id));
  };

  const handleClearAllClips = () => {
    if (confirm('Clear all recorded clips from studio session?')) {
      setRecordedClips([]);
    }
  };

  // Handle WhatsApp share
  const handleWhatsAppShare = (clip: RecordedClip) => {
    setWhatsAppClip(clip);
    setIsWhatsAppModalOpen(true);
  };

  // Handle music upload
  const handleMusicUpload = (file: File) => {
    if (musicTrack?.url) {
      URL.revokeObjectURL(musicTrack.url);
    }
    const url = URL.createObjectURL(file);
    
    // Determine audio duration
    const tempAudio = new Audio(url);
    tempAudio.addEventListener('loadedmetadata', () => {
      const dur = tempAudio.duration && !isNaN(tempAudio.duration) && tempAudio.duration > 0
        ? tempAudio.duration
        : 180;
      const initialEnd = Math.min(dur, 30);
      setMusicTrack((prev) => (prev && prev.url === url ? { ...prev, duration: dur, endTime: initialEnd } : prev));
    });

    setMusicTrack({ name: file.name, url, duration: 180, startTime: 0, endTime: 30 });
    if (musicAudioRef.current) {
      musicAudioRef.current.src = url;
      musicAudioRef.current.load();
    }
  };

  const handleUpdateMusicRange = (startTime: number, endTime: number) => {
    setMusicTrack((prev) => (prev ? { ...prev, startTime, endTime } : null));
    if (musicAudioRef.current) {
      musicAudioRef.current.currentTime = startTime;
    }
  };

  const handleRemoveMusic = () => {
    if (musicAudioRef.current) {
      musicAudioRef.current.pause();
      musicAudioRef.current.src = '';
    }
    if (musicTrack?.url) URL.revokeObjectURL(musicTrack.url);
    setMusicTrack(null);
  };

  // Switch Studio Scene Presets (Scene 1, Scene 2, Scene 3, Scene 4)
  const handleSelectScene = useCallback((sceneNum: number) => {
    setActiveScene(sceneNum);

    // Dispatch synthetic key event for key 1, 2, 3, or 4
    try {
      window.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: String(sceneNum),
          code: `Digit${sceneNum}`,
          bubbles: true,
        })
      );
    } catch {
      // ignore
    }

    // Trigger OS-level keypress via backend for external apps like OBS
    fetch(`/api/keypress?key=${sceneNum}`, { method: 'POST' }).catch(console.warn);

    // NOTE: Camera source and video sizing are preserved and NEVER changed when switching scenes!
    if (sceneNum === 1) {
      setCameraOn(true);
      setFrameOverlayOn(false);
    } else if (sceneNum === 2) {
      setCameraOn(true);
      setFrameOverlayOn(false);
    } else if (sceneNum === 3) {
      setCameraOn(true);
      setFrameOverlayOn(false);
    } else if (sceneNum === 4) {
      setCameraOn(true);
      setFrameOverlayOn(false);
    }
  }, []);

  const handleToggleRecordRef = useRef(handleToggleRecord);
  useEffect(() => {
    handleToggleRecordRef.current = handleToggleRecord;
  }, [handleToggleRecord]);

  // Real-time Phone Remote Touch / Camo Trigger SSE listener
  useEffect(() => {
    let evtSource: EventSource | null = null;

    const connectRemoteSSE = () => {
      evtSource = new EventSource('/api/remote/events');

      evtSource.addEventListener('trigger', (e: MessageEvent) => {
        try {
          const data = JSON.parse(e.data);
          if (data.action === 'toggle' || data.action === 'start' || data.action === 'stop') {
            console.log('[Remote] ⚡ Phone Screen Touched -> Triggering Record!');
            handleToggleRecordRef.current();
          } else if (data.action === 'scene' && data.scene) {
            handleSelectScene(data.scene);
          }
        } catch {
          // ignore parse errors
        }
      });

      evtSource.onerror = () => {
        evtSource?.close();
        setTimeout(connectRemoteSSE, 3000);
      };
    };

    connectRemoteSSE();
    return () => {
      if (evtSource) evtSource.close();
    };
  }, [handleSelectScene]);

  // Sync Studio state to phone remotes in real-time
  useEffect(() => {
    fetch('/api/remote/sync-state', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        isRecording,
        recordingTimeSeconds,
        isProcessing,
        processingProgress,
        processingPhase,
        activeScene,
      }),
    }).catch(() => {});
  }, [isRecording, recordingTimeSeconds, isProcessing, processingProgress, processingPhase, activeScene]);

  // Keyboard Hotkeys: Press 1, 2, 3, or 4 to switch scenes, Space for Record
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const targetTag = (e.target as HTMLElement)?.tagName;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(targetTag)) {
        return; // Don't trigger hotkey when user is typing text
      }

      // Spacebar to start/stop recording
      if (e.code === 'Space') {
        e.preventDefault(); // prevent page scroll
        handleToggleRecordRef.current();
        return;
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  return (
    <div className="h-screen w-full bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 transition-colors flex flex-col font-sans selection:bg-zinc-800 selection:text-zinc-100 overflow-hidden">
      
      {/* Studio Header matching APP NAME & horizontal divider in wireframe */}
      <Header
        currentStage={currentStage}
        onSelectStage={setCurrentStage}
        isDarkMode={isDarkMode}
        onToggleTheme={() => setIsDarkMode(!isDarkMode)}
        recordedClipsCount={recordedClips.length}
        isAutoMode={isAutoMode}
        onToggleAutoMode={() => setIsAutoMode(!isAutoMode)}
        autoTarget={autoTarget}
        onChangeAutoTarget={setAutoTarget}
      />

      {/* Main Workspace Body */}
      <main className="flex-1 min-h-0 w-full max-w-[1920px] mx-auto p-4 md:p-6 flex flex-col">
        
        {/* Stage 1: Capture & Frame Workspace (Matches user wireframe layout) */}
        {currentStage === 'capture' && (
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            
            {/* Left Area (8 cols): Video Preview (Matches blue box in wireframe) */}
            <div className="lg:col-span-8 w-full min-h-0 flex flex-col">
              <VideoPreview
                stream={stream}
                cameraOn={cameraOn}
                micOn={micOn}
                frameOverlayOn={frameOverlayOn}
                selectedFrame={selectedFrame}
                frameOpacity={frameOpacity}
                isRecording={isRecording}
                recordingTimeSeconds={recordingTimeSeconds}
                onTakeSnapshot={handleTakeSnapshot}
                cameraError={cameraError}
                selectedDeviceId={selectedDeviceId}
                aspectMode={aspectMode}
                onSelectAspectMode={setAspectMode}
                onToggleRecord={handleToggleRecord}
              />
            </div>

            {/* Right Area (4 cols): Studio Controls Column (Matches right buttons in wireframe) */}
            <div className="lg:col-span-4 w-full min-h-0 flex flex-col overflow-y-auto">
              <ControlsColumn
                isRecording={isRecording}
                onToggleRecord={handleToggleRecord}
                onOpenFrameUpload={() => setIsFrameModalOpen(true)}
                cameraDevices={cameraDevices}
                selectedDeviceId={selectedDeviceId}
                onSelectDevice={setSelectedDeviceId}
                onRefreshDevices={scanDevices}
                cameraOn={cameraOn}
                onToggleCamera={() => setCameraOn(!cameraOn)}
                micOn={micOn}
                onToggleMic={() => setMicOn(!micOn)}
                frameOverlayOn={frameOverlayOn}
                onToggleFrameOverlay={() => setFrameOverlayOn(!frameOverlayOn)}
                selectedFrame={selectedFrame}
                currentStage={currentStage}
                onNextStage={handleNextStage}
                musicTrack={musicTrack}
                onUploadMusic={handleMusicUpload}
                onUpdateMusicRange={handleUpdateMusicRange}
                onRemoveMusic={handleRemoveMusic}
                onUploadVideo={handleUploadVideoFile}
                musicAudioRef={musicAudioRef}
              />
            </div>

          </div>
        )}

        {/* Stage 2: Review & Edit Workspace */}
        {currentStage === 'review' && (
          <StageReview
            clips={recordedClips}
            onSelectStage={setCurrentStage}
            onDeleteClip={handleDeleteClip}
            onWhatsAppShare={handleWhatsAppShare}
          />
        )}

        {/* Stage 3: Export & Gallery Workspace */}
        {currentStage === 'export' && (
          <StageExport
            clips={recordedClips}
            onSelectStage={setCurrentStage}
            onClearAllClips={handleClearAllClips}
            onDeleteClip={handleDeleteClip}
            onWhatsAppShare={handleWhatsAppShare}
            onFFSendShare={handleUploadFFSend}
          />
        )}

      </main>

      {/* Hidden audio element for music playback */}
      <audio ref={musicAudioRef} loop preload="auto" style={{ display: 'none' }} />

      {/* Custom Frame Manager Drawer / Modal */}
      <FrameManagerModal
        isOpen={isFrameModalOpen}
        onClose={() => setIsFrameModalOpen(false)}
        selectedFrame={selectedFrame}
        onSelectFrame={setSelectedFrame}
        onUploadCustomFrame={(newFrame) => {
          setSelectedFrame(newFrame);
          setFrameOverlayOn(true);
        }}
        frameOpacity={frameOpacity}
        onChangeFrameOpacity={setFrameOpacity}
      />

      {/* Video Processing Progress Overlay */}
      <ProcessingOverlay
        isVisible={isProcessing}
        progress={processingProgress}
        statusText={processingStatus}
        phase={processingPhase}
        errorMessage={processingError}
      />

      {/* WhatsApp Share Modal */}
      <WhatsAppShareModal
        isOpen={isWhatsAppModalOpen}
        onClose={() => {
          setIsWhatsAppModalOpen(false);
          setWhatsAppClip(null);
        }}
        clip={whatsAppClip}
        autoQueue={isAutoMode}
      />

      {/* FFSend Cloud Download QR Modal */}
      <FFSendModal
        isOpen={isFFSendModalOpen}
        onClose={() => setIsFFSendModalOpen(false)}
        clipFileName={ffsendClipName}
        downloadUrl={ffsendDownloadUrl}
        qrCodeUrl={ffsendQrCodeUrl}
        isLoading={isFFSendLoading}
        error={ffsendError}
        onRetry={() => handleUploadFFSend(activeFFSendClip || undefined)}
      />

    </div>
  );
}
