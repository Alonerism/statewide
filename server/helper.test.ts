import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it } from 'vitest';
import { sampleData } from '../src/data/sample';
import { answer, hider } from './helper';

const data = sampleData();
data.units[0] = { ...data.units[0], tenant: 'Whitfield, Dana (MGR)', past: [{ name: 'Old Tenant', until: '2025-01-01' }], marks: [{ id: 'm', kindId: 'late', reason: 'Lost a job', by: '', on: '2026-12-01', tenant: '' }] };
data.repairs.push({ ...data.repairs[0], id: 'told', number: 5000, title: 'Leak told by Priya Nair', details: 'Call Priya Nair at (818) 555-0112 or 555-0112', reportedOn: '2026-12-30', doneOn: null, status: 'new' });

/** Stands in for Anthropic: gives these replies in turn, and keeps what was sent. */
function pretend(...replies: object[][]) {
  const sent: { text: string; body: Record<string, unknown> }[] = [];
  const client = new Anthropic({
    apiKey: 'not-a-key', maxRetries: 0,
    fetch: async (_url, init) => {
      const text = String(init?.body);
      sent.push({ text, body: JSON.parse(text) });
      const content = replies[sent.length - 1];
      return Response.json({ id: `m${sent.length}`, type: 'message', role: 'assistant', model: 'claude-opus-5-6', content, stop_reason: content.some((c) => (c as { type: string }).type === 'tool_use') ? 'tool_use' : 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } });
    },
  });
  return { helper: { client, model: 'claude-opus-5-6' }, sent };
}
const use = (name: string, input: object) => ({ type: 'tool_use', id: `t-${name}`, name, input });
const says = (text: string) => ({ type: 'text', text });
const q = (asked: string) => ({ asked, before: [{ asked: 'Where is Priya Nair?', said: 'In 1C.' }], language: 'en' as const, page: 'home' });

describe('the Claude helper', () => {
  it('opens what Claude found, and says its answer', async () => {
    const { helper, sent } = pretend([use('find_repairs', { buildings: ['b1'], words: 'leak', group_by: 'unit', show: true })], [says('Most leaks are in 2B.')]);
    const a = await answer(helper, data, q('where does Alder leak'));
    expect(a).toEqual({ say: 'Most leaks are in 2B.', go: 'find-words%3Dleak%26by%3Dunit%26buildings%3Db1' });
    expect(sent).toHaveLength(2);
    expect(sent[1].text).toContain('Leak under kitchen sink');
  });
  it('never sends a tenant’s name or phone', async () => {
    const { helper, sent } = pretend(
      [use('find_repairs', { show: false }), use('list_apartments', { building: 'b1', only_vacant: false, only_marked: false }), use('what_needs_attention', {}), use('list_insurance', {}), use('open_page', { page: 'home' })], [says('Done.')]);
    await answer(helper, data, q('What did Dana Whitfield and priya nair (818-555-0112) ask for?'));
    const all = sent.map((s) => s.text).join('\n');
    for (const u of data.units.filter((x) => x.tenant)) expect(all).not.toContain(u.tenant);
    expect(all).not.toMatch(/priya nair|dana whitfield|old tenant|555-?\d{4}/i);
    expect(all).toContain('Late on rent');
    expect(all).not.toContain('Lost a job');
    expect(all).toContain('[tenant of Apt 1C, Alder Court]');
  });
  it('gives a filled-in form for a new repair, and has no tool that saves', async () => {
    const { helper, sent } = pretend([use('start_repair', { building: 'b1', apartment: '2b', whole_building: false, title: 'No heat', details: '', urgent: true })], [says('Look it over.')]);
    expect((await answer(helper, data, q('no heat in 2B')))?.draft).toEqual({ buildingId: 'b1', unitId: 'b1-2B', title: 'No heat', details: '', urgent: true });
    expect((sent[0].body.tools as { name: string }[]).map((t) => t.name)).toEqual(['find_repairs', 'list_apartments', 'list_insurance', 'what_needs_attention', 'open_review', 'open_page', 'start_repair']);
  });
  it('tells Claude when something does not exist, instead of opening it', async () => {
    const { helper, sent } = pretend([use('open_page', { page: 'apartment', building: 'b1', apartment: '99' })], [says('There is no apartment 99.')]);
    expect(await answer(helper, data, q('open 99'))).toEqual({ say: 'There is no apartment 99.' });
    expect(sent[1].text).toContain('has no apartment 99');
  });
  it('opens photos to review, and says how many there are', async () => {
    const { helper, sent } = pretend([use('open_review', { show: 'photos', kind: 'before', building: 'b1' })], [says('Here they are.')]);
    expect(await answer(helper, data, q('before photos at Alder'))).toEqual({ say: 'Here they are.', go: 'review-photos?kind%3Dbefore%26building%3Db1' });
    expect(sent[1].text).toContain('on_screen');
  });
  it('leaves ids and dates alone', () => {
    const id = '0f8fad5b-d9cb-469f-a165-70123-4567ab';
    expect(hider(data)(`${id} 2026-12-31 $1,250 13937/1`)).toBe(`${id} 2026-12-31 $1,250 13937/1`);
  });
});
