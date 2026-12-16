/**
 * Standalone Photobooth Queue & Payment Intake Backend (Google Apps Script + Google Sheets + Google Drive)
 * Isolated from the main Photobooth server until ready to connect later.
 */

var SHEET_QUEUES = 'Queues';
var SHEET_SETTINGS = 'Settings';
var SHEET_TEMPLATES = 'Templates';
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
  'template_items_json'
];

var SETTINGS_HEADERS = ['key', 'value', 'description'];
var TEMPLATE_HEADERS = ['template_id', 'code_name', 'image_file', 'layout_type', 'is_active', 'display_order'];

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
  ['template_folder_id', '', 'Google Drive Folder ID เก็บรูปเทมเพลต (เว้นว่างให้สร้างอัตโนมัติ)']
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
    if (!settings.admin_pin || settings.template_folder_id === undefined) {
      ensureSettingDefaults(ss.getSheetByName(SHEET_SETTINGS));
      settings = readSettingsMap(ss);
    }
    var role = resolveRole(req.pin, settings);
    if (!role) {
      return jsonOut({ status: 'error', msg: 'invalid_pin' });
    }

    if (action === 'verifyPin') {
      return jsonOut({
        status: 'success',
        role: role,
        pricing: buildPricingConfig(settings),
        templates: readTemplatesList(ss, role === 'admin')
      });
    }

    if (action === 'listQueues') {
      var targetDate = String(req.dateKey || getTodayKey());
      var queues = readQueuesByDate(ss, targetDate);
      return jsonOut({
        status: 'success',
        role: role,
        dateKey: targetDate,
        pricing: buildPricingConfig(settings),
        templates: readTemplatesList(ss, role === 'admin'),
        queues: queues,
        summary: buildQueueSummary(queues)
      });
    }

    if (action === 'createQueue') {
      if (role !== 'cashier') {
        return jsonOut({ status: 'error', msg: 'permission_denied_cashier_only' });
      }
      return handleCreateQueue(ss, settings, req);
    }

    if (action === 'updateQueueStatus') {
      if (role !== 'booth') {
        return jsonOut({ status: 'error', msg: 'permission_denied_booth_only' });
      }
      return handleUpdateQueueStatus(ss, req);
    }

    if (action === 'updateQueueDetails') {
      if (role !== 'booth') {
        return jsonOut({ status: 'error', msg: 'permission_denied_booth_only' });
      }
      return handleUpdateQueueDetails(ss, req);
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
    if (isNaN(tid) || tid <= 0 || isNaN(c) || c < 1 || c > 10) {
      return { error: 'invalid_template' };
    }
    items.push({ templateId: tid, templateName: tname, copies: c });
  }
  if (items.length === 0) {
    var singleId = parseInt(req.templateId, 10);
    var singleCopies = parseInt(req.copies, 10);
    if (isNaN(singleId) || singleId <= 0) return { error: 'invalid_template' };
    if (isNaN(singleCopies) || singleCopies < 1 || singleCopies > 10) return { error: 'invalid_copies' };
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

function handleCreateQueue(ss, settings, req) {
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

  var pricing = buildPricingConfig(settings);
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
    slipUrl = saveSlipToDrive(ss, settings, customerName, req.slipBase64);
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
    var existingToday = readQueuesByDate(ss, dateKey);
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
      template_items_json: JSON.stringify(items)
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

function handleUpdateQueueDetails(ss, req) {
  var queueId = String(req.queueId || '').trim();
  if (!queueId) {
    return jsonOut({ status: 'error', msg: 'missing_queue_id' });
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

    if (parsedItems && parsedItems.items) {
      var itemSummary = summarizeTemplateItems(parsedItems.items);
      if (headers.template_id) sheet.getRange(rowIdx, headers.template_id).setValue(itemSummary.primaryId);
      if (headers.template_name) sheet.getRange(rowIdx, headers.template_name).setValue(itemSummary.label);
      if (headers.copies) sheet.getRange(rowIdx, headers.copies).setValue(itemSummary.totalCopies);
      if (headers.template_items_json) {
        sheet.getRange(rowIdx, headers.template_items_json).setValue(JSON.stringify(parsedItems.items));
      }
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

    return jsonOut({
      status: 'success',
      pricing: buildPricingConfig(readSettingsMap(ss))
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
        display_order: nextOrder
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

function saveSlipToDrive(ss, settings, customerName, slipBase64) {
  var fileId = saveImageToDrive(ss, settings, {
    settingKey: 'slip_folder_id',
    defaultFolderName: 'Photobooth_Slips',
    prefix: 'slip_',
    nameHint: customerName,
    base64: slipBase64
  });
  return 'https://drive.google.com/file/d/' + fileId + '/view';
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

function buildPricingConfig(settings) {
  var first = Number(settings.first_sheet_price);
  var extra = Number(settings.extra_sheet_price);
  var followDisc = Number(settings.follow_discount);
  return {
    firstSheetPrice: !isNaN(first) && first >= 0 ? first : 50,
    extraSheetPrice: !isNaN(extra) && extra >= 0 ? extra : 50,
    followDiscount: !isNaN(followDisc) && followDisc >= 0 ? followDisc : 10
  };
}

function readTemplatesList(ss, includeInactive) {
  var sheet = ss.getSheetByName(SHEET_TEMPLATES);
  var defaultList = function () {
    return DEFAULT_TEMPLATES.map(function (t) {
      return {
        templateId: t[0],
        codeName: t[1],
        imageFile: t[2],
        layoutType: t[3],
        isActive: t[4] === 1,
        displayOrder: t[5]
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
    if (!includeInactive && !active) continue;
    list.push({
      templateId: tid,
      codeName: String(headers.code_name ? row[headers.code_name - 1] || tid : tid),
      imageFile: String(headers.image_file ? row[headers.image_file - 1] || ('/templates/tpl_' + tid + '.png') : ('/templates/tpl_' + tid + '.png')),
      layoutType: String(headers.layout_type ? row[headers.layout_type - 1] || 'custom' : 'custom'),
      isActive: active,
      displayOrder: Number(headers.display_order ? row[headers.display_order - 1] || i : i)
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

function readQueuesByDate(ss, dateKey) {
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
    var rowDate = String(cell(row, 'date_key', '')).trim();
    if (rowDate !== dateKey) continue;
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
      template_items_json: cell(row, 'template_items_json', '')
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
    completedAt: String(r.completed_at || '')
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
