import { createElement, type ReactNode } from 'react';
import { ALLOWED_TAGS, safeHref } from './dayEntries';
import { splitUrls } from './linkify';

function link(href: string, key: number, children: ReactNode): ReactNode {
  return (
    <a key={key} href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

function render(node: Node, key: number, linkify: boolean): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? '';
    if (!linkify) {
      return text;
    }
    return splitUrls(text).map((part, index) =>
      part.url ? link(part.text, index, part.text) : part.text
    );
  }
  if (!(node instanceof Element)) {
    return null;
  }
  const tag = node.tagName.toLowerCase();
  // Text inside a link is not linked again.
  const inner = linkify && tag !== 'a';
  const children = Array.from(node.childNodes).map((child, index) =>
    render(child, index, inner)
  );
  if (!ALLOWED_TAGS.has(node.tagName)) {
    return children;
  }
  if (tag === 'br') {
    return <br key={key} />;
  }
  if (tag === 'a') {
    const href = safeHref(node.getAttribute('href'));
    return href ? link(href, key, children) : children;
  }
  return createElement(tag, { key }, ...children);
}

/**
 * Azure DevOps HTML drawn as React elements: a few tags and http(s) links,
 * nothing else. With `linkify`, bare http(s) addresses in the text are links too.
 */
export function RichText({
  html,
  linkify = false
}: {
  html: string;
  linkify?: boolean;
}) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return (
    <>
      {Array.from(doc.body.childNodes).map((node, index) =>
        render(node, index, linkify)
      )}
    </>
  );
}
