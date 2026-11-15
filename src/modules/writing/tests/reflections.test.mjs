import test from 'node:test';
import assert from 'node:assert/strict';
import { harness, deferred, settle, page } from './reflection-harness.mjs';
const component = '../components/activity-reflections-section.vue';

test('disabled writing makes no reflection feed or attendance requests', async () => {
    const h = harness({getWritingConfig: async () => ({enabled:false}), getActivityPosts: () => assert.fail(), getWritingActivities: () => assert.fail()});
    const s = h.component(component, {activityId:3,full:false});
    await s.refresh(); assert.equal(s.enabled.value,false); assert.deepEqual(s.items.value,[]);
});
test('eligibility scans dedicated cursor pages beyond first fifty and preview never records reads', async () => {
    const cursors = []; let feeds = 0;
    const h = harness({getWritingConfig: async () => ({enabled:true}), getActivityPosts: async (id, params) => { feeds++; assert.equal(id,3); assert.equal(params.limit,3); return page([{id:9}]); }, getWritingActivities: async params => {cursors.push(params.cursor); return params.cursor ? page([{activity_id:3,title:'Attended'}]) : page([{activity_id:99,title:'Other'}], 'opaque');}});
    const s = h.component(component, {activityId:3,full:false});
    await s.refresh(); await settle(); assert.equal(s.eligible.value,true); assert.deepEqual(cursors,[undefined,'opaque']); assert.equal(feeds,1);
});
test('late activity response after hide or logout cannot repopulate cards or CTA', async () => {
    for (const mode of ['hide','logout']) {
        const response=deferred(); const h=harness({getWritingConfig:async()=>({enabled:true}), getActivityPosts:()=>response.promise});
        const s=h.component(component,{activityId:3,full:true});
        const request=s.refresh(); await settle();
        if(mode==='hide') h.hooks.hide[0](); else h.utils.resetWritingState();
        response.resolve(page([{id:1}])); await request;
        assert.deepEqual(s.items.value,[]); assert.equal(s.eligible.value,false); assert.equal(s.enabled.value,false);
    }
});
test('reflection pagination deduplicates and clears stale cards on 404', async () => {
    let calls=0; const h=harness({getWritingConfig:async()=>({enabled:true}),getWritingActivities:async()=>page(),getActivityPosts:async()=>{calls++; if(calls===1)return page([{id:1}], 'next'); if(calls===2)return page([{id:1},{id:2}], 'last'); throw {statusCode:404};}});
    const s=h.component(component,{activityId:3,full:true});
    await s.refresh(); await s.loadMore(); assert.deepEqual(s.items.value.map(item=>item.id),[1,2]);
    await s.loadMore(); assert.deepEqual(s.items.value,[]); assert.equal(s.eligible.value,false); assert.match(s.error.value,/unavailable/);
});
test('terminal attendance and repeated cursors fail closed without inferring registration eligibility', async () => {
    for(const repeated of [false,true]) {
        const h=harness({getWritingConfig:async()=>({enabled:true}),getActivityPosts:async()=>page(),getWritingActivities:async()=>page([{activity_id:99}],repeated?'same':null)});
        const s=h.component(component,{activityId:3,full:false});
        await s.refresh(); await settle(); assert.equal(s.eligible.value,false); assert.equal(Boolean(s.eligibilityError.value),repeated);
    }
});
test('late eligibility after logout cannot restore reflection CTA', async () => {
    const response=deferred(); const h=harness({getWritingConfig:async()=>({enabled:true}),getActivityPosts:async()=>page(),getWritingActivities:()=>response.promise});
    const s=h.component(component,{activityId:3,full:false});
    await s.refresh(); await settle(); h.utils.resetWritingState(); response.resolve(page([{activity_id:3}])); await settle();
    assert.equal(s.eligible.value,false); assert.equal(s.eligibilityLoading.value,false);
});
