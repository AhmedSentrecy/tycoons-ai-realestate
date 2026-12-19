"use strict";
// Incomplete configuration must never switch back to stored commercial data.
exports.linked = (env = process.env) => Boolean(env.TYCOONS_BRAIN_URL || env.BRAIN_KEY_WEBSITE);

// Keep the same public brand. Stored contact and address columns are not
// verified by the owner FAQ. Do not reintroduce them through JSON-LD.
exports.organization = row => {
  if (!exports.linked()) return row;
  const publicRow = { ...row };
  for (const field of ["address", "telephone", "contactPoint"]) delete publicRow[field];
  return publicRow;
};
