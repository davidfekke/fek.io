import { parseFragment, serialize } from 'parse5';

const escape = (value) => value.replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character]);

/** Keep remote frames inert in the delivered HTML, before a browser can load them.
 * @param {string} html Rendered blog content (code examples are already escaped).
 * @param {string} cookieDetailsUrl Base-aware URL for the site's disclosure.
 */
export function protectEmbeds(html, cookieDetailsUrl = '/cookies') {
  const tree = parseFragment(html);
  function walk(parent) {
    parent.childNodes = parent.childNodes.flatMap(node => {
      const source = node.attrs?.find(attribute => attribute.name === 'src')?.value;
      let remote;
      try { remote = new URL(source, 'https://fek.io'); } catch { /* No URL. */ }
      if (node.tagName === 'script' && remote?.hostname === 'platform.twitter.com') {
        // Preserve the accompanying blockquote and link without X's tracking widget.
        return [];
      }
      if (node.tagName === 'iframe' && remote &&
          /^https?:$/.test(remote.protocol) && remote.origin !== 'https://fek.io') {
        const provider = /(^|\.)youtube(-nocookie)?\.com$/.test(remote.hostname) ? 'YouTube (Google)' : remote.hostname;
        const fragment = parseFragment(`<section class="external-embed" aria-label="External media">
          <div class="external-embed__notice">
            <p>This content is hosted by ${escape(provider)}. Loading it shares your IP address and browser information with the provider and allows it to use cookies or other device storage.</p>
            <p>This choice applies only to this embed on this page. You can stop it at any time. <a href="${escape(cookieDetailsUrl)}">Cookie and provider details</a>.</p>
            <button type="button" data-load-embed hidden>Allow and load ${escape(provider)}</button>
            <a href="${escape(remote.href)}" target="_blank" rel="noopener noreferrer">Open on ${escape(provider)}</a>
          </div>
          <template></template>
          <div class="external-embed__player" hidden></div>
          <button type="button" data-stop-embed hidden>Stop external content</button>
        </section>`);
        const wrapper = fragment.childNodes[0];
        wrapper.parentNode = parent;
        const template = wrapper.childNodes.find(child => child.tagName === 'template');
        template.content.childNodes.push(node);
        node.parentNode = template.content;
        if (!node.attrs.some(attribute => attribute.name === 'title')) {
          node.attrs.push({ name: 'title', value: `Embedded content from ${provider}` });
        }
        return [wrapper];
      }
      if (node.childNodes) walk(node);
      return [node];
    });
  }
  walk(tree);
  return serialize(tree);
}
