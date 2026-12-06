// Placeholder so the seam has a case to run; the scheduler tickets replace it.
const { eq } = require('../../lib/assert');

module.exports = async () => {
    eq(1 + 1, 2, 'the scheduler seam runs a case');
};
