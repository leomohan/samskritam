#!/usr/bin/env python3
"""Parse 'Sanskrit Unveiled' book.txt into structured data.json for the web app."""
import re, json, sys

LINES = open('/tmp/sanskrit_book/book.txt').read().split('\n')
# Drop TOC lines
LINES = [l for l in LINES if not l.strip().endswith('[page]')]
N = len(LINES)

DEV = re.compile(r'[\u0900-\u097F]')
FIRST_COLS = {'Devanagari', 'Number', 'Person', 'Standalone', 'Sanskrit'}
COLNAMES = {'Devanagari', 'Transliteration', 'English Meaning', 'Pronunciation',
            'Pronunciation Guide', 'English', 'Sanskrit', 'Number'}
STOP_PAT = re.compile(r'^(Part\s+[IVX]+|Week\s+\d+|Answers for|Aid Box|Reading Practice|'
                      r'Dialogue\s+\d|Note:|Conversational Practice|Grammar Note|Culture Note|'
                      r'\d+\.\d+)')
HEAD_PAT = re.compile(r'^(Devanagari|Transliteration|English|Number|Person|Standalone|Mātrā|Pronunciation|Sanskrit|Conjunct|Letters|Example Word)')

def is_dev(s): return bool(DEV.search(s))

# ---------- block classification ----------
def classify_blocks(lines):
    """lines: list of strings -> list of blocks. Each non-blank source line is its own block
    (the docx gives one line per paragraph)."""
    blocks = []
    i, n = 0, len(lines)

    def push_para(s):
        blocks.append({'type': 'para', 'text': s})

    while i < n:
        s = lines[i].strip()
        if not s:
            i += 1; continue
        if re.match(r'^\d+\.\d+\s', s) and len(s) < 90:
            blocks.append({'type': 'h', 'text': s}); i += 1; continue
        tm = re.match(r'^\d+:\s*(.+)$', s)
        if tm and len(s) < 220:
            blocks.append({'type': 'tagline', 'text': tm.group(1).strip()}); i += 1; continue
        # table anchor
        if (s in FIRST_COLS) or (HEAD_PAT.match(s) and len(s) < 40 and not is_dev(s)):
            tbl, ni = parse_table(lines, i)
            if tbl:
                blocks.append(tbl); i = ni; continue
        # dialogue line
        m = re.match(r'^([AB]):\s+(.*)$', s)
        if m:
            content = m.group(2).strip()
            blocks.append({'type': 'dialog', 'speaker': m.group(1), 'text': content})
            i += 1; continue
        # reading-practice / phrase line: "देव (translit) - meaning" or "देव (translit)"
        if is_dev(s) and is_dev(s[0]) and len(s) < 150 and '→' not in s and '+' not in s.split('(')[0]:
            m2 = re.match(r'^(.+?)\s*\((.+?)\)\s*(?:-\s*(.+))?$', s)
            if m2:
                blocks.append({'type': 'phrase', 'dev': m2.group(1).strip(),
                               'tr': m2.group(2).strip(),
                               'en': (m2.group(3) or '').strip()})
            else:
                blocks.append({'type': 'phrase', 'dev': s, 'tr': '', 'en': ''})
            i += 1; continue
        # heading heuristic
        prev_blank = (i == 0) or (not lines[i-1].strip())
        nxt = lines[i+1].strip() if i+1 < n else ''
        if (prev_blank and len(s) < 70 and not s.endswith(('.', '!', '?', ':', ','))
                and not is_dev(s) and not re.match(r'^[AB]:', s) and nxt != ''):
            blocks.append({'type': 'h', 'text': s})
            i += 1; continue
        # bullet list: intro line ending with ':' followed by 2+ sentence-like lines
        if s.endswith(':') and not is_dev(s):
            items = []
            j = i + 1
            while j < n:
                t = lines[j].strip()
                if re.match(r'^[A-Z(].{8,150}[.!?]$', t) and not is_dev(t):
                    items.append(t); j += 1
                else:
                    break
            if len(items) >= 2:
                push_para(s)
                blocks.append({'type': 'list', 'items': items})
                i = j; continue
        push_para(s)
        i += 1
    return blocks

def parse_table(lines, i):
    """Parse a table starting at anchor line index i. Returns (block, next_i) or (None, i)."""
    headers = [lines[i].strip()]
    j = i + 1
    while j < len(lines):
        s = lines[j].strip()
        if (HEAD_PAT.match(s) and len(s) < 40 and not is_dev(s)) or (s.startswith('Mātrā') and len(s) < 40):
            headers.append(s); j += 1
        else:
            break
    if len(headers) < 2:
        return None, i
    ncols = len(headers)
    rows = []
    while j + ncols - 1 < len(lines):
        grp = [lines[j+k].strip() for k in range(ncols)]
        if any(g == '' for g in grp):
            break
        if STOP_PAT.match(grp[0]) or re.match(r'^[AB]:', grp[0]) or ' — ' in grp[0] or grp[0].endswith(':'):
            break
        rows.append(grp)
        j += ncols
    if not rows:
        return None, i
    return {'type': 'table', 'headers': headers, 'rows': rows}, j

# ---------- split document ----------
def find_header(pat):
    for idx, l in enumerate(LINES):
        if re.match(pat, l.strip()):
            return idx
    return -1

ch1_idx = find_header(r'^Chapter 1: Why Sanskrit')
ch2_idx = find_header(r'^Chapter 2: The Devanagari')
day1_idx = find_header(r'^Week 1 - Day 1:')
aid_idx = find_header(r'^Aid Box A: (?!.*\[page\])')

def blocks_of(a, b):
    return classify_blocks([l for l in LINES[a:b]])

ch1 = {'id': 'ch1', 'title': 'Why Sanskrit is Easy to Learn for English Speakers', 'blocks': blocks_of(ch1_idx, ch2_idx)}
# Promote known section titles of Chapter 1 to headings (they lack blank-line separation in the source)
CH1_HEADINGS = {
    'Our Unique Approach: Simplified Grammar, Focus on Daily Usage, English as a Medium',
    'What You Will Achieve in 4 Weeks',
    'How to Use This Book Effectively',
    'A Note on Pronunciation and the Importance of Practice',
}
for _b in ch1['blocks']:
    if _b['type'] == 'para' and _b['text'].strip() in CH1_HEADINGS:
        _b['type'] = 'h'
ch2 = {'id': 'ch2', 'title': 'The Devanagari Script and Sanskrit Pronunciation (Devanāgarī Lipiḥ)', 'blocks': blocks_of(ch2_idx, day1_idx)}

def parse_exercises(lines):
    """Return {tf:[], fill:[], mcq:[], compose:[], instructions:{}}"""
    out = {'tf': [], 'fill': [], 'mcq': [], 'compose': [], 'instructions': {}}
    sec = None
    i, n = 0, len(lines)
    pending_fill = None
    while i < n:
        s = lines[i].strip()
        if not s:
            i += 1; continue
        if re.match(r'^\d+\.\d+\s', s) and len(s) < 90:
            blocks.append({'type': 'h', 'text': s}); i += 1; continue
        tm = re.match(r'^\d+:\s*(.+)$', s)
        if tm and len(s) < 220:
            blocks.append({'type': 'tagline', 'text': tm.group(1).strip()}); i += 1; continue
        if re.match(r'^\d+[\.\)]\s', s):
            low = s.lower()
            if 'true or false' in low: sec = 'tf'
            elif 'fill in the blanks' in low: sec = 'fill'
            elif 'multiple choice' in low: sec = 'mcq'
            elif 'composition' in low: sec = 'compose'
            else: sec = None
            i += 1; continue
        if sec == 'tf':
            if not re.search(r'\(True\s*/\s*False\)\s*$', s, re.I):
                i += 1; continue
            body = re.sub(r'\s*\(True\s*/\s*False\)\s*$', '', s, flags=re.I)
            sa = en = None
            m = re.match(r'^(.*?)\s+means\s+(.*)$', body)
            if m:
                sa, en = m.group(1).strip(), m.group(2).strip()
            else:
                mi = re.match(r'^(.*?\s)\bis\b(.*)$', body)
                if mi and is_dev(body):
                    sa, en = mi.group(1).strip(), ('is ' + mi.group(2)).strip()
            if sa is None:
                parts = body.split(' - ', 1)
                if len(parts) == 2:
                    sa, en = parts[0].strip(), parts[1].strip()
                else:
                    sa, en = body.strip(), ''
            if len(en) >= 2 and en[0] in '"“' and en[-1] in '"”':
                en = en[1:-1]
            en = re.sub(r'\s+', ' ', en).strip()
            out['tf'].append({'sa': sa, 'en': en})
        elif sec == 'fill':
            if '____' in s:
                pending_fill = s.strip()
            elif pending_fill and re.match(r'^\(.*\)$', s):
                opts = [o.strip() for o in s.strip('()').split('/') if o.strip()]
                out['fill'].append({'sentence': pending_fill, 'options': opts})
                pending_fill = None
        elif sec == 'mcq':
            m = re.match(r'^([a-d])\)\s*(.+)$', s, re.I)
            nxt = next((l.strip() for l in lines[i+1:] if l.strip()), '')
            if m and out['mcq']:
                out['mcq'][-1]['options'].append(m.group(2).strip())
            elif not m and re.match(r'^[a-d]\)', nxt, re.I):
                out['mcq'].append({'q': s, 'options': []})
        elif sec == 'compose':
            if re.search(r'(?i)(following|translate these|compose a|write a short|complete the)', s) and len(s) > 40:
                i += 1
                continue
            out['compose'].append({'prompt': s})
        i += 1
    return out

def parse_answers(lines):
    out = {'tf': [], 'fill': [], 'mcq': [], 'compose': [], 'report': ''}
    sec = None
    for raw in lines:
        s = raw.strip()
        if not s:
            continue
        if s.startswith('Week ') or s.startswith('Aid Box') or s.startswith('A Note to the Learner'):
            break
        am = re.match(r'^(?:\d+[\.\)])?\s*(True or False|Fill in the Blanks|Multiple Choice Questions?|One-Sentence Composition Questions?)\s*:?\s*$', s, re.I)
        if am:
            low = am.group(1).lower()
            if 'true' in low: sec = 'tf'
            elif 'fill' in low: sec = 'fill'
            elif 'multiple' in low: sec = 'mcq'
            elif 'composition' in low: sec = 'compose'
            else: sec = None
            continue
        if sec == 'tf':
            m = re.match(r'^(True|False)\s*(?:\((.*)\))?$', s, re.I)
            if m:
                out['tf'].append({'val': m.group(1).lower() == 'true', 'note': m.group(2) or ''})
            else:
                out['tf'].append({'val': None, 'note': s})
        elif sec == 'fill':
            out['fill'].append(s)
        elif sec == 'mcq':
            m = re.match(r'^([a-d])\)\s*(.*)$', s, re.I)
            if m:
                out['mcq'].append({'letter': m.group(1).lower(), 'text': m.group(2).strip()})
            else:
                out['mcq'].append({'letter': None, 'text': s})
        elif sec == 'compose':
            out['compose'].append(s)
    return out


# ---------- lessons ----------
lesson_pat = re.compile(r'^Week (\d+) - Day (\d+): (.+)$')
starts = []
for idx, l in enumerate(LINES):
    m = lesson_pat.match(l.strip())
    if m:
        starts.append(idx)
lessons = []
for si, start in enumerate(starts):
    end = starts[si+1] if si+1 < len(starts) else (aid_idx if aid_idx > 0 else N)
    seg = [l for l in LINES[start:end]]
    m = lesson_pat.match(seg[0].strip())
    week, day, title = int(m.group(1)), int(m.group(2)), m.group(3).strip()
    tm = re.match(r'^(.*?)\s*\((.+)\)$', title)
    t_translit = tm.group(2) if tm else ''
    t_main = tm.group(1) if tm else title
    # find part boundaries
    p1 = p2 = p3 = ans = None
    for k, l in enumerate(seg):
        s = l.strip()
        if p1 is None and re.match(r'^Part I:?', s) and 'Part I' in s and not s.startswith('Part II') and not s.startswith('Part III'):
            p1 = k
        elif p2 is None and s.startswith('Part II'):
            p2 = k
        elif p3 is None and s.startswith('Part III'):
            p3 = k
        elif ans is None and s.startswith('Answers for'):
            ans = k
    assert None not in (p1, p2, p3, ans), (week, day, p1, p2, p3, ans)
    # tagline: line like "3: देवनागरी — ..." right after header
    tagline = ''
    k = 1
    while k < len(seg) and not seg[k].strip():
        k += 1
    if k < len(seg):
        tm2 = re.match(r'^\d+:\s*(.*)$', seg[k].strip())
        if tm2:
            tagline = tm2.group(1).strip()
    intro_blocks = classify_blocks([l for l in seg[1:p1] if l.strip() != tagline or True])
    # drop the tagline block if classified as para
    intro_blocks = [b for b in intro_blocks if not (tagline and b.get('text', '') == tagline)]
    part1 = classify_blocks(seg[p1+1:p2])
    part2 = classify_blocks(seg[p2+1:p3])
    ex, answers = parse_exercises(seg[p3+1:ans]), parse_answers(seg[ans+1:])
    lessons.append({
        'id': f'd{day}', 'week': week, 'day': day,
        'title': t_main, 'translit': t_translit, 'tagline': tagline,
        'intro': intro_blocks, 'part1': part1, 'part2': part2,
        'exercises': ex, 'answerReport': answers['report'],
        'tf': answers['tf'], 'fill': answers['fill'],
        'mcq': answers['mcq'], 'compose': answers['compose'],
    })

# ---------- aid boxes ----------
aid_pat = re.compile(r'^Aid Box ([A-H]): (.+)$')
aid_starts = []
for idx, l in enumerate(LINES[aid_idx:], start=aid_idx):
    m = aid_pat.match(l.strip())
    if m:
        aid_starts.append(idx)
aidboxes = []
for si, start in enumerate(aid_starts):
    end = aid_starts[si+1] if si+1 < len(aid_starts) else N
    seg = [l for l in LINES[start:end]]
    m = aid_pat.match(seg[0].strip())
    intro_lines = []
    tables = []
    j = 1
    while j < len(seg):
        s = seg[j].strip()
        if not s:
            j += 1; continue
        if (s in FIRST_COLS) or (HEAD_PAT.match(s) and len(s) < 40 and not is_dev(s)):
            tbl, nj = parse_table(seg, j)
            if tbl:
                tables.append(tbl); j = nj; continue
        intro_lines.append(s)
        j += 1
    aidboxes.append({'id': 'aid' + m.group(1), 'title': m.group(2).strip(),
                     'intro': ' '.join(intro_lines).strip(), 'tables': tables})

# ---------- flashcards per lesson ----------
def table_cards(tbl):
    hs = tbl['headers']
    def col(*names):
        for i, h in enumerate(hs):
            if h in names: return i
        return None
    di = col('Devanagari', 'Sanskrit')
    ti = col('Transliteration')
    ei = col('English Meaning', 'English')
    if di is None or ei is None:
        return []
    cards = []
    for r in tbl['rows']:
        dev, en = r[di], r[ei]
        tr = r[ti] if ti is not None else ''
        if not dev or not en or en.lower().startswith('(vowel') or en.lower().startswith('(consonant'):
            continue
        if hs[0] == 'Standalone':
            continue
        cards.append({'dev': dev, 'tr': tr, 'en': en})
    return cards

for les in lessons:
    cards = []
    for b in les['part1'] + les['part2']:
        if b['type'] == 'table':
            cards.extend(table_cards(b))
    # dedupe
    seen, uniq = set(), []
    for c in cards:
        k = (c['dev'], c['en'])
        if k not in seen:
            seen.add(k); uniq.append(c)
    les['cards'] = uniq

# ---------- validation report ----------
rep = []
for les in lessons:
    ex, an = les['exercises'], les
    def chk(name, a, b):
        if a != b:
            rep.append(f"{les['id']} w{les['week']}d{les['day']} {name}: {a} items vs {b} answers")
    chk('TF', len(ex['tf']), len(an['tf']))
    chk('FILL', len(ex['fill']), len(an['fill']))
    chk('MCQ', len(ex['mcq']), len(an['mcq']))
    chk('COMPOSE', len(ex['compose']), len(an['compose']))
    for q in ex['mcq']:
        if len(q['options']) < 2:
            rep.append(f"{les['id']} mcq <2 options: {q['q'][:50]}")

data = {
    'chapters': [ch1, ch2],
    'lessons': lessons,
    'aidBoxes': aidboxes,
}
out_path = '/Users/leomohan/Downloads/Projects/sanskrit-learning-app/data/data.json'
import os
os.makedirs(os.path.dirname(out_path), exist_ok=True)
with open(out_path, 'w') as f:
    json.dump(data, f, ensure_ascii=False)

print('lessons:', len(lessons))
print('aidboxes:', len(aidboxes), [a['id'] for a in aidboxes])
print('total exercises:', sum(len(l['exercises']['tf'])+len(l['exercises']['fill'])+len(l['exercises']['mcq'])+len(l['exercises']['compose']) for l in lessons))
print('total cards:', sum(len(l['cards']) for l in lessons))
print('--- validation ---')
print('\n'.join(rep) if rep else 'ALL COUNTS MATCH')
if rep:
    sys.exit(1)
