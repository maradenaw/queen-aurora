# Uji 1.9.0: lampu indikator jaringan di Streaming dan Radio.
import asyncio, subprocess, sys, time, os
from playwright.async_api import async_playwright
ROOT, SHOTS, PORT = sys.argv[1], sys.argv[2], 8791

async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
    mp3 = open(os.path.join(ROOT, '__media', 'stereo.mp3'), 'rb').read()
    res = []
    def chk(c, m): res.append(bool(c)); print(('LULUS ' if c else 'GAGAL ') + m)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
            for dev, loc in [(None, 'id-ID'), ('Pixel 7', 'en-US')]:
                opts = {k: v for k, v in p.devices[dev].items() if k != 'default_browser_type'} if dev else {'viewport': {'width': 1280, 'height': 820}}
                name = dev or 'Desktop'; en = loc == 'en-US'
                ctx = await b.new_context(locale=loc, **opts); pg = await ctx.new_page(); errs = []
                pg.on('pageerror', lambda e: errs.append(str(e)))
                mode = {'probe': 'ok'}
                async def route(r):
                    u = r.request.url
                    if '/changelog.json?net=' in u:
                        if mode['probe'] == 'fail': return await r.abort()
                        if mode['probe'] == 'slow': await asyncio.sleep(3.2)
                        return await r.continue_()
                    if u.startswith(f'http://localhost:{PORT}'): return await r.continue_()
                    if u.startswith('https://radio.test/'): return await r.fulfill(status=200, content_type='audio/mpeg', body=mp3, headers={'access-control-allow-origin': '*'})
                    await r.abort()
                await ctx.route('**/*', route)
                await pg.goto(f'http://localhost:{PORT}/'); await pg.wait_for_selector('#view')
                await pg.evaluate("import('./js/ui.js').then(m => { window.A = m.A; })")
                st = lambda: pg.evaluate("(() => { const e = document.querySelector('#netPill'); return e ? { hidden: e.hidden, net: e.dataset.net, txt: e.textContent, color: getComputedStyle(e).color } : null })()")
                toasts = lambda: pg.evaluate("[...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | ')")
                # beranda: tanpa lampu
                await pg.wait_for_timeout(400)
                s = await st(); chk(s is None or s['hidden'], f'{name}: Beranda tanpa lampu jaringan')
                # streaming: hijau
                await pg.evaluate("A.go('streaming')"); await pg.wait_for_timeout(700)
                s = await st(); chk(s and not s['hidden'] and s['net'] == 'online' and s['txt'] == 'Online' and s['color'] == 'rgb(34, 197, 94)', f'{name}: Streaming hijau "Online" ({s})')
                box = await pg.evaluate("(() => { const a = document.querySelector('#viewTitle').getBoundingClientRect(), b = document.querySelector('#netPill').getBoundingClientRect(); return { gap: b.left - a.right, mid: Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) } })()")
                chk(0 <= box['gap'] < 20 and box['mid'] < 4, f'{name}: lampu tepat di samping judul ({box})')
                await pg.screenshot(path=f'{SHOTS}/net_{name}_stream_online.png')
                # internet putus → merah seketika
                t0 = time.time(); await ctx.set_offline(True)
                await pg.wait_for_function("document.querySelector('#netPill').dataset.net === 'offline'", timeout=2000); dt = time.time() - t0; await pg.wait_for_timeout(450)
                chk(dt < 1.0, f'{name}: merah seketika saat internet putus ({dt:.2f} dtk)')
                s = await st(); chk(s['color'] == 'rgb(239, 68, 68)' and s['txt'] == 'Offline', f'{name}: merah "Offline" ({s})')
                tt = await toasts(); chk(('Internet connection lost' if en else 'Koneksi internet terputus') in tt, f'{name}: pesan koneksi terputus ({tt[:60]})')
                await pg.screenshot(path=f'{SHOTS}/net_{name}_stream_offline.png')
                # tersambung lagi → hijau
                await ctx.set_offline(False)
                await pg.wait_for_function("document.querySelector('#netPill').dataset.net === 'online'", timeout=4000)
                chk(True, f'{name}: hijau lagi setelah tersambung')
                tt = await toasts(); chk(('Back online' if en else 'Internet tersambung kembali') in tt, f'{name}: pesan tersambung kembali')
                # Wi-Fi tersambung tapi tidak ada internet → kuning dulu, lalu merah
                mode['probe'] = 'fail'
                await pg.evaluate("A.net.probe()"); await pg.wait_for_timeout(300)
                s = await st(); chk(s['net'] == 'checking' and s['color'] == 'rgb(245, 183, 0)', f'{name}: kuning "memeriksa" setelah satu kali gagal ({s["net"]})')
                await pg.wait_for_function("document.querySelector('#netPill').dataset.net === 'offline'", timeout=6000)
                chk(await pg.evaluate("navigator.onLine"), f'{name}: merah walau browser masih menganggap online')
                mode['probe'] = 'ok'; await pg.evaluate("A.net.probe()")
                await pg.wait_for_function("document.querySelector('#netPill').dataset.net === 'online'", timeout=4000); chk(True, f'{name}: pulih ke hijau')
                # koneksi lambat → kuning
                mode['probe'] = 'slow'; await pg.evaluate("A.net.probe()")
                await pg.wait_for_function("document.querySelector('#netPill').dataset.net === 'weak'", timeout=6000)
                s = await st(); chk(s['txt'] == ('Weak connection' if en else 'Koneksi lemah'), f'{name}: kuning "koneksi lemah" ({s["txt"]})')
                await pg.screenshot(path=f'{SHOTS}/net_{name}_stream_weak.png')
                mode['probe'] = 'ok'; await pg.evaluate("A.net.probe()"); await pg.wait_for_timeout(500)
                # radio: lampu ada, banner tetap paling atas di area isi
                await pg.evaluate("A.go('radio')"); await pg.wait_for_timeout(700)
                s = await st(); chk(not s['hidden'] and s['net'] == 'online', f'{name}: Radio hijau')
                first = await pg.evaluate("document.querySelector('#view').firstElementChild?.className")
                chk('board' in (first or ''), f'{name}: banner tetap paling atas di halaman Radio ({first})')
                await pg.screenshot(path=f'{SHOTS}/net_{name}_radio.png')
                # radio diputar → putus → tersambung → otomatis lanjut
                await pg.evaluate("window.__ps = 0; const o = A.player.playStation.bind(A.player); A.player.playStation = (s) => { window.__ps++; return o(s); }; A.player.playStation({ id: 'rt', name: 'Radio Uji', url: 'https://radio.test/live.mp3', art: '' })")
                await pg.wait_for_function("A.player.playing", timeout=4000)
                await ctx.set_offline(True); await pg.wait_for_timeout(400)
                await ctx.set_offline(False)
                await pg.wait_for_function("document.querySelector('#netPill').dataset.net === 'online'", timeout=4000); await pg.wait_for_timeout(300)
                ps = await pg.evaluate("window.__ps"); tt = await toasts()
                chk(ps == 2 and ('Resuming Radio Uji' if en else 'Melanjutkan Radio Uji') in tt, f'{name}: radio disambung lagi otomatis (playStation={ps})')
                await pg.wait_for_function("A.player.playing", timeout=4000); chk(True, f'{name}: radio berbunyi lagi')
                # radio dijeda pengguna → tidak disambung otomatis
                await pg.evaluate("A.player.toggle()"); await pg.wait_for_timeout(200)
                await ctx.set_offline(True); await pg.wait_for_timeout(300); await ctx.set_offline(False)
                await pg.wait_for_function("document.querySelector('#netPill').dataset.net === 'online'", timeout=4000); await pg.wait_for_timeout(300)
                chk(await pg.evaluate("window.__ps") == 2 and not await pg.evaluate("A.player.playing"), f'{name}: radio yang dijeda tidak diputar otomatis')
                # kembali ke Beranda → lampu hilang, pemeriksaan berkala berhenti
                await pg.evaluate("A.go('home')"); await pg.wait_for_timeout(300)
                s = await st(); chk(s['hidden'] and not await pg.evaluate("A.net.active"), f'{name}: lampu hilang & pemeriksaan berhenti di Beranda')
                # tema terang
                await pg.evaluate("document.documentElement.dataset.theme = 'light'; A.go('streaming')"); await pg.wait_for_timeout(500)
                s = await st(); chk(s['color'] == 'rgb(22, 163, 74)', f'{name}: warna hijau tema terang ({s["color"]})')
                await pg.screenshot(path=f'{SHOTS}/net_{name}_light.png')
                chk(not errs, f'{name}: tanpa galat ({errs[:2]})')
                await ctx.close()
            await b.close()
    finally:
        srv.terminate()
    print(f'{sum(res)}/{len(res)} lulus'); sys.exit(0 if all(res) else 1)
asyncio.run(main())
