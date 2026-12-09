import './theme.css';
import { createRoot } from 'react-dom/client';
import { MeetingNotesApp } from './meetingNotes/MeetingNotesApp';
import { keepLinksOutOf } from './workday/browsingWindowLinks';

const container = document.getElementById('app');

if (!container) {
  throw new Error('Missing #app root element in meeting notes HTML.');
}

keepLinksOutOf(document);
createRoot(container).render(<MeetingNotesApp />);
