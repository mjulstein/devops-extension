import './theme.css';
import { createRoot } from 'react-dom/client';
import { WorkDayApp } from './workday/WorkDayApp';
import { listenForReloadShortcut } from './workday/extensionReload';

const container = document.getElementById('app');

if (!container) {
  throw new Error('Missing #app root element in work day HTML.');
}

listenForReloadShortcut('workDay');
createRoot(container).render(<WorkDayApp />);
