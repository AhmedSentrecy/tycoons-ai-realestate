"use strict";
// Incomplete configuration must never switch back to stored commercial data.
exports.linked = (env = process.env) => Boolean(env.TYCOONS_BRAIN_URL || env.BRAIN_KEY_WEBSITE);
