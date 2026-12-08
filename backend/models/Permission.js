const mongoose = require('mongoose');
const schema = new mongoose.Schema({
  code: { type: String, required: true, unique: true },
  resource: { type: String, required: true },
  action: { type: String, required: true },
  description: { type: String, required: true },
}, { timestamps: true });
module.exports = mongoose.model('Permission', schema);
