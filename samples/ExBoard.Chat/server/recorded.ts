// What the replay plays: a conversation that starts vague and is narrowed turn by turn, and every call the model made in
// it, recorded as written. Claude Haiku played the model on 2026-12-23, given only this sample's system prompt and the
// tools' definitions, and called the tools for real: each input below is the one it sent, byte for byte, and each reply
// the one it wrote. Its reply to the third turn was written in a second session given that turn's call and answer,
// because the first ended without one. The tools' answers are not recorded: the server answers each call afresh, so the
// replay shows what a model wrote, not what this sample would like it to have written.

/** One turn: what the user asked, the calls the model made in order, and the reply it wrote. */
export interface RecordedTurn {
    readonly request: string;
    readonly calls: readonly { readonly name: string; readonly input: string }[];
    readonly reply: string;
}

/** The turns, in the order they were asked. */
export const recordedTurns: readonly RecordedTurn[] = [
    {
        request: "How did the second half of the year go?",
        calls: [
            { name: "describe_data", input: String.raw`{"data": "h-trades"}
` },
            { name: "describe_data", input: String.raw`{"data": "h-monthly"}
` },
            { name: "draw_board", input: String.raw`{
  "board": {
    "version": 1,
    "title": "Second half of 2026: monthly P&L against budget",
    "inputs": {
      "monthly": {
        "columns": [
          {"name": "month", "type": "date"},
          {"name": "pnl", "type": "decimal"},
          {"name": "budget", "type": "decimal"}
        ]
      }
    },
    "views": [
      {
        "id": "grid1",
        "title": "Monthly P&L and budget",
        "grid": {
          "data": "monthly",
          "columns": [
            {"column": "month", "header": "Month", "format": "mmm yyyy"},
            {"column": "pnl", "header": "P&L", "format": "#,##0.00", "tone": "sign"},
            {"column": "budget", "header": "Budget", "format": "#,##0.00"}
          ]
        }
      },
      {
        "id": "chart1",
        "title": "P&L against budget by month",
        "chart": {
          "version": 1,
          "title": "P&L against budget by month",
          "axis": {"values": "dates"},
          "series": [
            {"id": "pnl", "name": "P&L", "kind": "level", "data": "monthly", "x": "month", "y": "pnl", "fromZero": true},
            {"id": "budget", "name": "Budget", "kind": "level", "data": "monthly", "x": "month", "y": "budget", "fromZero": true}
          ]
        }
      }
    ],
    "layout": [
      {"views": ["grid1", "chart1"], "widths": [1, 1]}
    ]
  },
  "data": {
    "monthly": "h-monthly"
  }
}
` },
        ],
        reply: "The Board shows the second half of 2026 month by month: a grid of P&L and budget beside a chart, with P&L running from about 680 to 1,222 against a flat budget of 1,000 and peaking in November. I did not read the individual monthly figures, so I cannot say which months fell short of budget beyond what the chart shows.",
    },
    {
        request: "Which desks drove that? Break it down by desk.",
        calls: [
            { name: "draw_board", input: String.raw`{
  "board": {
    "version": 1,
    "title": "Second half of 2026: P&L by desk and month",
    "inputs": {
      "trades": {
        "columns": [
          {"name": "desk", "type": "text"},
          {"name": "month", "type": "date"},
          {"name": "trader", "type": "text"},
          {"name": "pnl", "type": "decimal"}
        ]
      }
    },
    "views": [
      {
        "id": "pivot1",
        "title": "P&L by desk and month",
        "pivot": {
          "data": "trades",
          "layout": {
            "version": 1,
            "form": "tabular",
            "grandTotalRow": true,
            "grandTotalColumn": true,
            "rows": [{"field": "desk"}],
            "columns": [{"field": "month"}],
            "values": [{"field": "pnl", "aggregation": "sum", "caption": "P&L", "numberFormat": "#,##0.00"}]
          }
        }
      }
    ],
    "layout": [
      {"views": ["pivot1"], "widths": [1]}
    ]
  },
  "data": {
    "trades": "h-trades"
  }
}
` },
        ],
        reply: "The Board is a pivot of the 120 trades by desk (rows) and month (columns), summing P&L, with totals for each desk and month. I did not read the individual desk figures from the Board, so I cannot yet say which desk drove the half-year result.",
    },
    {
        request: "Put the monthly chart back above it, and keep only the three best desks.",
        calls: [
            { name: "draw_board", input: String.raw`{
  "board": {
    "version": 1,
    "title": "Second half of 2026: monthly P&L, and P&L by the three best desks",
    "inputs": {
      "trades": {
        "columns": [
          {"name": "desk", "type": "text"},
          {"name": "month", "type": "date"},
          {"name": "trader", "type": "text"},
          {"name": "pnl", "type": "decimal"}
        ]
      },
      "monthly": {
        "columns": [
          {"name": "month", "type": "date"},
          {"name": "pnl", "type": "decimal"},
          {"name": "budget", "type": "decimal"}
        ]
      }
    },
    "views": [
      {
        "id": "chart1",
        "title": "P&L against budget by month",
        "chart": {
          "version": 1,
          "title": "P&L against budget by month",
          "axis": {"values": "dates"},
          "series": [
            {"id": "pnl", "name": "P&L", "kind": "level", "data": "monthly", "x": "month", "y": "pnl", "fromZero": true},
            {"id": "budget", "name": "Budget", "kind": "level", "data": "monthly", "x": "month", "y": "budget", "fromZero": true}
          ]
        }
      },
      {
        "id": "pivot1",
        "title": "P&L by the three best desks and month",
        "pivot": {
          "data": "trades",
          "layout": {
            "version": 2,
            "form": "tabular",
            "grandTotalRow": true,
            "grandTotalColumn": true,
            "rows": [
              {
                "field": "desk",
                "sort": {"direction": "descending", "byValue": 0},
                "valueFilter": {"value": 0, "comparison": "top", "operand": 3, "basis": "items"}
              }
            ],
            "columns": [{"field": "month"}],
            "values": [{"field": "pnl", "aggregation": "sum", "caption": "P&L", "numberFormat": "#,##0.00"}]
          }
        }
      }
    ],
    "layout": [
      {"views": ["chart1"], "widths": [1]},
      {"views": ["pivot1"], "widths": [1]}
    ]
  },
  "data": {
    "trades": "h-trades",
    "monthly": "h-monthly"
  }
}
` },
        ],
        reply: "The Board now shows the monthly P&L against budget chart on top, and below it a pivot of P&L by month for the three desks with the highest P&L. The Board was accepted, but its answer does not say which three desks the pivot kept, so I cannot name them from here.",
    },
    {
        request: "Under that, show the trades with losses in red, and let me click a desk to see only its trades.",
        calls: [
            { name: "draw_board", input: String.raw`{
  "board": {
    "version": 1,
    "title": "Second half of 2026: monthly P&L, P&L by the three best desks, and their trades",
    "inputs": {
      "trades": {
        "columns": [
          {"name": "desk", "type": "text"},
          {"name": "month", "type": "date"},
          {"name": "trader", "type": "text"},
          {"name": "pnl", "type": "decimal"}
        ]
      },
      "monthly": {
        "columns": [
          {"name": "month", "type": "date"},
          {"name": "pnl", "type": "decimal"},
          {"name": "budget", "type": "decimal"}
        ]
      }
    },
    "views": [
      {
        "id": "chart1",
        "title": "P&L against budget by month",
        "chart": {
          "version": 1,
          "title": "P&L against budget by month",
          "axis": {"values": "dates"},
          "series": [
            {"id": "pnl", "name": "P&L", "kind": "level", "data": "monthly", "x": "month", "y": "pnl", "fromZero": true},
            {"id": "budget", "name": "Budget", "kind": "level", "data": "monthly", "x": "month", "y": "budget", "fromZero": true}
          ]
        }
      },
      {
        "id": "pivot1",
        "title": "P&L by the three best desks and month",
        "pivot": {
          "data": "trades",
          "layout": {
            "version": 2,
            "form": "tabular",
            "grandTotalRow": true,
            "grandTotalColumn": true,
            "rows": [
              {
                "field": "desk",
                "sort": {"direction": "descending", "byValue": 0},
                "valueFilter": {"value": 0, "comparison": "top", "operand": 3, "basis": "items"}
              }
            ],
            "columns": [{"field": "month"}],
            "values": [{"field": "pnl", "aggregation": "sum", "caption": "P&L", "numberFormat": "#,##0.00"}]
          }
        }
      },
      {
        "id": "grid2",
        "title": "Trades",
        "grid": {
          "data": "trades",
          "columns": [
            {"column": "desk", "header": "Desk"},
            {"column": "month", "header": "Month", "format": "mmm yyyy"},
            {"column": "trader", "header": "Trader"},
            {"column": "pnl", "header": "P&L", "format": "#,##0.00", "tone": "negative"}
          ]
        }
      }
    ],
    "layout": [
      {"views": ["chart1"], "widths": [1]},
      {"views": ["pivot1"], "widths": [1]},
      {"views": ["grid2"], "widths": [1]}
    ],
    "links": [
      {"from": "pivot1", "to": ["grid2"], "on": ["desk"]}
    ]
  },
  "data": {
    "trades": "h-trades",
    "monthly": "h-monthly"
  }
}
` },
        ],
        reply: "The Board now has the monthly P&L chart on top, the pivot of the three best desks by month in the middle, and a grid of the trades underneath, with losses toned below zero. Selecting a desk in the pivot narrows the trades grid to that desk. I could not confirm which three desks the pivot keeps, and the trades grid lists all 120 trades rather than only those of the three desks.",
    },
];
