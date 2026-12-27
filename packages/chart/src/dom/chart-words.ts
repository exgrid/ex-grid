// The words ExChart's own markup shows, by id, with their English (ADR-0370 section 10). A Consumer
// replaces any of them through a function from id to text, answering undefined to keep the English;
// ExChart's Japanese is bundled and chosen in one line, `label: japaneseChartWords`, never by the locale.
// A word with {0} (and {1}) is a template, filled as .NET's string.Format fills one. The sentences the
// layout writes (Notes, the tooltip's notes, the summary) are the engine's, in English, as C#'s are.

/** The Consumer's word for an id, or `undefined` to keep the English. */
export type ChartLabel = (id: string) => string | undefined;

/** The ids of the words ExChart's built-in markup shows. A command's id is its command id (`chartCommandIds`). */
export const chartWordIds = Object.freeze({
    /** Opens or closes Chart Filters (ADR-0273): `Chart Filters`. */
    filters: 'exchart.filters',
    /** Returns the range to the whole axis: `Reset range`. */
    resetRange: 'exchart.reset-range',
    /** Shows the chart's data as a table (ADR-0275): `View as table`. */
    table: 'exchart.table',
    /** The menu's word for the table while it is shown: `Hide table`. */
    hideTable: 'exchart.table.hide',
    /** The toolbar's CSV button (ADR-0282): `CSV`. */
    downloadCsv: 'exchart.download.csv',
    /** The toolbar's SVG button: `SVG`. */
    downloadSvg: 'exchart.download.svg',
    /** The toolbar's PNG button: `PNG`. */
    downloadPng: 'exchart.download.png',
    /** The menu's CSV command: `Download CSV`. */
    menuDownloadCsv: 'exchart.menu.download.csv',
    /** The menu's SVG command: `Download SVG`. */
    menuDownloadSvg: 'exchart.menu.download.svg',
    /** The menu's PNG command: `Download PNG`. */
    menuDownloadPng: 'exchart.menu.download.png',
    /** The downloads' group name: `Download`. */
    downloads: 'exchart.downloads',
    /** The chart's name where it has no title: `Chart`. */
    chart: 'exchart.chart',
    /** The table's caption where the chart has no title: `Chart data`. */
    chartData: 'exchart.chart-data',
    /** Chart Filters' start: `From`. */
    from: 'exchart.filters.from',
    /** Chart Filters' end: `To`. */
    to: 'exchart.filters.to',
    /** Applies the typed range: `Apply`. */
    apply: 'exchart.filters.apply',
    /** The axis switch: `Axis`. */
    axis: 'exchart.filters.axis',
    /** A proportional axis: `Proportional`. */
    proportional: 'exchart.filters.proportional',
    /** An axis of categories: `Categories`. */
    categories: 'exchart.filters.categories',
    /** What a value on a date axis looks like: `yyyy-MM-dd`. */
    dateHint: 'exchart.filters.hint.date',
    /** On a date axis whose positions have times (ADR-0816): `yyyy-MM-dd HH:mm`. */
    momentHint: 'exchart.filters.hint.moment',
    /** On a category axis: `category`. */
    categoryHint: 'exchart.filters.hint.category',
    /** On a number axis: `number`. */
    numberHint: 'exchart.filters.hint.number',
    /** A typed value the axis does not hold, `{0}` the text and `{1}` what the axis holds: `“{0}” is not {1} on this axis.` */
    notOnAxis: 'exchart.filters.not-on-axis',
    /** What a date axis holds: `a date (yyyy-MM-dd)`. */
    aDate: 'exchart.filters.a-date',
    /** What a date axis whose positions have times holds (ADR-0816): `a date and time (yyyy-MM-dd HH:mm)`. */
    aMoment: 'exchart.filters.a-moment',
    /** What a category axis holds: `a category`. */
    aCategory: 'exchart.filters.a-category',
    /** What a number axis holds: `a number`. */
    aNumber: 'exchart.filters.a-number',
    /** A typed range backwards: `From is after To.` */
    fromAfterTo: 'exchart.filters.from-after-to',
    /** Why a chart its Chart Source thinned saves no CSV and shows no table (ADR-0344). */
    thinnedAtSource: 'exchart.thinned-at-source',
    /** Turns a click and a drag without a key into choosing points (ADR-0935): `Select points`. */
    select: 'exchart.select',
    /** The menu's word for it while the mode is on: `Stop selecting points`. */
    stopSelecting: 'exchart.select.stop',
    /** Lets every chosen point go: `Clear selection`. */
    clearSelection: 'exchart.clear-selection',
    /** Said after the value of a point that is chosen: `selected`. */
    selected: 'exchart.selected',
    /** Opens the kinds of Sketch the user may draw (ADR-0942): `Draw`. */
    draw: 'exchart.draw',
    /** Draws a straight line, and what one is called: `Line`. */
    drawLine: 'exchart.draw.line',
    /** Draws an arrow, and what one is called: `Arrow`. */
    drawArrow: 'exchart.draw.arrow',
    /** Draws a line at a value, across a chart that stands, and what one is called: `Horizontal line`. On a chart that lies on its side it runs down, and is called what `drawUpright` is. */
    drawLevel: 'exchart.draw.level',
    /** Draws a line at a position, down a chart that stands, and what one is called: `Vertical line`. On a chart that lies on its side, what `drawLevel` is. */
    drawUpright: 'exchart.draw.upright',
    /** Draws a box, and what one is called: `Area`. */
    drawArea: 'exchart.draw.area',
    /** Draws the change between two points, and what one is called: `Measure`. */
    drawMeasure: 'exchart.draw.measure',
    /** Draws the levels a move is taken to turn back at, and what one is called: `Retracement`. */
    drawRetracement: 'exchart.draw.retracement',
    /** Draws a text at a point, and what one is called: `Note`. */
    drawNote: 'exchart.draw.note',
    /** Takes every Sketch away: `Clear drawings`. */
    clearDrawings: 'exchart.draw.clear',
    /** How a kind with two ends is drawn, said while it is the one being drawn. */
    drawBetween: 'exchart.draw.how.between',
    /** How one with one end is. */
    drawAt: 'exchart.draw.how.at',
    /** What a Sketch with one end is heard as, `{0}` its kind and `{1}` its end: `{0} at {1}`. */
    drawing: 'exchart.draw.is.at',
    /** One with two: `{0} from {1} to {2}`. */
    drawingBetween: 'exchart.draw.is.between',
    /** The end a Sketch begins at, `{0}` what the Sketch is heard as: `Start of {0}`. */
    drawingStart: 'exchart.draw.from',
    /** The other: `End of {0}`. */
    drawingEnd: 'exchart.draw.to',
    /** The name of the field a Sketch's text is written in: `Text of the drawing`. */
    drawingText: 'exchart.draw.text',
    /** Writes a Sketch's text: `Edit text`. */
    editDrawingText: 'exchart.draw.text.edit',
    /** Gives it the positive tone: `Mark as positive`. */
    markPositive: 'exchart.draw.tone.positive',
    /** The negative one: `Mark as negative`. */
    markNegative: 'exchart.draw.tone.negative',
    /** Neither: `Remove the mark`. */
    markNone: 'exchart.draw.tone.none',
    /** Takes one Sketch away: `Delete drawing`. */
    deleteDrawing: 'exchart.draw.delete',
    /** Ends the summary of a chart with one Sketch on it. */
    oneDrawing: 'exchart.draw.count.one',
    /** With `{0}` of them. */
    drawings: 'exchart.draw.count',
    /** The Note of a Sketch that has no place on the chart. */
    oneDrawingMissing: 'exchart.draw.missing.one',
    /** Of `{0}` of them. */
    drawingsMissing: 'exchart.draw.missing',
    /** How far apart a measure's ends are, `{0}` the days, the time or the number: `over {0}`. */
    measuredOver: 'exchart.draw.over',
    /** One day: `1 day`. */
    measuredDay: 'exchart.draw.over.day',
    /** `{0} days`. */
    measuredDays: 'exchart.draw.over.days',
    /** `{0} h`. */
    measuredHours: 'exchart.draw.over.hours',
    /** `{0} min`. */
    measuredMinutes: 'exchart.draw.over.minutes',
    /** `{0} s`. */
    measuredSeconds: 'exchart.draw.over.seconds',
    /** Read after the value of a point an update changed (ADR-0938), `{0}` what stood there: `was 12.3`. */
    was: 'exchart.updated.was',
    /** The same where there was a gap: `was missing`. */
    wasMissing: 'exchart.updated.was-missing',
    /** Why a box chooses nothing where the Chart Source sent some of the points alone (ADR-0344). */
    boxThinned: 'exchart.select.thinned',
    /** The name of the tab stop the arrow keys read the chart from (ADR-0930), `{0}` the chart's: `{0}: values, read with the arrow keys`. */
    read: 'exchart.read',
    /** What it says of a chart that draws nothing: `nothing to read`. */
    nothingToRead: 'exchart.read.nothing',
    /** The name of the Trail over the plots (ADR-0937), `{0}` the chart's: `{0}: opened`. */
    trail: 'exchart.trail',
    /** Its first name, which goes back to the whole: `All`. */
    trailStart: 'exchart.trail.start',
    /** What a saved picture says under it of where it was taken, `{0}` the names opened: `Opened: {0}`. */
    trailSaved: 'exchart.trail.saved',
    /** The tooltip's word where a click goes into the position (ADR-0937): `Click to open`. */
    openByClick: 'exchart.tooltip.open.click',
    /** Where a tap has read it, and a second goes in: `Tap again to open`. */
    openByTap: 'exchart.tooltip.open.tap',
    /** Where the keyboard is on it: `Press Enter to open`. */
    openByKey: 'exchart.tooltip.open.key',
    /** The name of the buttons that show a stretch at the end of the data (ADR-0939): `Period`. */
    periods: 'exchart.periods',
    /** A button of so many minutes, `{0}` the count: `{0}min`. */
    periodMinutes: 'exchart.periods.minute',
    /** Of so many hours: `{0}h`. */
    periodHours: 'exchart.periods.hour',
    /** Of so many days: `{0}D`. */
    periodDays: 'exchart.periods.day',
    /** Of so many weeks: `{0}W`. */
    periodWeeks: 'exchart.periods.week',
    /** Of so many months: `{0}M`. */
    periodMonths: 'exchart.periods.month',
    /** Of so many quarters: `{0}Q`. */
    periodQuarters: 'exchart.periods.quarter',
    /** Of so many years: `{0}Y`. */
    periodYears: 'exchart.periods.year',
    /** From 1 January of the last position's year: `YTD`. */
    periodYearToDate: 'exchart.periods.year-to-date',
    /** Everything there is: `All`. */
    periodAll: 'exchart.periods.all',
    /** A button's title, the first and the last position it would show: `{0} to {1}`. */
    periodDates: 'exchart.periods.dates',
    /** Why one cannot be pressed: `The data do not reach back that far.` */
    periodTooLong: 'exchart.periods.too-long',
    /** The name of the strip that draws the whole under the plots (ADR-0934): `Range shown`. */
    navigator: 'exchart.navigator',
    /** Its handle at the first position shown: `Start`. */
    navigatorFrom: 'exchart.navigator.from',
    /** Its handle at the last: `End`. */
    navigatorTo: 'exchart.navigator.to',
    /** What a Change's hollow bar is, beside the legend (ADR-0751): `Increase`. */
    increase: 'exchart.legend.increase',
    /** Its half filled bar: `Decrease`. */
    decrease: 'exchart.legend.decrease',
    /** Its solid bar: `Total`. */
    total: 'exchart.legend.total',
    /** The tooltip's count of the series it does not list, one: `and 1 more series`. */
    oneMoreSeries: 'exchart.tooltip.one-more',
    /** The same for more than one, `{0}` the count: `and {0} more series`. */
    moreSeries: 'exchart.tooltip.more',
    /** The tooltip's count of the events it does not list, one: `and 1 more event`. */
    oneMoreEvent: 'exchart.tooltip.one-more-event',
    /** The same for more than one, `{0}` the count: `and {0} more events`. */
    moreEvents: 'exchart.tooltip.more-events',
    /** The notice of a stylesheet of another version (ADR-0123). */
    stylesheetNotice: 'exchart.notice.stylesheet',
    /** Under a chart one of whose parts did not load (ADR-1024), `{0}` the browser's reason: `A part of this chart could not be loaded ({0}). …`. */
    partNotLoaded: 'exchart.notice.part',
    /** Under a chart that could not be drawn once its part had come (ADR-1024), `{0}` the reason: `This chart could not be drawn ({0}).` */
    notDrawn: 'exchart.notice.drawing',
    /** A 3D surface's button that returns its view (ADR-0274): `Reset view`. */
    resetView: 'exchart.surface.reset-view',
    /** A 3D surface's button that shows it flat, and what its box is then announced as (ADR-0948): `Contour map`. */
    contourMap: 'exchart.surface.contour-map',
    /** The group of a 3D surface's buttons that turn it squarely to the viewer (ADR-0969), and the three: `View`, `Front`, `Side`, `Above`. */
    views: 'exchart.surface.views',
    viewFront: 'exchart.surface.view.front',
    viewSide: 'exchart.surface.view.side',
    viewAbove: 'exchart.surface.view.above',
    /** The button that has each click on a surface add a slice to those drawn, or take it away, as a click with Ctrl or Cmd held does (ADR-0969): `Compare slices`. */
    compareSlices: 'exchart.surface.compare-slices',
    /** How a surface's points are read with the keys, which its box is described by (ADR-0969): `Enter reads its points with the arrow keys.` */
    readsByKeys: 'exchart.surface.reads-by-keys',
    /** A surface's name where it has no title: `Surface`. */
    surface: 'exchart.surface',
    /** A surface's table's caption where it has no title: `Surface data`. */
    surfaceData: 'exchart.surface.data',
    /** What a surface's box is announced as: `3D surface`. */
    surfaceRole: 'exchart.surface.role',
    /** The values' name where the surface gives none: `Value`. */
    surfaceValue: 'exchart.surface.value',
    /** The tooltip's note on a value the data holds, on a surface the Consumer interpolated (ADR-0257): `quoted`. */
    quoted: 'exchart.surface.quoted',
    /** The note on an interpolated value, `{0}` the method: `interpolated, {0}`. */
    interpolated: 'exchart.surface.interpolated',
    /** The button that shows a surface as its difference from the one it is compared with, and the tooltip's line that says it (ADR-0968): `Difference`. */
    difference: 'exchart.surface.difference',
    /** The tooltip's line on a quoted point, and its table's caption (ADR-0968): `Quoted`, `Quoted points`. */
    quote: 'exchart.surface.quote',
    quotes: 'exchart.surface.quotes',
    /** A slice a grid does not hold, `{0}` the axis and `{1}` the value: `No slice at {0} {1}: this surface has no such value.` */
    noSliceOnGrid: 'exchart.surface.no-slice.grid',
    /** A slice no triangle of a mesh crosses: `No slice at {0} {1}: no triangle of the mesh crosses there.` */
    noSliceOnMesh: 'exchart.surface.no-slice.mesh',
});

const english: Readonly<Record<string, string>> = {
    'exchart.filters': 'Chart Filters',
    'exchart.reset-range': 'Reset range',
    'exchart.table': 'View as table',
    'exchart.table.hide': 'Hide table',
    'exchart.download.csv': 'CSV',
    'exchart.download.svg': 'SVG',
    'exchart.download.png': 'PNG',
    'exchart.menu.download.csv': 'Download CSV',
    'exchart.menu.download.svg': 'Download SVG',
    'exchart.menu.download.png': 'Download PNG',
    'exchart.downloads': 'Download',
    'exchart.chart': 'Chart',
    'exchart.chart-data': 'Chart data',
    'exchart.filters.from': 'From',
    'exchart.filters.to': 'To',
    'exchart.filters.apply': 'Apply',
    'exchart.filters.axis': 'Axis',
    'exchart.filters.proportional': 'Proportional',
    'exchart.filters.categories': 'Categories',
    'exchart.filters.hint.date': 'yyyy-MM-dd',
    'exchart.filters.hint.moment': 'yyyy-MM-dd HH:mm',
    'exchart.filters.hint.category': 'category',
    'exchart.filters.hint.number': 'number',
    'exchart.filters.not-on-axis': '“{0}” is not {1} on this axis.',
    'exchart.filters.a-date': 'a date (yyyy-MM-dd)',
    'exchart.filters.a-moment': 'a date and time (yyyy-MM-dd HH:mm)',
    'exchart.filters.a-category': 'a category',
    'exchart.filters.a-number': 'a number',
    'exchart.filters.from-after-to': 'From is after To.',
    'exchart.thinned-at-source': 'The rows are where the data lives: this chart holds only the points drawn, each pixel\'s first, last, lowest and highest, so it saves no CSV and shows no table.',
    'exchart.select': 'Select points',
    'exchart.select.stop': 'Stop selecting points',
    'exchart.clear-selection': 'Clear selection',
    'exchart.draw': 'Draw',
    'exchart.draw.line': 'Line',
    'exchart.draw.arrow': 'Arrow',
    'exchart.draw.level': 'Horizontal line',
    'exchart.draw.upright': 'Vertical line',
    'exchart.draw.area': 'Area',
    'exchart.draw.measure': 'Measure',
    'exchart.draw.retracement': 'Retracement',
    'exchart.draw.note': 'Note',
    'exchart.draw.clear': 'Clear drawings',
    'exchart.draw.how.between': 'Drag from one end to the other, or click each. Escape stops.',
    'exchart.draw.how.at': 'Click where it goes. Escape stops.',
    'exchart.draw.is.at': '{0} at {1}',
    'exchart.draw.is.between': '{0} from {1} to {2}',
    'exchart.draw.from': 'Start of {0}',
    'exchart.draw.to': 'End of {0}',
    'exchart.draw.text': 'Text of the drawing',
    'exchart.draw.text.edit': 'Edit text',
    'exchart.draw.tone.positive': 'Mark as positive',
    'exchart.draw.tone.negative': 'Mark as negative',
    'exchart.draw.tone.none': 'Remove the mark',
    'exchart.draw.delete': 'Delete drawing',
    'exchart.draw.count.one': 'One drawing on it.',
    'exchart.draw.count': '{0} drawings on it.',
    'exchart.draw.missing.one': 'One drawing is not shown: what it stands at is not on the chart.',
    'exchart.draw.missing': '{0} drawings are not shown: what they stand at is not on the chart.',
    'exchart.draw.over': 'over {0}',
    'exchart.draw.over.day': '1 day',
    'exchart.draw.over.days': '{0} days',
    'exchart.draw.over.hours': '{0} h',
    'exchart.draw.over.minutes': '{0} min',
    'exchart.draw.over.seconds': '{0} s',
    'exchart.updated.was': 'was {0}',
    'exchart.updated.was-missing': 'was missing',
    'exchart.selected': 'selected',
    'exchart.select.thinned': 'Only some of the points in this range were sent, so a box would miss the others. Narrow the range first, or click a point.',
    'exchart.read': '{0}: values, read with the arrow keys',
    'exchart.read.nothing': 'nothing to read',
    'exchart.trail': '{0}: opened',
    'exchart.trail.start': 'All',
    'exchart.trail.saved': 'Opened: {0}',
    'exchart.tooltip.open.click': 'Click to open',
    'exchart.tooltip.open.tap': 'Tap again to open',
    'exchart.tooltip.open.key': 'Press Enter to open',
    'exchart.periods': 'Period',
    'exchart.periods.minute': '{0}min',
    'exchart.periods.hour': '{0}h',
    'exchart.periods.day': '{0}D',
    'exchart.periods.week': '{0}W',
    'exchart.periods.month': '{0}M',
    'exchart.periods.quarter': '{0}Q',
    'exchart.periods.year': '{0}Y',
    'exchart.periods.year-to-date': 'YTD',
    'exchart.periods.all': 'All',
    'exchart.periods.dates': '{0} to {1}',
    'exchart.periods.too-long': 'The data do not reach back that far.',
    'exchart.navigator': 'Range shown',
    'exchart.navigator.from': 'Start',
    'exchart.navigator.to': 'End',
    'exchart.legend.increase': 'Increase',
    'exchart.legend.decrease': 'Decrease',
    'exchart.legend.total': 'Total',
    'exchart.tooltip.one-more': 'and 1 more series',
    'exchart.tooltip.more': 'and {0} more series',
    'exchart.tooltip.one-more-event': 'and 1 more event',
    'exchart.tooltip.more-events': 'and {0} more events',
    'exchart.notice.stylesheet': 'This page holds another version\'s stylesheet. Reload the page.',
    'exchart.notice.part': 'A part of this chart could not be loaded ({0}). Reload the page.',
    'exchart.notice.drawing': 'This chart could not be drawn ({0}).',
    'exchart.surface.reset-view': 'Reset view',
    'exchart.surface.contour-map': 'Contour map',
    'exchart.surface.views': 'View',
    'exchart.surface.view.front': 'Front',
    'exchart.surface.view.side': 'Side',
    'exchart.surface.view.above': 'Above',
    'exchart.surface.compare-slices': 'Compare slices',
    'exchart.surface.reads-by-keys': 'Enter reads its points with the arrow keys.',
    'exchart.surface': 'Surface',
    'exchart.surface.data': 'Surface data',
    'exchart.surface.role': '3D surface',
    'exchart.surface.value': 'Value',
    'exchart.surface.quoted': 'quoted',
    'exchart.surface.interpolated': 'interpolated, {0}',
    'exchart.surface.difference': 'Difference',
    'exchart.surface.quote': 'Quoted',
    'exchart.surface.quotes': 'Quoted points',
    'exchart.surface.no-slice.grid': 'No slice at {0} {1}: this surface has no such value.',
    'exchart.surface.no-slice.mesh': 'No slice at {0} {1}: no triangle of the mesh crosses there.',
};

// Excel's Japanese edition's words where Excel shows the same thing (グラフ フィルター, 表), the family's
// own elsewhere.
const japanese: Readonly<Record<string, string>> = {
    'exchart.filters': 'グラフ フィルター',
    'exchart.reset-range': '範囲をリセット',
    'exchart.table': '表として表示',
    'exchart.table.hide': '表を隠す',
    'exchart.download.csv': 'CSV',
    'exchart.download.svg': 'SVG',
    'exchart.download.png': 'PNG',
    'exchart.menu.download.csv': 'CSV をダウンロード',
    'exchart.menu.download.svg': 'SVG をダウンロード',
    'exchart.menu.download.png': 'PNG をダウンロード',
    'exchart.downloads': 'ダウンロード',
    'exchart.chart': 'グラフ',
    'exchart.chart-data': 'グラフのデータ',
    'exchart.filters.from': '開始',
    'exchart.filters.to': '終了',
    'exchart.filters.apply': '適用',
    'exchart.filters.axis': '軸',
    'exchart.filters.proportional': '比例',
    'exchart.filters.categories': '項目',
    'exchart.filters.hint.date': 'yyyy-MM-dd',
    'exchart.filters.hint.moment': 'yyyy-MM-dd HH:mm',
    'exchart.filters.hint.category': '項目',
    'exchart.filters.hint.number': '数値',
    'exchart.filters.not-on-axis': '「{0}」はこの軸の{1}ではありません。',
    'exchart.filters.a-date': '日付 (yyyy-MM-dd)',
    'exchart.filters.a-moment': '日時 (yyyy-MM-dd HH:mm)',
    'exchart.filters.a-category': '項目',
    'exchart.filters.a-number': '数値',
    'exchart.filters.from-after-to': '開始が終了より後です。',
    'exchart.thinned-at-source': 'データの行はデータ元にあります。このグラフは描いた点 (各ピクセルの最初、最後、最小、最大) だけを持つため、CSV の保存も表の表示もしません。',
    'exchart.select': '点を選ぶ',
    'exchart.select.stop': '点を選ぶのをやめる',
    'exchart.clear-selection': '選択を解除',
    'exchart.draw': '描く',
    'exchart.draw.line': '線',
    'exchart.draw.arrow': '矢印',
    'exchart.draw.level': '水平線',
    'exchart.draw.upright': '垂直線',
    'exchart.draw.area': '囲み',
    'exchart.draw.measure': '差を測る',
    'exchart.draw.retracement': '戻りの目安',
    'exchart.draw.note': 'メモ',
    'exchart.draw.clear': '描いたものをすべて消す',
    'exchart.draw.how.between': '端から端までドラッグするか、両端をクリックします。Esc でやめます。',
    'exchart.draw.how.at': '置く場所をクリックします。Esc でやめます。',
    'exchart.draw.is.at': '{0}、{1}',
    'exchart.draw.is.between': '{0}、{1} から {2} まで',
    'exchart.draw.from': '始点（{0}）',
    'exchart.draw.to': '終点（{0}）',
    'exchart.draw.text': '描いたものに書く文字',
    'exchart.draw.text.edit': '文字を書く',
    'exchart.draw.tone.positive': 'プラスとして示す',
    'exchart.draw.tone.negative': 'マイナスとして示す',
    'exchart.draw.tone.none': '印を外す',
    'exchart.draw.delete': 'これを消す',
    'exchart.draw.count.one': '描き込みが 1 件あります。',
    'exchart.draw.count': '描き込みが {0} 件あります。',
    'exchart.draw.missing.one': '描いたもの 1 件を表示していません。置いた位置がこのグラフにありません。',
    'exchart.draw.missing': '描いたもの {0} 件を表示していません。置いた位置がこのグラフにありません。',
    'exchart.draw.over': '間隔 {0}',
    'exchart.draw.over.day': '1日',
    'exchart.draw.over.days': '{0}日',
    'exchart.draw.over.hours': '{0}時間',
    'exchart.draw.over.minutes': '{0}分',
    'exchart.draw.over.seconds': '{0}秒',
    'exchart.updated.was': '前は {0}',
    'exchart.updated.was-missing': '前は値なし',
    'exchart.selected': '選択中',
    'exchart.select.thinned': 'この範囲の点は一部だけが送られているため、囲むと残りが漏れます。先に範囲を狭めるか、点をクリックしてください。',
    'exchart.read': '{0}: 矢印キーで値を読む',
    'exchart.read.nothing': '読む値がありません',
    'exchart.trail': '{0}: 内訳の位置',
    'exchart.trail.start': 'すべて',
    'exchart.trail.saved': '内訳: {0}',
    'exchart.tooltip.open.click': 'クリックで内訳を表示',
    'exchart.tooltip.open.tap': 'もう一度タップで内訳を表示',
    'exchart.tooltip.open.key': 'Enter で内訳を表示',
    'exchart.periods': '期間',
    'exchart.periods.minute': '{0}分',
    'exchart.periods.hour': '{0}時間',
    'exchart.periods.day': '{0}日',
    'exchart.periods.week': '{0}週',
    'exchart.periods.month': '{0}か月',
    'exchart.periods.quarter': '{0}四半期',
    'exchart.periods.year': '{0}年',
    'exchart.periods.year-to-date': '年初来',
    'exchart.periods.all': 'すべて',
    'exchart.periods.dates': '{0} から {1}',
    'exchart.periods.too-long': 'データがそこまでさかのぼりません。',
    'exchart.navigator': '表示している範囲',
    'exchart.navigator.from': '開始',
    'exchart.navigator.to': '終了',
    'exchart.legend.increase': '増加',
    'exchart.legend.decrease': '減少',
    'exchart.legend.total': '合計',
    'exchart.tooltip.one-more': 'ほか 1 系列',
    'exchart.tooltip.more': 'ほか {0} 系列',
    'exchart.tooltip.one-more-event': 'ほか 1 件の出来事',
    'exchart.tooltip.more-events': 'ほか {0} 件の出来事',
    'exchart.notice.stylesheet': 'このページには別のバージョンのスタイルシートがあります。ページを再読み込みしてください。',
    'exchart.notice.part': 'このグラフの一部を読み込めませんでした ({0})。ページを再読み込みしてください。',
    'exchart.notice.drawing': 'このグラフを描けませんでした ({0})。',
    'exchart.surface.reset-view': '表示をリセット',
    'exchart.surface.contour-map': '等高線図',
    'exchart.surface.views': '向き',
    'exchart.surface.view.front': '正面',
    'exchart.surface.view.side': '側面',
    'exchart.surface.view.above': '真上',
    'exchart.surface.compare-slices': '断面を重ねる',
    'exchart.surface.reads-by-keys': 'Enter キーで点を読み取り、矢印キーで隣の点へ移ります。',
    'exchart.surface': 'サーフェス',
    'exchart.surface.data': 'サーフェスのデータ',
    'exchart.surface.role': '3D サーフェス',
    'exchart.surface.value': '値',
    'exchart.surface.quoted': '気配値',
    'exchart.surface.interpolated': '補間 ({0})',
    'exchart.surface.difference': '差',
    'exchart.surface.quote': '気配',
    'exchart.surface.quotes': '気配値の点',
    'exchart.surface.no-slice.grid': '{0} {1} の断面はありません。このサーフェスにその値はありません。',
    'exchart.surface.no-slice.mesh': '{0} {1} の断面はありません。メッシュのどの三角形もそこを通りません。',
};

/** ExChart's Japanese: `label: japaneseChartWords`. A Consumer's own function may fall back to it. */
export const japaneseChartWords: ChartLabel = id => japanese[id];

/** Every id of ExChart's words, in no particular order. */
export const chartWordIdList: readonly string[] = Object.freeze(Object.keys(english));

/** The word for an id: the Consumer's, the English where it says nothing, and the id itself where neither
 * knows it — an id painted is a missing word seen, never a blank. Each `{i}` is filled with `args[i]`. */
export function chartWord(id: string, label: ChartLabel | undefined, ...args: readonly string[]): string {
    const template = label?.(id) ?? english[id] ?? id;
    return template.replace(/\{(\d+)\}/g, (_whole, index: string) => {
        const arg = args[Number(index)];
        if (arg === undefined) {
            throw new Error(`Internal: the word ${id} names {${index}}, which it was not given.`);
        }
        return arg;
    });
}
