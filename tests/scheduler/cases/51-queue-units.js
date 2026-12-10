// Ports of Anki's Intersperser test, plus the fnvhash that orders same-day reviews.

const assert = require('assert');
const { Scheduler } = require('../queue-helpers.js');

module.exports = async function () {
    const { intersperse, fnvHash } = Scheduler.internals;
    const a = [1, 2, 3];
    assert.deepStrictEqual(intersperse(a, [11, 22, 33]), [1, 11, 2, 22, 3, 33]);
    assert.deepStrictEqual(intersperse(a, [11, 22]), [1, 11, 2, 22, 3]);
    assert.deepStrictEqual(intersperse(a, [11, 22, 33, 44, 55, 66]), [11, 1, 22, 33, 2, 44, 55, 3, 66]);
    assert.deepStrictEqual(intersperse(a, [11, 22, 33, 44, 55, 66, 77, 88]), [11, 22, 1, 33, 44, 2, 55, 66, 3, 77, 88]);
    assert.deepStrictEqual(intersperse(a, []), [1, 2, 3]);

    assert.strictEqual(fnvHash(1, 2), 8581494755304202342n);
    assert.strictEqual(fnvHash(1700000000123, 1704844800), -8055491989783161326n);
    assert.strictEqual(fnvHash(-1, 0), 8650667449968570845n);
};
