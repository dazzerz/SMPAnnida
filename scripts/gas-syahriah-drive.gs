/**
 * Google Apps Script Web App — Upload PDF Slip Syahriah Guru ke Google Drive
 *
 * Cara deploy (sekali saja):
 * 1. Buka https://script.google.com -> Proyek Baru -> tempel seluruh isi file ini.
 * 2. Klik Deploy -> New Deployment -> Type: Web app.
 * 3. Execute as: Me (akun Google pemilik folder "Syahriah Guru").
 * 4. Who has access: Anyone.
 * 5. Salin Web App URL (/exec) lalu tempel di menu "Pengaturan Drive" pada halaman Syahriah Guru.
 */

const ROOT_FOLDER_ID = '1_4h8c5ayWeiyFWjwow8zryvmG9WKpIAA'; // Folder induk "Syahriah Guru"

function sanitizeFolderName(name) {
  return String(name || 'Guru')
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'Guru';
}

function getOrCreateTeacherFolder(rootFolder, teacherName) {
  const cleanName = sanitizeFolderName(teacherName);
  const existing = rootFolder.getFoldersByName(cleanName);
  if (existing.hasNext()) {
    return existing.next();
  }
  return rootFolder.createFolder(cleanName);
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const payload = JSON.parse(raw);

    const teacherName = payload.teacherName;
    const fileName = payload.fileName || ('Slip_Syahriah_' + Date.now() + '.pdf');
    const pdfBase64 = payload.pdfBase64;

    if (!teacherName || !pdfBase64) {
      return jsonResponse({ status: 'error', message: 'teacherName dan pdfBase64 wajib diisi.' });
    }

    const rootFolder = DriveApp.getFolderById(ROOT_FOLDER_ID);
    const teacherFolder = getOrCreateTeacherFolder(rootFolder, teacherName);

    // Hapus file lama dengan nama yang sama agar tidak dobel saat re-upload bulan yang sama
    const dupFiles = teacherFolder.getFilesByName(fileName);
    while (dupFiles.hasNext()) {
      dupFiles.next().setTrashed(true);
    }

    const cleanBase64 = pdfBase64.indexOf(',') !== -1 ? pdfBase64.split(',')[1] : pdfBase64;
    const decoded = Utilities.base64Decode(cleanBase64);
    const blob = Utilities.newBlob(decoded, 'application/pdf', fileName);
    const createdFile = teacherFolder.createFile(blob);

    return jsonResponse({
      status: 'success',
      fileId: createdFile.getId(),
      fileName: createdFile.getName(),
      fileUrl: createdFile.getUrl(),
      folderName: teacherFolder.getName(),
      folderUrl: teacherFolder.getUrl(),
    });
  } catch (err) {
    return jsonResponse({
      status: 'error',
      message: err && err.message ? err.message : String(err),
    });
  }
}

function doGet() {
  return jsonResponse({
    status: 'ok',
    service: 'SMP Annida Syahriah Guru Drive Uploader',
    rootFolderId: ROOT_FOLDER_ID,
  });
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
