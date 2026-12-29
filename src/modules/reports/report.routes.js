const express = require('express');
const controller = require('./report.controller');
const { authenticate, requireRole } = require('../../middleware/auth');

const router = express.Router();

router.use(authenticate);
router.get('/', controller.list);
router.post('/generate', requireRole('admin', 'organizer'), controller.generate);
router.post('/validate', controller.validate);
router.get('/:id/validate', controller.validate);
router.get('/:id', controller.getOne);
router.delete('/:id', requireRole('admin'), controller.remove);

module.exports = router;

