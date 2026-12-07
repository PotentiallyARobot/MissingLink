const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const advanced=read('assets/studio-image-controls.js');

function fixture(file='studio.html'){
    const html=read(file),nodes=new Map(),buttons=[];const saved=new Map();
    const node=id=>{if(!nodes.has(id))nodes.set(id,{value:'',textContent:'',style:{},disabled:false,options:[],classList:{toggle(){},add(){},remove(){}},setAttribute(){},removeAttribute(){}});return nodes.get(id);};
    for(const match of html.matchAll(/<button\b[^>]*data-(size|format|quality|bg|mod|count)="([^"]+)"[^>]*>/g)){
        buttons.push({section:match[1]==='count'&&Number(match[2])>4?'camera':'create',dataset:{[match[1]]:match[2]},disabled:false,classList:{toggle(){}},setAttribute(){}});
    }
    node('genGuidanceType').options=['none','markup','mask'].map(value=>({value}));
    const pick=selector=>buttons.filter(b=>(!selector.includes('#genCountQuick')||b.section==='create')&&selector.split(',').some(part=>Object.keys(b.dataset).some(key=>{
        const match=part.match(new RegExp('data-'+key+'(?:="([^"]+)")?'));
        return match&&(!match[1]||b.dataset[key]===match[1]);
    })));
    const c=vm.createContext({
        _generateModel:'gpt-image-2.6-sunburst',_generateRefs:[null,null,null,null],_generateQuality:'auto',_generateFormat:'png',_generateCompression:85,_generateBackground:'auto',_generateModeration:'auto',_generateCount:1,
        _generateSize:'auto',_generateSizeUserSet:false,_generateCustomW:1024,_generateCustomH:1024,_createSubmitBusy:false,currentMode:'generate',_user:{can_use_low_moderation:true},
        $:node,document:{querySelectorAll:pick,querySelector:selector=>pick(selector)[0]||null},
        localStorage:{getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value)},
        markStageOwner(){},isSubscriber:()=>false,requestAnimationFrame:fn=>fn(),setTimeout:()=>0,renderGenSlot(){},log(){},
        genUpdateCounter(){c.genRefreshModelMeta();},_autoFitSizeToLargestRef(){},
    });
    vm.runInContext(advanced,c);
    const source=html.slice(html.indexOf('function genClampValidSize('),html.indexOf('// Generate handler —'));
    vm.runInContext(source,c);
    return {c,node,saved,html,eval:code=>vm.runInContext(code,c),button:(key,value)=>buttons.find(b=>b.dataset[key]===value)};
}
test('Google controls replace pixel and quality controls, persist, and honor model capabilities',()=>{
    const f=fixture(),{c,node,saved}=f;
    c.genSetFormat('svg');c.genSetModel('gemini-nano-banana-2.1');
    assert.equal(c._generateFormat,'png');assert.equal(c.genGetEffectiveSize(),'auto');
    assert.equal(node('genPixelSizeSection').style.display,'none');assert.equal(node('genQualitySection').style.display,'none');
    assert.equal(node('genGoogleSizeSection').style.display,'');assert.equal(node('genGoogleThinkingSection').style.display,'');
    node('genGoogleAspect').value='8:1';node('genGoogleResolution').value='4K';node('genGoogleThinking').value='high';c.genUpdateGoogleSettings();
    assert.equal(c.genGetAdvancedPayload().aspect_ratio,'8:1');assert.equal(c.genGetAdvancedPayload().image_size,'4K');assert.equal(c.genGetAdvancedPayload().thinking_level,'high');
    c.restoreGenerateState();assert.equal(c.genGetAdvancedPayload().image_size,'4K');assert.equal(c.genGetAdvancedPayload().thinking_level,'high');
    c.genSetModel('gemini-3-pro-image');assert.equal(node('genGoogleThinkingSection').style.display,'none');
    assert.equal(c.genGetAdvancedPayload().thinking_level,undefined);assert.equal(c.genGetAdvancedPayload().aspect_ratio,'auto');
    c.genSetGuidanceType('mask');assert.match(c.genValidateAdvancedSettings(),/Google supports drawn instructions/);
    c.genClearGuidance();c.genSetModel('gpt-image-2.6-sunburst');
    assert.equal(node('genGoogleSizeSection').style.display,'none');assert.equal(node('genPixelSizeSection').style.display,'');
});
for(const file of ['studio.html','studio2.html'].filter(f=>fs.existsSync(path.join(__dirname,'..',f)))){
    test(file+': latest picker choices, complex settings and old-model compatibility',()=>{
        const f=fixture(file),{c,node}=f;
        for(const model of ['gpt-image-2.6-sunburst','gpt-image-2.6-flare','gpt-image-2.5-sunburst','gpt-image-2.5-flare','gpt-image-2']){
            assert.ok(f.html.includes('value="'+model+'"'));
            c.genSetModel(model);assert.equal(node('genModelSelect').value,model);
            assert.equal(node('genComplexitySection').style.display,model.includes('2.6')?'':'none');
        }
        c.genSetModel('gpt-image-2.6-flare');c._generateRefs[0]={id:'ref',w:1024,h:1024};assert.equal(c.genGetEffectiveModel(),'gpt-image-2.6-flare');
        c.genSetComplexity('low');assert.equal(c.genGetAdvancedPayload().complexity,'low');
        c.genSetModel('gpt-image-2.5-flare');assert.equal(c.genGetEffectiveModel(),'gpt-image-2.5-sunburst');assert.equal(c.genGetAdvancedPayload().complexity,undefined);
        c.genSetQuality('max');c.genSetModel('gpt-image-2');assert.equal(c._generateQuality,'auto');assert.equal(f.button('quality','max').disabled,true);
    });
    test(file+': GIF/SVG limits, compression zero and raster controls stay coherent',()=>{
        const f=fixture(file),{c,node}=f;
        c.genSetModel('gpt-image-2.6-sunburst');c.genSetCount(4);c.genSetFormat('gif');
        assert.equal(c._generateCount,1);assert.equal(c.genGetEffectiveSize(),'auto');assert.equal(node('genCustomW').disabled,true);
        node('genFrameCount').value='16';node('genFrameDuration').value='27';c.genUpdateAnimation();
        assert.equal(c.genGetAdvancedPayload().frame_duration_ms,30);assert.equal(c.genGetAdvancedPayload().frame_count,16);
        const one=c.genTokenCostFor('auto','auto',c._generateModel);assert.equal(c.genRequestTokenCost('auto','auto',c._generateModel,1,0),one*16);
        c.genSetFormat('svg');assert.equal(node('genSvgSettings').style.display,'');assert.equal(node('genCompression').style.display,'none');
        node('genSvgModel').value='gpt-6.2-sol';node('genSvgEffort').value='high';c.genUpdateSvg();assert.equal(c.genGetAdvancedPayload().svg.reasoning.effort,'high');
        assert.equal(c.genRequestTokenCost('auto','auto',c._generateModel,1,0),one+500);
        c.genSetFormat('webp');node('genCompressionSlider').value='0';c.genUpdateCompression();assert.equal(c._generateCompression,0);
        c.genSetBackground('transparent');c.genSetFormat('jpeg');assert.equal(c._generateBackground,'auto');assert.equal(node('genCustomW').disabled,false);
        c.genSetFormat('svg');c.genSetModel('gpt-image-2');assert.equal(c._generateFormat,'png');assert.equal(f.button('format','svg').disabled,true);
    });
    test(file+': saved options restore and stale guidance cannot follow another reference',()=>{
        const f=fixture(file),{c,node,saved}=f;
        saved.set('studio_generate_state',JSON.stringify({model:'gpt-image-2.6-flare',refs:[{id:'a'},null,null,null],quality:'max',format:'webp',compression:0,complexity:'medium',frameCount:5,frameDuration:150,guidanceType:'markup',guidance:{id:'guide',referenceId:'a',name:'overlay.png'},count:2,size:'3840x2160',customW:3840,customH:2160}));
        c.restoreGenerateState();assert.equal(c._generateModel,'gpt-image-2.6-flare');assert.equal(c._generateCompression,0);assert.equal(c.genGetAdvancedPayload().complexity,'medium');assert.equal(c.genGetAdvancedPayload().guidance_image_id,'guide');assert.equal(c.genValidateAdvancedSettings(),'');
        assert.equal(c.genGetEffectiveSize(),'3840x2160');assert.equal(c.genClampValidSize(3840,2160).w,3840);
        c._generateRefs[0]={id:'different'};c.genRefreshModelMeta();assert.equal(c.genGetAdvancedPayload().guidance_image_id,undefined);assert.match(c.genValidateAdvancedSettings(),/upload/i);
        assert.equal(node('genModelVersion').textContent,'GPT Image 2.6');
        assert.equal(f.button('count','6').disabled,false,'Create limits must not disable 6 camera views');
        assert.equal(f.button('count','20').disabled,false,'Create limits must not disable 20 camera views');
        c.genSetFormat('gif');
        assert.equal(f.button('count','2').disabled,true);
        assert.equal(f.button('count','6').disabled,false);
        assert.equal(f.button('count','20').disabled,false);
    });
}
