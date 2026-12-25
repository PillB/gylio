// Shared failure collector: probes call fail(expected, actual) and finish() exits nonzero if any check failed.
const failures = [];
const fail = (what, expected, actual) => failures.push(`${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
const expectEqual = (what, expected, actual) => { if (expected !== actual) fail(what, expected, actual); };
const finish = () => {
  if (failures.length) { console.error('FAIL\n' + failures.join('\n')); process.exitCode = 1; } else console.log('PASS');
};
module.exports = { fail, expectEqual, finish };
