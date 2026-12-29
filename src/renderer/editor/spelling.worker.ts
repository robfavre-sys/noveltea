import aff from '../../../node_modules/dictionary-en/index.aff?raw'
import dic from '../../../node_modules/dictionary-en/index.dic?raw'
import nspell from 'nspell'

const spell = nspell(aff, dic)
const plain = (w: string) => w.replace(/\u2019/g, "'")

self.onmessage = ({ data }: MessageEvent<{ check?: string[]; suggest?: string; id?: number }>) => {
  if (data.check) self.postMessage({ wrong: data.check.filter((w) => !spell.correct(plain(w))), checked: data.check })
  else if (data.suggest) self.postMessage({ id: data.id, suggestions: spell.suggest(plain(data.suggest)).slice(0, 6) })
}
