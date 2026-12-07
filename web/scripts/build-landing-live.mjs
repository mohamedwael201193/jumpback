// Builds the landing's live writer: src/landing/live.ts -> public/landing/live.js.
// The landing is a static document, so its script is a bundle of its own, outside the app's
// build. Run this after changing anything in src/landing/; the app build does not do it.
import * as esbuild from 'esbuild';
await esbuild.build({
  entryPoints: ['src/landing/live.ts'],
  bundle: true, platform: 'browser', format: 'iife', minify: true,
  outfile: 'public/landing/live.js', logLevel: 'warning',
});
console.log('build-landing-live: public/landing/live.js');
