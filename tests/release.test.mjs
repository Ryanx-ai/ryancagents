import test from 'node:test';
import assert from 'node:assert/strict';
import {OFFICE_RELEASE,RELEASE_HEADER,newerRelease} from '../lib/release.mjs';

test('named release comparison is numeric, equal versions and rollbacks do not prompt updates',()=>{
 assert.match(OFFICE_RELEASE,/^\d+\.\d+\.\d+$/);assert.equal(RELEASE_HEADER,'x-hq-release');
 assert.equal(newerRelease(OFFICE_RELEASE),false);
 for(const [candidate,current] of [['1.0.2','1.0.1'],['1.10.0','1.2.99'],['2.0.0','1.9999.9999']])assert.equal(newerRelease(candidate,current),true);
 for(const [candidate,current] of [['1.0.0','1.0.1'],['1.2.99','1.10.0'],['1.9999.9999','2.0.0'],['10.20.30','10.20.30']])assert.equal(newerRelease(candidate,current),false);
});
test('deployment hashes, malformed headers and non-named prereleases cannot trigger an update',()=>{
 for(const value of [null,undefined,{},1,'','abc123','main-12345678','1','1.0','1.0.2.1','v1.0.2','1.0.2-beta','1.0.2+build',' 1.0.2','1.0.2\n','10000.0.0','1.-2.0','Infinity.0.0'])assert.equal(newerRelease(value),false,String(value));
});
