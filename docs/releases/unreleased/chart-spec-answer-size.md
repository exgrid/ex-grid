Product: ExChart
Kind: Behaviour
Docs: exchart/spec#from-typescript
ADR: 0320

`ChartSpec.Answer` and `answerChartSpec` say the size the chart was laid out at: "Laid out at 800 by 400 pixels, where no pixel holds more than one point." The sentence was "No pixel holds more than one point." A test that compares the answer word for word needs the new sentence.
