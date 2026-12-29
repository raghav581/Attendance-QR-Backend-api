const express = require('express');
const controller = require('./user.controller');
const { authenticate, requireRole } = require('../../middleware/auth');

const router = express.Router();

// Public auth routes
router.post('/register', controller.register);
router.post('/login', controller.login);
router.post('/google-login', controller.googleLogin);
router.get('/google-config', controller.googleConfig);

// Authenticated user routes
router.use(authenticate);
router.post('/logout', controller.logout);
router.get('/profile', controller.getProfile);
router.put('/profile', controller.updateProfile);
router.get('/settings', controller.getSettings);
router.put('/settings', controller.updateSettings);
router.delete('/me', controller.deleteSelf);

// User & Role Management
router.get('/', requireRole('admin', 'organizer'), controller.listUsers);
router.patch('/:id/role', requireRole('admin'), controller.updateRole);
router.delete('/:id', requireRole('admin'), controller.deleteUser);

module.exports = router;

