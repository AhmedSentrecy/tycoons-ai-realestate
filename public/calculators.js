// Keep the existing browser URL. The server imports the explicit ESM file
// directly so Netlify's tracer doesn't copy the root "type": "module".
import "./calculators.mjs";
