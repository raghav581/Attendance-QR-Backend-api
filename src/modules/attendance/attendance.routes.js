const express = require('express');
const controller = require('./attendance.controller');
const { authenticate } = require('../../middleware/auth');

const router = express.Router();

router.use(authenticate);
router.get('/', controller.list);
router.post('/validate', controller.validate);

module.exports = router;

