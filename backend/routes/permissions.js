const express = require('express');
const Permission = require('../models/Permission');
const { authenticate, requirePermission } = require('../middleware/auth');
const { validateQuery, permissionView, invalidQuery, detail } = require('../utils/http');
const router = express.Router();
router.use(authenticate);
router.get('/', requirePermission('permissions:read'), async (req, res) => {
  const details = validateQuery(req.query, ['resource']);
  if (req.query.resource !== undefined && (typeof req.query.resource !== 'string' || !/^[a-z][a-z0-9-]*$/.test(req.query.resource))) details.push(detail('resource', 'INVALID_VALUE', 'resource không hợp lệ.'));
  if (details.length) return invalidQuery(res, details);
  const filter = req.query.resource ? { resource: req.query.resource } : {};
  const permissions = await Permission.find(filter).sort({ resource: 1, code: 1 });
  res.json({ data: permissions.map(permissionView), meta: { totalItems: permissions.length } });
});
module.exports = router;
