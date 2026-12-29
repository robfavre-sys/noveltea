/// <reference types="vite/client" />
declare module '*.aff?raw' { const text: string; export default text }
declare module '*.dic?raw' { const text: string; export default text }
declare module 'nspell' {
  export default function nspell(aff: string, dic: string): { correct(w: string): boolean; suggest(w: string): string[] }
}
declare module 'word-extractor'
interface Window { noveltea: import('../shared/api').Api }
interface Window { editor: import('./editor/editor').Editor }
