Product: ExPivot
Kind: Added
Docs: expivot/values#show-values-as
ADR: 0780

**Show Values As** has the rest of Excel's list: % Of, % of Parent Row Total, % of Parent Column Total, % of Parent
Total, Difference From, % Difference From, Running Total In, % Running Total In, Rank Smallest to Largest, Rank Largest
to Smallest and Index. Those calculated in a field name it with `BaseField` (`baseField`), and those that compare name
`BaseItem` (`baseItem`): the previous Item, the next one, or one Item. Value Field Settings… offers all of them with
their Base field and Base item lists under every Chrome, and `draw_board` offers them to a model. A Chrome of your own
draws two more lists for them, `baseFields` and `baseItems` in the panel's view (`BaseField` and `BaseItem` in
`PivotValueFieldSettingsView`); one that does not draw them applies what the pivot opens on, the outermost field and the
previous Item.
