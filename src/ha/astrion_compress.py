"""Compressed copies for the Astrion remote.

Home Assistant sends /local files uncompressed unless a .gz copy sits beside them.
- index.html.gz: the Harmonium engine (removed and rebuilt whenever the engine changes).
- astrion-config.json(.gz): the settings plus the ETag of the config.json they came from. The
  remote page checks that ETag first, so an out-of-date copy is never used.
Run by the kit at Home Assistant start and every 15 minutes.
"""
import gzip
import json
import os

D = "/config/www/harmonium"


def write(path, data):
    tmp = path + ".tmp"
    with open(tmp, "wb") as f:
        f.write(data)
    os.replace(tmp, path)


def run():
    src, gz = f"{D}/index.html", f"{D}/index.html.gz"
    s = os.stat(src)
    if not os.path.exists(gz) or os.stat(gz).st_mtime_ns != s.st_mtime_ns:
        if os.path.exists(gz):
            os.remove(gz)
        with open(src, "rb") as f:
            data = f.read()
        write(gz, gzip.compress(data, 9))
        os.utime(gz, ns=(s.st_atime_ns, s.st_mtime_ns))

    src, out = f"{D}/config.json", f"{D}/astrion-config.json"
    s = os.stat(src)
    tag = f"{s.st_mtime_ns:x}-{s.st_size:x}"
    mark = f"{D}/astrion-config.tag"
    old = open(mark).read() if os.path.exists(mark) else ""
    if old != tag or not os.path.exists(out + ".gz"):
        with open(src, encoding="utf-8") as f:
            cfg = json.load(f)
        s2 = os.stat(src)
        if (s2.st_mtime_ns, s2.st_size) != (s.st_mtime_ns, s.st_size):
            return
        data = json.dumps({"src": tag, "config": cfg}, separators=(",", ":"), ensure_ascii=False).encode()
        write(out + ".gz", gzip.compress(data, 9))
        write(out, data)
        write(mark, tag.encode())


if __name__ == "__main__":
    run()
