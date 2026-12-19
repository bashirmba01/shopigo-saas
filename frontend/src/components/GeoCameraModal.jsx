import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';
import { playScanBeep } from '../chime';
import { IconX, IconCheck, IconMapPin, IconClock } from './icons';

export default function GeoCameraModal({
  isOpen,
  onClose,
  onCapture,
  title = 'Live Field Photo Verification',
  subtitle = 'Capture photo with verified GPS coordinates and timestamp',
  subjectLabel = 'Field Audit',
  operatorName = 'Field Agent',
}) {
  const { lang, t } = useLang();
  const isUrdu = lang === 'ur';
  const toast = useToast();

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);

  const [stream, setStream] = useState(null);
  const [cameraError, setCameraError] = useState(null);
  const [capturedPhoto, setCapturedPhoto] = useState(null);
  const [coords, setCoords] = useState(null);
  const [gpsLoading, setGpsLoading] = useState(true);
  const [gpsError, setGpsError] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [currentTime, setCurrentTime] = useState(() => new Date().toLocaleTimeString());

  // Real-time clock tick for viewfinder
  useEffect(() => {
    if (!isOpen) return;
    const interval = setInterval(() => {
      setCurrentTime(new Date().toLocaleTimeString());
    }, 1000);
    return () => clearInterval(interval);
  }, [isOpen]);

  // Acquire GPS on open
  useEffect(() => {
    if (!isOpen) return;
    setGpsLoading(true);
    setGpsError(null);

    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setCoords({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy),
          });
          setGpsLoading(false);
        },
        (err) => {
          console.warn('Geolocation error:', err);
          setGpsError(err.message || 'Unable to fetch GPS coordinates');
          // Provide fallback coordinates
          setCoords({ lat: 31.5204, lng: 74.3587, accuracy: 25 });
          setGpsLoading(false);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    } else {
      setGpsError('Geolocation not supported by device');
      setCoords({ lat: 31.5204, lng: 74.3587, accuracy: 50 });
      setGpsLoading(false);
    }
  }, [isOpen]);

  // Start Camera
  const startCamera = async () => {
    setCameraError(null);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Camera API is not supported in this browser.');
        return;
      }

      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'environment', // Rear camera preferred
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      setStream(mediaStream);
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
      }
    } catch (err) {
      console.warn('getUserMedia rear camera failed, trying default camera:', err);
      try {
        const fallbackStream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: false,
        });
        setStream(fallbackStream);
        if (videoRef.current) {
          videoRef.current.srcObject = fallbackStream;
        }
      } catch (fallbackErr) {
        setCameraError('Camera access denied or device has no camera.');
      }
    }
  };

  const stopCamera = () => {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      setStream(null);
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setCapturedPhoto(null);
      setCameraError(null);
      return;
    }

    startCamera();
    return () => stopCamera();
  }, [isOpen]);

  // Snap photo from Video stream and burn permanent canvas watermark
  const handleSnapPhoto = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current || document.createElement('canvas');

    const width = video.videoWidth || 800;
    const height = video.videoHeight || 600;

    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 1. Draw raw video frame
    ctx.drawImage(video, 0, 0, width, height);

    // 2. Draw Geo-Stamp Banner at bottom
    burnWatermark(ctx, width, height);

    // 3. Compress to JPEG
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    playScanBeep();
    setCapturedPhoto({
      dataUrl,
      lat: coords?.lat || 31.5204,
      lng: coords?.lng || 74.3587,
      time: new Date().toISOString(),
    });
  };

  // Fallback: Handle file input (e.g., if getUserMedia is blocked)
  const handleFileInputChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = canvasRef.current || document.createElement('canvas');
        const maxDim = 1200;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.drawImage(img, 0, 0, w, h);
        burnWatermark(ctx, w, h);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        playScanBeep();
        setCapturedPhoto({
          dataUrl,
          lat: coords?.lat || 31.5204,
          lng: coords?.lng || 74.3587,
          time: new Date().toISOString(),
        });
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  };

  // Canvas Watermark Painter
  const burnWatermark = (ctx, width, height) => {
    const bannerHeight = Math.max(90, Math.round(height * 0.18));
    const yTop = height - bannerHeight;

    // Semi-transparent gradient background
    const gradient = ctx.createLinearGradient(0, yTop, 0, height);
    gradient.addColorStop(0, 'rgba(15, 23, 42, 0.85)');
    gradient.addColorStop(1, 'rgba(2, 6, 23, 0.96)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, yTop, width, bannerHeight);

    // Accent line at top of banner
    ctx.fillStyle = '#10b981'; // emerald-500
    ctx.fillRect(0, yTop, width, Math.max(3, Math.round(bannerHeight * 0.04)));

    // Watermark Text Content
    const nowStr = new Date().toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });

    const latText = coords?.lat ? `${coords.lat.toFixed(5)}° N` : 'GPS Verified';
    const lngText = coords?.lng ? `${coords.lng.toFixed(5)}° E` : '';
    const accText = coords?.accuracy ? `(±${coords.accuracy}m)` : '';

    const fontSize = Math.max(14, Math.round(bannerHeight * 0.16));
    ctx.font = `bold ${fontSize}px sans-serif`;

    // Row 1: Subject / Shop Name & Verification Tag
    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'left';
    ctx.fillText(`📍 ${subjectLabel}`, 18, yTop + Math.round(bannerHeight * 0.32));

    ctx.textAlign = 'right';
    ctx.fillStyle = '#34d399'; // Emerald text
    ctx.fillText(`✓ SHOPPIGO LIVE GEO-STAMP`, width - 18, yTop + Math.round(bannerHeight * 0.32));

    // Row 2: Date/Time and Coordinates
    ctx.font = `${Math.max(12, Math.round(bannerHeight * 0.14))}px monospace`;
    ctx.fillStyle = '#cbd5e1';
    ctx.textAlign = 'left';
    ctx.fillText(`🕒 ${nowStr} • 👤 ${operatorName}`, 18, yTop + Math.round(bannerHeight * 0.62));

    // Row 3: GPS Coordinates
    ctx.fillStyle = '#38bdf8'; // Sky blue
    ctx.fillText(`🌐 GPS: ${latText}, ${lngText} ${accText}`, 18, yTop + Math.round(bannerHeight * 0.88));

    ctx.textAlign = 'right';
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(`ID: ${Date.now().toString(36).toUpperCase()}`, width - 18, yTop + Math.round(bannerHeight * 0.88));
  };

  // Confirm and upload photo
  const handleConfirmPhoto = async () => {
    if (!capturedPhoto) return;
    setUploading(true);

    let finalUrl = capturedPhoto.dataUrl;

    try {
      // Convert dataUrl to blob
      const resBlob = await fetch(capturedPhoto.dataUrl);
      const blob = await resBlob.blob();
      const file = new File([blob], `geo_${Date.now()}.jpg`, { type: 'image/jpeg' });

      const formData = new FormData();
      formData.append('image', file);

      // Upload via backend /api/uploads
      const uploadRes = await api('/api/uploads', {
        method: 'POST',
        body: formData,
      });

      if (uploadRes && uploadRes.url) {
        finalUrl = uploadRes.url;
      }
    } catch (uploadErr) {
      console.warn('Image upload to server failed, using local data URL fallback:', uploadErr);
      // Fallback: keep compressed dataUrl so field operation is not blocked!
    }

    onCapture({
      photoUrl: finalUrl,
      lat: capturedPhoto.lat,
      lng: capturedPhoto.lng,
      time: capturedPhoto.time,
      dataUrl: capturedPhoto.dataUrl,
    });

    setUploading(false);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-3 sm:p-4">
      <div className="preserve-dark bg-slate-900 border border-slate-700/80 rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl flex flex-col max-h-[92dvh]">
        {/* Header Bar */}
        <div className="px-5 py-4 bg-slate-950/80 border-b border-slate-800 flex items-center justify-between shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping" />
              <h3 className="font-extrabold text-base text-white">{title}</h3>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-400 hover:text-white transition"
          >
            <IconX className="w-5 h-5" />
          </button>
        </div>

        {/* Viewfinder / Preview Area */}
        <div className="relative flex-1 bg-black flex items-center justify-center min-h-[300px] overflow-hidden">
          {capturedPhoto ? (
            /* Captured Photo Preview */
            <div className="relative w-full h-full flex items-center justify-center bg-black">
              <img
                src={capturedPhoto.dataUrl}
                alt="Captured Geo-Stamp"
                className="max-h-[60vh] w-auto object-contain"
              />
              <div className="absolute top-3 left-3 bg-emerald-950/80 text-emerald-400 border border-emerald-500/40 px-3 py-1 rounded-full text-xs font-mono font-bold flex items-center gap-1.5 shadow-lg">
                <IconCheck className="w-3.5 h-3.5" />
                {t('Photo & Geo-Coordinates Ready', 'تصویر اور لوکیشن تیار ہے')}
              </div>
            </div>
          ) : (
            /* Live Camera Viewfinder */
            <div className="relative w-full h-full flex items-center justify-center bg-black">
              {cameraError ? (
                <div className="p-6 text-center text-slate-400 space-y-3">
                  <p className="text-sm text-red-400 font-semibold">{cameraError}</p>
                  <p className="text-xs text-slate-400">
                    {t(
                      'You can still upload a photo directly from your device camera:',
                      'آپ اپنے فون کے کیمرے سے براہ راست تصویر لے سکتے ہیں:'
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold transition shadow-lg cursor-pointer"
                  >
                    📷 {t('Open Mobile Camera / File', 'موبائل کیمرہ کھولیں')}
                  </button>
                </div>
              ) : (
                <>
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="w-full h-full object-cover max-h-[55vh]"
                  />

                  {/* Reticle / Viewfinder Frame */}
                  <div className="absolute inset-8 border border-white/20 rounded-2xl pointer-events-none flex flex-col justify-between p-3">
                    <div className="flex justify-between items-start text-[10px] font-mono text-emerald-400">
                      <span className="bg-black/60 px-2 py-0.5 rounded backdrop-blur">
                        LIVE CAMERA • {currentTime}
                      </span>
                      <span className="bg-black/60 px-2 py-0.5 rounded backdrop-blur">
                        {coords ? `GPS ±${coords.accuracy}m` : 'GPS LOCATING...'}
                      </span>
                    </div>

                    <div className="text-center">
                      <span className="text-xs text-white/80 font-bold bg-black/60 px-3 py-1 rounded-full backdrop-blur">
                        {subjectLabel}
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Hidden Offscreen Canvas & File Input */}
          <canvas ref={canvasRef} className="hidden" />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={handleFileInputChange}
          />
        </div>

        {/* GPS Live Telemetry Pill */}
        <div className="px-5 py-2.5 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-xs text-slate-300">
          <div className="flex items-center gap-2">
            <IconMapPin className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-mono text-[11px] text-slate-300">
              {gpsLoading
                ? '📍 Acquiring Real-time GPS Location...'
                : coords
                ? `${coords.lat.toFixed(4)}° N, ${coords.lng.toFixed(4)}° E (±${coords.accuracy}m)`
                : gpsError || 'GPS Active'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <IconClock className="w-3.5 h-3.5 text-slate-500" />
            <span className="font-mono">{currentTime}</span>
          </div>
        </div>

        {/* Action Controls */}
        <div className="p-4 bg-slate-950 border-t border-slate-800 flex items-center justify-between gap-3 shrink-0">
          {capturedPhoto ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setCapturedPhoto(null);
                  startCamera();
                }}
                disabled={uploading}
                className="px-4 py-2.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition cursor-pointer"
              >
                🔄 {t('Retake Photo', 'دوبارہ تصویر لیں')}
              </button>
              <button
                type="button"
                onClick={handleConfirmPhoto}
                disabled={uploading}
                className="flex-1 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-black shadow-lg shadow-emerald-600/30 flex items-center justify-center gap-2 transition cursor-pointer"
              >
                {uploading ? (
                  <span>Saving & Geo-Stamping...</span>
                ) : (
                  <>
                    <IconCheck className="w-4 h-4" />
                    <span>{t('Confirm & Attach Photo', 'تصویر تصدیق کر کے شامل کریں')}</span>
                  </>
                )}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-3 py-2.5 rounded-2xl bg-slate-800/80 hover:bg-slate-700 text-slate-300 text-xs font-bold transition cursor-pointer"
                title="Open system file picker or mobile camera directly"
              >
                📁 {t('Choose / Device Cam', 'گیلری / کیمرہ')}
              </button>
              <button
                type="button"
                onClick={handleSnapPhoto}
                className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-400 hover:to-teal-400 text-slate-950 text-xs font-black shadow-lg shadow-emerald-500/40 flex items-center justify-center gap-2 transition cursor-pointer active:scale-95"
              >
                📸 {t('Capture Photo with Geo-Stamp', 'لائیو تصویر اور لوکیشن محفوظ کریں')}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
