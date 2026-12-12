import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('.', import.meta.url));
const license = await readFile(new URL('node_modules/three/LICENSE', import.meta.url), 'utf8');
await build({
  absWorkingDir: here, entryPoints: ['residents.js'], bundle: true, minify: true, legalComments: 'inline',
  banner: { js: '/*! Three.js\n'+ license +'\nMeshoptimizer decoder, Copyright (C) 2016-2026 Arseny Kapoulkine, MIT license as above. */' },
  format: 'iife', target: ['safari15', 'chrome94'], outfile: '../../server/web/home-residents.js',
});
