// A chat in which the model answers by drawing a Board (ADR-0340, ADR-0723).
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../../../dotnet/src/ExGrid/wwwroot/ex-grid.min.css';
import '../../../dotnet/src/ExChart/wwwroot/ex-chart.min.css';
import '../../../dotnet/src/ExPivot/wwwroot/ex-pivot.min.css';
import '../../../dotnet/src/ExSheet/wwwroot/ex-sheet.min.css';
import './chat.css';
import { Chat } from './chat';

const root = document.getElementById('app');
if (root === null) throw new Error('The page has no #app element.');
createRoot(root).render(<StrictMode><Chat /></StrictMode>);
