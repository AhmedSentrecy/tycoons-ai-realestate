// Netlify bundles the function after the site build. Its Node process may
// not have the build environment, so include only the validated Git SHA.
const { writeFileSync } = require("node:fs");
const { join } = require("node:path");
const ref = process.env.COMMIT_REF;
const revision = /^(?!0{40}$)[0-9a-f]{40}$/.test(ref) ? ref : "";
writeFileSync(join(__dirname, "..", "netlify", "site-revision.cjs"), `module.exports = ${JSON.stringify(revision)};\n`);
