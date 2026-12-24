import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { strings, pickLanguage } from '../src/strings.js'

const read = name => readFile(new URL('../'+name,import.meta.url),'utf8')
const placeholders = text => (text.match(/\{\w+\}/g) ?? []).sort()

test('All languages have the same keys and placeholders', () => {
  for (const [code,dictionary] of Object.entries(strings)) {
    assert.deepEqual(Object.keys(dictionary),Object.keys(strings.en),code)
    for (const [key,text] of Object.entries(dictionary)) {
      assert.ok(text,code+'.'+key+' is empty')
      assert.deepEqual(placeholders(text),placeholders(strings.en[key]),code+'.'+key)
    }
  }
})

test('Translated key names include the label printed on the console', () => {
  const printed = {gameA:'игра А',gameB:'игра Б',speedKey:'СКОРОСТЬ',startKey:'ЗАПУСК',timeKey:'время'}
  for (const code of ['en','nb']) {
    for (const [key,label] of Object.entries(printed)) {
      assert.ok(strings[code][key].includes(label),code+'.'+key)
    }
  }
})

test('The saved language wins, then the browser, then English', () => {
  assert.equal(pickLanguage('ru',['nb-NO']),'ru')
  assert.equal(pickLanguage('de',['nb-NO']),'nb')
  assert.equal(pickLanguage('toString',[]),'en')
  for (const tag of ['nb-NO','no','nn-NO']) assert.equal(pickLanguage(null,[tag]),'nb',tag)
  assert.equal(pickLanguage(null,['ru-RU']),'ru')
  assert.equal(pickLanguage(null,['de','ru']),'ru')
  assert.equal(pickLanguage(null,['de']),'en')
  assert.equal(pickLanguage(null,[]),'en')
})

test('Static HTML matches the English dictionary', async () => {
  const html = (await read('index.html')).replaceAll('&nbsp;','\u00a0')
  const texts = [...html.matchAll(/\sdata-i18n="(\w+)"[^>]*>([^<]*)</g)]
  assert.equal(texts.length,html.match(/\sdata-i18n="/g).length)
  for (const [,key,text] of texts) assert.equal(text,strings.en[key],key)
  for (const [tag] of html.matchAll(/<[a-z][^>]*\sdata-i18n-(?:label|title)=[^>]*>/g)) {
    for (const [data,attribute] of [['label','aria-label'],['title','title']]) {
      const key = tag.match(new RegExp(`data-i18n-${data}="(\\w+)"`))?.[1]
      if (key) assert.equal(tag.match(new RegExp(`\\s${attribute}="([^"]*)"`))?.[1],strings.en[key],key)
    }
  }
})

test('Every key used by the script exists', async () => {
  const main = await read('src/main.js')
  for (const [,key] of main.matchAll(/\bt\('(\w+)'/g)) assert.ok(Object.hasOwn(strings.en,key),key)
})

test('Every console finish in the model has a name', async () => {
  const bytes = await readFile(new URL('../assets/avtoslalom.glb',import.meta.url))
  const gltf = JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
  for (const {name,extras} of gltf.extensions.KHR_materials_variants.variants) {
    const key = 'finish_'+name.replaceAll('-','_')
    assert.ok(Object.hasOwn(strings.en,key),name)
    assert.equal(strings.ru[key],extras.label,name)
  }
})

test('The page and the game share one copy of each language module', async () => {
  const sources = await Promise.all(['index.html','src/main.js','src/i18n.js'].map(read))
  for (const name of ['i18n.js','strings.js']) {
    const urls = sources.join('\n').match(new RegExp(name.replace('.','\\.')+'(\\?v=\\d+)?(?=[\'"])','g'))
    assert.ok(urls.length>1,name)
    assert.equal(new Set(urls).size,1,urls.join(', '))
  }
})
