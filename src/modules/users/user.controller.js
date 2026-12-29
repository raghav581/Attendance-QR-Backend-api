const userService = require('./user.service');
const { signToken, setAuthCookie, clearAuthCookie } = require('../../middleware/auth');
const { asyncHandler } = require('../../utils/errors');

const register = asyncHandler(async (req, res) => {
  const user = await userService.registerUser(req.body);
  const { user: readyUser, scanKey, keyNewlyGenerated } = await userService.ensurePrivateShaKey(user);
  const token = signToken(readyUser);
  setAuthCookie(res, token);

  res.status(201).json({
    success: true,
    message: 'Account registered successfully.',
    token,
    user: readyUser.toSafeJSON(),
    scanKey,
    keyNewlyGenerated,
  });
});

const login = asyncHandler(async (req, res) => {
  const { user, scanKey, keyNewlyGenerated } = await userService.loginUser(req.body);
  const token = signToken(user);
  setAuthCookie(res, token);

  res.json({
    success: true,
    message: 'Login successful.',
    token,
    user: user.toSafeJSON(),
    scanKey,
    keyNewlyGenerated,
  });
});

const googleLogin = asyncHandler(async (req, res) => {
  const { user, scanKey, keyNewlyGenerated } = await userService.loginWithGoogle(req.body);
  const token = signToken(user);
  setAuthCookie(res, token);

  res.json({
    success: true,
    message: 'Google login successful.',
    token,
    user: user.toSafeJSON(),
    scanKey,
    keyNewlyGenerated,
  });
});

const googleConfig = asyncHandler(async (_req, res) => {
  res.json({
    success: true,
    data: userService.getGoogleAuthConfig(),
  });
});

const logout = asyncHandler(async (req, res) => {
  await userService.logoutUser(req.user);
  clearAuthCookie(res);
  res.json({
    success: true,
    message: 'Logged out successfully.',
  });
});

const getProfile = asyncHandler(async (req, res) => {
  const profile = await userService.getProfile(req.user);
  res.json({
    success: true,
    data: profile,
  });
});

const updateProfile = asyncHandler(async (req, res) => {
  const profile = await userService.updateProfile(req.user, req.body);
  res.json({
    success: true,
    message: 'Profile updated.',
    data: profile,
  });
});

const getSettings = asyncHandler(async (req, res) => {
  res.json({
    success: true,
    data: req.user.settings,
  });
});

const updateSettings = asyncHandler(async (req, res) => {
  const user = await userService.updateSettings(req.user, req.body);
  res.json({
    success: true,
    message: 'Settings updated.',
    data: user.settings,
    user,
  });
});

const deleteSelf = asyncHandler(async (req, res) => {
  const result = await userService.deleteUserAccount(req.user._id.toString(), req.user);
  clearAuthCookie(res);
  res.json({
    success: true,
    message: 'Account deleted.',
    data: result,
  });
});

const deleteUser = asyncHandler(async (req, res) => {
  const result = await userService.deleteUserAccount(req.params.id, req.user);
  res.json({
    success: true,
    message: 'User deleted.',
    data: result,
  });
});

const listUsers = asyncHandler(async (_req, res) => {
  const users = await userService.listUsers();
  res.json({
    success: true,
    count: users.length,
    data: users,
  });
});

const updateRole = asyncHandler(async (req, res) => {
  const user = await userService.updateUserRole(req.params.id, req.body.role, req.user);
  res.json({
    success: true,
    message: `User role updated to ${user.role}.`,
    data: user,
  });
});

module.exports = {
  register,
  login,
  googleLogin,
  googleConfig,
  logout,
  getProfile,
  updateProfile,
  getSettings,
  updateSettings,
  deleteSelf,
  deleteUser,
  listUsers,
  updateRole,
};

