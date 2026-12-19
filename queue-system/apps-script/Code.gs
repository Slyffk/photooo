/**
 * Standalone Photobooth Queue & Payment Intake Backend (Google Apps Script + Google Sheets + Google Drive)
 * Isolated from the main Photobooth server until ready to connect later.
 */

var SHEET_QUEUES = 'Queues';
var SHEET_SETTINGS = 'Settings';
var SHEET_TEMPLATES = 'Templates';
var SHEET_EVENTS = 'Events';
var TIMEZONE = 'Asia/Bangkok';
var ALLOWED_STATUSES = ['waiting', 'shooting', 'completed', 'cancelled'];
var ALLOWED_PAYMENT_METHODS = ['transfer', 'cash', 'free'];
var ALLOWED_CUT_OPTIONS = ['cut', 'uncut'];

var QUEUE_HEADERS = [
  'queue_id',
  'queue_number',
  'date_key',
  'customer_name',
  'template_id',
  'template_name',
  'copies',
  'payment_method',
  'calculated_amount',
  'final_amount',
  'slip_url',
  'status',
  'notes',
  'created_at',
  'shooting_at',
  'completed_at',
  'contact',
  'cut_option',
  'is_followed',
  'discount_amount',
  'template_items_json',
  'event_id',
  'event_name'
];

var SETTINGS_HEADERS = ['key', 'value', 'description'];
var TEMPLATE_HEADERS = ['template_id', 'code_name', 'image_file', 'layout_type', 'is_active', 'display_order', 'event_id'];
var EVENT_HEADERS = ['event_id', 'event_name', 'first_sheet_price', 'extra_sheet_price', 'follow_discount', 'slip_folder_id', 'created_at'];

var DEFAULT_TEMPLATES = [
  [33, '1', '/templates/tpl_33.png', 'strip_double_3', 1, 1],
  [35, '2', '/templates/tpl_35.png', 'custom', 1, 2],
  [36, '3', '/templates/tpl_36.png', 'custom', 1, 3],
  [37, '4', '/templates/tpl_37.png', 'strip_double_3', 1, 4],
  [38, '5', '/templates/tpl_38.png', 'strip_double_3', 1, 5],
  [39, '6', '/templates/tpl_39.png', 'strip_double_3', 1, 6],
  [40, '7', '/templates/tpl_40.png', 'strip_double_3', 1, 7],
  [41, '8', '/templates/tpl_41.png', 'strip_double_3', 1, 8]
];

var DEFAULT_SETTINGS = [
  ['cashier_pin', '1111', 'PIN สำหรับจุดรับเงิน / ลงคิว (เปลี่ยนก่อนใช้งานจริง)'],
  ['booth_pin', '2222', 'PIN สำหรับทีมงานคุมกล้อง (เปลี่ยนก่อนใช้งานจริง)'],
  ['admin_pin', '9999', 'PIN สำหรับ Admin แก้ไขราคาและเทมเพลต (เปลี่ยนก่อนใช้งานจริง)'],
  ['first_sheet_price', '50', 'ราคาตั้งต้นต่อกรอบ / แผ่นแรก (บาท)'],
  ['extra_sheet_price', '50', 'ราคาแผ่นถัดไปต่อแผ่น (บาท)'],
  ['follow_discount', '10', 'ส่วนลดเมื่อลูกค้ากดติดตาม (บาท)'],
  ['slip_folder_id', '', 'Google Drive Folder ID เก็บรูปสลิป (เว้นว่างให้สร้างอัตโนมัติ)'],
  ['template_folder_id', '', 'Google Drive Folder ID เก็บรูปเทมเพลต (เว้นว่างให้สร้างอัตโนมัติ)'],
  ['active_event_id', '1', 'ID ของอีเวนต์ที่กำลังเปิดใช้งานอยู่']
];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('📸 ระบบคิว Photobooth')
    .addItem('ตั้งค่าชีท + ขออนุญาต Drive ในคลิกเดียว', 'authorizeAndSetup')
    .addItem('สร้าง / อัปเดตแท็บชีททั้งหมด (Setup)', 'setupSheets')
    .addToUi();
}

function authorizeAndSetup() {
  setupSheets();
  // Trigger DriveApp OAuth authorization prompt once in editor before Web App deploy
  var folders = DriveApp.getFoldersByName('Photobooth_Slips');
  if (!folders.hasNext()) {
    DriveApp.createFolder('Photobooth_Slips');
  }
}

function setupSheets() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  var qSheet = ss.getSheetByName(SHEET_QUEUES) || ss.insertSheet(SHEET_QUEUES);
  ensureHeaders(qSheet, QUEUE_HEADERS);

  var sSheet = ss.getSheetByName(SHEET_SETTINGS) || ss.insertSheet(SHEET_SETTINGS);
  ensureHeaders(sSheet, SETTINGS_HEADERS);
  ensureSettingDefaults(sSheet);

  var tSheet = ss.getSheetByName(SHEET_TEMPLATES) || ss.insertSheet(SHEET_TEMPLATES);
  ensureHeaders(tSheet, TEMPLATE_HEADERS);
  if (tSheet.getLastRow() <= 1) {
    tSheet.getRange(2, 1, DEFAULT_TEMPLATES.length, 6).setValues(DEFAULT_TEMPLATES);
  }

  ensureDefaultEvent(ss, readSettingsMap(ss));
}

function ensureSettingDefaults(sSheet) {
  var existingKeys = {};
  if (sSheet.getLastRow() > 1) {
    var rows = sSheet.getDataRange().getValues();
    for (var i = 1; i < rows.length; i++) {
      var k = String(rows[i][0] || '').trim();
      if (k) existingKeys[k] = true;
    }
  }
  for (var j = 0; j < DEFAULT_SETTINGS.length; j++) {
    var rowDef = DEFAULT_SETTINGS[j];
    if (!existingKeys[rowDef[0]]) {
      sSheet.appendRow(rowDef);
      try {
        sSheet.getRange(sSheet.getLastRow(), 2).setNumberFormat('@');
      } catch (ignore) {}
    }
  }
}

function ensureHeaders(sheet, headers) {
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    return;
  }
  var lastCol = Math.max(1, sheet.getLastColumn());
  var firstRow = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var existing = {};
  var nonEmpty = false;
  for (var i = 0; i < firstRow.length; i++) {
    var colName = String(firstRow[i] || '').trim();
    if (colName) {
      existing[colName] = i + 1;
      nonEmpty = true;
    }
  }
  if (!nonEmpty) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    sheet.setFrozenRows(1);
    return;
  }
  // Append any newly introduced columns without disturbing existing column positions
  var nextCol = lastCol + 1;
  for (var j = 0; j < headers.length; j++) {
    if (!existing[headers[j]]) {
      sheet.getRange(1, nextCol).setValue(headers[j]);
      existing[headers[j]] = nextCol;
      nextCol++;
    }
  }
}

function doGet() {
  return jsonOut({
    status: 'success',
    service: 'photobooth-queue-api',
    timestamp: new Date().toISOString()
  });
}

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    var req = JSON.parse(raw);
    var action = String(req.action || '').trim();

    if (action === 'ping') {
      return jsonOut({ status: 'success', ok: true });
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!ss.getSheetByName(SHEET_SETTINGS)) {
      setupSheets();
    }

    var settings = readSettingsMap(ss);
    if (!settings.admin_pin || settings.template_folder_id === undefined || settings.active_event_id === undefined) {
      ensureSettingDefaults(ss.getSheetByName(SHEET_SETTINGS));
      settings = readSettingsMap(ss);
    }
    var activeEvent = getActiveEvent(ss, settings);
    var role = resolveRole(req.pin, settings);
    if (!role) {
      return jsonOut({ status: 'error', msg: 'invalid_pin' });
    }

    if (action === 'verifyPin') {
      return jsonOut({
        status: 'success',
        role: role,
        activeEvent: activeEvent,
        events: role === 'admin' ? readEventsList(ss) : undefined,
        pricing: buildPricingConfig(settings, activeEvent),
        templates: readTemplatesList(ss, role === 'admin', activeEvent.eventId)
      });
    }

    if (action === 'listQueues') {
      var targetDate = String(req.dateKey || getTodayKey());
      var queues = readQueuesByDate(ss, targetDate, activeEvent.eventId);
      return jsonOut({
        status: 'success',
        role: role,
        dateKey: targetDate,
        activeEvent: activeEvent,
        events: role === 'admin' ? readEventsList(ss) : undefined,
        pricing: buildPricingConfig(settings, activeEvent),
        templates: readTemplatesList(ss, role === 'admin', activeEvent.eventId),
        queues: queues,
        summary: buildQueueSummary(queues)
      });
    }

    if (action === 'createQueue') {
      if (role !== 'cashier') {
        return jsonOut({ status: 'error', msg: 'permission_denied_cashier_only' });
      }
      return handleCreateQueue(ss, settings, activeEvent, req);
    }

    if (action === 'updateQueueStatus') {
      if (role !== 'booth') {
        return jsonOut({ status: 'error', msg: 'permission_denied_booth_only' });
      }
      return handleUpdateQueueStatus(ss, req);
    }

    if (action === 'updateQueueDetails') {
      if (role !== 'booth' && role !== 'cashier') {
        return jsonOut({ status: 'error', msg: 'permission_denied_booth_only' });
      }
      return handleUpdateQueueDetails(ss, settings, activeEvent, req);
    }

    if (action === 'updatePricing') {
      if (role !== 'admin') {
        return jsonOut({ status: 'error', msg: 'permission_denied_admin_only' });
      }
      return handleUpdatePricing(ss, req);
    }

    if (action === 'saveTemplate') {
      if (role !== 'admin') {
        return jsonOut({ status: 'error', msg: 'permission_denied_admin_only' });
      }
      return handleSaveTemplate(ss, settings, req);
    }

    if (action === 'deleteTemplate') {
      if (role !== 'admin') {
        return jsonOut({ status: 'error', msg: 'permission_denied_admin_only' });
      }
      return handleDeleteTemplate(ss, req);
    }

    if (action === 'syncTemplates') {
      if (role !== 'admin') {
        return jsonOut({ status: 'error', msg: 'permission_denied_admin_only' });
      }
      return handleSyncTemplates(ss, settings, req);
    }

    if (action === 'saveEvent') {
      if (role !== 'admin') {
        return jsonOut({ status: 'error', msg: 'permission_denied_admin_only' });
      }
      return handleSaveEvent(ss, settings, req);
    }

    if (action === 'setActiveEvent') {
      if (role !== 'admin') {
        return jsonOut({ status: 'error', msg: 'permission_denied_admin_only' });
      }
      return handleSetActiveEvent(ss, req);
    }

    return jsonOut({ status: 'error', msg: 'unknown_action' });
  } catch (err) {
    return jsonOut({
      status: 'error',
      msg: 'internal_error',
      detail: err && err.message ? err.message : String(err)
    });
  }
}

function normalizeTemplateItems(req) {
  var rawItems = Array.isArray(req.templateItems) ? req.templateItems : [];
  var items = [];
  for (var i = 0; i < rawItems.length; i++) {
    var it = rawItems[i];
    if (!it) continue;
    var tid = parseInt(it.templateId, 10);
    var tname = String(it.templateName || tid || '').trim();
    var c = parseInt(it.copies, 10);
    if (isNaN(tid) || tid <= 0 || isNaN(c) || c < 1) {
      return { error: 'invalid_template' };
    }
    items.push({ templateId: tid, templateName: tname, copies: c });
  }
  if (items.length === 0) {
    var singleId = parseInt(req.templateId, 10);
    var singleCopies = parseInt(req.copies, 10);
    if (isNaN(singleId) || singleId <= 0) return { error: 'invalid_template' };
    if (isNaN(singleCopies) || singleCopies < 1) return { error: 'invalid_copies' };
    items.push({
      templateId: singleId,
      templateName: String(req.templateName || singleId).trim(),
      copies: singleCopies
    });
  }
  return { items: items };
}

function summarizeTemplateItems(items) {
  var names = [];
  var totalCopies = 0;
  for (var i = 0; i < items.length; i++) {
    totalCopies += items[i].copies;
    names.push('#' + items[i].templateName + ' (' + items[i].copies + ')');
  }
  return {
    primaryId: items[0].templateId,
    label: names.join(', '),
    totalCopies: totalCopies
  };
}

function handleCreateQueue(ss, settings, activeEvent, req) {
  var customerName = String(req.customerName || '').trim();
  if (!customerName || customerName.length > 80) {
    return jsonOut({ status: 'error', msg: 'invalid_customer_name' });
  }

  var contact = String(req.contact || '').trim().slice(0, 80);
  var cutOption = String(req.cutOption || 'cut').trim();
  if (ALLOWED_CUT_OPTIONS.indexOf(cutOption) === -1) {
    return jsonOut({ status: 'error', msg: 'invalid_cut_option' });
  }

  var paymentMethod = String(req.paymentMethod || '').trim();
  if (ALLOWED_PAYMENT_METHODS.indexOf(paymentMethod) === -1) {
    return jsonOut({ status: 'error', msg: 'invalid_payment_method' });
  }

  var parsedItems = normalizeTemplateItems(req);
  if (parsedItems.error) {
    return jsonOut({ status: 'error', msg: parsedItems.error });
  }
  var items = parsedItems.items;
  var itemSummary = summarizeTemplateItems(items);

  var pricing = buildPricingConfig(settings, activeEvent);
  var subtotal = 0;
  for (var j = 0; j < items.length; j++) {
    subtotal += pricing.firstSheetPrice + Math.max(0, items[j].copies - 1) * pricing.extraSheetPrice;
  }

  var isFollowed = req.isFollowed === true || String(req.isFollowed).toLowerCase() === 'true';
  var discountAmount = paymentMethod !== 'free' && isFollowed ? Math.min(subtotal, pricing.followDiscount) : 0;
  var calculatedAmount = paymentMethod === 'free' ? 0 : Math.max(0, subtotal - discountAmount);

  var finalAmount = req.finalAmount !== undefined && req.finalAmount !== ''
    ? Number(req.finalAmount)
    : calculatedAmount;
  if (isNaN(finalAmount) || finalAmount < 0) {
    return jsonOut({ status: 'error', msg: 'invalid_amount' });
  }

  var notes = String(req.notes || '').trim().slice(0, 200);
  var slipUrl = '';

  if (req.slipBase64) {
    slipUrl = saveSlipToDrive(ss, settings, activeEvent, customerName, req.slipBase64);
  }

  var uploadedSlipUrl = '';
  if (req.slipBase64) {
    var slipCustName = req.customerName !== undefined ? String(req.customerName).trim() : 'customer';
    uploadedSlipUrl = saveSlipToDrive(ss, settings, activeEvent, slipCustName, req.slipBase64);
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return jsonOut({ status: 'error', msg: 'server_busy_try_again' });
  }

  try {
    var sheet = ss.getSheetByName(SHEET_QUEUES);
    if (!sheet) {
      setupSheets();
      sheet = ss.getSheetByName(SHEET_QUEUES);
    } else {
      ensureHeaders(sheet, QUEUE_HEADERS);
    }

    var dateKey = getTodayKey();
    var headers = getHeaderMap(sheet);
    var existingToday = readQueuesByDate(ss, dateKey, activeEvent.eventId);
    var nextNum = existingToday.length + 1;
    for (var i = 0; i < existingToday.length; i++) {
      var m = String(existingToday[i].queueNumber || '').match(/\d+/);
      if (m) {
        var parsedNum = parseInt(m[0], 10);
        if (parsedNum >= nextNum) nextNum = parsedNum + 1;
      }
    }

    var queueNumber = 'Q' + ('000' + nextNum).slice(-3);
    var queueId = Utilities.getUuid();
    var nowIso = new Date().toISOString();

    var record = {
      queue_id: queueId,
      queue_number: queueNumber,
      date_key: dateKey,
      customer_name: customerName,
      template_id: itemSummary.primaryId,
      template_name: itemSummary.label,
      copies: itemSummary.totalCopies,
      payment_method: paymentMethod,
      calculated_amount: calculatedAmount,
      final_amount: finalAmount,
      slip_url: slipUrl,
      status: 'waiting',
      notes: notes,
      created_at: nowIso,
      shooting_at: '',
      completed_at: '',
      contact: contact,
      cut_option: cutOption,
      is_followed: isFollowed ? 'true' : 'false',
      discount_amount: discountAmount,
      template_items_json: JSON.stringify(items),
      event_id: activeEvent.eventId,
      event_name: activeEvent.eventName
    };

    appendRowSafely(sheet, headers, record);

    return jsonOut({
      status: 'success',
      queue: formatQueueOut(record)
    });
  } finally {
    lock.releaseLock();
  }
}

function handleUpdateQueueStatus(ss, req) {
  var queueId = String(req.queueId || '').trim();
  var nextStatus = String(req.status || '').trim();
  if (!queueId) {
    return jsonOut({ status: 'error', msg: 'missing_queue_id' });
  }
  if (ALLOWED_STATUSES.indexOf(nextStatus) === -1) {
    return jsonOut({ status: 'error', msg: 'invalid_status' });
  }

  var uploadedSlipUrl = '';
  if (req.slipBase64) {
    var slipCustName = req.customerName !== undefined ? String(req.customerName).trim() : 'customer';
    uploadedSlipUrl = saveSlipToDrive(ss, settings, activeEvent, slipCustName, req.slipBase64);
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return jsonOut({ status: 'error', msg: 'server_busy_try_again' });
  }

  try {
    var sheet = ss.getSheetByName(SHEET_QUEUES);
    var headers = getHeaderMap(sheet);
    var rowIdx = findRowByColumn(sheet, headers.queue_id, queueId);
    if (rowIdx === -1) {
      return jsonOut({ status: 'error', msg: 'queue_not_found' });
    }

    var nowIso = new Date().toISOString();
    sheet.getRange(rowIdx, headers.status).setValue(nextStatus);
    if (nextStatus === 'shooting' && headers.shooting_at) {
      sheet.getRange(rowIdx, headers.shooting_at).setValue(nowIso);
    }
    if (nextStatus === 'completed' && headers.completed_at) {
      sheet.getRange(rowIdx, headers.completed_at).setValue(nowIso);
    }

    return jsonOut({
      status: 'success',
      queueId: queueId,
      nextStatus: nextStatus
    });
  } finally {
    lock.releaseLock();
  }
}

function handleUpdateQueueDetails(ss, settings, activeEvent, req) {
  var queueId = String(req.queueId || '').trim();
  if (!queueId) {
    return jsonOut({ status: 'error', msg: 'missing_queue_id' });
  }

  if (req.customerName !== undefined) {
    var cleanName = String(req.customerName || '').trim();
    if (!cleanName || cleanName.length > 80) {
      return jsonOut({ status: 'error', msg: 'invalid_customer_name' });
    }
  }
  if (req.paymentMethod !== undefined && ALLOWED_PAYMENT_METHODS.indexOf(String(req.paymentMethod).trim()) === -1) {
    return jsonOut({ status: 'error', msg: 'invalid_payment_method' });
  }
  if (req.cutOption !== undefined && ALLOWED_CUT_OPTIONS.indexOf(String(req.cutOption).trim()) === -1) {
    return jsonOut({ status: 'error', msg: 'invalid_cut_option' });
  }

  var parsedItems = null;
  if (Array.isArray(req.templateItems) || req.templateId !== undefined) {
    parsedItems = normalizeTemplateItems(req);
    if (parsedItems.error) {
      return jsonOut({ status: 'error', msg: parsedItems.error });
    }
  }

  var uploadedSlipUrl = '';
  if (req.slipBase64) {
    var slipCustName = req.customerName !== undefined ? String(req.customerName).trim() : 'customer';
    uploadedSlipUrl = saveSlipToDrive(ss, settings, activeEvent, slipCustName, req.slipBase64);
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return jsonOut({ status: 'error', msg: 'server_busy_try_again' });
  }

  try {
    var sheet = ss.getSheetByName(SHEET_QUEUES);
    ensureHeaders(sheet, QUEUE_HEADERS);
    var headers = getHeaderMap(sheet);
    var rowIdx = findRowByColumn(sheet, headers.queue_id, queueId);
    if (rowIdx === -1) {
      return jsonOut({ status: 'error', msg: 'queue_not_found' });
    }

    if (req.customerName !== undefined && headers.customer_name) {
      sheet.getRange(rowIdx, headers.customer_name).setValue(String(req.customerName).trim());
    }
    if (req.contact !== undefined && headers.contact) {
      sheet.getRange(rowIdx, headers.contact).setValue(String(req.contact || '').trim().slice(0, 80));
    }

    if (parsedItems && parsedItems.items) {
      var itemSummary = summarizeTemplateItems(parsedItems.items);
      if (headers.template_id) sheet.getRange(rowIdx, headers.template_id).setValue(itemSummary.primaryId);
      if (headers.template_name) sheet.getRange(rowIdx, headers.template_name).setValue(itemSummary.label);
      if (headers.copies) sheet.getRange(rowIdx, headers.copies).setValue(itemSummary.totalCopies);
      if (headers.template_items_json) {
        sheet.getRange(rowIdx, headers.template_items_json).setValue(JSON.stringify(parsedItems.items));
      }
    }

    if (req.paymentMethod !== undefined && headers.payment_method) {
      sheet.getRange(rowIdx, headers.payment_method).setValue(String(req.paymentMethod).trim());
    }
    if (req.isFollowed !== undefined && headers.is_followed) {
      var followedFlag = req.isFollowed === true || String(req.isFollowed).toLowerCase() === 'true';
      sheet.getRange(rowIdx, headers.is_followed).setValue(followedFlag ? 'true' : 'false');
    }

    if (parsedItems || req.paymentMethod !== undefined || req.isFollowed !== undefined) {
      var pricing = buildPricingConfig(settings, activeEvent);
      var effectiveItems = parsedItems && parsedItems.items ? parsedItems.items : [];
      if (effectiveItems.length === 0 && headers.template_items_json) {
        try {
          effectiveItems = JSON.parse(String(sheet.getRange(rowIdx, headers.template_items_json).getValue() || '[]'));
        } catch (ignore) {}
      }
      if (effectiveItems.length === 0 && headers.template_id) {
        var fallbackTid = Number(sheet.getRange(rowIdx, headers.template_id).getValue() || 0);
        var fallbackCopies = headers.copies ? Number(sheet.getRange(rowIdx, headers.copies).getValue() || 1) : 1;
        if (fallbackTid > 0) {
          effectiveItems = [{ templateId: fallbackTid, copies: Math.max(1, fallbackCopies) }];
        }
      }
      var subtotal = 0;
      for (var i = 0; i < effectiveItems.length; i++) {
        subtotal += pricing.firstSheetPrice + Math.max(0, effectiveItems[i].copies - 1) * pricing.extraSheetPrice;
      }
      var curPay = req.paymentMethod !== undefined
        ? String(req.paymentMethod).trim()
        : (headers.payment_method ? String(sheet.getRange(rowIdx, headers.payment_method).getValue() || 'transfer').trim() : 'transfer');
      var curFollow = req.isFollowed !== undefined
        ? (req.isFollowed === true || String(req.isFollowed).toLowerCase() === 'true')
        : (headers.is_followed ? String(sheet.getRange(rowIdx, headers.is_followed).getValue()).toLowerCase() === 'true' : false);
      var discAmt = curPay !== 'free' && curFollow ? Math.min(subtotal, pricing.followDiscount) : 0;
      var calcAmt = curPay === 'free' ? 0 : Math.max(0, subtotal - discAmt);
      if (headers.discount_amount) sheet.getRange(rowIdx, headers.discount_amount).setValue(discAmt);
      if (headers.calculated_amount) sheet.getRange(rowIdx, headers.calculated_amount).setValue(calcAmt);
    }

    if (req.finalAmount !== undefined && req.finalAmount !== '' && headers.final_amount) {
      var nextFinal = Number(req.finalAmount);
      if (!isNaN(nextFinal) && nextFinal >= 0) {
        sheet.getRange(rowIdx, headers.final_amount).setValue(nextFinal);
      }
    }

    if (uploadedSlipUrl && headers.slip_url) {
      sheet.getRange(rowIdx, headers.slip_url).setValue(uploadedSlipUrl);
    }

    if (req.cutOption !== undefined && headers.cut_option) {
      sheet.getRange(rowIdx, headers.cut_option).setValue(String(req.cutOption).trim());
    }
    if (req.notes !== undefined && headers.notes) {
      sheet.getRange(rowIdx, headers.notes).setValue(String(req.notes).trim().slice(0, 200));
    }

    return jsonOut({ status: 'success', queueId: queueId });
  } finally {
    lock.releaseLock();
  }
}

function handleUpdatePricing(ss, req) {
  var first = Number(req.firstSheetPrice);
  var extra = Number(req.extraSheetPrice);
  var followDisc = Number(req.followDiscount);
  if (isNaN(first) || first < 0 || isNaN(extra) || extra < 0 || isNaN(followDisc) || followDisc < 0) {
    return jsonOut({ status: 'error', msg: 'invalid_amount' });
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return jsonOut({ status: 'error', msg: 'server_busy_try_again' });
  }
  try {
    var sSheet = ss.getSheetByName(SHEET_SETTINGS) || ss.insertSheet(SHEET_SETTINGS);
    ensureHeaders(sSheet, SETTINGS_HEADERS);
    ensureSettingDefaults(sSheet);

    upsertSettingValue(sSheet, 'first_sheet_price', String(Math.round(first)), 'ราคาตั้งต้นต่อกรอบ / แผ่นแรก (บาท)');
    upsertSettingValue(sSheet, 'extra_sheet_price', String(Math.round(extra)), 'ราคาแผ่นถัดไปต่อแผ่น (บาท)');
    upsertSettingValue(sSheet, 'follow_discount', String(Math.round(followDisc)), 'ส่วนลดเมื่อลูกค้ากดติดตาม (บาท)');

    var updatedSettings = readSettingsMap(ss);
    var activeEvent = getActiveEvent(ss, updatedSettings);
    var eSheet = ss.getSheetByName(SHEET_EVENTS);
    if (eSheet && activeEvent.eventId > 0) {
      var eHeaders = getHeaderMap(eSheet);
      var eRow = findRowByColumn(eSheet, eHeaders.event_id, String(activeEvent.eventId));
      if (eRow !== -1) {
        if (eHeaders.first_sheet_price) eSheet.getRange(eRow, eHeaders.first_sheet_price).setValue(Math.round(first));
        if (eHeaders.extra_sheet_price) eSheet.getRange(eRow, eHeaders.extra_sheet_price).setValue(Math.round(extra));
        if (eHeaders.follow_discount) eSheet.getRange(eRow, eHeaders.follow_discount).setValue(Math.round(followDisc));
      }
    }

    var refreshedActive = getActiveEvent(ss, updatedSettings);
    return jsonOut({
      status: 'success',
      activeEvent: refreshedActive,
      events: readEventsList(ss),
      pricing: buildPricingConfig(updatedSettings, refreshedActive)
    });
  } finally {
    lock.releaseLock();
  }
}

function upsertSettingValue(sheet, key, value, desc) {
  var rows = sheet.getDataRange().getValues();
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0] || '').trim() === key) {
      sheet.getRange(i + 1, 2).setValue(value);
      return;
    }
  }
  sheet.appendRow([key, value, desc || '']);
}

function handleSaveTemplate(ss, settings, req) {
  var codeName = String(req.codeName || '').trim().slice(0, 40);
  if (!codeName) {
    return jsonOut({ status: 'error', msg: 'invalid_template' });
  }
  var layoutType = String(req.layoutType || 'strip_double_3').trim().slice(0, 40) || 'strip_double_3';
  var isActive = req.isActive === false || String(req.isActive) === '0' || String(req.isActive).toLowerCase() === 'false' ? 0 : 1;
  var displayOrder = parseInt(req.displayOrder, 10);
  var eventIdScope = parseInt(req.eventId, 10);
  var scopedEventId = !isNaN(eventIdScope) && eventIdScope > 0 ? eventIdScope : '';

  var imageFile = String(req.imageFile || '').trim();
  if (req.imageBase64) {
    var fileId = saveImageToDrive(ss, settings, {
      settingKey: 'template_folder_id',
      defaultFolderName: 'Photobooth_Templates',
      prefix: 'tpl_',
      nameHint: codeName,
      base64: req.imageBase64
    });
    imageFile = 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w800';
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return jsonOut({ status: 'error', msg: 'server_busy_try_again' });
  }
  try {
    var tSheet = ss.getSheetByName(SHEET_TEMPLATES) || ss.insertSheet(SHEET_TEMPLATES);
    ensureHeaders(tSheet, TEMPLATE_HEADERS);
    if (tSheet.getLastRow() <= 1) {
      tSheet.getRange(2, 1, DEFAULT_TEMPLATES.length, 6).setValues(DEFAULT_TEMPLATES);
    }

    var headers = getHeaderMap(tSheet);
    var tid = parseInt(req.templateId, 10);
    var rowIdx = !isNaN(tid) && tid > 0 ? findRowByColumn(tSheet, headers.template_id, String(tid)) : -1;

    if (rowIdx !== -1) {
      var existingImg = headers.image_file ? String(tSheet.getRange(rowIdx, headers.image_file).getValue() || '').trim() : '';
      var finalImg = imageFile || existingImg || ('/templates/tpl_' + tid + '.png');
      var orderVal = !isNaN(displayOrder) && displayOrder > 0 ? displayOrder : Number(tSheet.getRange(rowIdx, headers.display_order).getValue() || 1);

      if (headers.code_name) tSheet.getRange(rowIdx, headers.code_name).setValue(codeName);
      if (headers.image_file) tSheet.getRange(rowIdx, headers.image_file).setValue(finalImg);
      if (headers.layout_type) tSheet.getRange(rowIdx, headers.layout_type).setValue(layoutType);
      if (headers.is_active) tSheet.getRange(rowIdx, headers.is_active).setValue(isActive);
      if (headers.display_order) tSheet.getRange(rowIdx, headers.display_order).setValue(orderVal);
      if (headers.event_id) tSheet.getRange(rowIdx, headers.event_id).setValue(scopedEventId);
    } else {
      var values = tSheet.getDataRange().getValues();
      var maxId = 0;
      var maxOrder = 0;
      for (var i = 1; i < values.length; i++) {
        var rowId = Number(values[i][headers.template_id - 1] || 0);
        var rowOrd = Number(headers.display_order ? values[i][headers.display_order - 1] || 0 : 0);
        if (rowId > maxId) maxId = rowId;
        if (rowOrd > maxOrder) maxOrder = rowOrd;
      }
      var nextId = !isNaN(tid) && tid > 0 ? tid : maxId + 1;
      var nextOrder = !isNaN(displayOrder) && displayOrder > 0 ? displayOrder : maxOrder + 1;
      var newImg = imageFile || ('/templates/tpl_' + nextId + '.png');
      appendRowSafely(tSheet, headers, {
        template_id: nextId,
        code_name: codeName,
        image_file: newImg,
        layout_type: layoutType,
        is_active: isActive,
        display_order: nextOrder,
        event_id: scopedEventId
      });
    }

    return jsonOut({
      status: 'success',
      templates: readTemplatesList(ss, true)
    });
  } finally {
    lock.releaseLock();
  }
}

function handleDeleteTemplate(ss, req) {
  var tid = parseInt(req.templateId, 10);
  if (isNaN(tid) || tid <= 0) {
    return jsonOut({ status: 'error', msg: 'invalid_template' });
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return jsonOut({ status: 'error', msg: 'server_busy_try_again' });
  }
  try {
    var tSheet = ss.getSheetByName(SHEET_TEMPLATES);
    if (!tSheet || tSheet.getLastRow() <= 1) {
      return jsonOut({ status: 'error', msg: 'invalid_template' });
    }
    var headers = getHeaderMap(tSheet);
    var rowIdx = findRowByColumn(tSheet, headers.template_id, String(tid));
    if (rowIdx === -1) {
      return jsonOut({ status: 'error', msg: 'invalid_template' });
    }
    tSheet.deleteRow(rowIdx);
    return jsonOut({
      status: 'success',
      templates: readTemplatesList(ss, true)
    });
  } finally {
    lock.releaseLock();
  }
}

function saveImageToDrive(ss, settings, opts) {
  var folderId = String(settings[opts.settingKey] || '').trim();
  var folder = null;

  if (folderId) {
    try {
      folder = DriveApp.getFolderById(folderId);
    } catch (e) {
      folder = null;
    }
  }

  if (!folder) {
    var existingFolders = DriveApp.getFoldersByName(opts.defaultFolderName);
    folder = existingFolders.hasNext() ? existingFolders.next() : DriveApp.createFolder(opts.defaultFolderName);
    try {
      var sSheet = ss.getSheetByName(SHEET_SETTINGS);
      if (sSheet) {
        upsertSettingValue(sSheet, opts.settingKey, folder.getId(), '');
      }
    } catch (ignore) {}
  }

  var match = String(opts.base64).match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  var mimeType = match ? match[1] : 'image/jpeg';
  var rawB64 = match ? match[2] : String(opts.base64);
  var ext = mimeType.indexOf('png') !== -1 ? 'png' : 'jpg';
  var safeName = String(opts.nameHint || 'file').replace(/[^a-zA-Z0-9\u0E00-\u0E7F_-]/g, '_').slice(0, 30) || 'file';
  var filename = opts.prefix + getTodayKey() + '_' + safeName + '_' + Date.now() + '.' + ext;

  var bytes = Utilities.base64Decode(rawB64);
  var blob = Utilities.newBlob(bytes, mimeType, filename);
  var file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return file.getId();
}

function saveSlipToDrive(ss, settings, activeEvent, customerName, slipBase64) {
  var folder = null;
  var eventFolderId = activeEvent && activeEvent.slipFolderId ? String(activeEvent.slipFolderId).trim() : '';
  if (eventFolderId) {
    try {
      folder = DriveApp.getFolderById(eventFolderId);
    } catch (e) {
      folder = null;
    }
  }

  if (!folder) {
    var rootId = String(settings.slip_folder_id || '').trim();
    var rootFolder = null;
    if (rootId) {
      try { rootFolder = DriveApp.getFolderById(rootId); } catch (e2) { rootFolder = null; }
    }
    if (!rootFolder) {
      var roots = DriveApp.getFoldersByName('Photobooth_Slips');
      rootFolder = roots.hasNext() ? roots.next() : DriveApp.createFolder('Photobooth_Slips');
      try {
        var sSheet = ss.getSheetByName(SHEET_SETTINGS);
        if (sSheet) upsertSettingValue(sSheet, 'slip_folder_id', rootFolder.getId(), '');
      } catch (ignore) {}
    }

    var safeEventName = String((activeEvent && activeEvent.eventName) || 'Default_Event')
      .replace(/[^a-zA-Z0-9\u0E00-\u0E7F _-]/g, '_')
      .trim()
      .slice(0, 40) || 'Default_Event';
    var subFolders = rootFolder.getFoldersByName ? rootFolder.getFoldersByName(safeEventName) : null;
    if (subFolders && subFolders.hasNext()) {
      folder = subFolders.next();
    } else if (rootFolder.createFolder) {
      folder = rootFolder.createFolder(safeEventName);
    } else {
      folder = rootFolder;
    }

    try {
      var eSheet = ss.getSheetByName(SHEET_EVENTS);
      if (eSheet && activeEvent && activeEvent.eventId > 0) {
        var eHeaders = getHeaderMap(eSheet);
        var eRow = findRowByColumn(eSheet, eHeaders.event_id, String(activeEvent.eventId));
        if (eRow !== -1 && eHeaders.slip_folder_id) {
          eSheet.getRange(eRow, eHeaders.slip_folder_id).setValue(folder.getId());
        }
      }
    } catch (ignore2) {}
  }

  var match = String(slipBase64).match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
  var mimeType = match ? match[1] : 'image/jpeg';
  var rawB64 = match ? match[2] : String(slipBase64);
  var ext = mimeType.indexOf('png') !== -1 ? 'png' : 'jpg';
  var safeName = String(customerName || 'file').replace(/[^a-zA-Z0-9\u0E00-\u0E7F_-]/g, '_').slice(0, 30) || 'file';
  var filename = 'slip_' + getTodayKey() + '_' + safeName + '_' + Date.now() + '.' + ext;
  var bytes = Utilities.base64Decode(rawB64);
  var blob = Utilities.newBlob(bytes, mimeType, filename);
  var file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return 'https://drive.google.com/file/d/' + file.getId() + '/view';
}

function resolveRole(pin, settings) {
  var cleanPin = String(pin || '').trim();
  if (!cleanPin) return null;
  var adminPin = String(settings.admin_pin || '').trim();
  var cashierPin = String(settings.cashier_pin || '').trim();
  var boothPin = String(settings.booth_pin || '').trim();
  if (adminPin && cleanPin === adminPin) return 'admin';
  if (cashierPin && cleanPin === cashierPin) return 'cashier';
  if (boothPin && cleanPin === boothPin) return 'booth';
  return null;
}

function readSettingsMap(ss) {
  var sheet = ss.getSheetByName(SHEET_SETTINGS);
  var map = {};
  if (!sheet) return map;
  var values = sheet.getDataRange().getValues();
  for (var i = 1; i < values.length; i++) {
    var k = String(values[i][0] || '').trim();
    if (k) map[k] = String(values[i][1] || '').trim();
  }
  return map;
}

function buildPricingConfig(settings, activeEvent) {
  var first = activeEvent && activeEvent.firstSheetPrice !== undefined ? Number(activeEvent.firstSheetPrice) : Number(settings.first_sheet_price);
  var extra = activeEvent && activeEvent.extraSheetPrice !== undefined ? Number(activeEvent.extraSheetPrice) : Number(settings.extra_sheet_price);
  var followDisc = activeEvent && activeEvent.followDiscount !== undefined ? Number(activeEvent.followDiscount) : Number(settings.follow_discount);
  return {
    firstSheetPrice: !isNaN(first) && first >= 0 ? first : 50,
    extraSheetPrice: !isNaN(extra) && extra >= 0 ? extra : 50,
    followDiscount: !isNaN(followDisc) && followDisc >= 0 ? followDisc : 10
  };
}

function readTemplatesList(ss, includeInactive, activeEventId) {
  var sheet = ss.getSheetByName(SHEET_TEMPLATES);
  var defaultList = function () {
    return DEFAULT_TEMPLATES.map(function (t) {
      return {
        templateId: t[0],
        codeName: t[1],
        imageFile: t[2],
        layoutType: t[3],
        isActive: t[4] === 1,
        displayOrder: t[5],
        eventId: 0
      };
    });
  };
  if (!sheet || sheet.getLastRow() <= 1) {
    return defaultList();
  }
  var values = sheet.getDataRange().getValues();
  var headers = getHeaderMap(sheet);
  if (!headers.template_id) {
    return defaultList();
  }
  var list = [];
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var tid = Number(row[headers.template_id - 1]);
    if (isNaN(tid) || tid <= 0) continue;
    var isActiveVal = headers.is_active ? String(row[headers.is_active - 1]).trim() : '1';
    var active = !(isActiveVal === '0' || isActiveVal.toLowerCase() === 'false');
    var tplEventId = headers.event_id ? Number(row[headers.event_id - 1] || 0) : 0;
    if (isNaN(tplEventId) || tplEventId < 0) tplEventId = 0;
    if (!includeInactive) {
      if (!active) continue;
      if (tplEventId > 0 && activeEventId > 0 && tplEventId !== activeEventId) continue;
    }
    list.push({
      templateId: tid,
      codeName: String(headers.code_name ? row[headers.code_name - 1] || tid : tid),
      imageFile: String(headers.image_file ? row[headers.image_file - 1] || ('/templates/tpl_' + tid + '.png') : ('/templates/tpl_' + tid + '.png')),
      layoutType: String(headers.layout_type ? row[headers.layout_type - 1] || 'custom' : 'custom'),
      isActive: active,
      displayOrder: Number(headers.display_order ? row[headers.display_order - 1] || i : i),
      eventId: tplEventId
    });
  }
  if (list.length === 0 && !includeInactive) {
    return defaultList();
  }
  list.sort(function (a, b) {
    return a.displayOrder !== b.displayOrder ? a.displayOrder - b.displayOrder : a.templateId - b.templateId;
  });
  return list;
}

function readQueuesByDate(ss, dateKey, activeEventId) {
  var sheet = ss.getSheetByName(SHEET_QUEUES);
  if (!sheet || sheet.getLastRow() <= 1) return [];
  var values = sheet.getDataRange().getValues();
  var h = getHeaderMap(sheet);
  var items = [];
  var cell = function (row, key, fallback) {
    return h[key] ? row[h[key] - 1] : fallback;
  };
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var rawDate = cell(row, 'date_key', '');
    var rowDate = rawDate instanceof Date
      ? Utilities.formatDate(rawDate, TIMEZONE, 'yyyy-MM-dd')
      : String(rawDate).trim();
    if (rowDate !== dateKey) continue;
    var rowEventId = Number(cell(row, 'event_id', 0) || 0);
    if (activeEventId > 0) {
      if (rowEventId > 0 && rowEventId !== activeEventId) continue;
      if (rowEventId === 0 && activeEventId !== 1) continue;
    }
    items.push(formatQueueOut({
      queue_id: cell(row, 'queue_id', ''),
      queue_number: cell(row, 'queue_number', ''),
      date_key: rowDate,
      customer_name: cell(row, 'customer_name', ''),
      template_id: cell(row, 'template_id', 0),
      template_name: cell(row, 'template_name', ''),
      copies: cell(row, 'copies', 1),
      payment_method: cell(row, 'payment_method', 'transfer'),
      calculated_amount: cell(row, 'calculated_amount', 0),
      final_amount: cell(row, 'final_amount', 0),
      slip_url: cell(row, 'slip_url', ''),
      status: cell(row, 'status', 'waiting'),
      notes: cell(row, 'notes', ''),
      created_at: cell(row, 'created_at', ''),
      shooting_at: cell(row, 'shooting_at', ''),
      completed_at: cell(row, 'completed_at', ''),
      contact: cell(row, 'contact', ''),
      cut_option: cell(row, 'cut_option', 'cut'),
      is_followed: cell(row, 'is_followed', 'false'),
      discount_amount: cell(row, 'discount_amount', 0),
      template_items_json: cell(row, 'template_items_json', ''),
      event_id: cell(row, 'event_id', 0),
      event_name: cell(row, 'event_name', '')
    }));
  }
  return items;
}

function formatQueueOut(r) {
  var items = [];
  if (r.template_items_json) {
    try {
      items = JSON.parse(String(r.template_items_json));
    } catch (e) {
      items = [];
    }
  }
  if (!Array.isArray(items) || items.length === 0) {
    items = [{
      templateId: Number(r.template_id || 0),
      templateName: String(r.template_name || ''),
      copies: Number(r.copies || 1)
    }];
  }

  return {
    queueId: String(r.queue_id || ''),
    queueNumber: String(r.queue_number || ''),
    dateKey: String(r.date_key || ''),
    customerName: String(r.customer_name || ''),
    contact: String(r.contact || ''),
    cutOption: String(r.cut_option || 'cut') === 'uncut' ? 'uncut' : 'cut',
    isFollowed: String(r.is_followed).toLowerCase() === 'true',
    discountAmount: Number(r.discount_amount || 0),
    templateId: Number(r.template_id || 0),
    templateName: String(r.template_name || ''),
    templateItems: items,
    copies: Number(r.copies || 1),
    paymentMethod: String(r.payment_method || 'transfer'),
    calculatedAmount: Number(r.calculated_amount || 0),
    finalAmount: Number(r.final_amount || 0),
    slipUrl: String(r.slip_url || ''),
    status: String(r.status || 'waiting'),
    notes: String(r.notes || ''),
    createdAt: String(r.created_at || ''),
    shootingAt: String(r.shooting_at || ''),
    completedAt: String(r.completed_at || ''),
    eventId: Number(r.event_id || 0),
    eventName: String(r.event_name || '')
  };
}

function buildQueueSummary(queues) {
  var summary = { waiting: 0, shooting: 0, completed: 0, cancelled: 0, totalAmount: 0 };
  for (var i = 0; i < queues.length; i++) {
    var q = queues[i];
    if (summary[q.status] !== undefined) summary[q.status]++;
    if (q.status !== 'cancelled') summary.totalAmount += Number(q.finalAmount || 0);
  }
  return summary;
}

function getHeaderMap(sheet) {
  var row = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var map = {};
  for (var i = 0; i < row.length; i++) {
    var key = String(row[i] || '').trim();
    if (key) map[key] = i + 1;
  }
  return map;
}

function findRowByColumn(sheet, colIdx1Based, value) {
  if (!colIdx1Based || sheet.getLastRow() <= 1) return -1;
  var colValues = sheet.getRange(2, colIdx1Based, sheet.getLastRow() - 1, 1).getValues();
  for (var i = 0; i < colValues.length; i++) {
    if (String(colValues[i][0]).trim() === value) return i + 2;
  }
  return -1;
}

function appendRowSafely(sheet, headerMap, record) {
  var maxCol = sheet.getLastColumn();
  var row = new Array(maxCol).fill('');
  for (var key in record) {
    if (Object.prototype.hasOwnProperty.call(record, key) && headerMap[key]) {
      row[headerMap[key] - 1] = record[key];
    }
  }
  sheet.appendRow(row);
}

function getTodayKey() {
  return Utilities.formatDate(new Date(), TIMEZONE, 'yyyy-MM-dd');
}

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function ensureDefaultEvent(ss, settings) {
  var eSheet = ss.getSheetByName(SHEET_EVENTS) || ss.insertSheet(SHEET_EVENTS);
  ensureHeaders(eSheet, EVENT_HEADERS);
  if (eSheet.getLastRow() <= 1) {
    var first = Number(settings.first_sheet_price);
    var extra = Number(settings.extra_sheet_price);
    var follow = Number(settings.follow_discount);
    eSheet.appendRow([
      1,
      'Default Event',
      !isNaN(first) && first >= 0 ? first : 50,
      !isNaN(extra) && extra >= 0 ? extra : 50,
      !isNaN(follow) && follow >= 0 ? follow : 10,
      String(settings.slip_folder_id || '').trim(),
      new Date().toISOString()
    ]);
  }
  return eSheet;
}

function readEventsList(ss) {
  var eSheet = ss.getSheetByName(SHEET_EVENTS);
  if (!eSheet || eSheet.getLastRow() <= 1) {
    eSheet = ensureDefaultEvent(ss, readSettingsMap(ss));
  }
  var values = eSheet.getDataRange().getValues();
  var h = getHeaderMap(eSheet);
  var list = [];
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var eid = Number(h.event_id ? row[h.event_id - 1] : 0);
    if (isNaN(eid) || eid <= 0) continue;
    list.push({
      eventId: eid,
      eventName: String(h.event_name ? row[h.event_name - 1] || ('Event #' + eid) : ('Event #' + eid)),
      firstSheetPrice: Number(h.first_sheet_price ? row[h.first_sheet_price - 1] : 50),
      extraSheetPrice: Number(h.extra_sheet_price ? row[h.extra_sheet_price - 1] : 50),
      followDiscount: Number(h.follow_discount ? row[h.follow_discount - 1] : 10),
      slipFolderId: String(h.slip_folder_id ? row[h.slip_folder_id - 1] || '' : '').trim(),
      createdAt: String(h.created_at ? row[h.created_at - 1] || '' : '')
    });
  }
  list.sort(function (a, b) { return a.eventId - b.eventId; });
  return list;
}

function getActiveEvent(ss, settings) {
  var events = readEventsList(ss);
  var targetId = Number(settings.active_event_id || 1);
  for (var i = 0; i < events.length; i++) {
    if (events[i].eventId === targetId) return events[i];
  }
  return events[0];
}

function handleSyncTemplates(ss, settings, req) {
  var incoming = Array.isArray(req.templates) ? req.templates : [];
  if (incoming.length === 0) {
    return jsonOut({ status: 'error', msg: 'invalid_template' });
  }

  var prepared = [];
  for (var k = 0; k < incoming.length; k++) {
    var item = incoming[k];
    var tid = parseInt(item && item.templateId, 10);
    if (isNaN(tid) || tid <= 0) continue;
    var codeName = String(item.codeName || tid).trim().slice(0, 40);
    var uploadedUrl = '';
    if (item.imageBase64) {
      var fileId = saveImageToDrive(ss, settings, {
        settingKey: 'template_folder_id',
        defaultFolderName: 'Photobooth_Templates',
        prefix: 'tpl_',
        nameHint: codeName,
        base64: item.imageBase64
      });
      uploadedUrl = 'https://drive.google.com/thumbnail?id=' + fileId + '&sz=w800';
    }
    prepared.push({
      tid: tid,
      codeName: codeName,
      layoutType: String(item.layoutType || 'strip_double_3').trim().slice(0, 40) || 'strip_double_3',
      isActive: item.isActive === false || String(item.isActive) === '0' ? 0 : 1,
      displayOrder: parseInt(item.displayOrder, 10) || (prepared.length + 1),
      imageFile: String(item.imageFile || '').trim(),
      uploadedUrl: uploadedUrl
    });
  }
  if (prepared.length === 0) {
    return jsonOut({ status: 'error', msg: 'invalid_template' });
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return jsonOut({ status: 'error', msg: 'server_busy_try_again' });
  }
  try {
    var tSheet = ss.getSheetByName(SHEET_TEMPLATES) || ss.insertSheet(SHEET_TEMPLATES);
    ensureHeaders(tSheet, TEMPLATE_HEADERS);
    var headers = getHeaderMap(tSheet);

    var existingMap = {};
    if (tSheet.getLastRow() > 1) {
      var existingRows = tSheet.getDataRange().getValues();
      for (var i = 1; i < existingRows.length; i++) {
        var r = existingRows[i];
        var oldId = Number(headers.template_id ? r[headers.template_id - 1] : 0);
        if (oldId > 0) {
          existingMap[oldId] = {
            imageFile: String(headers.image_file ? r[headers.image_file - 1] || '' : '').trim(),
            eventId: headers.event_id ? (r[headers.event_id - 1] || '') : ''
          };
        }
      }
      tSheet.getRange(2, 1, tSheet.getLastRow() - 1, tSheet.getLastColumn()).clearContent();
    }

    for (var j = 0; j < prepared.length; j++) {
      var p = prepared[j];
      var prev = existingMap[p.tid] || { imageFile: '', eventId: '' };
      var imgUrl = p.uploadedUrl || p.imageFile || prev.imageFile || ('/templates/tpl_' + p.tid + '.png');

      var targetRow = j + 2;
      if (headers.template_id) tSheet.getRange(targetRow, headers.template_id).setValue(p.tid);
      if (headers.code_name) tSheet.getRange(targetRow, headers.code_name).setValue(p.codeName);
      if (headers.image_file) tSheet.getRange(targetRow, headers.image_file).setValue(imgUrl);
      if (headers.layout_type) tSheet.getRange(targetRow, headers.layout_type).setValue(p.layoutType);
      if (headers.is_active) tSheet.getRange(targetRow, headers.is_active).setValue(p.isActive);
      if (headers.display_order) tSheet.getRange(targetRow, headers.display_order).setValue(p.displayOrder);
      if (headers.event_id) tSheet.getRange(targetRow, headers.event_id).setValue(prev.eventId);
    }

    return jsonOut({
      status: 'success',
      templates: readTemplatesList(ss, true, 0)
    });
  } finally {
    lock.releaseLock();
  }
}

function handleSaveEvent(ss, settings, req) {
  var eventName = String(req.eventName || '').trim().slice(0, 60);
  if (!eventName) {
    return jsonOut({ status: 'error', msg: 'invalid_event_name' });
  }
  var first = Number(req.firstSheetPrice !== undefined ? req.firstSheetPrice : settings.first_sheet_price || 50);
  var extra = Number(req.extraSheetPrice !== undefined ? req.extraSheetPrice : settings.extra_sheet_price || 50);
  var followDisc = Number(req.followDiscount !== undefined ? req.followDiscount : settings.follow_discount || 10);
  if (isNaN(first) || first < 0 || isNaN(extra) || extra < 0 || isNaN(followDisc) || followDisc < 0) {
    return jsonOut({ status: 'error', msg: 'invalid_amount' });
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return jsonOut({ status: 'error', msg: 'server_busy_try_again' });
  }
  try {
    var eSheet = ensureDefaultEvent(ss, settings);
    var headers = getHeaderMap(eSheet);
    var eid = parseInt(req.eventId, 10);
    var rowIdx = !isNaN(eid) && eid > 0 ? findRowByColumn(eSheet, headers.event_id, String(eid)) : -1;

    if (rowIdx !== -1) {
      if (headers.event_name) eSheet.getRange(rowIdx, headers.event_name).setValue(eventName);
      if (headers.first_sheet_price) eSheet.getRange(rowIdx, headers.first_sheet_price).setValue(Math.round(first));
      if (headers.extra_sheet_price) eSheet.getRange(rowIdx, headers.extra_sheet_price).setValue(Math.round(extra));
      if (headers.follow_discount) eSheet.getRange(rowIdx, headers.follow_discount).setValue(Math.round(followDisc));
    } else {
      var values = eSheet.getDataRange().getValues();
      var maxId = 0;
      for (var i = 1; i < values.length; i++) {
        var rId = Number(values[i][headers.event_id - 1] || 0);
        if (rId > maxId) maxId = rId;
      }
      var nextId = maxId + 1;
      appendRowSafely(eSheet, headers, {
        event_id: nextId,
        event_name: eventName,
        first_sheet_price: Math.round(first),
        extra_sheet_price: Math.round(extra),
        follow_discount: Math.round(followDisc),
        slip_folder_id: '',
        created_at: new Date().toISOString()
      });
    }

    var activeEvent = getActiveEvent(ss, settings);
    if (activeEvent && rowIdx !== -1 && activeEvent.eventId === eid) {
      var sSheet = ss.getSheetByName(SHEET_SETTINGS);
      if (sSheet) {
        upsertSettingValue(sSheet, 'first_sheet_price', String(Math.round(first)), '');
        upsertSettingValue(sSheet, 'extra_sheet_price', String(Math.round(extra)), '');
        upsertSettingValue(sSheet, 'follow_discount', String(Math.round(followDisc)), '');
      }
    }

    var refreshedSettings = readSettingsMap(ss);
    var refreshedActive = getActiveEvent(ss, refreshedSettings);
    return jsonOut({
      status: 'success',
      activeEvent: refreshedActive,
      events: readEventsList(ss),
      pricing: buildPricingConfig(refreshedSettings, refreshedActive)
    });
  } finally {
    lock.releaseLock();
  }
}

function handleSetActiveEvent(ss, req) {
  var eid = parseInt(req.eventId, 10);
  if (isNaN(eid) || eid <= 0) {
    return jsonOut({ status: 'error', msg: 'invalid_event' });
  }
  var events = readEventsList(ss);
  var target = null;
  for (var i = 0; i < events.length; i++) {
    if (events[i].eventId === eid) {
      target = events[i];
      break;
    }
  }
  if (!target) {
    return jsonOut({ status: 'error', msg: 'invalid_event' });
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return jsonOut({ status: 'error', msg: 'server_busy_try_again' });
  }
  try {
    var sSheet = ss.getSheetByName(SHEET_SETTINGS) || ss.insertSheet(SHEET_SETTINGS);
    ensureHeaders(sSheet, SETTINGS_HEADERS);
    upsertSettingValue(sSheet, 'active_event_id', String(target.eventId), 'ID ของอีเวนต์ที่กำลังเปิดใช้งานอยู่');
    upsertSettingValue(sSheet, 'first_sheet_price', String(Math.round(target.firstSheetPrice)), '');
    upsertSettingValue(sSheet, 'extra_sheet_price', String(Math.round(target.extraSheetPrice)), '');
    upsertSettingValue(sSheet, 'follow_discount', String(Math.round(target.followDiscount)), '');

    var updatedSettings = readSettingsMap(ss);
    var targetDate = getTodayKey();
    var queues = readQueuesByDate(ss, targetDate, target.eventId);
    return jsonOut({
      status: 'success',
      activeEvent: target,
      events: events,
      pricing: buildPricingConfig(updatedSettings, target),
      templates: readTemplatesList(ss, true, target.eventId),
      queues: queues,
      summary: buildQueueSummary(queues)
    });
  } finally {
    lock.releaseLock();
  }
}
