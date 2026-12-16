# Photobooth Queue System (Standalone)

ระบบลงคิว + รับชำระเงิน + ส่งสเปกไปยังจุดคุมกล้องแบบออนไลน์ผ่าน Google Apps Script & Google Sheets (แยกโฟลเดอร์อิสระ ยังไม่เชื่อมกับระบบ Photobooth หลัก)

## 1. ตั้งค่า Google Sheets + Apps Script (ทำครั้งเดียว)
1. สร้าง Google Sheet ใหม่ 1 ไฟล์
2. เปิดเมนู **Extensions (ส่วนขยาย) -> Apps Script**
3. ก๊อปปี้โค้ดทั้งหมดจาก `apps-script/Code.gs` ไปวางทับไฟล์ `Code.gs` ใน Apps Script แล้วกด Save
4. รีเฟรชหน้า Google Sheet แล้วกดเมนู **📸 ระบบคิว Photobooth -> สร้าง / ตรวจสอบแท็บชีททั้งหมด (Setup)** (หรือรันฟังก์ชัน `setupSheets()` ใน Apps Script)
5. แก้ PIN และราคาได้ทันทีในแท็บ **`Settings`**:
   - `admin_pin`: รหัสผ่านสำหรับ Admin แก้ไขราคาและเทมเพลตบนหน้าเว็บ (ค่าเริ่มต้น `9999` — **ควรเปลี่ยนก่อนใช้งานจริง**)
   - `cashier_pin`: รหัสผ่านสำหรับจุดรับเงิน/ลงคิว (ค่าเริ่มต้น `1111` — **ควรเปลี่ยนก่อนใช้งานจริง**)
   - `booth_pin`: รหัสผ่านสำหรับทีมงานคุมกล้อง (ค่าเริ่มต้น `2222` — **ควรเปลี่ยนก่อนใช้งานจริง**)
   - `first_sheet_price` / `extra_sheet_price`: ราคาแผ่นแรก และแผ่นถัดไป
6. ใน Apps Script กด **Deploy -> New deployment**:
   - Type: **Web app**
   - Execute as: **Me**
   - Who has access: **Anyone**
   - คัดลอก **Web app URL** (`https://script.google.com/macros/s/.../exec`) ไปใส่ในหน้าเว็บ (หรือไฟล์ `.env` `VITE_APPS_SCRIPT_URL=...`)

## 2. รัน / Build เว็บ Static (`frontend/`)
```bash
cd queue-system/frontend
npm install
npm run dev       # ทดสอบในเครื่อง
npm run build     # สร้างโฟลเดอร์ dist/ สำหรับอัปโหลดขึ้น Cloudflare Pages / Vercel / Netlify
```

## 3. สิทธิ์การใช้งาน (Permission Matrix)
| Action | Admin PIN | Cashier PIN | Booth PIN |
| :--- | :---: | :---: | :---: |
| `verifyPin` / `listQueues` | ✅ | ✅ (ดูคิวอย่างเดียว) | ✅ |
| `updatePricing` / `saveTemplate` / `deleteTemplate` | ✅ | ❌ (`permission_denied_admin_only`) | ❌ (`permission_denied_admin_only`) |
| `createQueue` (ลงคิว + แนบสลิป Drive) | ❌ | ✅ | ❌ (`permission_denied_cashier_only`) |
| `updateQueueStatus` (`waiting`/`shooting`/`completed`/`cancelled`) | ❌ | ❌ (`permission_denied_booth_only`) | ✅ |
| `updateQueueDetails` (แก้กรอบ/จำนวนใบหน้างาน) | ❌ | ❌ (`permission_denied_booth_only`) | ✅ |
