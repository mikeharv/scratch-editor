import React from 'react';
import ReactDOM from 'react-dom';

import {setAppElement} from 'react-modal';

import LessonApp from './app.jsx';
import styles from './app.css';
import './scratch-block-foreground.raw.css';

const appTarget = document.createElement('div');
appTarget.className = styles.root;
document.body.appendChild(appTarget);

// Scratch's own modals (libraries, prompts) hide the rest of the page from screen readers.
setAppElement(appTarget);

ReactDOM.render(<LessonApp />, appTarget);
