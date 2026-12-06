// Real touch input on the study stage, sent over CDP, so the browser decides
// for itself when it takes a gesture over and cancels the pointer.

const cdpFor = new WeakMap();

async function session(page) {
    if (!cdpFor.has(page)) cdpFor.set(page, await page.createCDPSession());
    return cdpFor.get(page);
}

// The centre of the first element matching `selector`, in viewport pixels.
const centerOf = (page, selector) => page.evaluate((selector) => {
    const r = document.querySelector(selector).getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}, selector);

// A finger down on `selector`, dragged by (dx, dy) in steps and then either
// lifted ('end'), interrupted ('cancel') or left down ('hold', ended by touchCancel).
async function touchDrag(page, selector, dx, dy, finish) {
    const cdp = await session(page);
    const from = await centerOf(page, selector);
    const point = (i, steps) => [{ x: from.x + (dx * i) / steps, y: from.y + (dy * i) / steps }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(0, 1) });
    const steps = 8;
    for (let i = 1; i <= steps; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: point(i, steps) });
    }
    if (finish === 'hold') return;
    if (finish === 'cancel') await touchCancel(page);
    else await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

// Interrupts the finger still down after a 'hold' drag.
async function touchCancel(page) {
    await (await session(page)).send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
}

module.exports = { touchDrag, touchCancel };
