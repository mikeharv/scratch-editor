// A small markdown renderer for lesson instructions. It covers the basics teachers need:
// headings, paragraphs, bold, italic, inline and fenced code, links, images, bulleted and
// numbered lists, quotes and rules. It builds React elements rather than HTML, so text in
// the instructions can never inject markup or scripts.

import PropTypes from 'prop-types';
import React from 'react';

const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:']);

/**
 * @param {string} url A URL from the markdown.
 * @returns {string|null} The URL, or null if it isn't http, https or mailto.
 */
const safeUrl = url => {
    try {
        return SAFE_PROTOCOLS.has(new URL(url, window.location.href).protocol) ? url : null;
    } catch {
        return null;
    }
};

// A link or image URL. It may contain balanced parentheses, as Wikipedia URLs often do.
const URL_SOURCE = /((?:[^()\s]|\([^()\s]*\))+)/.source;

// One alternative per inline element. Earlier alternatives win when two could start at the
// same place, so code (whose contents aren't parsed) comes first and bold before italic.
const INLINE = new RegExp([
    /`([^`\n]+)`/.source, // 1: code
    `!\\[([^\\]\\n]*)\\]\\(${URL_SOURCE}\\)`, // 2, 3: image alt, URL
    `\\[([^\\]\\n]+)\\]\\(${URL_SOURCE}\\)`, // 4, 5: link text, URL
    /\*\*(\S(?:[\s\S]*?\S)?)\*\*/.source, // 6: bold
    /__(\S(?:[\s\S]*?\S)?)__/.source, // 7: bold
    /\*(\S(?:[\s\S]*?\S)?)\*/.source, // 8: italic
    /\b_(\S(?:[\s\S]*?\S)?)_\b/.source // 9: italic
].join('|'), 'g');

/**
 * @param {string} text Inline markdown, without block syntax.
 * @param {string} key A key prefix unique among this text's siblings.
 * @returns {React.ReactNode[]} The rendered text.
 */
const renderInline = (text, key) => {
    const nodes = [];
    let last = 0;
    let match;
    const pattern = new RegExp(INLINE.source, 'g');
    const pushText = value => {
        // Single newlines are kept as line breaks, as in GitHub comments.
        value.split('\n').forEach((line, i) => {
            if (i) nodes.push(<br key={`${key}-br${nodes.length}`} />);
            if (line) nodes.push(line);
        });
    };
    while ((match = pattern.exec(text))) {
        pushText(text.slice(last, match.index));
        last = pattern.lastIndex;
        const k = `${key}-${match.index}`;
        const [whole, code, alt, src, linkText, href, bold1, bold2, italic1, italic2] = match;
        // Groups that didn't take part in the match are undefined; ones that did are strings.
        if (typeof code === 'string') {
            nodes.push(<code key={k}>{code}</code>);
        } else if (typeof src === 'string') {
            const url = safeUrl(src);
            nodes.push(url ? <img
                alt={alt}
                key={k}
                src={url}
            /> : whole);
        } else if (typeof href === 'string') {
            const url = safeUrl(href);
            nodes.push(url ? (
                <a
                    href={url}
                    key={k}
                    rel="noopener noreferrer"
                    target="_blank"
                >
                    {renderInline(linkText, k)}
                </a>
            ) : linkText);
        } else if (typeof (bold1 ?? bold2) === 'string') {
            nodes.push(<strong key={k}>{renderInline(bold1 ?? bold2, k)}</strong>);
        } else {
            nodes.push(<em key={k}>{renderInline(italic1 ?? italic2, k)}</em>);
        }
    }
    pushText(text.slice(last));
    return nodes;
};

const FENCE = /^\s*```/;
const HEADING = /^(#{1,3})\s+(.*?)\s*#*\s*$/;
const RULE = /^\s*([-*_])(\s*\1){2,}\s*$/;
const QUOTE = /^\s*>\s?/;
const BULLET = /^\s*[-*+]\s+/;
const NUMBERED = /^\s*(\d+)[.)]\s+/;

const startsBlock = line => FENCE.test(line) || HEADING.test(line) || RULE.test(line) ||
    QUOTE.test(line) || BULLET.test(line) || NUMBERED.test(line);

/**
 * Collects a list's items: each starts with the marker, and following lines that don't
 * start another block continue the item.
 * @param {string[]} lines All lines.
 * @param {number} start The index of the first item.
 * @param {RegExp} marker The item marker.
 * @returns {{items: string[], end: number}} The items' text and the index after the list.
 */
const collectList = (lines, start, marker) => {
    const items = [];
    let i = start;
    while (i < lines.length && lines[i].trim()) {
        if (marker.test(lines[i])) {
            items.push(lines[i].replace(marker, ''));
        } else if (startsBlock(lines[i])) {
            break;
        } else {
            items[items.length - 1] += `\n${lines[i].trim()}`;
        }
        i++;
    }
    return {items, end: i};
};

/**
 * @param {string} text Markdown.
 * @param {string} [key] A key prefix, for nested blocks.
 * @returns {React.ReactNode[]} The rendered blocks.
 */
const renderBlocks = (text, key = 'md') => {
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    const blocks = [];
    let i = 0;
    while (i < lines.length) {
        const line = lines[i];
        const k = `${key}-${i}`;
        if (!line.trim()) {
            i++;
        } else if (FENCE.test(line)) {
            const code = [];
            i++;
            while (i < lines.length && !FENCE.test(lines[i])) code.push(lines[i++]);
            i++; // The closing fence, if there is one.
            blocks.push(<pre key={k}><code>{code.join('\n')}</code></pre>);
        } else if (HEADING.test(line)) {
            const [, hashes, content] = line.match(HEADING);
            // # is h2, since the page's own title is the h1.
            const Heading = `h${hashes.length + 1}`;
            blocks.push(<Heading key={k}>{renderInline(content, k)}</Heading>);
            i++;
        } else if (RULE.test(line)) {
            blocks.push(<hr key={k} />);
            i++;
        } else if (QUOTE.test(line)) {
            const quoted = [];
            while (i < lines.length && QUOTE.test(lines[i])) quoted.push(lines[i++].replace(QUOTE, ''));
            blocks.push(<blockquote key={k}>{renderBlocks(quoted.join('\n'), k)}</blockquote>);
        } else if (BULLET.test(line) || NUMBERED.test(line)) {
            const numbered = !BULLET.test(line);
            const {items, end} = collectList(lines, i, numbered ? NUMBERED : BULLET);
            const List = numbered ? 'ol' : 'ul';
            const start = numbered ? Number(line.match(NUMBERED)[1]) : 1;
            blocks.push(
                <List
                    key={k}
                    start={start === 1 ? null : start}
                >
                    {items.map((item, n) => <li key={n}>{renderInline(item, `${k}-${n}`)}</li>)}
                </List>
            );
            i = end;
        } else {
            const paragraph = [];
            while (i < lines.length && lines[i].trim() && (!paragraph.length || !startsBlock(lines[i]))) {
                paragraph.push(lines[i++]);
            }
            blocks.push(<p key={k}>{renderInline(paragraph.join('\n'), k)}</p>);
        }
    }
    return blocks;
};

/**
 * Renders markdown as React elements.
 * @param {object} props Props.
 * @param {string} props.source The markdown.
 * @param {string} [props.className] A class for the wrapper.
 * @returns {React.ReactElement} The rendered markdown.
 */
const Markdown = ({source, className}) => (
    <div className={className}>{renderBlocks(source)}</div>
);

Markdown.propTypes = {
    className: PropTypes.string,
    source: PropTypes.string.isRequired
};

export default Markdown;
