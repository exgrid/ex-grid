"""Writes the Parquet files the shared reading cases read (ADR-1008), and those cases.

Most files are written by pyarrow, Polars, DuckDB and fastparquet, which neither reader shares code with, and each case
holds the values that were handed to them. What those writers do not write, a file that is damaged or an encoding they
have let go of, is put together here byte by byte. The files are kept in the repository, so the tests need no Python.
This script is only for making them again:

    python -m venv .venv && .venv/bin/pip install pyarrow==25.0.1 polars==1.44.2 duckdb==1.5.6 fastparquet==2026.11.0 pandas==3.1.2
    .venv/bin/python tests/cases/parquet/make_files.py
"""

import datetime as dt
import decimal
import json
import pathlib
import random
import struct
import uuid
import zlib

import duckdb
import fastparquet
import pandas as pd
import polars as pl
import pyarrow as pa
import pyarrow.parquet as pq

HERE = pathlib.Path(__file__).parent
FILES = HERE / "files"
D = decimal.Decimal
cases = []


# ---- What a case says ----------------------------------------------------------------------------

def shown(kind, value):
    """A value as the runners write it."""
    if value is None:
        return None
    if kind == "date":
        date, _, clock = value.partition("T")
        clock = clock.rstrip("0").rstrip(".") if "." in clock else clock
        return date if clock in ("", "00:00:00") else f"{date}T{clock}"
    if kind == "integer":
        return value if abs(value) <= 2 ** 53 else str(value)
    if kind == "double" and not isinstance(value, dict) and value in (float("inf"), float("-inf")):
        return "Infinity" if value > 0 else "-Infinity"
    if kind == "decimal":
        text = format(value, "f")
        return text.rstrip("0").rstrip(".") if "." in text else text
    return value


def said_of(name, kind, values):
    said = {"name": name, "caption": name, "kind": kind, "values": [shown(kind, value) for value in values]}
    if kind == "text":
        said["dictionary"] = list(dict.fromkeys(value for value in values if value is not None))
    return said


def reads(says, file, rows, values, key=None, **options):
    cases.append({"name": f"ADR-1008: {says}", "file": f"files/{file}", **options,
                  "expect": {"rows": rows, "recordKey": key, "columns": [said_of(*each) for each in values]}})


def refuses(says, file, message, row=None, column=None, **options):
    where = (f"Row {row:,}, column '{column}': " if row else f"Column '{column}': ") if column else ""
    cases.append({"name": f"ADR-1008: {says}", "file": f"files/{file}", **options,
                  "expect": {"refused": {"message": where + message, "row": row, "column": column}}})


def argument(says, file, **options):
    cases.append({"name": f"ADR-1008: {says}", "file": f"files/{file}", **options, "expect": {"refused": "argument"}})


def arrow(name, table, **options):
    pq.write_table(table, FILES / name, **options)


# ---- Every kind, by the type a file says ---------------------------------------------------------

T0 = dt.datetime(2026, 3, 9, 14, 5, 6)
days = [dt.date(1, 1, 1), None, dt.date(1969, 12, 31), dt.date(2024, 2, 29), dt.date(9999, 12, 31)]
micros = [dt.datetime(1, 1, 1), dt.datetime(1969, 12, 31, 23, 59, 59, 999999), None, dt.datetime(2026, 3, 9, 14, 5, 6, 123456), dt.datetime(9999, 12, 31, 23, 59, 59, 999999)]
iso = [None if m is None else m.strftime("%Y-%m-%dT%H:%M:%S.%f").rjust(26, "0") for m in micros]
millis = [None if m is None else m.replace(microsecond=m.microsecond // 1000 * 1000) for m in micros]
iso_ms = [None if m is None else m.strftime("%Y-%m-%dT%H:%M:%S.%f").rjust(26, "0") for m in millis]
nanos = [-1_234_567_800, 0, None, 1_700_000_000_123_456_700, 9_223_372_036_854_775_800]
iso_ns = ["1969-12-31T23:59:58.7654322", "1970-01-01", None, "2023-11-14T22:13:20.1234567", "2262-04-11T23:47:16.8547758"]
ids = [uuid.UUID(int=0), uuid.UUID("550e8400-e29b-41d4-a716-446655440000"), None, uuid.UUID(int=2 ** 128 - 1), uuid.UUID(int=0)]

kinds = [
    ("text", "text", ["Rates", "", None, "βήτα 日本 😀", "Rates"], pa.string()),
    ("json", "text", ['{"a": 1}', "[]", None, "null", "{}"], pa.json_()),
    ("uuid", "text", ids, pa.uuid()),
    ("decimal9", "decimal", [D("1.50"), D("-0.01"), None, D("0.00"), D("9999999.99")], pa.decimal128(9, 2)),
    ("decimal18", "decimal", [D("123456789012.345678"), D("-0.000001"), None, D("1"), D("-999999999999.999999")], pa.decimal128(18, 6)),
    ("decimal38", "decimal", [D("79228162514264337593543950335"), D("-79228162514264337593543950335"), None, D("0"), D("12")], pa.decimal128(38, 0)),
    ("decimal38s", "decimal", [D("1.0000000000000000000000000001"), D("-7.9228162514264337593543950335"), None, D("0.5"), D("9223372036.854775808")], pa.decimal128(38, 28)),
    ("decimal76", "decimal", [D("1.25") , D("-1.25"), None, D("12345678901234567890.5"), D("0")], pa.decimal256(76, 40)),
    ("int8", "integer", [-128, 127, None, 0, 1], pa.int8()),
    ("int16", "integer", [-32768, 32767, None, 0, 1], pa.int16()),
    ("int32", "integer", [-2147483648, 2147483647, None, 0, 1], pa.int32()),
    ("int64", "integer", [-2 ** 63, 2 ** 63 - 1, None, 2 ** 53 + 1, -1], pa.int64()),
    ("uint8", "integer", [0, 255, None, 1, 2], pa.uint8()),
    ("uint16", "integer", [0, 65535, None, 1, 2], pa.uint16()),
    ("uint32", "integer", [0, 4294967295, None, 1, 2], pa.uint32()),
    ("uint64", "integer", [0, 2 ** 63 - 1, None, 1, 2], pa.uint64()),
    ("double", "double", [0.1, -2.5, None, 1e300, float("inf")], pa.float64()),
    ("float", "double", [0.5, -2.25, None, 1024.125, float("-inf")], pa.float32()),
    ("boolean", "boolean", [True, False, None, True, True], pa.bool_()),
    ("date", "date", days, pa.date32()),
    ("timestampMs", "date", millis, pa.timestamp("ms")),
    ("timestampUs", "date", micros, pa.timestamp("us")),
    ("timestampUsUtc", "date", micros, pa.timestamp("us", tz="UTC")),
    ("timestampNs", "date", nanos, pa.timestamp("ns")),
    ("timeMs", "date", [0, 86399999, None, 43200000, 1], pa.time32("ms")),
    ("timeUs", "date", [0, 86399999999, None, 43200000000, 1], pa.time64("us")),
    ("timeNs", "date", [0, 86399999999900, None, 43200000000000, 100], pa.time64("ns")),
]
written = {
    "uuid": [None if i is None else str(i) for i in ids],
    "date": [None if d is None else d.isoformat().rjust(10, "0") for d in days],
    "timestampMs": iso_ms, "timestampUs": iso, "timestampUsUtc": iso, "timestampNs": iso_ns,
    "timeMs": ["0001-01-01", "0001-01-01T23:59:59.999", None, "0001-01-01T12:00:00", "0001-01-01T00:00:00.001"],
    "timeUs": ["0001-01-01", "0001-01-01T23:59:59.999999", None, "0001-01-01T12:00:00", "0001-01-01T00:00:00.000001"],
    "timeNs": ["0001-01-01", "0001-01-01T23:59:59.9999999", None, "0001-01-01T12:00:00", "0001-01-01T00:00:00.0000001"],
}
written = {name: [None if value is None else str(value) for value in values] for name, values in written.items()}


def made(name, values, type):
    if name == "uuid":
        return pa.array([None if v is None else v.bytes for v in values], pa.binary(16)).cast(pa.uuid())
    return pa.array(values, type)


table = pa.table({name: made(name, values, type) for name, _, values, type in kinds})
said = [(name, kind, written.get(name, values)) for name, kind, values, _ in kinds]
arrow("kinds.parquet", table)
reads("every type a Snapshot reads is read as its kind, exactly, with its Blanks", "kinds.parquet", 5, said)
plain = {name: "PLAIN" for name in table.column_names}
arrow("kinds-plain.parquet", table, use_dictionary=False, column_encoding=plain, compression="none", store_decimal_as_integer=True)
reads("a file whose decimals are written as integers, and with no dictionary, is read alike", "kinds-plain.parquet", 5, said)

arrow("int96.parquet", pa.table({"at": pa.array(micros[1:4], pa.timestamp("us"))}), use_deprecated_int96_timestamps=True)
reads("an INT96 is read as the timestamp Impala and Spark wrote", "int96.parquet", 3, [("at", "date", iso[1:4])])

nan = pa.table({"x": pa.array([float("nan"), -0.0, 1.5], pa.float64()), "y": pa.array([float("nan"), -0.0, 0.25], pa.float32())})
arrow("nan.parquet", nan)
bits = [{"bits": "7ff8000000000000"}, {"bits": "8000000000000000"}]
reads("a double that is not a number, and a zero below zero, keep their bits", "nan.parquet", 3, [("x", "double", [*bits, 1.5]), ("y", "double", [*bits, 0.25])])

# ---- Pages, codecs and encodings ------------------------------------------------------------------

random.seed(8)
ROWS = 60
desks = ["Rates", "FX", "Credit", "Equities", "Commodities"]
trades = {
    "Id": [f"T-{i:04}" for i in range(ROWS)],
    "Desk": [None if random.random() < 0.15 else random.choice(desks) for _ in range(ROWS)],
    "Quantity": [random.randint(-10 ** 6, 10 ** 6) for _ in range(ROWS)],
    "Notional": [None if random.random() < 0.15 else D(random.randint(-10 ** 9, 10 ** 9)).scaleb(-2) for _ in range(ROWS)],
    "TradeDate": [dt.date(2026, 1, 1) + dt.timedelta(days=random.randint(0, 200)) for _ in range(ROWS)],
    "Active": [None if random.random() < 0.15 else random.random() < 0.5 for _ in range(ROWS)],
}
trade_kinds = {"Id": "text", "Desk": "text", "Quantity": "integer", "Notional": "decimal", "TradeDate": "date", "Active": "boolean"}
types = {"Id": pa.string(), "Desk": pa.string(), "Quantity": pa.int64(), "Notional": pa.decimal128(18, 2), "TradeDate": pa.date32(), "Active": pa.bool_()}
trade_table = pa.table({name: pa.array(values, types[name]) for name, values in trades.items()})
trade_said = [(name, kind, [None if v is None else v.isoformat() for v in trades[name]] if kind == "date" else trades[name]) for name, kind in trade_kinds.items()]

for codec in ("none", "snappy", "gzip", "zstd", "lz4"):
    name = "LZ4_RAW" if codec == "lz4" else codec.upper()
    for version in ("1.0", "2.0"):
        file = f"trades-{codec}-v{version[0]}.parquet"
        arrow(file, trade_table, compression=codec, data_page_version=version, write_page_checksum=True, row_group_size=25, write_batch_size=7, data_page_size=20)
        how = "uncompressed" if codec == "none" else f"compressed with {name}"
        reads(f"row groups of small pages {how}, of format version {version[0]}, are read whole and held to their checksums", file, ROWS, trade_said)

deltas = {"Id": "DELTA_BYTE_ARRAY", "Desk": "DELTA_LENGTH_BYTE_ARRAY", "Quantity": "DELTA_BINARY_PACKED", "Notional": "DELTA_BYTE_ARRAY", "TradeDate": "DELTA_BINARY_PACKED", "Active": "RLE"}
for version in ("1.0", "2.0"):
    file = f"deltas-v{version[0]}.parquet"
    arrow(file, trade_table, use_dictionary=False, column_encoding=deltas, data_page_version=version)
    reads(f"values written as differences and as runs are read, in pages of format version {version[0]}", file, ROWS, trade_said)
arrow("split.parquet", trade_table, use_dictionary=False,
      column_encoding={**deltas, "Quantity": "BYTE_STREAM_SPLIT", "Notional": "BYTE_STREAM_SPLIT", "TradeDate": "BYTE_STREAM_SPLIT"})
reads("numbers written a byte of each at a time are read", "split.parquet", ROWS, trade_said)

wide = [random.randint(-2 ** 63, 2 ** 63 - 1) for _ in range(300)]
steps = [random.choice([0, 1, 2 ** 31, 2 ** 40 + 7, -5]) for _ in range(300)]
half = [random.randint(-2 ** 31, 2 ** 31 - 1) for _ in range(300)]
arrow("wide-deltas.parquet", pa.table({"wide": pa.array(wide, pa.int64()), "steps": pa.array(steps, pa.int64()), "half": pa.array(half, pa.int32())}),
      use_dictionary=False, column_encoding={"wide": "DELTA_BINARY_PACKED", "steps": "DELTA_BINARY_PACKED", "half": "DELTA_BINARY_PACKED"})
reads("differences of every width up to 64 bits are read, wrapping as integers do", "wide-deltas.parquet", 300, [("wide", "integer", wide), ("steps", "integer", steps), ("half", "integer", half)])

many = [f"desk {(i * 7919) % 700}" for i in range(1400)]
arrow("many-entries.parquet", pa.table({"desk": many}))
reads("a dictionary of more entries than a byte tells apart is read, its order that of the rows", "many-entries.parquet", 1400, [("desk", "text", many)])
arrow("falls-back.parquet", pa.table({"desk": many}), dictionary_pagesize_limit=1000, data_page_size=2000, write_batch_size=100)
reads("a column that begins with a dictionary and goes on without one is read", "falls-back.parquet", 1400, [("desk", "text", many)])

arrow("no-rows.parquet", trade_table.slice(0, 0))
reads("a file of columns and no rows is a Snapshot of no rows", "no-rows.parquet", 0, [(name, kind, []) for name, kind in trade_kinds.items()])
arrow("all-blank.parquet", pa.table({"a": pa.array([None] * 9, pa.int32()), "b": pa.array([None] * 9, pa.string())}))
reads("columns of nothing but Blanks are read", "all-blank.parquet", 9, [("a", "integer", [None] * 9), ("b", "text", [None] * 9)])
required = pa.schema([pa.field("n", pa.int64(), nullable=False), pa.field("t", pa.string(), nullable=False)])
arrow("required.parquet", pa.table({"n": [1, 2, 3], "t": ["a", "b", "a"]}, schema=required))
reads("columns that may hold no Blank, whose pages say nothing of any, are read", "required.parquet", 3, [("n", "integer", [1, 2, 3]), ("t", "text", ["a", "b", "a"])])

# ---- Other writers --------------------------------------------------------------------------------

pl.from_arrow(trade_table).write_parquet(FILES / "polars.parquet")
reads("a file Polars writes, by default with ZSTD, is read", "polars.parquet", ROWS, trade_said)
con = duckdb.connect()
for version in ("V1", "V2"):
    con.execute(f"COPY trade_table TO '{FILES}/duckdb-{version.lower()}.parquet' (FORMAT parquet, PARQUET_VERSION {version})")
    reads(f"a file DuckDB writes, of version {version}, is read", f"duckdb-{version.lower()}.parquet", ROWS, trade_said)
frame = pd.DataFrame({"desk": ["Rates", None, "FX"], "n": [3, 1, 2], "x": [0.5, 1.5, 2.5], "at": pd.to_datetime(["2026-03-09 14:05:06.5", "2026-03-10", "1999-12-31 23:59:59"], format="ISO8601")})
fastparquet.write(str(FILES / "fastparquet.parquet"), frame)
reads("a file fastparquet writes is read", "fastparquet.parquet", 3, [
    ("desk", "text", ["Rates", None, "FX"]), ("n", "integer", [3, 1, 2]), ("x", "double", [0.5, 1.5, 2.5]),
    ("at", "date", ["2026-03-09T14:05:06.5", "2026-03-10", "1999-12-31T23:59:59"])])

# ---- Which columns, and the Record Key -------------------------------------------------------------

pick = {name: each for name, each in zip(trade_kinds, trade_said)}
reads("the columns named are read, in the order they are named in", "trades-snappy-v1.parquet", ROWS, [pick["Quantity"], pick["Desk"]], columns=["Quantity", "Desk"])
reads("the Record Key named is the Snapshot's", "trades-snappy-v1.parquet", ROWS, [pick["Id"], pick["Active"]], key="Id", columns=["Id", "Active"], recordKey="Id")
arrow("nested.parquet", pa.table({"id": [1, 2], "legs": [[1.0], [2.0, 3.0]], "desk": [{"name": "FX"}, {"name": "Rates"}], "tags": pa.array([[("a", 1)], []], pa.map_(pa.string(), pa.int32()))}))
reads("a column beside nested ones is read when it is named", "nested.parquet", 2, [("id", "integer", [1, 2])], columns=["id"])
unread = "is not one a Snapshot reads; name the columns to read to leave it out."
refuses("a list is refused by its type", "nested.parquet", f"the Parquet type LIST {unread}", column="legs")
refuses("a struct is refused by its type", "nested.parquet", f"the Parquet type STRUCT {unread}", column="desk", columns=["desk"])
refuses("a map is refused by its type", "nested.parquet", f"the Parquet type MAP {unread}", column="tags", columns=["tags"])
arrow("unread.parquet", pa.table({"bytes": pa.array([b"a"], pa.binary()), "fixed": pa.array([b"abcd"], pa.binary(4)), "half": pa.array([1.5], pa.float16()), "nothing": pa.array([None], pa.null())}))
refuses("bytes that no annotation says are text are refused, and not guessed at", "unread.parquet", f"the Parquet type BYTE_ARRAY {unread}", column="bytes")
refuses("bytes of one width are refused by their type", "unread.parquet", f"the Parquet type FIXED_LEN_BYTE_ARRAY(4) {unread}", column="fixed", columns=["fixed"])
refuses("a half-width float is refused by its type", "unread.parquet", f"the Parquet type FLOAT16 {unread}", column="half", columns=["half"])
refuses("a column of no type is refused by it", "unread.parquet", f"the Parquet type UNKNOWN {unread}", column="nothing", columns=["nothing"])
refuses("a column the file has not is refused, saying which it has", "trades-snappy-v1.parquet",
        "The Parquet file has no column 'Book'; it has 'Id', 'Desk', 'Quantity', 'Notional', 'TradeDate', 'Active'.", columns=["Id", "Book"])
arrow("wide.parquet", pa.table({f"c{i}": [i] for i in range(23)}))
refuses("the columns of a wide file are listed up to twenty", "wide.parquet",
        "The Parquet file has no column 'x'; it has " + ", ".join(f"'c{i}'" for i in range(20)) + " and 3 more.", recordKey="x")
refuses("a Record Key of another kind is refused", "trades-snappy-v1.parquet", "a Record Key is a Text or an Integer column; this one is Decimal.", column="Notional", recordKey="Notional")
refuses("a Record Key that is Blank is refused", "all-blank.parquet", "the Record Key is Blank.", row=1, column="a", recordKey="a")
refuses("a Record Key two rows carry is refused", "required.parquet", "the Record Key 'a' is already carried by row 1.", row=3, column="t", recordKey="t")
argument("columns to read that name none are refused before a byte is read", "required.parquet", columns=[])
argument("a column named twice is refused before a byte is read", "required.parquet", columns=["n", "t", "n"])
argument("a Record Key that is not among the columns to read is refused before a byte is read", "required.parquet", columns=["n"], recordKey="t")

# ---- Values a kind does not hold --------------------------------------------------------------------

arrow("too-large.parquet", pa.table({
    "unsigned": pa.array([1, None, 2 ** 64 - 1], pa.uint64()),
    "decimal": pa.array([D(1), None, D(79228162514264337593543950336)], pa.decimal128(38, 0)),
    "places": pa.array([D("0.5"), None, D("0.00000000000000000000000000001")], pa.decimal128(38, 30)),
    "wide": pa.array([D("0.5"), None, D(-10 ** 60)], pa.decimal256(76, 2)),
    "year": pa.array([0, None, 253402300800000000], pa.timestamp("us")),
    "milli": pa.array([0, None, -62135596800001], pa.timestamp("ms")),
    "fine": pa.array([100, None, 1_700_000_000_123_456_789], pa.timestamp("ns")),
    "before": pa.array([100, None, -1], pa.timestamp("ns")),
    "clock": pa.array([100, None, 86_399_999_999_999], pa.time64("ns")),
    "day": pa.array([0, None, 2932897], pa.int32()).cast(pa.date32()),
}))
outside = "lies outside the range of a date, 0001-01-01 to 9999-12-31."
for name, message in {
    "unsigned": "the UINT_64 value 18446744073709551615 lies beyond the range of a 64-bit integer.",
    "decimal": "the DECIMAL(38, 0) value 79228162514264337593543950336 lies beyond the range of a decimal.",
    "places": "the DECIMAL(38, 30) value 0.000000000000000000000000000010 has more decimal places than the 28 a decimal holds.",
    "wide": f"the DECIMAL(76, 2) value -1{'0' * 60}.00 lies beyond the range of a decimal.",
    "year": f"the TIMESTAMP(MICROS) value 253402300800000000 (microseconds since 1970-01-01) {outside}",
    "milli": f"the TIMESTAMP(MILLIS) value -62135596800001 (milliseconds since 1970-01-01) {outside}",
    "fine": "the TIMESTAMP(NANOS) value 1700000000123456789 is finer than the 100 nanoseconds a date holds.",
    "before": "the TIMESTAMP(NANOS) value -1 is finer than the 100 nanoseconds a date holds.",
    "clock": "the TIME(NANOS) value 86399999999999 is finer than the 100 nanoseconds a date holds.",
    "day": f"the DATE value 2932897 (days since 1970-01-01) {outside}",
}.items():
    refuses(f"a value its kind cannot hold is refused by its row, as '{name}' here", "too-large.parquet", message, row=3, column=name, columns=[name])

# ---- Files put together here -----------------------------------------------------------------------


def varint(n):
    out = bytearray()
    while n >= 0x80:
        out.append(n & 0x7F | 0x80)
        n >>= 7
    return bytes([*out, n])


def zigzag(n):
    return varint((n << 1) ^ (n >> 127))


class S:
    """A Thrift struct: (field, type, value), in the compact protocol."""

    def __init__(self, *fields):
        self.fields = [field for field in fields if field is not None]

    def bytes(self):
        out, last = b"", 0
        for id, type, value in self.fields:
            kind = {"i32": 5, "i64": 6, "binary": 8, "list": 9, "struct": 12, "i8": 3}[type] if type != "bool" else (1 if value else 2)
            out += bytes([(id - last) << 4 | kind]) if 0 < id - last < 16 else bytes([kind]) + zigzag(id)
            last = id
            if type in ("i32", "i64"):
                out += zigzag(value)
            elif type == "i8":
                out += struct.pack("b", value)
            elif type == "binary":
                out += varint(len(value)) + value
            elif type == "struct":
                out += value.bytes()
            elif type == "list":
                out += bytes([len(value) << 4 | 12]) if len(value) < 15 else b"\xfc" + varint(len(value))
                out += b"".join(each.bytes() for each in value)
        return out + b"\0"


INT32, INT64, BOOLEAN, BYTE_ARRAY = 1, 2, 0, 6
UTF8 = (6, "i32", 0)


def element(name, type, optional=False, *more):
    return S((1, "i32", type), (3, "i32", 1 if optional else 0), (4, "binary", name.encode()), *sorted(more))


def data_page(count, encoding, body, size=None, crc=None, levels=3):
    return S((1, "i32", 0), (2, "i32", len(body) if size is None else size), (3, "i32", len(body)), None if crc is None else (4, "i32", crc),
             (5, "struct", S((1, "i32", count), (2, "i32", encoding), (3, "i32", levels), (4, "i32", 3)))).bytes() + body


def data_page_2(count, blanks, encoding, levels, body, packed=None):
    return S((1, "i32", 3), (2, "i32", len(levels) + len(body)), (3, "i32", len(levels) + len(body)),
             (8, "struct", S((1, "i32", count), (2, "i32", blanks), (3, "i32", count), (4, "i32", encoding), (5, "i32", len(levels)), (6, "i32", 0),
                             None if packed is None else (7, "bool", packed)))).bytes() + levels + body


def dictionary_page(count, body, encoding=0):
    return S((1, "i32", 2), (2, "i32", len(body)), (3, "i32", len(body)), (7, "struct", S((1, "i32", count), (2, "i32", encoding)))).bytes() + body


def file_of(rows, *columns, end=b"PAR1", begin=b"PAR1", total=None, more=()):
    """`columns`: (schema element, codec, pages)."""
    out = begin
    chunks = []
    for schema, codec, pages in columns:
        at = len(out)
        out += pages
        chunks.append(S((2, "i64", at), (3, "struct", S((1, "i32", 0), (4, "i32", codec), (5, "i64", rows), (6, "i64", len(pages)), (7, "i64", len(pages)), (9, "i64", at)))))
    root = S((4, "binary", b"schema"), (5, "i32", len(columns)))
    footer = S((1, "i32", 1), (2, "list", [root, *(schema for schema, _, _ in columns), *more]), (3, "i64", rows if total is None else total),
               (4, "list", [S((1, "list", chunks), (2, "i64", len(out)), (3, "i64", rows))])).bytes()
    return out + footer + struct.pack("<I", len(footer)) + end


def hand(name, content):
    (FILES / name).write_bytes(content)
    return name


def texts(*values):
    return b"".join(struct.pack("<I", len(value)) + value for value in values)


longs = struct.pack("<3q", 5, 6, 7)
n = element("n", INT64)
t = element("t", BYTE_ARRAY, False, UTF8)

# A dictionary of five: 'b' twice, one no row has that is not UTF-8, and codes that say them out of order.
entries = dictionary_page(5, texts(b"b", b"a", b"b", b"\xff", b"c"))
packed = 0
for i, code in enumerate([4, 2, 0, 1, 2, 4, 0, 0]):
    packed |= code << (3 * i)
codes = bytes([3, 1 << 1 | 1]) + packed.to_bytes(3, "little")
reads("a dictionary's order, an entry it holds twice and one no row has are nothing to the Snapshot",
      hand("dictionary-rules.parquet", file_of(6, (t, 0, entries + data_page(6, 8, codes)))), 6, [("t", "text", ["c", "b", "b", "a", "b", "c"])])
refuses("an entry that is not UTF-8 is refused by the first row that has it",
        hand("dictionary-not-text.parquet", file_of(3, (t, 0, entries + data_page(3, 2, bytes([3, 2 << 1, 0, 1 << 1, 3]))))), "the text is not valid UTF-8.", row=3, column="t")
refuses("a code outside the dictionary is refused by its row",
        hand("code-outside.parquet", file_of(3, (t, 0, entries + data_page(3, 8, bytes([3, 2 << 1, 0, 1 << 1, 5]))))),
        "the Parquet file is malformed: the dictionary index 5 lies outside the dictionary's 5 entries.", row=3, column="t")
broken = "the Parquet file is malformed: a page of this column"
refuses("codes with no dictionary are refused", hand("no-dictionary.parquet", file_of(3, (t, 0, data_page(3, 8, bytes([1, 3 << 1, 0]))))),
        f"{broken} cannot be read, because it is written by a dictionary that is not there.", column="t")
refuses("a second dictionary is refused", hand("two-dictionaries.parquet", file_of(3, (t, 0, entries + entries + data_page(3, 8, bytes([1, 3 << 1, 0]))))),
        f"{broken} cannot be read, because it is a second dictionary.", column="t")
index = S((1, "i32", 1), (2, "i32", 4), (3, "i32", 4), (6, "struct", S())).bytes() + b"abcd"
reads("an index page among the others is passed over", hand("index-page.parquet", file_of(3, (n, 0, index + data_page(3, 0, longs)))), 3, [("n", "integer", [5, 6, 7])])
optional = element("n", INT64, True)
reads("a page whose levels stand before its values, and says it is not packed, is read as it is",
      hand("not-packed.parquet", file_of(4, (optional, 1, data_page_2(4, 1, 0, bytes([1 << 1 | 1, 0b1011]), longs, False)))), 4, [("n", "integer", [5, 6, None, 7])])
reads("the converted types of an older file say what the newer ones do", hand("converted.parquet", file_of(
    2, (element("ms", INT64, False, (6, "i32", 9)), 0, data_page(2, 0, struct.pack("<2q", 0, 1500))),
    (element("u8", INT32, False, (6, "i32", 11)), 0, data_page(2, 0, struct.pack("<2i", 1, 255))),
    (element("money", INT32, False, (6, "i32", 5), (7, "i32", 2), (8, "i32", 9)), 0, data_page(2, 0, struct.pack("<2i", 150, -1))),
    (element("bytes", BYTE_ARRAY, False, (6, "i32", 5), (7, "i32", 1), (8, "i32", 30)), 0, data_page(2, 0, texts(b"\x00\x0f", b"\xff" * 20))),
    (element("side", BYTE_ARRAY, False, (6, "i32", 4)), 0, data_page(2, 0, texts(b"Buy", b"Sell"))))), 2, [
        ("ms", "date", ["1970-01-01", "1970-01-01T00:00:01.5"]), ("u8", "integer", [1, 255]), ("money", "decimal", [D("1.5"), D("-0.01")]),
        ("bytes", "decimal", [D("1.5"), D("-0.1")]), ("side", "text", ["Buy", "Sell"])])

refuses("bytes that are not Parquet are refused as that", hand("not.parquet", b"Region,Pnl\nEMEA,1\n"), "The bytes are not a Parquet file: they do not begin with PAR1.")
refuses("a file of no bytes is refused as that", hand("empty.parquet", b""), "The bytes are not a Parquet file: they do not begin with PAR1.")
whole = (FILES / "trades-snappy-v1.parquet").read_bytes()
refuses("a file cut short is refused, saying so", hand("cut.parquet", whole[:-100]), "The Parquet file is cut short: it does not end with PAR1.")
refuses("a file with an encrypted footer is refused, saying so", hand("encrypted.parquet", file_of(3, (n, 0, data_page(3, 0, longs)), begin=b"PARE", end=b"PARE")),
        "The Parquet file is encrypted, and an encrypted file is not read.")
refuses("a footer said to be longer than the file is refused", hand("long-footer.parquet", b"PAR1" + b"\0" * 8 + struct.pack("<I", 1000) + b"PAR1"),
        "The Parquet file is malformed: its footer is longer than the file.")
refuses("a footer cut short is refused", hand("half-footer.parquet", b"PAR1" + b"\x15\x02\x19\x2c" + struct.pack("<I", 4) + b"PAR1"),
        "The Parquet file is malformed: its footer cannot be read, because it ends early.")
refuses("row groups that do not hold the rows the file says are refused", hand("other-rows.parquet", file_of(3, (n, 0, data_page(3, 0, longs)), total=4)),
        "The Parquet file is malformed: its footer cannot be read, because its row groups do not hold the rows it says.")
refuses("two columns of one name are refused", hand("one-name.parquet", file_of(3, (n, 0, data_page(3, 0, longs)), (n, 0, data_page(3, 0, longs)))),
        "the Parquet file has two columns of this name, and a column's name is unique within a Snapshot.", column="n")
refuses("a column of no name is refused", hand("no-name.parquet", file_of(3, (n, 0, data_page(3, 0, longs)), (element("", INT64), 0, data_page(3, 0, longs)))),
        "The Parquet file's column 2 has no name; every column of a Snapshot is named.")
refuses("rows with no column are refused", hand("no-column.parquet", file_of(3)), "The Parquet file holds 3 rows and no column, and a Snapshot holds rows only in its columns.")

checked = data_page(3, 0, longs, crc=struct.unpack("<i", struct.pack("<I", zlib.crc32(longs) ^ 1))[0])
refuses("a page that does not match its checksum is refused", hand("checksum.parquet", file_of(3, (n, 0, checked))), f"{broken} does not match its checksum.", column="n")
refuses("a page of fewer values than it says is refused", hand("short-page.parquet", file_of(3, (n, 0, data_page(3, 0, longs[:20])))),
        f"{broken} cannot be read, because it ends early.", column="n")
refuses("pages of fewer rows than their row group are refused", hand("fewer-rows.parquet", file_of(3, (n, 0, data_page(2, 0, longs[:16])))),
        f"{broken} cannot be read, because it ends early.", column="n")
refuses("a page of more rows than its row group is refused", hand("more-rows.parquet", file_of(2, (n, 0, data_page(3, 0, longs)))),
        f"{broken} cannot be read, because it holds more rows than its row group.", column="n")
refuses("a page not as long as it says is refused", hand("other-length.parquet", file_of(3, (n, 0, data_page(3, 0, longs, size=1025)))),
        f"{broken} does not hold the 1,025 bytes it is said to.", column="n")
refuses("a page of a kind there is not is refused", hand("other-page.parquet", file_of(3, (n, 0, S((1, "i32", 9), (2, "i32", 0), (3, "i32", 0)).bytes()))),
        f"{broken} is of the kind 9, which the format does not have.", column="n")
refuses("a page that cannot be unpacked is refused by its codec", hand("not-snappy.parquet", file_of(3, (n, 1, data_page(3, 0, bytes([24, 0xFE]), size=24)))),
        f"{broken}, compressed with SNAPPY, cannot be unpacked: it ends early.", column="n")
squeezed = zlib.compressobj(wbits=31)
squeezed = squeezed.compress(longs) + squeezed.flush()
two = zlib.compressobj(wbits=31)
two = two.compress(longs[:12]) + two.flush()
refuses("a page of several GZIP members is refused", hand("two-members.parquet", file_of(3, (n, 2, data_page(3, 0, two + two, size=24)))),
        f"{broken}, compressed with GZIP, cannot be unpacked: it does not hold the 24 bytes it is said to.", column="n")
damaged = bytearray(squeezed)
damaged[-6] ^= 1
refuses("a page whose GZIP does not match its checksum is refused", hand("damaged-gzip.parquet", file_of(3, (n, 2, data_page(3, 0, bytes(damaged), size=24)))),
        f"{broken}, compressed with GZIP, cannot be unpacked: it is cut short or damaged.", column="n")
for codec, name in {3: "LZO", 4: "BROTLI", 5: "LZ4", 9: "the codec 9"}.items():
    refuses(f"pages compressed with {name} are refused, saying what is read", hand(f"codec-{codec}.parquet", file_of(3, (n, codec, data_page(3, 0, longs)))),
            f"its pages are compressed with {name}, which this reader does not unpack; write the file with SNAPPY, ZSTD, GZIP or LZ4_RAW, or uncompressed.", column="n")
for encoding, name in {4: "BIT_PACKED", 6: "DELTA_LENGTH_BYTE_ARRAY", 10: "ALP", 12: "the encoding 12"}.items():
    refuses(f"values written as {name} are refused by it", hand(f"encoding-{encoding}.parquet", file_of(3, (n, 0, data_page(3, encoding, longs)))),
            f"its values are written as {name}, which this reader does not read for the type INT64.", column="n")
refuses("levels written as BIT_PACKED are refused by it", hand("levels-packed.parquet", file_of(3, (optional, 0, data_page(3, 0, longs, levels=4)))),
        "its values are written as BIT_PACKED, which this reader does not read for the type INT64.", column="n")
far = S((2, "i64", 4), (3, "struct", S((1, "i32", 0), (4, "i32", 0), (5, "i64", 3), (6, "i64", 40), (7, "i64", 1 << 40), (9, "i64", 4))))
far_footer = S((1, "i32", 1), (2, "list", [S((4, "binary", b"schema"), (5, "i32", 1)), n]), (3, "i64", 3), (4, "list", [S((1, "list", [far]), (2, "i64", 1), (3, "i64", 3))])).bytes()
refuses("pages said to lie outside the file are refused", hand("outside.parquet", b"PAR1" + far_footer + struct.pack("<I", len(far_footer)) + b"PAR1"),
        "the Parquet file is malformed: the pages of this column lie outside the file.", column="n")

# ---- What a small file may take --------------------------------------------------------------------

run = bytes([0]) + varint(1 << 30 << 1)
refuses("a small file of a billion rows is refused before it is given any memory",
        hand("billion-rows.parquet", file_of(1 << 30, (n, 0, dictionary_page(1, longs[:8]) + data_page(1 << 30, 8, run)))),
        "The Parquet file holds 1,073,741,824 rows in the 1 columns read, which take more than the 2,147,483,648 bytes the read allows.")
refuses("more rows than a Snapshot holds are refused", hand("too-many-rows.parquet", file_of(1 << 31, (n, 0, dictionary_page(1, longs[:8]) + data_page(1 << 31, 8, run)))),
        "The Parquet file holds 2,147,483,648 rows, more than the 2,147,483,647 a Snapshot holds.")
arrow("large-text.parquet", pa.table({"note": ["desk " * 4000]}), compression="zstd")
refuses("a file that unpacks to more than the read allows is refused", "large-text.parquet", "The Parquet file unpacks to more than the 10,000 bytes the read allows.", maxUnpackedBytes=10000)
fronted = "".join(chr(97 + i % 26) for i in range(2000))
arrow("large-fronts.parquet", pa.table({"note": [fronted[:i] for i in range(1, 2000, 2)]}), use_dictionary=False, column_encoding={"note": "DELTA_BYTE_ARRAY"}, compression="none", write_statistics=False)
refuses("texts written by what each shares with the one before are held to the same bytes", "large-fronts.parquet",
        "The Parquet file unpacks to more than the 100,000 bytes the read allows.", maxUnpackedBytes=100000)

used = {case["file"].removeprefix("files/") for case in cases}
for file in FILES.iterdir():
    if file.name not in used:
        file.unlink()
about = ("A Parquet file read into a Snapshot (ADR-1008): what pyarrow, Polars, DuckDB and fastparquet write, and files put together by hand, "
         "each with the values it was made from, or how it is refused.")
lines = ",\n".join("    " + json.dumps(case, ensure_ascii=False) for case in cases)
(HERE / "parquet-read.json").write_text(f'{{\n  "about": {json.dumps(about)},\n  "kind": "parquetRead",\n  "cases": [\n{lines}\n  ]\n}}\n', encoding="utf-8")
print(f"{len(cases)} cases, {len(used)} files, {sum(f.stat().st_size for f in FILES.iterdir()):,} bytes")
