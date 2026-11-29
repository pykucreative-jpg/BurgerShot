import test from 'node:test';
import assert from 'node:assert/strict';
import {config} from '../src/config.js';

test('automatyczne przetwarzanie logów jest wyłączone',()=>{
 assert.equal(config.automatedLogActions,false);
 assert.equal(config.legacyBusinessFeatures,false);
 assert.equal(config.automatedDismissalLogs,false);
 assert.equal(config.automatedActivityLogs,false);
 assert.equal(config.dailyDeliveryRosterChannel,'1574443214318997646');
});

