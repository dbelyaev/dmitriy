import { strings, pickLanguage } from './strings.js?v=11'

const storageKey = 'im23.lang'
let saved = null
try { saved = localStorage.getItem(storageKey) } catch { /* Storage can be blocked. */ }
let language = pickLanguage(saved, navigator.languages)

export function t(key, params={}) {
  return strings[language][key].replace(/\{(\w+)\}/g, (_,name) => params[name])
}

const targets = [
  ['data-i18n', (element,text) => { element.textContent = text }],
  ['data-i18n-label', (element,text) => element.setAttribute('aria-label',text)],
  ['data-i18n-title', (element,text) => { element.title = text }]
]

export function translate(root=document.documentElement) {
  for (const [attribute,apply] of targets) {
    const selector = '['+attribute+']'
    const elements = [...root.querySelectorAll(selector)]
    if (root.matches(selector)) elements.push(root)
    for (const element of elements) apply(element, t(element.getAttribute(attribute)))
  }
}

function applyLanguage() {
  document.documentElement.lang = language
  translate()
  for (const option of document.querySelectorAll('[data-lang]')) {
    if (option.dataset.lang===language) option.setAttribute('aria-current','true')
    else option.removeAttribute('aria-current')
  }
}

// Only an explicit choice is saved, so other visits follow the browser.
export function setLanguage(code) {
  language = pickLanguage(code)
  try { localStorage.setItem(storageKey,language) } catch { /* Keep it in memory. */ }
  applyLanguage()
}

applyLanguage()
