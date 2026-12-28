import { build } from 'esbuild'
import { cp, readFile } from 'node:fs/promises'

// Keep the repository root deployable without a build step on Cloudflare.
const license = await readFile('node_modules/three/LICENSE','utf8')
await build({
  entryPoints: ['tools/three.js'],
  outfile: 'vendor/three.min.js',
  bundle: true,
  format: 'esm',
  minify: true,
  banner: { js: '/*!\n' + license.trim() + '\n*/' }
})

// Optional output for hosts that publish a dedicated static directory.
for (const file of ['index.html','404.html','style.css','favicon.svg','favicon.png','favicon.ico','apple-touch-icon.png','robots.txt','assets','src','vendor']) {
  await cp(file, 'dist/' + file, {recursive:true})
}
