import { createElement, type ReactNode } from 'react';
import { ALLOWED_TAGS, safeHref } from './dayEntries';

function render(node: Node, key: number): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent;
  }
  if (!(node instanceof Element)) {
    return null;
  }
  const children = Array.from(node.childNodes).map(render);
  if (!ALLOWED_TAGS.has(node.tagName)) {
    return children;
  }
  const tag = node.tagName.toLowerCase();
  if (tag === 'br') {
    return <br key={key} />;
  }
  if (tag === 'a') {
    const href = safeHref(node.getAttribute('href'));
    return href ? (
      <a key={key} href={href} target="_blank" rel="noreferrer">
        {children}
      </a>
    ) : (
      children
    );
  }
  return createElement(tag, { key }, ...children);
}

/** Azure DevOps HTML drawn as React elements: a few tags and http(s) links, nothing else. */
export function RichText({ html }: { html: string }) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return <>{Array.from(doc.body.childNodes).map(render)}</>;
}
