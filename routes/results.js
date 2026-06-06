const express = require('express');
const router = express.Router();
const db = require('../db');
const { verifyToken } = require('../middleware/authMiddleware');

router.get('/check', verifyToken, async (req, res) => {
  const { matric_number, email } = req.query;

  if (!matric_number && !email) {
    return res.status(400).json({ message: 'Provide matric number or email.' });
  }

  try {
    let userQuery, userParams;

    if (matric_number) {
      userQuery = 'SELECT * FROM users WHERE matric_number = ?';
      userParams = [matric_number];
    } else {
      userQuery = 'SELECT * FROM users WHERE email = ?';
      userParams = [email];
    }

    const [users] = await db.query(userQuery, userParams);

    if (users.length === 0) {
      return res.status(404).json({ message: 'Student not found.' });
    }

    const student = users[0];

    const [results] = await db.query(
      'SELECT id, course_code, course_title, subject, credit_unit, score, grade, session, semester FROM results WHERE matric_number = ? ORDER BY session, semester',
      [student.matric_number]
    );

    res.status(200).json({
      student: {
        full_name: student.full_name,
        email: student.email,
        matric_number: student.matric_number,
        department: student.department || '',
        level: student.level || 'ND I'
      },
      results
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ message: 'Server error fetching results.' });
  }
});

module.exports = router;