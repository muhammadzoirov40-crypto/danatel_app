import urllib.request, os, sys
sys.stdout.reconfigure(encoding="utf-8")
# Ба папкаи ассетҳои ҲАМОН лоиҳа (на кори дигар): frontend/public/assets/bs
DST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public", "assets", "bs")
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      "Referer": "https://bonoxs.com/za/blood-strike-ww", "Accept": "image/webp,image/*,*/*;q=0.8"}
B = "https://d148q8eudkfkrh.cloudfront.net/pdp/blood-strike/"
MAP = [
 ("gold-51",      B+"8b3a6ead.webp"),   # 56/105/116/320/352 tier
 ("gold-100",     B+"8b3a6ead.webp"),
 ("gold-300",     B+"8b3a6ead.webp"),
 ("gold-500",     B+"d249b914.webp"),   # 540/594/645 tier
 ("gold-1000",    B+"3d8f5a2c.webp"),   # 1100/1205/1210 tier
 ("gold-2000",    B+"e996cb28.webp"),   # 2260/2486/3120 tier
 ("gold-5000",    B+"9bd0bc92.webp"),   # 5060/5800/6380 tier
 ("chest-ultra",  B+"15a33876.webp"),
 ("pass-elite",   B+"a2ae1b10.webp"),
 ("pass-premium", B+"c01cf0e3.webp"),
 ("pass-levelup", B+"8b27014c.webp"),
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
            b = r.read(); st = r.status; ct = r.headers.get("Content-Type")
        if st != 200 or not b.startswith(b"RIFF"):
            print(f"{key:15s} FAIL {st} {ct}"); continue
        with open(dst, "wb") as f: f.write(b)
        print(f"{key:15s} {st} {ct:12s} {old:>6} -> {len(b):>6} B  {size(b)}")
        ok += 1
    except Exception as e:
        print(f"{key:15s} ERROR {e}")
print(f"\nOK {ok}/{len(MAP)}")
