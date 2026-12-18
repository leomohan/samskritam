#!/usr/bin/env python3
"""Generate neural TTS audio for every Devanagari string in the app via Edge-TTS.
Output: assets/audio/<sha1-12>.mp3 + data/audio-manifest.js (window.AUDIO_MANIFEST).
Usage: python3 build_audio.py [--voice hi-IN-MadhurNeural] [--rate -10%] [--force]
"""
import asyncio, json, re, hashlib, sys, pathlib, argparse

APP = pathlib.Path(__file__).parent
VOICE = 'hi-IN-MadhurNeural'
RATE = '-10%'
CONC = 12

def collect_texts():
    d = json.load(open(APP / 'data' / 'data.json'))
    DEV = re.compile(r'[\u0900-\u097F]')
    texts = set()
    def add(t):
        t = (t or '').strip()
        if t and DEV.search(t): texts.add(t)
    def walk(blocks):
        for b in blocks:
            if b['type'] == 'phrase': add(b.get('dev'))
            elif b['type'] == 'dialog':
                m = re.match(r'^(.+?)\s*\((.+?)\)\s*(?:-\s*(.*))?$', b.get('text', '').strip())
                if m and DEV.search(m.group(1)): add(m.group(1))
            elif b['type'] == 'table':
                di = next((i for i, h in enumerate(b['headers']) if re.match(r'^Devanagari|^Sanskrit', h)), None)
                if di is not None:
                    for r in b['rows']: add(r[di])
    for ch in d['chapters']: walk(ch['blocks'])
    for l in d['lessons']:
        walk(l['intro'] + l['part1'] + l['part2'])
        for q in l['exercises']['tf']: add(q['sa'])
        for c in l['cards']: add(c['dev'])
    return sorted(texts)

async def synth_one(sem, edge_tts, text, out, force, fails):
    if out.exists() and out.stat().st_size > 500 and not force:
        return
    async with sem:
        for attempt in range(3):
            try:
                c = edge_tts.Communicate(text, VOICE, rate=RATE)
                await c.save(str(out))
                if out.stat().st_size > 500:
                    return
            except Exception as e:
                if attempt == 2:
                    fails[text] = str(e)
                else:
                    await asyncio.sleep(1.5 * (attempt + 1))

async def main():
    global VOICE, RATE
    ap = argparse.ArgumentParser()
    ap.add_argument('--voice', default=VOICE)
    ap.add_argument('--rate', default=RATE)
    ap.add_argument('--force', action='store_true')
    a = ap.parse_args()
    VOICE, RATE = a.voice, a.rate

    import edge_tts
    outdir = APP / 'assets' / 'audio'
    outdir.mkdir(parents=True, exist_ok=True)
    texts = collect_texts()
    print(f'{len(texts)} unique clips; voice={VOICE} rate={RATE}', flush=True)

    sem = asyncio.Semaphore(CONC)
    fails = {}
    done = 0
    tasks = []
    for t in texts:
        h = hashlib.sha1(t.encode()).hexdigest()[:12]
        tasks.append(synth_one(sem, edge_tts, t, outdir / f'{h}.mp3', a.force, fails))
    for fut in asyncio.as_completed(tasks):
        await fut
        done += 1
        if done % 100 == 0:
            print(f'  {done}/{len(texts)}', flush=True)

    manifest = {}
    for t in texts:
        h = hashlib.sha1(t.encode()).hexdigest()[:12]
        f = outdir / f'{h}.mp3'
        if f.exists() and f.stat().st_size > 500:
            manifest[t] = f'assets/audio/{h}.mp3'
    with open(APP / 'data' / 'audio-manifest.js', 'w') as f:
        f.write('window.AUDIO_MANIFEST = ')
        json.dump(manifest, f, ensure_ascii=False)
        f.write(';\n')
    print(f'DONE: {len(manifest)} clips generated, {len(fails)} failed', flush=True)
    for t, e in list(fails.items())[:10]:
        print('FAIL:', t[:40], '→', e[:100], flush=True)

if __name__ == '__main__':
    asyncio.run(main())
