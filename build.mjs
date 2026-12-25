// Bundles src/ into main.js.
import { build } from 'esbuild';

await build({
  entryPoints: ['src/main.js'],
  outfile: 'main.js',
  bundle: true,
  minify: true,
  platform: 'browser',
  format: 'cjs',
  target: 'es2021',
  external: ['obsidian'],
  legalComments: 'eof',
  banner: {
    js: '/* Vault Home, MIT License. Includes the Anthropic TypeScript SDK (Copyright 2023 Anthropic, PBC, Apache License 2.0)\n'
      + '   and other packages. Their licenses are in THIRD_PARTY_NOTICES.md in the source repository. */',
  },
});
