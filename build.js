import { build } from 'esbuild'
import { cp, readFile } from 'node:fs/promises'

// Bundle Three.js into vendor/, which is committed so that the source runs unbuilt.
const license = await readFile('node_modules/three/LICENSE','utf8')
await build({
  entryPoints: ['tools/three.js'],
  outfile: 'vendor/three.min.js',
  bundle: true,
  format: 'esm',
  minify: true,
  banner: { js: '/*!\n' + license.trim() + '\n*/' }
})

// Cloudflare Pages publishes dist/, so only the files listed here go live.
for (const file of ['index.html','404.html','style.css','favicon.svg','favicon.png','favicon.ico','apple-touch-icon.png','robots.txt','_headers','assets','src','vendor']) {
  await cp(file, 'dist/' + file, {recursive:true})
}
