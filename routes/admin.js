const express = require('express');
const router = express.Router();
const db = require('../db');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const csv = require('csv-parser');
const fs = require('fs');
const speakeasy = require('speakeasy');
const { verifyAdmin } = require('../middleware/authMiddleware');

const upload = multer({ dest: 'uploads/' });

// ── ADD STUDENT ───────────────────────────────────────────
router.post('/add-student', verifyAdmin, async (req, res) => {
  const { full_name, email, password, matric_number, department, level } = req.body;

  if (!full_name || !email || !password || !matric_number) {
    return res.status(400).json({ message: 'All fields are required.' });
  }

  try {
    const [existing] = await db.query(
      'SELECT id FROM users WHERE email = ? OR matric_number = ?',
      [email, matric_number]
    );

    if (existing.length > 0) {
      return res.status(409).json({ message: 'Email or Matric Number already exists.' });
    }

    const password_hash = await bcrypt.hash(password, 10);
    const totpSecret = speakeasy.generateSecret({ length: 20 });

    await db.query(
      'INSERT INTO users (full_name, email, password_hash, matric_number, totp_secret, role, is_verified, department, level) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [full_name, email, password_hash, matric_number, totpSecret.base32, 'student', true, department || '', level || 'ND I']
    );

    res.status(201).json({
      message: 'Student ' + full_name + ' added successfully!',
      totp_secret: totpSecret.base32
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error adding student.' });
  }
});

// ── EDIT STUDENT ──────────────────────────────────────────
router.put('/student/:id', verifyAdmin, async (req, res) => {
  const { full_name, matric_number, email, password, department, level } = req.body;

  if (!full_name || !matric_number || !email) {
    return res.status(400).json({ message: 'Name, matric and email are required.' });
  }

  try {
    if (password) {
      const password_hash = await bcrypt.hash(password, 10);
      await db.query(
        'UPDATE users SET full_name=?, matric_number=?, email=?, password_hash=?, department=?, level=? WHERE id=?',
        [full_name, matric_number, email, password_hash, department || '', level || 'ND I', req.params.id]
      );
    } else {
      await db.query(
        'UPDATE users SET full_name=?, matric_number=?, email=?, department=?, level=? WHERE id=?',
        [full_name, matric_number, email, department || '', level || 'ND I', req.params.id]
      );
    }
    res.status(200).json({ message: 'Student updated successfully.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Error updating student.' });
  }
});

// ── DELETE STUDENT ────────────────────────────────────────
router.delete('/student/:id', verifyAdmin, async (req, res) => {
  try {
    await db.query('DELETE FROM results WHERE matric_number = (SELECT matric_number FROM users WHERE id = ?)', [req.params.id]);
    await db.query('DELETE FROM users WHERE id = ? AND role = "student"', [req.params.id]);
    res.status(200).json({ message: 'Student and their results deleted.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Error deleting student.' });
  }
});

// ── GET ALL STUDENTS ──────────────────────────────────────
router.get('/students', verifyAdmin, async (req, res) => {
  try {
    const [students] = await db.query(
      'SELECT id, full_name, email, matric_number, department, level, created_at FROM users WHERE role = "student" ORDER BY created_at DESC'
    );
    res.status(200).json({ students });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching students.' });
  }
});

// ── ADD SINGLE RESULT ─────────────────────────────────────
router.post('/add-result', verifyAdmin, async (req, res) => {
  const { matric_number, full_name, course_code, course_title, credit_unit, score, grade, session, semester } = req.body;

  if (!matric_number || !course_code || !course_title || !score || !session || !semester) {
    return res.status(400).json({ message: 'All fields are required.' });
  }

  try {
    await db.query(
      'INSERT INTO results (matric_number, full_name, course_code, course_title, subject, credit_unit, score, grade, session, semester, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [matric_number, full_name || '', course_code, course_title, course_title, parseInt(credit_unit) || 3, parseInt(score), grade, session, semester, req.user.id]
    );
    res.status(201).json({ message: 'Result added successfully!' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Error saving result.' });
  }
});

// ── EDIT RESULT ───────────────────────────────────────────
router.put('/result/:id', verifyAdmin, async (req, res) => {
  const { course_code, course_title, credit_unit, score, grade, session, semester } = req.body;

  try {
    await db.query(
      'UPDATE results SET course_code=?, course_title=?, subject=?, credit_unit=?, score=?, grade=?, session=?, semester=? WHERE id=?',
      [course_code, course_title, course_title, parseInt(credit_unit) || 3, parseInt(score), grade, session, semester, req.params.id]
    );
    res.status(200).json({ message: 'Result updated successfully.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Error updating result.' });
  }
});

// ── DELETE RESULT ─────────────────────────────────────────
router.delete('/result/:id', verifyAdmin, async (req, res) => {
  try {
    await db.query('DELETE FROM results WHERE id = ?', [req.params.id]);
    res.status(200).json({ message: 'Result deleted.' });
  } catch (err) {
    res.status(500).json({ message: 'Error deleting result.' });
  }
});

// ── GET ALL RESULTS ───────────────────────────────────────
router.get('/results', verifyAdmin, async (req, res) => {
  try {
    const [results] = await db.query(
      'SELECT * FROM results ORDER BY created_at DESC'
    );
    res.status(200).json({ results });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching results.' });
  }
});

// ── UPLOAD CSV ────────────────────────────────────────────
router.post('/upload-results', verifyAdmin, upload.single('file'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: 'Please upload a CSV file.' });
  }

  const rows = [];
  const adminId = req.user.id;

  fs.createReadStream(req.file.path)
    .pipe(csv())
    .on('data', (row) => {
      rows.push([
        row.matric_number,
        row.full_name || '',
        row.course_code || row.subject,
        row.course_title || row.subject,
        row.course_title || row.subject,
        parseInt(row.credit_unit) || 3,
        parseInt(row.score),
        row.grade,
        row.session,
        row.semester,
        adminId
      ]);
    })
    .on('end', async () => {
      try {
        await db.query(
          'INSERT INTO results (matric_number, full_name, course_code, course_title, subject, credit_unit, score, grade, session, semester, uploaded_by) VALUES ?',
          [rows]
        );
        fs.unlinkSync(req.file.path);
        res.status(200).json({ message: rows.length + ' results uploaded successfully!' });
      } catch (err) {
        console.error(err);
        res.status(500).json({ message: 'Error saving results.' });
      }
    });
});

module.exports = router;