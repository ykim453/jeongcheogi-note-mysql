import {test} from 'node:test';
import assert from 'node:assert/strict';
import {purgeBrowserArtifacts} from './Client/purge-storage.js';
function fixture(outcome='success') {
  const values=new Map([['jeongcheogi-note-v1:reset-backup','backup'],['unrelated','keep'],['jeongcheogi-note-v1','current']]);
  const calls=[];
  return {values,calls,env:{storage:{getItem:k=>values.get(k)??null,removeItem:k=>values.delete(k)},documents:{deleteDatabase(name){calls.push(['documents',name]);const req={};queueMicrotask(()=>req[outcome==='success'?'onsuccess':outcome==='blocked'?'onblocked':'onerror']());return req}},cacheStore:{async delete(name){calls.push(['cache',name]);return true}}}};
}
test('deletes only named private artifacts and preserves the active notebook and unrelated keys',async()=>{const f=fixture();assert.deepEqual(await purgeBrowserArtifacts(f.env),{backupRemoved:true,documentsDeleted:true,practiceCacheRemoved:true});assert.equal(f.values.has('jeongcheogi-note-v1:reset-backup'),false);assert.equal(f.values.get('unrelated'),'keep');assert.equal(f.values.get('jeongcheogi-note-v1'),'current');assert.deepEqual(f.calls,[['documents','jeongcheogi-documents'],['cache','jeongcheogi-practice-v1']])});
for (const outcome of ['error','blocked']) test(outcome+' does not claim success or remove backup',async()=>{const f=fixture(outcome);await assert.rejects(purgeBrowserArtifacts(f.env));assert.equal(f.values.get('jeongcheogi-note-v1:reset-backup'),'backup');assert.equal(f.calls.length,1)});
test('cleanup is safe to repeat when backup is absent',async()=>{const f=fixture();f.values.delete('jeongcheogi-note-v1:reset-backup');assert.equal((await purgeBrowserArtifacts(f.env)).backupRemoved,false)});
