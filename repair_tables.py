#!/usr/bin/env python3
"""Repair tables that parse.py read into the wrong columns.

In a few places the source text runs a table's title, or the text after the
table, straight into its cells, so every later cell lands in the wrong column.
This lays those cells out again. It never adds or drops text, and checks that.
Run it once after parse.py; running it again changes nothing.
"""
import json, re, sys
from collections import Counter

PATH = 'data/data.json'
DEV = re.compile('[\u0900-\u097f]')
HEAD = re.compile(r'^(Devanagari|Transliteration|English|Number$|Gender$|Corresponding )')

def cells(t): return t['headers'] + [c for r in t['rows'] for c in r]

def grid(flat, start, width, rows=None):
    """A table from flat[start:]; without `rows`, it ends at the first row that is prose."""
    body, i = [], start + width
    while i + width <= len(flat) and (rows is None or len(body) < rows):
        r = flat[i:i + width]
        if rows is None and (any(len(c) > 60 for c in r) or re.match(r'(Note|Reading Practice)', r[0])): break
        body.append(r); i += width
    return {'type': 'table', 'headers': flat[start:start + width], 'rows': body}, i

def prose(items):
    """What followed a table: practice sentences, headings and notes."""
    out = []
    for s in items:
        s = s.strip()
        if not s: continue
        m = re.match(r'^([^()]+?)\s*\((.+?)\)\s*-\s*(.+)$', s)
        if m and DEV.search(m.group(1)[0]):
            out.append({'type': 'phrase', 'dev': m.group(1), 'tr': m.group(2), 'en': m.group(3)})
        else:
            out.append({'type': 'para', 'text': s})
    return out

def lesson_blocks(lid, t):
    f = cells(t)
    if lid == 'd1':
        return [{'type': 'h', 'text': f[0]}, grid(f, 1, 3)[0]]
    if lid == 'd18':
        tbl, i = grid(f, 1, 3, 10)
        return [{'type': 'h', 'text': f[0]}, tbl] + prose(f[i:])
    if lid in ('d9', 'd10', 'd12', 'd13'):
        tbl, i = grid(f, 0, 4)
        return [tbl] + prose(f[i:])
    if lid == 'd4':
        k = f.index('Pronouns for He, She, It')
        verbs, _ = grid(f, 0, 3, k // 3 - 1)
        pron, i = grid(f, k + 1, 4, 3)
        return [verbs, {'type': 'h', 'text': f[k]}, pron] + prose(f[i:])
    tbl, i = grid(f, 0, 3)  # d5, d6, d19, d25: the notes and sentences after the table
    return [tbl] + prose(f[i:])

def fix_aid(a, second):
    """Two lists read as one: the first list's title and the very last cell went to the intro."""
    f = cells(a['tables'][0])
    m = re.match(r'^(.*\.) ([A-Z][^.]*?\([^)]*\)) (.+)$', a['intro'], re.S)
    k = next(i for i, c in enumerate(f) if c.startswith(second))
    a['intro'] = m.group(1)
    first, _ = grid(f, 0, 3, k // 3 - 1)
    first['caption'] = m.group(2)
    rest = f[k + 1:]
    note = None if HEAD.match(rest[0]) else rest.pop(0)
    rest += m.group(3).split(' ')
    assert len(rest) % 3 == 0, (a['id'], len(rest) % 3)
    tbl, _ = grid(rest, 0, 3, len(rest) // 3 - 1)
    tbl['caption'] = f[k]
    if note: tbl['note'] = note
    a['tables'] = [first, tbl]

def words(o):
    """Every word of text, to prove that nothing was added or lost."""
    c = Counter()
    if isinstance(o, dict):
        for k, v in o.items():
            if k not in ('type', 'id', 'cards'): c += words(v)
    elif isinstance(o, list):
        for v in o: c += words(v)
    elif isinstance(o, str): c.update(re.findall(r'[^\s()\-]+', o))
    return c

def cards(les):
    out, seen = [], set()
    for b in les['part1'] + les['part2']:
        if b['type'] != 'table': continue
        col = lambda name: next((i for i, h in enumerate(b['headers']) if h.startswith(name)), None)
        d, t, e = col('Devanagari'), col('Transliteration'), col('English')
        if d is None or e is None: continue
        for r in b['rows']:
            if r[e].startswith(('(vowel', '(consonant')) or (r[d], r[e]) in seen: continue
            seen.add((r[d], r[e])); out.append({'dev': r[d], 'tr': r[t], 'en': r[e]})
    return out

def main():
    data = json.load(open(PATH, encoding='utf-8'))
    before, changed = words(data), []
    for les in data['lessons']:
        if les['id'] not in ('d1', 'd4', 'd5', 'd6', 'd9', 'd10', 'd12', 'd13', 'd18', 'd19', 'd25'): continue
        new = []
        for b in les['part1']:
            f = cells(b) if b['type'] == 'table' else []
            broken = f and (any(re.match(r'(Reading Practice|Note)', c) for c in f)
                            or re.match(r'(Devanagari Review|Numbers 1)', f[0]))
            new += lesson_blocks(les['id'], b) if broken else [b]
        if new != les['part1']:
            les['part1'] = new; les['cards'] = cards(les); changed.append(les['id'])
    for a in data['aidBoxes']:
        second = {'aidB': 'Months of', 'aidE': 'Vegetables (', 'aidH': 'Shopping ('}.get(a['id'])
        if second and len(a['tables']) == 1:
            fix_aid(a, second); changed.append(a['id'])
    after = words(data)
    assert before == after, (before - after, after - before)
    if changed:
        text = json.dumps(data, ensure_ascii=False)
        open(PATH, 'w', encoding='utf-8').write(text)
        open('data/data.js', 'w', encoding='utf-8').write('window.BOOK = ' + text + ';\n')
    print('repaired:', ', '.join(changed) or 'nothing to do')

main()
