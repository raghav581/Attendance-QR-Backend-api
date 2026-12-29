const express = require('express');
const controller = require('./qr.controller');
const { authenticate } = require('../../middleware/auth');

const router = express.Router();

router.use(authenticate);
router.post('/generate', controller.generate);
router.get('/generate/:slotId', (req, res, next) => {
  req.query.slotId = req.params.slotId;
  return controller.generate(req, res, next);
});
router.post('/validate', controller.validate);
router.post('/scan', controller.scan);
router.post('/store', controller.store);
router.get('/scanned', controller.listScanned);
router.get('/', controller.list);

module.exports = router;

