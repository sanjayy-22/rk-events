import { OverlayFrame } from '../types';

export const PRESET_FRAMES: OverlayFrame[] = [
  {
    id: 'viewfinder',
    name: 'Studio Viewfinder',
    type: 'preset',
    opacity: 0.85,
    svgContent: `
      <svg width="100%" height="100%" viewBox="0 0 1000 562.5" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <!-- Corner Crosshairs -->
        <path d="M 40 80 L 40 40 L 80 40" stroke="#f8fafc" stroke-width="3" fill="none" opacity="0.8"/>
        <path d="M 960 80 L 960 40 L 920 40" stroke="#f8fafc" stroke-width="3" fill="none" opacity="0.8"/>
        <path d="M 40 482.5 L 40 522.5 L 80 522.5" stroke="#f8fafc" stroke-width="3" fill="none" opacity="0.8"/>
        <path d="M 960 482.5 L 960 522.5 L 920 522.5" stroke="#f8fafc" stroke-width="3" fill="none" opacity="0.8"/>
        <!-- Center Target Reticle -->
        <circle cx="500" cy="281.25" r="30" stroke="#e2e8f0" stroke-width="1.5" fill="none" opacity="0.3" stroke-dasharray="4 4"/>
        <line x1="480" y1="281.25" x2="520" y2="281.25" stroke="#e2e8f0" stroke-width="1.5" opacity="0.5"/>
        <line x1="500" y1="261.25" x2="500" y2="301.25" stroke="#e2e8f0" stroke-width="1.5" opacity="0.5"/>
        <!-- Frame Rule Lines -->
        <rect x="50" y="50" width="900" height="462.5" stroke="#94a3b8" stroke-width="1" fill="none" opacity="0.25" stroke-dasharray="8 8"/>
      </svg>
    `
  },
  {
    id: 'cinematic',
    name: 'Cinematic Letterbox (2.35:1)',
    type: 'preset',
    opacity: 0.95,
    svgContent: `
      <svg width="100%" height="100%" viewBox="0 0 1000 562.5" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <!-- Top Matte -->
        <rect x="0" y="0" width="1000" height="68" fill="#09090b" opacity="0.95"/>
        <!-- Bottom Matte -->
        <rect x="0" y="494.5" width="1000" height="68" fill="#09090b" opacity="0.95"/>
        <!-- Matte Accent Border -->
        <line x1="0" y1="68" x2="1000" y2="68" stroke="#334155" stroke-width="1" opacity="0.6"/>
        <line x1="0" y1="494.5" x2="1000" y2="494.5" stroke="#334155" stroke-width="1" opacity="0.6"/>
      </svg>
    `
  },
  {
    id: 'minimal-border',
    name: 'Monochrome Studio Border',
    type: 'preset',
    opacity: 0.9,
    svgContent: `
      <svg width="100%" height="100%" viewBox="0 0 1000 562.5" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="24" y="24" width="952" height="514.5" rx="16" stroke="#475569" stroke-width="2" fill="none" opacity="0.6"/>
        <rect x="36" y="36" width="928" height="490.5" rx="12" stroke="#94a3b8" stroke-width="1" fill="none" stroke-dasharray="6 6" opacity="0.3"/>
        <text x="50" y="65" font-family="monospace" font-size="14" fill="#cbd5e1" letter-spacing="3" opacity="0.7">STUDIO // 4K RAW</text>
      </svg>
    `
  },
  {
    id: 'polaroid',
    name: 'Classic Card Frame',
    type: 'preset',
    opacity: 1,
    svgContent: `
      <svg width="100%" height="100%" viewBox="0 0 1000 562.5" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <!-- Outer Card Mask cutout -->
        <path d="M 0 0 L 1000 0 L 1000 562.5 L 0 562.5 Z M 60 40 L 940 40 L 940 470 L 60 470 Z" fill="#1e293b" fill-rule="evenodd" opacity="0.92"/>
        <rect x="60" y="40" width="880" height="430" stroke="#475569" stroke-width="2" fill="none"/>
        <text x="500" y="520" text-anchor="middle" font-family="sans-serif" font-weight="500" font-size="16" fill="#94a3b8" letter-spacing="4">FRAME STUDIO CAPTURE</text>
      </svg>
    `
  },
  {
    id: 'hud-overlay',
    name: 'Tech Telemetry HUD',
    type: 'preset',
    opacity: 0.85,
    svgContent: `
      <svg width="100%" height="100%" viewBox="0 0 1000 562.5" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
        <!-- Top Left Telemetry -->
        <text x="40" y="50" font-family="monospace" font-size="13" fill="#e2e8f0" opacity="0.8">FPS: 60.0 | RES: 1080P</text>
        <text x="40" y="70" font-family="monospace" font-size="11" fill="#94a3b8" opacity="0.6">CODEC: PRORES 422 HQ</text>

        <!-- Top Right Battery & Mic Level -->
        <text x="960" y="50" text-anchor="end" font-family="monospace" font-size="13" fill="#e2e8f0" opacity="0.8">BAT: 98% [||||||||--]</text>
        <text x="960" y="70" text-anchor="end" font-family="monospace" font-size="11" fill="#94a3b8" opacity="0.6">AUDIO: -12dB STEREO</text>

        <!-- Rule of Thirds subtle lines -->
        <line x1="333" y1="0" x2="333" y2="562.5" stroke="#64748b" stroke-width="1" opacity="0.15" stroke-dasharray="4 4"/>
        <line x1="666" y1="0" x2="666" y2="562.5" stroke="#64748b" stroke-width="1" opacity="0.15" stroke-dasharray="4 4"/>
        <line x1="0" y1="187.5" x2="1000" y2="187.5" stroke="#64748b" stroke-width="1" opacity="0.15" stroke-dasharray="4 4"/>
        <line x1="0" y1="375" x2="1000" y2="375" stroke="#64748b" stroke-width="1" opacity="0.15" stroke-dasharray="4 4"/>
      </svg>
    `
  },
  {
    id: 'none',
    name: 'Clean (No Frame)',
    type: 'preset',
    opacity: 0,
    svgContent: ''
  }
];
