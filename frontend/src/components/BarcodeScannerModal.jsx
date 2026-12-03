import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, fmtRs } from '../api';
import { Modal, Button } from './ui';
import { useToast } from '../toast';
import { playScanBeep, playSuccessChime, playErrorAlert } from '../chime';

export default function BarcodeScannerModal({ isOpen, onClose }) {
  const navigate = useNavigate();
  const toast = useToast();
  const videoRef = useRef(null);
  const inputRef = useRef(null);
  const [stream, setStream] = useState(null);
  const [scannedCode, setScannedCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [student, setStudent] = useState(null);
  const [cameraError, setCameraError] = useState(null);
  const [isScanning, setIsScanning] = useState(true);

  // Initialize camera when opened
  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setStudent(null);
      setScannedCode('');
      return;
    }

    startCamera();
    setTimeout(() => inputRef.current?.focus(), 200);

    return () => {
      stopCamera();
    };
  }, [isOpen]);

  const startCamera = async () => {
    setCameraError(null);
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Camera API is not supported in this browser.');
        return;
      }

      const mediaStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });

      setStream(mediaStream);
      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
      }

      // Check for BarcodeDetector API
      if ('BarcodeDetector' in window) {
        const detector = new window.BarcodeDetector({
          formats: ['code_128', 'qr_code', 'ean_13', 'code_39'],
        });

        const detectLoop = async () => {
          if (!videoRef.current || !isScanning) return;
          try {
            const barcodes = await detector.detect(videoRef.current);
            if (barcodes.length > 0) {
              const val = barcodes[0].rawValue;
              handleDetectedCode(val);
              return;
            }
          } catch {
            // Frame detection pass error
          }
          if (isOpen && isScanning) {
            requestAnimationFrame(detectLoop);
          }
        };

        requestAnimationFrame(detectLoop);
      }
    } catch (err) {
      setCameraError('Camera access denied or unavailable: ' + err.message);
    }
  };

  const stopCamera = () => {
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      setStream(null);
    }
  };

  const handleDetectedCode = (code) => {
    if (!code) return;
    playScanBeep();
    setScannedCode(code);
    setIsScanning(false);
    lookupStudent(code);
  };

  const lookupStudent = async (code) => {
    setLoading(true);
    setStudent(null);
    try {
      // If code is a full URL (e.g. from QR code like .../parent-portal?adm=ADM-2026-0001), extract admission_no
      let identifier = code.trim();
      if (identifier.includes('?adm=')) {
        identifier = new URL(identifier, window.location.origin).searchParams.get('adm') || identifier;
      }

      const data = await api(`/api/school/parent/lookup?identifier=${encodeURIComponent(identifier)}`);
      setStudent(data.student);
      playSuccessChime();
      toast.success(`Found student: ${data.student.full_name}`);
    } catch (err) {
      playErrorAlert();
      toast.error(err.message || 'Student not found');
    } finally {
      setLoading(false);
    }
  };

  const markQuickAttendance = async (status = 'Present') => {
    if (!student) return;
    try {
      await api('/api/school/attendance', {
        method: 'POST',
        body: {
          classroom_id: student.classroom_id,
          date: new Date().toISOString().slice(0, 10),
          records: [{ student_id: student.id, status }],
        },
      });
      toast.success(`Marked ${status} for ${student.full_name}`);
      onClose();
    } catch (err) {
      toast.error(err.message || 'Failed to mark attendance');
    }
  };

  const openPortal = () => {
    if (!student) return;
    onClose();
    navigate(`/parent-portal?adm=${encodeURIComponent(student.admission_no)}`);
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="📷 Scan Student Barcode / QR Code (بارکوڈ اسکینر)" size="md">
      <div className="space-y-4">
        {/* Camera Viewport */}
        <div className="relative w-full h-56 bg-black rounded-2xl overflow-hidden flex items-center justify-center border border-line dark:border-white/10 shadow-inner">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover"
          />

          {/* Scanner Overlay Guide */}
          <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center">
            <div className="w-48 h-32 border-2 border-dashed border-emerald-400 rounded-xl relative shadow-2xl">
              <div className="absolute inset-x-0 top-1/2 h-0.5 bg-red-500/80 animate-pulse" />
            </div>
            <span className="text-[11px] font-bold text-white bg-black/60 px-3 py-1 rounded-full mt-2 backdrop-blur-sm">
              Align Barcode or QR inside frame
            </span>
          </div>

          {cameraError && (
            <div className="absolute inset-0 bg-gray-900/90 flex flex-col items-center justify-center p-4 text-center">
              <span className="text-2xl mb-1">📷</span>
              <p className="text-xs text-red-400 font-semibold">{cameraError}</p>
              <p className="text-[11px] text-gray-400 mt-1">Use the barcode input below for USB or manual entry.</p>
            </div>
          )}
        </div>

        {/* Manual Barcode / USB Scanner Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (scannedCode) lookupStudent(scannedCode);
          }}
          className="flex items-center gap-2"
        >
          <input
            ref={inputRef}
            type="text"
            value={scannedCode}
            onChange={(e) => setScannedCode(e.target.value)}
            placeholder="Scan with barcode gun or type Admission No..."
            className="input text-sm flex-1 font-mono"
          />
          <Button type="submit" disabled={loading || !scannedCode} className="shrink-0 bg-emerald-600 hover:bg-emerald-700 text-white">
            {loading ? 'Searching...' : 'Lookup'}
          </Button>
        </form>

        {/* Student Result Card */}
        {student && (
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-3 animate-fade-in">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-emerald-600 text-white font-bold grid place-items-center text-lg">
                  {student.full_name.charAt(0)}
                </div>
                <div>
                  <h4 className="font-extrabold text-sm text-gray-900 dark:text-gray-100">{student.full_name}</h4>
                  <p className="text-xs text-muted">
                    {student.class_name} • Roll #{student.roll_no || '—'} • Adm: {student.admission_no}
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
                Active
              </span>
            </div>

            {/* Quick Actions */}
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-emerald-500/20">
              <button
                type="button"
                onClick={() => markQuickAttendance('Present')}
                className="py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-sm"
              >
                ✅ Mark Present
              </button>
              <button
                type="button"
                onClick={() => markQuickAttendance('Late')}
                className="py-2 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition shadow-sm"
              >
                ⏰ Mark Late
              </button>
              <button
                type="button"
                onClick={openPortal}
                className="py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition shadow-sm"
              >
                🌐 Open Portal
              </button>
            </div>
          </div>
        )}

        <div className="flex justify-end pt-2">
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  );
}
