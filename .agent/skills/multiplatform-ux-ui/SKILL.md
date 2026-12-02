---
name: multiplatform-ux-ui
description: "Comprehensive UX/UI design system and guidelines for Multi-Platform Web Applications (Desktop, Tablet, Mobile). ออกแบบและวางระบบ UX/UI ทุกแพลตฟอร์ม ครอบคลุม Responsive Bento Grid, Touch Ergonomics, Adaptive Navigation (Icon Rail, Bottom Bar, Slide Drawers), และชุดสี White/Gray/Black/Orange/Yellow"
metadata:
  version: "1.0.0"
  platforms: ["Desktop", "Tablet", "Mobile", "Touch Devices"]
---

# Multi-Platform UX/UI Design System & Ergonomics Guide

คู่มือและระเบียบวิธีออกแบบ UX/UI สำหรับแอปพลิเคชันที่รองรับการใช้งานทุกแพลตฟอร์ม (Universal Responsive & Multi-Platform) ตั้งแต่จอคอมพิวเตอร์ Desktop ขนาดใหญ่, แท็บเล็ต (iPad/Surface), ไปจนถึงสมาร์ตโฟน (iPhone/Android) ทุกสัดส่วนหน้าจอ

---

## 1. Core Principles (หลักการพื้นฐาน)

### 1.1 Device-Native Ergonomics (สรีรศาสตร์ตามอุปกรณ์)
* **Mobile (< 768px):** 
  * ใช้งานด้วยมือเดียว (One-Thumb Zone) เป็นหลัก 
  * การกระทำสำคัญ (Primary Actions, ปุ่มค้นหา, ปุ่มสลับแท็บ) ต้องอยู่ **ขอบล่างของจอ (Bottom Navigation / Floating Action Bar)**
  * ขนาดพื้นที่สัมผัส (Touch Target) ต้องไม่เล็กกว่า **44x44px** (iOS HIG) หรือ **48x48px** (Material Design) พร้อมระยะห่าง (Touch Spacing) อย่างน้อย 8px
  * สลับตารางที่มีคอลัมน์กว้างให้เป็น **Swipeable Card List** หรือ **Adaptive Stacked Cards** เสมอ
* **Tablet (768px - 1024px):**
  * รองรับทั้งแนวตั้ง (Portrait) และแนวนอน (Landscape)
  * ใช้เลย์เอาต์แบบ **2-Column Split Pane (Master-Detail)** โดยลิสต์อยู่ฝั่งซ้าย (40%) และรายละเอียดอยู่ฝั่งขวา (60%)
* **Desktop (> 1024px):**
  * เน้น **Information Density ที่มีสเปซหายใจ (Airy Density)**
  * ใช้ **Left Icon Rail / Slim Sidebar** ที่สามารถพับเก็บ (Collapse) ได้ เพื่อเพิ่มพื้นที่แสดงผลตารางหรือบอร์ด
  * รองรับ Keyboard Shortcuts (Esc, Cmd/Ctrl+K, Enter) และ Hover Micro-interactions

---

## 2. Adaptive Navigation Patterns (รูปแบบการนำทางตามขนาดจอ)

```
┌────────────────────────────────────────────────────────────────────────┐
│ Desktop (> 1024px)                                                     │
│ ┌────┬───────────────────────────────────────────────────────────────┐ │
│ │Left│ Top Header / Search / Pill Filter                             │ │
│ │Icon│───────────────────────────────────────────────────────────────│ │
│ │Rail│ Main Bento Dashboard (Grid 2–3 Columns)                       │ │
│ └────┴───────────────────────────────────────────────────────────────┘ │
├────────────────────────────────────────────────────────────────────────┤
│ Mobile (< 768px)                                                       │
│ ┌────────────────────────────────────────────────────────────────────┐ │
│ │ Compact Top Bar (Logo, Profile Avatar, Notification)              │ │
│ │ Scrollable Pill Filter (แนวนอน Swipeable)                          │ │
│ │ Single Column Feed / Stacked Task Cards                            │ │
│ │ Bottom Floating Pill Navigation (🏠 Home | 📋 Tasks | ➕ Add | ⚙️)   │ │
│ └────────────────────────────────────────────────────────────────────┘ │
└────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Visual Language & Token System (MobiLib Palette)

### 3.1 Color Palette (ขาว • เทา • ดำ • ส้ม • เหลือง)
* **Canvas & Surface:**
  * Background Base: `#F8F9FA` (Soft Gray) / `#FAF6EB` (Warm Ivory Canvas)
  * Surface Card: `#FFFFFF` (Pure White, Rounded 18–24px)
  * Surface Muted: `#F3F4F6` (Zinc/Gray 100)
* **Text & Contrast:**
  * Heading / Primary Text: `#09090B` (Rich Dark Zinc-950)
  * Secondary / Muted Text: `#71717A` (Zinc 500)
  * Border Hairline: `rgba(0, 0, 0, 0.06)` หรือ `#E4E4E7`
* **Brand Accents (เหลือง & ส้ม):**
  * **MobiLib Yellow (`#FDB813` / `#EAB308`):** สีหลักประจำอัตลักษณ์องค์กร ใช้สำหรับ Logo Badge, Highlight Tags, คะแนนความสำเร็จ, แท็กโครงการเด่น
  * **Action Orange (`#F97316` / `#EA580C`):** สีแอ็กชันหลัก ใช้สำหรับปุ่มกดสำคัญ (Primary CTA), ป้ายสถานะงานที่ต้องเร่งมือ (In Progress / Action Required), และแจ้งเตือน SLA
* **Semantic Status Colors:**
  * Active / To Do: `#3B82F6` (Blue Soft Pill)
  * In Progress: `#F97316` (Warm Orange Pill)
  * Pending Review / Revision: `#E11D48` (Rose Red Soft Pill)
  * Done / Success: `#10B981` (Emerald Green Soft Pill)

---

## 4. Bento Grid & Card Architecture

* **Border Radius:**
  * Cards & Containers: `rounded-2xl` (16px) ถึง `rounded-3xl` (24px)
  * Buttons & Pills: `rounded-xl` (12px) หรือ `rounded-full` (999px)
* **Elevation & Shadows:**
  * หลีกเลี่ยงเงาสีดำเข้ม ให้ใช้ Soft Diffused Shadow:
    `box-shadow: 0 4px 20px -4px rgba(0, 0, 0, 0.04), 0 2px 6px -1px rgba(0, 0, 0, 0.02);`
* **Bento Rhythms:**
  * ผสมผสานกล่องขนาด `col-span-2` สำหรับโมดูลสำคัญ (เช่น แผนภูมิสถิติ หรือ Sprint Focus) กับกล่องขนาด `col-span-1` สำหรับมาตรวัดย่อย (เช่น ด่วน < 24 ชม., รอตรวจ)

---

## 5. Touch & Mobile Usability Checklist

- [ ] **No Tiny Icons:** ไอคอนคลิกได้ต้องมี padding หุ้มขนาดไม่ต่ำกว่า 44px
- [ ] **Bottom Drawers over Centered Modals on Mobile:** บนจอมือถือ กล่องรายละเอียดงานควรเลื่อนขึ้นมาจากขอบล่าง (Bottom Sheet Drawer) พร้อมขีดลาก (Drag Handle) เพื่อให้ใช้นิ้วโป้งปัดปิดได้ง่าย
- [ ] **Horizontal Swiping for Pills:** ตัวกรองโครงการและหมวดหมู่ต้องสามารถเลื่อนซ้าย-ขวาได้นุ่มนวล (`overflow-x: auto; scrollbar-width: none;`)
- [ ] **Safe Area Insets:** รองรับรอยบากและแถบ Home Bar ของมือถือด้วย `env(safe-area-inset-bottom)` และ `env(safe-area-inset-top)`
- [ ] **Instant Feedback:** ทุกการแตะ/คลิก ต้องมี Micro-animation หรือ State Active เช่น `active:scale-[0.98]`
