// Fills a text box the way typing does as far as the app can tell, in one step:
// sets the value and fires the input event React listens to. Typing a 450-line
// Paste key by key through the browser would take minutes.
function setValue(page, selector, value) {
    return page.evaluate((selector, value) => {
        const el = document.querySelector(selector);
        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
    }, selector, value);
}

module.exports = { setValue };
