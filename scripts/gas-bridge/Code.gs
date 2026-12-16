/**
 * Google Apps Script Bridge for Meeting Room Booking System
 * - Uploads compressed images (payment slips & table layouts) into Google Drive subfolders (`slips/`, `layouts/`)
 * - Sends 2-stage confirmation/approval emails via MailApp
 *
 * Script Properties required:
 *   BRIDGE_SECRET          - Random shared secret matching Cloudflare secret GAS_BRIDGE_SECRET
 *   DRIVE_ROOT_FOLDER_ID   - Optional override (defaults to 1HEWe7rFte4NFopKH2YnhbAvewZljWyNP)
 */

var DEFAULT_ROOT_FOLDER_ID = '1HEWe7rFte4NFopKH2YnhbAvewZljWyNP';
var ALLOWED_FOLDERS = { slips: true, layouts: true };
var ALLOWED_MIME_TYPES = {
  'image/webp': true,
  'image/jpeg': true,
  'image/png': true,
};
var MAX_BASE64_LENGTH = 3000000; // ~2.2 MB binary

function jsonResponse(payload) {
  return ContentService
    .createTextOutput(JSON.stringify(payload))
    .setMimeType(ContentService.MimeType.JSON);
}

function getConfig_() {
  var props = PropertiesService.getScriptProperties();
  return {
    secret: props.getProperty('BRIDGE_SECRET') || '',
    rootFolderId: props.getProperty('DRIVE_ROOT_FOLDER_ID') || DEFAULT_ROOT_FOLDER_ID,
  };
}

function getOrCreateSubfolder_(rootFolderId, subfolderName) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var root = DriveApp.getFolderById(rootFolderId);
    var it = root.getFoldersByName(subfolderName);
    if (it.hasNext()) {
      return it.next();
    }
    return root.createFolder(subfolderName);
  } finally {
    lock.releaseLock();
  }
}

function sanitizeFilename_(name) {
  var cleaned = String(name || 'image.webp')
    .replace(/[\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 120);
  return cleaned || 'image.webp';
}

function handleUploadImage_(body, config) {
  var folderName = String(body.folder || '');
  if (!ALLOWED_FOLDERS[folderName]) {
    return jsonResponse({ ok: false, error: 'Invalid folder name' });
  }
  var mimeType = String(body.mimeType || '');
  if (!ALLOWED_MIME_TYPES[mimeType]) {
    return jsonResponse({ ok: false, error: 'Unsupported image MIME type' });
  }
  var base64 = String(body.base64 || '');
  if (!base64 || base64.length > MAX_BASE64_LENGTH) {
    return jsonResponse({ ok: false, error: 'Image payload missing or exceeds limit' });
  }

  var bytes = Utilities.base64Decode(base64);
  var filename = sanitizeFilename_(body.filename);
  var blob = Utilities.newBlob(bytes, mimeType, filename);

  var folder = getOrCreateSubfolder_(config.rootFolderId, folderName);
  var file = folder.createFile(blob);
  // Allow viewing via direct link in Admin dashboard and MariaDB-portable URLs
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  var fileId = file.getId();
  return jsonResponse({
    ok: true,
    fileId: fileId,
    fileUrl: 'https://lh3.googleusercontent.com/d/' + fileId,
    viewUrl: 'https://drive.google.com/file/d/' + fileId + '/view',
    name: file.getName(),
  });
}

function handleSendEmail_(body) {
  var to = String(body.to || '').trim();
  var subject = String(body.subject || '').trim();
  var htmlBody = String(body.htmlBody || '');
  var textBody = String(body.textBody || '');
  if (!to || !subject || (!htmlBody && !textBody)) {
    return jsonResponse({ ok: false, error: 'Missing to, subject, or body' });
  }

  var remaining = MailApp.getRemainingDailyQuota();
  if (remaining <= 0) {
    return jsonResponse({ ok: false, error: 'Daily MailApp quota exhausted' });
  }

  MailApp.sendEmail({
    to: to,
    subject: subject,
    body: textBody || subject,
    htmlBody: htmlBody || undefined,
    name: String(body.senderName || 'ระบบจองห้องประชุม ม.สวนดุสิต ศูนย์ลำปาง'),
  });

  return jsonResponse({
    ok: true,
    remainingQuota: Math.max(0, remaining - 1),
  });
}

function doGet() {
  return jsonResponse({
    ok: true,
    service: 'meeting-room-gas-bridge',
    message: 'Bridge is online. Use HTTP POST with BRIDGE_SECRET.',
  });
}

function doPost(e) {
  try {
    var config = getConfig_();
    if (!config.secret) {
      return jsonResponse({ ok: false, error: 'BRIDGE_SECRET is not configured in Script Properties' });
    }

    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var body = JSON.parse(raw);
    if (!body || body.secret !== config.secret) {
      return jsonResponse({ ok: false, error: 'Unauthorized' });
    }

    if (body.action === 'ping') {
      return jsonResponse({
        ok: true,
        remainingQuota: MailApp.getRemainingDailyQuota(),
        rootFolderId: config.rootFolderId,
      });
    }
    if (body.action === 'upload_image') {
      return handleUploadImage_(body, config);
    }
    if (body.action === 'send_email') {
      return handleSendEmail_(body);
    }

    return jsonResponse({ ok: false, error: 'Unknown action' });
  } catch (err) {
    Logger.log('doPost error: ' + err);
    return jsonResponse({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}
