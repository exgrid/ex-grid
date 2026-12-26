"""Writes the data files the Docs Site's File formats page opens: the same 24 trades, as the tools of a data team write them.

The files are kept in the repository, so nothing needs Python. This script is only for making them again:

    python -m venv .venv && .venv/bin/pip install pandas==3.1.2 polars==1.44.2 pyarrow==25.0.1
    .venv/bin/python samples/data/make_files.py
"""

import datetime
import json
import pathlib

import pandas as pd
import polars as pl

# The Docs Site serves them at /files.
FILES = pathlib.Path(__file__).parents[2] / "dotnet/samples/ExGrid.Docs/wwwroot/files"

desks = ["Rates", "FX", "Credit", "Equities"]
instruments = ["USD 10Y swap", "EUR/USD", "iTraxx Main", "Nikkei 225 future", "JPY 5Y swap", "GBP/USD"]
trades = {
    "Trade": [4100 + i for i in range(24)],
    "Desk": [desks[i % 4] for i in range(24)],
    "Instrument": [instruments[i % 6] for i in range(24)],
    "Traded": [datetime.date(2026, 12, 1) + datetime.timedelta(days=i % 18) for i in range(24)],
    "Notional": [(i % 7 + 1) * 1_250_000.0 for i in range(24)],
    # A price not agreed yet is a missing value, which every one of these formats writes in a way of its own.
    "Price": [None if i % 8 == 5 else round(99.25 + i * 0.375, 3) for i in range(24)],
    "Confirmed": [i % 3 != 0 for i in range(24)],
}

frame = pd.DataFrame(trades)
frame["Traded"] = pd.to_datetime(frame["Traded"])
frame.to_feather(FILES / "trades.feather")
pl.DataFrame(trades).write_ipc(FILES / "trades.arrow", compression="zstd")
frame.to_parquet(FILES / "trades.parquet")

# pandas packs with gzip because of the name; the time is fixed here so that the file is the same whenever it is made.
frame.to_csv(FILES / "trades.csv.gz", index=False, compression={"method": "gzip", "mtime": 0})

# What Excel saves as Unicode Text: UTF-16 with its byte-order mark, tabs, CR LF, and a cell that holds a separator quoted.
# The report's title stands above the table, with an empty row under it, and empty rows end the sheet.
table = frame.assign(Traded=frame["Traded"].dt.strftime("%Y-%m-%d"), Confirmed=frame["Confirmed"].map({True: "TRUE", False: "FALSE"}))
text = "Trades of December 2026\nMade by the reporting desk, 26 December\n\n" + table.to_csv(sep="\t", index=False) + "\n\n"
(FILES / "trades-report.txt").write_bytes(b"\xff\xfe" + text.replace("\n", "\r\n").encode("utf-16-le"))

# An object on each line, and a list for each column. json writes a date by its str.
pl.DataFrame(trades).write_ndjson(FILES / "trades.ndjson")
(FILES / "trades.json").write_text(json.dumps(trades, default=str) + "\n", encoding="utf-8")
