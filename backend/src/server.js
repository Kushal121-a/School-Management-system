const express = require("express");
const cors = require("cors");
const sqlite3 = require("sqlite3").verbose();
const path = require("path");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const app = express();
const PORT = 5000;
const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-me";

app.use(cors());
app.use(express.json());

const dbPath = path.join(__dirname, "..", "data.db");
const db = new sqlite3.Database(dbPath);

function dbAll(query, params = []) {
  return new Promise((resolve, reject) => {
    db.all(query, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

function dbGet(query, params = []) {
  return new Promise((resolve, reject) => {
    db.get(query, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function dbRun(query, params = []) {
  return new Promise((resolve, reject) => {
    db.run(query, params, function runCb(err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      role TEXT NOT NULL,
      phone TEXT,
      status TEXT DEFAULT 'active'
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admission_no TEXT,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      gender TEXT,
      dob TEXT,
      address TEXT,
      academic_year_id INTEGER,
      class_id INTEGER,
      section_id INTEGER,
      status TEXT DEFAULT 'active'
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS guardians (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      phone TEXT,
      email TEXT,
      relation TEXT,
      address TEXT
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS student_guardian (
      student_id INTEGER NOT NULL,
      guardian_id INTEGER NOT NULL,
      is_primary INTEGER DEFAULT 0,
      PRIMARY KEY(student_id, guardian_id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      class_teacher_id INTEGER
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS sections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      class_id INTEGER
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS academic_years (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      start_date TEXT,
      end_date TEXT,
      is_current INTEGER DEFAULT 0
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS enrollments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      class_id INTEGER,
      section_id INTEGER,
      academic_year_id INTEGER,
      status TEXT DEFAULT 'active'
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS timetables (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER,
      section_id INTEGER,
      weekday TEXT NOT NULL,
      period_number INTEGER NOT NULL,
      subject TEXT NOT NULL,
      teacher_name TEXT,
      room TEXT
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS attendance_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      status TEXT NOT NULL,
      remarks TEXT,
      marked_by INTEGER,
      UNIQUE(student_id, date)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS exams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      academic_year_id INTEGER,
      term TEXT,
      description TEXT
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS exam_schedules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL,
      class_id INTEGER,
      section_id INTEGER,
      subject TEXT NOT NULL,
      date TEXT,
      start_time TEXT,
      end_time TEXT,
      max_marks REAL
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS marks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      exam_schedule_id INTEGER NOT NULL,
      marks_obtained REAL,
      grade TEXT,
      remarks TEXT,
      UNIQUE(student_id, exam_schedule_id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS fee_categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS fee_structures (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      academic_year_id INTEGER,
      class_id INTEGER,
      fee_category_id INTEGER,
      amount REAL NOT NULL,
      frequency TEXT
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_no TEXT,
      student_id INTEGER,
      academic_year_id INTEGER,
      due_date TEXT,
      total_amount REAL,
      status TEXT
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER NOT NULL,
      amount REAL NOT NULL,
      payment_date TEXT,
      method TEXT,
      reference_no TEXT,
      status TEXT
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      created_by INTEGER,
      visible_from TEXT,
      visible_to TEXT,
      target_type TEXT DEFAULT 'all'
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS announcement_targets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      announcement_id INTEGER NOT NULL,
      class_id INTEGER,
      section_id INTEGER,
      role TEXT
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS invoice_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_id INTEGER,
      fee_category_id INTEGER,
      description TEXT,
      amount REAL
    )
  `);

  db.get("SELECT COUNT(*) as count FROM users WHERE role = 'admin'", (err, row) => {
    if (err) {
      console.error("Error checking admin user count:", err);
      return;
    }
    const count = row && typeof row.count === "number" ? row.count : 0;
    if (count === 0) {
      const passwordHash = bcrypt.hashSync("admin123", 10);
      db.run(
        "INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)",
        ["Admin", "admin@example.com", passwordHash, "admin"]
      );
      console.log("Seeded default admin user (admin@example.com / admin123)");
    }
  });
});

function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader) {
    return res.status(401).json({ message: "Missing Authorization header" });
  }
  const token = authHeader.split(" ")[1];
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    next();
  } catch (e) {
    return res.status(401).json({ message: "Invalid or expired token" });
  }
}

function requireRole(roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ message: "Forbidden" });
    }
    next();
  };
}

app.post("/api/v1/auth/login", (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ message: "Email and password are required" });
  }
  db.get("SELECT * FROM users WHERE email = ?", [email], (err, user) => {
    if (err) return res.status(500).json({ message: "DB error" });
    if (!user) return res.status(401).json({ message: "Invalid credentials" });
    const ok = bcrypt.compareSync(password, user.password);
    if (!ok) return res.status(401).json({ message: "Invalid credentials" });
    const token = jwt.sign(
      { id: user.id, role: user.role, name: user.name, email: user.email },
      JWT_SECRET,
      { expiresIn: "8h" }
    );
    res.json({ token, user: { id: user.id, name: user.name, role: user.role, email: user.email } });
  });
});

app.get("/api/v1/auth/me", authMiddleware, (req, res) => {
  res.json({ user: req.user });
});

app.post("/api/v1/auth/logout", authMiddleware, (_req, res) => {
  res.status(204).send();
});

app.get("/api/v1/students", authMiddleware, (req, res) => {
  db.all("SELECT * FROM students", (err, rows) => {
    if (err) return res.status(500).json({ message: "DB error" });
    res.json(rows);
  });
});

app.post("/api/v1/students", authMiddleware, requireRole(["admin"]), (req, res) => {
  const {
    admission_no,
    first_name,
    last_name,
    gender,
    dob,
    address,
    academic_year_id,
    class_id,
    section_id,
  } = req.body;
  if (!first_name || !last_name) {
    return res.status(400).json({ message: "First and last name are required" });
  }
  const stmt = db.prepare(
    `INSERT INTO students
    (admission_no, first_name, last_name, gender, dob, address, academic_year_id, class_id, section_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  stmt.run(
    admission_no || null,
    first_name,
    last_name,
    gender || null,
    dob || null,
    address || null,
    academic_year_id || null,
    class_id || null,
    section_id || null,
    function (err) {
      if (err) return res.status(500).json({ message: "DB error" });
      res.status(201).json({ id: this.lastID });
    }
  );
});

app.put("/api/v1/students/:id", authMiddleware, requireRole(["admin"]), (req, res) => {
  const studentId = req.params.id;
  const {
    admission_no,
    first_name,
    last_name,
    gender,
    dob,
    address,
    academic_year_id,
    class_id,
    section_id,
    status,
  } = req.body;
  if (!first_name || !last_name) {
    return res.status(400).json({ message: "First and last name are required" });
  }
  db.run(
    `UPDATE students
     SET admission_no = ?, first_name = ?, last_name = ?, gender = ?, dob = ?, address = ?, academic_year_id = ?, class_id = ?, section_id = ?, status = ?
     WHERE id = ?`,
    [
      admission_no || null,
      first_name,
      last_name,
      gender || null,
      dob || null,
      address || null,
      academic_year_id || null,
      class_id || null,
      section_id || null,
      status || "active",
      studentId,
    ],
    function (err) {
      if (err) return res.status(500).json({ message: "DB error" });
      if (!this.changes) return res.status(404).json({ message: "Student not found" });
      res.json({ message: "Student updated" });
    }
  );
});

app.get("/api/v1/classes", authMiddleware, (req, res) => {
  db.all("SELECT * FROM classes", (err, rows) => {
    if (err) return res.status(500).json({ message: "DB error" });
    res.json(rows);
  });
});

app.post("/api/v1/classes", authMiddleware, requireRole(["admin"]), (req, res) => {
  const { name, class_teacher_id } = req.body;
  if (!name) return res.status(400).json({ message: "Name is required" });
  const stmt = db.prepare("INSERT INTO classes (name, class_teacher_id) VALUES (?, ?)");
  stmt.run(name, class_teacher_id || null, function (err) {
    if (err) return res.status(500).json({ message: "DB error" });
    res.status(201).json({ id: this.lastID });
  });
});

app.post("/api/v1/guardians", authMiddleware, requireRole(["admin"]), (req, res) => {
  const { name, phone, email, relation, address } = req.body;
  if (!name) return res.status(400).json({ message: "name is required" });
  db.run(
    "INSERT INTO guardians (name, phone, email, relation, address) VALUES (?, ?, ?, ?, ?)",
    [name, phone || null, email || null, relation || null, address || null],
    function (err) {
      if (err) return res.status(500).json({ message: "DB error" });
      res.status(201).json({ id: this.lastID });
    }
  );
});

app.get("/api/v1/guardians", authMiddleware, requireRole(["admin"]), (req, res) => {
  db.all("SELECT * FROM guardians ORDER BY id DESC", (err, rows) => {
    if (err) return res.status(500).json({ message: "DB error" });
    res.json(rows);
  });
});

app.post("/api/v1/students/:id/guardians", authMiddleware, requireRole(["admin"]), (req, res) => {
  const studentId = req.params.id;
  const { guardian_id, is_primary } = req.body;
  if (!guardian_id) return res.status(400).json({ message: "guardian_id is required" });
  db.run(
    "INSERT OR REPLACE INTO student_guardian (student_id, guardian_id, is_primary) VALUES (?, ?, ?)",
    [studentId, guardian_id, is_primary ? 1 : 0],
    function (err) {
      if (err) return res.status(500).json({ message: "DB error" });
      res.status(201).json({ message: "Guardian linked" });
    }
  );
});

app.get("/api/v1/students/:id/guardians", authMiddleware, (req, res) => {
  const studentId = req.params.id;
  db.all(
    `SELECT g.*, sg.is_primary
     FROM student_guardian sg
     JOIN guardians g ON g.id = sg.guardian_id
     WHERE sg.student_id = ?`,
    [studentId],
    (err, rows) => {
      if (err) return res.status(500).json({ message: "DB error" });
      res.json(rows);
    }
  );
});

app.get("/api/v1/academic-years", authMiddleware, (req, res) => {
  db.all("SELECT * FROM academic_years ORDER BY id DESC", (err, rows) => {
    if (err) return res.status(500).json({ message: "DB error" });
    res.json(rows);
  });
});

app.post("/api/v1/academic-years", authMiddleware, requireRole(["admin"]), (req, res) => {
  const { name, start_date, end_date, is_current } = req.body;
  if (!name) return res.status(400).json({ message: "name is required" });
  db.run(
    "INSERT INTO academic_years (name, start_date, end_date, is_current) VALUES (?, ?, ?, ?)",
    [name, start_date || null, end_date || null, is_current ? 1 : 0],
    function (err) {
      if (err) return res.status(500).json({ message: "DB error" });
      res.status(201).json({ id: this.lastID });
    }
  );
});

app.post("/api/v1/enrollments", authMiddleware, requireRole(["admin"]), (req, res) => {
  const { student_id, class_id, section_id, academic_year_id, status } = req.body;
  if (!student_id) return res.status(400).json({ message: "student_id is required" });
  db.run(
    "INSERT INTO enrollments (student_id, class_id, section_id, academic_year_id, status) VALUES (?, ?, ?, ?, ?)",
    [student_id, class_id || null, section_id || null, academic_year_id || null, status || "active"],
    function (err) {
      if (err) return res.status(500).json({ message: "DB error" });
      res.status(201).json({ id: this.lastID });
    }
  );
});

app.get("/api/v1/enrollments", authMiddleware, (req, res) => {
  db.all("SELECT * FROM enrollments ORDER BY id DESC", (err, rows) => {
    if (err) return res.status(500).json({ message: "DB error" });
    res.json(rows);
  });
});

app.get("/api/v1/classes/:id/students", authMiddleware, (req, res) => {
  const classId = req.params.id;
  db.all("SELECT * FROM students WHERE class_id = ?", [classId], (err, rows) => {
    if (err) return res.status(500).json({ message: "DB error" });
    res.json(rows);
  });
});

app.get("/api/v1/fee-structures", authMiddleware, requireRole(["admin"]), (req, res) => {
  const { class_id, academic_year_id } = req.query;
  let query = `
    SELECT
      fs.*,
      fc.name AS fee_category_name,
      c.name AS class_name
    FROM fee_structures fs
    LEFT JOIN fee_categories fc ON fc.id = fs.fee_category_id
    LEFT JOIN classes c ON c.id = fs.class_id
    WHERE 1 = 1
  `;
  const params = [];
  if (class_id) {
    query += " AND (fs.class_id = ? OR fs.class_id IS NULL)";
    params.push(class_id);
  }
  if (academic_year_id) {
    query += " AND (fs.academic_year_id = ? OR fs.academic_year_id IS NULL)";
    params.push(academic_year_id);
  }
  query += " ORDER BY fs.id DESC";
  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ message: "DB error" });
    res.json(rows);
  });
});

app.get("/api/v1/fee-categories", authMiddleware, requireRole(["admin"]), (req, res) => {
  db.all("SELECT * FROM fee_categories ORDER BY name", (err, rows) => {
    if (err) return res.status(500).json({ message: "DB error" });
    res.json(rows);
  });
});

app.post("/api/v1/fee-categories", authMiddleware, requireRole(["admin"]), (req, res) => {
  const { name, description } = req.body;
  if (!name) return res.status(400).json({ message: "name is required" });
  db.run(
    "INSERT INTO fee_categories (name, description) VALUES (?, ?)",
    [name, description || null],
    function (err) {
      if (err) return res.status(500).json({ message: "DB error" });
      res.status(201).json({ id: this.lastID });
    }
  );
});

app.post("/api/v1/fee-structures", authMiddleware, requireRole(["admin"]), (req, res) => {
  const { academic_year_id, class_id, fee_category_id, amount, frequency } = req.body;
  const normalizedAmount = Number(amount);
  if (!fee_category_id || Number.isNaN(normalizedAmount) || normalizedAmount <= 0) {
    return res.status(400).json({ message: "fee_category_id and amount are required" });
  }
  const stmt = db.prepare(
    "INSERT INTO fee_structures (academic_year_id, class_id, fee_category_id, amount, frequency) VALUES (?, ?, ?, ?, ?)"
  );
  stmt.run(
    academic_year_id || null,
    class_id || null,
    fee_category_id,
    normalizedAmount,
    frequency || null,
    function (err) {
      if (err) return res.status(500).json({ message: "DB error" });
      res.status(201).json({ id: this.lastID });
    }
  );
});

app.post("/api/v1/students/:id/invoices/generate", authMiddleware, requireRole(["admin"]), async (req, res) => {
  try {
    const studentId = Number(req.params.id);
    const { academic_year_id, due_date, class_id, fee_structure_ids } = req.body;
    if (!studentId) return res.status(400).json({ message: "Invalid student id" });

    const student = await dbGet("SELECT * FROM students WHERE id = ?", [studentId]);
    if (!student) return res.status(404).json({ message: "Student not found" });

    const targetClassId = class_id || student.class_id || null;
    let structures = [];
    if (Array.isArray(fee_structure_ids) && fee_structure_ids.length > 0) {
      const placeholders = fee_structure_ids.map(() => "?").join(",");
      structures = await dbAll(
        `SELECT fs.*, fc.name AS fee_category_name
         FROM fee_structures fs
         LEFT JOIN fee_categories fc ON fc.id = fs.fee_category_id
         WHERE fs.id IN (${placeholders})`,
        fee_structure_ids
      );
    } else {
      structures = await dbAll(
        `SELECT fs.*, fc.name AS fee_category_name
         FROM fee_structures fs
         LEFT JOIN fee_categories fc ON fc.id = fs.fee_category_id
         WHERE (fs.class_id = ? OR fs.class_id IS NULL)
           AND (? IS NULL OR fs.academic_year_id = ? OR fs.academic_year_id IS NULL)
         ORDER BY fs.id`,
        [targetClassId, academic_year_id || null, academic_year_id || null]
      );
    }

    if (!structures.length) {
      return res.status(400).json({ message: "No fee structures available for this student" });
    }

    const totalAmount = structures.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    if (totalAmount <= 0) {
      return res.status(400).json({ message: "Fee structures have invalid amounts" });
    }

    const invoiceNo = `INV-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    await dbRun("BEGIN TRANSACTION");
    const invoiceInsert = await dbRun(
      "INSERT INTO invoices (invoice_no, student_id, academic_year_id, due_date, total_amount, status) VALUES (?, ?, ?, ?, ?, ?)",
      [invoiceNo, studentId, academic_year_id || null, due_date || null, totalAmount, "unpaid"]
    );
    const invoiceId = invoiceInsert.lastID;
    for (const item of structures) {
      const label = item.fee_category_name || `Category ${item.fee_category_id}`;
      const itemDesc = `${label}${item.frequency ? ` (${item.frequency})` : ""}`;
      await dbRun(
        "INSERT INTO invoice_items (invoice_id, fee_category_id, description, amount) VALUES (?, ?, ?, ?)",
        [invoiceId, item.fee_category_id || null, itemDesc, Number(item.amount || 0)]
      );
    }
    await dbRun("COMMIT");

    res.status(201).json({
      id: invoiceId,
      invoice_no: invoiceNo,
      student_id: studentId,
      total_amount: totalAmount,
      due_date: due_date || null,
      status: "unpaid",
      items_count: structures.length,
    });
  } catch (err) {
    await dbRun("ROLLBACK").catch(() => {});
    res.status(500).json({ message: "DB error" });
  }
});

app.get("/api/v1/invoices", authMiddleware, (req, res) => {
  const { student_id } = req.query;
  let query = `
    SELECT
      i.*,
      s.first_name || ' ' || s.last_name AS student_name,
      COALESCE((
        SELECT SUM(p.amount)
        FROM payments p
        WHERE p.invoice_id = i.id
      ), 0) AS paid_total
    FROM invoices i
    LEFT JOIN students s ON s.id = i.student_id
  `;
  const params = [];
  if (student_id) {
    query += " WHERE i.student_id = ?";
    params.push(student_id);
  }
  query += " ORDER BY i.id DESC";
  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ message: "DB error" });
    const enriched = rows.map((row) => {
      const total = Number(row.total_amount || 0);
      const paid = Number(row.paid_total || 0);
      return { ...row, paid_total: paid, balance: Math.max(total - paid, 0) };
    });
    res.json(enriched);
  });
});

app.get("/api/v1/invoices/:id", authMiddleware, async (req, res) => {
  try {
    const invoiceId = Number(req.params.id);
    const invoice = await dbGet(
      `SELECT
        i.*,
        s.first_name || ' ' || s.last_name AS student_name
       FROM invoices i
       LEFT JOIN students s ON s.id = i.student_id
       WHERE i.id = ?`,
      [invoiceId]
    );
    if (!invoice) return res.status(404).json({ message: "Invoice not found" });

    const items = await dbAll(
      `SELECT ii.*, fc.name AS fee_category_name
       FROM invoice_items ii
       LEFT JOIN fee_categories fc ON fc.id = ii.fee_category_id
       WHERE ii.invoice_id = ?
       ORDER BY ii.id`,
      [invoiceId]
    );
    const payments = await dbAll(
      "SELECT * FROM payments WHERE invoice_id = ? ORDER BY id DESC",
      [invoiceId]
    );
    const paidTotal = payments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
    const totalAmount = Number(invoice.total_amount || 0);
    res.json({
      ...invoice,
      paid_total: paidTotal,
      balance: Math.max(totalAmount - paidTotal, 0),
      items,
      payments,
    });
  } catch (err) {
    res.status(500).json({ message: "DB error" });
  }
});

app.post("/api/v1/invoices/:id/payments", authMiddleware, requireRole(["admin"]), async (req, res) => {
  try {
    const invoiceId = Number(req.params.id);
    const { amount, payment_date, method, reference_no, status } = req.body;
    const normalizedAmount = Number(amount);
    if (Number.isNaN(normalizedAmount) || normalizedAmount <= 0) {
      return res.status(400).json({ message: "amount must be greater than 0" });
    }
    const inv = await dbGet("SELECT total_amount FROM invoices WHERE id = ?", [invoiceId]);
    if (!inv) return res.status(404).json({ message: "Invoice not found" });
    await dbRun(
      "INSERT INTO payments (invoice_id, amount, payment_date, method, reference_no, status) VALUES (?, ?, ?, ?, ?, ?)",
      [invoiceId, normalizedAmount, payment_date || null, method || null, reference_no || null, status || "paid"]
    );
    const totals = await dbGet(
      "SELECT COALESCE(SUM(amount), 0) AS paid_total FROM payments WHERE invoice_id = ?",
      [invoiceId]
    );
    const paidTotal = Number(totals.paid_total || 0);
    const totalAmount = Number(inv.total_amount || 0);
    const nextStatus = paidTotal <= 0 ? "unpaid" : paidTotal < totalAmount ? "partially_paid" : "paid";
    await dbRun("UPDATE invoices SET status = ? WHERE id = ?", [nextStatus, invoiceId]);
    res.status(201).json({
      message: "Payment recorded",
      invoice_status: nextStatus,
      paid_total: paidTotal,
      balance: Math.max(totalAmount - paidTotal, 0),
    });
  } catch (err) {
    res.status(500).json({ message: "DB error" });
  }
});

app.get("/api/v1/payments", authMiddleware, requireRole(["admin"]), (req, res) => {
  const { invoice_id } = req.query;
  let q = "SELECT * FROM payments";
  const params = [];
  if (invoice_id) {
    q += " WHERE invoice_id = ?";
    params.push(invoice_id);
  }
  q += " ORDER BY id DESC";
  db.all(q, params, (err, rows) => {
    if (err) return res.status(500).json({ message: "DB error" });
    res.json(rows);
  });
});

app.get("/api/v1/timetables", authMiddleware, (req, res) => {
  const { class_id, section_id, weekday } = req.query;
  let query = "SELECT * FROM timetables WHERE 1=1";
  const params = [];
  if (class_id) {
    query += " AND class_id = ?";
    params.push(class_id);
  }
  if (section_id) {
    query += " AND section_id = ?";
    params.push(section_id);
  }
  if (weekday) {
    query += " AND weekday = ?";
    params.push(weekday);
  }
  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ message: "DB error" });
    res.json(rows);
  });
});

app.post("/api/v1/timetables", authMiddleware, requireRole(["admin"]), (req, res) => {
  const { class_id, section_id, weekday, period_number, subject, teacher_name, room } = req.body;
  if (!weekday || !period_number || !subject) {
    return res.status(400).json({ message: "weekday, period_number and subject are required" });
  }
  const stmt = db.prepare(
    `INSERT INTO timetables (class_id, section_id, weekday, period_number, subject, teacher_name, room)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  stmt.run(
    class_id || null,
    section_id || null,
    weekday,
    period_number,
    subject,
    teacher_name || null,
    room || null,
    function (err) {
      if (err) return res.status(500).json({ message: "DB error" });
      res.status(201).json({ id: this.lastID });
    }
  );
});

app.post(
  "/api/v1/attendance/class/:class_id/date/:date",
  authMiddleware,
  requireRole(["admin", "teacher"]),
  (req, res) => {
    const classId = req.params.class_id;
    const date = req.params.date;
    const { records } = req.body;
    if (!Array.isArray(records) || records.length === 0) {
      return res.status(400).json({ message: "records array is required" });
    }
    let remaining = records.length;
    records.forEach((rec) => {
      const studentId = rec.student_id;
      const status = rec.status || "present";
      const remarks = rec.remarks || null;
      if (!studentId) {
        remaining -= 1;
        if (remaining === 0) {
          res.json({ message: "Attendance recorded" });
        }
        return;
      }
      db.run(
        "DELETE FROM attendance_records WHERE student_id = ? AND date = ?",
        [studentId, date],
        (deleteErr) => {
          if (deleteErr) {
            console.error("Error deleting attendance record", deleteErr);
          }
          const stmt = db.prepare(
            `INSERT INTO attendance_records (student_id, date, status, remarks, marked_by)
             VALUES (?, ?, ?, ?, ?)`
          );
          stmt.run(
            studentId,
            date,
            status,
            remarks,
            req.user.id,
            function (err) {
              if (err) {
                console.error("Error inserting attendance record", err);
              }
              remaining -= 1;
              if (remaining === 0) {
                res.json({ message: "Attendance recorded" });
              }
            }
          );
        }
      );
    });
  }
);

app.get("/api/v1/attendance/student/:student_id", authMiddleware, (req, res) => {
  const studentId = req.params.student_id;
  const { from, to } = req.query;
  let query = "SELECT * FROM attendance_records WHERE student_id = ?";
  const params = [studentId];
  if (from) {
    query += " AND date >= ?";
    params.push(from);
  }
  if (to) {
    query += " AND date <= ?";
    params.push(to);
  }
  query += " ORDER BY date DESC";
  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ message: "DB error" });
    res.json(rows);
  });
});

app.get("/api/v1/exams", authMiddleware, (req, res) => {
  db.all("SELECT * FROM exams", (err, rows) => {
    if (err) return res.status(500).json({ message: "DB error" });
    res.json(rows);
  });
});

app.post("/api/v1/exams", authMiddleware, requireRole(["admin"]), (req, res) => {
  const { name, academic_year_id, term, description } = req.body;
  if (!name) {
    return res.status(400).json({ message: "name is required" });
  }
  const stmt = db.prepare(
    "INSERT INTO exams (name, academic_year_id, term, description) VALUES (?, ?, ?, ?)"
  );
  stmt.run(
    name,
    academic_year_id || null,
    term || null,
    description || null,
    function (err) {
      if (err) return res.status(500).json({ message: "DB error" });
      res.status(201).json({ id: this.lastID });
    }
  );
});

app.get("/api/v1/exams/:exam_id/schedules", authMiddleware, (req, res) => {
  const examId = req.params.exam_id;
  db.all(
    "SELECT * FROM exam_schedules WHERE exam_id = ? ORDER BY date, start_time",
    [examId],
    (err, rows) => {
      if (err) return res.status(500).json({ message: "DB error" });
      res.json(rows);
    }
  );
});

app.post(
  "/api/v1/exams/:exam_id/schedules",
  authMiddleware,
  requireRole(["admin", "teacher"]),
  (req, res) => {
    const examId = req.params.exam_id;
    const { class_id, section_id, subject, date, start_time, end_time, max_marks } = req.body;
    if (!subject) {
      return res.status(400).json({ message: "subject is required" });
    }
    const stmt = db.prepare(
      `INSERT INTO exam_schedules
       (exam_id, class_id, section_id, subject, date, start_time, end_time, max_marks)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    stmt.run(
      examId,
      class_id || null,
      section_id || null,
      subject,
      date || null,
      start_time || null,
      end_time || null,
      max_marks || null,
      function (err) {
        if (err) return res.status(500).json({ message: "DB error" });
        res.status(201).json({ id: this.lastID });
      }
    );
  }
);

app.post(
  "/api/v1/exams/:exam_id/marks/bulk",
  authMiddleware,
  requireRole(["admin", "teacher"]),
  (req, res) => {
    const { entries } = req.body;
    if (!Array.isArray(entries) || entries.length === 0) {
      return res.status(400).json({ message: "entries array is required" });
    }
    let remaining = entries.length;
    entries.forEach((entry) => {
      const { student_id, exam_schedule_id, marks_obtained, grade, remarks } = entry;
      if (!student_id || !exam_schedule_id) {
        remaining -= 1;
        if (remaining === 0) {
          res.json({ message: "Marks recorded" });
        }
        return;
      }
      db.run(
        "DELETE FROM marks WHERE student_id = ? AND exam_schedule_id = ?",
        [student_id, exam_schedule_id],
        (deleteErr) => {
          if (deleteErr) {
            console.error("Error deleting marks record", deleteErr);
          }
          const stmt = db.prepare(
            `INSERT INTO marks (student_id, exam_schedule_id, marks_obtained, grade, remarks)
             VALUES (?, ?, ?, ?, ?)`
          );
          stmt.run(
            student_id,
            exam_schedule_id,
            marks_obtained != null ? marks_obtained : null,
            grade || null,
            remarks || null,
            function (err) {
              if (err) {
                console.error("Error inserting marks record", err);
              }
              remaining -= 1;
              if (remaining === 0) {
                res.json({ message: "Marks recorded" });
              }
            }
          );
        }
      );
    });
  }
);

app.get("/api/v1/students/:id/report-card", authMiddleware, (req, res) => {
  const studentId = req.params.id;
  const { exam_id } = req.query;
  let query = `
    SELECT
      m.id,
      m.student_id,
      m.exam_schedule_id,
      m.marks_obtained,
      m.grade,
      m.remarks,
      es.subject,
      es.max_marks,
      es.exam_id,
      es.date,
      es.class_id,
      es.section_id
    FROM marks m
    JOIN exam_schedules es ON m.exam_schedule_id = es.id
    WHERE m.student_id = ?
  `;
  const params = [studentId];
  if (exam_id) {
    query += " AND es.exam_id = ?";
    params.push(exam_id);
  }
  query += " ORDER BY es.date";
  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ message: "DB error" });
    res.json(rows);
  });
});

app.get("/api/v1/announcements", authMiddleware, (req, res) => {
  const { class_id } = req.query;
  const role = req.user && req.user.role ? req.user.role : null;
  const today = new Date().toISOString().slice(0, 10);
  let query = `
    SELECT
      a.*,
      u.name AS created_by_name,
      GROUP_CONCAT(DISTINCT at.role) AS target_roles
    FROM announcements a
    LEFT JOIN users u ON u.id = a.created_by
    LEFT JOIN announcement_targets at ON at.announcement_id = a.id
    WHERE (a.visible_from IS NULL OR a.visible_from <= ?)
      AND (a.visible_to IS NULL OR a.visible_to >= ?)
  `;
  const params = [today, today];

  if (role !== "admin") {
    query += `
      AND (
        a.target_type = 'all'
        OR (
          a.target_type = 'role'
          AND EXISTS (
            SELECT 1
            FROM announcement_targets t_role
            WHERE t_role.announcement_id = a.id
              AND t_role.role = ?
          )
        )
        OR (
          a.target_type = 'class'
          AND ? IS NOT NULL
          AND EXISTS (
            SELECT 1
            FROM announcement_targets t_class
            WHERE t_class.announcement_id = a.id
              AND t_class.class_id = ?
          )
        )
      )
    `;
    params.push(role || null, class_id || null, class_id || null);
  }

  query += " GROUP BY a.id ORDER BY a.id DESC";
  db.all(query, params, (err, rows) => {
    if (err) return res.status(500).json({ message: "DB error" });
    res.json(rows);
  });
});

app.post("/api/v1/announcements", authMiddleware, requireRole(["admin"]), async (req, res) => {
  try {
    const { title, body, visible_from, visible_to, target_type, target_role, target_class_id } = req.body;
    if (!title || !body) return res.status(400).json({ message: "title and body are required" });
    const normalizedTargetType = ["all", "role", "class"].includes(target_type) ? target_type : "all";
    if (normalizedTargetType === "role" && !target_role) {
      return res.status(400).json({ message: "target_role is required for role announcements" });
    }
    if (normalizedTargetType === "class" && !target_class_id) {
      return res.status(400).json({ message: "target_class_id is required for class announcements" });
    }
    if (visible_from && visible_to && visible_from > visible_to) {
      return res.status(400).json({ message: "visible_from cannot be after visible_to" });
    }

    const created = await dbRun(
      "INSERT INTO announcements (title, body, created_by, visible_from, visible_to, target_type) VALUES (?, ?, ?, ?, ?, ?)",
      [title, body, req.user.id, visible_from || null, visible_to || null, normalizedTargetType]
    );
    if (normalizedTargetType === "role") {
      await dbRun(
        "INSERT INTO announcement_targets (announcement_id, role) VALUES (?, ?)",
        [created.lastID, target_role]
      );
    }
    if (normalizedTargetType === "class") {
      await dbRun(
        "INSERT INTO announcement_targets (announcement_id, class_id) VALUES (?, ?)",
        [created.lastID, target_class_id]
      );
    }
    res.status(201).json({ id: created.lastID });
  } catch (err) {
    res.status(500).json({ message: "DB error" });
  }
});

app.get("/api/v1/dashboard/summary", authMiddleware, async (req, res) => {
  try {
    const [students, classes, unpaid, attendanceToday, exams, announcements] = await Promise.all([
      dbGet("SELECT COUNT(*) AS total FROM students"),
      dbGet("SELECT COUNT(*) AS total FROM classes"),
      dbGet("SELECT COUNT(*) AS total FROM invoices WHERE status != 'paid' OR status IS NULL"),
      dbGet(
        "SELECT ROUND(100.0 * SUM(CASE WHEN status = 'present' THEN 1 ELSE 0 END) / NULLIF(COUNT(*), 0), 2) AS pct FROM attendance_records WHERE date = date('now')"
      ),
      dbGet("SELECT COUNT(*) AS total FROM exams"),
      dbGet("SELECT COUNT(*) AS total FROM announcements")
    ]);
    res.json({
      students: students.total || 0,
      classes: classes.total || 0,
      unpaid_invoices: unpaid.total || 0,
      attendance_today_pct: attendanceToday && attendanceToday.pct != null ? attendanceToday.pct : 0,
      exams: exams.total || 0,
      announcements: announcements.total || 0,
    });
  } catch (err) {
    res.status(500).json({ message: "DB error" });
  }
});

app.listen(PORT, () => {
  console.log(`API server listening on port ${PORT}`);
});

