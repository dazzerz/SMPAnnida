// =========================================================================
// GOOGLE APPS SCRIPT (GAS) AUTO-FOLDER ROUTER - SMP ANNIDA E-LEARNING
// Hierarki Folder Otomatis: /Materi/[Mata Pelajaran]/[Kelas]
// Keamanan: Verifikasi JWT Supabase + RBAC + Isolasi Folder /Materi
// =========================================================================
// KONFIGURASI WAJIB di Apps Script -> Project Settings -> Script Properties:
//   SUPABASE_URL      = https://vxrgezyfxzynpucuomci.supabase.co
//   SUPABASE_ANON_KEY = <VITE_SUPABASE_ANON_KEY dari .env.production>
// =========================================================================

var MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

/**
 * Fungsi Pengujian / Inisialisasi Manual dari Editor (Bisa di-klik "Jalankan")
 * Berfungsi untuk memicu otorisasi izin Drive dan membuat folder awal secara langsung.
 */
function testInitFolders() {
  var rootFolder = getOrCreateFolder(DriveApp, "Materi");
  var subjects = ["Matematika", "IPA", "IPS", "PAI", "Bahasa Indonesia", "Bahasa Inggris", "Bahasa Arab", "PJOK", "Informatika", "Seni Budaya", "PKn", "Tahfidz"];
  var classes = ["Kelas 7", "Kelas 8", "Kelas 9"];

  subjects.forEach(function(sub) {
    var subFolder = getOrCreateFolder(rootFolder, sub);
    classes.forEach(function(cls) {
      getOrCreateFolder(subFolder, cls);
    });
  });

  Logger.log("Struktur folder /Materi/[Mata Pelajaran]/[Kelas 7, 8, 9] berhasil dibuat lengkap di Google Drive!");
}

/**
 * Helper mencari subfolder atau membuatnya jika belum ada
 * @param {GoogleAppsScript.Drive.Folder|GoogleAppsScript.Drive.DriveApp} parent
 * @param {string} folderName
 * @returns {GoogleAppsScript.Drive.Folder}
 */
function getOrCreateFolder(parent, folderName) {
  var p = parent || DriveApp;
  var folders = p.getFoldersByName(folderName);
  return folders.hasNext() ? folders.next() : p.createFolder(folderName);
}

/**
 * Helper sanitasi nama folder agar aman dari karakter kontrol / traversal
 */
function sanitizeFolderName(name, fallback) {
  var cleaned = String(name || "")
    .replace(/[\\/:*?"<>|\x00-\x1F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned ? cleaned.substring(0, 64) : fallback;
}

/**
 * Helper mengekstrak ID Google Drive dari raw ID maupun link URL
 * @param {string} input
 * @returns {string|null}
 */
function extractDriveId(input) {
  if (!input) return null;
  var str = String(input).trim();
  var match = str.match(/[-\w]{25,}/);
  return match ? match[0] : null;
}

/**
 * Ambil folder root /Materi yang dipin (via Script Properties MATERI_ROOT_FOLDER_ID,
 * atau fallback strictly ke folder "Materi" milik deployer di My Drive root yang tidak di-trash).
 */
function getPinnedMateriRootFolder(createIfMissing) {
  var props = PropertiesService.getScriptProperties();
  var pinnedId = (props.getProperty("MATERI_ROOT_FOLDER_ID") || "").trim();
  if (pinnedId) {
    var pinned = DriveApp.getFolderById(pinnedId);
    if (pinned.isTrashed()) {
      throw new Error("Server misconfigured: folder MATERI_ROOT_FOLDER_ID berada di Sampah.");
    }
    return pinned;
  }

  var myRoot = DriveApp.getRootFolder();
  var ownerEmail = Session.getEffectiveUser().getEmail();
  var folders = myRoot.getFoldersByName("Materi");
  while (folders.hasNext()) {
    var f = folders.next();
    if (f.isTrashed()) continue;
    var fOwner = f.getOwner();
    if (!ownerEmail || (fOwner && fOwner.getEmail() === ownerEmail)) {
      return f;
    }
  }

  if (createIfMissing) {
    return myRoot.createFolder("Materi");
  }
  return null;
}

/**
 * Pastikan berkas berada di dalam pohon folder /Materi yang dipin (mencegah baca/hapus file Drive lain)
 */
function isFileInsideMateriRoot(file) {
  if (!file || file.isTrashed()) return false;
  var materiRoot = getPinnedMateriRootFolder(false);
  if (!materiRoot) return false;
  var materiRootId = materiRoot.getId();

  var queue = [];
  var parents = file.getParents();
  while (parents.hasNext()) {
    queue.push({ folder: parents.next(), depth: 1 });
  }

  var visited = {};
  while (queue.length > 0) {
    var current = queue.shift();
    var fid = current.folder.getId();
    if (fid === materiRootId) return true;
    if (visited[fid] || current.depth >= 5) continue;
    visited[fid] = true;

    var upper = current.folder.getParents();
    while (upper.hasNext()) {
      queue.push({ folder: upper.next(), depth: current.depth + 1 });
    }
  }
  return false;
}

/**
 * Verifikasi JWT Supabase dan (opsional) role pengguna via Supabase Auth & RPC get_my_role
 */
function verifySupabaseAuth(accessToken, allowedRoles) {
  if (!accessToken || typeof accessToken !== "string" || accessToken.trim().length < 20) {
    throw new Error("Unauthorized: token autentikasi tidak ditemukan.");
  }

  var props = PropertiesService.getScriptProperties();
  var supabaseUrl = (props.getProperty("SUPABASE_URL") || "").trim().replace(/\/+$/, "");
  var supabaseAnonKey = (props.getProperty("SUPABASE_ANON_KEY") || "").trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error("Server misconfigured: SUPABASE_URL dan SUPABASE_ANON_KEY belum diset di Script Properties.");
  }

  var token = accessToken.trim();
  var userRes = UrlFetchApp.fetch(supabaseUrl + "/auth/v1/user", {
    method: "get",
    headers: {
      "apikey": supabaseAnonKey,
      "Authorization": "Bearer " + token
    },
    muteHttpExceptions: true
  });

  if (userRes.getResponseCode() !== 200) {
    throw new Error("Unauthorized: sesi Supabase tidak valid atau kedaluwarsa.");
  }

  var userObj = JSON.parse(userRes.getContentText() || "{}");
  if (!userObj || !userObj.id) {
    throw new Error("Unauthorized: identitas pengguna tidak valid.");
  }

  if (allowedRoles && allowedRoles.length > 0) {
    var roleRes = UrlFetchApp.fetch(supabaseUrl + "/rest/v1/rpc/get_my_role", {
      method: "post",
      contentType: "application/json",
      payload: "{}",
      headers: {
        "apikey": supabaseAnonKey,
        "Authorization": "Bearer " + token
      },
      muteHttpExceptions: true
    });

    if (roleRes.getResponseCode() !== 200) {
      throw new Error("Forbidden: gagal memverifikasi role pengguna.");
    }

    var role = JSON.parse(roleRes.getContentText() || "null");
    if (allowedRoles.indexOf(role) === -1) {
      throw new Error("Forbidden: role Anda tidak diizinkan melakukan aksi ini.");
    }
  }

  return userObj;
}

/**
 * Web App POST Endpoint: Menerima payload terautentikasi untuk baca/unggah/hapus materi
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      throw new Error("Payload kosong atau format request tidak valid.");
    }

    var data = JSON.parse(e.postData.contents);

    // =========================================================================
    // 0. GET HTML ACTION: Baca isi teks berkas HTML di dalam /Materi (wajib login)
    // =========================================================================
    if (data.action === "getHtml") {
      verifySupabaseAuth(data.accessToken, null);
      var targetId = extractDriveId(data.fileId || data.fileUrl);

      if (!targetId) {
        throw new Error("ID atau URL berkas Google Drive tidak valid.");
      }

      var htmlFile = DriveApp.getFileById(targetId);
      if (!isFileInsideMateriRoot(htmlFile)) {
        throw new Error("Forbidden: berkas berada di luar folder /Materi.");
      }

      var fMime = String(htmlFile.getMimeType() || "").toLowerCase();
      var fName = String(htmlFile.getName() || "");
      if (fMime.indexOf("html") === -1 && !/\.(html|htm)$/i.test(fName)) {
        throw new Error("Forbidden: hanya berkas HTML yang diizinkan untuk aksi getHtml.");
      }

      var htmlContent = htmlFile.getBlob().getDataAsString("UTF-8");
      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        fileId: targetId,
        fileName: fName,
        html: htmlContent
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // =========================================================================
    // 1. DELETE ACTION: Hapus Berkas di dalam /Materi (khusus admin/teacher)
    // =========================================================================
    if (data.action === "delete") {
      verifySupabaseAuth(data.accessToken, ["admin", "teacher"]);
      var delTargetId = extractDriveId(data.fileId || data.fileUrl);

      if (!delTargetId) {
        throw new Error("ID atau URL berkas Google Drive tidak valid untuk dihapus.");
      }

      var fileToTrash = DriveApp.getFileById(delTargetId);
      if (!isFileInsideMateriRoot(fileToTrash)) {
        throw new Error("Forbidden: hanya berkas di dalam folder /Materi yang boleh dihapus.");
      }

      fileToTrash.setTrashed(true);
      return ContentService.createTextOutput(JSON.stringify({
        status: "success",
        action: "delete",
        fileId: delTargetId,
        message: "Berkas berhasil dipindahkan ke Sampah Google Drive."
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // =========================================================================
    // 2. UPLOAD ACTION: Unggah Berkas & Auto-Folder Routing (khusus admin/teacher)
    // =========================================================================
    verifySupabaseAuth(data.accessToken, ["admin", "teacher"]);

    var filename = sanitizeFolderName(data.filename, "Materi_" + new Date().getTime());
    var mimeType = data.mimeType || "application/octet-stream";
    var base64 = data.base64;
    var subject = sanitizeFolderName(data.subject, "Umum");
    var className = sanitizeFolderName(data.className, "Semua");

    if (!base64 || typeof base64 !== "string") {
      throw new Error("Data base64 berkas tidak ditemukan.");
    }

    var decoded = Utilities.base64Decode(base64);
    if (decoded.length > MAX_UPLOAD_BYTES) {
      throw new Error("Ukuran berkas melebihi batas maksimal 15 MB.");
    }

    var blob = Utilities.newBlob(decoded, mimeType, filename);

    // Format kelas (misal "7A" -> "Kelas 7", "8B" -> "Kelas 8")
    var digitMatch = className.match(/\d+/);
    var classFolderName = digitMatch ? ("Kelas " + digitMatch[0]) : ("Kelas " + className);

    // Auto-Folder Routing Beruntun: /Materi/[Mata Pelajaran]/[Kelas]
    var rootFolder = getPinnedMateriRootFolder(true);
    var subjectFolder = getOrCreateFolder(rootFolder, subject);
    var classFolder = getOrCreateFolder(subjectFolder, classFolderName);

    var file = classFolder.createFile(blob);

    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (shareErr) {}

    var fileId = file.getId();
    var viewUrl = file.getUrl();
    var downloadUrl = file.getDownloadUrl ? file.getDownloadUrl() : ("https://drive.google.com/uc?export=download&id=" + fileId);
    var embedUrl = "https://drive.google.com/file/d/" + fileId + "/preview";

    var response = {
      status: "success",
      fileId: fileId,
      fileName: filename,
      folderPath: "/Materi/" + subject + "/" + classFolderName,
      viewUrl: viewUrl,
      downloadUrl: downloadUrl,
      embedUrl: embedUrl,
      uploadedAt: new Date().toISOString()
    };

    return ContentService.createTextOutput(JSON.stringify(response))
      .setMimeType(ContentService.MimeType.JSON);

  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "error",
      message: err.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Web App GET Endpoint: Health check only (getHtml dipindah ke POST terautentikasi)
 */
function doGet() {
  return ContentService.createTextOutput(JSON.stringify({
    status: "active",
    service: "SMP Annida Google Drive Material Auto-Router",
    version: "2.0.0",
    auth: "supabase-jwt-required"
  })).setMimeType(ContentService.MimeType.JSON);
}
