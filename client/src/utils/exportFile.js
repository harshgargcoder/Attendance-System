import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/**
 * On Android & iOS (Capacitor native): writes the file to Cache and opens
 * the native "Open with / Share" chooser.
 * On Desktop Web: triggers a standard browser download.
 */
export async function shareOrDownloadFile(blob, filename, title = filename) {
  if (Capacitor.isNativePlatform()) {
    const base64Data = await blobToBase64(blob);
    const saved = await Filesystem.writeFile({
      path: filename,
      data: base64Data,
      directory: Directory.Cache,
      recursive: true,
    });
    await Share.share({
      title,
      url: saved.uri,
      dialogTitle: `Open ${filename} with`,
    });
    return 'shared';
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1500);
  return 'downloaded';
}

/**
 * Returns exact status colors matching AttendanceCalendar.jsx
 * for both PDF (jsPDF RGB arrays) and Excel (xlsx-js-style hex strings).
 */
export function getAttendanceStatusStyle(rawValue) {
  const val = String(rawValue ?? '').trim().toUpperCase();
  if (!val) return null;
  if (val === 'P' || val === 'PRESENT' || /^\+\d/.test(val)) {
    return {
      bgHex: 'ECFDF5',
      fgHex: '064E3B',
      bgRgb: [236, 253, 245],
      fgRgb: [6, 78, 59],
    };
  }
  if (val === 'HD' || val === 'HALF_DAY' || val === 'HALF DAY' || /^-\d/.test(val)) {
    return {
      bgHex: 'FFFBEB',
      fgHex: '78350F',
      bgRgb: [255, 251, 235],
      fgRgb: [120, 53, 15],
    };
  }
  if (val === 'A' || val === 'ABSENT') {
    return {
      bgHex: 'FFF1F2',
      fgHex: '881337',
      bgRgb: [255, 241, 242],
      fgRgb: [136, 19, 55],
    };
  }
  if (val === 'L' || val === 'V' || val === 'LEAVE' || val === 'ON LEAVE') {
    return {
      bgHex: 'EEF2FF',
      fgHex: '312E81',
      bgRgb: [238, 242, 255],
      fgRgb: [49, 46, 129],
    };
  }
  if (val === 'H' || val === 'HOLIDAY' || val === 'FESTIVAL') {
    return {
      bgHex: 'FAF5FF',
      fgHex: '581C87',
      bgRgb: [250, 245, 255],
      fgRgb: [88, 28, 135],
    };
  }
  if (val === 'W' || val === 'WEEKOFF' || val === 'WEEK OFF') {
    return {
      bgHex: 'F1F5F9',
      fgHex: '334155',
      bgRgb: [241, 245, 249],
      fgRgb: [51, 65, 85],
    };
  }
  return null;
}

/**
 * Generates a real .pdf file using jsPDF + autoTable and triggers
 * native "Open with" on mobile or download on desktop.
 */
export async function exportPdfTable({ title, subtitle = '', columns, rows, filename, statusColumns }) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFontSize(15);
  doc.setTextColor(67, 56, 202);
  doc.text(title, 40, 40);
  if (subtitle) {
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(subtitle, 40, 58);
  }
  const colorCols = new Set(
    Array.isArray(statusColumns)
      ? statusColumns
      : columns
          .map((c, idx) => (String(c || '').trim().toLowerCase() === 'status' ? idx : -1))
          .filter((idx) => idx >= 0)
  );
  const isWideTable = columns.length > 15;
  autoTable(doc, {
    startY: subtitle ? 72 : 56,
    margin: isWideTable ? { left: 16, right: 16 } : { left: 40, right: 40 },
    head: [columns],
    body: rows,
    styles: isWideTable
      ? { fontSize: 6, cellPadding: 2.2, halign: 'center', valign: 'middle' }
      : { fontSize: 8.5, cellPadding: 5 },
    headStyles: { fillColor: [79, 70, 229], textColor: 255, fontStyle: 'bold', halign: isWideTable ? 'center' : 'left' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: isWideTable ? { 1: { halign: 'left' }, 2: { halign: 'left' } } : undefined,
    didParseCell: (data) => {
      if (data.section === 'body' && colorCols.has(data.column.index)) {
        const st = getAttendanceStatusStyle(data.cell.raw);
        if (st) {
          data.cell.styles.fillColor = st.bgRgb;
          data.cell.styles.textColor = st.fgRgb;
          data.cell.styles.fontStyle = 'bold';
        }
      }
    },
  });
  const pdfBlob = doc.output('blob');
  await shareOrDownloadFile(pdfBlob, filename, title);
}

export function isMobileWebView() {
  if (typeof window === 'undefined') return false;
  return Boolean(
    Capacitor.isNativePlatform() || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
  );
}
