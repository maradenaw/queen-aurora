# Uji end-to-end di Google Chrome (headless): impor lagu asli, putar, EQ, visualisasi, playlist, tampilan.
import asyncio, json, sys, subprocess, time, os
from playwright.async_api import async_playwright

ROOT = sys.argv[1]; SHOTS = sys.argv[2]; PORT = 8765
results = []
async def cdpshot(pg, path):
    import base64
    cdp = await pg.context.new_cdp_session(pg)
    r = await cdp.send('Page.captureScreenshot', {'format': 'png'})
    open(path, 'wb').write(base64.b64decode(r['data']))

def check(cond, msg):
    results.append((bool(cond), msg)); print(('LULUS ' if cond else 'GAGAL ') + msg)

async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream'])
            ctx = await b.new_context(viewport={'width': 1440, 'height': 900}, device_scale_factor=1)
            page = await ctx.new_page()
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
            await page.goto(f'http://localhost:{PORT}/')
            await page.wait_for_selector('.hero', timeout=8000)
            check(await page.title() == 'Queen Aurora Music Player', 'judul aplikasi Queen Aurora')
            await page.screenshot(path=f'{SHOTS}/01_kosong.png')
            # service worker terdaftar
            sw = await page.evaluate("navigator.serviceWorker.ready.then(r => !!r.active)")
            check(sw, 'service worker aktif (syarat instalasi)')
            man = await page.evaluate("fetch('manifest.webmanifest').then(r=>r.json())")
            check(man['short_name'] == 'Queen Aurora' and len(man['icons']) == 3, 'manifest valid')
            # impor file audio asli lewat jalur impor (jalur HP)
            files = sorted(os.listdir(os.path.join(ROOT, '__media')))
            n = await page.evaluate("""async (files) => {
                const { library } = await import('./js/library.js');
                const fl = [];
                for (const f of files) { const r = await fetch('__media/' + f); const b = await r.blob(); fl.push(new File([b], f, { type: b.type })); }
                return library.importFiles(fl);
            }""", files)
            check(n == len(files), f'impor {n}/{len(files)} file audio')
            await page.wait_for_timeout(600)
            lib = await page.evaluate("""async () => { const { library } = await import('./js/library.js'); return library.list().map(t => ({n:t.name, title:t.title, codec:t.tech.codec, sr:t.tech.sampleRate, bd:t.tech.bitDepth, art:!!t.artKey, broken:t.broken})); }""")
            check(all(not t['broken'] for t in lib), 'semua lagu terbaca tanpa rusak')
            check(sum(1 for t in lib if t['art']) >= 4, 'sampul album diekstrak')
            await page.screenshot(path=f'{SHOTS}/02_beranda.png')
            # cek format apa saja yang bisa diputar Chrome
            playable = await page.evaluate("""async () => {
                const { library } = await import('./js/library.js'); const out = {};
                for (const t of library.list()) {
                    const f = await library.getFile(t); const u = URL.createObjectURL(f); const a = new Audio();
                    out[t.name] = await new Promise(res => { a.oncanplaythrough = () => res(a.duration > 6.5); a.onerror = () => res(false); setTimeout(() => res(false), 5000); a.src = u; });
                }
                return out; }""")
            for k, v in sorted(playable.items()): print('   format', k.ljust(14), 'dapat diputar' if v else 'TIDAK dapat diputar di Chrome ini')
            check(sum(playable.values()) >= 8, 'mayoritas format dapat diputar')
            # putar
            await page.click('.nav-i[data-r="songs"]')
            await page.wait_for_selector('.trow')
            await page.click('.trow[data-id] .t-title >> text=Lagu Stereo')
            await page.wait_for_timeout(2500)
            st = await page.evaluate("""async () => { const { A } = await import('./js/ui.js'); return { paused: A.engine.paused, t: A.engine.currentTime, title: A.player.track && A.player.track.title, graph: A.engine.graph }; }""")
            check(not st['paused'] and st['t'] > 0.8 and st['title'] == 'Lagu Stereo', f"lagu diputar ({st['t']:.1f}s, jalur Web Audio={st['graph']})")
            # spektrum: data audio sungguhan masuk analyser
            energy = await page.evaluate("""async () => { const { A } = await import('./js/ui.js'); const an = A.engine.analyser; const d = new Uint8Array(an.frequencyBinCount); an.getByteFrequencyData(d); return d.reduce((s,x)=>s+x,0); }""")
            check(energy > 1000, f'analyser menerima data audio nyata (energi {energy})')
            # EQ
            eq = await page.evaluate("""async () => { const { A } = await import('./js/ui.js'); A.settings.eqEnabled = true; A.settings.eq = [6,5,4,2,0,0,0,0,0,0]; A.engine.applyAll(); await new Promise(r=>setTimeout(r,300)); const s = A.engine.state(); return { s, pre: A.engine.nodes.preamp.gain.value, b0: A.engine.nodes.eq[0].gain.value, report: A.engine.processingReport(A.player.track) }; }""")
            check(eq['s']['eqActive'] and eq['s']['limiterActive'], 'EQ aktif + pelindung clipping aktif')
            check(abs(eq['pre'] - 10 ** (-6 / 20)) < 0.02 and abs(eq['b0'] - 6) < 0.3, f"preamp otomatis -6 dB (gain {eq['pre']:.3f}), band 31 Hz +6 dB")
            print('   laporan pemrosesan:', ' | '.join(eq['report']))
            # profil Standard = jalur langsung
            std = await page.evaluate("""async () => { const { A } = await import('./js/ui.js'); A.engine.setProfile('standard'); await new Promise(r=>setTimeout(r,1200)); const r = { graph: A.engine.graph, an: !!A.engine.analyser, paused: A.engine.paused, t: A.engine.currentTime, rep: A.engine.processingReport(A.player.track)[0] }; A.engine.setProfile('adaptive'); await new Promise(r=>setTimeout(r,1000)); r.back = A.engine.graph && !A.engine.paused; return r; }""")
            check(not std['graph'] and not std['an'] and not std['paused'], f"profil Standard: jalur langsung, tetap berbunyi ({std['rep']})")
            check(std['back'], 'kembali ke Adaptive tanpa berhenti')
            # next / prev / shuffle / repeat / seek
            nav = await page.evaluate("""async () => { const { A } = await import('./js/ui.js'); const a = A.player.track.id; A.player.next(); await new Promise(r=>setTimeout(r,900)); const b = A.player.track.id; A.player.seek(5); await new Promise(r=>setTimeout(r,300)); const t = A.engine.currentTime; A.player.prev(); await new Promise(r=>setTimeout(r,300)); const c = A.engine.currentTime; return { moved: a !== b, seek: t, restart: c }; }""")
            check(nav['moved'], 'tombol berikutnya berpindah lagu')
            check(4.5 < nav['seek'] < 6.5 and nav['restart'] < 1.5, 'seek & "sebelumnya" mengulang lagu dari awal')
            # crossfade otomatis di akhir lagu
            cf = await page.evaluate("""async () => { const { A } = await import('./js/ui.js'); A.settings.crossfade = 2; A.player.setRepeat('off');
                const ids = A.ctxIds; const st = ids.indexOf(ids.find(i => A.player.track && i === A.player.track.id));
                const before = A.player.track.id; A.engine.currentTime = (A.engine.duration || 7) - 2.6; await new Promise(r=>setTimeout(r,3500));
                return { changed: A.player.track.id !== before, playing: !A.engine.paused }; }""")
            check(cf['changed'] and cf['playing'], 'crossfade berpindah ke lagu berikutnya otomatis')
            await page.evaluate("""async () => { const { A } = await import('./js/ui.js'); A.settings.crossfade = 0; }""")
            # AIFF diputar lewat konversi WAV; ALAC diberi pesan jelas
            fm = await page.evaluate("""async () => { const { A } = await import('./js/ui.js'); const { library } = await import('./js/library.js');
                const aiff = library.list().find(t => t.name.endsWith('.aiff')); const alac = library.list().find(t => t.tech.codec === 'ALAC');
                const msgs = []; A.player.addEventListener('toast', e => msgs.push(e.detail));
                await A.player.playId(aiff.id, [aiff.id]); await new Promise(r=>setTimeout(r,1800)); const aiffOk = !A.engine.paused && A.engine.currentTime > 0.5;
                await A.player.playId(alac.id, [alac.id, aiff.id]); await new Promise(r=>setTimeout(r,800));
                return { aiffOk, msg: msgs.join(' | '), alacBroken: library.get(alac.id).broken }; }""")
            check(fm['aiffOk'], 'AIFF 24-bit diputar di Chrome (konversi WAV tanpa ubah sampel)')
            check('ALAC' in fm['msg'] and not fm['alacBroken'], f"ALAC: pesan jelas, file tidak ditandai rusak ({fm['msg'][:90]})")
            # playlist + persistensi
            pl = await page.evaluate("""async () => { const { playlists } = await import('./js/playlists.js'); const { library } = await import('./js/library.js'); const ids = library.list().slice(0,4).map(t=>t.id); const p = await playlists.create('Uji Playlist', ids); await playlists.move(p.id, 0, 3); await playlists.rename(p.id, 'Santai Sore'); return { id: p.id, ids, after: playlists.get(p.id).trackIds }; }""")
            check(pl['after'][3] == pl['ids'][0], 'playlist dibuat, diurutkan ulang, dan diganti nama')
            await page.evaluate("""async () => { const { library } = await import('./js/library.js'); const t = library.list()[0]; await library.update(t.id, { favorite: true, rating: 5 }); const { A } = await import('./js/ui.js'); A.player.saveState(); }""")
            await page.screenshot(path=f'{SHOTS}/03_lagu_diputar.png')
            # buka Now Playing
            await page.click('#plMeta'); await page.wait_for_timeout(1500)
            await page.screenshot(path=f'{SHOTS}/04_now_playing.png')
            await page.click('#npTabs button[data-tab="details"]'); await page.wait_for_timeout(300)
            await page.screenshot(path=f'{SHOTS}/05_np_detail.png')
            await page.click('#npEQ'); await page.wait_for_timeout(400)
            await page.screenshot(path=f'{SHOTS}/06_equalizer.png')
            await page.keyboard.press('Escape'); await page.wait_for_timeout(200)
            # immersive
            await page.evaluate("""async () => { const { A } = await import('./js/ui.js'); A.settings.immFullscreen = false; }""")
            await page.click('#npImm'); await page.wait_for_timeout(1500)
            await page.screenshot(path=f'{SHOTS}/07_immersive_spectrum.png')
            for mode in ['waveform', 'ambient', 'artwork']:
                await page.evaluate("""async (m) => { const { A } = await import('./js/ui.js'); A.settings.visMode = m; }""", mode)
                await page.wait_for_timeout(1200)
                px = await page.evaluate("""() => { const c = document.getElementById('immCanvas'); const g = c.getContext('2d'); const d = g.getImageData(0,0,c.width,c.height).data; let n=0; for (let i=0;i<d.length;i+=4*97) if (d[i]+d[i+1]+d[i+2] > 30) n++; return n; }""")
                check(px > 50, f'visualisasi {mode} menggambar ({px} titik terang)')
                await page.screenshot(path=f'{SHOTS}/08_immersive_{mode}.png')
            await page.go_back(); await page.wait_for_timeout(300); await page.go_back(); await page.wait_for_timeout(300)
            # halaman lain
            for r in ['albums', 'artists', 'playlists', 'library', 'radio', 'streaming', 'settings']:
                await page.click(f'.nav-i[data-r="{r}"]'); await page.wait_for_timeout(500)
                await page.screenshot(path=f'{SHOTS}/10_{r}.png', full_page=False)
            await page.click('.nav-i[data-r="albums"]'); await page.wait_for_timeout(300)
            await page.click('.card[data-album]'); await page.wait_for_timeout(500)
            await page.screenshot(path=f'{SHOTS}/11_album_detail.png')
            # tema terang
            await page.evaluate("""async () => { const { A } = await import('./js/ui.js'); A.settings.theme='light'; A.applyTheme(); A.go('home'); }""")
            await page.wait_for_timeout(500); await page.screenshot(path=f'{SHOTS}/12_terang.png')
            await page.evaluate("""async () => { const { A } = await import('./js/ui.js'); A.settings.theme='dark'; A.applyTheme(); A.save(); }""")
            await page.wait_for_timeout(600)
            # muat ulang: pustaka, playlist, antrean & posisi pulih
            await page.reload(); await page.wait_for_timeout(2500)
            rs = await page.evaluate("""async () => { const { A } = await import('./js/ui.js'); const { library } = await import('./js/library.js'); const { playlists } = await import('./js/playlists.js'); return { n: library.list().length, pl: playlists.list().map(p=>p.name), q: A.player.queue.length, tr: A.player.track && A.player.track.title, fav: library.list().filter(t=>t.favorite).length, eq: A.settings.eqEnabled }; }""")
            check(rs['n'] == len(files) and 'Santai Sore' in rs['pl'] and rs['q'] > 0 and rs['tr'] and rs['fav'] == 1 and rs['eq'], f'data bertahan setelah aplikasi dibuka ulang ({rs})')
            await page.click('#btnPlay'); await page.wait_for_timeout(1500)
            resumed = await page.evaluate("""async () => { const { A } = await import('./js/ui.js'); return !A.engine.paused && A.engine.currentTime > 0; }""")
            check(resumed, 'pemutaran dilanjutkan setelah dibuka ulang')
            # radio: alamat http ditolak
            await page.click('.nav-i[data-r="radio"]'); await page.click('#addSt')
            await page.fill('input[name=name]', 'Uji'); await page.fill('input[name=url]', 'http://contoh.test/stream')
            await page.click('#stf button.primary'); await page.wait_for_timeout(200)
            msg = await page.text_content('#stMsg')
            check('https' in msg, 'radio: alamat non-https ditolak dengan pesan jelas')
            await page.keyboard.press('Escape')
            check(not [e for e in errors if 'favicon' not in e], 'tanpa error JavaScript di desktop' + (': ' + ' | '.join(errors[:5]) if errors else ''))

            # ---------------- HP (iPhone & Android)
            for name, dev in [('iphone', p.devices['iPhone 13']), ('android', p.devices['Pixel 7'])]:
                c2 = await b.new_context(**{k: v for k, v in dev.items() if k != 'default_browser_type'})
                pg = await c2.new_page(); errs = []
                pg.on('pageerror', lambda e: errs.append(str(e)))
                await pg.goto(f'http://localhost:{PORT}/'); await pg.wait_for_selector('.hero')
                hero = await pg.text_content('.hero')
                check('Impor lagu' in hero or 'folder' in hero, f'{name}: layar awal tampil')
                await cdpshot(pg, f'{SHOTS}/20_{name}_awal.png')
                await pg.evaluate("""async (files) => { const { library } = await import('./js/library.js'); const fl = []; for (const f of files) { const r = await fetch('__media/' + f); const b = await r.blob(); fl.push(new File([b], f, { type: b.type })); } return library.importFiles(fl); }""", files[:6])
                await pg.wait_for_timeout(800)
                await cdpshot(pg, f'{SHOTS}/21_{name}_beranda.png')
                await pg.click('#tabbar button[data-r="search"]'); await pg.wait_for_timeout(400)
                await pg.fill('#view .search input', 'stereo'); await pg.wait_for_timeout(300)
                await cdpshot(pg, f'{SHOTS}/22_{name}_cari.png')
                await pg.click('.trow'); await pg.wait_for_timeout(1200)
                await pg.click('#plMeta'); await pg.wait_for_timeout(1000)
                await cdpshot(pg, f'{SHOTS}/23_{name}_now_playing.png')
                await pg.go_back(); await pg.wait_for_timeout(300)
                await pg.click('#tabbar button[data-r="library"]'); await pg.wait_for_timeout(400)
                await cdpshot(pg, f'{SHOTS}/24_{name}_pustaka.png')
                await pg.click('#tabbar button[data-r="settings"]'); await pg.wait_for_timeout(500)
                await cdpshot(pg, f'{SHOTS}/25_{name}_setelan.png')
                wide = await pg.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
                check(wide, f'{name}: tidak ada tampilan melebar keluar layar')
                check(not errs, f'{name}: tanpa error JavaScript' + (': ' + ' | '.join(errs[:3]) if errs else ''))
                await c2.close()
            await b.close()
    finally:
        srv.terminate()
    ok = sum(1 for r in results if r[0]); print(f'\nHasil: {ok} lulus, {len(results)-ok} gagal')
asyncio.run(main())
