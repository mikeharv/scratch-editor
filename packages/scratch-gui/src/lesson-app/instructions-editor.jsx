import PropTypes from 'prop-types';
import React from 'react';
import bindAll from 'lodash.bindall';

import Markdown from './markdown.jsx';

import styles from './app.css';

const Icon = ({d}) => (
    <svg
        aria-hidden="true"
        fill="none"
        height="16"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        viewBox="0 0 24 24"
        width="16"
    >
        <path d={d} />
    </svg>
);
Icon.propTypes = {d: PropTypes.string.isRequired};

/**
 * The toolbar's formatting actions. `wrap` puts markers around the selection; `prefix` starts
 * each selected line with a marker.
 */
const ACTIONS = [
    {id: 'heading', label: 'Heading', prefix: '## ', icon: 'M6 4v16M18 4v16M6 12h12'},
    {id: 'bold',
        label: 'Bold',
        shortcut: 'b',
        wrap: ['**', '**'],
        placeholder: 'bold text',
        icon: 'M7 4h6a4 4 0 0 1 0 8H7zM7 12h7a4 4 0 0 1 0 8H7z'},
    {id: 'italic',
        label: 'Italic',
        shortcut: 'i',
        wrap: ['*', '*'],
        placeholder: 'italic text',
        icon: 'M19 4h-9M14 20H5M15 4 9 20'},
    {id: 'bullets',
        label: 'Bulleted list',
        prefix: '- ',
        icon: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01'},
    {id: 'numbers',
        label: 'Numbered list',
        prefix: n => `${n}. `,
        icon: 'M10 6h10M10 12h10M10 18h10M4 4v4M3 18h3l-3 2h3'},
    {id: 'link',
        label: 'Link',
        shortcut: 'k',
        wrap: ['[', '](https://)'],
        placeholder: 'link text',
        icon: 'M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1'},
    {id: 'code',
        label: 'Code',
        wrap: ['`', '`'],
        placeholder: 'code',
        icon: 'M8 7l-5 5 5 5M16 7l5 5-5 5'}
];

const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
const shortcutLabel = key => `${isMac ? '⌘' : 'Ctrl+'}${key.toUpperCase()}`;

/** Edits lesson instructions as markdown, with a formatting toolbar and a preview. */
class InstructionsEditor extends React.Component {
    constructor (props) {
        super(props);
        bindAll(this, ['handleKeyDown', 'handleChange']);
        this.textarea = React.createRef();
        this.state = {previewing: false};
    }

    handleChange (event) {
        this.props.onChange(event.target.value);
    }

    handleKeyDown (event) {
        if (!(isMac ? event.metaKey : event.ctrlKey) || event.altKey || event.shiftKey) return;
        const action = ACTIONS.find(a => a.shortcut === event.key.toLowerCase());
        if (!action) return;
        event.preventDefault();
        this.apply(action);
    }

    setPreviewing (previewing) {
        this.setState({previewing}, () => {
            if (!previewing) this.textarea.current.focus();
        });
    }

    /**
     * Replaces text in the textarea. execCommand keeps the browser's own undo working, which
     * setting the value directly would clear; the fallback is for browsers without it.
     * @param {number} start Start of the text to replace.
     * @param {number} end End of the text to replace.
     * @param {string} text The replacement.
     */
    replace (start, end, text) {
        const textarea = this.textarea.current;
        textarea.focus();
        textarea.setSelectionRange(start, end);
        if (!document.execCommand('insertText', false, text)) {
            const value = textarea.value;
            this.props.onChange(value.slice(0, start) + text + value.slice(end));
        }
    }

    apply (action) {
        const textarea = this.textarea.current;
        const {selectionStart: start, selectionEnd: end, value} = textarea;
        if (action.wrap) {
            const [before, after] = action.wrap;
            const selected = value.slice(start, end) || action.placeholder;
            this.replace(start, end, before + selected + after);
            // Select the wrapped text so it can be typed over.
            const selectFrom = start + before.length;
            requestAnimationFrame(() => textarea.setSelectionRange(selectFrom, selectFrom + selected.length));
        } else {
            // Prefix every line the selection touches.
            const lineStart = value.lastIndexOf('\n', start - 1) + 1;
            const nextBreak = value.indexOf('\n', end);
            const lineEnd = nextBreak === -1 ? value.length : nextBreak;
            const lines = value.slice(lineStart, lineEnd).split('\n');
            const prefixFor = i => (typeof action.prefix === 'function' ? action.prefix(i + 1) : action.prefix);
            const prefixed = lines.map((line, i) => prefixFor(i) + line).join('\n');
            this.replace(lineStart, lineEnd, prefixed);
            const caret = lineStart + prefixed.length;
            requestAnimationFrame(() => textarea.setSelectionRange(caret, caret));
        }
    }

    render () {
        const {value} = this.props;
        const {previewing} = this.state;
        return (
            <div className={styles.instructionsEditor}>
                <div className={styles.editorBar}>
                    <div
                        aria-label="Instructions view"
                        className={styles.editorTabs}
                        role="radiogroup"
                    >
                        <button
                            aria-checked={!previewing}
                            role="radio"
                            // eslint-disable-next-line react/jsx-no-bind
                            onClick={() => this.setPreviewing(false)}
                        >
                            {'Write'}
                        </button>
                        <button
                            aria-checked={previewing}
                            role="radio"
                            // eslint-disable-next-line react/jsx-no-bind
                            onClick={() => this.setPreviewing(true)}
                        >
                            {'Preview'}
                        </button>
                    </div>
                    {previewing ? null : (
                        <div
                            aria-label="Formatting"
                            className={styles.toolbar}
                            role="group"
                        >
                            {ACTIONS.map(action => {
                                const title = action.shortcut ?
                                    `${action.label} (${shortcutLabel(action.shortcut)})` :
                                    action.label;
                                return (
                                    <button
                                        aria-label={action.label}
                                        key={action.id}
                                        title={title}
                                        // eslint-disable-next-line react/jsx-no-bind
                                        onClick={() => this.apply(action)}
                                    >
                                        <Icon d={action.icon} />
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>
                {previewing ? (
                    <Markdown
                        className={styles.instructions}
                        source={value || '*Nothing to preview yet.*'}
                    />
                ) : (
                    <textarea
                        aria-label="Instructions (markdown)"
                        className={styles.instructionsInput}
                        placeholder={'Write instructions for students…\n\n' +
                            'Markdown works: **bold**, *italic*, # headings, - lists, [links](https://…)'}
                        ref={this.textarea}
                        value={value}
                        onChange={this.handleChange}
                        onKeyDown={this.handleKeyDown}
                    />
                )}
            </div>
        );
    }
}

InstructionsEditor.propTypes = {
    value: PropTypes.string.isRequired,
    onChange: PropTypes.func.isRequired
};

export default InstructionsEditor;
