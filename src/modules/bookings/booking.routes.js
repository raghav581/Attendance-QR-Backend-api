const express = require('express');
const controller = require('./booking.controller');
const { authenticate } = require('../../middleware/auth');

const router = express.Router();

router.use(authenticate);
router.post('/validate', controller.validate);
router.get('/', controller.list);
router.post('/', controller.book);
router.patch('/:id/cancel', controller.cancel);

module.exports = router;

