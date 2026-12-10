// The default deck options are stock Anki's.

const assert = require('assert');
const { DEFAULT_OPTIONS } = require('../../../js/scheduler.js');

module.exports = async function () {
    assert.deepStrictEqual(
        {
            learnSteps: DEFAULT_OPTIONS.learnSteps,
            relearnSteps: DEFAULT_OPTIONS.relearnSteps,
            graduating: DEFAULT_OPTIONS.graduatingIntervalGood,
            easy: DEFAULT_OPTIONS.graduatingIntervalEasy,
            ease: DEFAULT_OPTIONS.initialEase,
            easyBonus: DEFAULT_OPTIONS.easyMultiplier,
            hard: DEFAULT_OPTIONS.hardMultiplier,
            newInterval: DEFAULT_OPTIONS.lapseMultiplier,
            modifier: DEFAULT_OPTIONS.intervalMultiplier,
            maximum: DEFAULT_OPTIONS.maximumReviewInterval,
            minimum: DEFAULT_OPTIONS.minimumLapseInterval,
        },
        {
            learnSteps: [1, 10], relearnSteps: [10], graduating: 1, easy: 4, ease: 2.5, easyBonus: 1.3,
            hard: 1.2, newInterval: 0, modifier: 1, maximum: 36500, minimum: 1,
        });
};
