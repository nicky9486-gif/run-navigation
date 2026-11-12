import html from '../../index.html?raw'
import { expect, it } from 'vitest'
import { FAQ } from './faq'

it('index.html의 FAQPage JSON-LD가 화면 FAQ와 같다', () => {
  const json = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)![1]
  const faq = (JSON.parse(json) as { '@type': string; mainEntity?: { name: string; acceptedAnswer: { text: string } }[] }[]).find((x) => x['@type'] === 'FAQPage')!
  expect(faq.mainEntity!.map((m) => ({ q: m.name, a: m.acceptedAnswer.text }))).toEqual(FAQ)
})
