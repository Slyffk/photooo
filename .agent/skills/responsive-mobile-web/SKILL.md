---
name: responsive-mobile-web
description: >-
  Comprehensive guide and design system rules for Mobile-First, Adaptive, and Fully Responsive Web Applications. Use this skill whenever designing, refactoring, or optimizing web interfaces for mobile phones, tablets, and multi-device screens.
---

# 📱 Responsive & Mobile-First Web Architecture Skill

มาตรฐานการออกแบบและพัฒนาเว็บแอปพลิเคชันให้รองรับการใช้งานบนสมาร์ตโฟน (Mobile), แท็บเล็ต (Tablet) และคอมพิวเตอร์ (Desktop) ได้อย่างสมบูรณ์แบบ 100% ตามหลักสรีรศาสตร์การสัมผัส (Thumb-Friendly Ergonomics) และ Modern CSS / Tailwind CSS

---

## 1. 📐 Breakpoint Matrix & Mobile-First Philosophy

ยึดหลัก **Mobile-First เสมอ**: เขียน Utility Class พื้นฐานสำหรับหน้าจอมือถือขนาดเล็กก่อน แล้วใช้ Breakpoint ขยายสู่หน้าจอใหญ่:

| Screen Type | Viewport Width | Breakpoint Prefix | Design Strategy |
|---|---|:---:|---|
| **Mobile (Portrait)** | `< 640px` (360px - 430px) | `(default)` | Single-column, bottom actions, thumb-friendly tap targets, horizontal snap / tabs |
| **Mobile (Landscape) / Large Phone** | `640px - 767px` | `sm:` | 2-column cards, adaptive paddings |
| **Tablet** | `768px - 1023px` | `md:` | 2 to 3 columns, collapsible drawer, side-by-side elements |
| **Desktop / Laptop** | `1024px - 1439px` | `lg:` | 4-column Kanban, multi-column tables, fixed sidebars |
| **Ultra-Wide** | `>= 1440px` | `xl:`, `2xl:` | Container max-width constraints, comfortable gutters |

> [!IMPORTANT]
> **กฎเหล็ก Mobile-First**: ห้ามเขียนสไตล์ Desktop แล้ว override ด้วย Media Query ย้อนกลับ ให้เขียนค่าเริ่มต้นสำหรับมือถือ แล้วใส่ `md:` หรือ `lg:` สำหรับคอมพิวเตอร์เสมอ

---

## 2. 👆 Touch Targets & Thumb-Zone Ergonomics

บนสมาร์ตโฟน ผู้ใช้ควบคุมด้วยนิ้วโป้ง (Thumb) ไม่ใช่เมาส์:
1. **Minimum Touch Target**: ปุ่ม, ลิงก์, และฟิลด์กรอกข้อมูลต้องมีขนาดแตะได้อย่างน้อย **44x44px** (หรือ `min-h-[44px]` / `p-3`) ป้องกันการกดพลาด
2. **Thumb Zone Layout**:
   - สิ่งสำคัญและปุ่ม Action หลัก (Submit, Create, Filter) ควรอยู่บริเวณ **ด้านล่างของหน้าจอ** (Natural Thumb Zone) หรือใช้ Sticky Bottom Bar
   - ส่วน Header ด้านบนควรเก็บเฉพาะชื่อระบบและ Profile / Quick Hamburger
3. **Safe Area Insets**: รองรับขอบจอโค้งและรอยบาก (Dynamic Island / Home Indicator) ด้วย `env(safe-area-inset-bottom)` และ `env(safe-area-inset-top)`

---

## 3. 🧩 Component Design Patterns for Mobile

### ก. กระดาน Kanban บนมือถือ (Mobile Kanban Patterns)
- **ปัญหา**: การใช้ `grid-cols-1` ทำให้คอลัมน์เรียงต่อกันยาวเป็นกิโลเมตร ผู้ใช้ต้องไถหน้าจอเป็นเวลานานกว่าจะเห็นงานใน In Review หรือ Done
- **แนวทางแก้ที่แนะนำ**:
  1. **Segmented Tab Switcher**: เมนูแท็บด้านบนคอยสลับคอลัมน์ `[To Do (3)] [In Progress (2)] [In Review (1)] [Done (5)]` บนมือถือ แสดงทีละ 1 คอลัมน์เต็มจอ และสลับเป็น 4 คอลัมน์บน `lg:`
  2. **Horizontal Snap Carousel**: จัดเรียงคอลัมน์แนวนอนด้วย `flex overflow-x-auto snap-x snap-mandatory` ปัดซ้าย-ขวาได้แบบ Native Mobile App

### ข. ตารางข้อมูลบนมือถือ (Mobile Responsive Tables)
- ตารางหลายคอลัมน์จะบีบตัวจนอ่านไม่ได้
- **แนวทางแก้**:
  - บนมือถือ (`< 768px`): แปลงตารางเป็น **Card-List View** แสดงข้อมูลสรุปสำคัญ (ชื่องาน, สถานะ, ผู้รับผิดชอบ, กำหนดส่ง)
  - บนแท็บเล็ต/เดสก์ท็อป (`>= 768px`): แสดงเป็น Full HTML Table พร้อม Header ครบถ้วน

### ค. แถบควบคุมและเครื่องมือ (Top Bar & Controls)
- บนมือถือ ปุ่มสั่งงานและตัวสลับสิทธิ์ควรถูกจัดระเบียบ:
  - ใช้ **Bottom Sheet Modal** หรือ Dropdown ขนาดกะทัดรัด
  - ไม่ให้ปุ่ม Wrap ซ้อนกัน 4-5 แถวบดบังพื้นที่คอนเทนต์

### ง. ปฏิทินและไทม์ไลน์ (Calendar & Timeline on Mobile)
- บนเดสก์ท็อป: แสดงเป็น Right Sidebar เคียงข้างกระดาน
- บนมือถือ: แยกเป็นแท็บมุมมอง `[กระดานงาน (Kanban)]` vs `[ปฏิทิน & วันส่ง (Calendar)]` หรือปุ่ม Floating Action Button สำหรับเปิดปฏิทินแบบ Drawer

---

## 4. 🚀 Checklist สำหรับตรวจสอบความพร้อม (Mobile QA Checklist)

- [ ] **Viewport Tag**: มี `<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">` หรือไม่
- [ ] **No Horizontal Overflow**: หน้าเว็บไม่มีแถบ Scroll แนวนอนหลุดโดยไม่ตั้งใจ (`overflow-x-hidden` ใน body / container หลัก)
- [ ] **Readable Typography**: ฟอนต์เนื้อหาไม่เล็กกว่า `13px - 14px` บนมือถือ
- [ ] **Modal & Drawer Usability**: สามารถปิด Drawer หรือ Modal บนมือถือได้ง่ายด้วยปุ่มกากบาทขนาดใหญ่ หรือแตะพื้นหลัง
- [ ] **Form Input Zoom Prevention**: ช่อง Input มีขนาด `text-base` (16px) หรือ `text-sm` ที่ป้องกัน iOS Safari ซูมหน้าจอขณะพิมพ์
