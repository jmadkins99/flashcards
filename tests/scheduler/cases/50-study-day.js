// The Study day number follows Anki's 4 AM rollover (ports timing.rs fixed_offset, days_elapsed, next_day_at).

const assert = require('assert');
const { Scheduler } = require('../queue-helpers.js');

module.exports = async function () {
    const at = (h, m = 0, d = 10) => Date.UTC(2024, 0, d, h, m, 0);
    const day = (ms, west = 0) => Scheduler.studyDay(ms, west);

    assert.strictEqual(day(at(3, 59)), day(at(12, 0, 9)), 'before 4 AM is still the previous Study day');
    assert.strictEqual(day(at(4, 0)), day(at(3, 59)) + 1, '4 AM starts the next Study day');
    assert.strictEqual(day(at(23, 59)), day(at(4, 0)));

    // Local time, not UTC: at UTC-5 the rollover is 09:00 UTC.
    assert.strictEqual(day(at(8, 59), 300), day(at(3, 59)));
    assert.strictEqual(day(at(9, 0), 300), day(at(4, 0)));

    const t = Scheduler.timing(at(12, 0), 0);
    assert.strictEqual(t.nextDayAt, Date.UTC(2024, 0, 11, 4, 0, 0) / 1000);
    assert.strictEqual(Scheduler.timing(at(2, 0), 0).nextDayAt, Date.UTC(2024, 0, 10, 4, 0, 0) / 1000);
};
