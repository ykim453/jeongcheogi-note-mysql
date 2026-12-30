import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('./Client/app.js',import.meta.url),'utf8');
function route(hash,bank={}){
  const a=source.indexOf('function navigate('), b=source.indexOf('\nfunction render()',a);
  const ctx={location:{hash},history:{pushState(){}},practiceRequest:0,view:'',session:null,roundReviewExam:null,data:{bank},workspaceQuestion:{id:'workspace:empty'},recordFor:()=>({}),savedRoundQuestions:()=>[],exams:[],render(){ctx.rendered=true},startSession(ids,label,review){ctx.opened={ids,label,review}},startOriginalRound(){ctx.legacy=true},$(){return {focus(){}}}};
  vm.createContext(ctx);vm.runInContext(source.slice(a,b)+'\nnavigateFromAddress();',ctx);return ctx;
}
test('root immediately opens empty question workspace',()=>{const c=route('');assert.equal(c.view,'practice');assert.equal(c.opened.ids[0],'workspace:empty')});
test('practice opens a saved question rather than catalog',()=>{const c=route('#practice',{q:{id:'q'}});assert.equal(c.opened.ids[0],'q');assert.equal(c.opened.review,true)});
test('source links remain explicitly reachable',()=>{const c=route('#library');assert.equal(c.view,'library');assert.equal(c.opened,undefined)});
test('demo route never injects deleted sample questions',()=>{assert.equal(route('#demo').opened.ids[0],'workspace:empty');assert.match(source,/const examples = \[\];/)});
test('empty state uses the real AI and memo panel and cannot delete placeholder',()=>{assert.match(source,/AI 질문하기<\/h3>/);assert.match(source,/id="memo-input"/);assert.match(source,/!blank && !demo && !record.removedAt/)});
