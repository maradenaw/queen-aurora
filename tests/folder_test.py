# Uji jalur folder (desktop): pindai bertingkat, lirik .lrc, pindai ulang bertahap, file hilang, playlist tetap utuh.
import asyncio, subprocess, sys, time
from playwright.async_api import async_playwright
ROOT = sys.argv[1]; PORT = 8771
async def main():
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '-d', ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1)
    res = []
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--autoplay-policy=no-user-gesture-required'])
            pg = await (await b.new_context()).new_page(); errs = []
            pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto(f'http://localhost:{PORT}/'); await pg.wait_for_selector('.hero')
            r = await pg.evaluate("""async () => {
              const { library } = await import('./js/library.js'); const { playlists } = await import('./js/playlists.js'); const { A } = await import('./js/ui.js'); const { db } = await import('./js/db.js');
              const root = await navigator.storage.getDirectory(); const music = await root.getDirectoryHandle('Musik', { create: true });
              const sub = await (await music.getDirectoryHandle('Album Kedua', { create: true }));
              const put = async (dir, name, data) => { const fh = await dir.getFileHandle(name, { create: true }); const w = await fh.createWritable(); await w.write(data); await w.close(); };
              const blob = async (f) => (await fetch('__media/' + f)).blob();
              await put(music, 't_24_96.flac', await blob('t_24_96.flac')); await put(music, 't_cbr.mp3', await blob('t_cbr.mp3'));
              await put(sub, 'stereo.mp3', await blob('stereo.mp3'));
              await put(sub, 'stereo.lrc', '[ti:Lagu Stereo]\\n[00:00.50]Baris pertama\\n[00:02.00]Baris kedua\\n');
              await put(music, 'catatan.txt', 'bukan lagu');
              const folder = { id: 'f1', name: 'Musik', handle: music, addedAt: Date.now(), lastScan: 0 };
              library.folders.set(folder.id, folder); await db.put('folders', folder);
              const added = await library.scanFolder(folder);
              const list = library.list().map(t => ({ path: t.path, lrc: t.hasLrc, src: t.source }));
              const again = await library.scanFolder(folder);
              const st = library.list().find(t => t.path === 'Album Kedua/stereo.mp3');
              const pl = await playlists.create('Uji Folder', library.list().map(t => t.id));
              await A.player.playId(st.id, [st.id]); await new Promise(r => setTimeout(r, 1800));
              const playing = !A.engine.paused && A.engine.currentTime > 0.5;
              const ly = A.player.lyrics;
              // file dipindah keluar folder
              await music.removeEntry('t_cbr.mp3');
              await library.scanFolder(folder);
              const mp3 = library.list().find(t => t.path === 't_cbr.mp3');
              const plTracks = playlists.tracksOf(pl.id);
              // file dikembalikan → pulih
              await put(music, 't_cbr.mp3', await blob('t_cbr.mp3')); await library.scanFolder(folder);
              const back = library.list().find(t => t.path === 't_cbr.mp3');
              return { added, again, list, playing, ly, missing: mp3 && mp3.missing, plLen: plTracks.length, plMissing: plTracks.filter(t => t.missing).length, restored: back && !back.missing, sameId: back && mp3 && back.id === mp3.id };
            }""")
            print(r)
            chk = lambda c, m: (res.append(c), print(('LULUS ' if c else 'GAGAL ') + m))
            chk(r['added'] == 3 and len(r['list']) == 3, 'pindai folder bertingkat: 3 lagu (file .txt diabaikan)')
            chk(all(x['src'] == 'folder' for x in r['list']), 'lagu dibaca langsung dari folder, tidak disalin')
            chk(r['again'] == 0, 'pindai ulang bertahap: tidak ada lagu baru bila tidak berubah')
            chk(r['playing'], 'lagu dari subfolder diputar')
            chk(r['ly'] and r['ly']['synced'] and len(r['ly']['lines']) == 2, 'lirik .lrc bersinkron terbaca')
            chk(r['missing'] and r['plLen'] == 3 and r['plMissing'] == 1, 'file dipindah: ditandai hilang, playlist tetap utuh')
            chk(r['restored'] and r['sameId'], 'file dikembalikan: pulih otomatis dengan data yang sama')
            chk(not errs, 'tanpa error JavaScript')
            await b.close()
    finally: srv.terminate()
    print(f'Hasil: {sum(res)} lulus, {len(res)-sum(res)} gagal')
asyncio.run(main())
