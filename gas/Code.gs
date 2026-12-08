/**
 * 15D WINGS — GAS MAIL RELAY v2
 *
 * Primary delivery: GmailApp, executed by the configured Google account.
 * Initial From identity: ops@15dwings.com.ng ONLY.
 *
 * Deployment requirements:
 * 1. Deploy as a Web App, executing as the account that owns the approved alias.
 * 2. Store GAS_HMAC_SECRET in Script Properties (never in source or request logs).
 * 3. Confirm ops@15dwings.com.ng is returned by GmailApp.getAliases().
 * 4. Restrict access operationally to the Worker relay. The HMAC is the authorization.
 *
 * Request envelope:
 * {
 *   "timestamp": "<unix milliseconds>",
 *   "nonce": "<unique random string>",
 *   "payload": "<exact JSON string of the mail request>",
 *   "signature": "<hex HMAC-SHA256(timestamp + newline + nonce + newline + payload)>"
 * }
 *
 * The Worker is responsible for Supabase JWT validation, mission authorization,
 * recipient association, owner CC/BCC resolution, HTML sanitization, sender policy,
 * rate limits, and durable idempotency. GAS independently verifies the signed request,
 * alias availability, basic payload shape, quota, and short-lived replay/idempotency.
 * The Worker database remains the durable idempotency authority; Apps Script Cache is
 * only a secondary duplicate-send guard and may evict entries.
 */

var CONFIG = {
  FROM_ADDRESS: 'ops@15dwings.com.ng',
  FROM_NAME: '15D Wings',
  MAX_CLOCK_SKEW_MS: 5 * 60 * 1000,
  MAX_HTML_CHARS: 180000,
  MAX_TEXT_CHARS: 90000,
  MAX_SUBJECT_CHARS: 240,
  MAX_ATTACHMENT_BYTES: 8 * 1024 * 1024,
  MIN_QUOTA_RESERVE: 5,
  IDEMPOTENCY_PREFIX: 'mail_idem_',
  NONCE_PREFIX: 'mail_nonce_'
};

function doGet() {
  return jsonOutput({
    status: 'active',
    service: '15D Wings Mail Relay',
    version: '2.0',
    sender: CONFIG.FROM_ADDRESS
  });
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var rawEnvelope = e && e.postData && e.postData.contents;
    if (!rawEnvelope || rawEnvelope.length > 12000000) {
      return jsonOutput({ result: 'rejected', code: 'INVALID_ENVELOPE' });
    }

    var envelope = JSON.parse(rawEnvelope);
    verifyEnvelope_(envelope);

    var payload = JSON.parse(envelope.payload);
    validatePayload_(payload);

    // Lock covers replay/idempotency check and send initiation.
    lock.waitLock(20000);
    var cache = CacheService.getScriptCache();
    var idemKey = CONFIG.IDEMPOTENCY_PREFIX + safeKey_(payload.request_id);
    var existing = cache.get(idemKey);
    if (existing) {
      lock.releaseLock();
      return jsonOutput(JSON.parse(existing));
    }

    var nonceKey = CONFIG.NONCE_PREFIX + safeKey_(envelope.nonce);
    if (cache.get(nonceKey)) {
      lock.releaseLock();
      return jsonOutput({ result: 'rejected', code: 'REPLAYED_NONCE' });
    }
    cache.put(nonceKey, String(Date.now()), 600);

    var aliases = GmailApp.getAliases().map(function (a) { return a.toLowerCase(); });
    if (aliases.indexOf(CONFIG.FROM_ADDRESS.toLowerCase()) === -1) {
      lock.releaseLock();
      return jsonOutput({ result: 'rejected', code: 'SENDER_ALIAS_NOT_CONFIGURED' });
    }

    var recipientCount = payload.to.length + payload.cc.length + payload.bcc.length;
    var remaining = MailApp.getRemainingDailyQuota();
    if (remaining < recipientCount + CONFIG.MIN_QUOTA_RESERVE) {
      lock.releaseLock();
      return jsonOutput({
        result: 'deferred',
        code: 'DAILY_QUOTA_RESERVE',
        remainingQuota: remaining
      });
    }

    var options = {
      htmlBody: payload.html_body,
      name: CONFIG.FROM_NAME,
      from: CONFIG.FROM_ADDRESS
    };
    if (payload.cc.length) options.cc = payload.cc.join(',');
    if (payload.bcc.length) options.bcc = payload.bcc.join(',');
    if (payload.reply_to) options.replyTo = payload.reply_to;
    if (payload.attachments && payload.attachments.length) {
      options.attachments = payload.attachments.map(decodeAttachment_);
    }
    if (payload.inline_images && Object.keys(payload.inline_images).length) {
      options.inlineImages = decodeInlineImages_(payload.inline_images);
    }

    // One provider call for To + CC + BCC. The broker's account copy is
    // included in BCC by the trusted Worker; no hardcoded internal recipients.
    GmailApp.sendEmail(
      payload.to.join(','),
      payload.subject,
      payload.text_body || 'This message is best viewed in an HTML-capable email client.',
      options
    );

    var result = {
      result: 'accepted',
      request_id: payload.request_id,
      accepted_at: new Date().toISOString(),
      sender: CONFIG.FROM_ADDRESS
    };
    cache.put(idemKey, JSON.stringify(result), 21600);
    lock.releaseLock();

    logMetadata_(payload, result);
    return jsonOutput(result);

  } catch (err) {
    try {
      if (lock.hasLock()) lock.releaseLock();
    } catch (ignored) {}
    console.error('Mail relay error: ' + String(err));
    return jsonOutput({
      result: 'rejected',
      code: classifyError_(err),
      message: safeErrorMessage_(err)
    });
  }
}

function verifyEnvelope_(envelope) {
  if (!envelope || typeof envelope.payload !== 'string' ||
      typeof envelope.signature !== 'string' ||
      typeof envelope.timestamp !== 'string' ||
      typeof envelope.nonce !== 'string') {
    throw new Error('INVALID_ENVELOPE');
  }

  var timestamp = Number(envelope.timestamp);
  if (!isFinite(timestamp) || Math.abs(Date.now() - timestamp) > CONFIG.MAX_CLOCK_SKEW_MS) {
    throw new Error('REQUEST_EXPIRED');
  }
  if (!/^[A-Za-z0-9_-]{20,120}$/.test(envelope.nonce)) {
    throw new Error('INVALID_NONCE');
  }

  var secret = PropertiesService.getScriptProperties().getProperty('GAS_HMAC_SECRET');
  if (!secret || secret.length < 32) throw new Error('RELAY_SECRET_NOT_CONFIGURED');

  var canonical = envelope.timestamp + '\n' + envelope.nonce + '\n' + envelope.payload;
  var expected = bytesToHex_(Utilities.computeHmacSha256Signature(canonical, secret));
  if (!constantTimeEquals_(expected.toLowerCase(), envelope.signature.toLowerCase())) {
    throw new Error('INVALID_SIGNATURE');
  }
}

function validatePayload_(p) {
  if (!p || typeof p !== 'object') throw new Error('INVALID_PAYLOAD');
  if (!/^[A-Za-z0-9_-]{12,120}$/.test(String(p.request_id || ''))) throw new Error('INVALID_REQUEST_ID');
  if (!Array.isArray(p.to) || p.to.length !== 1) throw new Error('INVALID_TO');
  if (!Array.isArray(p.cc) || !Array.isArray(p.bcc)) throw new Error('INVALID_COPY_RECIPIENTS');
  p.to.concat(p.cc, p.bcc).forEach(function (email) {
    if (typeof email !== 'string' || email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('INVALID_EMAIL');
  });
  if (typeof p.subject !== 'string' || !p.subject.trim() ||
      p.subject.length > CONFIG.MAX_SUBJECT_CHARS) throw new Error('INVALID_SUBJECT');
  if (typeof p.html_body !== 'string' || !p.html_body.trim() ||
      p.html_body.length > CONFIG.MAX_HTML_CHARS) throw new Error('INVALID_HTML_BODY');
  if (p.text_body != null && (typeof p.text_body !== 'string' ||
      p.text_body.length > CONFIG.MAX_TEXT_CHARS)) throw new Error('INVALID_TEXT_BODY');
  if (p.from_address && p.from_address.toLowerCase() !== CONFIG.FROM_ADDRESS.toLowerCase()) {
    throw new Error('SENDER_NOT_ALLOWED');
  }
  if (p.attachments && !Array.isArray(p.attachments)) throw new Error('INVALID_ATTACHMENTS');
  if (p.attachments && p.attachments.length > 8) throw new Error('TOO_MANY_ATTACHMENTS');
  if (p.inline_images && Object.keys(p.inline_images).length > 8) throw new Error('TOO_MANY_INLINE_IMAGES');
  if (p.inline_images && typeof p.inline_images !== 'object') throw new Error('INVALID_INLINE_IMAGES');
}

function decodeAttachment_(item) {
  if (!item || typeof item.filename !== 'string' ||
      typeof item.mime_type !== 'string' || typeof item.base64 !== 'string') {
    throw new Error('INVALID_ATTACHMENT');
  }
  var allowed = ['application/pdf','image/png','image/jpeg','image/gif','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'];
  if (allowed.indexOf(item.mime_type.toLowerCase()) === -1) throw new Error('ATTACHMENT_TYPE_NOT_ALLOWED');
  if (/[\\/\\\\]/.test(item.filename) || item.filename.length > 160) throw new Error('INVALID_ATTACHMENT_FILENAME');
  var bytes = Utilities.base64Decode(item.base64);
  if (bytes.length > CONFIG.MAX_ATTACHMENT_BYTES) throw new Error('ATTACHMENT_TOO_LARGE');
  return Utilities.newBlob(bytes, item.mime_type, item.filename);
}

function decodeInlineImages_(images) {
  var result = {};
  Object.keys(images).forEach(function (cid) {
    var item = images[cid];
    if (!/^[A-Za-z0-9._-]{1,80}$/.test(cid) || !item ||
        typeof item.mime_type !== 'string' || typeof item.base64 !== 'string') {
      throw new Error('INVALID_INLINE_IMAGE');
    }
    if (['image/png','image/jpeg','image/gif'].indexOf(item.mime_type.toLowerCase()) === -1) throw new Error('INLINE_IMAGE_TYPE_NOT_ALLOWED');
    var bytes = Utilities.base64Decode(item.base64);
    if (bytes.length > CONFIG.MAX_ATTACHMENT_BYTES) throw new Error('INLINE_IMAGE_TOO_LARGE');
    result[cid] = Utilities.newBlob(bytes, item.mime_type, item.filename || cid);
  });
  return result;
}

function logMetadata_(payload, result) {
  // Optional audit sheet. Set MAIL_AUDIT_SPREADSHEET_ID in Script Properties.
  // Log metadata only; never store message bodies, attachments, HMACs or secrets.
  try {
    var id = PropertiesService.getScriptProperties().getProperty('MAIL_AUDIT_SPREADSHEET_ID');
    if (!id) return;
    var sheet = SpreadsheetApp.openById(id).getSheetByName('Mail Audit');
    if (!sheet) return;
    sheet.appendRow([
      new Date(),
      payload.request_id,
      payload.mission_id || '',
      payload.to.join(','),
      payload.cc.join(','),
      payload.bcc.length ? '[BCC PRESENT]' : '',
      payload.subject,
      result.result,
      result.accepted_at
    ]);
  } catch (err) {
    console.warn('Audit sheet logging failed; delivery was already accepted: ' + String(err));
  }
}

function jsonOutput(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}

function bytesToHex_(bytes) {
  return bytes.map(function (b) {
    var v = (b + 256) % 256;
    return ('0' + v.toString(16)).slice(-2);
  }).join('');
}

function constantTimeEquals_(a, b) {
  if (a.length !== b.length) return false;
  var mismatch = 0;
  for (var i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

function safeKey_(value) {
  return Utilities.base64EncodeWebSafe(String(value)).replace(/=+$/g, '').slice(0, 180);
}

function classifyError_(err) {
  var msg = String(err && err.message || err);
  if (msg.indexOf('REQUEST_EXPIRED') >= 0) return 'REQUEST_EXPIRED';
  if (msg.indexOf('INVALID_SIGNATURE') >= 0) return 'INVALID_SIGNATURE';
  if (msg.indexOf('RELAY_SECRET_NOT_CONFIGURED') >= 0) return 'RELAY_NOT_CONFIGURED';
  if (msg.indexOf('QUOTA') >= 0) return 'QUOTA_OR_RATE_LIMIT';
  return 'RELAY_REJECTED';
}

function safeErrorMessage_(err) {
  var msg = String(err && err.message || err);
  return msg.length > 180 ? msg.slice(0, 180) : msg;
}
