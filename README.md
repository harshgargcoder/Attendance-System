# AttendFlow — Attendance & Leave Management (Website + Android APK)

Full-stack attendance and leave management application built with **React + Vite + Tailwind CSS + Recharts** (Website), **Capacitor Android** (Mobile APK), and **Node.js + Express + MySQL**.

## Features & Role Permissions

- **Teacher (Full Access)**
  - Mark any student **Present** or **Absent** for any date, or use **Mark All Present / Absent** bulk actions.
  - Review student leave requests (**Approve** or **Reject** with optional confirmation notes).
  - View class-wide **Dashboard with Graphs** (14-day Present vs Absent trend area chart, Present/Absent donut breakdown, and per-student attendance rate bar chart).
- **Student**
  - Mark themselves **Present only** for today (cannot mark Absent, cannot mark other students, and cannot overwrite a teacher-finalized record).
  - Apply for leave (start date, end date, reason); leave approval is **exclusively by Teacher confirmation**.
  - View personal **Dashboard with Graphs** and attendance/leave history.

## 1. MySQL Setup

1. Make sure MySQL Server (`localhost:3306`) is running.
2. Edit `server/.env` and set your MySQL password:
   ```env
   DB_HOST=localhost
   DB_PORT=3306
   DB_USER=root
   DB_PASSWORD=your_mysql_password
   DB_NAME=attendflow
   ```
3. On first start, the server automatically creates the `attendflow` database, tables, and demo seed data (you can also inspect `server/schema.sql` in MySQL Workbench).

## 2. Run the Website

```powershell
# Start the backend API + production website
cd server
npm.cmd start
```

Open `http://localhost:4000` in your browser.

For frontend hot-reload development:
```powershell
cd client
npm.cmd run dev
```

### Demo Accounts
- **Teacher:** `teacher@school.edu` / `teacher123`
- **Student:** `alex@school.edu` / `student123`

## 3. Build the Android APK

The native Android project is already generated in `client/android/`.

- **Option A — Android Studio (Recommended on Windows):**
  1. Open `client/android` in Android Studio.
  2. Wait for Gradle sync, then click **Build > Build Bundle(s) / APK(s) > Build APK(s)**.
- **Option B — Command Line (requires Java 21 & Android SDK):**
  ```powershell
  cd client
  npm.cmd run build
  npx.cmd cap sync android
  cd android
  .\gradlew.bat assembleDebug
  ```
  The APK will be at `client/android/app/build/outputs/apk/debug/app-debug.apk`.
- **Option C — GitHub Actions (No local Android SDK needed):**
  Push this repository to GitHub; the workflow in `.github/workflows/build-apk.yml` automatically builds `app-debug.apk` and uploads it as a downloadable artifact.

> **Connecting the APK to your server:** On the APK login screen, tap the gear icon (`Server URL`) and enter your server's LAN IP or deployed URL (e.g. `http://192.168.1.10:4000`).
