// The landing is the document at "/". Vercel serves an existing index.html before any
// rewrite, so the only way to put the designer's page at the root is for the build to
// write it there: the React shell becomes app.html and the catch-all points at it.
import { copyFileSync } from 'node:fs';
copyFileSync('dist/index.html', 'dist/app.html');
copyFileSync('public/landing/hero-1440.html', 'dist/index.html');
console.log('landing-root: dist/index.html is the landing, dist/app.html is the app');
