import './theme.css';
import { createRoot } from 'react-dom/client';
import { TabsWindowApp } from './tabsWindow/TabsWindowApp';

const container = document.getElementById('app');

if (!container) {
  throw new Error('Missing #app root element in tabs window HTML.');
}

createRoot(container).render(<TabsWindowApp />);
