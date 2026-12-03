import React, { useRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import BarcodeSVG from './BarcodeSVG';
import { Modal, Button } from './ui';

export default function StudentIdCardModal({ isOpen, onClose, student, schoolName = 'جامعہ و اسکول اکیڈمی' }) {
  const printRef = useRef(null);

  if (!isOpen || !student) return null;

  const portalUrl = `${window.location.origin}/parent-portal?adm=${encodeURIComponent(student.admission_no || '')}`;

  const handlePrint = () => {
    window.print();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Student Digital ID Card (شناختی کارڈ)" size="md">
      <div className="space-y-6">
        {/* Printable Card Area */}
        <div id="student-card-print-area" ref={printRef} className="flex flex-col items-center justify-center p-2">
          {/* Front Side */}
          <div className="w-[340px] h-[520px] rounded-2xl bg-gradient-to-br from-emerald-700 via-emerald-800 to-teal-950 text-white shadow-2xl p-5 relative flex flex-col justify-between overflow-hidden border border-emerald-500/30">
            {/* Watermark Pattern */}
            <div className="absolute -right-12 -top-12 w-48 h-48 rounded-full bg-white/5 pointer-events-none blur-xl" />
            <div className="absolute -left-12 -bottom-12 w-48 h-48 rounded-full bg-emerald-400/10 pointer-events-none blur-xl" />

            {/* Header */}
            <div className="text-center space-y-1 relative z-10 border-b border-white/20 pb-3">
              <div className="w-10 h-10 mx-auto rounded-xl bg-white/15 border border-white/30 grid place-items-center text-xl shadow-inner">
                🎓
              </div>
              <h3 className="font-extrabold text-sm tracking-wide font-urdu">{schoolName}</h3>
              <p className="text-[10px] text-emerald-200 uppercase tracking-widest font-semibold">
                Student Identity Card • تعلیمی کارڈ
              </p>
            </div>

            {/* Photo & Basic Details */}
            <div className="flex flex-col items-center text-center space-y-2 relative z-10 my-auto">
              <div className="w-24 h-24 rounded-full border-4 border-white/80 bg-white/20 overflow-hidden shadow-lg grid place-items-center">
                {student.photo_url ? (
                  <img src={student.photo_url} alt={student.full_name} className="w-full h-full object-cover" />
                ) : (
                  <span className="text-4xl text-white/90">👤</span>
                )}
              </div>
              <div>
                <h4 className="font-extrabold text-lg text-white leading-snug">{student.full_name}</h4>
                {student.full_name_ur && (
                  <p className="font-urdu text-sm text-emerald-200">{student.full_name_ur}</p>
                )}
              </div>
              <span className="px-3 py-1 rounded-full bg-white/20 text-emerald-100 text-xs font-bold border border-white/30">
                Class: {student.class_name || student.classroom_id || 'Primary'} {student.class_section ? `(${student.class_section})` : ''}
              </span>
            </div>

            {/* Student Metadata Grid */}
            <div className="bg-black/25 backdrop-blur-md rounded-xl p-3 text-xs space-y-1.5 border border-white/15 relative z-10">
              <div className="flex justify-between">
                <span className="text-emerald-200/80">Admission No:</span>
                <span className="font-mono font-bold text-white">{student.admission_no}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-emerald-200/80">Roll Number:</span>
                <span className="font-mono font-bold text-white">{student.roll_no || '—'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-emerald-200/80">Father's Name:</span>
                <span className="font-medium text-white">{student.father_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-emerald-200/80">Emergency Phone:</span>
                <span className="font-mono text-emerald-300">{student.guardian_phone || student.whatsapp || '—'}</span>
              </div>
            </div>

            {/* Barcode & QR Code Section */}
            <div className="bg-white rounded-xl p-2.5 flex items-center justify-between shadow-inner relative z-10 text-gray-900 mt-2">
              <div className="flex flex-col items-start pe-2">
                <BarcodeSVG value={student.admission_no} height={32} barWidth={1.4} showText={true} />
              </div>
              <div className="border-s border-gray-200 ps-2 flex flex-col items-center">
                <QRCodeSVG value={portalUrl} size={48} level="M" />
                <span className="text-[8px] font-bold text-gray-500 mt-0.5">Live Portal</span>
              </div>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-between pt-2 border-t border-line dark:border-white/10">
          <span className="text-xs text-muted">
            Includes Code128 Barcode & QR for instant portal access
          </span>
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
            <Button variant="primary" onClick={handlePrint} className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
              🖨️ Print ID Card
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
