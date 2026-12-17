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
 * Generates a real .pdf file using jsPDF + autoTable and triggers
 * native "Open with" on mobile or download on desktop.
 */
export async function exportPdfTable({ title, subtitle = '', columns, rows, filename }) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  doc.setFontSize(15);
  doc.setTextColor(67, 56, 202);
  doc.text(title, 40, 40);
  if (subtitle) {
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(subtitle, 40, 58);
  }
  autoTable(doc, {
    startY: subtitle ? 72 : 56,
    head: [columns],
    body: rows,
    styles: { fontSize: 8.5, cellPadding: 5 },
    headStyles: { fillColor: [79, 70, 229], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [248, 250, 252] },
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
