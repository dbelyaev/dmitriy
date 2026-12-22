import { readFileSync } from 'node:fs'

// The first GLB chunk contains the button pivots in metres.
const model = readFileSync(new URL('../assets/avtoslalom.glb', import.meta.url))
const {nodes} = JSON.parse(model.toString('utf8',20,20+model.readUInt32LE(12)))
export const modelKeys = nodes.filter(node=>node.extras?.control).map(node=>({
  id: node.extras.control.id, x: node.translation[0], y: node.translation[1]
}))
