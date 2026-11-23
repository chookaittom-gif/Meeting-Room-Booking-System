---
id: 2
title: "Update handoff.md after every successful commit and deploy"
status: actioned
type: internal
skill: []
proposes_skill: []
target_file: ["AGENTS.md", "GEMINI.md", ".github/copilot-instructions.md"]
siblings_checked: "none — targets project instruction files (AGENTS/GEMINI/copilot trio per observation 0001), not a skill family"
area: "workflow-automation / handoff documentation"
date: 2026-11-01
session_context: "Meeting Room Booking System — responsive audit fixes + monthly report feature; user set standing rule 'ทดสอบผ่าน commit และ deploy แล้วให้บันทึกลง handoff.md ในโปรเจ็คเสมอ'; extends the workflow actioned in observation 0001"
parked_until:
resolved: 2026-11-01
resolution: "User requested in-session action — added step 4 (Handoff: update handoff.md + Latest Deployed Version after every deploy, as its own docs: commit) to the 'Project Workflow: Test-Pass -> Auto-Commit & Deploy' section of AGENTS.md, GEMINI.md and .github/copilot-instructions.md (commit b549d33)"
reference:
commands_verified: "npm test, npm run typecheck, npm run build:worker (PASS 2026-11-01); handoff.md updated manually on request same day (commit 3827a14)"
---

**Issue:** งานของวันที่ 1 พ.ย. 2569 (responsive audit fixes + monthly report feature) เสร็จสมบูรณ์พร้อม commit/deploy แล้ว แต่ handoff.md ไม่ได้รับการอัปเดตจนกว่าผู้ใช้จะขอแยกต่างหาก — เอกสาร handoff จึงตกเทรนด์กับ production (ก่อนหน้านี้ยังชี้ deploy version เก่า 6c6a517 ทั้งที่ HEAD ไปไกลแล้ว) ผู้ใช้จึงกำหนดกติกา: "ทดสอบผ่าน → commit และ deploy แล้วให้บันทึกลง handoff.md ในโปรเจ็คเสมอ"

**Suggested improvement:** ขยาย workflow section ใน AGENTS.md / GEMINI.md / .github/copilot-instructions.md (ตามที่ observation 0001 actioned ไว้) จาก "Test-Pass -> Auto-Commit & Deploy" ให้มีขั้นที่ 4: "Handoff: หลัง deploy สำเร็จ ให้อัปเดต handoff.md (งานล่าสุด + Latest Deployed Version/commit) พร้อมกันทุกครั้ง" — ต่อท้าย numbered list เดิมใน section "Project Workflow: Test-Pass -> Auto-Commit & Deploy"

**Principle:** ทุกครั้งที่ workflow อัตโนมัติสร้าง artifact ถาวร (deploy), เอกสาร handoff ที่อ้างอิงสถานะ production ต้องเป็นส่วนหนึ่งของ pipeline เอง ไม่ใช่ภาระที่ต้องจำแยกต่างหาก — มิฉะนั้นเอกสารจะล้าหลัง production เสมอ
