import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crosshair,
  Radio,
  Square,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useLiveCamera } from '../context/LiveCameraContext';
import { BoardCalibration } from '../types';
import { formatHitLabel } from '../utils/liveSession';
import {
  confidenceForMappedHit,
  mapPointToHit,
} from '../utils/vision/boardMap';
import { DartDetector, rgbaToGray } from '../utils/vision/dartDetect';
import { clientToContainedPoint } from '../utils/vision/videoCoords';
import { Button } from './Button';

type CalibStep = 'center' | 'outer' | 'sector20' | 'done';
type MarkPoint = { x: number; y: number };

const ZOOM_MIN = 1;
const ZOOM_MAX = 4;
const clampZoom = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));

export const CameraCompanionScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const {
    liveSession,
    role,
    loading,
    error,
    joinSession,
    endSession,
    setCalibration,
    setCameraOnline,
    proposeHit,
    clearError,
  } = useLiveCamera();

  const [pairInput, setPairInput] = useState('');
  const [streamError, setStreamError] = useState<string | null>(null);
  const [watching, setWatching] = useState(false);
  const [calibStep, setCalibStep] = useState<CalibStep>('center');
  const [draftCal, setDraftCal] = useState<Partial<BoardCalibration>>({});
  const [statusText, setStatusText] = useState('Idle');
  const [debugText, setDebugText] = useState('');
  const [lastLocalLabel, setLastLocalLabel] = useState<string | null>(null);
  const [lastTip, setLastTip] = useState<{ x: number; y: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [hwZoomSupported, setHwZoomSupported] = useState(false);
  const [markPoint, setMarkPoint] = useState<MarkPoint | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const detectorRef = useRef(new DartDetector());
  const calRef = useRef<BoardCalibration | null>(null);
  const pendingBlockRef = useRef(false);
  const proposeHitRef = useRef(proposeHit);
  const statusTickRef = useRef(0);
  const lastTipRef = useRef<{ x: number; y: number } | null>(null);
  const pinchRef = useRef<{ startDist: number; startZoom: number } | null>(null);
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const zoomRef = useRef(zoom);

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  useEffect(() => {
    proposeHitRef.current = proposeHit;
  }, [proposeHit]);

  const isCameraRole = role === 'camera' && liveSession && liveSession.status !== 'ended';

  useEffect(() => {
    if (liveSession?.calibration) {
      calRef.current = liveSession.calibration;
      setDraftCal(liveSession.calibration);
      setCalibStep('done');
    }
  }, [liveSession?.calibration]);

  useEffect(() => {
    pendingBlockRef.current = liveSession?.proposal?.status === 'pending';
  }, [liveSession?.proposal?.status]);

  useEffect(() => {
    if (liveSession?.lastAck) {
      setStatusText(`Scorer: ${liveSession.lastAck.status}`);
    }
  }, [liveSession?.lastAck]);

  const applyHardwareZoom = useCallback(async (nextZoom: number) => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const caps = track.getCapabilities?.() as MediaTrackCapabilities & { zoom?: { min: number; max: number } };
    if (!caps?.zoom) return;
    const { min, max } = caps.zoom;
    const mapped = min + ((nextZoom - ZOOM_MIN) / (ZOOM_MAX - ZOOM_MIN)) * (max - min);
    try {
      await track.applyConstraints({ advanced: [{ zoom: mapped } as MediaTrackConstraintSet] });
    } catch {
      /* device may reject mid-stream */
    }
  }, []);

  const updateZoom = useCallback(
    (next: number) => {
      const z = clampZoom(next);
      setZoom(z);
      if (z <= 1.01) setPan({ x: 0, y: 0 });
      void applyHardwareZoom(z);
    },
    [applyHardwareZoom]
  );

  const stopCamera = useCallback(async () => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setWatching(false);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setHwZoomSupported(false);
    detectorRef.current.reset();
    try {
      await setCameraOnline(false);
    } catch {
      /* ignore */
    }
  }, [setCameraOnline]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  const drawOverlay = useCallback((cal: Partial<BoardCalibration>) => {
    const overlay = overlayRef.current;
    const video = videoRef.current;
    if (!overlay || !video) return;
    const w = video.videoWidth || overlay.clientWidth;
    const h = video.videoHeight || overlay.clientHeight;
    if (!w || !h) return;
    if (overlay.width !== w) overlay.width = w;
    if (overlay.height !== h) overlay.height = h;
    const ctx = overlay.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, w, h);

    if (cal.cx != null && cal.cy != null) {
      ctx.strokeStyle = 'rgba(34,197,94,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cal.cx, cal.cy, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cal.cx - 12, cal.cy);
      ctx.lineTo(cal.cx + 12, cal.cy);
      ctx.moveTo(cal.cx, cal.cy - 12);
      ctx.lineTo(cal.cx, cal.cy + 12);
      ctx.stroke();
    }
    if (cal.cx != null && cal.cy != null && cal.outerRadius != null) {
      ctx.strokeStyle = 'rgba(56,189,248,0.85)';
      ctx.beginPath();
      ctx.arc(cal.cx, cal.cy, cal.outerRadius, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (
      cal.cx != null &&
      cal.cy != null &&
      cal.outerRadius != null &&
      cal.sector20Angle != null
    ) {
      // sector20Angle: from top clockwise → canvas angle from +x (CCW): angle - PI/2
      const canvasAng = cal.sector20Angle - Math.PI / 2;
      const x2 = cal.cx + Math.cos(canvasAng) * cal.outerRadius;
      const y2 = cal.cy + Math.sin(canvasAng) * cal.outerRadius;
      ctx.strokeStyle = 'rgba(250,204,21,0.95)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cal.cx, cal.cy);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(250,204,21,0.95)';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('20', x2 + 4, y2);
    }

    const tip = lastTipRef.current;
    if (tip) {
      ctx.strokeStyle = 'rgba(239,68,68,0.95)';
      ctx.fillStyle = 'rgba(239,68,68,0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }, []);

  useEffect(() => {
    drawOverlay(draftCal);
  }, [draftCal, drawOverlay, watching, lastTip]);

  const startCamera = async () => {
    setStreamError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      });
      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      const caps = track?.getCapabilities?.() as MediaTrackCapabilities & { zoom?: { min: number; max: number } };
      setHwZoomSupported(!!caps?.zoom);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      await setCameraOnline(true);
      setWatching(true);
      setStatusText('Camera ready — calibrate if needed');
    } catch (e: any) {
      setStreamError(e?.message ?? 'Camera permission denied');
    }
  };

  const onViewportTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      pinchRef.current = { startDist: Math.hypot(dx, dy), startZoom: zoomRef.current };
      dragRef.current = null;
      return;
    }
    if (e.touches.length === 1 && zoomRef.current > 1.01) {
      dragRef.current = {
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        panX: pan.x,
        panY: pan.y,
      };
    }
  };

  const onViewportTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchRef.current) {
      e.preventDefault();
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const ratio = dist / Math.max(pinchRef.current.startDist, 1);
      updateZoom(pinchRef.current.startZoom * ratio);
      return;
    }
    if (e.touches.length === 1 && dragRef.current && zoomRef.current > 1.01) {
      const dx = e.touches[0].clientX - dragRef.current.x;
      const dy = e.touches[0].clientY - dragRef.current.y;
      setPan({ x: dragRef.current.panX + dx, y: dragRef.current.panY + dy });
    }
  };

  const onViewportTouchEnd = () => {
    if (pinchRef.current && zoomRef.current <= 1.01) setPan({ x: 0, y: 0 });
    pinchRef.current = null;
    dragRef.current = null;
  };

  useEffect(() => {
    if (!watching || calibStep !== 'done' || !calRef.current) return;

    let cancelled = false;

    const tick = () => {
      if (cancelled) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      const cal = calRef.current;
      if (!video || !canvas || !cal || video.readyState < 2) {
        rafRef.current = requestAnimationFrame(tick);
        return;
      }

      const w = video.videoWidth;
      const h = video.videoHeight;
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        rafRef.current = requestAnimationFrame(tick);
        return;
      }

      ctx.drawImage(video, 0, 0, w, h);
      const gray = rgbaToGray(ctx.getImageData(0, 0, w, h));
      const detection = detectorRef.current.push(gray, cal.cx, cal.cy);
      const dbg = detectorRef.current.getDebug();

      statusTickRef.current += 1;
      if (statusTickRef.current % 8 === 0) {
        setDebugText(
          `${dbg.phase} · motion ${dbg.frameDelta} · boardΔ ${dbg.baselineDelta}`
        );
        drawOverlay(cal);
      }

      if (detection && !pendingBlockRef.current) {
        lastTipRef.current = { x: detection.x, y: detection.y };
        setLastTip({ x: detection.x, y: detection.y });
        const mapped = mapPointToHit(detection.x, detection.y, cal);
        const confidence = confidenceForMappedHit(mapped);
        const hit = {
          value: mapped.value,
          multiplier: mapped.multiplier,
          isBull: mapped.isBull,
        };
        const label = formatHitLabel(hit);
        setLastLocalLabel(label);
        setStatusText(`Detected ${label} — sending…`);
        drawOverlay(cal);
        void proposeHitRef.current(hit, confidence, { x: detection.x, y: detection.y }).then((ok) => {
          setStatusText(
            ok
              ? `Proposed ${label} — confirm on scorer`
              : `Detected ${label} but send failed (rules/network?)`
          );
        });
      }

      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [watching, calibStep, drawOverlay]);

  const sampleCrosshairPoint = useCallback((): MarkPoint | null => {
    const overlay = overlayRef.current;
    const video = videoRef.current;
    const viewport = viewportRef.current;
    if (!overlay || !video || !viewport) return null;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return null;
    if (overlay.width !== vw) overlay.width = vw;
    if (overlay.height !== vh) overlay.height = vh;

    const vrect = viewport.getBoundingClientRect();
    const cx = vrect.left + vrect.width / 2;
    const cy = vrect.top + vrect.height / 2;
    return clientToContainedPoint(cx, cy, overlay.getBoundingClientRect(), vw, vh);
  }, []);

  const applyMarkPoint = useCallback(
    (point: MarkPoint) => {
      setMarkPoint(point);
      setDraftCal((prev) => {
        if (calibStep === 'center') {
          const next = { ...prev, cx: point.x, cy: point.y };
          drawOverlay(next);
          return next;
        }
        if (calibStep === 'outer' && prev.cx != null && prev.cy != null) {
          const next = {
            ...prev,
            outerRadius: Math.hypot(point.x - prev.cx, point.y - prev.cy),
          };
          drawOverlay(next);
          return next;
        }
        if (
          calibStep === 'sector20' &&
          prev.cx != null &&
          prev.cy != null &&
          prev.outerRadius != null
        ) {
          let sector20Angle = Math.atan2(point.x - prev.cx, -(point.y - prev.cy));
          if (sector20Angle < 0) sector20Angle += Math.PI * 2;
          const next = { ...prev, sector20Angle };
          drawOverlay(next);
          return next;
        }
        return prev;
      });
    },
    [calibStep, drawOverlay]
  );

  const markAtCrosshair = () => {
    const point = sampleCrosshairPoint();
    if (!point) {
      setStatusText('Point is outside the video — pan/zoom so the target is under the crosshair');
      return;
    }
    applyMarkPoint(point);
    setStatusText('Marked — nudge if needed, then Confirm');
  };

  const nudgeMark = (dx: number, dy: number) => {
    if (!markPoint) return;
    applyMarkPoint({ x: markPoint.x + dx, y: markPoint.y + dy });
  };

  const confirmCalibStep = async () => {
    if (calibStep === 'center') {
      if (draftCal.cx == null || draftCal.cy == null) {
        setStatusText('Mark the bull center first');
        return;
      }
      setMarkPoint(null);
      setCalibStep('outer');
      setStatusText('Zoom to the outer double ring, put it under the crosshair, then Mark');
      return;
    }
    if (calibStep === 'outer') {
      if (draftCal.outerRadius == null || draftCal.outerRadius < 10) {
        setStatusText('Mark a point on the outer double ring first');
        return;
      }
      setMarkPoint(null);
      setCalibStep('sector20');
      setStatusText('Put the middle of the 20 under the crosshair, then Mark');
      return;
    }
    if (calibStep !== 'sector20') return;
    if (
      draftCal.cx == null ||
      draftCal.cy == null ||
      draftCal.outerRadius == null ||
      draftCal.sector20Angle == null
    ) {
      setStatusText('Mark the 20 segment first');
      return;
    }

    const calibration: BoardCalibration = {
      cx: draftCal.cx,
      cy: draftCal.cy,
      outerRadius: draftCal.outerRadius,
      sector20Angle: draftCal.sector20Angle,
    };
    setDraftCal(calibration);
    calRef.current = calibration;
    setMarkPoint(null);
    setCalibStep('done');
    drawOverlay(calibration);
    await setCalibration(calibration);
    detectorRef.current.setBaseline(
      (() => {
        const canvas = canvasRef.current;
        const video = videoRef.current;
        if (!canvas || !video) return { width: 1, height: 1, data: new Uint8ClampedArray(1) };
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return { width: 1, height: 1, data: new Uint8ClampedArray(1) };
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0);
        return rgbaToGray(ctx.getImageData(0, 0, canvas.width, canvas.height));
      })()
    );
    setStatusText('Calibrated — watching for darts');
  };

  const simulatePropose = async (
    value: number,
    multiplier: 1 | 2 | 3,
    isBull: boolean
  ) => {
    const ok = await proposeHit({ value, multiplier, isBull }, 0.99);
    if (ok) setLastLocalLabel(formatHitLabel({ value, multiplier, isBull }));
  };

  // --- Join UI ---
  if (!isCameraRole) {
    return (
      <div className="max-w-lg mx-auto p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold font-[Roboto_Slab] text-slate-900 dark:text-slate-50 flex items-center gap-2">
            <Camera className="text-green-600" /> Camera companion
          </h1>
          <Button variant="ghost" size="sm" onClick={onBack}>
            Back
          </Button>
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Sign in on this phone, then enter the pair code shown on the scoring device.
        </p>
        <div className="flex gap-2">
          <input
            value={pairInput}
            onChange={(e) => {
              clearError();
              setPairInput(e.target.value.toUpperCase());
            }}
            placeholder="PAIR CODE"
            className="flex-1 font-mono tracking-widest text-center text-lg uppercase rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2"
            maxLength={8}
          />
          <Button disabled={loading} onClick={() => joinSession(pairInput)}>
            Join
          </Button>
        </div>
        {error && <p className="text-sm text-red-500">{error}</p>}
        {liveSession && role === 'host' && (
          <p className="text-sm text-amber-600">
            This device is the scoring host for code {liveSession.pairCode}. Open Camera companion
            on the stand phone and join with that code — or disconnect first.
          </p>
        )}
      </div>
    );
  }

  const stepHint =
    calibStep === 'center'
      ? '1/3 · Zoom/pan so the bull is under the red crosshair, then Mark'
      : calibStep === 'outer'
        ? '2/3 · Put any point on the outer double ring under the crosshair, then Mark'
        : calibStep === 'sector20'
          ? '3/3 · Put the middle of the 20 under the crosshair, then Mark'
          : 'Calibrated';

  return (
    <div className="flex flex-col h-full max-w-3xl mx-auto p-2 sm:p-4 gap-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-bold font-[Roboto_Slab] flex items-center gap-2">
            <Radio size={18} className="text-green-600" />
            Companion · {liveSession.pairCode}
          </h1>
          <p className="text-xs text-slate-500">{statusText}</p>
          {debugText && (
            <p className="text-[11px] font-mono text-slate-400">{debugText}</p>
          )}
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={onBack}>
            Lobby
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={async () => {
              await stopCamera();
              await endSession();
              onBack();
            }}
          >
            Leave
          </Button>
        </div>
      </div>

      <div
        ref={viewportRef}
        className="relative rounded-lg overflow-hidden bg-black aspect-[4/3] border border-slate-800 touch-none"
        onTouchStart={onViewportTouchStart}
        onTouchMove={onViewportTouchMove}
        onTouchEnd={onViewportTouchEnd}
        onTouchCancel={onViewportTouchEnd}
      >
        <div
          className="absolute inset-0"
          style={{
            // Hardware zoom changes the feed; CSS zoom is always available as digital zoom / pan.
            transform: hwZoomSupported
              ? undefined
              : `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
          }}
        >
          <video
            ref={videoRef}
            playsInline
            muted
            className="absolute inset-0 w-full h-full object-contain"
          />
          <canvas ref={canvasRef} className="hidden" />
          <canvas
            ref={overlayRef}
            className="absolute inset-0 w-full h-full object-contain pointer-events-none"
          />
        </div>
        {watching && calibStep !== 'done' && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
            <div className="relative">
              <div className="absolute left-1/2 top-1/2 h-10 w-10 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-red-500/90" />
              <div className="absolute left-1/2 top-1/2 h-0.5 w-14 -translate-x-1/2 -translate-y-1/2 bg-red-500/90" />
              <div className="absolute left-1/2 top-1/2 h-14 w-0.5 -translate-x-1/2 -translate-y-1/2 bg-red-500/90" />
            </div>
          </div>
        )}
        {!watching && (
          <div className="absolute inset-0 flex items-center justify-center bg-slate-950/80 z-20">
            <Button onClick={startCamera}>
              <Camera size={16} className="mr-2" /> Open camera
            </Button>
          </div>
        )}
      </div>

      {watching && (
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="ghost"
            aria-label="Zoom out"
            onClick={() => updateZoom(zoom - 0.25)}
            disabled={zoom <= ZOOM_MIN}
          >
            <ZoomOut size={16} />
          </Button>
          <input
            type="range"
            min={ZOOM_MIN}
            max={ZOOM_MAX}
            step={0.05}
            value={zoom}
            onChange={(e) => updateZoom(Number(e.target.value))}
            className="flex-1 accent-green-600"
            aria-label="Camera zoom"
          />
          <Button
            size="sm"
            variant="ghost"
            aria-label="Zoom in"
            onClick={() => updateZoom(zoom + 0.25)}
            disabled={zoom >= ZOOM_MAX}
          >
            <ZoomIn size={16} />
          </Button>
          <span className="w-12 text-right text-xs font-mono text-slate-500">{zoom.toFixed(2)}x</span>
        </div>
      )}
      {watching && (
        <p className="text-[11px] text-slate-400 -mt-2">
          {hwZoomSupported
            ? 'Hardware zoom supported — use the slider (or pinch).'
            : 'Pinch or use the slider to zoom; drag to pan when zoomed.'}
        </p>
      )}

      {streamError && <p className="text-sm text-red-500">{streamError}</p>}

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Crosshair size={16} className="text-slate-400" />
        <span className="text-slate-600 dark:text-slate-300">{stepHint}</span>
        {calibStep === 'done' && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setCalibStep('center');
              setDraftCal({});
              setMarkPoint(null);
              calRef.current = null;
              detectorRef.current.reset();
              setStatusText('Recalibrating — put bull under crosshair, then Mark');
            }}
          >
            Recalibrate
          </Button>
        )}
        {watching && (
          <Button size="sm" variant="ghost" onClick={stopCamera}>
            <Square size={14} className="mr-1" /> Stop camera
          </Button>
        )}
        {lastLocalLabel && (
          <span className="ml-auto font-mono text-slate-500">Last: {lastLocalLabel}</span>
        )}
      </div>

      {watching && calibStep !== 'done' && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 p-3 space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button size="lg" className="flex-1 min-w-[8rem]" onClick={markAtCrosshair}>
              <Crosshair size={16} className="mr-2" /> Mark
            </Button>
            <Button
              size="lg"
              variant="primary"
              className="flex-1 min-w-[8rem]"
              disabled={!markPoint}
              onClick={() => void confirmCalibStep()}
            >
              Confirm {calibStep === 'sector20' ? '& finish' : '& next'}
            </Button>
          </div>
          {markPoint && (
            <div className="flex items-center justify-center gap-1">
              <span className="text-xs text-slate-500 mr-2">Nudge</span>
              <div className="grid grid-cols-3 gap-1 w-36">
                <span />
                <Button size="sm" variant="outline" aria-label="Nudge up" onClick={() => nudgeMark(0, -3)}>
                  <ChevronUp size={16} />
                </Button>
                <span />
                <Button size="sm" variant="outline" aria-label="Nudge left" onClick={() => nudgeMark(-3, 0)}>
                  <ChevronLeft size={16} />
                </Button>
                <Button size="sm" variant="ghost" disabled className="opacity-40 text-[10px] font-mono">
                  3px
                </Button>
                <Button size="sm" variant="outline" aria-label="Nudge right" onClick={() => nudgeMark(3, 0)}>
                  <ChevronRight size={16} />
                </Button>
                <span />
                <Button size="sm" variant="outline" aria-label="Nudge down" onClick={() => nudgeMark(0, 3)}>
                  <ChevronDown size={16} />
                </Button>
                <span />
              </div>
            </div>
          )}
        </div>
      )}

      {liveSession.proposal?.status === 'pending' && (
        <div className="rounded-md bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 px-3 py-2 text-sm">
          Waiting for scorer to confirm{' '}
          <strong className="font-mono">{formatHitLabel(liveSession.proposal)}</strong>
        </div>
      )}

      <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-3">
        <div className="text-xs font-medium text-slate-500 mb-2">Simulate propose (no CV)</div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => simulatePropose(20, 3, false)}>
            T20
          </Button>
          <Button size="sm" variant="outline" onClick={() => simulatePropose(20, 1, false)}>
            S20
          </Button>
          <Button size="sm" variant="outline" onClick={() => simulatePropose(16, 2, false)}>
            D16
          </Button>
          <Button size="sm" variant="outline" onClick={() => simulatePropose(25, 2, true)}>
            Bull
          </Button>
          <Button size="sm" variant="outline" onClick={() => simulatePropose(0, 1, false)}>
            Miss
          </Button>
        </div>
      </div>
    </div>
  );
};
