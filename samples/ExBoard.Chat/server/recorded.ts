// What the replay plays: a conversation that starts vague and is narrowed turn by turn, and every call the model made in
// it, recorded as written. Claude Haiku played the model on 2026-12-24, given only this sample's system prompt and the
// tools' definitions, and called the tools for real: each input below is the one it sent, byte for byte, and each reply
// the one it wrote, with the figures draw_board's answers gave it (ADR-0761). Each turn was played in a session of its own
// that was given the turns before it. The tools' answers are not recorded: the server answers each call afresh, so the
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
            { name: "describe_data", input: String.raw`{"data":"h-trades"}
` },
            { name: "describe_data", input: String.raw`{"data":"h-monthly"}
` },
            { name: "draw_board", input: String.raw`{
  "board": {
    "version": 1,
    "title": "Second half of 2026 (July to December)",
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
        "id": "total",
        "title": "P&L, July to December",
        "figure": {
          "data": "monthly",
          "column": "pnl",
          "aggregation": "sum",
          "format": "#,##0.00",
          "tone": "sign",
          "compare": [
            {"label": "Budget", "column": "budget", "aggregation": "sum", "tone": "sign"}
          ]
        }
      },
      {
        "id": "months",
        "title": "P&L by month",
        "grid": {
          "data": "monthly",
          "columns": [
            {"column": "month", "header": "Month", "format": "mmm yyyy"},
            {"column": "pnl", "header": "P&L", "format": "#,##0.00", "tone": "sign"},
            {"column": "budget", "header": "Budget", "format": "#,##0.00"}
          ],
          "sorts": [{"column": "month", "direction": "Ascending"}]
        }
      }
    ],
    "layout": [
      {"views": ["total"]},
      {"views": ["months"]}
    ]
  },
  "data": {
    "trades": "h-trades",
    "monthly": "h-monthly"
  }
}
` },
        ],
        reply: "Second half of 2026 (July to December) came to a P&L of 5,692.07 against a budget of 6,000.00, so 307.93 (5.1%) short. I drew a figure for the total against budget and a grid of the six months (monthly P&L from 679.77 to 1,222.30); I did not draw the breakdown by desk or trader.",
    },
    {
        request: "Which desks drove that? Break it down by desk.",
        calls: [
            { name: "draw_board", input: String.raw`{
  "board": {
    "version": 1,
    "title": "P&L by desk, July to December 2026",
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
        "id": "desks",
        "title": "P&L by desk",
        "pivot": {
          "data": "trades",
          "layout": {
            "version": 1,
            "rows": [
              {"field": "desk", "sort": {"direction": "descending", "byValue": 0}}
            ],
            "values": [
              {"field": "pnl", "aggregation": "sum", "caption": "P&L", "numberFormat": "#,##0.00"}
            ]
          }
        }
      }
    ],
    "layout": [
      {"views": ["desks"]}
    ]
  },
  "data": {
    "trades": "h-trades"
  }
}
` },
        ],
        reply: "Equities (3,242.84), Rates (2,197.29) and Credit (1,194.93) drove the P&L of 5,692.07; Commodities added 101.44 and FX took away 1,044.43. I drew a pivot of P&L by desk, largest first, but did not break it down by trader or month.",
    },
    {
        request: "Put the total back above it with a line chart by month, and keep only the three best desks.",
        calls: [
            { name: "draw_board", input: String.raw`{
  "board": {
    "version": 1,
    "title": "Second half of 2026: total, monthly P&L and top three desks",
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
        "id": "total",
        "title": "P&L, July to December",
        "figure": {
          "data": "monthly",
          "column": "pnl",
          "aggregation": "sum",
          "format": "#,##0.00",
          "tone": "sign",
          "compare": [
            {"label": "Budget", "column": "budget", "aggregation": "sum", "tone": "sign"}
          ]
        }
      },
      {
        "id": "monthline",
        "title": "P&L by month",
        "chart": {
          "version": 1,
          "title": "P&L by month, July to December 2026",
          "axis": {"values": "dates", "title": "Month"},
          "series": [
            {
              "id": "pnl",
              "name": "P&L",
              "kind": "level",
              "data": "monthly",
              "x": "month",
              "y": "pnl",
              "fromZero": false
            }
          ]
        }
      },
      {
        "id": "desks",
        "title": "Top three desks by P&L",
        "pivot": {
          "data": "trades",
          "layout": {
            "version": 2,
            "rows": [
              {
                "field": "desk",
                "sort": {"direction": "descending", "byValue": 0},
                "valueFilter": {"value": 0, "comparison": "top", "operand": 3, "basis": "items"}
              }
            ],
            "values": [
              {"field": "pnl", "aggregation": "sum", "caption": "P&L", "numberFormat": "#,##0.00"}
            ]
          }
        }
      }
    ],
    "layout": [
      {"views": ["total"]},
      {"views": ["monthline"]},
      {"views": ["desks"]}
    ]
  },
  "data": {
    "trades": "h-trades",
    "monthly": "h-monthly"
  }
}
` },
        ],
        reply: "Total P&L is 5,692.07 against a budget of 6,000.00, so 307.93 (5.1%) short, and I drew it above a line chart of monthly P&L (peak 1,222.30 in November) and a pivot of the top three desks: Equities 3,242.84, Rates 2,197.29, Credit 1,194.93, totalling 6,635.06 for those three alone, while the total figure still covers all desks.",
    },
    {
        request: "Under that, show the trades with losses in red, and let me click a desk to see only its trades.",
        calls: [
            { name: "draw_board", input: String.raw`{
  "board": {
    "version": 1,
    "title": "Second half of 2026: total, monthly P&L, top three desks and trades",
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
        "id": "total",
        "title": "P&L, July to December",
        "figure": {
          "data": "monthly",
          "column": "pnl",
          "aggregation": "sum",
          "format": "#,##0.00",
          "tone": "sign",
          "compare": [
            {"label": "Budget", "column": "budget", "aggregation": "sum", "tone": "sign"}
          ]
        }
      },
      {
        "id": "monthline",
        "title": "P&L by month",
        "chart": {
          "version": 1,
          "title": "P&L by month, July to December 2026",
          "axis": {"values": "dates", "title": "Month"},
          "series": [
            {
              "id": "pnl",
              "name": "P&L",
              "kind": "level",
              "data": "monthly",
              "x": "month",
              "y": "pnl",
              "fromZero": false
            }
          ]
        }
      },
      {
        "id": "desks",
        "title": "Top three desks by P&L",
        "pivot": {
          "data": "trades",
          "layout": {
            "version": 2,
            "rows": [
              {
                "field": "desk",
                "sort": {"direction": "descending", "byValue": 0},
                "valueFilter": {"value": 0, "comparison": "top", "operand": 3, "basis": "items"}
              }
            ],
            "values": [
              {"field": "pnl", "aggregation": "sum", "caption": "P&L", "numberFormat": "#,##0.00"}
            ]
          }
        }
      },
      {
        "id": "trades",
        "title": "Trades (losses in red)",
        "grid": {
          "data": "trades",
          "columns": [
            {"column": "desk", "header": "Desk"},
            {"column": "month", "header": "Month", "format": "mmm yyyy"},
            {"column": "trader", "header": "Trader"},
            {"column": "pnl", "header": "P&L", "format": "#,##0.00", "tone": "negative"}
          ],
          "sorts": [{"column": "month", "direction": "Ascending"}]
        }
      }
    ],
    "layout": [
      {"views": ["total"]},
      {"views": ["monthline"]},
      {"views": ["desks"]},
      {"views": ["trades"]}
    ],
    "links": [
      {"from": "desks", "to": ["trades"], "on": ["desk"]}
    ]
  },
  "data": {
    "trades": "h-trades",
    "monthly": "h-monthly"
  }
}
` },
        ],
        reply: "I drew the trades grid under the desk pivot, with losses toned in the host's loss colour, and clicking one of the top three desks narrows it to that desk's trades. Only those three desks can be clicked, since the pivot still shows only them, and the grid's 120 trades run from -141.20 to 240.95.",
    },
];
