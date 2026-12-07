const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const html = read('studio.html');
function deferred(){ let resolve, reject; const promise = new Promise((a,b) => { resolve=a; reject=b; }); return {promise,resolve,reject}; }
const response = data => ({json:async()=>data});
const done = (id, width=1024, height=1024) => response({ok:true,images:[{id,url:`/outputs/${id}.png`,w:width,h:height}]});
const flush = async () => { for(let i=0;i<12;i++) await Promise.resolve(); };
test('Google jobs snapshot aspect ratio, resolution and thinking while the next job is editable',async()=>{
    const f=fixture(),{c,node,posts}=f;
    c.genSetModel('gemini-nano-banana-2.1');
    node('genGoogleAspect').value='16:9';node('genGoogleResolution').value='2K';node('genGoogleThinking').value='high';c.genUpdateGoogleSettings();
    const first=c.doGenerateMode();await flush();
    assert.equal(node('btnGenerateMode').disabled,false);
    c.genSetModel('gemini-3-pro-image');node('genGoogleAspect').value='1:1';node('genGoogleResolution').value='1K';c.genUpdateGoogleSettings();
    const second=c.doGenerateMode();await flush();assert.equal(posts.length,2);
    assert.equal(posts[0].payload.model,'gemini-nano-banana-2.1');assert.equal(posts[0].payload.size,'auto');
    assert.equal(posts[0].payload.aspect_ratio,'16:9');assert.equal(posts[0].payload.image_size,'2K');assert.equal(posts[0].payload.thinking_level,'high');
    assert.equal(posts[1].payload.model,'gemini-3-pro-image');assert.equal(posts[1].payload.image_size,'1K');assert.equal(posts[1].payload.thinking_level,undefined);
    posts[0].resolve(done('nano'));posts[1].resolve(done('pro'));await Promise.all([first,second]);
});
function fixture(){
    const nodes=new Map(), saved=new Map(), posts=[], results=[], notices=[], checks=[], polls=[];
    const node=id=>{
        if(!nodes.has(id)) {
            const classes=new Set();
            nodes.set(id,{value:'',textContent:'',placeholder:'',disabled:false,hidden:false,src:'',style:{},options:[],
                classList:{add:name=>classes.add(name),remove:name=>classes.delete(name),contains:name=>classes.has(name),toggle:(name,on)=>on?classes.add(name):classes.delete(name)},
                setAttribute(){},removeAttribute(){}});
        }
        return nodes.get(id);
    };
    const controls=[];
    for(const match of html.matchAll(/<button\b[^>]*data-(size|format|quality|bg|mod|count)="([^"]+)"[^>]*>/g)){
        controls.push({dataset:{[match[1]]:match[2]},disabled:false,classList:{toggle(){}},setAttribute(){}});
    }
    const pick=selector=>controls.filter(b=>selector.split(',').some(part=>Object.keys(b.dataset).some(key=>{
        const match=part.match(new RegExp('data-'+key+'(?:="([^"]+)")?'));return match&&(!match[1]||b.dataset[key]===match[1]);
    })));
    let preflight=async()=>false, ownership=async()=>response({ok:true,missing:[]}), poll=async()=>response({ok:true,status:'running'}),queue=async()=>response({ok:true,your_jobs:[]});
    const timers=new Map();let timerId=0;
    const c=vm.createContext({
        console,AbortController,DOMException,crypto:webcrypto,Date,
        _user:{id:'account-a',tokens:100000,can_use_low_moderation:true}, API:'', currentMode:'generate',
        myJobs:[],_activeBatch:null,_batchInputs:[],_batchFocusedId:null,pollTimers:{},
        _generateRefs:[null,null,null,null],_generateModel:'gpt-image-2.6-sunburst',
        _generateSize:'1024x1024',_generateSizeUserSet:true,_generateCustomW:1024,_generateCustomH:1024,
        _generateQuality:'high',_generateFormat:'png',_generateCompression:85,_generateBackground:'auto',_generateModeration:'auto',_generateCount:1,
        $:node,window:{_stageView:'studio'},document:{querySelectorAll:pick,querySelector:selector=>pick(selector)[0]||null},
        localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)},sessionStorage:{getItem:()=>null,setItem(){}},performance:{timeOrigin:Date.now()},
        setTimeout:fn=>{timers.set(++timerId,fn);return timerId;},clearTimeout:id=>timers.delete(id),requestAnimationFrame:fn=>fn(),
        markStageOwner(){},renderGenSlot(){},isSubscriber:()=>false,log(){},renderBatchInputs(){},
        _switchToStudioForOutput(){c.window._stageView='studio';},
        _refreshOutputPlaceholder(){node('outPh').textContent='Ready';},
        requireLogin(){notices.push('login');},showBuyModal(){notices.push('buy');},showNotif:(message,type)=>notices.push({message,type}),
        friendlyGenError:code=>String(code),
        genUpdateCounter(){c.genRefreshModelMeta();},
        renderQueue(){c.genSyncCreateCountUi();},
        checkAuth:async()=>{checks.push('balance');},syncHistory:async()=>{checks.push('history');},
        _checkNsfwBeforeCreate:(...args)=>preflight(...args),
        showResult:data=>{results.push(data);node('outImg').src=data.url;node('outImg').style.display='';node('resultBar').style.display='flex';},
        fetchT:(url,options,timeout,signal)=>{
            if(url.endsWith('/queue'))return queue();
            if(url.endsWith('/uploads/check-ownership'))return ownership(url,options);
            if(url.includes('/job/')){polls.push({url,signal});return poll(url,options,timeout,signal);}
            assert.ok(url.endsWith('/agent-image-gen'),url);
            const pending=deferred();posts.push({payload:JSON.parse(options.body),timeout,signal,...pending});
            signal?.addEventListener('abort',()=>pending.reject(new DOMException('Cancelled','AbortError')),{once:true});
            return pending.promise;
        },
    });
    vm.runInContext(read('assets/studio-image-controls.js'),c);
    vm.runInContext(html.slice(html.indexOf('function genClampValidSize('),html.indexOf('// Generate handler —')),c);
    vm.runInContext(html.slice(html.indexOf('// Generate handler —'),html.indexOf('function clearInput(){')),c);
    vm.runInContext(read('assets/studio-create-jobs.js'),c);
    vm.runInContext(html.slice(html.indexOf('async function pollQueue(){'),html.indexOf('// Total non-terminal jobs across all users')),c);
    node('generatePrompt').value='A blue spacecraft';node('genCustomW').value='1024';node('genCustomH').value='1024';
    return {c,node,posts,results,notices,checks,polls,timers,eval:code=>vm.runInContext(code,c),
        preflight:fn=>preflight=fn,ownership:fn=>ownership=fn,poll:fn=>poll=fn,queue:fn=>queue=fn};
}

test('Create accepts another job while the first response is pending and preserves each payload',async()=>{
    const f=fixture(), {c,node,posts}=f;
    c.genSetComplexity('high');
    const first=c.doGenerateMode();await flush();
    assert.equal(posts.length,1);assert.equal(node('btnGenerateMode').disabled,false);
    assert.equal(node('btnGenerateMode').textContent,'✨ CREATE ANOTHER');
    assert.match(node('genActiveJobsHint').textContent,/1 job running/);
    node('generatePrompt').value='A red spacecraft';c.genSetQuality('low');c.genSetSize('1536x1024');c.genSetCount(2);c.genSetComplexity('low');
    const second=c.doGenerateMode();await flush();
    assert.equal(posts.length,2);assert.equal(node('generatePrompt').disabled,false);
    assert.equal(posts[0].payload.prompt,'A blue spacecraft');assert.equal(posts[0].payload.quality,'high');assert.equal(posts[0].payload.size,'1024x1024');assert.equal(posts[0].payload.complexity,'high');
    assert.equal(posts[1].payload.prompt,'A red spacecraft');assert.equal(posts[1].payload.quality,'low');assert.equal(posts[1].payload.size,'1536x1024');assert.equal(posts[1].payload.n,2);
    assert.notEqual(posts[0].payload.job_id,posts[1].payload.job_id);
    posts[1].resolve(done('second',1536,1024));await second;
    posts[0].resolve(done('first'));await first;
    assert.equal(f.results.length,1);assert.equal(f.results[0].url,'/outputs/second.png');assert.equal(f.results[0].quality,'low');
    assert.equal(c.myJobs.filter(j=>j.status==='done').length,2);assert.equal(f.checks.filter(x=>x==='history').length,2);
    assert.equal(node('genActiveJobsHint').hidden,true);assert.equal(f.eval('_createRequests.size'),0);
});

test('preflight captures size, references and guidance before the user edits the next request',async()=>{
    const f=fixture(), gate=deferred(), {c,node}=f;
    c._generateRefs[0]={id:'old',url:'/old.png',w:1024,h:1024};
    f.eval("_generateGuidanceType='markup';_generateGuidance={id:'guide-old',referenceId:'old',type:'markup'}");
    f.preflight(async(prompt,refs)=>{assert.equal(prompt,'A blue spacecraft');assert.equal(refs[0].id,'old');return gate.promise;});
    const job=c.doGenerateMode();await flush();assert.equal(f.posts.length,0);
    node('generatePrompt').value='The next prompt';c.genSetSize('3840x2160');c.genSetQuality('max');
    c._generateRefs[0]={id:'new',url:'/new.png',w:3840,h:2160};
    f.eval("_generateGuidance={id:'guide-new',referenceId:'new',type:'markup'}");
    gate.resolve(false);await flush();
    assert.equal(f.posts[0].payload.size,'1024x1024');assert.deepEqual(f.posts[0].payload.reference_image_ids,['old']);assert.equal(f.posts[0].payload.guidance_image_id,'guide-old');
    f.posts[0].resolve(done('first'));await job;
    assert.equal(f.results[0].quality,'high');assert.equal(node('generatePrompt').value,'The next prompt');
});

test('an older completion neither unlocks another preflight nor dismisses the newest stage',async()=>{
    const f=fixture(),{c,node}=f;
    const first=c.doGenerateMode();await flush();
    node('generatePrompt').value='Second';const second=c.doGenerateMode();await flush();
    const gate=deferred();f.preflight(()=>gate.promise);node('generatePrompt').value='Third';const third=c.doGenerateMode();await flush();
    assert.equal(node('btnGenerateMode').disabled,true);
    f.posts[0].resolve(done('first'));await first;
    assert.equal(node('btnGenerateMode').disabled,true);assert.equal(node('genStageOverlay').classList.contains('active'),true);assert.equal(f.results.length,0);
    gate.resolve(true);await third;assert.equal(node('btnGenerateMode').disabled,false);
    f.posts[1].resolve(done('second'));await second;assert.equal(f.results[0].url,'/outputs/second.png');
});

test('stale-reference retry keeps the original intent and cannot erase a new reference',async()=>{
    const f=fixture(),{c,node}=f;c._generateRefs[0]={id:'stale',url:'/stale.png'};
    const first=c.doGenerateMode();await flush();
    c._generateRefs[0]={id:'replacement',url:'/replacement.png'};node('generatePrompt').value='Next intent';c.genSetSize('3840x2160');
    f.posts[0].resolve(response({ok:false,error:'reference_not_owned',missing:['stale']}));await flush();
    assert.equal(f.posts.length,2);assert.equal(f.posts[1].payload.job_id,f.posts[0].payload.job_id);
    assert.equal(f.posts[1].payload.prompt,'A blue spacecraft');assert.equal(f.posts[1].payload.size,'1024x1024');assert.equal(f.posts[1].payload.reference_image_ids,undefined);
    assert.equal(c._generateRefs[0].id,'replacement');assert.equal(c.myJobs.length,1);
    f.posts[1].resolve(done('retried'));await first;assert.equal(c.myJobs[0].status,'done');
});

test('failure and cancellation are isolated to their jobs and polling cancellation stops promptly',async()=>{
    const f=fixture(),{c,node}=f;
    const first=c.doGenerateMode();await flush();node('generatePrompt').value='Second';const second=c.doGenerateMode();await flush();
    f.posts[0].reject(new Error('upstream failed'));await first;
    assert.equal(node('genStageOverlay').classList.contains('active'),true);assert.equal(node('btnGenerateMode').disabled,false);
    f.posts[1].resolve(response({ok:true,job_id:f.posts[1].payload.job_id,status:'running'}));await flush();
    const current=c.myJobs.find(j=>j.id===f.posts[1].payload.job_id);current._abort.abort();await second;
    assert.equal(current.status,'cancelled');assert.equal(f.timers.size,0);assert.equal(f.eval('_createRequests.size'),0);
    assert.equal(f.notices.filter(n=>n.type==='error').length,1);
});

test('double-click protection, queue capacity and preflight rejection release the button',async()=>{
    const f=fixture(),{c,node}=f;
    const first=c.doGenerateMode();await flush();await c.doGenerateMode();assert.equal(f.posts.length,1);
    for(let i=0;i<11;i++)c.myJobs.push({id:'other-'+i,status:'running'});
    node('generatePrompt').value='New job';await c.doGenerateMode();assert.equal(f.posts.length,1);assert.equal(node('btnGenerateMode').disabled,false);
    assert.match(f.notices.at(-1).message,/Queue full/);
    f.posts[0].resolve(done('first'));await first;
    c.myJobs=[];node('generatePrompt').value='';await c.doGenerateMode();assert.equal(node('btnGenerateMode').disabled,false);
});

test('clearing the stage or switching modes prevents a background completion from taking over',async()=>{
    const f=fixture();const job=f.c.doGenerateMode();await flush();f.eval('_latestCreateJobId=null');
    f.posts[0].resolve(done('background'));await job;assert.equal(f.results.length,0);assert.ok(f.checks.includes('history'));
    f.node('generatePrompt').value='Second';const second=f.c.doGenerateMode();await flush();f.c.currentMode='camera';f.posts[1].resolve(done('camera-background'));await second;assert.equal(f.results.length,0);
});

test('Auto is visibly automatic; explicit square and custom dimensions reach the request unchanged',async()=>{
    const f=fixture(),{c,node}=f;
    c.genSetSize('auto');assert.equal(c.genGetEffectiveSize(),'auto');assert.equal(node('genCustomW').value,'');assert.equal(node('genCustomH').value,'');assert.match(node('genSizeStatus').textContent,/model chooses/);
    c.genSetSize('1024x1024');assert.equal(node('genCustomW').value,'1024');assert.match(node('genSizeStatus').textContent,/1024 × 1024/);
    const square=c.doGenerateMode();await flush();assert.equal(f.posts[0].payload.size,'1024x1024');f.posts[0].resolve(done('square'));await square;
    c.genSetSize('auto');node('genCustomW').value='1280';c.genUpdateCustomSize('w');assert.equal(node('genCustomH').value,'1024');c.genCommitCustomSize();
    assert.equal(c._generateSize,'custom');assert.equal(c.genGetEffectiveSize(),'1280x1024');assert.match(node('genSizeStatus').textContent,/1280 × 1024/);
    const custom=c.doGenerateMode();await flush();assert.equal(f.posts[1].payload.size,'1280x1024');f.posts[1].resolve(done('custom',1280,1024));await custom;
    c.genSetSize('auto');c.genSetSize('custom');assert.equal(node('genCustomW').value,'1024');assert.equal(c.genGetEffectiveSize(),'1024x1024');
    c.genSetFormat('gif');assert.equal(node('genCustomW').disabled,true);assert.equal(c.genGetEffectiveSize(),'auto');assert.match(node('genSizeStatus').textContent,/frame dimensions/);
});

test('background queue polling cannot duplicate a live completion or resurrect a finished Create job',async()=>{
    const f=fixture(),{c}=f;
    const job=c.doGenerateMode();await flush();const id=f.posts[0].payload.job_id;
    c.handleJobTerminal(id,{ok:true,status:'done',result:{url:'/early.png'}});
    assert.equal(f.results.length,0);assert.equal(c.myJobs[0].status,'running');
    const delayed=deferred();f.queue(()=>delayed.promise);const queuePoll=c.pollQueue();
    f.posts[0].resolve(done('actual'));await job;
    delayed.resolve(response({ok:true,your_jobs:[{id,status:'running',mode:'agent_gen'}]}));await queuePoll;
    assert.equal(c.myJobs[0].status,'done');assert.equal(c.genCreateActiveCount(),0);assert.equal(f.results.length,1);
});
