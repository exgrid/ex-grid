"""Packs the bytes the shared unpacking cases read (ADR-1000, ADR-1008), and writes those cases.

Each file is packed by the codec's own library, which neither the Script Core's unpacking nor C#'s shares code with,
and a case holds what it unpacks to by its length and its SHA-256. The files are kept in the repository, so the tests
need no Python. This script is only for making them again:

    python -m venv .venv && .venv/bin/pip install zstandard==0.26.0 lz4==4.4.5 cramjam==2.15.1
    .venv/bin/python tests/cases/compression/make_files.py
"""

import hashlib
import json
import pathlib
import random
import struct
import zlib

import cramjam
import lz4.frame
import zstandard

HERE = pathlib.Path(__file__).parent
cases = []


def save(name, codec, packed, content, says, adr=1000):
    (HERE / "packed" / name).write_bytes(packed)
    cases.append({"name": f"ADR-{adr}: {says}", "codec": codec, "packed": f"packed/{name}",
                  "size": len(content), "sha256": hashlib.sha256(content).hexdigest()})


def refuse(name, codec, packed, size, reason, says, adr=1000):
    (HERE / "packed" / name).write_bytes(packed)
    cases.append({"name": f"ADR-{adr}: {says}", "codec": codec, "packed": f"packed/{name}", "size": size, "refused": reason})


def zstd(content, level=3, **options):
    return zstandard.ZstdCompressor(level=level, **options).compress(content)


def lz4f(content, **options):
    return lz4.frame.compress(content, **options)


random.seed(1)
desks = ["Rates", "FX", "Credit", "Equities", "Commodities"]
rows = "".join(f"{i},{random.choice(desks)},{random.randint(-999_999, 999_999) / 100}\n" for i in range(900)).encode()
whole_numbers = b"".join(struct.pack("<q", i * 7) for i in range(20_000))
noise = random.Random(2).randbytes(3000)
skewed = bytes(min(255, int(random.Random(3 + i).expovariate(0.4))) for i in range(6000))

# ---- ZSTD ----------------------------------------------------------------------------------------

save("empty.zst", "zstd", zstd(b""), b"", "a ZSTD frame of nothing unpacks to nothing")
save("noise.zst", "zstd", zstd(noise), noise, "ZSTD keeps bytes that do not shrink as they are, and they are read as they are")
save("zeros.zst", "zstd", zstd(bytes(400_000)), bytes(400_000), "a long run of one byte unpacks from ZSTD over several blocks")
for level in (-5, 1, 3, 19):
    save(f"rows-{level}.zst", "zstd", zstd(rows, level), rows, f"lines of text packed by ZSTD at level {level} unpack")
save("numbers.zst", "zstd", zstd(whole_numbers, 9), whole_numbers, "whole numbers packed by ZSTD unpack, a match beginning in the block before")
save("skewed.zst", "zstd", zstd(skewed, 19), skewed, "bytes with no repeats and uneven odds unpack from ZSTD, by their literals' codes alone")
save("short.zst", "zstd", zstd(b"desk desk desk desk"), b"desk desk desk desk", "a few bytes unpack from ZSTD")
summed = zstd(rows, write_checksum=True)
save("summed.zst", "zstd", summed, rows, "a ZSTD frame that carries a checksum is held to it, and matches")
unsized = zstandard.ZstdCompressor(level=3, write_content_size=False).compress(rows)
save("unsized.zst", "zstd", unsized, rows, "a ZSTD frame that does not say its length unpacks")
several = zstd(rows[:5000]) + struct.pack("<II", 0x184D2A53, 5) + b"notes" + zstd(rows[5000:])
save("several.zst", "zstd", several, rows, "ZSTD frames one after another unpack as one, and a skippable frame between them is passed over")

broken_sum = bytearray(summed)
broken_sum[-1] ^= 1
refuse("broken-sum.zst", "zstd", bytes(broken_sum), len(rows), "what it holds does not match its checksum", "ZSTD that does not match its checksum is refused")
whole = zstd(rows)
refuse("cut.zst", "zstd", whole[:-20], len(rows), "it ends early", "ZSTD cut short is refused")
refuse("not.zst", "zstd", b"Region,Pnl\n", 100, "it does not begin as a ZSTD frame does", "bytes that are not ZSTD are refused as that")
refuse("longer.zst", "zstd", zstd(b"desk"), 5, "it does not hold the 5 bytes it is said to", "ZSTD that holds fewer bytes than the file says is refused")
refuse("shorter.zst", "zstd", zstd(noise), 2999, "it holds more than it is said to", "ZSTD that holds more bytes than the file says is refused")
refuse("bomb.zst", "zstd", zstd(b"desk"), 2_000_000_000, "it does not hold the 2000000000 bytes it is said to",
       "a length ZSTD's blocks cannot hold is refused before it is given any memory")
trained = zstandard.train_dictionary(2048, [rows[i:i + 100] for i in range(0, 14_000, 100)])
refuse("dictionary.zst", "zstd", zstandard.ZstdCompressor(dict_data=trained).compress(rows[:4000]), 4000,
       "its ZSTD frame needs a dictionary it does not carry", "ZSTD that needs a dictionary is refused, saying so")

# ---- LZ4 frame -----------------------------------------------------------------------------------

save("empty.lz4", "lz4Frame", lz4f(b""), b"", "an LZ4 frame of nothing unpacks to nothing")
save("noise.lz4", "lz4Frame", lz4f(noise), noise, "an LZ4 block left as it is is read as it is")
save("zeros.lz4", "lz4Frame", lz4f(bytes(400_000), block_size=lz4.frame.BLOCKSIZE_MAX64KB), bytes(400_000), "a long run of one byte unpacks from LZ4 over several blocks")
save("rows.lz4", "lz4Frame", lz4f(rows), rows, "lines of text packed by LZ4 unpack")
save("linked.lz4", "lz4Frame", lz4f(whole_numbers, block_size=lz4.frame.BLOCKSIZE_MAX64KB, block_linked=True), whole_numbers,
     "an LZ4 block that repeats bytes of the block before unpacks")
save("apart.lz4", "lz4Frame", lz4f(rows, block_size=lz4.frame.BLOCKSIZE_MAX64KB, block_linked=False), rows, "LZ4 blocks that stand apart unpack")
sums = lz4f(rows, content_checksum=True, block_checksum=True, store_size=True)
save("summed.lz4", "lz4Frame", sums, rows, "an LZ4 frame that carries checksums and its length is held to them, and matches")
save("several.lz4", "lz4Frame", lz4f(rows[:5000]) + struct.pack("<II", 0x184D2A50, 5) + b"notes" + lz4f(rows[5000:]), rows,
     "LZ4 frames one after another unpack as one, and a skippable frame between them is passed over")

broken_content = bytearray(sums)
broken_content[-1] ^= 1
refuse("broken-sum.lz4", "lz4Frame", bytes(broken_content), len(rows), "what it holds does not match its checksum", "LZ4 that does not match its checksum is refused")
broken_block = bytearray(sums)
broken_block[200] ^= 1
refuse("broken-block.lz4", "lz4Frame", bytes(broken_block), len(rows), "a block of it does not match its checksum", "an LZ4 block that does not match its checksum is refused")
refuse("cut.lz4", "lz4Frame", lz4f(rows)[:-20], len(rows), "it ends early", "LZ4 cut short is refused")
refuse("not.lz4", "lz4Frame", b"Region,Pnl\n", 100, "it does not begin as an LZ4 frame does", "bytes that are not LZ4 are refused as that")
refuse("longer.lz4", "lz4Frame", lz4f(b"desk"), 5, "it does not hold the 5 bytes it is said to", "LZ4 that holds fewer bytes than the file says is refused")
refuse("shorter.lz4", "lz4Frame", lz4f(noise), 2999, "it holds more than it is said to", "LZ4 that holds more bytes than the file says is refused")
refuse("bomb.lz4", "lz4Frame", lz4f(b"desk"), 2_000_000_000, "it does not hold the 2000000000 bytes it is said to",
       "a length LZ4's bytes cannot hold is refused before it is given any memory")

# ---- Snappy, GZIP and an LZ4 block alone, which a Parquet page is packed with -----------------------


def snappy(content):
    return bytes(cramjam.snappy.compress_raw(content))


def gzip(content):
    packer = zlib.compressobj(wbits=31)
    return packer.compress(content) + packer.flush()


def lz4_raw(content):
    return bytes(cramjam.lz4.compress_block(content, store_size=False))


for codec, end, pack in (("snappy", "snappy", snappy), ("gzip", "gz", gzip), ("lz4Raw", "lz4raw", lz4_raw)):
    called = {"snappy": "Snappy", "gzip": "GZIP", "lz4Raw": "an LZ4 block"}[codec]
    save(f"noise.{end}", codec, pack(noise), noise, f"bytes that do not shrink unpack from {called}", 1008)
    save(f"zeros.{end}", codec, pack(bytes(400_000)), bytes(400_000), f"a long run of one byte unpacks from {called}", 1008)
    save(f"rows.{end}", codec, pack(rows), rows, f"lines of text unpack from {called}", 1008)
    save(f"numbers.{end}", codec, pack(whole_numbers[:24_000]), whole_numbers[:24_000], f"whole numbers unpack from {called}", 1008)
    save(f"short.{end}", codec, pack(b"desk desk desk desk"), b"desk desk desk desk", f"a few bytes unpack from {called}", 1008)
    refuse(f"bomb.{end}", codec, pack(b"desk"), 2_000_000_000, "it does not hold the 2000000000 bytes it is said to",
           f"a length the bytes of {called} cannot hold is refused before it is given any memory", 1008)

other = "it does not hold the 5 bytes it is said to"
refuse("longer.snappy", "snappy", snappy(b"desk"), 5, other, "Snappy that holds fewer bytes than the file says is refused", 1008)
refuse("cut.snappy", "snappy", snappy(rows)[:-20], len(rows), "it ends early", "Snappy cut short is refused", 1008)
refuse("before.snappy", "snappy", bytes([8, 0, 65, 0b0_00_011_01, 9]), 8, "it repeats bytes from before its beginning", "Snappy that repeats bytes from before its beginning is refused", 1008)
refuse("past.snappy", "snappy", bytes([4, 0, 65, 0b0_00_011_01, 1]), 4, "it holds more than it is said to", "Snappy that holds more than it says is refused", 1008)
refuse("long-length.snappy", "snappy", b"\xff" * 6 + b"\0", 5, "its length is not one Snappy writes", "Snappy of a length it does not write is refused", 1008)
far = bytes([8, 0, 65, 6 << 2 | 3, 1, 0, 0, 0])
save("far-copy.snappy", "snappy", far, b"A" * 8, "a Snappy copy whose offset takes four bytes unpacks", 1008)
refuse("longer.gz", "gzip", gzip(b"desk"), 5, other, "GZIP that holds fewer bytes than the file says is refused", 1008)
refuse("two.gz", "gzip", gzip(rows[:5000]) + gzip(rows[5000:]), len(rows), f"it does not hold the {len(rows)} bytes it is said to", "GZIP of several members is refused", 1008)
broken_gzip = bytearray(gzip(rows))
broken_gzip[-8] ^= 1
refuse("broken-sum.gz", "gzip", bytes(broken_gzip), len(rows), "it is cut short or damaged", "GZIP that does not match its checksum is refused", 1008)
refuse("longer.lz4raw", "lz4Raw", lz4_raw(b"desk"), 5, other, "an LZ4 block that holds fewer bytes than the file says is refused", 1008)
refuse("shorter.lz4raw", "lz4Raw", lz4_raw(noise), 2999, "it holds more than it is said to", "an LZ4 block that holds more bytes than the file says is refused", 1008)

(HERE / "unpack.json").write_text(json.dumps({
    "about": "What LZ4, ZSTD, Snappy and GZIP packed, unpacked (ADR-1000, ADR-1008): the bytes by their length and SHA-256, or the reason they are refused.",
    "kind": "unpack", "cases": cases}, indent=2) + "\n")
print(f"{len(cases)} cases, {sum(f.stat().st_size for f in (HERE / 'packed').iterdir()):,} bytes")
