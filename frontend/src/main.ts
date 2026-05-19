import "./style.css";

type View = "dashboard" | "students" | "classes" | "sis" | "attendance" | "exams" | "fees" | "announcements";
const API = "http://localhost:5000/api/v1";

const state: {
  token: string | null;
  view: View;
  user: { id: number; name: string; role: string; email: string } | null;
} = { token: null, view: "dashboard", user: null };

function q<T extends Element>(s: string) {
  return document.querySelector<T>(s);
}

function toast(message: string, kind: "success" | "error" | "info" = "info") {
  const c = q<HTMLDivElement>("#toast-container");
  if (!c) return;
  const d = document.createElement("div");
  d.className = `toast toast-${kind}`;
  d.textContent = message;
  c.appendChild(d);
  setTimeout(() => {
    d.classList.add("toast-fade");
    setTimeout(() => d.remove(), 220);
  }, 1800);
}

async function api(path: string, options: RequestInit = {}) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (state.token) headers.Authorization = `Bearer ${state.token}`;
  const res = await fetch(`${API}${path}`, { ...options, headers: { ...headers, ...(options.headers || {}) } });
  if (!res.ok) throw new Error(await res.text());
  if (res.status === 204) return null;
  return res.json();
}

function setView(view: View) {
  const shouldAnimate = state.view !== view;
  state.view = view;
  document.querySelectorAll<HTMLElement>("[data-section]").forEach((el) => {
    const active = el.getAttribute("data-section") === view;
    el.style.display = active ? "" : "none";
    if (!active) {
      el.classList.remove("section-active");
      return;
    }
    if (shouldAnimate) {
      el.classList.remove("section-active");
      requestAnimationFrame(() => el.classList.add("section-active"));
    } else if (!el.classList.contains("section-active")) {
      el.classList.add("section-active");
    }
  });
  document.querySelectorAll<HTMLAnchorElement>("a[data-view]").forEach((a) => {
    a.classList.toggle("active", a.getAttribute("data-view") === view);
  });
  if (view === "dashboard") void loadDashboard();
  if (view === "students") void loadStudents();
  if (view === "classes") void loadClassesList();
  if (view === "sis") {
    void loadGuardians();
    void loadAcademicYears();
    void loadEnrollments();
  }
  if (view === "attendance") void loadClassesIntoSelect();
  if (view === "exams") void loadExams();
  if (view === "fees") {
    void loadFeeStructures();
    void loadInvoices();
    void loadPayments();
  }
  if (view === "announcements") void loadAnnouncements();
}

function num(id: string) {
  const v = q<HTMLInputElement>(`#${id}`)?.value;
  return v ? Number(v) : null;
}

function txt(id: string) {
  return q<HTMLInputElement>(`#${id}`)?.value?.trim() || "";
}

function val(id: string) {
  return q<HTMLSelectElement>(`#${id}`)?.value?.trim() || "";
}

async function loadDashboard() {
  try {
    const s = await api("/dashboard/summary");
    (q("#metric-students") as HTMLElement).textContent = String(s.students || 0);
    (q("#metric-classes") as HTMLElement).textContent = String(s.classes || 0);
    (q("#metric-unpaid") as HTMLElement).textContent = String(s.unpaid_invoices || 0);
    (q("#metric-attendance") as HTMLElement).textContent = `${s.attendance_today_pct || 0}%`;
    (q("#metric-exams") as HTMLElement).textContent = String(s.exams || 0);
    (q("#metric-announcements") as HTMLElement).textContent = String(s.announcements || 0);
  } catch {}
}

async function loadClassesIntoSelect() {
  try {
    const rows = await api("/classes");
    const html = '<option value="">Select</option>' + rows.map((r: any) => `<option value="${r.id}">${r.name}</option>`).join("");
    ["student-class-select", "attendance-class-select", "enroll-class-id"].forEach((id) => {
      const s = q<HTMLSelectElement>(`#${id}`);
      if (s) s.innerHTML = html;
    });
  } catch {}
}

async function loadStudents() {
  const c = q<HTMLDivElement>("#students-list");
  try {
    const rows = await api("/students");
    const s = q<HTMLSelectElement>("#enroll-student-id");
    if (s) {
      s.innerHTML =
        '<option value="">Select</option>' +
        rows.map((r: any) => `<option value="${r.id}">${r.first_name} ${r.last_name} (#${r.id})</option>`).join("");
    }
    if (!c) return;
    c.innerHTML = `<table class="table table-compact"><thead><tr><th>ID</th><th>Name</th><th>Admission</th><th>Class</th></tr></thead><tbody>${rows
      .map((r: any) => `<tr><td>${r.id}</td><td>${r.first_name} ${r.last_name}</td><td>${r.admission_no || "-"}</td><td>${r.class_id || "-"}</td></tr>`)
      .join("")}</tbody></table>`;
  } catch {
    if (c) c.textContent = "Unable to load students";
  }
}

async function loadClassesList() {
  const c = q<HTMLDivElement>("#classes-list");
  try {
    const rows = await api("/classes");
    if (!c) return;
    c.innerHTML = `<table class="table table-compact"><thead><tr><th>ID</th><th>Name</th><th>Teacher</th></tr></thead><tbody>${rows
      .map((r: any) => `<tr><td>${r.id}</td><td>${r.name}</td><td>${r.class_teacher_id || "-"}</td></tr>`)
      .join("")}</tbody></table>`;
  } catch {
    if (c) c.textContent = "Unable to load classes";
  }
}

async function loadGuardians() {
  const c = q<HTMLDivElement>("#guardians-list");
  try {
    const rows = await api("/guardians");
    const s = q<HTMLSelectElement>("#link-guardian-id");
    if (s) s.innerHTML = '<option value="">Select</option>' + rows.map((r: any) => `<option value="${r.id}">${r.name}</option>`).join("");
    if (!c) return;
    c.innerHTML = `<ul class="list-compact">${rows.map((r: any) => `<li><span>${r.name}</span><span class="badge-soft">${r.relation || "-"}</span></li>`).join("")}</ul>`;
  } catch {
    if (c) c.textContent = "Unable to load guardians";
  }
}

async function loadAcademicYears() {
  const c = q<HTMLDivElement>("#academic-years-list");
  try {
    const rows = await api("/academic-years");
    const s = q<HTMLSelectElement>("#enroll-year-id");
    if (s) s.innerHTML = '<option value="">Select</option>' + rows.map((r: any) => `<option value="${r.id}">${r.name}</option>`).join("");
    if (!c) return;
    c.innerHTML = `<ul class="list-compact">${rows.map((r: any) => `<li><span>${r.name}</span><span class="badge-soft">${r.start_date || "-"} to ${r.end_date || "-"}</span></li>`).join("")}</ul>`;
  } catch {
    if (c) c.textContent = "Unable to load academic years";
  }
}

async function loadEnrollments() {
  const c = q<HTMLDivElement>("#enrollments-list");
  try {
    const rows = await api("/enrollments");
    if (!c) return;
    c.innerHTML = `<table class="table table-compact"><thead><tr><th>ID</th><th>Student</th><th>Class</th><th>Year</th><th>Status</th></tr></thead><tbody>${rows
      .map((r: any) => `<tr><td>${r.id}</td><td>${r.student_id}</td><td>${r.class_id || "-"}</td><td>${r.academic_year_id || "-"}</td><td>${r.status || "-"}</td></tr>`)
      .join("")}</tbody></table>`;
  } catch {
    if (c) c.textContent = "Unable to load enrollments";
  }
}

async function loadAttendanceStudents() {
  const classId = q<HTMLSelectElement>("#attendance-class-select")?.value;
  const c = q<HTMLDivElement>("#attendance-class-list");
  if (!classId || !c) return;
  try {
    const rows = await api(`/classes/${classId}/students`);
    c.innerHTML = `<table class="table"><thead><tr><th>Student</th><th>Status</th><th>Remarks</th></tr></thead><tbody>${rows
      .map(
        (r: any) =>
          `<tr data-sid="${r.id}"><td>${r.first_name} ${r.last_name}</td><td><select class="attendance-status"><option>present</option><option>absent</option><option>late</option></select></td><td><input class="attendance-remarks" /></td></tr>`,
      )
      .join("")}</tbody></table><button id="save-attendance" class="btn btn-primary mt-1" type="button"><span class="btn-icon">✓</span><span class="btn-label">Save attendance</span></button>`;
    q<HTMLButtonElement>("#save-attendance")?.addEventListener("click", async () => {
      const date = new Date().toISOString().slice(0, 10);
      const records: any[] = [];
      document.querySelectorAll<HTMLTableRowElement>("#attendance-class-list tr[data-sid]").forEach((tr) => {
        records.push({
          student_id: Number(tr.getAttribute("data-sid")),
          status: (tr.querySelector(".attendance-status") as HTMLSelectElement).value,
          remarks: (tr.querySelector(".attendance-remarks") as HTMLInputElement).value || "",
        });
      });
      await api(`/attendance/class/${classId}/date/${date}`, { method: "POST", body: JSON.stringify({ records }) });
      toast("Attendance saved", "success");
      void loadDashboard();
    });
  } catch {
    c.textContent = "Unable to load class students";
  }
}

async function loadStudentAttendance() {
  const sid = num("attendance-student-id");
  const c = q<HTMLDivElement>("#attendance-student-list");
  if (!sid || !c) return;
  try {
    const rows = await api(`/attendance/student/${sid}`);
    c.innerHTML = `<table class="table table-compact"><thead><tr><th>Date</th><th>Status</th><th>Remarks</th></tr></thead><tbody>${rows
      .map((r: any) => `<tr><td>${r.date}</td><td>${r.status}</td><td>${r.remarks || "-"}</td></tr>`)
      .join("")}</tbody></table>`;
  } catch {
    c.textContent = "Unable to load attendance";
  }
}

async function loadExams() {
  const c = q<HTMLDivElement>("#exams-list");
  try {
    const rows = await api("/exams");
    if (!c) return;
    c.innerHTML = `<ul class="list-compact">${rows
      .map((r: any) => `<li><span>${r.name}${r.term ? ` - ${r.term}` : ""}</span><span class="badge-soft">#${r.id}</span></li>`)
      .join("")}</ul>`;
  } catch {
    if (c) c.textContent = "Unable to load exams";
  }
}

async function loadExamSchedules() {
  const examId = num("schedule-exam-id");
  const c = q<HTMLDivElement>("#exam-schedules-list");
  if (!examId || !c) return;
  try {
    const rows = await api(`/exams/${examId}/schedules`);
    c.innerHTML = `<table class="table table-compact"><thead><tr><th>ID</th><th>Class</th><th>Subject</th><th>Date</th></tr></thead><tbody>${rows
      .map((r: any) => `<tr><td>${r.id}</td><td>${r.class_id || "-"}</td><td>${r.subject}</td><td>${r.date || "-"}</td></tr>`)
      .join("")}</tbody></table>`;
  } catch {
    c.textContent = "Unable to load exam schedules";
  }
}

async function loadFeeStructures() {
  const c = q<HTMLDivElement>("#fee-structures-list");
  try {
    const rows = await api("/fee-structures");
    if (!c) return;
    c.innerHTML = `<table class="table table-compact"><thead><tr><th>ID</th><th>Class</th><th>Category</th><th>Amount</th><th>Frequency</th></tr></thead><tbody>${rows
      .map((r: any) => `<tr><td>${r.id}</td><td>${r.class_id || "-"}</td><td>${r.fee_category_id}</td><td>${r.amount}</td><td>${r.frequency || "-"}</td></tr>`)
      .join("")}</tbody></table>`;
  } catch {
    if (c) c.textContent = "Unable to load fee structures";
  }
}

async function loadInvoices() {
  const c = q<HTMLDivElement>("#invoices-list");
  try {
    const rows = await api("/invoices");
    if (!c) return;
    c.innerHTML = `<table class="table table-compact"><thead><tr><th>ID</th><th>Invoice</th><th>Student</th><th>Total</th><th>Status</th></tr></thead><tbody>${rows
      .map((r: any) => `<tr><td>${r.id}</td><td>${r.invoice_no}</td><td>${r.student_id}</td><td>${r.total_amount}</td><td>${r.status || "-"}</td></tr>`)
      .join("")}</tbody></table>`;
  } catch {
    if (c) c.textContent = "Unable to load invoices";
  }
}

async function loadPayments() {
  const c = q<HTMLDivElement>("#payments-list");
  try {
    const rows = await api("/payments");
    if (!c) return;
    c.innerHTML = `<table class="table table-compact"><thead><tr><th>ID</th><th>Invoice</th><th>Amount</th><th>Method</th><th>Date</th></tr></thead><tbody>${rows
      .map((r: any) => `<tr><td>${r.id}</td><td>${r.invoice_id}</td><td>${r.amount}</td><td>${r.method || "-"}</td><td>${r.payment_date || "-"}</td></tr>`)
      .join("")}</tbody></table>`;
  } catch {
    if (c) c.textContent = "Unable to load payments";
  }
}

async function loadAnnouncements() {
  const c = q<HTMLDivElement>("#announcements-list");
  const classId = num("announcement-filter-class-id");
  const query = classId ? `?class_id=${classId}` : "";
  try {
    const rows = await api(`/announcements${query}`);
    if (!c) return;
    if (!Array.isArray(rows) || rows.length === 0) {
      c.innerHTML = `<div class="text-muted small-text">No announcements available for your audience yet.</div>`;
      return;
    }
    c.innerHTML = `<div class="announcement-list">${rows
      .map((r: any) => {
        const dateRange =
          r.visible_from || r.visible_to
            ? `${r.visible_from || "Any time"} - ${r.visible_to || "No end date"}`
            : "Always visible";
        const targetLabel =
          r.target_type === "role"
            ? `Role: ${r.target_roles || "-"}`
            : r.target_type === "class"
              ? "Class-targeted"
              : "All users";
        return `
          <article class="announcement-card">
            <div class="announcement-card-head">
              <h3>${r.title}</h3>
              <span class="badge-soft">${targetLabel}</span>
            </div>
            <p>${r.body}</p>
            <div class="announcement-meta">
              <span>Visible: ${dateRange}</span>
              <span>By: ${r.created_by_name || "Admin"}</span>
            </div>
          </article>
        `;
      })
      .join("")}</div>`;
  } catch {
    if (c) c.textContent = "Unable to load announcements";
  }
}

const NAV: { view: View; label: string; icon: string }[] = [
  { view: "dashboard", label: "Dashboard", icon: "📊" },
  { view: "students", label: "Students", icon: "🎓" },
  { view: "classes", label: "Classes", icon: "🏫" },
  { view: "sis", label: "SIS Extras", icon: "📋" },
  { view: "attendance", label: "Attendance", icon: "✅" },
  { view: "exams", label: "Exams", icon: "📝" },
  { view: "fees", label: "Fees", icon: "💰" },
  { view: "announcements", label: "Announcements", icon: "📢" },
];

function btnHtml(label: string, kind: "primary" | "secondary" | "ghost" = "primary", icon = "", type: "button" | "submit" = "button", id = "") {
  const ic = icon ? `<span class="btn-icon">${icon}</span>` : "";
  const idAttr = id ? ` id="${id}"` : "";
  return `<button class="btn btn-${kind}" type="${type}"${idAttr}>${ic}<span class="btn-label">${label}</span></button>`;
}

function initDynamicButtons() {
  document.addEventListener("click", (e) => {
    const target = (e.target as HTMLElement).closest<HTMLButtonElement>("button.btn, button.btn-primary, button.btn-secondary");
    if (!target || target.disabled || target.classList.contains("is-loading")) return;
    const rect = target.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height);
    const ripple = document.createElement("span");
    ripple.className = "btn-ripple";
    ripple.style.width = ripple.style.height = `${size}px`;
    ripple.style.left = `${e.clientX - rect.left - size / 2}px`;
    ripple.style.top = `${e.clientY - rect.top - size / 2}px`;
    target.appendChild(ripple);
    ripple.addEventListener("animationend", () => ripple.remove());
  });
}

function render() {
  const app = q<HTMLDivElement>("#app");
  if (!app) return;
  const navHtml = NAV.map(
    (n) =>
      `<a href="#" data-view="${n.view}" class="${n.view === "dashboard" ? "active" : ""}"><span class="nav-icon">${n.icon}</span>${n.label}</a>`,
  ).join("");
  app.innerHTML = `
  <div class="layout">
    <header class="topbar">
      <div class="logo"><div class="logo-pill"></div><span>School Management</span></div>
      <div class="topbar-right"><span class="role-badge" id="current-role">Guest</span><span id="current-user-name">Not signed in</span></div>
    </header>
    <div class="body">
      <aside class="sidebar">
        <div class="sidebar-section-label">Navigation</div>
        <nav>${navHtml}</nav>
      </aside>
      <main class="content">
        <section id="login-panel">
          <div class="login-card">
            <div class="content-title"><h1>Welcome back</h1><p>Sign in with admin@example.com / admin123</p></div>
          <form id="login-form" class="simple-form mt-2">
            <label>Email<input id="login-email" type="email" value="admin@example.com" /></label>
            <label>Password<input id="login-password" type="password" value="admin123" /></label>
            ${btnHtml("Sign in", "primary", "→", "submit", "login-submit-btn")}
            <div id="login-message" class="text-muted small-text"></div>
          </form>
          </div>
        </section>
        <section id="app-shell" style="display:none;">
          <section data-section="dashboard">
            <div class="section-header"><h2>Dashboard</h2><p>Overview of your school at a glance</p></div>
            <div class="cards-row">
              <div class="metric-card metric-students"><div class="metric-card-head"><span class="metric-icon">🎓</span></div><div class="metric-label">Students</div><div id="metric-students" class="metric-value">0</div></div>
              <div class="metric-card metric-classes"><div class="metric-card-head"><span class="metric-icon">🏫</span></div><div class="metric-label">Classes</div><div id="metric-classes" class="metric-value">0</div></div>
              <div class="metric-card metric-unpaid"><div class="metric-card-head"><span class="metric-icon">💳</span></div><div class="metric-label">Unpaid invoices</div><div id="metric-unpaid" class="metric-value">0</div></div>
              <div class="metric-card metric-attendance"><div class="metric-card-head"><span class="metric-icon">✅</span></div><div class="metric-label">Attendance today</div><div id="metric-attendance" class="metric-value">0%</div></div>
            </div>
            <div class="cards-row">
              <div class="metric-card metric-exams"><div class="metric-card-head"><span class="metric-icon">📝</span></div><div class="metric-label">Exams</div><div id="metric-exams" class="metric-value">0</div></div>
              <div class="metric-card metric-announcements"><div class="metric-card-head"><span class="metric-icon">📢</span></div><div class="metric-label">Announcements</div><div id="metric-announcements" class="metric-value">0</div></div>
            </div>
          </section>
          <section data-section="students" style="display:none;">
            <div class="panel"><form id="student-form" class="simple-form"><label>First name<input id="student-first-name"/></label><label>Last name<input id="student-last-name"/></label><label>Admission #<input id="student-admission-no"/></label><label>Class<select id="student-class-select"><option value="">Select</option></select></label>${btnHtml("Create student", "primary", "+", "submit")}</form></div>
            <div class="panel mt-2">${btnHtml("Refresh", "secondary", "↻", "button", "students-refresh")}<div id="students-list" class="mt-2 text-muted small-text"></div></div>
          </section>
          <section data-section="classes" style="display:none;">
            <div class="panel"><form id="class-form" class="simple-form"><label>Class name<input id="class-name"/></label><label>Teacher ID<input id="class-teacher-id" type="number"/></label>${btnHtml("Create class", "primary", "+", "submit")}</form></div>
            <div class="panel mt-2">${btnHtml("Refresh", "secondary", "↻", "button", "classes-refresh")}<div id="classes-list" class="mt-2 text-muted small-text"></div></div>
          </section>
          <section data-section="sis" style="display:none;">
            <div class="panel"><div class="panel-title">Guardians</div><form id="guardian-form" class="simple-form mt-1"><label>Name<input id="guardian-name"/></label><label>Phone<input id="guardian-phone"/></label><label>Relation<input id="guardian-relation"/></label><button class="btn btn-primary" type="submit">Save guardian</button></form><div id="guardians-list" class="mt-2"></div></div>
            <div class="panel mt-2"><div class="panel-title">Academic Years</div><form id="academic-year-form" class="simple-form mt-1"><label>Name<input id="year-name"/></label><label>Start<input id="year-start" type="date"/></label><label>End<input id="year-end" type="date"/></label><button class="btn btn-secondary" type="submit">Save year</button></form><div id="academic-years-list" class="mt-2"></div></div>
            <div class="panel mt-2"><div class="panel-title">Enrollments</div><form id="enrollment-form" class="simple-form mt-1"><label>Student<select id="enroll-student-id"><option value="">Select</option></select></label><label>Class<select id="enroll-class-id"><option value="">Select</option></select></label><label>Year<select id="enroll-year-id"><option value="">Select</option></select></label><button class="btn btn-secondary" type="submit">Create enrollment</button></form><div id="enrollments-list" class="mt-2"></div></div>
          </section>
          <section data-section="attendance" style="display:none;">
            <div class="panel"><label>Class<select id="attendance-class-select"><option value="">Select</option></select></label><button id="attendance-load-class" class="btn btn-secondary mt-1">Load class</button><div id="attendance-class-list" class="mt-2"></div></div>
            <div class="panel mt-2"><label>Student ID<input id="attendance-student-id" type="number"/></label><button id="attendance-load-student" class="btn btn-secondary mt-1">Load attendance</button><div id="attendance-student-list" class="mt-2"></div></div>
          </section>
          <section data-section="exams" style="display:none;">
            <div class="panel"><form id="exam-form" class="simple-form"><label>Name<input id="exam-name"/></label><label>Term<input id="exam-term"/></label><button class="btn btn-primary" type="submit">Create exam</button></form><div id="exams-list" class="mt-2"></div></div>
            <div class="panel mt-2"><form id="schedule-form" class="simple-form"><label>Exam ID<input id="schedule-exam-id" type="number"/></label><label>Class ID<input id="schedule-class-id" type="number"/></label><label>Subject<input id="schedule-subject"/></label><label>Date<input id="schedule-date" type="date"/></label><label>Max marks<input id="schedule-max-marks" type="number"/></label><button class="btn btn-secondary" type="submit">Add schedule</button></form><button id="load-schedules" class="btn btn-secondary mt-1">Load schedules</button><div id="exam-schedules-list" class="mt-2"></div></div>
            <div class="panel mt-2"><form id="marks-form" class="simple-form"><label>Exam ID<input id="marks-exam-id" type="number"/></label><label>Schedule ID<input id="marks-schedule-id" type="number"/></label><label>Student ID<input id="marks-student-id" type="number"/></label><label>Marks<input id="marks-obtained" type="number" step="0.01"/></label><label>Grade<input id="marks-grade"/></label><button class="btn btn-secondary" type="submit">Save marks</button></form></div>
            <div class="panel mt-2"><label>Report student ID<input id="report-student-id" type="number"/></label><label>Exam ID (optional)<input id="report-exam-id" type="number"/></label><button id="load-report-card" class="btn btn-secondary mt-1">Load report card</button><div id="report-card" class="mt-2"></div></div>
          </section>
          <section data-section="fees" style="display:none;">
            <div class="panel"><form id="fee-structure-form" class="simple-form"><label>Class ID<input id="fee-class-id" type="number"/></label><label>Category ID<input id="fee-category-id" type="number"/></label><label>Amount<input id="fee-amount" type="number" step="0.01"/></label><label>Frequency<input id="fee-frequency"/></label><button class="btn btn-primary" type="submit">Save structure</button></form><div id="fee-structures-list" class="mt-2"></div></div>
            <div class="panel mt-2"><form id="invoice-form" class="simple-form"><label>Student ID<input id="invoice-student-id" type="number"/></label><label>Total<input id="invoice-total" type="number" step="0.01"/></label><label>Due date<input id="invoice-due-date" type="date"/></label><button class="btn btn-secondary" type="submit">Generate invoice</button></form><div id="invoices-list" class="mt-2"></div></div>
            <div class="panel mt-2"><form id="payment-form" class="simple-form"><label>Invoice ID<input id="payment-invoice-id" type="number"/></label><label>Amount<input id="payment-amount" type="number" step="0.01"/></label><label>Method<input id="payment-method"/></label><label>Date<input id="payment-date" type="date"/></label><button class="btn btn-secondary" type="submit">Record payment</button></form><div id="payments-list" class="mt-2"></div></div>
          </section>
          <section data-section="announcements" style="display:none;">
            <div class="panel" id="announcements-create-panel">
              <div class="panel-title">Publish announcement</div>
              <form id="announcement-form" class="simple-form mt-1">
                <label>Title<input id="announcement-title"/></label>
                <label>Body<textarea id="announcement-body" rows="3"></textarea></label>
                <label>Target type
                  <select id="announcement-target-type">
                    <option value="all">all</option>
                    <option value="role">role</option>
                    <option value="class">class</option>
                  </select>
                </label>
                <label>Target role<input id="announcement-target-role" placeholder="teacher/student/parent"/></label>
                <label>Target class ID<input id="announcement-target-class-id" type="number"/></label>
                <label>Visible from<input id="announcement-visible-from" type="date"/></label>
                <label>Visible to<input id="announcement-visible-to" type="date"/></label>
                ${btnHtml("Publish", "primary", "📢", "submit")}
              </form>
            </div>
            <div class="panel mt-2">
              <div class="panel-title">Announcements feed</div>
              <div class="simple-form mt-1">
                <label>Class filter (for class-targeted notices)
                  <input id="announcement-filter-class-id" type="number" placeholder="Optional class ID"/>
                </label>
                ${btnHtml("Refresh announcements", "secondary", "↻", "button", "announcements-refresh")}
              </div>
              <div id="announcements-list" class="mt-2"></div>
            </div>
          </section>
        </section>
      </main>
    </div>
  </div>
  <div id="toast-container" class="toast-container"></div>`;
}

function bindEvents() {
  document.querySelectorAll<HTMLAnchorElement>("a[data-view]").forEach((a) => {
    a.addEventListener("click", (e) => {
      e.preventDefault();
      const v = a.getAttribute("data-view") as View;
      setView(v);
    });
  });

  q<HTMLFormElement>("#login-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    try {
      const data = await api("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: txt("login-email"), password: txt("login-password") }),
      });
      state.token = data.token;
      state.user = data.user;
      (q("#current-role") as HTMLElement).textContent = String(data.user.role).toUpperCase();
      (q("#current-user-name") as HTMLElement).textContent = data.user.name;
      (q("#login-panel") as HTMLElement).style.display = "none";
      (q("#app-shell") as HTMLElement).style.display = "";
      const createPanel = q<HTMLElement>("#announcements-create-panel");
      if (createPanel) createPanel.style.display = data.user.role === "admin" ? "" : "none";
      await Promise.all([loadClassesIntoSelect(), loadStudents(), loadClassesList(), loadDashboard()]);
      toast("Signed in", "success");
    } catch {
      (q("#login-message") as HTMLElement).textContent = "Login failed";
      toast("Login failed", "error");
    }
  });

  q<HTMLFormElement>("#student-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await api("/students", { method: "POST", body: JSON.stringify({ first_name: txt("student-first-name"), last_name: txt("student-last-name"), admission_no: txt("student-admission-no") || null, class_id: num("student-class-select") }) });
    toast("Student created", "success");
    await Promise.all([loadStudents(), loadDashboard()]);
  });
  q<HTMLButtonElement>("#students-refresh")?.addEventListener("click", () => void loadStudents());

  q<HTMLFormElement>("#class-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await api("/classes", { method: "POST", body: JSON.stringify({ name: txt("class-name"), class_teacher_id: num("class-teacher-id") }) });
    toast("Class created", "success");
    await Promise.all([loadClassesIntoSelect(), loadClassesList(), loadDashboard()]);
  });
  q<HTMLButtonElement>("#classes-refresh")?.addEventListener("click", () => void loadClassesList());

  q<HTMLFormElement>("#guardian-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await api("/guardians", { method: "POST", body: JSON.stringify({ name: txt("guardian-name"), phone: txt("guardian-phone") || null, relation: txt("guardian-relation") || null }) });
    toast("Guardian saved", "success");
    await loadGuardians();
  });
  q<HTMLFormElement>("#academic-year-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await api("/academic-years", { method: "POST", body: JSON.stringify({ name: txt("year-name"), start_date: txt("year-start") || null, end_date: txt("year-end") || null }) });
    toast("Academic year saved", "success");
    await loadAcademicYears();
  });
  q<HTMLFormElement>("#enrollment-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await api("/enrollments", { method: "POST", body: JSON.stringify({ student_id: num("enroll-student-id"), class_id: num("enroll-class-id"), academic_year_id: num("enroll-year-id") }) });
    toast("Enrollment created", "success");
    await loadEnrollments();
  });

  q<HTMLButtonElement>("#attendance-load-class")?.addEventListener("click", () => void loadAttendanceStudents());
  q<HTMLButtonElement>("#attendance-load-student")?.addEventListener("click", () => void loadStudentAttendance());

  q<HTMLFormElement>("#exam-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await api("/exams", { method: "POST", body: JSON.stringify({ name: txt("exam-name"), term: txt("exam-term") || null }) });
    toast("Exam created", "success");
    await Promise.all([loadExams(), loadDashboard()]);
  });
  q<HTMLFormElement>("#schedule-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await api(`/exams/${num("schedule-exam-id")}/schedules`, {
      method: "POST",
      body: JSON.stringify({ class_id: num("schedule-class-id"), subject: txt("schedule-subject"), date: txt("schedule-date") || null, max_marks: num("schedule-max-marks") }),
    });
    toast("Schedule created", "success");
    await loadExamSchedules();
  });
  q<HTMLButtonElement>("#load-schedules")?.addEventListener("click", () => void loadExamSchedules());
  q<HTMLFormElement>("#marks-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await api(`/exams/${num("marks-exam-id")}/marks/bulk`, {
      method: "POST",
      body: JSON.stringify({ entries: [{ student_id: num("marks-student-id"), exam_schedule_id: num("marks-schedule-id"), marks_obtained: num("marks-obtained"), grade: txt("marks-grade") || null }] }),
    });
    toast("Marks saved", "success");
  });
  q<HTMLButtonElement>("#load-report-card")?.addEventListener("click", async () => {
    const sid = num("report-student-id");
    const eid = num("report-exam-id");
    const c = q<HTMLDivElement>("#report-card");
    if (!sid || !c) return;
    const rows = await api(`/students/${sid}/report-card${eid ? `?exam_id=${eid}` : ""}`);
    c.innerHTML = `<table class="table table-compact"><thead><tr><th>Subject</th><th>Marks</th><th>Max</th><th>Grade</th></tr></thead><tbody>${rows
      .map((r: any) => `<tr><td>${r.subject}</td><td>${r.marks_obtained ?? "-"}</td><td>${r.max_marks ?? "-"}</td><td>${r.grade ?? "-"}</td></tr>`)
      .join("")}</tbody></table>`;
  });

  q<HTMLFormElement>("#fee-structure-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await api("/fee-structures", { method: "POST", body: JSON.stringify({ class_id: num("fee-class-id"), fee_category_id: num("fee-category-id"), amount: num("fee-amount"), frequency: txt("fee-frequency") || null }) });
    toast("Fee structure saved", "success");
    await loadFeeStructures();
  });
  q<HTMLFormElement>("#invoice-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await api(`/students/${num("invoice-student-id")}/invoices/generate`, { method: "POST", body: JSON.stringify({ total_amount: num("invoice-total"), due_date: txt("invoice-due-date") || null }) });
    toast("Invoice generated", "success");
    await Promise.all([loadInvoices(), loadDashboard()]);
  });
  q<HTMLFormElement>("#payment-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await api(`/invoices/${num("payment-invoice-id")}/payments`, { method: "POST", body: JSON.stringify({ amount: num("payment-amount"), method: txt("payment-method") || null, payment_date: txt("payment-date") || null }) });
    toast("Payment recorded", "success");
    await Promise.all([loadPayments(), loadInvoices(), loadDashboard()]);
  });

  q<HTMLFormElement>("#announcement-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await api("/announcements", {
      method: "POST",
      body: JSON.stringify({
        title: txt("announcement-title"),
        body: (q<HTMLTextAreaElement>("#announcement-body")?.value || "").trim(),
        target_type: val("announcement-target-type") || "all",
        target_role: txt("announcement-target-role") || null,
        target_class_id: num("announcement-target-class-id"),
        visible_from: txt("announcement-visible-from") || null,
        visible_to: txt("announcement-visible-to") || null,
      }),
    });
    toast("Announcement published", "success");
    await Promise.all([loadAnnouncements(), loadDashboard()]);
  });
  q<HTMLButtonElement>("#announcements-refresh")?.addEventListener("click", () => void loadAnnouncements());
}

render();
initDynamicButtons();
bindEvents();
setView("dashboard");
