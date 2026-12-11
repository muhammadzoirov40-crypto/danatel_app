import urllib.request, os, sys, struct
sys.stdout.reconfigure(encoding="utf-8")
DST = r"C:\Users\User\Desktop\donatsho_app\danatel\frontend\public\images\ff"
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
      "Referer": "https://donatov.net/free-fire-diamonds", "Accept": "image/webp,image/*,*/*;q=0.8"}
MAP = [
 ("dia-100",     "https://cdn.donatov.net/cover/pack-37-1724119910.webp"),
 ("dia-310",     "https://cdn.donatov.net/cover/pack-504-1724119915.webp"),
 ("dia-520",     "https://cdn.donatov.net/cover/pack-38-1724119900.webp"),
 ("dia-1060",    "https://cdn.donatov.net/cover/pack-40-1724119886.webp"),
 ("dia-2180",    "https://cdn.donatov.net/cover/pack-506-1724119879.webp"),
 ("dia-5600",    "https://cdn.donatov.net/cover/pack-42-1739974414.webp"),
 ("voucher-lite","https://cdn.donatov.net/cover/pack-2317-1728252840.webp"),
 ("voucher-week","https://cdn.donatov.net/cover/pack-564-1728252899.webp"),
 ("voucher-month","https://cdn.donatov.net/cover/pack-565-1728252810.webp"),
 ("level-6",     "https://cdn.donatov.net/cover/pack-4960-1748007030.webp"),
 ("level-10",    "https://cdn.donatov.net/cover/pack-693-1748026546.webp"),
 ("level-15",    "https://cdn.donatov.net/cover/pack-4956-1748007047.webp"),
 ("level-20",    "https://cdn.donatov.net/cover/pack-4957-1748007067.webp"),
 ("level-25",    "https://cdn.donatov.net/cover/pack-4958-1748007053.webp"),
 ("level-30",    "https://cdn.donatov.net/cover/pack-4959-1748007060.webp"),
]
def size(b):
    if b[:4] != b"RIFF" or b[8:12] != b"WEBP": return None
    f = b[12:16]
    if f == b"VP8X": return (int.from_bytes(b[24:27],"little")+1, int.from_bytes(b[27:30],"little")+1)
    if f == b"VP8 ": return (int.from_bytes(b[26:28],"little")&0x3fff, int.from_bytes(b[28:30],"little")&0x3fff)
    if f == b"VP8L":
        x = int.from_bytes(b[21:25],"little"); return ((x&0x3fff)+1, ((x>>14)&0x3fff)+1)
    return None
ok = 0
for key, url in MAP:
    dst = os.path.join(DST, key + ".webp")
    old = os.path.getsize(dst) if os.path.exists(dst) else 0
    try:
        req = urllib.request.Request(url, headers=UA)
        with urllib.request.urlopen(req, timeout=40) as r:
            b = r.read(); ct = r.headers.get("Content-Type"); st = r.status
        if st != 200 or not b.startswith(b"RIFF"):
            print(f"{key:15s} FAIL status={st} ct={ct}"); continue
        with open(dst, "wb") as f: f.write(b)
        print(f"{key:15s} {st} {ct:12s} {old:>6} -> {len(b):>6} B  {size(b)}")
        ok += 1
    except Exception as e:
        print(f"{key:15s} ERROR {e}")
print(f"\nOK {ok}/{len(MAP)}")
